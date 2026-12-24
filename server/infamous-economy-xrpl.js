'use strict';
// INFAMOUS economy - Gate 3: XRPL TESTNET adapter, allowlist / receipt / AMM / LP-lock / reward verifiers and
// persisted settlement state machine.
//
// Isolation and safety:
//   - Only usable when INFAMOUS_ECONOMY=1 AND INFAMOUS_ECONOMY_TESTNET=1 AND INFAMOUS_ECONOMY_XRPL_RPC points at an
//     allowlisted XRPL *Testnet* host. Mainnet hosts are refused. Production stays off.
//   - This module NEVER signs and NEVER submits transactions. It builds UNSIGNED transaction JSON only, and verifies
//     validated ledger data fetched from a trusted Testnet RPC.
//   - Own SQLite file (infamous-economy-testnet.db) with its own ie_tn_* tables. Never opens data/shop.db and never
//     reads or writes any other tables.
//   - Amounts are integer BigInt quanta (10^-6 token) or drops. No binary floating point for amounts.

const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const M = require('./infamous-economy-model');

const TESTNET_RPC_HOSTS = Object.freeze(['s.altnet.rippletest.net', 'testnet.xrpl-labs.com', 'clio.altnet.rippletest.net']);
const ACCOUNT_ONE = 'rrrrrrrrrrrrrrrrrrrrBZbvji';
const TF_PARTIAL_PAYMENT = 0x00020000;
const TF_SINGLE_ASSET = 0x00080000;
const LSF = Object.freeze({ RequireAuth: 0x00040000, GlobalFreeze: 0x00400000, DisableMaster: 0x00100000 });
const NO_TRANSFER_FEE = 1_000_000_000;
const RIPPLE_EPOCH_OFFSET = 946684800;
const POLICY_VERSION = 'infamous-economy-gate3-testnet-v1';
const Q = 1_000_000n;

const bad = (code, detail) => { const e = new Error(code); e.code = code; e.detail = detail; throw e; };

// ---------- config ----------
function rpcHost(rpc) { try { const u = new URL(String(rpc)); return /^(https?|wss?):$/.test(u.protocol) ? u.hostname.toLowerCase() : null; } catch { return null; } }
function isTestnetRpc(rpc) { const h = rpcHost(rpc); return !!h && TESTNET_RPC_HOSTS.includes(h); }
function testnetConfig(env = process.env) {
  const reasons = [];
  if (env.INFAMOUS_ECONOMY !== '1') reasons.push('infamous_economy_disabled');
  if (env.INFAMOUS_ECONOMY_TESTNET !== '1') reasons.push('testnet_mode_disabled');
  if (!env.INFAMOUS_ECONOMY_XRPL_RPC) reasons.push('rpc_missing');
  else if (!isTestnetRpc(env.INFAMOUS_ECONOMY_XRPL_RPC)) reasons.push('rpc_not_allowlisted_testnet');
  let allowlist = null;
  if (env.INFAMOUS_ECONOMY_TESTNET_ALLOWLIST) { try { allowlist = JSON.parse(env.INFAMOUS_ECONOMY_TESTNET_ALLOWLIST); } catch { reasons.push('allowlist_malformed'); } }
  return { enabled: reasons.length === 0, reasons, rpc: env.INFAMOUS_ECONOMY_XRPL_RPC || null, allowlist };
}

// JSON-RPC over HTTPS (allowlisted Testnet hosts only). Injectable for offline tests.
function createRpc({ url, fetchImpl = globalThis.fetch, timeoutMs = 15_000 } = {}) {
  if (!isTestnetRpc(url)) bad('rpc_not_allowlisted_testnet', url);
  const httpUrl = String(url).replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/:51233\/?$/, ':51234/');
  return async function request(method, params = {}) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(httpUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }), signal: ctl.signal });
      if (!r.ok) bad('rpc_http_' + r.status);
      const j = await r.json();
      const res = j.result ?? j;
      if (res.status === 'error' || res.error) { const e = new Error('rpc_error'); e.code = 'rpc_error'; e.rpcError = res.error; throw e; }
      return res;
    } finally { clearTimeout(timer); }
  };
}

// ---------- amount helpers ----------
const quantaToDecimal = q => M.formatQuanta(q);
function currencyHex(code) {
  if (typeof code !== 'string') return '';
  if (code === 'XRP') return 'XRP';
  if (/^[0-9A-Fa-f]{40}$/.test(code)) return code.toUpperCase();
  if (code.length === 3) return code;
  return Buffer.from(code, 'utf8').toString('hex').toUpperCase().padEnd(40, '0');
}
const sameCurrency = (a, b) => currencyHex(a) === currencyHex(b);
function tokenQuanta(amount, currency, issuer) {
  if (!amount || typeof amount !== 'object') return null;
  if (!sameCurrency(amount.currency, currency) || amount.issuer !== issuer) return null;
  try { return M.normalizeTokenAmount(String(amount.value)); } catch { return null; }
}
const LP_SCALE = 15;   // LP token balances: exact math at 1e-15 units
function decimalToScaled(value, scale = LP_SCALE) {
  const m = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,3}))?$/.exec(String(value).trim());
  if (!m) bad('malformed_amount', value);
  let digits = m[1] + (m[2] || ''), exp = (m[3] ? parseInt(m[3], 10) : 0) - (m[2] || '').length + scale;
  if (exp < 0) { const cut = digits.slice(exp); if (/[1-9]/.test(cut)) bad('precision_unsupported', value); digits = digits.slice(0, exp) || '0'; exp = 0; }
  return BigInt(digits) * 10n ** BigInt(exp);
}
function scaledToDecimal(v, scale = LP_SCALE) { const s = 10n ** BigInt(scale); const f = (v % s).toString().padStart(scale, '0').replace(/0+$/, ''); return f ? (v / s) + '.' + f : String(v / s); }
const signedScaled = (s, scale = LP_SCALE) => { s = String(s); const neg = s.startsWith('-'); const v = decimalToScaled(neg ? s.slice(1) : s, scale); return neg ? -v : v; };
// decimalDiffQuanta(a, b) = a - b, in 6-dp quanta (decimal strings, may be negative)
const decimalDiffQuanta = (a, b) => signedScaled(a, 6) - signedScaled(b, 6);
function rationalToDecimalFloor(num, den, places) {
  const scale = 10n ** BigInt(places);
  const v = (num * scale) / den;
  const f = (v % scale).toString().padStart(places, '0').replace(/0+$/, '');
  return f ? (v / scale) + '.' + f : String(v / scale);
}

// ---------- allowlist + pool verification ----------
// allow: { currency, issuer, ammAccount, receiver, lpCurrency? }
const DEFAULT_POOL_POLICY = Object.freeze({ minTokenDepthQuanta: 100_000n * Q, minXrpDepthDrops: 100n * Q, maxLedgerAgeSec: 120, maxTradingFee: 1000 });

