'use strict';
// Gate 3: offline, deterministic tests for the XRPL Testnet adapter (mock RPC, no network).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const X = require('./infamous-economy-xrpl');

const ISSUER = 'rTestIssuerXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34), AMM = 'rTestAmmAccountXXXXXXXXXXXXXXXXXXX'.slice(0, 34);
const RECEIVER = 'rTestReceiverXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34), BUYER = 'rTestBuyerXXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34);
const OTHER = 'rOtherIssuerXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34), LOCKER = 'rTestLockerXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34);
const RESERVE = 'rTestReserveXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34), PLAYER = 'rTestPlayerXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 34);
const CUR = 'IBC', LP = '03' + 'AB'.repeat(19), S1 = 'a'.repeat(32);
const ALLOW = { currency: CUR, issuer: ISSUER, ammAccount: AMM, receiver: RECEIVER, lpCurrency: LP };
const NOW_RIPPLE = Math.floor(Date.now() / 1000) - 946684800;
const H = n => n.toString(16).toUpperCase().padStart(64, '0');
const memo = t => [{ Memo: { MemoData: Buffer.from(t, 'utf8').toString('hex').toUpperCase() } }];

// Mock validated ledger state.
function ledgerState(over = {}) {
  return {
    ledgerIndex: 1000, closeTime: NOW_RIPPLE,
    amm: { account: AMM, amount: '5000000000', amount2: { currency: CUR, issuer: ISSUER, value: '10000000' }, trading_fee: 500, lp_token: { currency: LP, issuer: AMM, value: '223606.797749979' } },
    issuer: { Flags: 0x00800000 },
    lines: { [RECEIVER]: [{ currency: CUR, balance: '1000', freeze: false }], [LOCKER]: [{ currency: LP, balance: '5.5' }], [RESERVE]: [{ currency: CUR, balance: '100' }], [PLAYER]: [{ currency: CUR, balance: '0' }] },
    accounts: { [LOCKER]: { Flags: 0x00100000, RegularKey: X.ACCOUNT_ONE }, [ISSUER]: { Flags: 0x00800000 } },
    signerLists: {}, obligations: '50000', txs: {},
    ...over,
  };
}
function mockRpc(st) {
  const err = code => { const e = new Error('rpc_error'); e.rpcError = code; throw e; };
  return async (method, p = {}) => {
    switch (method) {
      case 'ledger': return { ledger_index: st.ledgerIndex, ledger: { ledger_index: String(st.ledgerIndex), close_time: st.closeTime } };
      case 'amm_info': {
        if (!st.amm) err('actNotFound');
        const a2 = p.asset2 || {};
        if (a2.issuer !== st.amm.amount2.issuer || a2.currency !== st.amm.amount2.currency) err('actNotFound');
        return { amm: st.amm };
      }
      case 'account_info': {
        if (p.account === ISSUER) return { account_data: { Account: ISSUER, ...st.issuer } };
        if (st.accounts[p.account]) return { account_data: { Account: p.account, ...st.accounts[p.account] }, signer_lists: st.signerLists[p.account] || [] };
        err('actNotFound');
      }
      case 'account_lines': if (!st.lines[p.account]) err('actNotFound'); return { lines: st.lines[p.account].filter(l => !p.peer || true) };
      case 'account_objects': return { account_objects: st.signerLists[p.account] || [] };
      case 'gateway_balances': return { obligations: { [CUR]: st.obligations } };
      case 'tx': { const t = st.txs[String(p.transaction).toUpperCase()]; if (!t) err('txnNotFound'); return t; }
      default: err('unknownCommand');
    }
  };
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ie-gate3-'));

function paymentTx(q, o = {}) {
  const value = o.value ?? require('./infamous-economy-model').formatQuanta(BigInt(q.amountQuanta));
  const issuer = o.issuer ?? q.issuer;
  return { validated: o.validated ?? true, ledger_index: o.ledger ?? q.minLedger + 2, hash: o.hash,
    tx_json: { TransactionType: o.type ?? 'Payment', Account: o.buyer ?? q.buyer, Destination: o.dest ?? q.receiver, Flags: o.flags ?? 0,
      Amount: o.amount ?? { currency: CUR, issuer, value: o.stated ?? value }, Memos: o.memos ?? memo(o.memo ?? q.memo), LastLedgerSequence: o.lls ?? q.maxLedger,
      ...(o.paths ? { Paths: [[{ currency: CUR }]] } : {}), ...(o.sendMax ? { SendMax: o.sendMax } : {}), ...(o.tag != null ? { DestinationTag: o.tag } : {}) },
    meta: { TransactionResult: o.result ?? 'tesSUCCESS', delivered_amount: o.delivered === undefined ? { currency: CUR, issuer, value } : o.delivered } };
}

test('config: Testnet mode requires INFAMOUS_ECONOMY=1, INFAMOUS_ECONOMY_TESTNET=1 and an allowlisted Testnet RPC', () => {
  assert.equal(X.testnetConfig({}).enabled, false);
  assert.equal(X.testnetConfig({ INFAMOUS_ECONOMY: '1' }).enabled, false);
  assert.equal(X.testnetConfig({ INFAMOUS_ECONOMY_TESTNET: '1', INFAMOUS_ECONOMY_XRPL_RPC: 'https://s.altnet.rippletest.net:51234' }).enabled, false);
  assert.equal(X.testnetConfig({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_TESTNET: '1', INFAMOUS_ECONOMY_XRPL_RPC: 'https://xrplcluster.com' }).enabled, false, 'mainnet refused');
  assert.equal(X.testnetConfig({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_TESTNET: '1', INFAMOUS_ECONOMY_XRPL_RPC: 'wss://s1.ripple.com' }).enabled, false);
  assert.equal(X.testnetConfig({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_TESTNET: '1', INFAMOUS_ECONOMY_XRPL_RPC: 'https://s.altnet.rippletest.net.evil.example' }).enabled, false);
  assert.equal(X.testnetConfig({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_TESTNET: '1', INFAMOUS_ECONOMY_XRPL_RPC: 'wss://s.altnet.rippletest.net:51233' }).enabled, true);
  assert.throws(() => X.createRpc({ url: 'https://xrplcluster.com' }), /rpc_not_allowlisted_testnet/);
  const E = require('./infamous-economy');
  assert.equal(E.testnetStatus({ INFAMOUS_ECONOMY: '1' }).mode, 'simulated');
  assert.equal(E.testnetStatus({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_TESTNET: '1', INFAMOUS_ECONOMY_XRPL_RPC: 'https://s.altnet.rippletest.net:51234' }).mode, 'xrpl_testnet');
});

test('allowlist: exact issuer + currency + token/XRP pool verified; conservative price from validated pool', async () => {
  const st = ledgerState();
  const v = await X.verifyAllowlist(mockRpc(st), ALLOW);
  assert.equal(v.ok, true, JSON.stringify(v.reasons));
  assert.equal(v.pool.ammAccount, AMM); assert.equal(v.pool.lpToken.issuer, AMM);
  // spot = 5000 XRP / 10,000,000 tokens = 0.0005; haircut 0.5% trading fee -> 0.0004975
  assert.equal(v.priceXrp, '0.0004975');
  const q = X.quoteFromReference(150_000n, v);   // sidearm 0.15 XRP-equivalent
  assert.equal(q.ok, true); assert.equal(q.amountQuanta % 10n, 0n);
  assert.ok(q.amountQuanta >= 301_507_537n && q.amountQuanta <= 301_507_547n, String(q.amountQuanta));
  assert.equal(X.quoteFromReference(150_000n, { ok: false, reasons: ['illiquid_pool'] }).suspended, true);
});

test('allowlist negatives: wrong issuer, AMM mismatch, shallow pool, frozen, TransferRate, require-auth, no trustline, stale ledger, missing pool', async () => {
  const cases = [
    [{}, { ...ALLOW, issuer: OTHER }, 'pool_missing'],
    [{}, { ...ALLOW, ammAccount: OTHER }, 'amm_account_mismatch'],
    [{ amm: { ...ledgerState().amm, amount: '1000000' } }, ALLOW, 'illiquid_pool'],
    [{ amm: { ...ledgerState().amm, amount2: { currency: CUR, issuer: ISSUER, value: '10' } } }, ALLOW, 'illiquid_pool'],
    [{ issuer: { Flags: 0x00400000 } }, ALLOW, 'frozen_asset'],
    [{ amm: { ...ledgerState().amm, asset2_frozen: true } }, ALLOW, 'frozen_asset'],
    [{ issuer: { Flags: 0, TransferRate: 1005000000 } }, ALLOW, 'transfer_fee_unsupported'],
    [{ issuer: { Flags: 0x00040000 } }, ALLOW, 'require_auth_unsupported'],
    [{ lines: { [RECEIVER]: [] } }, ALLOW, 'receiver_no_trustline'],
    [{ lines: { [RECEIVER]: [{ currency: CUR, balance: '1', freeze_peer: true }] } }, ALLOW, 'frozen_asset'],
    [{ closeTime: NOW_RIPPLE - 3600 }, ALLOW, 'stale_ledger'],
    [{ amm: null }, ALLOW, 'pool_missing'],
    [{ amm: { ...ledgerState().amm, amount: { currency: CUR, issuer: ISSUER, value: '5' }, amount2: { currency: CUR, issuer: ISSUER, value: '5' } } }, ALLOW, 'pair_not_token_xrp'],
  ];
  for (const [over, allow, reason] of cases) {
    const v = await X.verifyAllowlist(mockRpc(ledgerState(over)), allow);
    assert.equal(v.ok, false, reason); assert.ok(v.reasons.includes(reason), reason + ' in ' + JSON.stringify(v.reasons));
    assert.equal(v.priceXrp, null);
  }
  const ok = await X.verifyAllowlist(mockRpc(ledgerState({ issuer: { Flags: 0, TransferRate: 1000000000 } })), ALLOW);
  assert.equal(ok.ok, true, 'TransferRate == 1e9 means no fee');
});

async function setup(st = ledgerState(), file = ':memory:') {
  const S = X.openSettlement({ file, request: mockRpc(st), allowlist: ALLOW });
  const r = await S.createQuote({ session: S1, buyer: BUYER, sku: 'sidearm' });
  assert.equal(r.ok, true, JSON.stringify(r));
  return { st, S, q: r.quote, unsigned: r.unsignedPayment };
}

test('receipt: extraction of source/destination/ledger/amount/memo and finality; grant once; restart keeps state', async () => {
  const file = path.join(tmp(), 'tn.db');
  let { st, S, q, unsigned } = await setup(ledgerState(), file);
  assert.equal(unsigned.TransactionType, 'Payment'); assert.equal(unsigned.LastLedgerSequence, q.maxLedger); assert.equal(unsigned.Destination, RECEIVER);
  assert.equal((await S.createQuote({ session: S1, buyer: BUYER, sku: 'sidearm' })).reason, 'unresolved_intent', 'one unresolved intent per item');
  const h = H(1); st.txs[h] = paymentTx(q, { hash: h, validated: false });
  let r = await S.processReceipt({ quoteId: q.id, hash: h });
  assert.equal(r.status, 'pending'); assert.equal(S.inventory(S1, 'sidearm'), 0, 'unvalidated never grants');
  st.txs[h] = paymentTx(q, { hash: h });
  r = await S.processReceipt({ quoteId: q.id, hash: h });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.settlement.state, 'payment_verified');
  assert.equal(r.extracted.source, BUYER); assert.equal(r.extracted.destination, RECEIVER); assert.equal(r.extracted.memo, q.memo);
  assert.equal(r.extracted.deliveredQuanta, q.amountQuanta);
  assert.equal(BigInt(r.settlement.burn_quanta) * 10n, BigInt(q.amountQuanta) * 9n);
  assert.equal(S.inventory(S1, 'sidearm'), 1);
  assert.equal((await S.processReceipt({ quoteId: q.id, hash: h })).repeated, true, 'same quote + same hash is idempotent');
  S.close();
  S = X.openSettlement({ file, request: mockRpc(st), allowlist: ALLOW });
  assert.equal(S.settlement(r.settlement.id).state, 'payment_verified', 'survives restart');
  assert.equal(S.inventory(S1, 'sidearm'), 1);
  // replay: same hash presented for another quote
  const q2 = (await S.createQuote({ session: 'b'.repeat(32), buyer: BUYER, sku: 'sidearm' })).quote;
  const rp = await S.processReceipt({ quoteId: q2.id, hash: h });
  assert.equal(rp.reason, 'replay'); assert.equal(S.inventory('b'.repeat(32), 'sidearm'), 0);
  assert.equal((await S.createQuote({ session: S1, buyer: BUYER, sku: 'sidearm' })).reason, 'already_owned');
});

