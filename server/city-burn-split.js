'use strict';
// Chain cities (Sol City, Sui City): 50/50 burn / liquidity split for game purchases paid in a city's
// launch token, plus an approved native (SOL/SUI) share for the matching pool side. OFF by default.
//
//  CITY_BURN_SPLIT=1            master switch (default off)
//  CITY_BURN_SPLIT_SOLANA=1     per-chain switches (default off); a chain is live only with master + chain on
//  CITY_BURN_SPLIT_SUI=1        and its token configured (CITY_TOKEN_SOLANA / CITY_TOKEN_SUI, private config)
//  CITY_BURN_SPLIT_KILL=1       hard stop: no new receipts, batches, burns or deposits (results of in-flight
//                               transactions can still be recorded, so reconciliation never stalls)
//  CITY_NATIVE_LP_BPS_SOLANA / CITY_NATIVE_LP_BPS_SUI   approved share of native SOL/SUI sales for the
//                               native pool side; UNSET by default (null = nothing allocated, no default rate)
//  CITY_BURN_SPLIT_HOLD_MS      refund window before a receipt can settle (default 72 h)
//
// Rules (see HANDOFF "Chain cities: 50/50 burn / LP split"):
//  - token purchases: after fees and refunds settle, burn floor(net/2), reserve the rest (odd smallest
//    unit goes to the reserve) as the token side of that city's pool.
//  - a burn counts only after the chain shows total supply fell by at least the burn and the tx's own
//    burned amount equals the planned burn; a transfer to a dead address is not a burn.
//  - liquidity counts only once both sides are deposited and the position is confirmed.
//  - native SOL/SUI is never burned, swapped or bridged; a short native side queues, it never buys.
//  - everything is keyed by (chain, receipt id) / batch id / deposit id, so a retry can never grant an
//    item twice, burn twice, or count a deposit twice.
// No chain client, signer, ticker or address lives here: chain adapters (tools/city-burn-split/) do I/O.
const crypto = require('crypto');

const CHAINS = Object.freeze(['solana', 'sui']);
const NATIVE = Object.freeze({ solana: 'SOL', sui: 'SUI' });
const ITEMS = new Set(['feed', 'cosmetic']); // fixed-price feed + cosmetics only (no wagers, entries, prizes, estates)
const BPS = 10000n;

const units = v => {
  if (typeof v === 'bigint') { if (v < 0n) throw Error('invalid_units'); return v; }
  if (typeof v !== 'string' || !/^(0|[1-9][0-9]{0,29})$/.test(v)) throw Error('invalid_units');
  return BigInt(v);
};
const ref = v => typeof v === 'string' && v.length > 0 && v.length <= 200;
const flag = v => v === '1' || v === 'true';
function rate(v) {
  if (v === undefined || v === null || v === '') return null; // unset: no allocation, never a default
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 10000) throw Error('invalid_native_lp_bps');
  return n;
}

function config(env = process.env) {
  const hold = env.CITY_BURN_SPLIT_HOLD_MS === undefined || env.CITY_BURN_SPLIT_HOLD_MS === '' ? 72 * 3600e3 : Number(env.CITY_BURN_SPLIT_HOLD_MS);
  if (!Number.isSafeInteger(hold) || hold < 0) throw Error('invalid_hold');
  return Object.freeze({
    master: flag(env.CITY_BURN_SPLIT),
    chains: Object.freeze({ solana: flag(env.CITY_BURN_SPLIT_SOLANA), sui: flag(env.CITY_BURN_SPLIT_SUI) }),
    kill: flag(env.CITY_BURN_SPLIT_KILL),
    token: Object.freeze({ solana: env.CITY_TOKEN_SOLANA || null, sui: env.CITY_TOKEN_SUI || null }),
    nativeLpBps: Object.freeze({ solana: rate(env.CITY_NATIVE_LP_BPS_SOLANA), sui: rate(env.CITY_NATIVE_LP_BPS_SUI) }),
    holdMs: hold,
  });
}
const isLive = (cfg, chain) => !!(CHAINS.includes(chain) && cfg.master && cfg.chains[chain] && !cfg.kill && cfg.token[chain]);

// Pure split. Odd smallest unit goes to the reserve.
function split(net) {
  const n = units(net);
  const burn = n / 2n;
  return { burn, reserve: n - burn };
}
// Native share for the pool side; null rate = nothing (never assume 50%).
function nativeShare(net, bps) {
  if (bps === null || bps === undefined) return null;
  return units(net) * BigInt(bps) / BPS;
}
// Native needed to match a token amount at the pool's current ratio (rounded up: never under-match).
function matchingNative(tokenUnits, pool) {
  const t = units(tokenUnits), pt = units(pool.tokenUnits), pn = units(pool.nativeUnits);
  if (pt === 0n || pn === 0n) throw Error('pool_unavailable');
  return (t * pn + pt - 1n) / pt;
}

