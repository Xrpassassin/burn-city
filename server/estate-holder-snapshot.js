'use strict';
// Phase 1.3 (BURN City Estates roadmap): live, read-only XRPL holder snapshot pinned to ONE validated ledger.
//
// getEstateHolderSnapshot(client, { issuer, currency, ... })
//   1. pins the latest validated ledger (ledger_index + ledger_hash) with a single 'ledger' request
//   2. pages account_lines on the ISSUER at that exact ledger_hash until the marker is exhausted, checking that
//      every page reports validated:true and the same ledger index/hash
//   3. keeps trust lines whose currency is exactly the requested currency and whose holder balance is positive
//      (on the issuer's trust lines a holder's balance appears NEGATIVE, so the holder balance is -balance)
//   4. classifies each candidate with account_info (signer_lists) at the same pinned ledger and excludes:
//        issuer                 the issuer itself
//        amm_account            AccountRoot.AMMID present (canonical AMM pseudo-account marker)
//        blackhole_address      well-known XRPL black-hole addresses
//        blackholed_account     lsfDisableMaster set AND (no RegularKey or a black-hole RegularKey) AND no SignerList
//                               (same rule as client/js/goldlock.js isBlackholedInfo)
//        exchange_custody       clearly identified exchange custody accounts (repo-referenced list + caller extras)
//        excluded_by_caller     caller-supplied extraExclusions
//        account_not_found      the account no longer exists at the pinned ledger
//      If any account cannot be verified (RPC error, unvalidated or mismatched ledger) the whole snapshot fails:
//      it never silently counts an unverified account as a holder.
// No signing, submission or DB access. The caller supplies an XRPL client ({ request }) or an injected
// rpc(method, params) function, so unit tests are deterministic.

const { isValidClassicAddress } = require('xrpl');

const LSF_DISABLE_MASTER = 0x00100000;
// ACCOUNT_ZERO (all-zero AccountID), ACCOUNT_ONE (AccountID 1) and the "NaN" address. All three are already used
// as black-hole keys by client/js/goldlock.js. The genesis account rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh is NOT a burn address.
const KNOWN_BLACKHOLE_ADDRESSES = Object.freeze([
  'rrrrrrrrrrrrrrrrrrrrrhoLvTp',
  'rrrrrrrrrrrrrrrrrrrrBZbvji',
  'rrrrrrrrrrrrrrrrrrrn5RM1rHd'
]);
const BLACKHOLE_SET = new Set(KNOWN_BLACKHOLE_ADDRESSES);
// Only exchange custody accounts already identified in this repo (server/wallet-city-trails.js EXCHANGES).
// Callers can add more verified addresses through options.exchangeAddresses.
const KNOWN_EXCHANGE_CUSTODY = Object.freeze({ rMdG3ju8pgyVh29ELPWaDuA74CpWW6Fxns: 'Uphold' });

const EXCLUSION_REASONS = Object.freeze({
  issuer: 'The token issuer itself',
  amm_account: 'AMM pool pseudo-account (AccountRoot.AMMID present)',
  blackhole_address: 'Well-known XRPL black-hole address',
  blackholed_account: 'Black-holed account: master key disabled, no usable regular key, no signer list',
  exchange_custody: 'Identified exchange custody account',
  excluded_by_caller: 'Excluded by caller-supplied extraExclusions',
  account_not_found: 'Account does not exist at the pinned ledger'
});

const STANDARD_CURRENCY_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789?@#$%^&*<>(){}[]|!";
const HEX_CURRENCY = /^[0-9A-Fa-f]{40}$/;
const HASH = /^[0-9A-Fa-f]{64}$/;
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

class HolderSnapshotError extends Error {
  constructor(code, detail) { super(detail ? code + ': ' + detail : code); this.name = 'HolderSnapshotError'; this.code = code; }
}
const fail = (code, detail) => { throw new HolderSnapshotError(code, detail); };