test('receipt negatives are quarantined (never credited, never auto-refunded)', async () => {
  const negs = [
    [{ issuer: OTHER }, 'wrong_issuer'],
    [{ flags: X.TF_PARTIAL_PAYMENT }, 'partial_payment_flag'],
    [{ paths: true }, 'paths_unsupported'],
    [{ sendMax: { currency: CUR, issuer: ISSUER, value: '999' } }, 'sendmax_unsupported'],
    [{ value: '1000000' }, 'overpayment'],
    [{ value: '0.000001' }, 'underpayment'],
    [{ stated: '5', value: '4' }, 'amount_delivered_mismatch'],
    [{ ledger: 5000 }, 'late_receipt'],
    [{ buyer: OTHER }, 'wrong_source'],
    [{ dest: OTHER }, 'wrong_destination'],
    [{ memo: 'IE3-WRONG' }, 'memo_mismatch'],
    [{ result: 'tecPATH_DRY' }, 'tx_failed'],
    [{ delivered: 'unavailable' }, 'delivered_amount_unavailable'],
    [{ delivered: '1000' }, 'delivered_not_issued_token'],
    [{ tag: 42 }, 'wrong_destination_tag'],
    [{ type: 'OfferCreate' }, 'not_payment'],
  ];
  let n = 100;
  for (const [o, reason] of negs) {
    const { st, S, q } = await setup();
    const h = H(++n); st.txs[h] = paymentTx(q, { ...o, hash: h });
    const r = await S.processReceipt({ quoteId: q.id, hash: h });
    assert.equal(r.status, 'quarantined', reason + ' ' + JSON.stringify(r)); assert.equal(r.reason, reason);
    assert.equal(S.inventory(S1, 'sidearm'), 0, reason + ' grants nothing');
    assert.equal(S.quoteRow(q.id).state, 'quarantined');
    assert.equal(S.db.prepare('SELECT COUNT(*) n FROM ie_tn_settlements').get().n, 0);
    assert.equal(S.reconcile().openQuarantine.length, 1);
    S.close();
  }
});