async function verifyAllowlist(request, allow, { policy = {}, now = () => Date.now() } = {}) {
  const P = { ...DEFAULT_POOL_POLICY, ...policy };
  const reasons = [];
  if (!allow || !allow.currency || !allow.issuer || !allow.ammAccount || !allow.receiver) return { ok: false, reasons: ['allowlist_incomplete'] };
  const ledger = await request('ledger', { ledger_index: 'validated' });
  const ledgerIndex = Number(ledger.ledger_index ?? ledger.ledger?.ledger_index);
  const closeTime = Number(ledger.ledger?.close_time ?? ledger.close_time);
  const ageSec = Math.floor(now() / 1000) - (closeTime + RIPPLE_EPOCH_OFFSET);
  if (!Number.isFinite(ageSec) || ageSec > P.maxLedgerAgeSec || ageSec < -120) reasons.push('stale_ledger');

  let amm = null;
  try { amm = (await request('amm_info', { asset: { currency: 'XRP' }, asset2: { currency: allow.currency, issuer: allow.issuer }, ledger_index: 'validated' })).amm; }
  catch { reasons.push('pool_missing'); }
  let tokenReserve = null, xrpReserve = null, tradingFee = null, lpToken = null;
  if (amm) {
    if (amm.account !== allow.ammAccount) reasons.push('amm_account_mismatch');
    const sides = [amm.amount, amm.amount2];
    const xrpSide = sides.find(s => typeof s === 'string');
    const tokSide = sides.find(s => s && typeof s === 'object');
    if (!xrpSide || !tokSide) reasons.push('pair_not_token_xrp');
    else {
      if (!sameCurrency(tokSide.currency, allow.currency) || tokSide.issuer !== allow.issuer) reasons.push('pair_asset_mismatch');
      xrpReserve = /^\d+$/.test(xrpSide) ? BigInt(xrpSide) : null;
      try { tokenReserve = M.normalizeTokenAmount(String(tokSide.value)); } catch { tokenReserve = null; }
    }
    tradingFee = Number(amm.trading_fee ?? 0);
    if (!Number.isInteger(tradingFee) || tradingFee < 0 || tradingFee > P.maxTradingFee) reasons.push('trading_fee_unsupported');
    lpToken = amm.lp_token ? { currency: amm.lp_token.currency, issuer: amm.lp_token.issuer, supply: String(amm.lp_token.value) } : null;
    if (!lpToken || lpToken.issuer !== amm.account) reasons.push('lp_token_mismatch');
    if (allow.lpCurrency && lpToken && !sameCurrency(lpToken.currency, allow.lpCurrency)) reasons.push('lp_token_mismatch');
    if (amm.asset_frozen || amm.asset2_frozen) reasons.push('frozen_asset');
    if (tokenReserve != null && tokenReserve < BigInt(P.minTokenDepthQuanta)) reasons.push('illiquid_pool');
    if (xrpReserve != null && xrpReserve < BigInt(P.minXrpDepthDrops)) reasons.push('illiquid_pool');
    if (tokenReserve == null || xrpReserve == null) reasons.push('pool_reserves_unreadable');
  }

  let issuerInfo = null;
  try { issuerInfo = (await request('account_info', { account: allow.issuer, ledger_index: 'validated' })).account_data; }
  catch { reasons.push('issuer_missing'); }
  let transferRate = NO_TRANSFER_FEE;
  if (issuerInfo) {
    const f = Number(issuerInfo.Flags || 0);
    if (f & LSF.GlobalFreeze) reasons.push('frozen_asset');
    if (f & LSF.RequireAuth) reasons.push('require_auth_unsupported');
    transferRate = issuerInfo.TransferRate == null ? NO_TRANSFER_FEE : Number(issuerInfo.TransferRate);
    if (transferRate > NO_TRANSFER_FEE) reasons.push('transfer_fee_unsupported');
    if (transferRate < NO_TRANSFER_FEE) reasons.push('transfer_rate_discount_unsupported');
  }

  let recvLine = null;
  try {
    const lines = (await request('account_lines', { account: allow.receiver, peer: allow.issuer, ledger_index: 'validated' })).lines || [];
    recvLine = lines.find(l => sameCurrency(l.currency, allow.currency)) || null;
  } catch { reasons.push('receiver_missing'); }
  if (!recvLine) reasons.push('receiver_no_trustline');
  else if (recvLine.freeze || recvLine.freeze_peer) reasons.push('frozen_asset');

  let obligations = null;
  try { obligations = await issuerObligations(request, allow.issuer, allow.currency); } catch { /* optional evidence */ }

  let price = null;
  if (reasons.length === 0 && tokenReserve && xrpReserve) {
    // Conservative server-side reference: validated pool spot (XRP per token) haircut by the AMM trading fee. Never client-supplied.
    price = rationalToDecimalFloor(xrpReserve * BigInt(100000 - (tradingFee || 0)), tokenReserve * 100000n, 12);
    if (/^0(?:\.0+)?$/.test(price)) { reasons.push('bad_price'); price = null; }
  }
  return {
    ok: reasons.length === 0, reasons: [...new Set(reasons)], ledgerIndex, ledgerAgeSec: ageSec,
    pool: amm ? { ammAccount: amm.account, tokenReserveQuanta: tokenReserve?.toString() ?? null, xrpReserveDrops: xrpReserve?.toString() ?? null, tradingFee, lpToken } : null,
    issuer: { transferRate, flags: issuerInfo ? Number(issuerInfo.Flags || 0) : null, obligations },
    priceXrp: price, policyVersion: POLICY_VERSION,
  };
}

// XRP-equivalent target -> token quanta at the verified conservative price, rounded UP once to a 10-quantum lot.
function quoteFromReference(targetDrops, verification, { maxRoundingBps = 100 } = {}) {
  if (!verification || !verification.ok || !verification.priceXrp) return { ok: false, suspended: true, reason: verification?.reasons?.[0] || 'unverified_reference' };
  const ex = M.exactQuoteQuanta(BigInt(targetDrops), verification.priceXrp);
  const amount = ((ex.num + ex.den * 10n - 1n) / (ex.den * 10n)) * 10n;
  const added = amount * ex.den - ex.num;
  if (added * 10_000n > BigInt(maxRoundingBps) * ex.num) return { ok: false, suspended: true, reason: 'excessive_rounding' };
  return { ok: true, amountQuanta: amount, priceXrp: verification.priceXrp, ledgerIndex: verification.ledgerIndex };
}

// ---------- receipt extraction & finality ----------
function memoText(tx) {
  const memos = tx.Memos || [];
  if (memos.length !== 1 || !memos[0].Memo || typeof memos[0].Memo.MemoData !== 'string') return null;
  const hex = memos[0].Memo.MemoData;
  if (!/^[0-9A-Fa-f]*$/.test(hex) || hex.length % 2) return null;
  return Buffer.from(hex, 'hex').toString('utf8');
}
const txView = txr => { const tx = txr.tx_json ? { ...txr.tx_json } : { ...txr }; return { tx, meta: txr.meta ?? tx.meta, ledgerIndex: Number(txr.ledger_index ?? tx.ledger_index), hash: String(txr.hash ?? tx.hash ?? '').toUpperCase() }; };