function normalizeCurrency(currency) {
  if (typeof currency !== 'string') fail('invalid_currency');
  if (HEX_CURRENCY.test(currency)) {
    const hex = currency.toUpperCase();
    if (/^0{40}$/.test(hex)) fail('invalid_currency', 'XRP is not an issued currency');
    return { currency, hex, key: canonicalCurrency(hex) };
  }
  if ((currency.length === 3 && [...currency].every(ch => STANDARD_CURRENCY_CHARS.includes(ch))) && currency !== 'XRP') {
    return { currency, hex: Buffer.from(currency, 'ascii').toString('hex').toUpperCase().padStart(28, '0').padEnd(40, '0'), key: currency };
  }
  fail('invalid_currency', 'expected a 3-character standard code or a 40-character hex code');
}
// Canonical key for exact currency matching: a 40-hex code that is the standard encoding of a 3-character
// code (11 zero bytes, 3 ASCII bytes, 6 zero bytes) maps to that 3-character code, so the 3-char and 40-hex
// spellings of the same currency compare equal. Any other 40-hex code compares as uppercase hex. Case-sensitive.
function canonicalCurrency(c) {
  if (typeof c !== 'string') return null;
  if (HEX_CURRENCY.test(c)) {
    const hex = c.toUpperCase();
    if (/^0{22}$/.test(hex.slice(0, 22)) && /^0{12}$/.test(hex.slice(28))) {
      const ascii = Buffer.from(hex.slice(22, 28), 'hex').toString('latin1');
      if (ascii.length === 3 && [...ascii].every(ch => STANDARD_CURRENCY_CHARS.includes(ch)) && ascii !== 'XRP') return ascii;
    }
    return hex;
  }
  return c;
}
function currencyMatches(lineCurrency, want) {
  if (typeof lineCurrency !== 'string') return false;
  const hexForm = HEX_CURRENCY.test(lineCurrency);
  const stdForm = lineCurrency.length === 3 && [...lineCurrency].every(ch => STANDARD_CURRENCY_CHARS.includes(ch));
  if (!hexForm && !stdForm) return false;
  return canonicalCurrency(lineCurrency) === want.key;
}

// Exact decimal strings: returns the holder balance (negated issuer balance) or null when not a positive holder balance.
function holderBalanceFromIssuerLine(balance) {
  if (typeof balance !== 'string' || !DECIMAL.test(balance)) return null;
  if (!balance.startsWith('-')) return null;          // zero or the issuer is owed: not a holder
  const positive = balance.slice(1);
  if (!/[1-9]/.test(positive.replace(/[eE].*$/, ''))) return null; // "-0"
  return positive;
}
// Compare two non-negative decimal strings exactly (for ordering only).
function decimalKey(s) {
  const [m, e] = s.toLowerCase().split('e');
  const [a, b = ''] = m.split('.');
  const digits = (a + b).replace(/^0+/, '');
  return [Number(e || 0) + digits.length - b.length, digits.replace(/0+$/, '')];
}
function compareDecimalDesc(x, y) {
  const a = decimalKey(x), b = decimalKey(y);
  if (a[0] !== b[0]) return b[0] - a[0];
  return a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1;
}

function addressMap(input, label) {
  const out = new Map();
  if (input === undefined || input === null) return out;
  const entries = input instanceof Map ? [...input] : Array.isArray(input) ? input.map(v => (Array.isArray(v) ? v : [v, null]))
    : typeof input === 'object' ? Object.entries(input) : null;
  if (!entries) fail('invalid_' + label);
  for (const [addr, name] of entries) {
    if (typeof addr !== 'string' || !isValidClassicAddress(addr)) fail('invalid_' + label, 'bad address');
    out.set(addr, typeof name === 'string' && name ? name : null);
  }
  return out;
}

function makeRpc(client, rpc) {
  if (typeof rpc === 'function') return rpc;
  if (client && typeof client.request === 'function') return async (method, params) => (await client.request({ command: method, ...params }))?.result;
  fail('xrpl_client_required');
}

