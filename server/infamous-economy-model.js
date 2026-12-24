'use strict';
// INFAMOUS economy - Gate 1: OFFLINE synthetic SQLite model.
//
// Synthetic only. This module never connects to XRPL (mainnet or Testnet), never builds, signs or
// submits a transaction, never holds keys, never prices from a live oracle, and never pays anyone.
// It models the accounting rules from the INFAMOUS economy brief so they can be tested deterministically
// before any Testnet integration (Gate 3). It uses its own SQLite file and its own `ie_*` tables;
// it never opens data/shop.db and never touches Estates tables, routes or flags.
//
// Money rules: every amount is an integer BigInt in the smallest unit
//   - XRP: drops (1 XRP = 1,000,000 drops)
//   - issued tokens (BURN / FUSE): "quanta" = 10^-TOKEN_DECIMALS of the token (fixture: 6 decimals)
// No binary floating point is used for any amount; inputs are decimal strings or BigInt.

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');

const TOKEN_DECIMALS = 6;
const QUANTUM_SCALE = 10n ** BigInt(TOKEN_DECIMALS); // quanta per whole token
const LOT = 10n;                                    // quotes round UP once to the next 10-quantum lot
const DROPS_PER_XRP = 1_000_000n;
const POLICY_VERSION = 'infamous-economy-gate1-synthetic-v1';
const SYNTHETIC_NETWORK = 'synthetic-offline';      // receipts must name this network; nothing here is a real ledger

// Illustrative simulation tiers from the brief (XRP-equivalent). NOT priced onchain, NOT offered publicly.
const SKUS = Object.freeze({
  cells:   Object.freeze({ id: 'cells',   store: 'ammo',    label: 'Energy-cell pack',  kind: 'consumable', capacity: 240, units: 12, targetDrops: 20_000n }),
  shield:  Object.freeze({ id: 'shield',  store: 'shield',  label: 'Energy shield',     kind: 'consumable', capacity: 3,   units: 1,  targetDrops: 80_000n }),
  sidearm: Object.freeze({ id: 'sidearm', store: 'weapon',  label: 'Pulse sidearm',     kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 150_000n }),
  carbine: Object.freeze({ id: 'carbine', store: 'weapon',  label: 'Ember carbine',     kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 400_000n }),
  comet:   Object.freeze({ id: 'comet',   store: 'vehicle', label: 'Comet hatchback',   kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 1_500_000n }),
  ember:   Object.freeze({ id: 'ember',   store: 'vehicle', label: 'Ember sedan',       kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 2_500_000n }),
  mesa:    Object.freeze({ id: 'mesa',    store: 'vehicle', label: 'Mesa SUV',          kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 3_500_000n }),
  forge:   Object.freeze({ id: 'forge',   store: 'vehicle', label: 'Forge pickup',      kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 5_000_000n }),
  // Gate 4 catalog update (t623u): cheaper everyday combat consumables/gear, expensive special items,
  // more vehicle tiers and top-end prestige vehicles priced clearly above standard vehicles.
  grenades: Object.freeze({ id: 'grenades', store: 'grenade', label: 'Frag grenade pack',  kind: 'consumable', capacity: 12,  units: 3,  targetDrops: 30_000n,    tier: 'everyday' }),
  armor:    Object.freeze({ id: 'armor',    store: 'armor',   label: 'Body armor vest',    kind: 'consumable', capacity: 3,   units: 1,  targetDrops: 50_000n,    tier: 'everyday' }),
  bike:     Object.freeze({ id: 'bike',     store: 'vehicle', label: 'Ranger bike',        kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 1_000_000n,  tier: 'vehicle' }),
  hauler:   Object.freeze({ id: 'hauler',   store: 'vehicle', label: 'Titan hauler',       kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 7_500_000n,  tier: 'vehicle' }),
  overdrive: Object.freeze({ id: 'overdrive', store: 'special', label: 'Overdrive core',   kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 8_000_000n,  tier: 'special' }),
  cloak:    Object.freeze({ id: 'cloak',    store: 'special', label: 'Phantom cloak',      kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 10_000_000n, tier: 'special' }),
  tank:     Object.freeze({ id: 'tank',     store: 'vehicle', label: 'Nova sci-fi tank',   kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 15_000_000n, tier: 'prestige' }),
  heavymech: Object.freeze({ id: 'heavymech', store: 'vehicle', label: 'Heavy mech',       kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 25_000_000n, tier: 'prestige' }),
  assaultmech: Object.freeze({ id: 'assaultmech', store: 'vehicle', label: 'Assault mech', kind: 'permanent',  capacity: 1,   units: 1,  targetDrops: 40_000_000n, tier: 'prestige' }),
});

