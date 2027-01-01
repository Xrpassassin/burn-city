'use strict';
// Pure accounting + idempotency tests for server/city-burn-split.js (no chain, no network).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const S = require('./city-burn-split');

const HOLD = 1000;
const cfgOf = (env = {}) => ({ ...S.config(env), holdMs: HOLD });
function make({ env = {}, test: t = true, db } = {}) {
  const clock = { t: 10_000 };
  const L = S.createLedger({ cfg: cfgOf(env), now: () => clock.t, test: t, db });
  return { L, clock };
}
const rc = (chain, id, gross, extra = {}) => ({ chain, receiptId: id, pay: 'token', player: 'p-' + id, item: 'feed', grossUnits: gross, feeUnits: '0', finalizedAt: 10_000, ...extra });

test('every switch is off by default and native rates are unset (null)', () => {
  const c = S.config({});
  assert.equal(c.master, false); assert.equal(c.kill, false);
  assert.deepEqual({ ...c.chains }, { solana: false, sui: false });
  assert.deepEqual({ ...c.nativeLpBps }, { solana: null, sui: null });
  for (const ch of S.CHAINS) assert.equal(S.isLive(c, ch), false);
  const st = S.status(c);
  assert.equal(st.chains.solana.live, false); assert.equal(st.chains.sui.nativeLpBps, null);
  // a chain needs master + chain flag + private token config, and the kill switch beats all of it
  const on = { CITY_BURN_SPLIT: '1', CITY_BURN_SPLIT_SOLANA: '1', CITY_TOKEN_SOLANA: 'x' };
  assert.equal(S.isLive(S.config(on), 'solana'), true);
  assert.equal(S.isLive(S.config(on), 'sui'), false);
  assert.equal(S.isLive(S.config({ ...on, CITY_BURN_SPLIT_KILL: '1' }), 'solana'), false);
  assert.equal(S.isLive(S.config({ ...on, CITY_BURN_SPLIT: '0' }), 'solana'), false);
  assert.equal(S.isLive(S.config({ ...on, CITY_TOKEN_SOLANA: '' }), 'solana'), false);
  assert.throws(() => S.config({ CITY_NATIVE_LP_BPS_SUI: '50%' }), /invalid_native_lp_bps/);
  assert.throws(() => S.config({ CITY_NATIVE_LP_BPS_SUI: '10001' }), /invalid_native_lp_bps/);
  assert.equal(S.config({ CITY_NATIVE_LP_BPS_SUI: '2500' }).nativeLpBps.sui, 2500);
});

test('with the live switches off (not test mode) the ledger refuses to act', () => {
  const { L } = make({ test: false });
  let granted = 0;
  assert.equal(L.recordReceipt(rc('solana', 'r1', '100'), () => granted++).status, 'disabled');
  assert.equal(L.settle('solana').status, 'disabled');
  assert.equal(granted, 0);
});

test('split: burn floor(net/2), odd smallest unit to the reserve', () => {
  for (const [n, b, r] of [['0', 0n, 0n], ['1', 0n, 1n], ['2', 1n, 1n], ['1001', 500n, 501n],
    ['123456789012345678901234567891', 61728394506172839450617283945n, 61728394506172839450617283946n]]) {
    const s = S.split(n); assert.equal(s.burn, b); assert.equal(s.reserve, r); assert.equal(s.burn + s.reserve, BigInt(n));
  }
  assert.throws(() => S.split('1.5'), /invalid_units/);
  assert.throws(() => S.split(-1n), /invalid_units/);
  assert.equal(S.nativeShare('1000', null), null, 'no rate, no native allocation');
  assert.equal(S.nativeShare('1000', 2500), 250n);
  assert.equal(S.matchingNative('3', { tokenUnits: '2', nativeUnits: '1' }), 2n, 'rounded up');
});