async function call(rpc, method, params) {
  let result;
  try { result = await rpc(method, params); }
  catch (e) {
    const code = e?.data?.error || e?.code;
    if (code === 'actNotFound') return { error: 'actNotFound' };
    fail('rpc_error', method + ' ' + String((e && e.message) || e).replace(/wss?:\/\/([^\/\s?#]+)[^\s]*/gi, '$1').slice(0, 120));
  }
  if (!result || typeof result !== 'object') fail('invalid_rpc_response', method);
  if (result.error) return { error: result.error };
  return result;
}

async function pinValidatedLedger(rpc) {
  const r = await call(rpc, 'ledger', { ledger_index: 'validated' });
  if (r.error) fail('ledger_unavailable', r.error);
  const ledger = r.ledger || {};
  const index = Number(r.ledger_index ?? ledger.ledger_index);
  const hash = String(r.ledger_hash ?? ledger.ledger_hash ?? '').toUpperCase();
  if (r.validated !== true || ledger.closed === false) fail('ledger_not_validated');
  if (!Number.isSafeInteger(index) || index < 1 || !HASH.test(hash)) fail('invalid_ledger_response');
  return { index, hash, closeTime: ledger.close_time_iso || ledger.close_time_human || null };
}

function samePinnedLedger(r, pin) {
  return r.validated === true && Number(r.ledger_index) === pin.index &&
    (r.ledger_hash === undefined || String(r.ledger_hash).toUpperCase() === pin.hash);
}

async function fetchIssuerLines(rpc, issuer, pin, { pageLimit, maxPages }) {
  const lines = [], markers = new Set();
  let marker;
  for (let page = 0; page < maxPages; page++) {
    const params = { account: issuer, ledger_hash: pin.hash, limit: pageLimit };
    if (marker !== undefined) params.marker = marker;
    const r = await call(rpc, 'account_lines', params);
    if (r.error) fail('account_lines_failed', r.error);
    if (r.account !== issuer || !Array.isArray(r.lines)) fail('invalid_account_lines_response');
    if (!samePinnedLedger(r, pin)) fail('ledger_mismatch', 'account_lines page not from the pinned validated ledger');
    lines.push(...r.lines);
    if (r.marker === undefined || r.marker === null) return { lines, pages: page + 1 };
    const key = JSON.stringify(r.marker);
    if (markers.has(key)) fail('repeated_account_lines_marker');
    markers.add(key);
    marker = r.marker;
  }
  fail('account_lines_page_limit');
}

async function inspectAccount(rpc, account, pin) {
  const r = await call(rpc, 'account_info', { account, ledger_hash: pin.hash, signer_lists: true });
  if (r.error === 'actNotFound') return { notFound: true };
  if (r.error) fail('account_info_failed', account + ' ' + r.error);
  const ad = r.account_data;
  if (!ad || ad.Account !== account) fail('invalid_account_info_response', account);
  if (!samePinnedLedger(r, pin)) fail('ledger_mismatch', 'account_info for ' + account + ' not from the pinned validated ledger');
  const signerLists = r.signer_lists ?? ad.signer_lists ?? [];
  return { accountData: ad, signerLists: Array.isArray(signerLists) ? signerLists : [signerLists] };
}

function classify(account, info, { issuer, exchanges, extra }) {
  if (account === issuer) return { reason: 'issuer' };
  if (extra.has(account)) return { reason: 'excluded_by_caller', ...(extra.get(account) ? { detail: extra.get(account) } : {}) };
  if (BLACKHOLE_SET.has(account)) return { reason: 'blackhole_address' };
  if (exchanges.has(account)) return { reason: 'exchange_custody', ...(exchanges.get(account) ? { detail: exchanges.get(account) } : {}) };
  if (info.notFound) return { reason: 'account_not_found' };
  const ad = info.accountData;
  if (typeof ad.AMMID === 'string' && ad.AMMID) return { reason: 'amm_account', detail: 'AMMID ' + ad.AMMID.toUpperCase() };
  const flags = Number(ad.Flags) || 0;
  if ((flags & LSF_DISABLE_MASTER) !== 0 && (!ad.RegularKey || BLACKHOLE_SET.has(ad.RegularKey)) && info.signerLists.length === 0) {
    return { reason: 'blackholed_account', detail: 'lsfDisableMaster' + (ad.RegularKey ? ', RegularKey ' + ad.RegularKey : ', no RegularKey') + ', no SignerList' };
  }
  return null;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  });
  await Promise.all(workers);
  return out;
}

async function getEstateHolderSnapshot(client, options = {}) {
  const { issuer, currency } = options;
  if (typeof issuer !== 'string' || !isValidClassicAddress(issuer)) fail('invalid_issuer');
  const want = normalizeCurrency(currency);
  const rpc = makeRpc(client, options.rpc);
  const pageLimit = options.pageLimit ?? 400, maxPages = options.maxPages ?? 200, concurrency = options.concurrency ?? 4;
  if (!Number.isSafeInteger(pageLimit) || pageLimit < 1 || pageLimit > 400) fail('invalid_page_limit');
  if (!Number.isSafeInteger(maxPages) || maxPages < 1) fail('invalid_max_pages');
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 16) fail('invalid_concurrency');
  const exchanges = new Map(Object.entries(KNOWN_EXCHANGE_CUSTODY));
  for (const [a, n] of addressMap(options.exchangeAddresses, 'exchange_addresses')) exchanges.set(a, n ?? exchanges.get(a) ?? null);
  const extra = addressMap(options.extraExclusions, 'extra_exclusions');

  const pin = await pinValidatedLedger(rpc);
  const { lines, pages } = await fetchIssuerLines(rpc, issuer, pin, { pageLimit, maxPages });

  const candidates = new Map();
  let matchedLines = 0;
  for (const line of lines) {
    if (!line || !currencyMatches(line.currency, want)) continue;
    matchedLines++;
    const balance = holderBalanceFromIssuerLine(line.balance);
    if (balance === null) continue;
    if (typeof line.account !== 'string' || !isValidClassicAddress(line.account)) fail('invalid_trustline_account');
    if (candidates.has(line.account)) fail('duplicate_trustline', line.account);
    candidates.set(line.account, {
      account: line.account, balance,
      limit: typeof line.limit === 'string' ? line.limit : null,
      frozen: line.freeze === true, frozenPeer: line.freeze_peer === true
    });
  }

  const list = [...candidates.values()];
  const infos = await mapLimit(list, concurrency, c =>
    (c.account === issuer || extra.has(c.account) || BLACKHOLE_SET.has(c.account) || exchanges.has(c.account)) ? null : inspectAccount(rpc, c.account, pin));

  const holders = [], exclusions = [];
  list.forEach((c, i) => {
    const verdict = classify(c.account, infos[i], { issuer, exchanges, extra });
    if (verdict) exclusions.push({ account: c.account, balance: c.balance, reason: verdict.reason, description: EXCLUSION_REASONS[verdict.reason], ...(verdict.detail ? { detail: verdict.detail } : {}) });
    else holders.push(c);
  });
  holders.sort((a, b) => compareDecimalDesc(a.balance, b.balance) || a.account.localeCompare(b.account));
  exclusions.sort((a, b) => a.reason.localeCompare(b.reason) || a.account.localeCompare(b.account));

  return {
    ledgerIndex: pin.index, ledgerHash: pin.hash, ledgerCloseTime: pin.closeTime,
    issuer, currency: want.currency, currencyHex: want.hex,
    holders, exclusions,
    stats: { trustLinePages: pages, issuerTrustLines: lines.length, matchingTrustLines: matchedLines, holderCandidates: list.length }
  };
}

module.exports = {
  getEstateHolderSnapshot, HolderSnapshotError, normalizeCurrency, currencyMatches, holderBalanceFromIssuerLine,
  KNOWN_BLACKHOLE_ADDRESSES, KNOWN_EXCHANGE_CUSTODY, EXCLUSION_REASONS, LSF_DISABLE_MASTER
};