// Synthetic reward placeholders (NOT a declared BURN payout rate).
const JOBS = Object.freeze({
  delivery: Object.freeze({ id: 'delivery', label: 'City delivery run', rewardQuanta: 5n }),
  salvage:  Object.freeze({ id: 'salvage',  label: 'Salvage objective',  rewardQuanta: 10n }),
});
const REWARD_MAX_EVENTS_PER_DAY = 3;
const REWARD_MAX_QUANTA_PER_DAY = 20n;

const DEFAULT_POLICY = Object.freeze({
  maxPriceAgeMs: 60_000,          // oracle freshness window
  maxDeviationBps: 300,           // spot vs. independently sampled reference
  maxSpreadBps: 150,              // independently sampled spread
  minDepthTokens: '100000',       // independently sampled depth, whole tokens
  maxRoundingBps: 100,            // reject a quote if rounding up adds more than 1%
  quoteLedgerSpan: 20,            // LastLedgerSequence = created ledger + span
});

// ---------- integer / decimal helpers (no floats) ----------
class EconomyError extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail; } }
const fail = (code, detail) => { throw new EconomyError(code, detail); };

// Parse a plain decimal string ("12", "0.5", "1.25e-3", "3E2") into { num, den } with den a power of ten.
// Rejects JS numbers outright (unsafe JSON number casts), signs, blanks, hex and anything non-finite.
function parseDecimal(value) {
  if (typeof value === 'bigint') { if (value < 0n) fail('negative_amount'); return { num: value, den: 1n }; }
  if (typeof value !== 'string') fail('unsafe_amount_type', typeof value);
  const m = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,3}))?$/.exec(value.trim());
  if (!m) fail('malformed_amount', value);
  const whole = m[1], frac = m[2] || '', exp = m[3] ? parseInt(m[3], 10) : 0;
  let num = BigInt(whole + frac), scale = frac.length - exp;   // value = num * 10^-scale
  if (scale < 0) { num *= 10n ** BigInt(-scale); scale = 0; }
  return { num, den: 10n ** BigInt(scale) };
}

// Normalize an XRPL issued-token amount (any exponent representation) to integer quanta at TOKEN_DECIMALS.
// Refuses amounts that are not exactly representable at that precision (no truncation) and zero.
function normalizeTokenAmount(value, decimals = TOKEN_DECIMALS) {
  const { num, den } = parseDecimal(value);
  const scaled = num * 10n ** BigInt(decimals);
  if (scaled % den !== 0n) fail('precision_unsupported', value);
  const q = scaled / den;
  if (q <= 0n) fail('zero_amount');
  if (q > 10n ** 30n) fail('amount_out_of_bounds');
  return q;
}
// Normalize an XRP amount given in drops: must be a non-negative integer (string or BigInt).
function normalizeDrops(value) {
  if (typeof value === 'bigint') { if (value < 0n) fail('negative_amount'); return value; }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) fail('xrp_drops_must_be_integer', value);
  return BigInt(value);
}
const ceilDiv = (a, b) => (a + b - 1n) / b;

// Format quanta as a decimal token string (display only).
function formatQuanta(q, decimals = TOKEN_DECIMALS) {
  const s = 10n ** BigInt(decimals), w = q / s, f = (q % s).toString().padStart(decimals, '0').replace(/0+$/, '');
  return f ? `${w}.${f}` : `${w}`;
}

// 90% issuer-return (burn) allocation / 10% same-token XRP AMM allocation. Exact because amount is a multiple of 10.
function splitAllocation(amountQuanta) {
  if (typeof amountQuanta !== 'bigint' || amountQuanta <= 0n) fail('bad_amount');
  if (amountQuanta % LOT !== 0n) fail('split_not_exact', amountQuanta.toString());
  const lp = amountQuanta / LOT, burn = amountQuanta - lp;
  return { burnQuanta: burn, liquidityQuanta: lp };
}