test('late/expired: quote expires after max ledger with no receipt; a late validated payment is quarantined', async () => {
  const { st, S, q } = await setup();
  st.ledgerIndex = q.maxLedger + 1;
  const p = await S.processReceipt({ quoteId: q.id, hash: H(7) });
  assert.equal(p.status, 'expired'); assert.equal(S.quoteRow(q.id).state, 'expired');
  const h = H(8); st.txs[h] = paymentTx(q, { hash: h, ledger: q.maxLedger + 1 });
  const r = await S.processReceipt({ quoteId: q.id, hash: h });
  assert.equal(r.reason, 'late_receipt'); assert.equal(S.inventory(S1, 'sidearm'), 0);
});

test('declined quote: a payment that still lands is quarantined, not credited', async () => {
  const { st, S, q } = await setup();
  assert.equal(S.declineQuote(q.id, 'b'.repeat(32)).ok, false);
  assert.equal(S.declineQuote(q.id, S1).declined, true);
  const h = H(9); st.txs[h] = paymentTx(q, { hash: h });
  const r = await S.processReceipt({ quoteId: q.id, hash: h });
  assert.equal(r.reason, 'quote_declined'); assert.equal(S.inventory(S1, 'sidearm'), 0);
});

test('settlement flow: distinct persisted transitions through burn, single-asset deposit, LP receipt and LP lock; illegal jumps rejected', async () => {
  const file = path.join(tmp(), 'tn.db');
  let { st, S, q } = await setup(ledgerState(), file);
  const h = H(11); st.txs[h] = paymentTx(q, { hash: h });
  const sid = (await S.processReceipt({ quoteId: q.id, hash: h })).settlement.id;
  const s0 = S.settlement(sid);
  assert.throws(() => S.recordSubmitted(sid, 'burn', H(12)), /illegal_transition/);
  S.allocate(sid, 'burn');
  const burn = X.buildBurnPayment({ from: RECEIVER, issuer: ISSUER, currency: CUR, amountQuanta: s0.burn_quanta });
  assert.equal(burn.Destination, ISSUER);
  const hb = H(12);
  st.txs[hb] = { validated: true, ledger_index: 1010, hash: hb, tx_json: { ...burn }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: burn.Amount } };
  assert.equal(S.recordSubmitted(sid, 'burn', hb).ok, true);
  assert.equal(S.recordSubmitted(sid, 'burn', hb).ok, false, 'hash claimed once');
  st.obligations = '50000';
  let b = await S.confirmBurn(sid, { obligationsBefore: '50000' });
  assert.equal(b.status, 'quarantined', 'no decrease in issuer obligations -> not a verified burn');

  // fresh settlement for the happy path
  S.close();
  ({ st, S, q } = await setup(ledgerState(), path.join(tmp(), 'tn2.db')));
  const h2 = H(21); st.txs[h2] = paymentTx(q, { hash: h2 });
  const sid2 = (await S.processReceipt({ quoteId: q.id, hash: h2 })).settlement.id;
  const s2 = S.settlement(sid2);
  S.allocate(sid2, 'burn'); S.recordSubmitted(sid2, 'burn', H(22));
  st.txs[H(22)] = { validated: true, ledger_index: 1010, hash: H(22), tx_json: { ...burn, Amount: { currency: CUR, issuer: ISSUER, value: require('./infamous-economy-model').formatQuanta(BigInt(s2.burn_quanta)) } },
    meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: CUR, issuer: ISSUER, value: require('./infamous-economy-model').formatQuanta(BigInt(s2.burn_quanta)) } } };
  const before = '50000', dec = require('./infamous-economy-model').formatQuanta(BigInt(s2.burn_quanta));
  st.obligations = String(Number(before) - Number(dec));
  b = await S.confirmBurn(sid2, { obligationsBefore: before });
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(b.settlement.state, 'burn_validated');

  S.allocate(sid2, 'liquidity');
  const dep = X.buildSingleAssetDeposit({ from: RECEIVER, currency: CUR, issuer: ISSUER, amountQuanta: s2.liquidity_quanta });
  assert.equal(dep.Flags, X.TF_SINGLE_ASSET);
  const hd = H(23); S.recordSubmitted(sid2, 'liquidity', hd);
  const liq = require('./infamous-economy-model').formatQuanta(BigInt(s2.liquidity_quanta));
  const lpNode = (holder, prev, fin) => ({ ModifiedNode: { LedgerEntryType: 'RippleState', FinalFields: { Balance: { currency: LP, issuer: AMM, value: fin }, LowLimit: { currency: LP, issuer: holder }, HighLimit: { currency: LP, issuer: AMM } }, PreviousFields: { Balance: { currency: LP, issuer: AMM, value: prev } } } });
  st.txs[hd] = { validated: true, ledger_index: 1012, hash: hd, tx_json: { ...dep, Amount: { currency: CUR, issuer: ISSUER, value: liq } }, meta: { TransactionResult: 'tesSUCCESS', AffectedNodes: [lpNode(RECEIVER, '0', '4.25')] } };
  const l = await S.confirmLiquidity(sid2);
  assert.equal(l.ok, true, JSON.stringify(l)); assert.equal(l.lpReceived, '4.25'); assert.equal(l.settlement.state, 'lp_received');
  S.markLpLockPending(sid2, H(24));
  // locker not blackholed -> stays pending
  st.accounts[LOCKER] = { Flags: 0, RegularKey: X.ACCOUNT_ONE };
  let lk = await S.confirmLpLock(sid2, { locker: LOCKER });
  assert.equal(lk.ok, false); assert.ok(lk.reasons.includes('master_key_enabled')); assert.equal(S.settlement(sid2).state, 'lp_lock_pending');
  st.accounts[LOCKER] = { Flags: 0x00100000, RegularKey: X.ACCOUNT_ONE };
  st.lines[LOCKER] = [{ currency: LP, balance: '4.25' }];
  lk = await S.confirmLpLock(sid2, { locker: LOCKER });
  assert.equal(lk.ok, true, JSON.stringify(lk)); assert.equal(lk.settlement.state, 'lp_lock_verified');
  assert.deepEqual(S.transitions(sid2).map(t => t.to_state), ['payment_verified', 'burn_allocated', 'burn_submitted', 'burn_validated', 'liquidity_allocated', 'liquidity_submitted', 'liquidity_validated', 'lp_received', 'lp_lock_pending', 'lp_lock_verified']);
  const rec = S.reconcile();
  assert.deepEqual(rec.issues, []); assert.equal(rec.byState.lp_lock_verified, 1);
  S.close();
  S = X.openSettlement({ file: S.__file, request: mockRpc(st), allowlist: ALLOW });
});

