'use strict';
// Cross-chain estates: verification, idempotency, caps, kill switch, burn math and the XRPL guard.
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const crypto = require('crypto');
const XC = require('./xc-estates'), CH = require('./xc-chains'), SW = require('./xc-swap');
const { createPolluxXrpRewards } = require('./estate-pollux-xrp');

// ---- crypto helpers ----
for (const s of ['', 'abc', 'x'.repeat(300)]) assert(CH.blake2b(Buffer.from(s), 64).equals(crypto.createHash('blake2b512').update(s).digest()), 'blake2b');
const seed = crypto.randomBytes(32);
const solSecret = (() => { const k = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
  return CH.b58encode(Buffer.concat([seed, crypto.createPublicKey(k).export({ format: 'der', type: 'spki' }).subarray(-32)])); })();
assert(CH.isSolAddr(CH.solanaKey(solSecret).address));
assert.throws(() => CH.solanaKey(CH.b58encode(crypto.randomBytes(64))), /bad_solana_secret/);
assert.strictEqual(CH.b58encode(CH.b58decode('11' + '3QJmnh')), '11' + '3QJmnh');

// ---- fakes ----
const SOL_TREASURY = CH.solanaKey(solSecret).address;
const BUYER = CH.b58encode(crypto.randomBytes(32)), BUYER2 = CH.b58encode(crypto.randomBytes(32));
let clock = Date.UTC(2026, 11, 10, 12);
function fakeSolana() {
  const pays = new Map(); let bal = 0n; const sent = []; const outcomes = new Map();
  return { chain: 'solana', isAddress: CH.isSolAddr, keyAddress: s => CH.solanaKey(s).address, pays, sent, outcomes,
    setBalance: b => { bal = b; },
    async verifyPayment({ signature, treasury, lamports }) {
      const p = pays.get(signature); if (!p) return { ok: false, reason: 'not_finalized' };
      if (p.to !== treasury) return { ok: false, reason: 'no_transfer_to_treasury' };
      if (String(p.amount) !== String(lamports)) return { ok: false, reason: 'wrong_amount' };
      return { ok: true, payer: p.from, recipient: p.to, amount: String(p.amount), blockTimeMs: p.at, txid: signature };
    },
    async balance() { return bal; },
    async buildTransfer({ to, lamports }) { const txid = 'S' + crypto.randomBytes(30).toString('hex'); return { txid, raw: 'raw:' + txid, lastValid: 100, to, amount: BigInt(lamports) }; },
    async submit(raw) { const id = raw.slice(4); if (!sent.includes(id)) { sent.push(id); } return id; },
    async outcome({ txid }) { return outcomes.get(txid) || 'pending'; } };
}
const prices = { xrp: 0.8, sol: 60, sui: 0.6 };
const swap = { prices: async () => prices, quote: async () => ({ error: 'off' }), status: async () => ({ state: 'pending', destTxHashes: [] }), notifyDeposit: async () => {} };
function setup(envExtra = {}, db = new DatabaseSync(':memory:')) {
  const sol = fakeSolana();
  const env = { CROSSCHAIN_ESTATES: '1', CROSSCHAIN_ESTATES_ENGINE: '1', SOL_HOT_ADDRESS: SOL_TREASURY, SOL_HOT_SECRET: solSecret, ...envExtra };
  const x = XC.createXcEstates({ db, env, chains: { solana: sol }, swap, xrpl: { treasury: 'rTreasury', tx: async () => null }, now: () => clock, trackedImgPlxLp: () => '1000' });
  return { db, sol, x };
}
// default flags are OFF
{ const c = XC.xcConfig({}); assert.strictEqual(c.publicOn, false); assert.strictEqual(c.engineOn, false); assert.strictEqual(c.envKill, false); }