// ---------- price reference checks ----------
// ref: { currency, issuer, ammPair:'XRP', priceXrp:'<XRP per whole token>', sampledAtMs, spotXrp, spreadBps, depthTokens, frozen, authorized }
function checkReference(ref, asset, nowMs, policy) {
  if (!asset) return 'wrong_asset';
  if (!ref || ref.currency !== asset.currency || ref.issuer !== asset.issuer || ref.ammPair !== 'XRP') return 'wrong_asset';
  if (ref.frozen) return 'frozen_asset';
  if (ref.authorized === false) return 'unauthorized_asset';
  if (ref.transferFeeBps) return 'transfer_fee_unsupported';
  if (!Number.isFinite(ref.sampledAtMs) || nowMs - ref.sampledAtMs > policy.maxPriceAgeMs || ref.sampledAtMs > nowMs + 5_000) return 'stale_price';
  let price, spot, depth;
  try { price = parseDecimal(ref.priceXrp); spot = parseDecimal(ref.spotXrp ?? ref.priceXrp); depth = parseDecimal(ref.depthTokens ?? '0'); } catch { return 'bad_price'; }
  if (price.num <= 0n) return 'bad_price';
  // |spot - ref| / ref > maxDeviation
  const lhs = (spot.num * price.den), rhs = (price.num * spot.den);
  const diff = lhs > rhs ? lhs - rhs : rhs - lhs;
  if (diff * 10_000n > BigInt(policy.maxDeviationBps) * rhs) return 'volatile_price';
  if (!Number.isInteger(ref.spreadBps) || ref.spreadBps < 0 || ref.spreadBps > policy.maxSpreadBps) return 'wide_spread';
  const minDepth = parseDecimal(policy.minDepthTokens);
  if (depth.num * minDepth.den < minDepth.num * depth.den) return 'illiquid_pool';
  return null;
}

// token quanta = targetDrops / price. priceXrp (XRP per token) -> drops per token = priceXrp * 1e6.
// Returns the exact rational quanta { num, den }.
function exactQuoteQuanta(targetDrops, priceXrp) {
  const p = parseDecimal(priceXrp);
  if (p.num <= 0n) fail('bad_price');
  // quanta = targetDrops * QUANTUM_SCALE / (priceXrp * DROPS_PER_XRP) = targetDrops * p.den / (p.num * 1) since QUANTUM_SCALE == DROPS_PER_XRP
  return { num: targetDrops * p.den * (QUANTUM_SCALE / DROPS_PER_XRP), den: p.num };
}

// ---------- schema ----------
const SCHEMA = `
PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS ie_quotes(
  id TEXT PRIMARY KEY, buyer TEXT NOT NULL, sku TEXT NOT NULL, quantity INTEGER NOT NULL,
  policy_version TEXT NOT NULL, currency TEXT NOT NULL, issuer TEXT NOT NULL, receiver TEXT NOT NULL,
  amount_quanta TEXT NOT NULL, target_drops TEXT NOT NULL, min_ledger INTEGER NOT NULL, max_ledger INTEGER NOT NULL,
  memo TEXT NOT NULL UNIQUE, destination_tag INTEGER, max_quanta TEXT, state TEXT NOT NULL, created_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_reservations(
  buyer TEXT NOT NULL, sku TEXT NOT NULL, quote_id TEXT NOT NULL UNIQUE, quantity INTEGER NOT NULL, PRIMARY KEY(buyer, sku, quote_id));
CREATE TABLE IF NOT EXISTS ie_hash_claims(
  hash TEXT PRIMARY KEY, network TEXT NOT NULL, quote_id TEXT NOT NULL, outcome TEXT NOT NULL, claimed_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_receipts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, quote_id TEXT NOT NULL, hash TEXT NOT NULL, buyer TEXT NOT NULL, sku TEXT NOT NULL,
  currency TEXT NOT NULL, issuer TEXT NOT NULL, gross_quanta TEXT NOT NULL, state TEXT NOT NULL, created_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_inventory(
  buyer TEXT NOT NULL, sku TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(buyer, sku));
CREATE TABLE IF NOT EXISTS ie_obligations(
  id TEXT PRIMARY KEY, receipt_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('burn','liquidity')),
  currency TEXT NOT NULL, issuer TEXT NOT NULL, amount_quanta TEXT NOT NULL, state TEXT NOT NULL, evidence_hash TEXT);
CREATE TABLE IF NOT EXISTS ie_quarantine(
  id INTEGER PRIMARY KEY AUTOINCREMENT, quote_id TEXT, hash TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT, created_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_reward_reserve(
  id INTEGER PRIMARY KEY CHECK(id = 1), funded_quanta TEXT NOT NULL, reserved_quanta TEXT NOT NULL, paused INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_reward_events(
  event_id TEXT PRIMARY KEY, account TEXT NOT NULL, job TEXT NOT NULL, day TEXT NOT NULL, quanta TEXT NOT NULL,
  state TEXT NOT NULL, created_ms INTEGER NOT NULL);
INSERT OR IGNORE INTO ie_reward_reserve(id, funded_quanta, reserved_quanta, paused) VALUES(1, '0', '0', 1);
`;