// Pure verifier of an independently fetched tx result against a bound quote.
function verifyPaymentReceipt(txr, quote) {
  if (!txr || txr.error === 'txnNotFound') return { status: 'pending', reason: 'not_found_yet' };
  const { tx, meta, ledgerIndex, hash } = txView(txr);
  const ex = { hash, ledgerIndex: Number.isFinite(ledgerIndex) ? ledgerIndex : null, source: tx.Account ?? null, destination: tx.Destination ?? null,
    destinationTag: tx.DestinationTag ?? null, memo: memoText(tx), type: tx.TransactionType ?? null };
  if (txr.validated !== true) return { status: 'pending', reason: 'not_validated', extracted: ex };
  if (!meta || typeof meta !== 'object') return { status: 'quarantine', reason: 'metadata_missing', extracted: ex };
  ex.result = meta.TransactionResult;
  if (meta.TransactionResult !== 'tesSUCCESS') return { status: 'quarantine', reason: 'tx_failed', extracted: ex };
  if (tx.TransactionType !== 'Payment') return { status: 'quarantine', reason: 'not_payment', extracted: ex };
  if ((Number(tx.Flags || 0) & TF_PARTIAL_PAYMENT) !== 0) return { status: 'quarantine', reason: 'partial_payment_flag', extracted: ex };
  if (Array.isArray(tx.Paths) && tx.Paths.length) return { status: 'quarantine', reason: 'paths_unsupported', extracted: ex };
  if (tx.SendMax !== undefined) return { status: 'quarantine', reason: 'sendmax_unsupported', extracted: ex };
  if (tx.DeliverMin !== undefined) return { status: 'quarantine', reason: 'delivermin_unsupported', extracted: ex };
  const delivered = meta.delivered_amount ?? meta.DeliveredAmount;
  if (delivered === undefined || delivered === 'unavailable') return { status: 'quarantine', reason: 'delivered_amount_unavailable', extracted: ex };
  if (typeof delivered !== 'object') return { status: 'quarantine', reason: 'delivered_not_issued_token', extracted: ex };
  ex.delivered = { currency: delivered.currency, issuer: delivered.issuer, value: delivered.value };
  if (!sameCurrency(delivered.currency, quote.currency)) return { status: 'quarantine', reason: 'wrong_currency', extracted: ex };
  if (delivered.issuer !== quote.issuer) return { status: 'quarantine', reason: 'wrong_issuer', extracted: ex };
  if (tx.Account !== quote.buyer) return { status: 'quarantine', reason: 'wrong_source', extracted: ex };
  if (tx.Destination !== quote.receiver) return { status: 'quarantine', reason: 'wrong_destination', extracted: ex };
  if ((tx.DestinationTag ?? null) !== (quote.destinationTag ?? null)) return { status: 'quarantine', reason: 'wrong_destination_tag', extracted: ex };
  if (ex.memo !== quote.memo) return { status: 'quarantine', reason: 'memo_mismatch', extracted: ex };
  if (!Number.isFinite(ledgerIndex)) return { status: 'quarantine', reason: 'ledger_unknown', extracted: ex };
  if (ledgerIndex < quote.minLedger) return { status: 'quarantine', reason: 'before_quote_window', extracted: ex };
  if (ledgerIndex > quote.maxLedger) return { status: 'quarantine', reason: 'late_receipt', extracted: ex };
  if (tx.LastLedgerSequence != null && Number(tx.LastLedgerSequence) > quote.maxLedger) return { status: 'quarantine', reason: 'last_ledger_beyond_quote', extracted: ex };
  let dq; try { dq = M.normalizeTokenAmount(String(delivered.value)); } catch { return { status: 'quarantine', reason: 'delivered_amount_malformed', extracted: ex }; }
  let stated = null;
  const statedAmount = tx.Amount ?? tx.DeliverMax;   // API v2 names the Payment Amount field DeliverMax
  if (statedAmount && typeof statedAmount === 'object' && sameCurrency(statedAmount.currency, quote.currency) && statedAmount.issuer === quote.issuer) { try { stated = M.normalizeTokenAmount(String(statedAmount.value)); } catch {} }
  if (stated == null || stated !== dq) return { status: 'quarantine', reason: 'amount_delivered_mismatch', extracted: ex };
  ex.deliveredQuanta = dq.toString();
  const want = BigInt(quote.amountQuanta);
  if (dq > want) return { status: 'quarantine', reason: 'overpayment', extracted: ex };
  if (dq < want) return { status: 'quarantine', reason: 'underpayment', extracted: ex };
  return { status: 'verified', extracted: ex, deliveredQuanta: dq };
}

async function fetchTx(request, hash) {
  try { return await request('tx', { transaction: hash, api_version: 2 }); }
  catch (e) { if (e.rpcError === 'txnNotFound') return { error: 'txnNotFound' }; throw e; }
}

// ---------- unsigned builders (this module never signs) ----------
const memoEntry = text => ({ Memo: { MemoData: Buffer.from(String(text), 'utf8').toString('hex').toUpperCase() } });
function buildBuyerPayment(q) {
  const tx = { TransactionType: 'Payment', Account: q.buyer, Destination: q.receiver,
    Amount: { currency: q.currency, issuer: q.issuer, value: quantaToDecimal(BigInt(q.amountQuanta)) }, LastLedgerSequence: q.maxLedger, Memos: [memoEntry(q.memo)] };
  if (q.destinationTag != null) tx.DestinationTag = q.destinationTag;
  return tx;
}
const buildBurnPayment = ({ from, issuer, currency, amountQuanta, memo }) => ({ TransactionType: 'Payment', Account: from, Destination: issuer,
  Amount: { currency, issuer, value: quantaToDecimal(BigInt(amountQuanta)) }, ...(memo ? { Memos: [memoEntry(memo)] } : {}) });
function buildSingleAssetDeposit({ from, currency, issuer, amountQuanta, minLpOut, lpCurrency, ammAccount }) {
  const tx = { TransactionType: 'AMMDeposit', Account: from, Asset: { currency, issuer }, Asset2: { currency: 'XRP' },
    Amount: { currency, issuer, value: quantaToDecimal(BigInt(amountQuanta)) }, Flags: TF_SINGLE_ASSET };
  if (minLpOut != null) tx.LPTokenOut = { currency: lpCurrency, issuer: ammAccount, value: String(minLpOut) };
  return tx;
}
const buildLpLockTransfer = ({ from, locker, lpCurrency, ammAccount, lpAmount }) => ({ TransactionType: 'Payment', Account: from, Destination: locker, Amount: { currency: lpCurrency, issuer: ammAccount, value: String(lpAmount) } });
const buildLockerTrustline = ({ locker, lpCurrency, ammAccount }) => ({ TransactionType: 'TrustSet', Account: locker, LimitAmount: { currency: lpCurrency, issuer: ammAccount, value: '1000000000' } });
const buildLockerBlackhole = ({ locker }) => [{ TransactionType: 'SetRegularKey', Account: locker, RegularKey: ACCOUNT_ONE }, { TransactionType: 'AccountSet', Account: locker, SetFlag: 4 }];
const buildRewardPayment = ({ reserve, recipient, issuer, currency, amountQuanta, eventId }) => ({ TransactionType: 'Payment', Account: reserve, Destination: recipient,
  Amount: { currency, issuer, value: quantaToDecimal(BigInt(amountQuanta)) }, Memos: [memoEntry('ie-reward:' + eventId)] });

