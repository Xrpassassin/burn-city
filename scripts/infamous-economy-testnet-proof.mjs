#!/usr/bin/env node
// INFAMOUS economy - Gate 3 LIVE XRPL Testnet proof.
//
// Uses ONLY fresh ephemeral wallets funded by the official XRPL Testnet faucet. Never mainnet, never user wallets,
// never secrets from disk. Seeds stay in memory and are never printed or written. NOT run by npm test / CI.
//
//   node scripts/infamous-economy-testnet-proof.mjs [--out docs/infamous-economy-gate3-testnet-proof.json]
//
// Proves: issuer + token/XRP AMM creation, buyer payment -> validated receipt -> grant, 90% return-to-issuer burn,
// 10% single-asset AMMDeposit, permanent LP lock (blackholed locker), isolated reward reserve payout.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const xrpl = require('xrpl');
const X = require('../server/infamous-economy-xrpl.js');
const E = require('../server/infamous-economy.js');
const M = require('../server/infamous-economy-model.js');

const WSS = 'wss://s.altnet.rippletest.net:51233';
const HTTPS = 'https://s.altnet.rippletest.net:51234';
const FAUCET = 'https://faucet.altnet.rippletest.net/accounts';
const CUR = 'IBC';   // Testnet stand-in for BURN (Testnet assets only)
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? process.argv[outArg + 1] : null;
if (!X.isTestnetRpc(WSS)) throw new Error('refusing non-Testnet endpoint');

const evidence = { network: 'XRPL Testnet', rpc: WSS, startedAt: new Date().toISOString(), steps: {}, checks: [] };
const log = (...a) => console.log(...a);
const check = (name, ok, detail) => { evidence.checks.push({ name, ok: !!ok, detail }); log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); if (!ok) throw new Error('check failed: ' + name); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function faucet() {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(FAUCET, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (r.ok) { const j = await r.json(); return xrpl.Wallet.fromSeed(j.seed); }   // seed only in memory
    await sleep(4000 * (i + 1));
  }
  throw new Error('faucet unavailable');
}

const client = new xrpl.Client(WSS);
async function submit(wallet, tx, label) {
  const prepared = await client.autofill(tx);
  const signed = wallet.sign(prepared);
  const res = await client.submitAndWait(signed.tx_blob);
  const r = res.result;
  const out = { label, hash: r.hash, ledgerIndex: r.ledger_index, result: r.meta?.TransactionResult, feeDrops: r.tx_json?.Fee ?? r.Fee };
  log('  tx', label, out.hash, 'ledger', out.ledgerIndex, out.result);
  if (out.result !== 'tesSUCCESS') throw new Error(label + ' failed: ' + out.result);
  return { ...out, meta: r.meta, tx: r.tx_json ?? r };
}
const request = X.createRpc({ url: HTTPS });
const xrpBal = async a => (await request('account_info', { account: a, ledger_index: 'validated' })).account_data.Balance;
const tokBal = async (a, peer = ISSUER_ADDR, cur = CUR) => { const b = await X.lineBalance(request, a, peer, cur); return b.exists ? b.value.replace(/^-/, '') : null; };
const tq = v => (v == null || /^0(?:\.0+)?$/.test(String(v))) ? 0n : M.normalizeTokenAmount(String(v));
let ISSUER_ADDR = null;