const utcDay = ms => new Date(ms).toISOString().slice(0, 10);
const big = v => BigInt(v);

function openModel({ file = ':memory:', assets, receiver, now = () => Date.now(), policy = {}, currentLedger = () => 1000 } = {}) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const P = { ...DEFAULT_POLICY, ...policy };
  // assets: synthetic allowlist [{ currency:'BURN', issuer:'rSynthetic...', receiver }]
  const allow = new Map((assets || []).map(a => [a.currency + ':' + a.issuer, a]));
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const q = {
    quote: db.prepare('SELECT * FROM ie_quotes WHERE id=?'),
    quoteByMemo: db.prepare('SELECT * FROM ie_quotes WHERE memo=?'),
  };

  function inventoryOf(buyer, sku) { const r = db.prepare('SELECT quantity FROM ie_inventory WHERE buyer=? AND sku=?').get(buyer, sku); return r ? r.quantity : 0; }
  function reservedOf(buyer, sku) { const r = db.prepare('SELECT COALESCE(SUM(quantity),0) n FROM ie_reservations WHERE buyer=? AND sku=?').get(buyer, sku); return Number(r.n); }

  // ---- quotes ----
  function createQuote({ buyer, sku, quantity = 1, currency, issuer, reference, maxTokenAmount = null }) {
    const spec = SKUS[sku];
    if (!spec) return { ok: false, reason: 'unknown_sku' };
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) return { ok: false, reason: 'bad_quantity' };
    if (spec.kind === 'permanent' && quantity !== 1) return { ok: false, reason: 'bad_quantity' };
    if (typeof buyer !== 'string' || !buyer) return { ok: false, reason: 'bad_buyer' };
    const asset = allow.get(currency + ':' + issuer);
    const nowMs = now();
    const bad = checkReference(reference, asset, nowMs, P);
    if (bad) return { ok: false, suspended: true, reason: bad };
    const targetDrops = spec.targetDrops * BigInt(quantity);
    const exact = exactQuoteQuanta(targetDrops, reference.priceXrp);
    const rounded = ceilDiv(exact.num, exact.den * LOT) * LOT;            // round UP once to the next 10-quantum lot
    const addedNum = rounded * exact.den - exact.num;                     // rounding added, in quanta * den
    if (addedNum * 10_000n > BigInt(P.maxRoundingBps) * exact.num) return { ok: false, suspended: true, reason: 'excessive_rounding' };
    if (maxTokenAmount != null) {
      let maxQ; try { maxQ = normalizeTokenAmount(maxTokenAmount); } catch { return { ok: false, reason: 'bad_maximum' }; }
      if (rounded > maxQ) return { ok: false, suspended: true, reason: 'exceeds_user_maximum' };
    }
    try {
      return tx(() => {
        // one unresolved intent per account/SKU: an earlier signed intent might still land, even after expiry
        const open = db.prepare("SELECT id FROM ie_quotes WHERE buyer=? AND sku=? AND state IN ('open','expired_unresolved')").get(buyer, sku);
        if (open) return { ok: false, reason: 'unresolved_intent', quoteId: open.id };
        const have = inventoryOf(buyer, sku) + reservedOf(buyer, sku);
        if (have + quantity * spec.units > spec.capacity) return { ok: false, reason: spec.kind === 'permanent' ? 'already_owned_or_reserved' : 'capacity_exceeded' };
        const id = crypto.randomUUID(), memo = crypto.randomBytes(16).toString('hex').toUpperCase();
        const led = currentLedger();
        db.prepare(`INSERT INTO ie_quotes(id,buyer,sku,quantity,policy_version,currency,issuer,receiver,amount_quanta,target_drops,min_ledger,max_ledger,memo,destination_tag,max_quanta,state,created_ms)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, buyer, sku, quantity, POLICY_VERSION, currency, issuer, receiver, rounded.toString(), targetDrops.toString(),
          led, led + P.quoteLedgerSpan, memo, null, maxTokenAmount != null ? normalizeTokenAmount(maxTokenAmount).toString() : null, 'open', nowMs);
        db.prepare('INSERT INTO ie_reservations(buyer,sku,quote_id,quantity) VALUES(?,?,?,?)').run(buyer, sku, id, quantity * spec.units);
        return { ok: true, quote: publicQuote(q.quote.get(id)), rounding: { exactQuanta: `${exact.num}/${exact.den}`, roundedUpQuanta: (rounded * exact.den - exact.num) === 0n ? '0' : 'up-to-lot' } };
      });
    } catch (e) { if (e instanceof EconomyError) return { ok: false, reason: e.code }; throw e; }
  }

  function publicQuote(r) {
    if (!r) return null;
    return { id: r.id, buyer: r.buyer, sku: r.sku, quantity: r.quantity, policyVersion: r.policy_version, currency: r.currency, issuer: r.issuer,
      receiver: r.receiver, amountQuanta: r.amount_quanta, amountTokens: formatQuanta(big(r.amount_quanta)), targetDrops: r.target_drops,
      minLedger: r.min_ledger, maxLedger: r.max_ledger, memo: r.memo, destinationTag: r.destination_tag, state: r.state, simulated: true };
  }

  // Mark open quotes past LastLedgerSequence as expired but UNRESOLVED: the reservation stays until validated history proves the outcome.
  function expireQuotes() {
    const led = currentLedger();
    return db.prepare("UPDATE ie_quotes SET state='expired_unresolved' WHERE state='open' AND max_ledger < ?").run(led).changes;
  }
  // Resolution after expiry requires complete validated history. landed=false releases the reservation; otherwise the receipt path decides.
  function resolveExpired(quoteId, { historyComplete, landed }) {
    return tx(() => {
      const r = q.quote.get(quoteId);
      if (!r) return { ok: false, reason: 'unknown_quote' };
      if (r.state !== 'expired_unresolved') return { ok: false, reason: 'not_expired' };
      if (!historyComplete) return { ok: false, reason: 'history_incomplete' };
      if (landed) return { ok: false, reason: 'receipt_required' };
      db.prepare("UPDATE ie_quotes SET state='expired_closed' WHERE id=?").run(quoteId);
      db.prepare('DELETE FROM ie_reservations WHERE quote_id=?').run(quoteId);
      return { ok: true };
    });
  }

  function quarantine(quoteId, hash, reason, detail) {
    db.prepare('INSERT INTO ie_quarantine(quote_id,hash,reason,detail,created_ms) VALUES(?,?,?,?,?)').run(quoteId ?? null, hash, reason, detail ?? null, now());
    if (quoteId) db.prepare("UPDATE ie_quotes SET state='quarantined' WHERE id=? AND state IN ('open','expired_unresolved')").run(quoteId);
    return { ok: false, quarantined: true, reason };
  }

  // ---- synthetic receipts ----
  // receipt: independently "fetched" fixture (never from the client in a real system):
  // { hash, network, validated, type, result, sender, destination, currency, issuer, amount (delivered), senderDebit,
  //   partial, paths, memo, destinationTag, ledgerIndex, transferFee, ambiguous }
  function recordReceipt(receipt) {
    if (!receipt || typeof receipt.hash !== 'string' || !receipt.hash) return { ok: false, reason: 'missing_hash' };
    const hash = receipt.hash.toUpperCase();
    return tx(() => {
      const claimed = db.prepare('SELECT * FROM ie_hash_claims WHERE hash=?').get(hash);
      if (claimed) return { ok: false, reason: 'replay', originalOutcome: claimed.outcome };   // global, across all accounts
      const quote = typeof receipt.memo === 'string' ? q.quoteByMemo.get(receipt.memo.toUpperCase()) : null;
      const claim = outcome => db.prepare('INSERT INTO ie_hash_claims(hash,network,quote_id,outcome,claimed_ms) VALUES(?,?,?,?,?)').run(hash, String(receipt.network ?? ''), quote ? quote.id : '', outcome, now());
      const quar = (reason, detail) => { claim('quarantined:' + reason); return quarantine(quote ? quote.id : null, hash, reason, detail); };

      if (!quote) return quar('unknown_memo');
      if (receipt.network !== SYNTHETIC_NETWORK) return quar('wrong_network');
      if (receipt.ambiguous) return quar('ambiguous_receipt');
      if (receipt.validated !== true) return quar('not_validated');
      if (receipt.type !== 'Payment') return quar('not_payment');
      if (receipt.result !== 'tesSUCCESS') { claim('failed'); return { ok: false, reason: 'payment_failed', result: receipt.result }; }
      if (receipt.partial || (Array.isArray(receipt.paths) && receipt.paths.length) || receipt.paths) return quar('partial_or_path_payment');
      if (receipt.transferFee) return quar('unsupported_fee');
      if (!['open', 'expired_unresolved'].includes(quote.state)) return quar('quote_not_open', quote.state);
      if (receipt.sender !== quote.buyer) return quar('binding_sender');
      if (receipt.destination !== quote.receiver) return quar('binding_receiver');
      if ((receipt.destinationTag ?? null) !== (quote.destination_tag ?? null)) return quar('binding_tag');
      if (receipt.currency !== quote.currency || receipt.issuer !== quote.issuer) return quar('wrong_issuer');
      if (!Number.isInteger(receipt.ledgerIndex)) return quar('unknown_ledger');
      if (receipt.ledgerIndex > quote.max_ledger || receipt.ledgerIndex < quote.min_ledger) return quar('late_or_early_receipt');
      let delivered, debit;
      try { delivered = normalizeTokenAmount(receipt.amount); debit = normalizeTokenAmount(receipt.senderDebit ?? receipt.amount); }
      catch (e) { return quar('malformed_amount', e.code); }
      const want = big(quote.amount_quanta);
      if (delivered > want) return quar('overpayment');
      if (delivered < want) return quar('underpayment');
      if (debit !== delivered) return quar('sender_debit_mismatch');

      // exact match: atomic entitlement + global hash claim + two allocation obligations
      const spec = SKUS[quote.sku];
      const res = db.prepare('SELECT quantity FROM ie_reservations WHERE quote_id=?').get(quote.id);
      if (!res) return quar('reservation_missing');
      const have = inventoryOf(quote.buyer, quote.sku);
      if (have + res.quantity > spec.capacity) return quar('capacity_conflict');
      claim('granted');
      const rec = db.prepare(`INSERT INTO ie_receipts(quote_id,hash,buyer,sku,currency,issuer,gross_quanta,state,created_ms) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(quote.id, hash, quote.buyer, quote.sku, quote.currency, quote.issuer, delivered.toString(), 'payment_verified', now());
      const receiptId = Number(rec.lastInsertRowid);
      db.prepare(`INSERT INTO ie_inventory(buyer,sku,quantity) VALUES(?,?,?) ON CONFLICT(buyer,sku) DO UPDATE SET quantity=quantity+excluded.quantity`)
        .run(quote.buyer, quote.sku, res.quantity);
      db.prepare('DELETE FROM ie_reservations WHERE quote_id=?').run(quote.id);
      db.prepare("UPDATE ie_quotes SET state='granted' WHERE id=?").run(quote.id);
      const { burnQuanta, liquidityQuanta } = splitAllocation(delivered);
      db.prepare('INSERT INTO ie_obligations(id,receipt_id,kind,currency,issuer,amount_quanta,state) VALUES(?,?,?,?,?,?,?)')
        .run(`${receiptId}:burn`, receiptId, 'burn', quote.currency, quote.issuer, burnQuanta.toString(), 'burn_allocated');
      db.prepare('INSERT INTO ie_obligations(id,receipt_id,kind,currency,issuer,amount_quanta,state) VALUES(?,?,?,?,?,?,?)')
        .run(`${receiptId}:liquidity`, receiptId, 'liquidity', quote.currency, quote.issuer, liquidityQuanta.toString(), 'liquidity_allocated');
      return { ok: true, receiptId, granted: { sku: quote.sku, units: res.quantity }, grossQuanta: delivered.toString(), burnQuanta: burnQuanta.toString(), liquidityQuanta: liquidityQuanta.toString() };
    });
  }

  // ---- rewards (synthetic, pre-funded reserve; availability is zero until funded) ----
  function fundReserve(quanta) { db.prepare('UPDATE ie_reward_reserve SET funded_quanta=?, paused=0 WHERE id=1').run(big(quanta).toString()); }
  function reserveStatus() {
    const r = db.prepare('SELECT * FROM ie_reward_reserve WHERE id=1').get();
    return { fundedQuanta: r.funded_quanta, reservedQuanta: r.reserved_quanta, availableQuanta: (big(r.funded_quanta) - big(r.reserved_quanta)).toString(), paused: !!r.paused };
  }
  // event: { eventId, account, job, verified, suspicious } - authoritative server fields only; any client amount is ignored.
  function claimReward(event) {
    if (!event || typeof event.eventId !== 'string' || !event.eventId || typeof event.account !== 'string' || !event.account) return { ok: false, reason: 'bad_event' };
    const job = JOBS[event.job];
    if (!job) return { ok: false, reason: 'unknown_job' };
    if (event.verified !== true) return { ok: false, reason: 'not_verified' };
    if (event.suspicious) return { ok: false, reason: 'refused_for_review' };
    const nowMs = now(), day = utcDay(nowMs);
    return tx(() => {
      if (db.prepare('SELECT 1 FROM ie_reward_events WHERE event_id=?').get(event.eventId)) return { ok: false, reason: 'duplicate_event' };   // global dedupe
      const rows = db.prepare('SELECT quanta FROM ie_reward_events WHERE account=? AND day=?').all(event.account, day);
      const used = rows.reduce((a, r) => a + big(r.quanta), 0n);
      if (rows.length >= REWARD_MAX_EVENTS_PER_DAY) return { ok: false, reason: 'daily_event_cap' };
      if (used + job.rewardQuanta > REWARD_MAX_QUANTA_PER_DAY) return { ok: false, reason: 'daily_quanta_cap' };   // no partial reward
      const rs = db.prepare('SELECT * FROM ie_reward_reserve WHERE id=1').get();
      if (rs.paused) return { ok: false, reason: 'reserve_paused' };
      const avail = big(rs.funded_quanta) - big(rs.reserved_quanta);
      if (avail < job.rewardQuanta) return { ok: false, reason: 'reserve_exhausted' };
      db.prepare('UPDATE ie_reward_reserve SET reserved_quanta=? WHERE id=1').run((big(rs.reserved_quanta) + job.rewardQuanta).toString());
      db.prepare('INSERT INTO ie_reward_events(event_id,account,job,day,quanta,state,created_ms) VALUES(?,?,?,?,?,?,?)')
        .run(event.eventId, event.account, job.id, day, job.rewardQuanta.toString(), 'booked', nowMs);
      return { ok: true, quanta: job.rewardQuanta.toString(), state: 'booked', day };
    });
  }
  function rewardDay(account, day = utcDay(now())) {
    const rows = db.prepare('SELECT quanta, state FROM ie_reward_events WHERE account=? AND day=?').all(account, day);
    return { day, events: rows.length, quanta: rows.reduce((a, r) => a + big(r.quanta), 0n).toString(), states: rows.map(r => r.state) };
  }

  const dump = table => db.prepare('SELECT * FROM ' + table).all();
  return { db, close: () => db.close(), createQuote, publicQuote, getQuote: id => publicQuote(q.quote.get(id)), expireQuotes, resolveExpired, recordReceipt,
    inventoryOf, reservedOf, fundReserve, reserveStatus, claimReward, rewardDay, dump, policy: P };
}

module.exports = { openModel, normalizeTokenAmount, normalizeDrops, parseDecimal, splitAllocation, exactQuoteQuanta, formatQuanta, checkReference,
  SKUS, JOBS, POLICY_VERSION, SYNTHETIC_NETWORK, TOKEN_DECIMALS, DEFAULT_POLICY, REWARD_MAX_EVENTS_PER_DAY, REWARD_MAX_QUANTA_PER_DAY, EconomyError };