// ---------- balances ----------
async function lineBalance(request, account, peer, currency) {
  try {
    const lines = (await request('account_lines', { account, peer, ledger_index: 'validated' })).lines || [];
    const l = lines.find(x => sameCurrency(x.currency, currency));
    return l ? { exists: true, value: String(l.balance), line: l } : { exists: false, value: '0' };
  } catch (e) { if (e.rpcError === 'actNotFound') return { exists: false, value: '0' }; throw e; }
}
async function issuerObligations(request, issuer, currency) {
  const gb = await request('gateway_balances', { account: issuer, ledger_index: 'validated' });
  const ob = gb.obligations || {};
  const k = Object.keys(ob).find(c => sameCurrency(c, currency));
  return k ? String(ob[k]) : '0';
}

// ---------- burn (return to issuer) ----------
function verifyBurnReceipt(txr, { from, issuer, currency, amountQuanta, memo }) {
  if (!txr || txr.error === 'txnNotFound' || txr.validated !== true) return { status: 'pending', reason: 'not_validated' };
  const { tx, meta, ledgerIndex } = txView(txr);
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') return { status: 'failed', reason: 'tx_failed', result: meta?.TransactionResult };
  if (tx.TransactionType !== 'Payment' || tx.Account !== from || tx.Destination !== issuer) return { status: 'failed', reason: 'wrong_parties' };
  if ((Number(tx.Flags || 0) & TF_PARTIAL_PAYMENT) !== 0 || (tx.Paths && tx.Paths.length)) return { status: 'failed', reason: 'partial_or_paths' };
  const dq = tokenQuanta(meta.delivered_amount ?? meta.DeliveredAmount, currency, issuer);
  if (dq == null || dq !== BigInt(amountQuanta)) return { status: 'failed', reason: 'delivered_mismatch' };
  if (memo && memoText(tx) !== memo) return { status: 'failed', reason: 'memo_mismatch' };
  return { status: 'validated', ledgerIndex, deliveredQuanta: dq.toString() };
}

// ---------- single-asset AMM deposit ----------
function lpDeltaFromMeta(meta, holder, lpCurrency, ammAccount) {
  let delta = 0n, found = false;
  for (const n of meta.AffectedNodes || []) {
    const node = n.ModifiedNode || n.CreatedNode || n.DeletedNode; if (!node || node.LedgerEntryType !== 'RippleState') continue;
    const f = node.FinalFields || node.NewFields; if (!f || !f.Balance || !sameCurrency(f.Balance.currency, lpCurrency)) continue;
    const low = f.LowLimit?.issuer, high = f.HighLimit?.issuer;
    if (!((low === holder && high === ammAccount) || (high === holder && low === ammAccount))) continue;
    const fin = n.DeletedNode ? 0n : signedScaled(String(f.Balance.value));
    const prev = n.CreatedNode ? 0n : node.PreviousFields?.Balance ? signedScaled(String(node.PreviousFields.Balance.value)) : fin;
    let d = fin - prev;
    if (low !== holder) d = -d;      // balance is from the low account's perspective
    delta += d; found = true;
  }
  return found ? delta : null;
}
function verifySingleAssetDeposit(txr, { from, currency, issuer, amountQuanta, ammAccount, lpCurrency }) {
  if (!txr || txr.error === 'txnNotFound' || txr.validated !== true) return { status: 'pending', reason: 'not_validated' };
  const { tx, meta, ledgerIndex } = txView(txr);
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') return { status: 'failed', reason: 'tx_failed', result: meta?.TransactionResult };
  if (tx.TransactionType !== 'AMMDeposit' || tx.Account !== from) return { status: 'failed', reason: 'wrong_type_or_sender' };
  if ((Number(tx.Flags || 0) & TF_SINGLE_ASSET) === 0) return { status: 'failed', reason: 'not_single_asset' };
  if (tx.Amount2 !== undefined) return { status: 'failed', reason: 'two_asset_fields' };
  const pair = [tx.Asset, tx.Asset2];
  const tok = pair.find(a => a && a.currency !== 'XRP'), xrp = pair.find(a => a && a.currency === 'XRP');
  if (!tok || !xrp || !sameCurrency(tok.currency, currency) || tok.issuer !== issuer) return { status: 'failed', reason: 'wrong_pool_pair' };
  const depAmount = tx.Amount ?? tx.AssetIn ?? tx.Asset1In;   // tolerate API v2 field naming
  if (!depAmount || typeof depAmount !== 'object' || !sameCurrency(depAmount.currency, currency) || depAmount.issuer !== issuer) return { status: 'failed', reason: 'deposit_asset_mismatch' };
  let amt; try { amt = M.normalizeTokenAmount(String(depAmount.value)); } catch { return { status: 'failed', reason: 'deposit_amount_malformed' }; }
  if (amt !== BigInt(amountQuanta)) return { status: 'failed', reason: 'deposit_amount_mismatch' };
  const lp = lpDeltaFromMeta(meta, from, lpCurrency, ammAccount);
  if (lp == null || lp <= 0n) return { status: 'failed', reason: 'no_lp_received' };
  return { status: 'validated', ledgerIndex, lpReceivedScaled: lp, lpReceived: scaledToDecimal(lp) };
}
// Single-asset deposits swap part of the deposited asset inside the pool and pay the trading fee on that part, so the LP
// received is strictly below the proportional share supply * deposit / poolTokensBefore.
function singleAssetFeeImpact({ lpSupplyBefore, poolTokensBeforeQuanta, depositQuanta, lpReceivedScaled }) {
  const supply = decimalToScaled(String(lpSupplyBefore));
  const proportional = supply * BigInt(depositQuanta) / BigInt(poolTokensBeforeQuanta);
  return { lpReceived: scaledToDecimal(lpReceivedScaled), proportionalShareUpperBound: scaledToDecimal(proportional), belowProportionalShare: lpReceivedScaled < proportional,
    shortfallVsProportional: scaledToDecimal(proportional - lpReceivedScaled) };
}

