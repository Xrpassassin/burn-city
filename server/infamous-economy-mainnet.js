'use strict';
// INFAMOUS economy - Gate 4: MAINNET production wiring (read-only), kill switches, custody checks and reconciliation.
//
// Safety and isolation:
//   - OFF by default. Mainnet mode requires INFAMOUS_ECONOMY=1 AND INFAMOUS_ECONOMY_MAINNET=1.
//   - Quotes, purchases, LP lock and rewards each need their own opt-in flag AND readiness. Even when every flag is on,
//     this module never signs, submits, burns, deposits, locks or pays: it only builds/records intents and reads ledgers.
//   - Master halt: INFAMOUS_ECONOMY_KILL_SWITCH=1 or the runtime kill switch in ie_mn_killswitch suspends quotes, new
//     purchase intents and reward claims, while reconciliation and read-only status stay available.
//   - Mainnet RPC allowlist only; Testnet / Devnet / Altnet hosts are refused.
//   - Own SQLite file infamous-economy-mainnet.db with ie_mn_* tables. Never opens data/shop.db, infamous-economy.db or
//     infamous-economy-testnet.db, and never reads or writes Estates tables.
//   - Amounts are integer BigInt quanta (10^-6 token) or drops. No binary floating point for amounts.

const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const M = require('./infamous-economy-model');
const X = require('./infamous-economy-xrpl');

const POLICY_VERSION = 'infamous-economy-gate4-mainnet-v1';
const MAINNET_RPC_HOSTS = Object.freeze(['xrplcluster.com', 's1.ripple.com', 's2.ripple.com', 's2-clio.ripple.com']);
const DEFAULT_MAINNET_RPC = 'https://xrplcluster.com/';
const NON_MAINNET_HOST = /(^|[.-])(altnet|testnet|devnet|hooks-testnet|sidechain)([.-]|$)/i;
const ACCOUNT_ONE = X.ACCOUNT_ONE;                 // rrrrrrrrrrrrrrrrrrrrBZbvji
const NO_TRANSFER_FEE = 1_000_000_000;
const RIPPLE_EPOCH_OFFSET = 946684800;
const Q = 1_000_000n;

// Verified token facts already in this repository (server/wallet-city-refresh.js ASSETS, server/config.js BURN_ISSUER).
const MAINNET_ASSETS = Object.freeze({
  BURN: Object.freeze({ symbol: 'BURN', currency: '4255524E00000000000000000000000000000000', issuer: 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd' }),
  FUSE: Object.freeze({ symbol: 'FUSE', currency: '4655534500000000000000000000000000000000', issuer: 'rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt' }),
});

// Issuer account flags (lsf*).
const LSF = Object.freeze({ RequireAuth: 0x00040000, DisableMaster: 0x00100000, GlobalFreeze: 0x00400000, AllowTrustLineClawback: 0x80000000 });

const DEFAULT_MAINNET_POLICY = Object.freeze({
  minXrpDepthDrops: 500n * Q,        // pool must hold at least 500 XRP
  minTokenDepthQuanta: 100_000n * Q, // and at least 100,000 tokens
  maxTradingFee: 1000,               // AMM trading fee units (1/100000); 1000 = 1%
  maxSpreadBps: 200,                 // round-trip book spread
  maxDeviationBps: 300,              // book mid vs AMM spot
  maxLedgerAgeSec: 120,              // oracle freshness
  maxRoundingBps: 100,
  bookProbeDrops: 1_000_000n,        // 1 XRP probe for the independent order-book sample
});

const bad = (code, detail) => { const e = new Error(code); e.code = code; e.detail = detail; throw e; };
const on = v => v === '1';

// ---------- RPC allowlist ----------
function rpcHost(rpc) { try { const u = new URL(String(rpc)); return u.protocol === 'https:' ? u.hostname.toLowerCase() : null; } catch { return null; } }
function isMainnetRpc(rpc) { const h = rpcHost(rpc); return !!h && !NON_MAINNET_HOST.test(h) && MAINNET_RPC_HOSTS.includes(h); }
function createMainnetRpc({ url = DEFAULT_MAINNET_RPC, fetchImpl = globalThis.fetch, timeoutMs = 15_000 } = {}) {
  if (!isMainnetRpc(url)) bad('rpc_not_allowlisted_mainnet', url);
  return async function request(method, params = {}) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [{ ...params, api_version: undefined }] }), signal: ctl.signal });
      if (!r.ok) bad('rpc_http_' + r.status);
      const j = await r.json();
      const res = j.result ?? j;
      if (res.status === 'error' || res.error) { const e = new Error('rpc_error'); e.code = 'rpc_error'; e.rpcError = res.error; throw e; }
      return res;
    } finally { clearTimeout(timer); }
  };
}