test('single-asset AMM deposit verifier: LP delta from metadata; rejects two-asset, wrong pair, wrong amount, no LP; fee impact', () => {
  const base = { validated: true, ledger_index: 5, tx_json: { TransactionType: 'AMMDeposit', Account: RECEIVER, Asset: { currency: CUR, issuer: ISSUER }, Asset2: { currency: 'XRP' }, Amount: { currency: CUR, issuer: ISSUER, value: '10' }, Flags: X.TF_SINGLE_ASSET },
    meta: { TransactionResult: 'tesSUCCESS', AffectedNodes: [
      { ModifiedNode: { LedgerEntryType: 'RippleState', FinalFields: { Balance: { currency: LP, issuer: RECEIVER, value: '-7.5' }, LowLimit: { issuer: AMM }, HighLimit: { issuer: RECEIVER } }, PreviousFields: { Balance: { currency: LP, issuer: RECEIVER, value: '-2' } } } }] } };
  const args = { from: RECEIVER, currency: CUR, issuer: ISSUER, amountQuanta: 10_000_000n, ammAccount: AMM, lpCurrency: LP };
  const v = X.verifySingleAssetDeposit(base, args);
  assert.equal(v.status, 'validated'); assert.equal(v.lpReceived, '5.5', 'holder on high side: sign flipped');
  const clone = f => { const c = JSON.parse(JSON.stringify(base)); f(c); return c; };
  assert.equal(X.verifySingleAssetDeposit(clone(c => { c.tx_json.Flags = 0x00010000; }), args).reason, 'not_single_asset');
  assert.equal(X.verifySingleAssetDeposit(clone(c => { c.tx_json.Asset.issuer = OTHER; }), args).reason, 'wrong_pool_pair');
  assert.equal(X.verifySingleAssetDeposit(clone(c => { c.tx_json.Amount.value = '11'; }), args).reason, 'deposit_amount_mismatch');
  assert.equal(X.verifySingleAssetDeposit(clone(c => { c.meta.AffectedNodes = []; }), args).reason, 'no_lp_received');
  assert.equal(X.verifySingleAssetDeposit(clone(c => { c.validated = false; }), args).status, 'pending');
  const fi = X.singleAssetFeeImpact({ lpSupplyBefore: '223606.797749979', poolTokensBeforeQuanta: 10_000_000n * 1_000_000n, depositQuanta: 10_000_000n, lpReceivedScaled: X.decimalToScaled('0.2') });
  assert.equal(fi.belowProportionalShare, true);
});