async function main() {
  await client.connect();
  log('funding ephemeral Testnet wallets from faucet...');
  const [issuer, provider, buyer, receiver, locker, reserve, player] = await Promise.all([faucet(), faucet(), faucet(), faucet(), faucet(), faucet(), faucet()]);
  ISSUER_ADDR = issuer.classicAddress;
  // The faucet grants 100 XRP per call; the pool provider needs enough for a >= 100 XRP pool plus reserves.
  for (let i = 0; i < 2; i++) { await fetch(FAUCET, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destination: provider.classicAddress }) }); }
  await sleep(6000);
  evidence.accounts = { issuer: issuer.classicAddress, poolProvider: provider.classicAddress, buyer: buyer.classicAddress, receiver: receiver.classicAddress,
    lpLocker: locker.classicAddress, rewardReserve: reserve.classicAddress, rewardPlayer: player.classicAddress };
  log('accounts', JSON.stringify(evidence.accounts));

  // ---- 1. issuer + token/XRP AMM ----
  const s1 = {};
  s1.issuerDefaultRipple = await submit(issuer, { TransactionType: 'AccountSet', Account: issuer.classicAddress, SetFlag: 8 }, 'issuer DefaultRipple');
  for (const [w, lim] of [[provider, '1000000000'], [buyer, '1000000000'], [receiver, '1000000000'], [reserve, '1000000000'], [player, '1000000000']])
    await submit(w, { TransactionType: 'TrustSet', Account: w.classicAddress, LimitAmount: { currency: CUR, issuer: issuer.classicAddress, value: lim } }, 'trustline ' + w.classicAddress);
  s1.issueToProvider = await submit(issuer, { TransactionType: 'Payment', Account: issuer.classicAddress, Destination: provider.classicAddress, Amount: { currency: CUR, issuer: issuer.classicAddress, value: '10000000' } }, 'issue 10,000,000 IBC to pool provider');
  s1.issueToBuyer = await submit(issuer, { TransactionType: 'Payment', Account: issuer.classicAddress, Destination: buyer.classicAddress, Amount: { currency: CUR, issuer: issuer.classicAddress, value: '100000' } }, 'issue 100,000 IBC to buyer');
  s1.issueToReserve = await submit(issuer, { TransactionType: 'Payment', Account: issuer.classicAddress, Destination: reserve.classicAddress, Amount: { currency: CUR, issuer: issuer.classicAddress, value: '1000' } }, 'pre-fund reward reserve with 1,000 IBC');
  s1.ammCreate = await submit(provider, { TransactionType: 'AMMCreate', Account: provider.classicAddress, Amount: { currency: CUR, issuer: issuer.classicAddress, value: '10000000' }, Amount2: '150000000', TradingFee: 500 }, 'AMMCreate IBC/XRP');
  const allow0 = { currency: CUR, issuer: issuer.classicAddress, ammAccount: null, receiver: receiver.classicAddress };
  const amm0 = (await request('amm_info', { asset: { currency: 'XRP' }, asset2: { currency: CUR, issuer: issuer.classicAddress }, ledger_index: 'validated' })).amm;
  const allow = { ...allow0, ammAccount: amm0.account, lpCurrency: amm0.lp_token.currency };
  s1.pool = { ammAccount: amm0.account, lpToken: amm0.lp_token, amount: amm0.amount, amount2: amm0.amount2, tradingFee: amm0.trading_fee };
  const obligationsAfterIssuance = await X.issuerObligations(request, issuer.classicAddress, CUR);
  s1.issuerObligationsAfterSetup = obligationsAfterIssuance;
  evidence.steps.issuerAndPool = s1;

  const verified = await X.verifyAllowlist(request, allow);
  evidence.steps.allowlistVerification = verified;
  check('allowlist: exact issuer/currency/pool verified on validated Testnet ledger', verified.ok, { reasons: verified.reasons, priceXrp: verified.priceXrp, pool: verified.pool });
  const wrong = await X.verifyAllowlist(request, { ...allow, issuer: player.classicAddress });
  check('allowlist: wrong issuer rejected', !wrong.ok, wrong.reasons);
  const wrongAmm = await X.verifyAllowlist(request, { ...allow, ammAccount: player.classicAddress });
  check('allowlist: wrong AMM account rejected', !wrongAmm.ok && wrongAmm.reasons.includes('amm_account_mismatch'), wrongAmm.reasons);

  // ---- 2. buyer payment -> receipt -> grant ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ie-gate3-proof-'));
  const dbFile = path.join(dir, 'infamous-economy-testnet.db');
  let S = X.openSettlement({ file: dbFile, request, allowlist: allow });
  const session = 'a'.repeat(32);
  const qr = await S.createQuote({ session, buyer: buyer.classicAddress, sku: 'sidearm', ledgerSpan: 40 });
  check('quote created from verified pool reference', qr.ok, qr.ok ? { amountTokens: qr.quote.amountTokens, priceXrp: qr.quote.priceXrp, minLedger: qr.quote.minLedger, maxLedger: qr.quote.maxLedger } : qr);
  const quote = qr.quote;
  const s2 = { quote: { id: quote.id, sku: quote.sku, amountTokens: quote.amountTokens, priceXrp: quote.priceXrp, memo: quote.memo, minLedger: quote.minLedger, maxLedger: quote.maxLedger } };
  s2.receiverBefore = await tokBal(receiver.classicAddress);
  s2.buyerPayment = await submit(buyer, qr.unsignedPayment, 'buyer payment to receiver');
  const fetched = await X.fetchTx(request, s2.buyerPayment.hash);
  s2.receiptExtraction = X.verifyPaymentReceipt(fetched, S.quoteRow(quote.id));
  s2.receiptExtraction = { ...s2.receiptExtraction, deliveredQuanta: s2.receiptExtraction.deliveredQuanta?.toString() };
  const pr = await S.processReceipt({ quoteId: quote.id, hash: s2.buyerPayment.hash });
  check('buyer payment: validated receipt verified from delivered_amount and item granted', pr.ok && pr.status === 'granted', { status: pr.status, extracted: pr.extracted });
  s2.receiverAfter = await tokBal(receiver.classicAddress);
  s2.inventoryAfterGrant = S.inventory(session, 'sidearm');
  check('receiver balance increased by exact quote amount', tq(s2.receiverAfter) - tq(s2.receiverBefore) === BigInt(quote.amountQuanta), { before: s2.receiverBefore, after: s2.receiverAfter });
  const replay = await S.processReceipt({ quoteId: quote.id, hash: s2.buyerPayment.hash });
  check('replay of same receipt is idempotent (no second grant)', replay.repeated === true && S.inventory(session, 'sidearm') === 1);
  const sid = pr.settlement.id;
  s2.settlement = { id: sid, state: pr.settlement.state, grossQuanta: pr.settlement.gross_quanta, burnQuanta: pr.settlement.burn_quanta, liquidityQuanta: pr.settlement.liquidity_quanta };
  // restart persistence
  S.close(); S = X.openSettlement({ file: dbFile, request, allowlist: allow });
  check('settlement state survives restart', S.settlement(sid).state === 'payment_verified' && S.inventory(session, 'sidearm') === 1);
  evidence.steps.buyerPayment = s2;

  // negative live cases: wrong issuer token payment and partial payment flag -> quarantined
  const neg = {};
  {
    const q2 = await S.createQuote({ session: 'b'.repeat(32), buyer: buyer.classicAddress, sku: 'carbine', ledgerSpan: 40 });
    const partial = { ...q2.unsignedPayment, Flags: X.TF_PARTIAL_PAYMENT, SendMax: q2.unsignedPayment.Amount };
    // tfPartialPayment needs DeliverMin? Not required. Submit partial-flag payment of exact amount.
    const pt = await submit(buyer, partial, 'negative: buyer payment with tfPartialPayment');
    const r = await S.processReceipt({ quoteId: q2.quote.id, hash: pt.hash });
    neg.partialPayment = { hash: pt.hash, ledgerIndex: pt.ledgerIndex, status: r.status, reason: r.reason };
    check('live tfPartialPayment receipt quarantined', r.status === 'quarantined' && r.reason === 'partial_payment_flag' && S.inventory('b'.repeat(32), 'carbine') === 0, neg.partialPayment);
  }
  {
    const q3 = await S.createQuote({ session: 'c'.repeat(32), buyer: buyer.classicAddress, sku: 'carbine', ledgerSpan: 40 });
    const under = { ...q3.unsignedPayment, Amount: { ...q3.unsignedPayment.Amount, value: M.formatQuanta(BigInt(q3.quote.amountQuanta) - 10n) } };
    const ut = await submit(buyer, under, 'negative: buyer underpayment');
    const r = await S.processReceipt({ quoteId: q3.quote.id, hash: ut.hash });
    neg.underpayment = { hash: ut.hash, ledgerIndex: ut.ledgerIndex, status: r.status, reason: r.reason };
    check('live underpayment quarantined', r.status === 'quarantined' && r.reason === 'underpayment' && S.inventory('c'.repeat(32), 'carbine') === 0, neg.underpayment);
  }
  evidence.steps.negativeReceipts = neg;

  // ---- 3. 90% burn: return to issuer ----
  const st = S.settlement(sid);
  const s3 = {};
  S.allocate(sid, 'burn');
  s3.issuerObligationsBefore = await X.issuerObligations(request, issuer.classicAddress, CUR);
  s3.receiverBefore = await tokBal(receiver.classicAddress);
  const burnTx = X.buildBurnPayment({ from: receiver.classicAddress, issuer: issuer.classicAddress, currency: CUR, amountQuanta: st.burn_quanta, memo: 'ie-burn:' + sid });
  s3.burn = await submit(receiver, burnTx, '90% return to issuer (burn)');
  S.recordSubmitted(sid, 'burn', s3.burn.hash);
  const cb = await S.confirmBurn(sid, { obligationsBefore: s3.issuerObligationsBefore });
  s3.issuerObligationsAfter = cb.obligationsAfter; s3.obligationsDecrease = M.formatQuanta(BigInt(cb.obligationsDecreaseQuanta ?? 0));
  s3.burnAmount = M.formatQuanta(BigInt(st.burn_quanta));
  s3.receiverAfter = await tokBal(receiver.classicAddress);
  s3.state = cb.settlement?.state;
  check('90% burn validated and issuer obligations decreased by the burn amount', cb.ok && cb.settlement.state === 'burn_validated' && cb.obligationsDecreaseQuanta === st.burn_quanta, { decrease: s3.obligationsDecrease, burn: s3.burnAmount, before: s3.issuerObligationsBefore, after: s3.issuerObligationsAfter });
  evidence.steps.burn = s3;

  // ---- 4. 10% single-asset AMMDeposit ----
  const s4 = {};
  S.allocate(sid, 'liquidity');
  const ammBefore = (await request('amm_info', { asset: { currency: 'XRP' }, asset2: { currency: CUR, issuer: issuer.classicAddress }, ledger_index: 'validated' })).amm;
  const lpSide = a => (typeof a.amount === 'object' ? a.amount : a.amount2).value;
  const xrpSide = a => (typeof a.amount === 'string' ? a.amount : a.amount2);
  s4.poolBefore = { token: lpSide(ammBefore), xrpDrops: xrpSide(ammBefore), lpSupply: ammBefore.lp_token.value };
  s4.receiverLpBefore = await tokBal(receiver.classicAddress, amm0.account, amm0.lp_token.currency);
  s4.receiverXrpBefore = await xrpBal(receiver.classicAddress);
  const dep = X.buildSingleAssetDeposit({ from: receiver.classicAddress, currency: CUR, issuer: issuer.classicAddress, amountQuanta: st.liquidity_quanta });
  s4.deposit = await submit(receiver, dep, '10% single-asset AMMDeposit (tfSingleAsset)');
  S.recordSubmitted(sid, 'liquidity', s4.deposit.hash);
  const cl = await S.confirmLiquidity(sid);
  s4.receiverLpAfter = await tokBal(receiver.classicAddress, amm0.account, amm0.lp_token.currency);
  s4.receiverXrpAfter = await xrpBal(receiver.classicAddress);
  const ammAfter = (await request('amm_info', { asset: { currency: 'XRP' }, asset2: { currency: CUR, issuer: issuer.classicAddress }, ledger_index: 'validated' })).amm;
  s4.poolAfter = { token: lpSide(ammAfter), xrpDrops: xrpSide(ammAfter), lpSupply: ammAfter.lp_token.value };
  s4.depositAmount = M.formatQuanta(BigInt(st.liquidity_quanta));
  s4.lpReceived = cl.lpReceived; s4.state = cl.settlement?.state;
  const lpDeltaBal = X.decimalToScaled(s4.receiverLpAfter || '0') - X.decimalToScaled(s4.receiverLpBefore || '0');
  check('single-asset deposit validated; LP tokens received by receiver', cl.ok && lpDeltaBal === X.decimalToScaled(cl.lpReceived), { lpReceived: cl.lpReceived, balanceDelta: X.scaledToDecimal(lpDeltaBal) });
  s4.feeImpact = X.singleAssetFeeImpact({ lpSupplyBefore: s4.poolBefore.lpSupply, poolTokensBeforeQuanta: M.normalizeTokenAmount(s4.poolBefore.token), depositQuanta: st.liquidity_quanta, lpReceivedScaled: X.decimalToScaled(cl.lpReceived) });
  check('single-asset deposit: LP received below proportional share (swap + trading-fee impact), XRP side unchanged', s4.feeImpact.belowProportionalShare && s4.poolBefore.xrpDrops === s4.poolAfter.xrpDrops, s4.feeImpact);
  check('single-asset deposit: receiver spent no XRP except network fee', BigInt(s4.receiverXrpBefore) - BigInt(s4.receiverXrpAfter) === BigInt(s4.deposit.feeDrops), { before: s4.receiverXrpBefore, after: s4.receiverXrpAfter, fee: s4.deposit.feeDrops });
  evidence.steps.singleAssetDeposit = s4;

  // ---- 5. permanent LP lock ----
  const s5 = {};
  s5.lockerLpTrustline = await submit(locker, X.buildLockerTrustline({ locker: locker.classicAddress, lpCurrency: amm0.lp_token.currency, ammAccount: amm0.account }), 'locker LP trustline (before blackhole)');
  s5.lockerBefore = await X.verifyLockerBlackholed(request, locker.classicAddress);
  check('locker before blackhole is NOT accepted as locked', !s5.lockerBefore.ok, s5.lockerBefore.reasons);
  const [rk, dm] = X.buildLockerBlackhole({ locker: locker.classicAddress });
  s5.setRegularKey = await submit(locker, rk, 'locker SetRegularKey -> ACCOUNT_ONE');
  s5.disableMaster = await submit(locker, dm, 'locker AccountSet asfDisableMaster');
  s5.lockerAfterBlackhole = await X.verifyLockerBlackholed(request, locker.classicAddress);
  check('locker blackholed: lsfDisableMaster, RegularKey = ACCOUNT_ONE, no SignerList', s5.lockerAfterBlackhole.ok, s5.lockerAfterBlackhole);
  const lpAmt = cl.lpReceived;
  s5.lpTransfer = await submit(receiver, X.buildLpLockTransfer({ from: receiver.classicAddress, locker: locker.classicAddress, lpCurrency: amm0.lp_token.currency, ammAccount: amm0.account, lpAmount: lpAmt }), 'LP tokens -> blackholed locker');
  S.markLpLockPending(sid, s5.lpTransfer.hash);
  const lk = await S.confirmLpLock(sid, { locker: locker.classicAddress });
  s5.lockVerification = lk.verification; s5.state = lk.settlement?.state;
  s5.receiverLpAfterLock = await tokBal(receiver.classicAddress, amm0.account, amm0.lp_token.currency);
  check('LP lock verified: blackholed locker holds the LP tokens', lk.ok && lk.settlement.state === 'lp_lock_verified', { lpBalance: lk.verification?.lpBalance, reasons: lk.reasons });
  // Demonstrate the locker cannot sign: try to submit a transaction from the locker using its (now disabled) master key.
  try {
    const prepared = await client.autofill({ TransactionType: 'AccountSet', Account: locker.classicAddress });
    const signed = locker.sign(prepared);
    const r = await client.submit(signed.tx_blob);
    s5.lockerSpendAttempt = { engineResult: r.result.engine_result };
  } catch (e) { s5.lockerSpendAttempt = { error: String(e.message || e).slice(0, 160) }; }
  check('blackholed locker cannot sign (master disabled, regular key is ACCOUNT_ONE)', s5.lockerSpendAttempt.engineResult !== 'tesSUCCESS', s5.lockerSpendAttempt);
  evidence.steps.lpLock = s5;

  // ---- 6. reward reserve payout for a server-verified free city job ----
  const s6 = {};
  let t = Date.now();
  const G = E.createGame({ file: path.join(dir, 'infamous-economy.db'), now: () => t });
  const run = G.jobStart({ session, job: 'delivery' })[1].run;
  const early = G.jobComplete({ session, run });
  check('free job cannot complete before server minimum time', early[1].error === 'job_not_finished');
  t += 20_000;
  const done = G.jobComplete({ session, run });
  check('server-verified free city job completed', done[0] === 200 && done[1].receipt.kind === 'job', { receipt: done[1].receipt?.id, job: done[1].receipt?.job });
  const eventId = 'job:' + done[1].receipt.id;
  s6.job = { run, receipt: done[1].receipt.id, eventId };
  G.close();
  const rewardQuanta = 5_000_000n;   // Testnet placeholder: 5 IBC
  s6.booked = S.bookReward({ eventId, account: session, recipient: player.classicAddress, quanta: rewardQuanta });
  s6.duplicateRejected = S.bookReward({ eventId, account: 'd'.repeat(32), recipient: buyer.classicAddress, quanta: rewardQuanta });
  check('reward event booked once; global duplicate rejected', s6.booked.ok && s6.duplicateRejected.reason === 'duplicate_event');
  const R = { reserve: reserve.classicAddress, issuer: issuer.classicAddress, currency: CUR };
  s6.reserveBefore = await tokBal(reserve.classicAddress);
  s6.playerBefore = await tokBal(player.classicAddress);
  const prep = await S.prepareReward(eventId, R);
  check('reward eligible: reserve funded and player trustline present', prep.ok, prep);
  s6.payout = await submit(reserve, prep.unsignedPayment, 'reward reserve payout to player');
  S.recordRewardSubmitted(eventId, s6.payout.hash);
  const cr = await S.confirmReward(eventId, R);
  s6.reserveAfter = await tokBal(reserve.classicAddress);
  s6.playerAfter = await tokBal(player.classicAddress);
  s6.rewardState = S.reward(eventId);
  check('reward payout validated on ledger and recorded delivered', cr.ok && s6.rewardState.state === 'delivered' && tq(s6.playerAfter) === rewardQuanta, { state: s6.rewardState.state, ledgerIndex: cr.ledgerIndex, playerAfter: s6.playerAfter });
  evidence.steps.reward = s6;

  evidence.reconciliation = S.reconcile();
  evidence.transitions = S.transitions(sid).map(x => ({ from: x.from_state, to: x.to_state, evidence: x.evidence_hash, ledgerDetail: x.detail ? JSON.parse(x.detail) : null }));
  check('reconciliation: no issues, settlement fully lp_lock_verified', evidence.reconciliation.issues.length === 0 && S.settlement(sid).state === 'lp_lock_verified', evidence.reconciliation.byState);
  S.close();
  evidence.finishedAt = new Date().toISOString();
  evidence.allChecksPassed = evidence.checks.every(c => c.ok);
}

main().then(() => {
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2));
  console.log('EVIDENCE_JSON ' + (OUT || '(not written)'));
  return client.disconnect();
}).then(() => process.exit(0)).catch(async e => {
  console.error('PROOF FAILED:', e && e.stack || e);
  evidence.error = String(e && e.message || e);
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2));
  try { await client.disconnect(); } catch {}
  process.exit(1);
});