// ---------- permanent LP lock ----------
async function verifyLockerBlackholed(request, locker) {
  const reasons = [];
  let info;
  try { info = await request('account_info', { account: locker, ledger_index: 'validated', signer_lists: true }); }
  catch { return { ok: false, reasons: ['locker_missing'] }; }
  const ad = info.account_data, flags = Number(ad.Flags || 0);
  if (!(flags & LSF.DisableMaster)) reasons.push('master_key_enabled');
  if (ad.RegularKey !== ACCOUNT_ONE) reasons.push('regular_key_not_account_one');
  let signerLists = info.signer_lists;
  if (!Array.isArray(signerLists)) signerLists = (await request('account_objects', { account: locker, type: 'signer_list', ledger_index: 'validated' })).account_objects || [];
  if (signerLists.length) reasons.push('signer_list_present');
  return { ok: reasons.length === 0, reasons, flags, lsfDisableMaster: !!(flags & LSF.DisableMaster), regularKey: ad.RegularKey ?? null, signerLists: signerLists.length };
}
async function verifyLpLock(request, { locker, ammAccount, lpCurrency, minLpScaled }) {
  const bh = await verifyLockerBlackholed(request, locker);
  const bal = await lineBalance(request, locker, ammAccount, lpCurrency);
  const scaled = bal.exists ? decimalToScaled(String(bal.value).replace(/^-/, '')) : 0n;
  const reasons = [...bh.reasons];
  if (!bal.exists) reasons.push('locker_no_lp_trustline');
  if (scaled <= 0n) reasons.push('locker_no_lp_balance');
  if (minLpScaled != null && scaled < BigInt(minLpScaled)) reasons.push('locker_lp_below_expected');
  return { ok: reasons.length === 0, reasons, blackhole: bh, lpBalance: bal.value };
}

// ---------- reward reserve payout ----------
async function checkRewardEligibility(request, { reserve, recipient, issuer, currency, amountQuanta }) {
  const reasons = [];
  const rb = await lineBalance(request, reserve, issuer, currency);
  const haveRaw = rb.exists ? signedScaled(rb.value, 6) : 0n;
  const have = haveRaw < 0n ? -haveRaw : haveRaw;
  if (have < BigInt(amountQuanta)) reasons.push('reserve_insufficient');
  const rl = await lineBalance(request, recipient, issuer, currency);
  if (!rl.exists) reasons.push('recipient_no_trustline');
  else if (rl.line.freeze || rl.line.freeze_peer) reasons.push('recipient_trustline_frozen');
  return { ok: reasons.length === 0, reasons, reserveBalanceQuanta: have.toString() };
}
function verifyRewardReceipt(txr, { reserve, recipient, issuer, currency, amountQuanta, eventId }) {
  if (!txr || txr.error === 'txnNotFound' || txr.validated !== true) return { status: 'pending', reason: 'not_validated' };
  const { tx, meta, ledgerIndex, hash } = txView(txr);
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') return { status: 'failed', reason: 'tx_failed', result: meta?.TransactionResult };
  if (tx.TransactionType !== 'Payment' || tx.Account !== reserve || tx.Destination !== recipient) return { status: 'failed', reason: 'wrong_parties' };
  if ((Number(tx.Flags || 0) & TF_PARTIAL_PAYMENT) !== 0) return { status: 'failed', reason: 'partial_payment_flag' };
  const dq = tokenQuanta(meta.delivered_amount ?? meta.DeliveredAmount, currency, issuer);
  if (dq == null) return { status: 'failed', reason: 'wrong_asset_or_malformed' };
  if (dq !== BigInt(amountQuanta)) return { status: 'failed', reason: 'delivered_mismatch' };
  if (memoText(tx) !== 'ie-reward:' + eventId) return { status: 'failed', reason: 'event_memo_mismatch' };
  return { status: 'validated', ledgerIndex, hash };
}

// ---------- persisted settlement state machine ----------
const SCHEMA = `
PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS ie_tn_quotes(id TEXT PRIMARY KEY, session TEXT NOT NULL, buyer TEXT NOT NULL, sku TEXT NOT NULL, currency TEXT NOT NULL,
  issuer TEXT NOT NULL, receiver TEXT NOT NULL, amount_quanta TEXT NOT NULL, memo TEXT NOT NULL UNIQUE, destination_tag INTEGER,
  min_ledger INTEGER NOT NULL, max_ledger INTEGER NOT NULL, price_xrp TEXT NOT NULL, policy_version TEXT NOT NULL, state TEXT NOT NULL,
  created_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_tn_hash_claims(hash TEXT PRIMARY KEY, ref TEXT, kind TEXT NOT NULL, outcome TEXT NOT NULL, claimed_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_tn_settlements(id TEXT PRIMARY KEY, quote_id TEXT NOT NULL UNIQUE, session TEXT NOT NULL, sku TEXT NOT NULL,
  currency TEXT NOT NULL, issuer TEXT NOT NULL, payment_hash TEXT NOT NULL UNIQUE, gross_quanta TEXT NOT NULL, burn_quanta TEXT NOT NULL,
  liquidity_quanta TEXT NOT NULL, state TEXT NOT NULL, burn_hash TEXT, liquidity_hash TEXT, lp_lock_hash TEXT, lp_received TEXT,
  created_ms INTEGER NOT NULL, updated_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_tn_transitions(id INTEGER PRIMARY KEY AUTOINCREMENT, settlement_id TEXT NOT NULL, from_state TEXT, to_state TEXT NOT NULL,
  evidence_hash TEXT, detail TEXT, at_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_tn_inventory(session TEXT NOT NULL, sku TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(session, sku));
CREATE TABLE IF NOT EXISTS ie_tn_quarantine(id INTEGER PRIMARY KEY AUTOINCREMENT, quote_id TEXT, hash TEXT NOT NULL, reason TEXT NOT NULL,
  detail TEXT, state TEXT NOT NULL DEFAULT 'open', created_ms INTEGER NOT NULL, UNIQUE(hash, reason));
CREATE TABLE IF NOT EXISTS ie_tn_reconciliation(id INTEGER PRIMARY KEY AUTOINCREMENT, settlement_id TEXT, kind TEXT NOT NULL, expected TEXT,
  observed TEXT, ok INTEGER NOT NULL, detail TEXT, at_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_tn_reward_payouts(event_id TEXT PRIMARY KEY, account TEXT NOT NULL, recipient TEXT NOT NULL, quanta TEXT NOT NULL,
  state TEXT NOT NULL, tx_hash TEXT, ledger_index INTEGER, created_ms INTEGER NOT NULL, updated_ms INTEGER NOT NULL);
`;

const FLOW = Object.freeze({
  payment_verified: ['burn_allocated'],
  burn_allocated: ['burn_submitted'],
  burn_submitted: ['burn_validated', 'quarantined'],
  burn_validated: ['liquidity_allocated'],
  liquidity_allocated: ['liquidity_submitted'],
  liquidity_submitted: ['liquidity_validated', 'quarantined'],
  liquidity_validated: ['lp_received'],
  lp_received: ['lp_lock_pending'],
  lp_lock_pending: ['lp_lock_verified', 'quarantined'],
  lp_lock_verified: [],
  quarantined: [],
});