test('permanent LP lock verifier: accepts blackholed locker with LP; rejects active master key, wrong regular key, signer list, no LP', async () => {
  const st = ledgerState();
  let v = await X.verifyLpLock(mockRpc(st), { locker: LOCKER, ammAccount: AMM, lpCurrency: LP, minLpScaled: X.decimalToScaled('5') });
  assert.equal(v.ok, true, JSON.stringify(v)); assert.equal(v.blackhole.lsfDisableMaster, true); assert.equal(v.blackhole.regularKey, X.ACCOUNT_ONE); assert.equal(v.blackhole.signerLists, 0);
  st.accounts[LOCKER] = { Flags: 0, RegularKey: X.ACCOUNT_ONE };
  v = await X.verifyLpLock(mockRpc(st), { locker: LOCKER, ammAccount: AMM, lpCurrency: LP });
  assert.deepEqual(v.reasons, ['master_key_enabled']);
  st.accounts[LOCKER] = { Flags: 0x00100000 };
  v = await X.verifyLpLock(mockRpc(st), { locker: LOCKER, ammAccount: AMM, lpCurrency: LP });
  assert.deepEqual(v.reasons, ['regular_key_not_account_one']);
  st.accounts[LOCKER] = { Flags: 0x00100000, RegularKey: X.ACCOUNT_ONE }; st.signerLists[LOCKER] = [{ LedgerEntryType: 'SignerList' }];
  v = await X.verifyLpLock(mockRpc(st), { locker: LOCKER, ammAccount: AMM, lpCurrency: LP });
  assert.deepEqual(v.reasons, ['signer_list_present']);
  st.signerLists[LOCKER] = []; st.lines[LOCKER] = [];
  v = await X.verifyLpLock(mockRpc(st), { locker: LOCKER, ammAccount: AMM, lpCurrency: LP });
  assert.ok(v.reasons.includes('locker_no_lp_balance'));
  const bh = X.buildLockerBlackhole({ locker: LOCKER });
  assert.equal(bh[0].RegularKey, 'rrrrrrrrrrrrrrrrrrrrBZbvji'); assert.equal(bh[1].SetFlag, 4);
});