test('duplicate receipts grant once; a failed grant rolls back so the retry grants', () => {
  const { L } = make();
  const grants = [];
  assert.equal(L.recordReceipt(rc('solana', 'r1', '100'), r => grants.push(r.receiptId)).status, 'recorded');
  assert.equal(L.recordReceipt(rc('solana', 'r1', '100'), r => grants.push(r.receiptId)).status, 'duplicate');
  assert.equal(L.recordReceipt(rc('solana', 'r1', '999', { player: 'other' }), r => grants.push(r.receiptId)).status, 'duplicate');
  assert.equal(L.recordReceipt(rc('sui', 'r1', '100'), r => grants.push('sui:' + r.receiptId)).status, 'recorded', 'same id on another chain is separate');
  assert.deepEqual(grants, ['r1', 'sui:r1']);
  assert.throws(() => L.recordReceipt(rc('solana', 'r2', '100'), () => { throw Error('inventory down'); }), /inventory down/);
  assert.equal(L.recordReceipt(rc('solana', 'r2', '100'), r => grants.push(r.receiptId)).status, 'recorded');
  assert.deepEqual(grants, ['r1', 'sui:r1', 'r2']);
  // scope: no XRPL, no wagers / entries / prizes / estates
  assert.equal(L.recordReceipt({ ...rc('solana', 'x', '1'), chain: 'xrpl' }).status, 'chain_out_of_scope');
  for (const item of ['ranked-entry', 'prize', 'bet', 'estate']) assert.equal(L.recordReceipt({ ...rc('solana', 'i' + item, '1'), item }).status, 'invalid');
  assert.equal(L.recordReceipt(rc('solana', 'f', '10', { feeUnits: '11' })).status, 'invalid');
});

test('receipts settle only after the refund window, net of fees and refunds', () => {
  const { L, clock } = make();
  L.recordReceipt(rc('solana', 'a', '1000', { feeUnits: '25' }));
  L.recordReceipt(rc('solana', 'b', '500'));
  L.recordReceipt(rc('solana', 'c', '300'));
  assert.equal(L.refund({ chain: 'solana', receiptId: 'a', refundId: 'ref-a', refundUnits: '100' }).status, 'refunded');
  assert.equal(L.refund({ chain: 'solana', receiptId: 'a', refundId: 'ref-a', refundUnits: '100' }).status, 'duplicate');
  assert.equal(L.refund({ chain: 'solana', receiptId: 'b', refundId: 'ref-b', refundUnits: '501' }).status, 'over_refund');
  assert.equal(L.refund({ chain: 'solana', receiptId: 'c', refundId: 'ref-c', refundUnits: '300' }).status, 'refunded');
  clock.t += HOLD - 1;
  assert.equal(L.settle('solana').status, 'nothing_due');
  clock.t += 1;
  const s = L.settle('solana');
  assert.equal(s.status, 'settled'); assert.equal(s.receipts, 2, 'fully refunded receipt is out');
  assert.equal(s.tokenNet, '1375'); assert.equal(s.burnUnits, '687'); assert.equal(s.reserveUnits, '688');
  assert.equal(L.settle('solana').status, 'nothing_due', 'a receipt is batched once');
});

test('a refund after settlement becomes a carry the next batch absorbs (no un-burn)', () => {
  const { L, clock } = make();
  L.recordReceipt(rc('sui', 'a', '1000'));
  clock.t += HOLD;
  const s1 = L.settle('sui');
  assert.equal(s1.burnUnits, '500');
  assert.equal(L.refund({ chain: 'sui', receiptId: 'a', refundId: 'late', refundUnits: '200' }).status, 'post_settlement_carry');
  L.recordReceipt(rc('sui', 'b', '150', { finalizedAt: clock.t }));
  clock.t += HOLD;
  const s2 = L.settle('sui');
  assert.equal(s2.tokenNet, '0', '150 of the 200 carry absorbed'); assert.equal(s2.burnUnits, '0');
  L.recordReceipt(rc('sui', 'c', '100', { finalizedAt: clock.t }));
  clock.t += HOLD;
  assert.equal(L.settle('sui').tokenNet, '50', 'remaining 50 carry absorbed');
});