function openSettlement({ file = ':memory:', request, allowlist, now = () => Date.now(), poolPolicy = {} } = {}) {
  if (file && file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const allow = allowlist;

  function transition(sid, to, evidence, detail) {
    const s = db.prepare('SELECT state FROM ie_tn_settlements WHERE id=?').get(sid);
    if (!s) bad('unknown_settlement');
    if (!(FLOW[s.state] || []).includes(to)) bad('illegal_transition', s.state + '->' + to);
    db.prepare('UPDATE ie_tn_settlements SET state=?, updated_ms=? WHERE id=?').run(to, now(), sid);
    db.prepare('INSERT INTO ie_tn_transitions(settlement_id,from_state,to_state,evidence_hash,detail,at_ms) VALUES(?,?,?,?,?,?)').run(sid, s.state, to, evidence ?? null, detail ? JSON.stringify(detail) : null, now());
  }
  function quarantine(quoteId, hash, reason, detail) {
    db.prepare('INSERT OR IGNORE INTO ie_tn_quarantine(quote_id,hash,reason,detail,created_ms) VALUES(?,?,?,?,?)').run(quoteId ?? null, String(hash).toUpperCase(), reason, detail ? JSON.stringify(detail) : null, now());
  }
  const rowToQuote = r => ({ id: r.id, session: r.session, buyer: r.buyer, sku: r.sku, currency: r.currency, issuer: r.issuer, receiver: r.receiver,
    amountQuanta: r.amount_quanta, memo: r.memo, destinationTag: r.destination_tag, minLedger: r.min_ledger, maxLedger: r.max_ledger, priceXrp: r.price_xrp, state: r.state });
  const quoteRow = id => { const r = db.prepare('SELECT * FROM ie_tn_quotes WHERE id=?').get(id); return r ? rowToQuote(r) : null; };
  const publicQuote = id => { const q = quoteRow(id); return q && { ...q, amountTokens: quantaToDecimal(BigInt(q.amountQuanta)), label: M.SKUS[q.sku].label }; };
  const settlement = sid => db.prepare('SELECT * FROM ie_tn_settlements WHERE id=?').get(sid);
  const inv = (s, sku) => db.prepare('SELECT quantity FROM ie_tn_inventory WHERE session=? AND sku=?').get(s, sku)?.quantity ?? 0;

  async function createQuote({ session, buyer, sku, ledgerSpan = 20 }) {
    const spec = M.SKUS[sku]; if (!spec) return { ok: false, reason: 'unknown_sku' };
    const v = await verifyAllowlist(request, allow, { policy: poolPolicy, now });
    if (!v.ok) return { ok: false, suspended: true, reason: v.reasons[0], reasons: v.reasons };
    const q = quoteFromReference(spec.targetDrops, v);
    if (!q.ok) return q;
    return tx(() => {
      const open = db.prepare("SELECT id FROM ie_tn_quotes WHERE session=? AND sku=? AND state IN ('open','pending','expired','quarantined')").get(session, sku);
      if (open) return { ok: false, reason: 'unresolved_intent', quoteId: open.id };
      if (spec.kind === 'permanent' && inv(session, sku) > 0) return { ok: false, reason: 'already_owned' };
      const id = crypto.randomUUID(), memo = 'IE3-' + crypto.randomBytes(12).toString('hex').toUpperCase();
      db.prepare('INSERT INTO ie_tn_quotes(id,session,buyer,sku,currency,issuer,receiver,amount_quanta,memo,destination_tag,min_ledger,max_ledger,price_xrp,policy_version,state,created_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, session, buyer, sku, allow.currency, allow.issuer, allow.receiver, q.amountQuanta.toString(), memo, null, v.ledgerIndex, v.ledgerIndex + ledgerSpan, q.priceXrp, POLICY_VERSION, 'open', now());
      const pq = publicQuote(id);
      return { ok: true, quote: pq, unsignedPayment: buildBuyerPayment(pq) };
    });
  }
  function markPending(id) { db.prepare("UPDATE ie_tn_quotes SET state='pending' WHERE id=? AND state='open'").run(id); }
  function declineQuote(id, session) {
    return tx(() => {
      const q = db.prepare('SELECT * FROM ie_tn_quotes WHERE id=?').get(id);
      if (!q || q.session !== session) return { ok: false, reason: 'unknown_quote' };
      if (!['open'].includes(q.state)) return { ok: false, reason: 'quote_' + q.state };   // a pending (possibly signed) intent cannot be declined away
      db.prepare("UPDATE ie_tn_quotes SET state='declined' WHERE id=?").run(id);
      return { ok: true, declined: true };
    });
  }

  async function processReceipt({ quoteId, hash }) {
    hash = String(hash || '').toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(hash)) return { ok: false, reason: 'bad_hash' };
    const q = quoteRow(quoteId);
    if (!q) return { ok: false, reason: 'unknown_quote' };
    const txr = await fetchTx(request, hash);
    const v = verifyPaymentReceipt(txr, q);
    if (v.status === 'pending') {
      let validatedLedger = null;
      try { validatedLedger = Number((await request('ledger', { ledger_index: 'validated' })).ledger_index); } catch {}
      tx(() => {
        if (validatedLedger != null && validatedLedger > q.maxLedger && ['open', 'pending'].includes(q.state)) db.prepare("UPDATE ie_tn_quotes SET state='expired' WHERE id=?").run(q.id);
        else markPending(q.id);
      });
      const after = quoteRow(q.id);
      return { ok: false, status: after.state === 'expired' ? 'expired' : 'pending', reason: v.reason };
    }
    return tx(() => {
      const claimed = db.prepare('SELECT * FROM ie_tn_hash_claims WHERE hash=?').get(hash);
      const cur = db.prepare('SELECT state FROM ie_tn_quotes WHERE id=?').get(q.id).state;
      if (claimed) {
        if (claimed.ref === q.id && claimed.outcome === 'verified') return { ok: true, repeated: true, settlement: db.prepare('SELECT * FROM ie_tn_settlements WHERE quote_id=?').get(q.id) };
        quarantine(q.id, hash, 'replay', { priorRef: claimed.ref, priorOutcome: claimed.outcome });
        return { ok: false, status: 'quarantined', reason: 'replay' };
      }
      if (!['open', 'pending', 'expired'].includes(cur)) {
        quarantine(q.id, hash, 'quote_' + cur);
        db.prepare('INSERT INTO ie_tn_hash_claims VALUES(?,?,?,?,?)').run(hash, q.id, 'payment', 'quarantined', now());
        return { ok: false, status: 'quarantined', reason: 'quote_' + cur };
      }
      if (v.status === 'quarantine') {
        quarantine(q.id, hash, v.reason, v.extracted);
        db.prepare('INSERT INTO ie_tn_hash_claims VALUES(?,?,?,?,?)').run(hash, q.id, 'payment', 'quarantined', now());
        db.prepare("UPDATE ie_tn_quotes SET state='quarantined' WHERE id=?").run(q.id);   // held for human review: never credited, never auto-refunded
        return { ok: false, status: 'quarantined', reason: v.reason, extracted: v.extracted };
      }
      const spec = M.SKUS[q.sku];
      if (inv(q.session, q.sku) + spec.units > spec.capacity) {
        quarantine(q.id, hash, 'capacity_conflict');
        db.prepare('INSERT INTO ie_tn_hash_claims VALUES(?,?,?,?,?)').run(hash, q.id, 'payment', 'quarantined', now());
        db.prepare("UPDATE ie_tn_quotes SET state='quarantined' WHERE id=?").run(q.id);
        return { ok: false, status: 'quarantined', reason: 'capacity_conflict' };
      }
      const split = M.splitAllocation(v.deliveredQuanta);
      const sid = 'S-' + crypto.randomBytes(8).toString('hex').toUpperCase();
      db.prepare('INSERT INTO ie_tn_hash_claims VALUES(?,?,?,?,?)').run(hash, q.id, 'payment', 'verified', now());
      db.prepare('INSERT INTO ie_tn_inventory(session,sku,quantity) VALUES(?,?,?) ON CONFLICT(session,sku) DO UPDATE SET quantity=quantity+excluded.quantity').run(q.session, q.sku, spec.units);
      db.prepare("UPDATE ie_tn_quotes SET state='granted' WHERE id=?").run(q.id);
      db.prepare("INSERT INTO ie_tn_settlements(id,quote_id,session,sku,currency,issuer,payment_hash,gross_quanta,burn_quanta,liquidity_quanta,state,created_ms,updated_ms) VALUES(?,?,?,?,?,?,?,?,?,?,'payment_verified',?,?)")
        .run(sid, q.id, q.session, q.sku, q.currency, q.issuer, hash, v.deliveredQuanta.toString(), split.burnQuanta.toString(), split.liquidityQuanta.toString(), now(), now());
      db.prepare('INSERT INTO ie_tn_transitions(settlement_id,from_state,to_state,evidence_hash,at_ms) VALUES(?,?,?,?,?)').run(sid, null, 'payment_verified', hash, now());
      return { ok: true, status: 'granted', settlement: settlement(sid), extracted: v.extracted };
    });
  }

  function allocate(sid, kind) { return tx(() => { transition(sid, kind === 'burn' ? 'burn_allocated' : 'liquidity_allocated'); return settlement(sid); }); }

  function recordSubmitted(sid, kind, hash) {
    hash = String(hash).toUpperCase();
    return tx(() => {
      if (db.prepare('SELECT * FROM ie_tn_hash_claims WHERE hash=?').get(hash)) return { ok: false, reason: 'hash_already_claimed' };
      transition(sid, kind === 'burn' ? 'burn_submitted' : 'liquidity_submitted', hash);
      db.prepare('INSERT INTO ie_tn_hash_claims VALUES(?,?,?,?,?)').run(hash, sid, kind, 'submitted', now());
      db.prepare(kind === 'burn' ? 'UPDATE ie_tn_settlements SET burn_hash=? WHERE id=?' : 'UPDATE ie_tn_settlements SET liquidity_hash=? WHERE id=?').run(hash, sid);
      return { ok: true, settlement: settlement(sid) };
    });
  }

  async function confirmBurn(sid, { obligationsBefore } = {}) {
    const s = settlement(sid); if (!s || !s.burn_hash) return { ok: false, reason: 'no_burn_submitted' };
    const v = verifyBurnReceipt(await fetchTx(request, s.burn_hash), { from: allow.receiver, issuer: s.issuer, currency: s.currency, amountQuanta: s.burn_quanta });
    if (v.status === 'pending') return { ok: false, status: 'pending' };
    const after = await issuerObligations(request, s.issuer, s.currency);
    const delta = obligationsBefore != null ? decimalDiffQuanta(obligationsBefore, after) : null;   // before - after
    const supplyOk = delta == null ? null : delta >= BigInt(s.burn_quanta);
    return tx(() => {
      if (v.status !== 'validated' || supplyOk !== true) {
        const reason = v.status !== 'validated' ? v.reason : 'issuer_obligations_not_decreased';
        transition(sid, 'quarantined', s.burn_hash, { reason }); quarantine(sid, s.burn_hash, reason);
        return { ok: false, status: 'quarantined', reason };
      }
      transition(sid, 'burn_validated', s.burn_hash, { ledgerIndex: v.ledgerIndex, obligationsBefore, obligationsAfter: after, obligationsDecreaseQuanta: delta.toString() });
      db.prepare('INSERT INTO ie_tn_reconciliation(settlement_id,kind,expected,observed,ok,detail,at_ms) VALUES(?,?,?,?,?,?,?)')
        .run(sid, 'burn_issuer_obligations', s.burn_quanta, delta.toString(), 1, JSON.stringify({ obligationsBefore, obligationsAfter: after }), now());
      return { ok: true, settlement: settlement(sid), obligationsBefore, obligationsAfter: after, obligationsDecreaseQuanta: delta.toString() };
    });
  }

  async function confirmLiquidity(sid) {
    const s = settlement(sid); if (!s || !s.liquidity_hash) return { ok: false, reason: 'no_liquidity_submitted' };
    const v = verifySingleAssetDeposit(await fetchTx(request, s.liquidity_hash), { from: allow.receiver, currency: s.currency, issuer: s.issuer, amountQuanta: s.liquidity_quanta, ammAccount: allow.ammAccount, lpCurrency: allow.lpCurrency });
    if (v.status === 'pending') return { ok: false, status: 'pending' };
    return tx(() => {
      if (v.status !== 'validated') { transition(sid, 'quarantined', s.liquidity_hash, { reason: v.reason }); quarantine(sid, s.liquidity_hash, v.reason); return { ok: false, status: 'quarantined', reason: v.reason }; }
      db.prepare('UPDATE ie_tn_settlements SET lp_received=? WHERE id=?').run(v.lpReceived, sid);
      transition(sid, 'liquidity_validated', s.liquidity_hash, { ledgerIndex: v.ledgerIndex, lpReceived: v.lpReceived });
      transition(sid, 'lp_received', s.liquidity_hash, { lpReceived: v.lpReceived });
      return { ok: true, settlement: settlement(sid), lpReceived: v.lpReceived, ledgerIndex: v.ledgerIndex };
    });
  }

  function markLpLockPending(sid, hash) {
    return tx(() => { transition(sid, 'lp_lock_pending', hash ? String(hash).toUpperCase() : null); if (hash) db.prepare('UPDATE ie_tn_settlements SET lp_lock_hash=? WHERE id=?').run(String(hash).toUpperCase(), sid); return settlement(sid); });
  }
  async function confirmLpLock(sid, { locker }) {
    const s = settlement(sid); if (!s) return { ok: false, reason: 'unknown_settlement' };
    const minScaled = s.lp_received ? decimalToScaled(s.lp_received) : null;
    const v = await verifyLpLock(request, { locker, ammAccount: allow.ammAccount, lpCurrency: allow.lpCurrency, minLpScaled: minScaled });
    return tx(() => {
      db.prepare('INSERT INTO ie_tn_reconciliation(settlement_id,kind,expected,observed,ok,detail,at_ms) VALUES(?,?,?,?,?,?,?)')
        .run(sid, 'lp_lock', s.lp_received, v.lpBalance, v.ok ? 1 : 0, JSON.stringify({ locker, reasons: v.reasons, blackhole: v.blackhole }), now());
      if (!v.ok) return { ok: false, status: 'lp_lock_pending', reasons: v.reasons, verification: v };
      transition(sid, 'lp_lock_verified', s.lp_lock_hash, { locker, lpBalance: v.lpBalance, blackhole: v.blackhole });
      return { ok: true, settlement: settlement(sid), verification: v };
    });
  }

  function reconcile() {
    const rows = db.prepare('SELECT * FROM ie_tn_settlements').all();
    const issues = [];
    for (const s of rows) {
      const split = M.splitAllocation(BigInt(s.gross_quanta));
      if (split.burnQuanta !== BigInt(s.burn_quanta) || split.liquidityQuanta !== BigInt(s.liquidity_quanta)) issues.push({ settlement: s.id, issue: 'split_mismatch' });
      const c = db.prepare('SELECT outcome FROM ie_tn_hash_claims WHERE hash=?').get(s.payment_hash);
      if (!c || !['verified', 'submitted'].includes(c.outcome)) issues.push({ settlement: s.id, issue: 'payment_hash_not_verified' });
      const invq = inv(s.session, s.sku);
      if (invq < 1) issues.push({ settlement: s.id, issue: 'grant_missing' });
    }
    return { settlements: rows.length, byState: rows.reduce((a, s) => (a[s.state] = (a[s.state] || 0) + 1, a), {}), issues,
      openQuarantine: db.prepare("SELECT * FROM ie_tn_quarantine WHERE state='open'").all(),
      unfinished: rows.filter(s => !['lp_lock_verified', 'quarantined'].includes(s.state)).map(s => ({ id: s.id, state: s.state })) };
  }

  // ---- reward reserve payouts (Testnet assets only) ----
  function bookReward({ eventId, account, recipient, quanta }) {
    return tx(() => {
      if (db.prepare('SELECT 1 FROM ie_tn_reward_payouts WHERE event_id=?').get(eventId)) return { ok: false, reason: 'duplicate_event' };
      db.prepare("INSERT INTO ie_tn_reward_payouts(event_id,account,recipient,quanta,state,created_ms,updated_ms) VALUES(?,?,?,?,'booked',?,?)").run(eventId, account, recipient, String(quanta), now(), now());
      return { ok: true, state: 'booked' };
    });
  }
  async function prepareReward(eventId, { reserve, issuer, currency }) {
    const p = db.prepare('SELECT * FROM ie_tn_reward_payouts WHERE event_id=?').get(eventId);
    if (!p) return { ok: false, reason: 'unknown_event' };
    if (!['booked', 'unpaid'].includes(p.state)) return { ok: false, reason: 'reward_' + p.state };
    const e = await checkRewardEligibility(request, { reserve, recipient: p.recipient, issuer, currency, amountQuanta: p.quanta });
    if (!e.ok) { db.prepare("UPDATE ie_tn_reward_payouts SET state='unpaid', updated_ms=? WHERE event_id=?").run(now(), eventId); return { ok: false, reasons: e.reasons, state: 'unpaid' }; }
    db.prepare("UPDATE ie_tn_reward_payouts SET state='booked', updated_ms=? WHERE event_id=?").run(now(), eventId);
    return { ok: true, unsignedPayment: buildRewardPayment({ reserve, recipient: p.recipient, issuer, currency, amountQuanta: p.quanta, eventId }) };
  }
  function recordRewardSubmitted(eventId, hash) {
    hash = String(hash).toUpperCase();
    return tx(() => {
      if (db.prepare('SELECT 1 FROM ie_tn_hash_claims WHERE hash=?').get(hash)) return { ok: false, reason: 'hash_already_claimed' };
      const p = db.prepare('SELECT * FROM ie_tn_reward_payouts WHERE event_id=?').get(eventId);
      if (!p || p.state !== 'booked') return { ok: false, reason: 'reward_not_payable' };
      db.prepare('INSERT INTO ie_tn_hash_claims VALUES(?,?,?,?,?)').run(hash, eventId, 'reward', 'submitted', now());
      db.prepare("UPDATE ie_tn_reward_payouts SET state='submitted', tx_hash=?, updated_ms=? WHERE event_id=?").run(hash, now(), eventId);
      return { ok: true };
    });
  }
  async function confirmReward(eventId, { reserve, issuer, currency }) {
    const p = db.prepare('SELECT * FROM ie_tn_reward_payouts WHERE event_id=?').get(eventId);
    if (!p || p.state !== 'submitted') return { ok: false, reason: 'reward_not_submitted' };
    const v = verifyRewardReceipt(await fetchTx(request, p.tx_hash), { reserve, recipient: p.recipient, issuer, currency, amountQuanta: p.quanta, eventId });
    if (v.status === 'pending') return { ok: false, status: 'pending' };
    db.prepare('UPDATE ie_tn_reward_payouts SET state=?, ledger_index=?, updated_ms=? WHERE event_id=?').run(v.status === 'validated' ? 'delivered' : 'failed', v.ledgerIndex ?? null, now(), eventId);
    return { ok: v.status === 'validated', ...v };
  }
  const reward = eventId => db.prepare('SELECT * FROM ie_tn_reward_payouts WHERE event_id=?').get(eventId);

  return { db, createQuote, quoteRow, publicQuote, markPending, declineQuote, processReceipt, settlement, allocate, recordSubmitted, confirmBurn, confirmLiquidity,
    markLpLockPending, confirmLpLock, reconcile, bookReward, prepareReward, recordRewardSubmitted, confirmReward, reward,
    inventory: (s, sku) => inv(s, sku), transitions: sid => db.prepare('SELECT * FROM ie_tn_transitions WHERE settlement_id=? ORDER BY id').all(sid), close: () => db.close() };
}

module.exports = {
  TESTNET_RPC_HOSTS, ACCOUNT_ONE, TF_PARTIAL_PAYMENT, TF_SINGLE_ASSET, LSF, POLICY_VERSION, FLOW,
  testnetConfig, isTestnetRpc, createRpc, currencyHex, verifyAllowlist, quoteFromReference, verifyPaymentReceipt, fetchTx, memoText,
  buildBuyerPayment, buildBurnPayment, buildSingleAssetDeposit, buildLpLockTransfer, buildLockerTrustline, buildLockerBlackhole,
  lineBalance, issuerObligations, decimalDiffQuanta, verifyBurnReceipt, verifySingleAssetDeposit, lpDeltaFromMeta, singleAssetFeeImpact,
  decimalToScaled, scaledToDecimal, verifyLockerBlackholed, verifyLpLock, checkRewardEligibility, buildRewardPayment, verifyRewardReceipt, openSettlement,
};