test('reward reserve payout: pre-funded reserve, recipient trustline, global event dedup, validated receipt', async () => {
  const st = ledgerState();
  const S = X.openSettlement({ request: mockRpc(st), allowlist: ALLOW });
  const R = { reserve: RESERVE, issuer: ISSUER, currency: CUR };
  assert.equal(S.bookReward({ eventId: 'job-1', account: S1, recipient: PLAYER, quanta: 5_000_000n }).ok, true);
  assert.equal(S.bookReward({ eventId: 'job-1', account: 'b'.repeat(32), recipient: OTHER, quanta: 5_000_000n }).reason, 'duplicate_event', 'global dedup across accounts');
  st.lines[PLAYER] = [];
  let p = await S.prepareReward('job-1', R);
  assert.deepEqual(p.reasons, ['recipient_no_trustline']); assert.equal(S.reward('job-1').state, 'unpaid');
  st.lines[PLAYER] = [{ currency: CUR, balance: '0' }]; st.lines[RESERVE] = [{ currency: CUR, balance: '0.000001' }];
  p = await S.prepareReward('job-1', R);
  assert.deepEqual(p.reasons, ['reserve_insufficient']);
  st.lines[RESERVE] = [{ currency: CUR, balance: '-100' }];
  p = await S.prepareReward('job-1', R);
  assert.equal(p.ok, true, JSON.stringify(p)); assert.equal(p.unsignedPayment.Destination, PLAYER);
  const hr = H(31);
  st.txs[hr] = { validated: false, ledger_index: 20, hash: hr, tx_json: p.unsignedPayment, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: p.unsignedPayment.Amount } };
  assert.equal(S.recordRewardSubmitted('job-1', hr).ok, true);
  assert.equal((await S.confirmReward('job-1', R)).status, 'pending'); assert.equal(S.reward('job-1').state, 'submitted', 'not delivered until validated');
  st.txs[hr].validated = true;
  const c = await S.confirmReward('job-1', R);
  assert.equal(c.ok, true); assert.equal(S.reward('job-1').state, 'delivered');
  assert.equal(S.recordRewardSubmitted('job-1', H(32)).ok, false, 'delivered reward cannot be paid again');
  // memo must bind the event
  const bad = X.verifyRewardReceipt({ ...st.txs[hr], tx_json: { ...p.unsignedPayment, Memos: memo('ie-reward:other') } }, { ...R, recipient: PLAYER, amountQuanta: 5_000_000n, eventId: 'job-1' });
  assert.equal(bad.reason, 'event_memo_mismatch');
});

test('concurrent checkout: concurrent receipts for one quote grant once', async () => {
  const { st, S, q } = await setup();
  const h1 = H(41), h2 = H(42);
  st.txs[h1] = paymentTx(q, { hash: h1 }); st.txs[h2] = paymentTx(q, { hash: h2 });
  const rs = await Promise.all([S.processReceipt({ quoteId: q.id, hash: h1 }), S.processReceipt({ quoteId: q.id, hash: h2 })]);
  assert.equal(rs.filter(r => r.ok && !r.repeated).length, 1);
  assert.equal(S.inventory(S1, 'sidearm'), 1);
  assert.equal(S.db.prepare('SELECT COUNT(*) n FROM ie_tn_settlements').get().n, 1);
});

test('isolation: adapter never signs/submits, never opens shop.db, no other subsystem', () => {
  const code = fs.readFileSync(path.join(__dirname, 'infamous-economy-xrpl.js'), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  for (const re of [/shop\.db/, /estate[_./-]/i, /\.sign\(/, /submitAndWait/, /\.submit\(/, /fromSeed/, /Wallet\.generate/, /mainnet/i.source && /s1\.ripple\.com/]) assert.doesNotMatch(code, re, String(re));
});