function schema(db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS cbs_receipts(chain TEXT NOT NULL, receipt_id TEXT NOT NULL,
    pay TEXT NOT NULL CHECK(pay IN ('token','native')), player TEXT NOT NULL, item TEXT NOT NULL,
    gross TEXT NOT NULL, fees TEXT NOT NULL, refunded TEXT NOT NULL DEFAULT '0', finalized_at INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('open','refunded','batched')), batch_id TEXT,
    PRIMARY KEY(chain, receipt_id)) STRICT;
  CREATE TABLE IF NOT EXISTS cbs_refunds(chain TEXT NOT NULL, refund_id TEXT NOT NULL, receipt_id TEXT NOT NULL,
    units TEXT NOT NULL, after_settle INTEGER NOT NULL, carry_left TEXT NOT NULL DEFAULT '0',
    PRIMARY KEY(chain, refund_id)) STRICT;
  CREATE TABLE IF NOT EXISTS cbs_batches(id TEXT PRIMARY KEY, chain TEXT NOT NULL, created INTEGER NOT NULL,
    token_net TEXT NOT NULL, carry_used TEXT NOT NULL, burn_units TEXT NOT NULL, reserve_units TEXT NOT NULL,
    native_net TEXT NOT NULL, native_bps INTEGER, native_lp_units TEXT,
    burn_state TEXT NOT NULL CHECK(burn_state IN ('none','planned','submitted','failed','verified','mismatch')),
    burn_tx TEXT, burn_attempts INTEGER NOT NULL DEFAULT 0, supply_before TEXT, supply_after TEXT,
    lp_state TEXT NOT NULL CHECK(lp_state IN ('none','reserved','queued_insufficient','confirmed')),
    lp_deposit TEXT) STRICT;
  CREATE TABLE IF NOT EXISTS cbs_deposits(chain TEXT NOT NULL, deposit_id TEXT NOT NULL, batch_ids TEXT NOT NULL,
    token_units TEXT NOT NULL, native_units TEXT NOT NULL, position TEXT NOT NULL, created INTEGER NOT NULL,
    PRIMARY KEY(chain, deposit_id)) STRICT;
  `);
}

// opts: { db (node:sqlite DatabaseSync), cfg, now(), test }  test=true ignores the live switches (CI, ?cityburntest=1,
// local chain rehearsals) but never the kill switch.
function createLedger({ db, cfg = config(), now = Date.now, test = false } = {}) {
  if (!db) { const { DatabaseSync } = require('node:sqlite'); db = new DatabaseSync(':memory:'); }
  schema(db);
  const open = chain => CHAINS.includes(chain) && !cfg.kill && (test || isLive(cfg, chain));
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const q = {
    rcpt: db.prepare('SELECT * FROM cbs_receipts WHERE chain=? AND receipt_id=?'),
    ins: db.prepare(`INSERT INTO cbs_receipts(chain,receipt_id,pay,player,item,gross,fees,finalized_at,state)
      VALUES(?,?,?,?,?,?,?,?,'open') ON CONFLICT DO NOTHING`),
    ref: db.prepare('SELECT * FROM cbs_refunds WHERE chain=? AND refund_id=?'),
    insRef: db.prepare('INSERT INTO cbs_refunds(chain,refund_id,receipt_id,units,after_settle,carry_left) VALUES(?,?,?,?,?,?)'),
    setRefunded: db.prepare('UPDATE cbs_receipts SET refunded=?, state=? WHERE chain=? AND receipt_id=?'),
    due: db.prepare(`SELECT * FROM cbs_receipts WHERE chain=? AND state='open' AND finalized_at<=? ORDER BY receipt_id`),
    carry: db.prepare(`SELECT rowid,* FROM cbs_refunds r WHERE chain=? AND after_settle=1 AND carry_left!='0'
      AND (SELECT pay FROM cbs_receipts WHERE chain=r.chain AND receipt_id=r.receipt_id)=? ORDER BY rowid`),
    setCarry: db.prepare('UPDATE cbs_refunds SET carry_left=? WHERE rowid=?'),
    batch: db.prepare('SELECT * FROM cbs_batches WHERE id=?'),
    insBatch: db.prepare(`INSERT INTO cbs_batches(id,chain,created,token_net,carry_used,burn_units,reserve_units,native_net,native_bps,native_lp_units,burn_state,lp_state)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`),
    markBatched: db.prepare(`UPDATE cbs_receipts SET state='batched', batch_id=? WHERE chain=? AND receipt_id=? AND state='open'`),
    upBurn: db.prepare('UPDATE cbs_batches SET burn_state=?, burn_tx=?, burn_attempts=?, supply_before=?, supply_after=? WHERE id=?'),
    lpOpen: db.prepare(`SELECT * FROM cbs_batches WHERE chain=? AND lp_state IN ('reserved','queued_insufficient') ORDER BY created, id`),
    upLp: db.prepare('UPDATE cbs_batches SET lp_state=?, lp_deposit=? WHERE id=?'),
    dep: db.prepare('SELECT * FROM cbs_deposits WHERE chain=? AND deposit_id=?'),
    insDep: db.prepare('INSERT INTO cbs_deposits(chain,deposit_id,batch_ids,token_units,native_units,position,created) VALUES(?,?,?,?,?,?,?)'),
    batches: db.prepare('SELECT * FROM cbs_batches WHERE chain=?'),
    deposits: db.prepare('SELECT * FROM cbs_deposits WHERE chain=?'),
  };

  // A finalized purchase. grant() runs inside the same transaction: if it throws, the receipt is not
  // recorded and a retry grants again; once recorded, a retry is 'duplicate' and grants nothing.
  function recordReceipt(r, grant) {
    if (!r || !CHAINS.includes(r.chain)) return { status: 'chain_out_of_scope' };
    if (!open(r.chain)) return { status: 'disabled' };
    if (!ref(r.receiptId) || !ref(r.player) || !ITEMS.has(r.item) || !['token', 'native'].includes(r.pay)
      || !Number.isSafeInteger(r.finalizedAt)) return { status: 'invalid' };
    const gross = units(r.grossUnits), fees = units(r.feeUnits || '0');
    if (gross === 0n || fees > gross) return { status: 'invalid' };
    return tx(() => {
      const ok = q.ins.run(r.chain, r.receiptId, r.pay, r.player, r.item, String(gross), String(fees), r.finalizedAt).changes === 1;
      if (!ok) return { status: 'duplicate', granted: false };
      if (grant) grant({ ...r });
      return { status: 'recorded', granted: true };
    });
  }

  // Refunds are keyed by refundId. Before settlement they shrink the receipt; after settlement the burn
  // may already be done, so they become a carry that the next batch of the same pay asset absorbs.
  function refund({ chain, receiptId, refundId, refundUnits }) {
    if (!CHAINS.includes(chain) || !ref(refundId)) return { status: 'invalid' };
    if (cfg.kill) return { status: 'disabled' };
    const u = units(refundUnits);
    return tx(() => {
      if (q.ref.get(chain, refundId)) return { status: 'duplicate' };
      const row = q.rcpt.get(chain, receiptId);
      if (!row) return { status: 'unknown_receipt' };
      const left = BigInt(row.gross) - BigInt(row.fees) - BigInt(row.refunded);
      if (u === 0n || u > left) return { status: 'over_refund' };
      const after = row.state === 'batched';
      q.insRef.run(chain, refundId, receiptId, String(u), after ? 1 : 0, after ? String(u) : '0');
      const refunded = BigInt(row.refunded) + u;
      if (!after) q.setRefunded.run(String(refunded), refunded === BigInt(row.gross) - BigInt(row.fees) ? 'refunded' : 'open', chain, receiptId);
      else q.setRefunded.run(String(refunded), 'batched', chain, receiptId);
      return { status: after ? 'post_settlement_carry' : 'refunded' };
    });
  }

  const takeCarry = (chain, pay, max) => {
    let used = 0n;
    for (const c of q.carry.all(chain, pay)) {
      if (used >= max) break;
      const left = BigInt(c.carry_left), take = left < max - used ? left : max - used;
      used += take; q.setCarry.run(String(left - take), c.rowid);
    }
    return used;
  };

  // Settle every open receipt past the refund window into one batch (deterministic id from its receipts).
  function settle(chain) {
    if (!open(chain)) return { status: 'disabled' };
    const t = now();
    return tx(() => {
      const rows = q.due.all(chain, t - cfg.holdMs);
      if (!rows.length) return { status: 'nothing_due' };
      let tokenNet = 0n, nativeNet = 0n;
      for (const r of rows) {
        const net = BigInt(r.gross) - BigInt(r.fees) - BigInt(r.refunded);
        if (r.pay === 'token') tokenNet += net; else nativeNet += net;
      }
      const carryT = takeCarry(chain, 'token', tokenNet), carryN = takeCarry(chain, 'native', nativeNet);
      tokenNet -= carryT; nativeNet -= carryN;
      const { burn, reserve } = split(tokenNet);
      const bps = cfg.nativeLpBps[chain];
      const nativeLp = nativeShare(nativeNet, bps);
      const id = chain + '-' + crypto.createHash('sha256').update(rows.map(r => r.receipt_id).join('\n')).digest('hex').slice(0, 20);
      q.insBatch.run(id, chain, t, String(tokenNet), String(carryT), String(burn), String(reserve), String(nativeNet),
        bps, nativeLp === null ? null : String(nativeLp), burn > 0n ? 'planned' : 'none', reserve > 0n ? 'reserved' : 'none');
      for (const r of rows) q.markBatched.run(id, chain, r.receipt_id);
      return { status: 'settled', batchId: id, receipts: rows.length, tokenNet: String(tokenNet), burnUnits: String(burn),
        reserveUnits: String(reserve), nativeNet: String(nativeNet), nativeLpUnits: nativeLp === null ? null : String(nativeLp),
        nativeRate: bps === null ? 'unset' : bps };
    });
  }

  // Burn step 1: what may the adapter do now? Only 'submit' allows a new burn transaction.
  function burnIntent(batchId) {
    const b = q.batch.get(batchId);
    if (!b) return { action: 'none', reason: 'unknown_batch' };
    if (b.burn_state === 'verified') return { action: 'none', reason: 'already_burned', tx: b.burn_tx };
    if (b.burn_state === 'none') return { action: 'none', reason: 'nothing_to_burn' };
    if (b.burn_state === 'mismatch') return { action: 'none', reason: 'needs_review', tx: b.burn_tx };
    if (b.burn_state === 'submitted') return { action: 'reconcile', tx: b.burn_tx, units: b.burn_units };
    if (!open(b.chain)) return { action: 'none', reason: 'disabled' };
    return { action: 'submit', units: b.burn_units, attempt: b.burn_attempts + 1 };
  }
  // Burn step 2: record the signed tx id + total supply read right before sending.
  function burnSubmitted(batchId, { tx: txid, supplyBefore }) {
    return tx(() => {
      const b = q.batch.get(batchId);
      if (!b || !ref(txid)) return { status: 'invalid' };
      if (!['planned', 'failed'].includes(b.burn_state)) return { status: 'not_submittable', state: b.burn_state };
      if (!open(b.chain)) return { status: 'disabled' };
      q.upBurn.run('submitted', txid, b.burn_attempts + 1, String(units(supplyBefore)), null, batchId);
      return { status: 'submitted' };
    });
  }
  // Burn step 3: the chain's answer. landed=false only once the adapter knows the tx can never land
  // (error result or expired blockhash / epoch). Counted only if the supply really fell.
  function burnResult(batchId, { tx: txid, landed, burnedUnits, supplyAfter }) {
    return tx(() => {
      const b = q.batch.get(batchId);
      if (!b || b.burn_state !== 'submitted' || b.burn_tx !== txid) return { status: 'not_pending' };
      if (!landed) { q.upBurn.run('failed', txid, b.burn_attempts, b.supply_before, null, batchId); return { status: 'failed_retryable' }; }
      const want = BigInt(b.burn_units), before = BigInt(b.supply_before), after = units(supplyAfter);
      const ok = units(burnedUnits) === want && before - after >= want;
      q.upBurn.run(ok ? 'verified' : 'mismatch', txid, b.burn_attempts, b.supply_before, String(after), batchId);
      return { status: ok ? 'verified' : 'mismatch', supplyDrop: String(before - after) };
    });
  }

  // LP step 1: plan the next deposit. The native side comes only from approved native-sale allocations
  // plus explicitly approved treasury inventory; short = queue (no swap, no bridge, no partial).
  function planDeposit(chain, { pool, approvedInventoryUnits = '0' }) {
    if (!open(chain)) return { status: 'disabled' };
    const rows = q.lpOpen.all(chain);
    if (!rows.length) return { status: 'nothing_reserved' };
    const token = rows.reduce((s, b) => s + BigInt(b.reserve_units), 0n);
    const need = matchingNative(token, pool);
    const have = nativeBudget(chain) + units(approvedInventoryUnits);
    if (need > have) {
      tx(() => { for (const b of rows) q.upLp.run('queued_insufficient', null, b.id); });
      return { status: 'insufficient_matching', tokenUnits: String(token), nativeRequired: String(need), nativeAvailable: String(have) };
    }
    return { status: 'ready', batchIds: rows.map(b => b.id), tokenUnits: String(token), nativeUnits: String(need) };
  }
  // LP step 2: counted only when both sides landed and the position is confirmed on chain.
  function depositResult(chain, { depositId, batchIds, tokenUnits, nativeUnits, tokenDeposited, nativeDeposited, position, positionConfirmed }) {
    if (!CHAINS.includes(chain) || !ref(depositId) || !Array.isArray(batchIds) || !batchIds.length) return { status: 'invalid' };
    return tx(() => {
      if (q.dep.get(chain, depositId)) return { status: 'duplicate' };
      if (!(tokenDeposited === true && nativeDeposited === true && positionConfirmed === true && ref(position))) return { status: 'not_counted' };
      const rows = batchIds.map(id => q.batch.get(id));
      if (rows.some(b => !b || b.chain !== chain || !['reserved', 'queued_insufficient'].includes(b.lp_state))) return { status: 'batch_mismatch' };
      const token = rows.reduce((s, b) => s + BigInt(b.reserve_units), 0n);
      if (units(tokenUnits) !== token) return { status: 'amount_mismatch' };
      q.insDep.run(chain, depositId, JSON.stringify(batchIds), String(token), String(units(nativeUnits)), position, now());
      for (const b of rows) q.upLp.run('confirmed', depositId, b.id);
      return { status: 'confirmed' };
    });
  }
  // Unspent approved native allocation (from batches with a set rate) minus native already deposited.
  function nativeBudget(chain) {
    const got = q.batches.all(chain).reduce((s, b) => s + (b.native_lp_units ? BigInt(b.native_lp_units) : 0n), 0n);
    const spent = q.deposits.all(chain).reduce((s, d) => s + BigInt(d.native_units), 0n);
    return got > spent ? got - spent : 0n;
  }

  function totals(chain) {
    const bs = q.batches.all(chain), sum = (rows, k) => String(rows.reduce((s, r) => s + BigInt(r[k] || 0), 0n));
    return {
      chain, native: NATIVE[chain], batches: bs.length,
      burnVerifiedUnits: sum(bs.filter(b => b.burn_state === 'verified'), 'burn_units'),
      burnPendingUnits: sum(bs.filter(b => ['planned', 'submitted', 'failed'].includes(b.burn_state)), 'burn_units'),
      burnReviewUnits: sum(bs.filter(b => b.burn_state === 'mismatch'), 'burn_units'),
      lpConfirmedTokenUnits: sum(q.deposits.all(chain), 'token_units'),
      lpConfirmedNativeUnits: sum(q.deposits.all(chain), 'native_units'),
      reservePendingUnits: sum(bs.filter(b => ['reserved', 'queued_insufficient'].includes(b.lp_state)), 'reserve_units'),
      nativeBudgetUnits: String(nativeBudget(chain)),
    };
  }
  return { recordReceipt, refund, settle, burnIntent, burnSubmitted, burnResult, planDeposit, depositResult, nativeBudget, totals, db };
}

// Read-only status for /api/city-burn-split/status (no ids, tickers or addresses).
function status(cfg = config()) {
  const out = { master: cfg.master, kill: cfg.kill, chains: {} };
  for (const c of CHAINS) out.chains[c] = { live: isLive(cfg, c), switch: cfg.chains[c], tokenConfigured: !!cfg.token[c], native: NATIVE[c], nativeLpBps: cfg.nativeLpBps[c] };
  return out;
}

// ?cityburntest=1: a synthetic in-memory run of the accounting (no chain, no db file, no switches flipped).
function dryRun() {
  let t = 1_000_000;
  const cfg = { ...config({}), holdMs: 10 };
  const L = createLedger({ cfg, now: () => t, test: true });
  const out = {};
  for (const chain of CHAINS) {
    L.recordReceipt({ chain, receiptId: 'fixture-1', pay: 'token', player: 'p1', item: 'feed', grossUnits: '1001', feeUnits: '0', finalizedAt: t });
    L.recordReceipt({ chain, receiptId: 'fixture-1', pay: 'token', player: 'p1', item: 'feed', grossUnits: '1001', feeUnits: '0', finalizedAt: t });
    L.recordReceipt({ chain, receiptId: 'fixture-2', pay: 'native', player: 'p2', item: 'cosmetic', grossUnits: '500', feeUnits: '0', finalizedAt: t });
  }
  t += 20;
  for (const chain of CHAINS) out[chain] = L.settle(chain);
  return { synthetic: true, batches: out };
}

module.exports = { CHAINS, NATIVE, config, isLive, split, nativeShare, matchingNative, createLedger, status, dryRun, schema };