test('burn counts only after the supply drop is verified; a failed burn retries once; no double burn', () => {
  const { L, clock } = make();
  L.recordReceipt(rc('solana', 'a', '1001'));
  clock.t += HOLD;
  const { batchId } = L.settle('solana');
  assert.deepEqual(L.burnIntent(batchId), { action: 'submit', units: '500', attempt: 1 });
  assert.equal(L.burnSubmitted(batchId, { tx: 'tx1', supplyBefore: '1000000' }).status, 'submitted');
  assert.equal(L.burnSubmitted(batchId, { tx: 'tx1b', supplyBefore: '1000000' }).status, 'not_submittable', 'no second send while one is in flight');
  assert.equal(L.burnIntent(batchId).action, 'reconcile');
  assert.equal(L.totals('solana').burnVerifiedUnits, '0');
  assert.equal(L.burnResult(batchId, { tx: 'tx1', landed: false }).status, 'failed_retryable');
  assert.equal(L.totals('solana').burnVerifiedUnits, '0', 'failed burn never counts');
  assert.equal(L.burnIntent(batchId).attempt, 2);
  L.burnSubmitted(batchId, { tx: 'tx2', supplyBefore: '1000000' });
  assert.equal(L.burnResult(batchId, { tx: 'tx1', landed: true, burnedUnits: '500', supplyAfter: '999500' }).status, 'not_pending', 'stale tx id ignored');
  assert.equal(L.burnResult(batchId, { tx: 'tx2', landed: true, burnedUnits: '500', supplyAfter: '999500' }).status, 'verified');
  assert.equal(L.burnResult(batchId, { tx: 'tx2', landed: true, burnedUnits: '500', supplyAfter: '999000' }).status, 'not_pending', 'retry of the result is a no-op');
  assert.equal(L.burnIntent(batchId).reason, 'already_burned');
  assert.equal(L.burnSubmitted(batchId, { tx: 'tx3', supplyBefore: '999500' }).status, 'not_submittable');
  const t = L.totals('solana');
  assert.equal(t.burnVerifiedUnits, '500'); assert.equal(t.burnPendingUnits, '0'); assert.equal(t.reservePendingUnits, '501');
});

test('a "burn" that did not reduce supply (e.g. a transfer to a dead address) is held for review', () => {
  const { L, clock } = make();
  L.recordReceipt(rc('sui', 'a', '10'));
  clock.t += HOLD;
  const { batchId } = L.settle('sui');
  L.burnSubmitted(batchId, { tx: 'd1', supplyBefore: '1000' });
  assert.equal(L.burnResult(batchId, { tx: 'd1', landed: true, burnedUnits: '5', supplyAfter: '1000' }).status, 'mismatch');
  assert.equal(L.burnIntent(batchId).reason, 'needs_review');
  assert.equal(L.totals('sui').burnVerifiedUnits, '0'); assert.equal(L.totals('sui').burnReviewUnits, '5');
});

test('native SOL/SUI: never burned; no rate = no allocation; a set rate funds only the native pool side', () => {
  const { L, clock } = make();
  L.recordReceipt({ ...rc('solana', 'n1', '1000'), pay: 'native' });
  clock.t += HOLD;
  const s = L.settle('solana');
  assert.equal(s.burnUnits, '0'); assert.equal(s.nativeNet, '1000'); assert.equal(s.nativeLpUnits, null); assert.equal(s.nativeRate, 'unset');
  assert.equal(L.burnIntent(s.batchId).reason, 'nothing_to_burn');
  assert.equal(L.nativeBudget('solana'), 0n);
  const m = make({ env: { CITY_NATIVE_LP_BPS_SUI: '2500' } });
  m.L.recordReceipt({ ...rc('sui', 'n1', '1003'), pay: 'native' });
  m.clock.t += HOLD;
  const s2 = m.L.settle('sui');
  assert.equal(s2.nativeLpUnits, '250', 'rounded down'); assert.equal(s2.burnUnits, '0');
  assert.equal(m.L.nativeBudget('sui'), 250n);
});