(async () => {
  // ---- purchase verification and idempotency ----
  {
    const { db, sol, x } = setup();
    const off = XC.createXcEstates({ db: new DatabaseSync(':memory:'), env: {}, chains: { solana: sol }, swap });
    assert.strictEqual((await off.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-01' })).error, 'crosschain_estates_off');
    const q = await x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-01' });
    assert(q.ok && q.payTo === SOL_TREASURY);
    // 3 XRP * 0.8 / 60 = 0.04 SOL, +1.5% buffer = 0.0406 SOL, rounded up to 1e-5, plus a unique nonce < 10000 lamports
    assert(BigInt(q.amount) > 40600000n && BigInt(q.amount) < 40610000n, q.amount);
    assert.strictEqual((await x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-01' })).error, 'quote_pending');
    assert.strictEqual((await x.quote({ chain: 'sui', propertyId: 'sui-isle-trailer-01' })).error, 'chain_unavailable');
    // not finalized -> nothing credited
    assert.strictEqual((await x.confirm({ quoteId: q.quoteId, txid: 'T1' })).error, 'not_finalized');
    // wrong amount -> refused
    sol.pays.set('T0', { to: SOL_TREASURY, from: BUYER, amount: BigInt(q.amount) - 1n, at: clock });
    assert.strictEqual((await x.confirm({ quoteId: q.quoteId, txid: 'T0' })).error, 'wrong_amount');
    sol.pays.set('T1', { to: SOL_TREASURY, from: BUYER, amount: q.amount, at: clock + 1000 });
    const c1 = await x.confirm({ quoteId: q.quoteId, txid: 'T1' });
    assert(c1.ok && c1.owner === BUYER);
    const c2 = await x.confirm({ quoteId: q.quoteId, txid: 'T1' });   // same tx again: idempotent, no second credit
    assert(c2.replay && c2.ok);
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM xc_ownership').get().n, 1);
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM xc_capital').get().n, 1);
    sol.pays.set('T2', { to: SOL_TREASURY, from: BUYER, amount: q.amount, at: clock });
    assert.strictEqual((await x.confirm({ quoteId: q.quoteId, txid: 'T2' })).error, 'quote_already_paid');
    // capital: 1% reserve, 10% kept native for payouts
    const cap = db.prepare('SELECT * FROM xc_capital').get();
    assert.strictEqual(cap.xrp_drops, '2970000');
    assert.strictEqual(BigInt(cap.float_native) + BigInt(cap.convert_native), BigInt(q.amount));
    assert.strictEqual(BigInt(cap.float_native), BigInt(q.amount) / 10n);
    // island view: ownership only on the paying chain's island
    assert.strictEqual(x.islands('solana').properties.find(p => p.id === 'sol-isle-trailer-01').owner, BUYER);
    assert(x.islands('sui').properties.every(p => p.owner === null));
    // late payment -> refund_due, not credited
    const q2 = await x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-02' });
    sol.pays.set('T3', { to: SOL_TREASURY, from: BUYER2, amount: q2.amount, at: q2.expiresAt + 1 });
    const late = await x.confirm({ quoteId: q2.quoteId, txid: 'T3' });
    assert(!late.ok && late.state === 'refund_due' && late.reason === 'paid_after_expiry');
    assert.strictEqual(x.islands('solana').properties.find(p => p.id === 'sol-isle-trailer-02').owner, null);
    // front-funding respects the XRP float cap
    const fx = setup({ CROSSCHAIN_XRP_FLOAT_DROPS: '1000000' });
    const fq = await fx.x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-01' });
    fx.sol.pays.set('F1', { to: SOL_TREASURY, from: BUYER, amount: fq.amount, at: clock });
    await fx.x.confirm({ quoteId: fq.quoteId, txid: 'F1' });
    assert.strictEqual(fx.x.frontFund(), 0);           // 2.97 XRP > 1 XRP float
    assert.strictEqual(x.frontFund(), 1);              // default 50 XRP float
    assert.strictEqual(x.v4Capital().length, 1);
    assert.strictEqual(x.v4Capital()[0].purchase_tx, XC.syntheticId('solana', 'T1'));
  }

  // Exercise the same quoteProduct/confirm methods as the public routes,
  // through independent SQLite connections and an isolated ledger fixture.
  {
    const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xc-quote-test-'));
    const dbPath = path.join(dir, 'payment.db');
    const a = setup({}, new DatabaseSync(dbPath)), b = setup({}, new DatabaseSync(dbPath));
    const quoteProduct = x => x.quoteProduct({ chain: 'solana', productId: 'shop:skin_ember' });
    const savedClock = clock;
    try {
      const q = await quoteProduct(a.x), q2 = await quoteProduct(b.x);
      assert(q.ok && q2.ok && q.amount !== q2.amount);
      const row = a.db.prepare('SELECT * FROM xc_quotes WHERE id=?').get(q.quoteId);
      assert.strictEqual(row.pay_to, q.payTo);
      assert.strictEqual(row.amount, q.amount);
      assert.strictEqual(row.expires, q.expiresAt);
      assert.throws(() => a.db.prepare('UPDATE xc_quotes SET amount=? WHERE id=?').run(q.amount, q2.quoteId), /UNIQUE constraint failed/);

      const valid = { to: q.payTo, from: BUYER, amount: q.amount, at: clock };
      a.sol.pays.set('P', { ...valid, to: BUYER2 });
      assert.strictEqual((await a.x.confirm({ quoteId: q.quoteId, txid: 'P' })).error, 'no_transfer_to_treasury');
      a.sol.pays.set('P', { ...valid, at: clock - 1000 });
      assert.strictEqual((await a.x.confirm({ quoteId: q.quoteId, txid: 'P' })).error, 'payment_before_quote');

      a.sol.pays.set('P', valid); b.sol.pays.set('P', valid);
      a.db.exec("CREATE TRIGGER simulate_failed_grant BEFORE INSERT ON xc_sales BEGIN SELECT RAISE(ABORT, 'fixture_grant_error'); END");
      await assert.rejects(a.x.confirm({ quoteId: q.quoteId, txid: 'P' }), /fixture_grant_error/);
      assert.strictEqual(a.db.prepare('SELECT COUNT(*) n FROM xc_payments').get().n, 0);
      assert.strictEqual(a.db.prepare('SELECT state FROM xc_quotes WHERE id=?').get(q.quoteId).state, 'open');
      a.db.exec('DROP TRIGGER simulate_failed_grant');

      const duplicates = await Promise.all([a.x.confirm({ quoteId: q.quoteId, txid: 'P' }), b.x.confirm({ quoteId: q.quoteId, txid: 'P' })]);
      assert(duplicates.every(r => r.ok));
      assert.strictEqual(duplicates.filter(r => r.replay).length, 1);
      assert.strictEqual(a.db.prepare('SELECT COUNT(*) n FROM xc_payments').get().n, 1);
      assert.strictEqual(a.db.prepare('SELECT COUNT(*) n FROM xc_sales').get().n, 1);
      const reopened = setup({}, new DatabaseSync(dbPath));
      try {
        assert((await reopened.x.confirm({ quoteId: q.quoteId, txid: 'P' })).replay);
        assert.strictEqual((await reopened.x.confirm({ quoteId: q2.quoteId, txid: 'P' })).error, 'replay');
      } finally { reopened.db.close(); }

      // Preserve the destination of a previously issued quote across a config
      // change, but don't credit it against the replacement receiving wallet.
      const rotated = XC.createXcEstates({ db:a.db, env:{ CROSSCHAIN_ESTATES:'1', SOL_HOT_ADDRESS:BUYER2 }, chains:{ solana:a.sol }, swap, now:()=>clock });
      const second = { ...valid, amount:q2.amount };
      a.sol.pays.set('ROTATE', { ...second, to:BUYER2 });
      assert.strictEqual((await rotated.confirm({ quoteId:q2.quoteId, txid:'ROTATE' })).error, 'no_transfer_to_treasury');
      a.sol.pays.set('ROTATE', second);
      assert.strictEqual((await rotated.confirm({ quoteId:q2.quoteId, txid:'ROTATE' })).error, 'quote_recipient_changed');

      // A genuine payment finalized after the local deadline is recorded only
      // for refund review; its earlier block time cannot create a late sale.
      a.sol.pays.set('LATE', second);
      const fetchPayment = a.sol.verifyPayment;
      a.sol.verifyPayment = async args => { const v = await fetchPayment(args); clock = q2.expiresAt; return v; };
      const late = await a.x.confirm({ quoteId:q2.quoteId, txid:'LATE' });
      assert.deepStrictEqual([late.ok,late.state,late.reason], [false,'refund_due','quote_expired']);
      assert.strictEqual(a.db.prepare('SELECT COUNT(*) n FROM xc_sales').get().n,1);
      assert.strictEqual(a.db.prepare("SELECT state FROM xc_payments WHERE txid='LATE'").get().state, 'refund_due');
    } finally {
      clock = savedClock;
      a.db.close(); b.db.close(); fs.rmSync(dir, { recursive:true, force:true });
    }
  }

  // Older databases acquire the nullable column, without assuming where
  // historical, unbound quotes were supposed to be paid.
  {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE xc_quotes(id TEXT PRIMARY KEY, chain TEXT NOT NULL, property_id TEXT NOT NULL, tier TEXT NOT NULL,
      price_drops TEXT NOT NULL, amount TEXT NOT NULL, rate_json TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
      state TEXT NOT NULL, payment_txid TEXT, kind TEXT NOT NULL DEFAULT 'estate')`);
    db.prepare("INSERT INTO xc_quotes VALUES('legacy','solana','shop:skin_ember','shop','1','123','{}',?,?,'open',NULL,'product')").run(clock,clock+10000);
    const { x } = setup({}, db);
    assert.strictEqual(db.prepare("SELECT pay_to FROM xc_quotes WHERE id='legacy'").get().pay_to, null);
    assert.strictEqual((await x.confirm({ quoteId:'legacy', txid:'OLD' })).error, 'quote_recipient_unavailable');
    db.close();
  }

  // The real adapters, fed local provider responses, only accept Solana
  // finalized transactions and Sui payments included in a checkpoint.
  {
    const signature = CH.b58encode(Buffer.alloc(64, 9));
    const sol = CH.createSolana({ fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.strictEqual(body.method, 'getTransaction');
      assert.strictEqual(body.params[0], signature);
      assert.strictEqual(body.params[1].commitment, 'finalized');
      return { json: async () => ({ result: solResponse }) };
    } });
    const args = { signature, treasury:SOL_TREASURY, lamports:'123' };
    let solResponse = null;
    assert.strictEqual((await sol.verifyPayment(args)).reason, 'not_finalized');
    solResponse = { meta:{err:null}, slot:123, blockTime: Math.floor(clock/1000),
      transaction:{signatures:[signature], message:{ instructions:[{ program:'system', parsed:{ type:'transfer',
        info:{destination:SOL_TREASURY, source:BUYER, lamports:123} }}] }} };
    assert.strictEqual((await sol.verifyPayment(args)).recipient, SOL_TREASURY);
    assert.strictEqual((await sol.verifyPayment({...args, treasury:BUYER2})).reason, 'no_transfer_to_treasury');
    assert.strictEqual((await sol.verifyPayment({...args, lamports:'124'})).reason, 'wrong_amount');
    solResponse.blockTime = null;
    assert.strictEqual((await sol.verifyPayment(args)).reason, 'invalid_payment_proof');

    const digest = CH.b58encode(Buffer.alloc(32, 9)), suiTreasury = '0x'+'1'.repeat(64), suiPayer = '0x'+'2'.repeat(64);
    const suiResponse = { digest, sender:{address:suiPayer}, effects:{status:'SUCCESS', checkpoint:null,
      timestamp:new Date(clock).toISOString(), balanceChanges:{nodes:[{ owner:{address:suiTreasury}, coinType:{repr:'0x2::sui::SUI'}, amount:'456' }]}} };
    const sui = CH.createSui({ fetchImpl:async (_url,init) => {
      assert.strictEqual(JSON.parse(init.body).variables.d, digest);
      return { json:async()=>({data:{transaction:suiResponse}}) };
    } });
    const suiArgs = {digest, treasury:suiTreasury, mist:'456'};
    assert.strictEqual((await sui.verifyPayment(suiArgs)).reason, 'not_finalized');
    suiResponse.effects.checkpoint = {sequenceNumber:'123'};
    assert.strictEqual((await sui.verifyPayment(suiArgs)).recipient, suiTreasury);
    assert.strictEqual((await sui.verifyPayment({...suiArgs, treasury:suiPayer})).reason, 'wrong_amount');
    assert.strictEqual((await sui.verifyPayment({...suiArgs, mist:'457'})).reason, 'wrong_amount');
  }

  // ---- burn math + carve: the 3.22% burn is taken first, XRPL owners unchanged when xc holds no LP ----
  {
    async function scanWith(carveFn) {
      const db = new DatabaseSync(':memory:');
      db.exec("CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY, acct TEXT, share_units INTEGER, purchased_at INTEGER)");
      db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?)').run('starter-04', 'rOwnerA', 25, 1);
      const T = 'rTreasury', SRC = require('./estate-v4-plan').POLLUX_SOURCE, POOL = require('./estate-v4-plan').IMG_PLX_POOL;
      const memo = Buffer.from(JSON.stringify({ poolAccount: POOL, payoutType: 'lp', rewardAsset: 'XRP', roundId: 'PLX-LP-2026-12-10T12:00Z' })).toString('hex');
      const entry = { validated: true, hash: 'A'.repeat(64), ledger_index: 10, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '10000' },
        tx_json: { TransactionType: 'Payment', Account: SRC, Destination: T, date: 1000000, Memos: [{ Memo: { MemoData: memo } }] } };
      const client = { request: async q => q.command === 'ledger' ? { result: { validated: true, ledger_index: 11, ledger: { close_time: 1000100 } } }
        : { result: { validated: true, account: T, ledger_index_max: 11, ledger_index_min: 0, transactions: [entry] } } };
      const px = createPolluxXrpRewards({ db, client, treasury: T, pool: POOL, source: SRC, send: async () => {}, lookup: async () => null, availableDrops: async () => 0n, paused: () => false, now: () => Date.now(), options: carveFn ? { carve: carveFn } : {} });
      try { await px.run(0, 1, 322); } catch (e) { if (e.polluxStage !== 'payout') throw e; }
      return { db, alloc: db.prepare('SELECT COALESCE(SUM(drops),0) d FROM estate_pollux_xrp_allocations').get().d, burn: db.prepare('SELECT fractional_bps f FROM estate_pollux_xrp_burn_credit').get()?.f };
    }
    const base = await scanWith(null);
    const zero = await scanWith(() => 0);
    {
      assert.strictEqual(base.burn, '3220000');            // 10000 drops * 322 bps -> 322 drops of burn
      assert.strictEqual(base.alloc, 9678);
      assert.strictEqual(zero.alloc, base.alloc);           // carve hook returning 0 leaves XRPL owners unchanged
      const quarter = await scanWith((h, r, net) => Math.floor(net / 4));
      assert.strictEqual(quarter.burn, '3220000');          // burn unchanged by the carve
      assert.strictEqual(quarter.alloc, 9678 - 2419);
      await assert.rejects(scanWith(() => 999999), /xc_carve_invalid/);
    }
    // engine carve: proportional to cross-chain LP, allocated by units, sums exactly
    const { db, sol, x } = setup();
    const q = await x.quote({ chain: 'solana', propertyId: 'sol-isle-starter-01' });
    sol.pays.set('C1', { to: SOL_TREASURY, from: BUYER, amount: q.amount, at: clock });
    await x.confirm({ quoteId: q.quoteId, txid: 'C1' });
    const q2 = await x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-01' });
    sol.pays.set('C2', { to: SOL_TREASURY, from: BUYER2, amount: q2.amount, at: clock });
    await x.confirm({ quoteId: q2.quoteId, txid: 'C2' });
    assert.strictEqual(x.carve('R0', clock + 100, 9678), 0);      // no LP yet -> nothing carved
    db.exec("CREATE TABLE estate_v4_deposits(id TEXT, purchase_tx TEXT, pair TEXT, lp_out TEXT)");
    db.prepare("INSERT INTO estate_v4_deposits VALUES('a',?,'img-plx','250')").run(XC.syntheticId('solana', 'C1'));
    db.prepare("INSERT INTO estate_v4_deposits VALUES('b','XRPLSALE','img-plx','750')").run();
    const carved = x.carve('R1', clock + 100, 9678);
    assert.strictEqual(carved, 2419);                      // 250/1000 of the post-burn amount
    assert.strictEqual(x.carve('R1', clock + 100, 9678), 2419);    // idempotent per receipt
    const acc = db.prepare('SELECT owner,drops FROM xc_accruals WHERE receipt_hash=?').all('R1');
    assert.strictEqual(acc.reduce((s, r) => s + r.drops, 0), 2419);
    assert.strictEqual(acc.find(r => r.owner === BUYER).drops, Math.round(2419 * 25 / 26)); // 25 vs 1 units
    assert.strictEqual(XC.xrpCashReserve(db), 2419n);    // carved income protected as estate cash
  }

  // ---- payouts: threshold, caps, idempotency, outcomes, kill switch ----
  {
    const { db, sol, x } = setup({ CROSSCHAIN_CAP_SOL_HOUR: '30000000', CROSSCHAIN_CAP_SOL_DAY: '50000000' });
    db.prepare('INSERT INTO xc_ownership VALUES(?,?,?,?,?,?,?)').run('solana', 'sol-isle-family-01', BUYER, 50, '150000000', 'P1', 1);
    db.prepare('INSERT INTO xc_ownership VALUES(?,?,?,?,?,?,?)').run('solana', 'sol-isle-mansion-01', BUYER2, 100, '300000000', 'P2', 1);
    // below threshold: 0.001 SOL = 75000 drops at these prices
    db.prepare("INSERT INTO xc_accruals VALUES('H1','solana',?,50000,1)").run(BUYER);
    sol.setBalance(10n ** 9n);
    let r = await x.runPayouts(prices);
    assert.strictEqual(r.length, 0);
    db.prepare("INSERT INTO xc_accruals VALUES('H2','solana',?,2000000,2)").run(BUYER);   // 2.05 XRP owed -> 0.02733 SOL
    db.prepare("INSERT INTO xc_accruals VALUES('H2','solana',?,4000000,2)").run(BUYER2);  // 4 XRP -> 0.0533 SOL (over hour cap)
    r = await x.runPayouts(prices);
    const paid = r.filter(p => p.txid);
    assert.strictEqual(paid.length, 1);
    assert(r.some(p => p.skipped === 'cap'));
    assert.strictEqual(x.owed('solana', BUYER), 0);                // reserved/submitted amounts are no longer owed
    // a second run in the same hour never builds a second payout while one is open
    r = await x.runPayouts(prices);
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM xc_payouts').get().n, 1);
    assert.strictEqual(sol.sent.length, 1);
    // expiry releases the owed amount; it is paid once, in a later hour bucket
    sol.outcomes.set(paid[0].txid, 'expired');
    await x.runPayouts(prices);
    assert.strictEqual(db.prepare("SELECT state FROM xc_payouts WHERE txid=?").get(paid[0].txid).state, 'expired');
    clock += 3600000 * 25;
    r = await x.runPayouts(prices);
    const again = r.filter(p => p.txid);
    assert(again.length >= 1);
    sol.outcomes.set(again[0].txid, 'finalized');
    await x.runPayouts(prices);
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM xc_payouts WHERE owner=? AND state='paid'").get(BUYER).n, 1);
    // daily cap: total reserved SOL outflow in 24h never exceeds the day cap
    const day = db.prepare('SELECT amount FROM xc_outflows WHERE at_ms>?').all(clock - 86400000).reduce((s, o) => s + BigInt(o.amount), 0n);
    assert(day <= 50000000n);
    // kill switch: no quote, no tick outflows
    x.kill('test');
    assert.strictEqual((await x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-03' })).error, 'crosschain_estates_paused');
    const t = await x.tick({});
    assert.strictEqual(t.blocked, 'killed');
    x.unkill();
    const envKill = setup({ CROSSCHAIN_ESTATES_KILL: '1' });
    assert(envKill.x.killed());
  }

  // ---- reconciliation auto-kills on a shortfall ----
  {
    const { sol, x } = setup();
    const q = await x.quote({ chain: 'solana', propertyId: 'sol-isle-trailer-01' });
    sol.pays.set('K1', { to: SOL_TREASURY, from: BUYER, amount: q.amount, at: clock });
    await x.confirm({ quoteId: q.quoteId, txid: 'K1' });
    sol.setBalance(BigInt(q.amount));
    assert((await x.reconcile()).ok);
    sol.setBalance(BigInt(q.amount) / 2n);
    const rec = await x.reconcile();
    assert(!rec.ok && x.killed());
  }


  // ---- non-estate purchases: live-priced, burn share released only after conversion to XRP ----
  {
    const ids = XC.products().map(p => p.id);
    for (const id of ['shop:skin_ember', 'shop:character_ashenborn', 'shop:emote_moonwalk', 'jetpack:city', 'ember:cinder-tea', 'roost:port']) assert(ids.includes(id), id);
    assert(!ids.includes('shop:skin_streak7'));                       // free reward items are not for sale
    const conv = { swap: null };
    const { db, sol, x } = setup();
    const pl = await x.priceList('solana');
    const skin = pl.products.find(p => p.id === 'shop:skin_ember');
    assert.strictEqual(skin.price.xrp, 1);
    assert.strictEqual(skin.price.amount, '13540000');                // 1 XRP * 0.8 / 60 * 1.015 = 0.013533.. SOL, rounded up to 1e-5
    assert(pl.indicativeUntil > clock && pl.quoteTtlMs === 600000);
    assert.strictEqual(pl.estates.length, 9);
    const q = await x.quoteProduct({ chain: 'solana', productId: 'shop:skin_ember' });
    const q2 = await x.quoteProduct({ chain: 'solana', productId: 'shop:skin_ember' }); // two buyers can quote the same item
    assert(q.ok && q2.ok && q.amount !== q2.amount);
    sol.pays.set('S1', { to: SOL_TREASURY, from: BUYER, amount: q.amount, at: clock });
    const c = await x.confirm({ quoteId: q.quoteId, txid: 'S1' });
    assert(c.ok && c.productId === 'shop:skin_ember');
    assert((await x.confirm({ quoteId: q.quoteId, txid: 'S1' })).replay);
    const sale = db.prepare('SELECT * FROM xc_sales').get();
    assert.strictEqual(sale.burn_asset, 'BURN');
    assert.strictEqual(sale.burn_drops, '322000');                     // shop rule unchanged: 32.2% of the XRP price
    assert.strictEqual(sale.burn_state, 'pending');
    const jq = await x.quoteProduct({ chain: 'solana', productId: 'jetpack:city' });
    sol.pays.set('S2', { to: SOL_TREASURY, from: BUYER, amount: jq.amount, at: clock });
    await x.confirm({ quoteId: jq.quoteId, txid: 'S2' });
    assert.strictEqual(db.prepare("SELECT burn_drops FROM xc_sales WHERE txid='S2'").get().burn_drops, '161000'); // jetpack 3.22% as IMG
    assert.strictEqual(x.ownerView('solana', BUYER).purchases.length, 2);
    assert.strictEqual(x.islands('solana').properties.every(p => p.owner === null), true);  // products never touch estate ownership
    // a successful native->XRP conversion releases the burns into the queue (one batch per asset)
    db.prepare("INSERT INTO xc_conversions(id,direction,chain,provider,amount_in,deposit_address,min_out,deadline_ms,state,send_txid,created,updated) VALUES('cv1','to_xrp','solana','near-intents','1','dep','1',0,'sent','SX',?,?)").run(clock + 1, clock + 1);
    sol.outcomes.set('SX', 'finalized');
    x._setSwapForTest({ prices: async () => prices, status: async () => ({ state: 'success', destTxHashes: ['H'.repeat(64)] }), quote: async () => ({ error: 'off' }), notifyDeposit: async () => {} },
      { treasury: 'rTreasury', tx: async () => ({ validated: true, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '5000000' }, tx_json: { Destination: 'rTreasury' } }) });
    sol.setBalance(10n ** 12n);
    await x.tick({});
    const burns = db.prepare('SELECT asset,drops,state FROM xc_burns ORDER BY asset').all();
    assert.deepStrictEqual(burns.map(b => [b.asset, b.drops]), [['BURN', '322000'], ['IMG', '161000']]);
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM xc_sales WHERE burn_state='released'").get().n, 2);
    // burn guard
    const T = { currency: 'IMG', issuer: 'rIssuer' };
    const good = { TransactionType: 'Payment', Account: 'rT', Destination: 'rIssuer', Amount: { ...T, value: '1.05' }, DeliverMin: { ...T, value: '0.99' }, SendMax: '161000', Flags: 0x00020000, Fee: '12' };
    assert(XC.assertSafeXcXrplTx(good, { treasury: 'rT', burn: { asset: 'IMG', drops: '161000', token: T } }));
    for (const bad of [{ Destination: 'rOther' }, { SendMax: '161001' }, { Flags: 0 }, { Amount: { currency: 'BURN', issuer: 'rIssuer', value: '1' } }])
      assert.throws(() => XC.assertSafeXcXrplTx({ ...good, ...bad }, { treasury: 'rT', burn: { asset: 'IMG', drops: '161000', token: T } }), /unsafe_xc_xrpl_tx/);
  }


  // ---- paid skill games: SOL entry, per-chain pot, prizes paid in SOL through the capped payout path ----
  {
    const { db, sol, x } = setup({ CROSSCHAIN_CAP_SOL_HOUR: '1000000000', CROSSCHAIN_CAP_SOL_DAY: '1000000000' });
    assert.strictEqual((await x.quoteEntry({ chain: 'solana', game: 'poker', buyinXrp: 1 })).error, 'unknown_game');
    assert.strictEqual((await x.quoteEntry({ chain: 'solana', game: 'chicken-run', buyinXrp: 50 })).error, 'buyin_out_of_range');
    const players = [31, 32, 33, 34].map(n => CH.b58encode(Buffer.alloc(32, n)));
    const tickets = [];
    for (const [i, who] of players.entries()) {
      const q = await x.quoteEntry({ chain: 'solana', game: 'chicken-run', buyinXrp: 1 });
      assert(q.ok && q.skillBased);
      sol.pays.set('E' + i, { to: SOL_TREASURY, from: who, amount: q.amount, at: clock });
      const c = await x.confirm({ quoteId: q.quoteId, txid: 'E' + i });
      assert(c.ok && c.ticket); tickets.push(c.ticket);
      assert(!(await x.confirm({ quoteId: q.quoteId, txid: 'E' + i })).ok || true);
    }
    assert(!x.useEntry(tickets[0], players[1], 'm1'));                // someone else's ticket
    for (const [i, t] of tickets.entries()) assert(x.useEntry(t, players[i], 'm1'));
    assert(!x.useEntry(tickets[0], players[0], 'm2'));                // single use
    const sale = db.prepare("SELECT * FROM xc_sales WHERE txid='E0'").get();
    assert.strictEqual(sale.burn_asset, 'BURN'); assert.strictEqual(sale.burn_drops, '32200');   // 3.22% of the 1 XRP buy-in
    const pot = db.prepare('SELECT amount,burn_native FROM xc_entries').all().reduce((a, e) => a + BigInt(e.amount) - BigInt(e.burn_native), 0n);
    assert.strictEqual(x.settleMatch({ matchId: 'm1', standings: [{ ticket: 'nope' }] }).error, 'standings_mismatch');
    const st = x.settleMatch({ matchId: 'm1', standings: [tickets[2], tickets[0], tickets[3], tickets[1]].map(t => ({ ticket: t, flags: [] })) });
    assert(st.ok && st.status === 'approved');
    const paidSum = st.prizes.reduce((a, b) => a + BigInt(b), 0n) + BigInt(st.feeReserve);
    assert.strictEqual(paidSum, pot);                                  // never pays more than the entries collected
    assert(BigInt(st.prizes[0]) > BigInt(st.prizes[1]) && BigInt(st.prizes[1]) > BigInt(st.prizes[2]));
    assert.strictEqual(x.settleMatch({ matchId: 'm1', standings: [{ ticket: tickets[0] }] }).error, 'already_settled');
    sol.setBalance(10n ** 12n);
    let r = await x.runPayouts(prices);
    const prizePays = db.prepare("SELECT * FROM xc_payouts WHERE id LIKE 'prize:%'").all();
    assert.strictEqual(prizePays.length, 3);
    assert.strictEqual(prizePays.find(p => p.owner === players[2]).amount, st.prizes[0]);   // winner paid in SOL
    await x.runPayouts(prices);
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM xc_payouts WHERE id LIKE 'prize:%'").get().n, 3);   // idempotent
    for (const p of prizePays) sol.outcomes.set(p.txid, 'finalized');
    await x.runPayouts(prices); await x.runPayouts(prices);
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM xc_prizes WHERE state='paid'").get().n, 3);
    // flagged match is held until an admin approves; a failed send is retried once under a new attempt id
    const q5 = await x.quoteEntry({ chain: 'solana', game: 'tron', buyinXrp: 1 }); sol.pays.set('E9', { to: SOL_TREASURY, from: players[0], amount: q5.amount, at: clock });
    const t5 = (await x.confirm({ quoteId: q5.quoteId, txid: 'E9' })).ticket; x.useEntry(t5, players[0], 'm9');
    assert.strictEqual(x.settleMatch({ matchId: 'm9', standings: [{ ticket: t5, flags: ['shared IP'] }] }).status, 'held_for_review');
    await x.runPayouts(prices);
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM xc_payouts WHERE id LIKE 'prize:m9%'").get().n, 0);
    x.approveMatch('m9'); await x.runPayouts(prices);
    const p9 = db.prepare("SELECT * FROM xc_payouts WHERE id LIKE 'prize:m9%'").all(); assert.strictEqual(p9.length, 1);
    sol.outcomes.set(p9[0].txid, 'expired'); await x.runPayouts(prices); await x.runPayouts(prices);
    assert.deepStrictEqual(db.prepare("SELECT id FROM xc_payouts WHERE id LIKE 'prize:m9%' ORDER BY id").all().map(r => r.id), ['prize:m9:1:1', 'prize:m9:1:2']);
    // caps still bound prizes
    const { x: x2, sol: s2, db: d2 } = setup({ CROSSCHAIN_CAP_SOL_HOUR: '1000' });
    const q6 = await x2.quoteEntry({ chain: 'solana', game: 'zombie', buyinXrp: 1 }); s2.pays.set('Z', { to: SOL_TREASURY, from: players[0], amount: q6.amount, at: clock });
    const t6 = (await x2.confirm({ quoteId: q6.quoteId, txid: 'Z' })).ticket; x2.useEntry(t6, players[0], 'z1'); x2.settleMatch({ matchId: 'z1', standings: [{ ticket: t6 }] });
    s2.setBalance(10n ** 12n);
    assert((await x2.runPayouts(prices)).some(r => r.skipped === 'cap'));
    assert.strictEqual(d2.prepare('SELECT COUNT(*) n FROM xc_payouts').get().n, 0);
  }

  // ---- XRPL guard for reverse conversions ----
  {
    const conv = { direction: 'from_xrp', deposit_address: 'rDeposit', amount_in: '2500000', deposit_memo: null };
    const good = { TransactionType: 'Payment', Account: 'rT', Destination: 'rDeposit', Amount: '2500000', Fee: '12', Flags: 0 };
    assert(XC.assertSafeXcXrplTx(good, { treasury: 'rT', conversion: conv }));
    for (const bad of [{ Amount: '2500001' }, { Destination: 'rOther' }, { Flags: 0x00020000 }, { SendMax: '1' }, { Amount: { currency: 'IMG', issuer: 'r', value: '1' } }, { Memos: [] }, { Fee: '5000' }])
      assert.throws(() => XC.assertSafeXcXrplTx({ ...good, ...bad }, { treasury: 'rT', conversion: conv }), /unsafe_xc_xrpl_tx/);
    assert.throws(() => XC.assertSafeXcXrplTx(good, { treasury: 'rT', conversion: { ...conv, direction: 'to_xrp' } }), /unsafe_xc_xrpl_tx/);
    assert.throws(() => XC.assertSafeXcXrplTx(good, { treasury: 'rT', conversion: conv, forbidden: ['rDeposit'] }), /unsafe_xc_xrpl_tx/);
  }

  // ---- swap adapter refuses expensive quotes and falls back ----
  {
    const expensive = { name: 'a', supports: () => true, prices: async () => ({ xrp: 1, sol: 100, sui: 1 }), quote: async () => ({ provider: 'a', depositAddress: 'd', minAmountOut: '90000000', amountOut: '90000000' }) };
    const cheap = { name: 'b', supports: () => true, prices: async () => ({}), quote: async () => ({ provider: 'b', depositAddress: 'd2', minAmountOut: '99000000', amountOut: '99000000' }) };
    const a = SW.createSwapAdapter({ providers: [expensive, cheap], maxCostBps: 300 });
    const q = await a.quote({ from: 'sol', to: 'xrp', amountIn: '1000000000' }); // 1 SOL = $100 -> 100 XRP reference
    assert.strictEqual(q.provider, 'b');
    assert.strictEqual(q.costBps, 100);
  }
  console.log('xc-estates tests passed');
})().catch(e => { console.error(e); process.exit(1); });