// ---------- flags ----------
function mainnetConfig(env = process.env) {
  const reasons = [];
  if (env.INFAMOUS_ECONOMY !== '1') reasons.push('infamous_economy_disabled');
  if (env.INFAMOUS_ECONOMY_MAINNET !== '1') reasons.push('mainnet_mode_disabled');
  const rpc = env.INFAMOUS_ECONOMY_MAINNET_RPC || DEFAULT_MAINNET_RPC;
  if (!isMainnetRpc(rpc)) reasons.push(NON_MAINNET_HOST.test(rpcHost(rpc) || rpc) ? 'rpc_non_mainnet_refused' : 'rpc_not_allowlisted_mainnet');
  return {
    modeEnabled: reasons.length === 0, reasons, rpc,
    flags: {
      quotes: on(env.INFAMOUS_ECONOMY_QUOTES_ENABLED), purchases: on(env.INFAMOUS_ECONOMY_PURCHASES_ENABLED),
      lpLock: on(env.INFAMOUS_ECONOMY_LP_LOCK_ENABLED), rewards: on(env.INFAMOUS_ECONOMY_REWARDS_ENABLED),
    },
    envKillSwitch: on(env.INFAMOUS_ECONOMY_KILL_SWITCH),
    wallets: {
      storeReceipt: env.INFAMOUS_ECONOMY_STORE_WALLET || null,
      lpLocker: env.INFAMOUS_ECONOMY_LP_LOCKER_WALLET || null,
      rewardReserve: env.INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET || null,
    },
  };
}

// ---------- database ----------
const SCHEMA = [
  'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;',
  'CREATE TABLE IF NOT EXISTS ie_mn_killswitch(id INTEGER PRIMARY KEY CHECK(id=1), engaged INTEGER NOT NULL, reason TEXT, updated_ms INTEGER NOT NULL);',
  'CREATE TABLE IF NOT EXISTS ie_mn_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, detail TEXT NOT NULL, at_ms INTEGER NOT NULL);',
  'CREATE TABLE IF NOT EXISTS ie_mn_quotes(id TEXT PRIMARY KEY, buyer TEXT NOT NULL, sku TEXT NOT NULL, symbol TEXT NOT NULL, amount_quanta TEXT NOT NULL,',
  '  target_drops TEXT NOT NULL, price_xrp TEXT NOT NULL, ledger_index INTEGER, state TEXT NOT NULL, created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL);',
  'CREATE TABLE IF NOT EXISTS ie_mn_intents(id TEXT PRIMARY KEY, quote_id TEXT NOT NULL UNIQUE, buyer TEXT NOT NULL, symbol TEXT NOT NULL, amount_quanta TEXT NOT NULL, state TEXT NOT NULL, created_ms INTEGER NOT NULL);',
  'CREATE TABLE IF NOT EXISTS ie_mn_receipts(hash TEXT PRIMARY KEY, symbol TEXT NOT NULL, gross_quanta TEXT NOT NULL, burn_quanta TEXT NOT NULL, lp_quanta TEXT NOT NULL,',
  '  state TEXT NOT NULL, burn_validated_quanta TEXT NOT NULL DEFAULT \'0\', lp_received TEXT NOT NULL DEFAULT \'0\', lp_locked TEXT NOT NULL DEFAULT \'0\', created_ms INTEGER NOT NULL);',
  'CREATE TABLE IF NOT EXISTS ie_mn_reward_reserve(symbol TEXT PRIMARY KEY, funded_quanta TEXT NOT NULL, booked_quanta TEXT NOT NULL, paid_quanta TEXT NOT NULL);',
  'CREATE TABLE IF NOT EXISTS ie_mn_reward_claims(event_id TEXT PRIMARY KEY, account TEXT NOT NULL, symbol TEXT NOT NULL, quanta TEXT NOT NULL, state TEXT NOT NULL, created_ms INTEGER NOT NULL);',
].join('\n');