test('LP: insufficient matching inventory queues the batch (no swap); counts only when both sides + position confirmed', () => {
  const { L, clock } = make({ env: { CITY_NATIVE_LP_BPS_SOLANA: '1000' } });
  const pool = { tokenUnits: '1000', nativeUnits: '10' }; // 100 token : 1 native
  L.recordReceipt(rc('solana', 't1', '20000'));
  L.recordReceipt({ ...rc('solana', 'n1', '500'), pay: 'native' });
  clock.t += HOLD;
  const s = L.settle('solana');
  assert.equal(s.reserveUnits, '10000'); assert.equal(s.nativeLpUnits, '50');
  const p1 = L.planDeposit('solana', { pool });
  assert.equal(p1.status, 'insufficient_matching'); assert.equal(p1.nativeRequired, '100'); assert.equal(p1.nativeAvailable, '50');
  assert.equal(L.totals('solana').lpConfirmedTokenUnits, '0'); assert.equal(L.totals('solana').reservePendingUnits, '10000');
  const p2 = L.planDeposit('solana', { pool, approvedInventoryUnits: '50' });
  assert.equal(p2.status, 'ready'); assert.equal(p2.nativeUnits, '100');
  const base = { depositId: 'dep-1', batchIds: p2.batchIds, tokenUnits: p2.tokenUnits, nativeUnits: p2.nativeUnits, position: 'pos-1' };
  assert.equal(L.depositResult('solana', { ...base, tokenDeposited: true, nativeDeposited: false, positionConfirmed: false }).status, 'not_counted');
  assert.equal(L.depositResult('solana', { ...base, tokenDeposited: true, nativeDeposited: true, positionConfirmed: false }).status, 'not_counted');
  assert.equal(L.depositResult('solana', { ...base, tokenUnits: '9999', tokenDeposited: true, nativeDeposited: true, positionConfirmed: true }).status, 'amount_mismatch');
  assert.equal(L.totals('solana').lpConfirmedTokenUnits, '0');
  assert.equal(L.depositResult('solana', { ...base, tokenDeposited: true, nativeDeposited: true, positionConfirmed: true }).status, 'confirmed');
  assert.equal(L.depositResult('solana', { ...base, tokenDeposited: true, nativeDeposited: true, positionConfirmed: true }).status, 'duplicate');
  assert.equal(L.depositResult('solana', { ...base, depositId: 'dep-2', tokenDeposited: true, nativeDeposited: true, positionConfirmed: true }).status, 'batch_mismatch', 'a batch is deposited once');
  const t = L.totals('solana');
  assert.equal(t.lpConfirmedTokenUnits, '10000'); assert.equal(t.lpConfirmedNativeUnits, '100'); assert.equal(t.reservePendingUnits, '0');
  assert.equal(t.nativeBudgetUnits, '0');
});

test('kill switch stops new work but in-flight results still reconcile', () => {
  const db = new DatabaseSync(':memory:');
  const a = make({ db });
  a.L.recordReceipt(rc('solana', 'a', '100'));
  a.clock.t += HOLD;
  const { batchId } = a.L.settle('solana');
  a.L.burnSubmitted(batchId, { tx: 'k1', supplyBefore: '1000' });
  const k = S.createLedger({ db, cfg: { ...cfgOf({ CITY_BURN_SPLIT_KILL: '1' }) }, now: () => a.clock.t, test: true });
  assert.equal(k.recordReceipt(rc('solana', 'b', '100')).status, 'disabled');
  assert.equal(k.settle('solana').status, 'disabled');
  assert.equal(k.burnResult(batchId, { tx: 'k1', landed: false }).status, 'failed_retryable');
  assert.equal(k.burnIntent(batchId).reason, 'disabled', 'no new burn while killed');
  assert.equal(k.burnSubmitted(batchId, { tx: 'k2', supplyBefore: '1000' }).status, 'disabled');
});

test('a reopened ledger file keeps grants, batches and burn state (restart-safe)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbs-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'l.db');
  let db = new DatabaseSync(file), m = make({ db });
  let grants = 0;
  m.L.recordReceipt(rc('sui', 'a', '42'), () => grants++);
  m.clock.t += HOLD;
  const { batchId } = m.L.settle('sui');
  m.L.burnSubmitted(batchId, { tx: 's1', supplyBefore: '100' });
  db.close();
  db = new DatabaseSync(file);
  const L2 = S.createLedger({ db, cfg: cfgOf(), now: () => m.clock.t, test: true });
  assert.equal(L2.recordReceipt(rc('sui', 'a', '42'), () => grants++).status, 'duplicate');
  assert.equal(grants, 1);
  assert.equal(L2.burnIntent(batchId).action, 'reconcile', 'after a crash the adapter must look up s1 before any new send');
  assert.equal(L2.burnResult(batchId, { tx: 's1', landed: true, burnedUnits: '21', supplyAfter: '79' }).status, 'verified');
  db.close();
});

test('dry run (?cityburntest=1) is synthetic and status carries no identifiers', () => {
  const d = S.dryRun();
  assert.equal(d.synthetic, true);
  assert.equal(d.batches.solana.burnUnits, '500'); assert.equal(d.batches.solana.reserveUnits, '501');
  assert.equal(d.batches.sui.nativeLpUnits, null);
  const st = JSON.stringify(S.status(S.config({ CITY_TOKEN_SOLANA: 'SECRET-MINT-ID' })));
  assert.ok(!st.includes('SECRET-MINT-ID'));
});
