// Shared chain rehearsal for server/city-burn-split.js. A chain adapter does the I/O; this drives the
// real ledger (in-memory, test mode: the live switches stay off) through the edge cases and returns
// an evidence object. Neutral TESTCITY token only; no real assets, addresses or keys.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../../server/city-burn-split.js');

const eq = (a, b, msg) => { if (String(a) !== String(b)) throw Error(`${msg}: expected ${b}, got ${a}`); };

export async function runScenario(A, log = console.log) {
  const chain = A.chain;
  const ev = { chain, network: A.network, token: 'TESTCITY (neutral test token)', steps: [] };
  const step = (name, data) => { ev.steps.push({ name, ...data }); log(`[${chain}] ${name}`, JSON.stringify(data)); };
  let clock = Date.now();
  const L = S.createLedger({ cfg: { ...S.config({}), holdMs: 0 }, now: () => clock, test: true });
  const grants = [];
  const grant = r => grants.push(r.receiptId);

  await A.setup();
  step('setup', await A.describe());

  // 1. holder burn proof (chain-specific: who may burn, and does supply fall)
  step('holder_burn', await A.holderBurnProof());

  // 2. purchases in TESTCITY + one native purchase; receipts keyed by tx id
  const s0 = await A.supply();
  const p1 = await A.pay(0, 1001n), p2 = await A.pay(1, 300n), p3 = await A.pay(0, 2000n);
  const pn = await A.payNative(1, A.nativeSample);
  const rec = (id, gross, item, pay = 'token') => L.recordReceipt({ chain, receiptId: id, pay, player: 'tester', item, grossUnits: String(gross), feeUnits: '0', finalizedAt: clock }, grant);
  eq(rec(p1, 1001n, 'feed').status, 'recorded', 'p1');
  eq(rec(p1, 1001n, 'feed').status, 'duplicate', 'duplicate receipt');
  eq(rec(p2, 300n, 'cosmetic').status, 'recorded', 'p2');
  eq(rec(p3, 2000n, 'feed').status, 'recorded', 'p3');
  eq(rec(pn, A.nativeSample, 'cosmetic', 'native').status, 'recorded', 'native');
  eq(grants.length, 4, 'items granted once per receipt');
  eq(await A.supply(), s0, 'payments are transfers: supply unchanged');
  step('purchases', { receipts: [p1, p2, p3, pn], duplicateRejected: true, grants: grants.length });

  // 3. refunds: full on p2, partial (200) on p3, both paid back on chain
  const r2 = await A.refund(1, 300n), r3 = await A.refund(0, 200n);
  eq(L.refund({ chain, receiptId: p2, refundId: r2, refundUnits: '300' }).status, 'refunded', 'refund p2');
  eq(L.refund({ chain, receiptId: p3, refundId: r3, refundUnits: '200' }).status, 'refunded', 'refund p3');
  eq(L.refund({ chain, receiptId: p3, refundId: r3, refundUnits: '200' }).status, 'duplicate', 'duplicate refund');
  step('refunds', { full: r2, partial: r3 });

  // 4. settle: net 1001 + 1800 = 2801 -> burn 1400, reserve 1401 (odd unit to reserve); native rate unset
  clock += 1;
  const st = L.settle(chain);
  eq(st.burnUnits, '1400', 'burn'); eq(st.reserveUnits, '1401', 'reserve'); eq(st.nativeLpUnits, null, 'native rate unset');
  step('settle', st);

  // 5. failed burn (atomic tx aborts after the burn instruction): supply must not move, not counted
  const b = st.batchId;
  eq(L.burnIntent(b).action, 'submit', 'intent');
  let before = await A.supply();
  const bad = await A.burn(1400n, { forceFail: true });
  eq(L.burnSubmitted(b, { tx: bad.tx, supplyBefore: String(before) }).status, 'submitted', 'submit 1');
  eq(bad.landed, false, 'forced failure must not land');
  eq(await A.supply(), before, 'failed burn left supply unchanged');
  eq(L.burnResult(b, { tx: bad.tx, landed: false }).status, 'failed_retryable', 'failed burn');
  eq(L.totals(chain).burnVerifiedUnits, '0', 'failed burn not counted');
  step('failed_burn', { tx: bad.tx, error: bad.error, supply: String(before) });

  // 6. retry: real burn, verified by the supply drop; then a second retry must do nothing
  const intent = L.burnIntent(b); eq(intent.action, 'submit', 'retry intent'); eq(intent.attempt, 2, 'attempt');
  before = await A.supply();
  const ok = await A.burn(1400n, {});
  L.burnSubmitted(b, { tx: ok.tx, supplyBefore: String(before) });
  const after = await A.supply();
  const vr = L.burnResult(b, { tx: ok.tx, landed: ok.landed, burnedUnits: String(ok.burned), supplyAfter: String(after) });
  eq(vr.status, 'verified', 'burn verified'); eq(before - after, 1400n, 'supply drop');
  eq(L.burnIntent(b).reason, 'already_burned', 'no double burn');
  eq(L.burnSubmitted(b, { tx: 'retry-' + ok.tx, supplyBefore: String(after) }).status, 'not_submittable', 'second submit refused');
  step('burn_verified', { tx: ok.tx, supplyBefore: String(before), supplyAfter: String(after), drop: String(before - after) });

  // 7. "burn" by transfer to a dead address: supply does not fall -> mismatch, never counted
  const p4 = await A.pay(0, 10n);
  rec(p4, 10n, 'feed'); clock += 1;
  const st2 = L.settle(chain);
  before = await A.supply();
  const fake = await A.fakeBurn(BigInt(st2.burnUnits));
  L.burnSubmitted(st2.batchId, { tx: fake.tx, supplyBefore: String(before) });
  const fr = L.burnResult(st2.batchId, { tx: fake.tx, landed: true, burnedUnits: st2.burnUnits, supplyAfter: String(await A.supply()) });
  eq(fr.status, 'mismatch', 'transfer is not a burn');
  step('transfer_not_burn', { tx: fake.tx, status: fr.status, supplyDrop: fr.supplyDrop });

  // 8. LP (mock two-sided vault; a real venue is a later step): no native allocation + no approved
  //    inventory = insufficient matching (queued, no swap); with test inventory approved -> deposit both
  //    sides, confirm on chain, then count
  const pool = await A.seedPool();
  const plan1 = L.planDeposit(chain, { pool });
  eq(plan1.status, 'insufficient_matching', 'insufficient');
  step('lp_insufficient', plan1);
  const plan2 = L.planDeposit(chain, { pool, approvedInventoryUnits: plan1.nativeRequired });
  eq(plan2.status, 'ready', 'ready');
  const pb = await A.poolBalances();
  const dep = await A.deposit(BigInt(plan2.tokenUnits), BigInt(plan2.nativeUnits));
  const pa = await A.poolBalances();
  const tokenIn = pa.token - pb.token, nativeIn = pa.native - pb.native;
  const confirmed = dep.landed && tokenIn === BigInt(plan2.tokenUnits) && nativeIn === BigInt(plan2.nativeUnits);
  const dr = L.depositResult(chain, { depositId: dep.tx, batchIds: plan2.batchIds, tokenUnits: plan2.tokenUnits, nativeUnits: plan2.nativeUnits,
    tokenDeposited: tokenIn === BigInt(plan2.tokenUnits), nativeDeposited: nativeIn === BigInt(plan2.nativeUnits), position: 'mock-vault:' + dep.tx, positionConfirmed: confirmed });
  eq(dr.status, 'confirmed', 'deposit confirmed');
  eq(L.depositResult(chain, { depositId: dep.tx, batchIds: plan2.batchIds, tokenUnits: plan2.tokenUnits, nativeUnits: plan2.nativeUnits, tokenDeposited: true, nativeDeposited: true, position: 'x', positionConfirmed: true }).status, 'duplicate', 'dup deposit');
  step('lp_deposit', { tx: dep.tx, tokenIn: String(tokenIn), nativeIn: String(nativeIn), status: dr.status });

  ev.totals = L.totals(chain);
  ev.native = { burned: false, swapped: false, note: 'native receipt settled with rate unset: allocation null' };
  step('totals', ev.totals);
  eq(ev.totals.burnVerifiedUnits, '1400', 'total burned');
  ev.ok = true;
  return ev;
}