const FORBIDDEN_DB = /(?:^|[\\/])(shop|infamous-economy|infamous-economy-testnet)\.db$/i;
function openMainnetDb(file, { now = () => Date.now() } = {}) {
  if (file && file !== ':memory:') {
    if (FORBIDDEN_DB.test(file)) bad('db_isolation_violation', file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file || ':memory:');
  db.exec(SCHEMA);
  db.prepare('INSERT OR IGNORE INTO ie_mn_killswitch(id, engaged, reason, updated_ms) VALUES(1, 0, NULL, ?)').run(now());
  for (const s of Object.keys(MAINNET_ASSETS)) db.prepare("INSERT OR IGNORE INTO ie_mn_reward_reserve(symbol, funded_quanta, booked_quanta, paid_quanta) VALUES(?, '0', '0', '0')").run(s);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const audit = (kind, detail) => db.prepare('INSERT INTO ie_mn_audit(kind, detail, at_ms) VALUES(?,?,?)').run(kind, JSON.stringify(detail ?? {}), now());
  return { db, tx, audit, now, close: () => db.close() };
}

function runtimeKill(store) { const r = store.db.prepare('SELECT * FROM ie_mn_killswitch WHERE id=1').get(); return { engaged: !!r.engaged, reason: r.reason, updatedMs: r.updated_ms }; }
// Operator-only runtime toggle (no HTTP route exposes this).
function setRuntimeKillSwitch(store, engaged, reason = null) {
  store.db.prepare('UPDATE ie_mn_killswitch SET engaged=?, reason=?, updated_ms=? WHERE id=1').run(engaged ? 1 : 0, reason, store.now());
  store.audit(engaged ? 'kill_switch_engaged' : 'kill_switch_released', { reason });
  return runtimeKill(store);
}
function killState(store, cfg) {
  const rt = runtimeKill(store);
  return { engaged: cfg.envKillSwitch || rt.engaged, env: cfg.envKillSwitch, runtime: rt.engaged, runtimeReason: rt.reason };
}

// ---------- custody & wallet separation ----------
const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
function legacyWallets(env = process.env) {
  let cfg = {}; try { cfg = require('./config'); } catch {}
  return new Set([
    cfg.ESTATE_TREASURY, env.ESTATE_TREASURY_ADDRESS, 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb',   // Burn City treasury / Estates
    'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST',                                                     // legacy BURN wallet
    MAINNET_ASSETS.BURN.issuer, MAINNET_ASSETS.FUSE.issuer, ACCOUNT_ONE,
    ...(env.INFAMOUS_ECONOMY_LEGACY_WALLETS || '').split(',').map(s => s.trim()).filter(Boolean),
  ].filter(Boolean));
}
function validateCustody(wallets, { env = process.env } = {}) {
  const reasons = { storeReceipt: [], lpLocker: [], rewardReserve: [] };
  const legacy = legacyWallets(env);
  const roles = ['storeReceipt', 'lpLocker', 'rewardReserve'];
  for (const role of roles) {
    const a = wallets[role];
    if (!a) { reasons[role].push('address_missing'); continue; }
    if (!ADDR.test(a)) reasons[role].push('address_malformed');
    if (legacy.has(a)) reasons[role].push('overlaps_estates_or_legacy_wallet');
    for (const other of roles) if (other !== role && wallets[other] && wallets[other] === a) reasons[role].push('overlaps_' + other);
  }
  const uniq = o => [...new Set(o)];
  const out = Object.fromEntries(roles.map(r => [r, { address: wallets[r] || null, ok: reasons[r].length === 0, reasons: uniq(reasons[r]) }]));
  return { ok: roles.every(r => out[r].ok), ...out };
}

async function verifyLockerBlackholed(request, locker) { return X.verifyLockerBlackholed(request, locker); }

// ---------- live read-only pool / issuer guardrails ----------
const sameCur = (a, b) => X.currencyHex(a) === X.currencyHex(b);
function tokenSide(amm, asset) {
  const sides = [amm.amount, amm.amount2];
  const xrp = sides.find(s => typeof s === 'string');
  const tok = sides.find(s => s && typeof s === 'object');
  if (!xrp || !tok || !/^\d+$/.test(xrp)) return null;
  if (!sameCur(tok.currency, asset.currency) || tok.issuer !== asset.issuer) return { mismatch: true };
  // Pool reserves can carry more than 6 decimals (e.g. mainnet FUSE reserve); price math uses exact 1e-15 units.
  let t15; try { t15 = X.decimalToScaled(String(tok.value), 15); } catch { return null; }
  if (t15 <= 0n) return null;
  return { xrpDrops: BigInt(xrp), tokenScaled15: t15 };
}
const floorDec = (num, den, places) => { const s = 10n ** BigInt(places); const v = (num * s) / den; const f = (v % s).toString().padStart(places, '0').replace(/0+$/, ''); return f ? (v / s) + '.' + f : String(v / s); };
// price in drops per whole token, as exact rational
const spotDropsPerToken = (xrpDrops, tokenScaled15) => ({ num: xrpDrops * 10n ** 15n, den: tokenScaled15 });

async function bookSample(request, asset) {
  // Independent DEX sample: offers that sell the token for XRP (asks) and offers that buy the token with XRP (bids).
  const out = { askDropsPerToken: null, bidDropsPerToken: null };
  const priceOf = o => {
    const gets = o.TakerGets ?? o.taker_gets, pays = o.TakerPays ?? o.taker_pays;
    const tokIsGets = gets && typeof gets === 'object', xrpIsGets = typeof gets === 'string';
    const tok = tokIsGets ? gets : pays, xrp = xrpIsGets ? gets : pays;
    if (!tok || typeof tok !== 'object' || typeof xrp !== 'string') return null;
    if (!sameCur(tok.currency, asset.currency) || tok.issuer !== asset.issuer) return null;
    let tq; try { tq = M.normalizeTokenAmount(String(tok.value)); } catch { return null; }
    return { num: BigInt(xrp) * Q, den: tq };
  };
  try {
    const asks = (await request('book_offers', { taker_gets: { currency: asset.currency, issuer: asset.issuer }, taker_pays: { currency: 'XRP' }, ledger_index: 'validated', limit: 5 })).offers || [];
    for (const o of asks) { const p = priceOf(o); if (p && (!out.askDropsPerToken || p.num * out.askDropsPerToken.den < out.askDropsPerToken.num * p.den)) out.askDropsPerToken = p; }
  } catch {}
  try {
    const bids = (await request('book_offers', { taker_gets: { currency: 'XRP' }, taker_pays: { currency: asset.currency, issuer: asset.issuer }, ledger_index: 'validated', limit: 5 })).offers || [];
    for (const o of bids) { const p = priceOf(o); if (p && (!out.bidDropsPerToken || p.num * out.bidDropsPerToken.den > out.bidDropsPerToken.num * p.den)) out.bidDropsPerToken = p; }
  } catch {}
  return out;
}
const bpsBetween = (a, b) => { const d = a.num * b.den - b.num * a.den; const ad = d < 0n ? -d : d; return Number((ad * 10_000n) / (b.num * a.den)); };

async function inspectAsset(request, symbol, { policy = {}, now = () => Date.now(), ledger = null } = {}) {
  const asset = MAINNET_ASSETS[symbol];
  if (!asset) return { symbol, eligible: false, reasons: ['unknown_asset'] };
  const P = { ...DEFAULT_MAINNET_POLICY, ...policy };
  const reasons = [], notes = [];
  ledger = ledger || await request('ledger', { ledger_index: 'validated' });
  const ledgerIndex = Number(ledger.ledger_index ?? ledger.ledger?.ledger_index);
  const closeTime = Number(ledger.ledger?.close_time ?? ledger.close_time);
  const ageSec = Math.floor(now() / 1000) - (closeTime + RIPPLE_EPOCH_OFFSET);
  if (!Number.isFinite(ageSec) || ageSec > P.maxLedgerAgeSec || ageSec < -120) reasons.push('stale_oracle');

  let amm = null;
  try { amm = (await request('amm_info', { asset: { currency: 'XRP' }, asset2: { currency: asset.currency, issuer: asset.issuer }, ledger_index: 'validated' })).amm; }
  catch { reasons.push('pool_missing'); }
  let pool = null, spot = null, priceXrp = null;
  if (amm) {
    const s = tokenSide(amm, asset);
    if (!s || s.mismatch) reasons.push('pair_asset_mismatch');
    const tradingFee = Number(amm.trading_fee ?? 0);
    if (!Number.isInteger(tradingFee) || tradingFee < 0 || tradingFee > P.maxTradingFee) reasons.push('trading_fee_unsupported');
    if (amm.asset_frozen || amm.asset2_frozen) reasons.push('pool_asset_frozen');
    if (amm.lp_token && amm.lp_token.issuer !== amm.account) reasons.push('lp_token_mismatch');
    if (s && !s.mismatch) {
      if (s.xrpDrops < P.minXrpDepthDrops || s.tokenScaled15 < P.minTokenDepthQuanta * 10n ** 9n) reasons.push('illiquid_pool');
      spot = spotDropsPerToken(s.xrpDrops, s.tokenScaled15);
      // Conservative reference: validated AMM spot haircut by the AMM trading fee (same rule as Gate 3).
      priceXrp = floorDec(s.xrpDrops * BigInt(100000 - Math.max(0, tradingFee || 0)) * 10n ** 9n, s.tokenScaled15 * 100000n, 12);
      if (/^0(?:\.0+)?$/.test(priceXrp)) { reasons.push('bad_price'); priceXrp = null; }
      pool = { ammAccount: amm.account, xrpReserveDrops: s.xrpDrops.toString(), xrpReserve: floorDec(s.xrpDrops, Q, 6),
        tokenReserve: X.scaledToDecimal(s.tokenScaled15, 15), tradingFee,
        lpToken: amm.lp_token ? { currency: amm.lp_token.currency, issuer: amm.lp_token.issuer, supply: String(amm.lp_token.value) } : null,
        spotXrpPerToken: floorDec(spot.num, spot.den * Q, 12) };
    } else pool = { ammAccount: amm.account, tradingFee };
  }

  let issuer = null;
  try { issuer = (await request('account_info', { account: asset.issuer, ledger_index: 'validated' })).account_data; }
  catch { reasons.push('issuer_missing'); }
  const issuerOut = { issuer: asset.issuer, transferRate: null, transferFeePct: null, globalFreeze: null, requireAuth: null, clawback: null };
  if (issuer) {
    const f = Number(issuer.Flags || 0);
    const tr = issuer.TransferRate == null ? NO_TRANSFER_FEE : Number(issuer.TransferRate);
    issuerOut.transferRate = tr;
    issuerOut.transferFeePct = floorDec(BigInt(Math.max(0, tr - NO_TRANSFER_FEE)) * 100n, BigInt(NO_TRANSFER_FEE), 6);
    issuerOut.globalFreeze = !!(f & LSF.GlobalFreeze); issuerOut.requireAuth = !!(f & LSF.RequireAuth); issuerOut.clawback = !!(f & LSF.AllowTrustLineClawback);
    if (tr > NO_TRANSFER_FEE) reasons.push('transfer_fee_unsupported');       // auto-suspend this token for the direct pilot
    if (tr < NO_TRANSFER_FEE) reasons.push('transfer_rate_discount_unsupported');
    if (issuerOut.globalFreeze) reasons.push('frozen_asset');
    if (issuerOut.requireAuth) reasons.push('require_auth_unsupported');
    if (issuerOut.clawback) reasons.push('clawback_enabled_unsupported');
  }

  // Independent spread / deviation sample from the order book (optional venue; AMM fee still bounds execution).
  const book = await bookSample(request, asset);
  let spreadBps = null, deviationBps = null;
  if (book.askDropsPerToken && book.bidDropsPerToken) {
    const mid = { num: book.askDropsPerToken.num * book.bidDropsPerToken.den + book.bidDropsPerToken.num * book.askDropsPerToken.den, den: 2n * book.askDropsPerToken.den * book.bidDropsPerToken.den };
    spreadBps = bpsBetween(book.askDropsPerToken, book.bidDropsPerToken);
    if (spreadBps > P.maxSpreadBps) reasons.push('wide_spread');
    if (spot) { deviationBps = bpsBetween(mid, spot); if (deviationBps > P.maxDeviationBps) reasons.push('price_deviation'); }
  } else notes.push('order_book_sample_unavailable');

  const uniq = [...new Set(reasons)];
  return {
    symbol, currency: asset.currency, issuer: asset.issuer, eligible: uniq.length === 0, suspended: uniq.length > 0, reasons: uniq, notes,
    ledgerIndex, ledgerAgeSec: ageSec, pool, issuerFlags: issuerOut, priceXrp,
    book: { spreadBps, deviationBps, askXrpPerToken: book.askDropsPerToken ? floorDec(book.askDropsPerToken.num, book.askDropsPerToken.den * Q, 12) : null,
      bidXrpPerToken: book.bidDropsPerToken ? floorDec(book.bidDropsPerToken.num, book.bidDropsPerToken.den * Q, 12) : null },
  };
}

// Conservative inverse quote: XRP-equivalent target -> token quanta, rounded UP once to a 10-quantum lot (exact 90/10 split).
function buildMainnetQuote(skuId, inspection, { maxRoundingBps = DEFAULT_MAINNET_POLICY.maxRoundingBps } = {}) {
  const sku = M.SKUS[skuId];
  if (!sku) return { ok: false, suspended: true, reason: 'unknown_sku' };
  if (!inspection || !inspection.eligible || !inspection.priceXrp) return { ok: false, suspended: true, reason: inspection?.reasons?.[0] || 'asset_suspended' };
  const q = X.quoteFromReference(sku.targetDrops, { ok: true, priceXrp: inspection.priceXrp, ledgerIndex: inspection.ledgerIndex }, { maxRoundingBps });
  if (!q.ok) return q;
  const split = M.splitAllocation(q.amountQuanta);
  return { ok: true, sku: sku.id, label: sku.label, symbol: inspection.symbol, targetDrops: sku.targetDrops.toString(), priceXrp: q.priceXrp,
    amountQuanta: q.amountQuanta.toString(), amountTokens: M.formatQuanta(q.amountQuanta),
    burn90Quanta: split.burnQuanta.toString(), liquidity10Quanta: split.liquidityQuanta.toString(), ledgerIndex: q.ledgerIndex, policyVersion: POLICY_VERSION };
}

// ---------- reconciliation ----------
function reconciliation(store) {
  const rows = store.db.prepare('SELECT * FROM ie_mn_receipts').all();
  const per = {};
  for (const s of Object.keys(MAINNET_ASSETS)) per[s] = { grossReceivedQuanta: 0n, burnObligationQuanta: 0n, burnValidatedQuanta: 0n, lpObligationQuanta: 0n, lpReceived: 0n, lpLocked: 0n, quarantined: 0 };
  let quarantined = 0;
  for (const r of rows) {
    const p = per[r.symbol]; if (!p) continue;
    if (r.state === 'quarantined') { p.quarantined++; quarantined++; continue; }
    p.grossReceivedQuanta += BigInt(r.gross_quanta); p.burnObligationQuanta += BigInt(r.burn_quanta); p.lpObligationQuanta += BigInt(r.lp_quanta);
    p.burnValidatedQuanta += BigInt(r.burn_validated_quanta);
    p.lpReceived += X.decimalToScaled(r.lp_received); p.lpLocked += X.decimalToScaled(r.lp_locked);
  }
  const assets = {};
  for (const [s, p] of Object.entries(per)) assets[s] = {
    grossReceivedQuanta: p.grossReceivedQuanta.toString(), burnObligation90Quanta: p.burnObligationQuanta.toString(), burnValidatedQuanta: p.burnValidatedQuanta.toString(),
    burnOutstandingQuanta: (p.burnObligationQuanta - p.burnValidatedQuanta).toString(), lpObligation10Quanta: p.lpObligationQuanta.toString(),
    lpReceived: X.scaledToDecimal(p.lpReceived), lpLocked: X.scaledToDecimal(p.lpLocked), quarantined: p.quarantined,
  };
  const rewards = {};
  for (const r of store.db.prepare('SELECT * FROM ie_mn_reward_reserve').all()) rewards[r.symbol] = { fundedQuanta: r.funded_quanta, bookedQuanta: r.booked_quanta, paidQuanta: r.paid_quanta };
  return { receipts: rows.length, quarantined, assets, rewardReserve: rewards };
}

// Record a validated purchase receipt for reconciliation (accounting only; moves nothing). Invalid/ambiguous -> quarantined.
function recordReceiptForReconciliation(store, { hash, symbol, grossQuanta, state = 'validated' }) {
  if (!MAINNET_ASSETS[symbol]) bad('unknown_asset');
  if (!/^[0-9A-Fa-f]{64}$/.test(String(hash))) bad('bad_hash');
  const g = BigInt(grossQuanta);
  const st = state === 'validated' && g > 0n && g % 10n === 0n ? 'validated' : 'quarantined';
  const split = st === 'validated' ? M.splitAllocation(g) : { burnQuanta: 0n, liquidityQuanta: 0n };
  store.db.prepare('INSERT OR IGNORE INTO ie_mn_receipts(hash, symbol, gross_quanta, burn_quanta, lp_quanta, state, created_ms) VALUES(?,?,?,?,?,?,?)')
    .run(String(hash).toUpperCase(), symbol, (g > 0n ? g : 0n).toString(), split.burnQuanta.toString(), split.liquidityQuanta.toString(), st, store.now());
  return store.db.prepare('SELECT state FROM ie_mn_receipts WHERE hash=?').get(String(hash).toUpperCase()).state;
}

// ---------- readiness / status ----------
async function mainnetStatus({ env = process.env, store, request = null, now = () => Date.now(), inspect = true } = {}) {
  const cfg = mainnetConfig(env);
  const own = !store;
  if (!store) store = openMainnetDb(':memory:', { now });
  try {
    const kill = killState(store, cfg);
    const custody = validateCustody(cfg.wallets, { env });
    let rpc = request;
    if (!rpc && inspect && cfg.modeEnabled) { try { rpc = createMainnetRpc({ url: cfg.rpc }); } catch {} }
    const assets = {};
    let ledger = null;
    if (rpc && inspect) { try { ledger = await rpc('ledger', { ledger_index: 'validated' }); } catch { ledger = null; } }
    for (const s of Object.keys(MAINNET_ASSETS)) {
      if (!rpc || !inspect) { assets[s] = { symbol: s, ...MAINNET_ASSETS[s], eligible: false, suspended: true, reasons: [cfg.modeEnabled ? 'ledger_not_inspected' : 'mainnet_mode_off'] }; continue; }
      if (!ledger) { assets[s] = { symbol: s, eligible: false, suspended: true, reasons: ['rpc_unavailable'] }; continue; }
      try { assets[s] = await inspectAsset(rpc, s, { now, ledger }); }
      catch (e) { assets[s] = { symbol: s, eligible: false, suspended: true, reasons: ['inspection_failed:' + (e.rpcError || e.code || 'error')] }; }
    }
    let locker = { checked: false, ok: false, reasons: ['locker_not_configured'] };
    if (custody.lpLocker.ok && rpc && ledger) {
      try { locker = { checked: true, ...(await verifyLockerBlackholed(rpc, cfg.wallets.lpLocker)) }; } catch { locker = { checked: true, ok: false, reasons: ['locker_check_failed'] }; }
    } else if (!custody.lpLocker.ok) locker = { checked: false, ok: false, reasons: ['locker_custody_invalid'] };
    const anyEligible = Object.values(assets).some(a => a.eligible);
    const base = cfg.modeEnabled && !kill.engaged;
    const readiness = {
      quotes: base && cfg.flags.quotes && anyEligible && custody.storeReceipt.ok,
      purchases: base && cfg.flags.purchases && cfg.flags.quotes && anyEligible && custody.storeReceipt.ok,
      lpLock: base && cfg.flags.lpLock && custody.lpLocker.ok && locker.ok,
      rewards: base && cfg.flags.rewards && custody.rewardReserve.ok,
    };
    const paused = !cfg.modeEnabled ? 'mainnet_paused' : kill.engaged ? 'kill_switch' : Object.values(readiness).some(Boolean) ? 'partially_enabled' : 'mainnet_paused';
    return {
      ok: true, gate: 4, network: 'xrpl-mainnet', policyVersion: POLICY_VERSION, state: paused,
      mode: { enabled: cfg.modeEnabled, reasons: cfg.reasons, rpcHost: rpcHost(cfg.rpc) },
      flags: cfg.flags, killSwitch: kill, readiness, custody, lpLockerProof: locker, assets,
      reconciliation: reconciliation(store),
      execution: { signing: false, submission: false, autoBurn: false, autoLpLock: false, autoPayout: false },
      note: 'Read-only Gate 4 status. Live mainnet spends, burns, LP locks and reward payouts stay disabled until explicit activation approval.',
    };
  } finally { if (own) store.close(); }
}

// ---------- gated actions (record intents only; never sign or submit) ----------
function gateReason(store, cfg, cap, status) {
  if (!cfg.modeEnabled) return 'mainnet_mode_off';
  if (killState(store, cfg).engaged) return 'kill_switch';
  if (!cfg.flags[cap]) return cap + '_disabled';
  if (status && !status.readiness[cap]) return cap + '_not_ready';
  return null;
}
async function createMainnetQuote(store, { buyer, sku, symbol }, { env = process.env, request, now = () => Date.now() } = {}) {
  const cfg = mainnetConfig(env);
  let why = gateReason(store, cfg, 'quotes');
  if (why) return { ok: false, suspended: true, reason: why };
  if (!MAINNET_ASSETS[symbol]) return { ok: false, suspended: true, reason: 'unknown_asset' };
  if (!validateCustody(cfg.wallets, { env }).storeReceipt.ok) return { ok: false, suspended: true, reason: 'store_wallet_not_ready' };
  const insp = await inspectAsset(request, symbol, { now });
  const q = buildMainnetQuote(sku, insp);
  if (!q.ok) return q;
  const id = crypto.randomBytes(12).toString('hex');
  store.db.prepare('INSERT INTO ie_mn_quotes(id,buyer,sku,symbol,amount_quanta,target_drops,price_xrp,ledger_index,state,created_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, String(buyer), sku, symbol, q.amountQuanta, q.targetDrops, q.priceXrp, q.ledgerIndex ?? null, 'open', now(), now() + 120_000);
  store.audit('quote_created', { id, sku, symbol });
  return { ok: true, quote: { id, ...q, receiver: cfg.wallets.storeReceipt, expiresInSeconds: 120 } };
}
function createPurchaseIntent(store, { quoteId, buyer }, { env = process.env, now = () => Date.now() } = {}) {
  const cfg = mainnetConfig(env);
  const why = gateReason(store, cfg, 'purchases') || (!cfg.flags.quotes ? 'quotes_disabled' : null);
  if (why) return { ok: false, suspended: true, reason: why };
  return store.tx(() => {
    const q = store.db.prepare('SELECT * FROM ie_mn_quotes WHERE id=?').get(String(quoteId));
    if (!q || q.buyer !== buyer) return { ok: false, reason: 'unknown_quote' };
    if (q.expires_ms <= now()) return { ok: false, reason: 'quote_expired' };
    const prev = store.db.prepare('SELECT * FROM ie_mn_intents WHERE quote_id=?').get(q.id);
    if (prev) return { ok: true, repeated: true, intent: prev, unsigned: true };
    const id = crypto.randomBytes(12).toString('hex');
    store.db.prepare("INSERT INTO ie_mn_intents(id,quote_id,buyer,symbol,amount_quanta,state,created_ms) VALUES(?,?,?,?,?,'awaiting_buyer_signature',?)").run(id, q.id, buyer, q.symbol, q.amount_quanta, now());
    store.audit('purchase_intent_created', { id, quoteId: q.id });
    return { ok: true, intent: store.db.prepare('SELECT * FROM ie_mn_intents WHERE id=?').get(id), unsigned: true, note: 'Intent recorded only. The buyer signs in their own wallet; the server never signs.' };
  });
}
function claimReward(store, { eventId, account, symbol = 'BURN', quanta }, { env = process.env } = {}) {
  const cfg = mainnetConfig(env);
  const why = gateReason(store, cfg, 'rewards');
  if (why) return { ok: false, suspended: true, reason: why };
  if (!validateCustody(cfg.wallets, { env }).rewardReserve.ok) return { ok: false, suspended: true, reason: 'reward_reserve_not_ready' };
  return store.tx(() => {
    const prev = store.db.prepare('SELECT * FROM ie_mn_reward_claims WHERE event_id=?').get(String(eventId));
    if (prev) return { ok: true, repeated: true, claim: prev };
    const rs = store.db.prepare('SELECT * FROM ie_mn_reward_reserve WHERE symbol=?').get(symbol);
    const amt = BigInt(quanta);
    if (!rs || amt <= 0n || BigInt(rs.funded_quanta) - BigInt(rs.booked_quanta) < amt) return { ok: false, reason: 'reserve_exhausted_or_unfunded' };
    store.db.prepare('UPDATE ie_mn_reward_reserve SET booked_quanta=? WHERE symbol=?').run((BigInt(rs.booked_quanta) + amt).toString(), symbol);
    store.db.prepare("INSERT INTO ie_mn_reward_claims(event_id,account,symbol,quanta,state,created_ms) VALUES(?,?,?,?,'booked_unpaid',?)").run(String(eventId), String(account), symbol, amt.toString(), store.now());
    return { ok: true, state: 'booked_unpaid', paid: false, note: 'Booked only. No automatic payout exists.' };
  });
}

// ---------- HTTP (GET, read-only) ----------
let shared = null;
function sharedStore() {
  if (!shared) { const dir = process.env.INFAMOUS_ECONOMY_DIR || require('./config').DATA_DIR; shared = openMainnetDb(path.join(dir, 'infamous-economy-mainnet.db')); }
  return shared;
}
let cache = { at: 0, key: '', value: null };
async function handleMainnet(req, res, url, { json }) {
  if (url.pathname !== '/api/infamous-economy/mainnet') return false;
  if (req.method !== 'GET') { json(res, 405, { ok: false, error: 'method_not_allowed' }); return true; }
  const key = JSON.stringify(mainnetConfig());
  let status;
  if (cache.value && cache.key === key && Date.now() - cache.at < 30_000) status = cache.value;
  else { status = await mainnetStatus({ store: sharedStore() }); cache = { at: Date.now(), key, value: status }; }
  json(res, 200, status);
  return true;
}

module.exports = {
  POLICY_VERSION, MAINNET_RPC_HOSTS, MAINNET_ASSETS, DEFAULT_MAINNET_POLICY, LSF, ACCOUNT_ONE,
  rpcHost, isMainnetRpc, createMainnetRpc, mainnetConfig, openMainnetDb, runtimeKill, setRuntimeKillSwitch, killState,
  legacyWallets, validateCustody, inspectAsset, buildMainnetQuote, reconciliation, recordReceiptForReconciliation,
  mainnetStatus, createMainnetQuote, createPurchaseIntent, claimReward, handleMainnet,
};
