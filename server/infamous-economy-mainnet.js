'use strict';
// INFAMOUS economy - Gate 4/4B: MAINNET wiring, kill switches, custody checks, reconciliation and gated live execution.
//
// Safety and isolation:
//   - OFF by default. Mainnet mode requires INFAMOUS_ECONOMY=1 AND INFAMOUS_ECONOMY_MAINNET=1.
//   - Quotes, purchases, LP lock and rewards each need their own opt-in flag AND readiness. Even when every flag is on,
//     Gate 4B execution still only signs/submits when the matching signing secret is configured AND (for burns / LP locks)
//     the LP locker is proven blackholed on-ledger. Buyer payments are always signed by the buyer in their own wallet.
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

const POLICY_VERSION = 'infamous-economy-gate4b-mainnet-exec-v1';
const MAINNET_RPC_HOSTS = Object.freeze(['xrplcluster.com', 's1.ripple.com', 's2.ripple.com', 's2-clio.ripple.com']);
const DEFAULT_MAINNET_RPC = 'https://xrplcluster.com/';
const NON_MAINNET_HOST = /(^|[.-])(altnet|testnet|devnet|hooks-testnet|sidechain)([.-]|$)/i;
const ACCOUNT_ONE = X.ACCOUNT_ONE;                 // rrrrrrrrrrrrrrrrrrrrBZbvji
const NO_TRANSFER_FEE = 1_000_000_000;
const RIPPLE_EPOCH_OFFSET = 946684800;
const Q = 1_000_000n;
// Dedicated INFAMOUS mainnet DestinationTag range (uint32). Other treasury products draw tags across the full range, so a
// tagged INFAMOUS receipt is additionally bound by asset (BURN/FUSE issued token), exact amount and one-time intent.
const TAG_MIN = 800_000_000, TAG_MAX = 899_999_999;

// Verified token facts already in this repository (server/wallet-city-refresh.js ASSETS, server/config.js BURN_ISSUER).
const MAINNET_ASSETS = Object.freeze({
  BURN: Object.freeze({ symbol: 'BURN', currency: '4255524E00000000000000000000000000000000', issuer: 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd' }),
  FUSE: Object.freeze({ symbol: 'FUSE', currency: '4655534500000000000000000000000000000000', issuer: 'rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt' }),
});

// Issuer account flags (lsf*).
const LSF = Object.freeze({ RequireAuth: 0x00040000, DisableMaster: 0x00100000, GlobalFreeze: 0x00400000, AllowTrustLineClawback: 0x80000000 });

// Gate 4B per-asset policy (user decisions, Dec 24):
//   - BURN is priced directly off the deep BURN/XRP AMM pool (~20.8k XRP). Its thin order book is informational only and
//     never suspends BURN (spread / deviation are reported as notes).
//   - FUSE minimum pool depth is 50 XRP and 10,000 FUSE (live FUSE/XRP pool is ~89 XRP / ~46.6k FUSE).
//   - Every other guardrail is unchanged for both assets.
const ASSET_POLICY = Object.freeze({
  BURN: Object.freeze({ minXrpDepthDrops: 500n * Q, minTokenDepthQuanta: 100_000n * Q, pricing: 'amm_only' }),
  FUSE: Object.freeze({ minXrpDepthDrops: 50n * Q, minTokenDepthQuanta: 10_000n * Q, pricing: 'amm_with_book_guard' }),
});

const DEFAULT_MAINNET_POLICY = Object.freeze({
  minXrpDepthDrops: 500n * Q,        // pool must hold at least 500 XRP (BURN; see ASSET_POLICY for per-asset floors)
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
  migrateExecSchema(db);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const audit = (kind, detail) => db.prepare('INSERT INTO ie_mn_audit(kind, detail, at_ms) VALUES(?,?,?)').run(kind, JSON.stringify(detail ?? {}), now());
  return { db, tx, audit, now, close: () => db.close() };
}

// Gate 4B additive migration: columns/tables for live execution. Never stores seeds or secrets.
function migrateExecSchema(db) {
  const cols = t => new Set(db.prepare('PRAGMA table_info(' + t + ')').all().map(c => c.name));
  const add = (t, c, def) => { if (!cols(t).has(c)) db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + def); };
  add('ie_mn_intents', 'destination_tag', 'INTEGER');
  add('ie_mn_intents', 'destination', 'TEXT');
  add('ie_mn_intents', 'expires_ms', 'INTEGER');
  add('ie_mn_intents', 'tx_hash', 'TEXT');
  add('ie_mn_intents', 'settled_ms', 'INTEGER');
  add('ie_mn_intents', 'xaman_uuid', 'TEXT');
  add('ie_mn_reward_claims', 'recipient', 'TEXT');
  add('ie_mn_reward_claims', 'tx_hash', 'TEXT');
  add('ie_mn_reward_claims', 'day', 'TEXT');
  add('ie_mn_reward_claims', 'paid_ms', 'INTEGER');
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS ie_mn_intents_tag ON ie_mn_intents(destination_tag) WHERE destination_tag IS NOT NULL;
    CREATE TABLE IF NOT EXISTS ie_mn_hash_claims(hash TEXT PRIMARY KEY, intent_id TEXT, outcome TEXT NOT NULL, reason TEXT, claimed_ms INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ie_mn_awards(intent_id TEXT PRIMARY KEY, player TEXT NOT NULL, sku TEXT NOT NULL, units INTEGER NOT NULL, hash TEXT NOT NULL, created_ms INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ie_mn_settlements(receipt_hash TEXT PRIMARY KEY, intent_id TEXT NOT NULL, symbol TEXT NOT NULL,
      burn_quanta TEXT NOT NULL, lp_quanta TEXT NOT NULL, state TEXT NOT NULL, burn_tx TEXT, deposit_tx TEXT, lock_tx TEXT,
      lp_received TEXT, reason TEXT, updated_ms INTEGER NOT NULL);
  `);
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
// Shared-treasury mode (user decision t630u): with INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY=1 the store receipt wallet and the
// reward reserve wallet MAY both be the existing Estates / Burn City treasury. The LP locker may NEVER be the treasury (it would
// have to be blackholed). With INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY=1 the 10% LP stays in the store wallet and no locker is needed.
const SHARED_TREASURY = 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';
const sharedTreasuryAllowed = (env = process.env) => on(env.INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY);
const lpHoldInTreasury = (env = process.env) => on(env.INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY);
function custodyMode(env = process.env, wallets = mainnetConfig(env).wallets) {
  const shared = sharedTreasuryAllowed(env) && (wallets.storeReceipt === SHARED_TREASURY || wallets.rewardReserve === SHARED_TREASURY);
  return { sharedTreasury: shared, lpHoldInTreasury: lpHoldInTreasury(env), destinationTagRange: [TAG_MIN, TAG_MAX] };
}
function validateCustody(wallets, { env = process.env } = {}) {
  const reasons = { storeReceipt: [], lpLocker: [], rewardReserve: [] };
  const legacy = legacyWallets(env);
  const shared = sharedTreasuryAllowed(env);
  const hold = lpHoldInTreasury(env);
  const roles = ['storeReceipt', 'lpLocker', 'rewardReserve'];
  for (const role of roles) {
    const a = wallets[role];
    if (!a) { if (!(role === 'lpLocker' && hold)) reasons[role].push('address_missing'); continue; }
    if (!ADDR.test(a)) reasons[role].push('address_malformed');
    if (a === SHARED_TREASURY) {
      if (role === 'lpLocker') reasons[role].push('treasury_can_never_be_lp_locker');          // never blackhole the Estates treasury
      else if (!shared) reasons[role].push('overlaps_estates_or_legacy_wallet');
    } else if (legacy.has(a)) reasons[role].push('overlaps_estates_or_legacy_wallet');
    for (const other of roles) {
      if (other === role || !wallets[other] || wallets[other] !== a) continue;
      if (shared && a === SHARED_TREASURY && role !== 'lpLocker' && other !== 'lpLocker') continue;   // store + reserve may share the treasury
      reasons[role].push('overlaps_' + other);
    }
  }
  const uniq = o => [...new Set(o)];
  const out = Object.fromEntries(roles.map(r => [r, { address: wallets[r] || null, ok: reasons[r].length === 0, reasons: uniq(reasons[r]) }]));
  if (hold) out.lpLocker.heldInStore = true;
  return { ok: roles.every(r => out[r].ok), mode: custodyMode(env, wallets), ...out };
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
  const P = { ...DEFAULT_MAINNET_POLICY, ...(ASSET_POLICY[symbol] || {}), ...policy };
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
    const bookGuard = P.pricing !== 'amm_only';
    spreadBps = bpsBetween(book.askDropsPerToken, book.bidDropsPerToken);
    if (spreadBps > P.maxSpreadBps) (bookGuard ? reasons : notes).push(bookGuard ? 'wide_spread' : 'order_book_wide_spread_ignored_amm_pricing');
    if (spot) {
      deviationBps = bpsBetween(mid, spot);
      if (deviationBps > P.maxDeviationBps) (bookGuard ? reasons : notes).push(bookGuard ? 'price_deviation' : 'order_book_deviation_ignored_amm_pricing');
    }
  } else notes.push('order_book_sample_unavailable');

  const uniq = [...new Set(reasons)];
  return {
    symbol, currency: asset.currency, issuer: asset.issuer, eligible: uniq.length === 0, suspended: uniq.length > 0, reasons: uniq, notes,
    ledgerIndex, ledgerAgeSec: ageSec, pool, issuerFlags: issuerOut, priceXrp,
    policy: { pricing: P.pricing, minXrpDepth: floorDec(P.minXrpDepthDrops, Q, 6), minTokenDepth: floorDec(P.minTokenDepthQuanta, Q, 6) },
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
    if (lpHoldInTreasury(env) && custody.lpLocker.ok) locker = { checked: false, ok: true, heldInStore: true, reasons: [], note: 'INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY=1: 10% LP stays in the store wallet; no blackholed locker.' };
    else if (custody.lpLocker.ok && rpc && ledger) {
      try { locker = { checked: true, ...(await verifyLockerBlackholed(rpc, cfg.wallets.lpLocker)) }; } catch { locker = { checked: true, ok: false, reasons: ['locker_check_failed'] }; }
    } else if (!custody.lpLocker.ok) locker = { checked: false, ok: false, reasons: ['locker_custody_invalid'] };
    const anyEligible = Object.values(assets).some(a => a.eligible);
    const base = cfg.modeEnabled && !kill.engaged;
    const readiness = {
      quotes: base && cfg.flags.quotes && anyEligible && custody.storeReceipt.ok,
      purchases: base && cfg.flags.purchases && cfg.flags.quotes && anyEligible && custody.storeReceipt.ok,
      lpLock: base && cfg.flags.lpLock && custody.lpLocker.ok && locker.ok && (lpHoldInTreasury(env) || cfg.wallets.lpLocker !== SHARED_TREASURY),
      rewards: base && cfg.flags.rewards && custody.rewardReserve.ok,
    };
    const paused = !cfg.modeEnabled ? 'mainnet_paused' : kill.engaged ? 'kill_switch' : Object.values(readiness).some(Boolean) ? 'partially_enabled' : 'mainnet_paused';
    return {
      ok: true, gate: 4, network: 'xrpl-mainnet', policyVersion: POLICY_VERSION, state: paused,
      mode: { enabled: cfg.modeEnabled, reasons: cfg.reasons, rpcHost: rpcHost(cfg.rpc) },
      flags: cfg.flags, killSwitch: kill, readiness, custody, custodyMode: custodyMode(env, cfg.wallets), lpLockerProof: locker, assets,
      reconciliation: reconciliation(store),
      execution: executionSummary(cfg, readiness, env),
      assetPolicy: Object.fromEntries(Object.entries(ASSET_POLICY).map(([k, v]) => [k, { pricing: v.pricing, minXrpDepth: floorDec(v.minXrpDepthDrops, Q, 6), minTokenDepth: floorDec(v.minTokenDepthQuanta, Q, 6) }])),
      note: executionSummary(cfg, readiness, env).submission
        ? 'Gate 4B mainnet execution is live for the enabled capabilities. Buyer payments are verified on validated ledgers before any award.'
        : 'Mainnet execution is off: purchases, burns, LP locks and reward payouts need their opt-in flags, custody and (for burns/locks/payouts) signing secrets.',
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


// ---------- Gate 4B: live mainnet execution (all OFF by default) ----------
//
//   POST /api/infamous-economy/mainnet/quote   {session, sku, symbol}            -> exact 10-quantum-lot quote
//   POST /api/infamous-economy/mainnet/intent  {session, quoteId}                -> DestinationTag payment instructions (+ optional Xaman payload)
//   POST /api/infamous-economy/mainnet/verify  {session, intentId, txHash}       -> validated receipt check, award, 90% burn / 10% AMMDeposit / LP lock
//   POST /api/infamous-economy/mainnet/reward  {session, run, recipient}         -> pre-funded BURN payout for a server-verified completed job
//
// Signing seeds are read from env only (INFAMOUS_ECONOMY_STORE_SEED, INFAMOUS_ECONOMY_REWARD_RESERVE_SEED), used in-process to sign,
// never logged, never stored, never returned. Each seed must derive exactly the configured wallet address for its role.
const INTENT_TTL_MS = 15 * 60_000;
const SESSION_RE = /^[a-f0-9]{32}$/;
const HASH_RE = /^[0-9A-Fa-f]{64}$/;
const TF_PARTIAL_PAYMENT = 0x00020000;
const REWARD_DEFAULTS = Object.freeze({ perTxQuanta: 10n * Q, dailyQuanta: 50n * Q });   // 10 BURN per payout, 50 BURN per UTC day (reserve is whole BURN)

const playerOf = b => (b && SESSION_RE.test(b.session || '') ? b.session : null);
const envQuanta = (v, d) => { try { return v == null || v === '' ? d : M.normalizeTokenAmount(String(v)); } catch { return d; } };

function seedConfigured(env, name) { return typeof env[name] === 'string' && env[name].trim().length > 0; }
// Derive the address for a role seed without ever exposing the seed. Returns null when unset/invalid.
function seedAddress(seed) {
  if (!seed) return null;
  try { return require('xrpl').Wallet.fromSeed(String(seed).trim()).classicAddress; } catch { return null; }
}
// Role seed resolution. Dedicated secret first; in shared-treasury mode only, fall back to the existing TREASURY_SEED when the
// role wallet is the treasury. Returns the seed string for in-process signing only; callers never log or persist it.
function roleSeed(env, cfg, role) {
  const name = role === 'store' ? 'INFAMOUS_ECONOMY_STORE_SEED' : 'INFAMOUS_ECONOMY_REWARD_RESERVE_SEED';
  if (seedConfigured(env, name)) return { seed: env[name], source: name };
  const wallet = role === 'store' ? cfg.wallets.storeReceipt : cfg.wallets.rewardReserve;
  if (sharedTreasuryAllowed(env) && wallet === SHARED_TREASURY && seedConfigured(env, 'TREASURY_SEED')) return { seed: env.TREASURY_SEED, source: 'TREASURY_SEED' };
  return { seed: null, source: null };
}
function signerStatus(env, cfg) {
  const st = roleSeed(env, cfg, 'store'), rs = roleSeed(env, cfg, 'reserve');
  const storeAddr = seedAddress(st.seed), reserveAddr = seedAddress(rs.seed);
  return {
    storeSeedConfigured: !!st.seed, storeSeedSource: st.source,
    storeSeedMatchesWallet: !!storeAddr && storeAddr === cfg.wallets.storeReceipt,
    rewardReserveSeedConfigured: !!rs.seed, rewardReserveSeedSource: rs.source,
    rewardReserveSeedMatchesWallet: !!reserveAddr && reserveAddr === cfg.wallets.rewardReserve,
  };
}

// Default submitter: autofill-equivalent fields via read RPC, local signing, submit, then poll for a validated result.
function createRpcSubmitter({ request, pollMs = 1500, maxPolls = 30, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  return async function submit(tx, { seed, expectedAddress }) {
    const xrpl = require('xrpl');
    let wallet; try { wallet = xrpl.Wallet.fromSeed(String(seed).trim()); } catch { return { ok: false, reason: 'seed_invalid' }; }
    if (wallet.classicAddress !== expectedAddress) return { ok: false, reason: 'seed_address_mismatch' };
    const info = await request('account_info', { account: wallet.classicAddress, ledger_index: 'validated' });
    const led = await request('ledger', { ledger_index: 'validated' });
    const idx = Number(led.ledger_index ?? led.ledger?.ledger_index);
    let fee = '15';
    try { const f = await request('fee', {}); const base = BigInt(f.drops?.open_ledger_fee ?? f.drops?.base_fee ?? '12'); fee = (base * 2n > 1000n ? 1000n : base * 2n).toString(); } catch {}
    const prepared = { ...tx, Sequence: Number(info.account_data.Sequence), Fee: fee, LastLedgerSequence: idx + 30 };
    const signed = wallet.sign(prepared);
    const hash = String(signed.hash).toUpperCase();
    let engine = null;
    try { const sub = await request('submit', { tx_blob: signed.tx_blob }); engine = sub.engine_result ?? null; }
    catch (e) { return { ok: false, reason: 'submit_error', hash }; }
    if (engine && engine !== 'tesSUCCESS' && !/^ter/.test(engine)) return { ok: false, reason: 'submit_' + engine, hash, failed: /^te[cfml]/.test(engine) };
    for (let i = 0; i < maxPolls; i++) {
      await sleep(pollMs);
      let txr = null;
      try { txr = await request('tx', { transaction: hash }); } catch (e) { if (e.rpcError !== 'txnNotFound') throw e; }
      if (txr && txr.validated === true) {
        const meta = txr.meta ?? txr.tx_json?.meta;
        return { ok: meta?.TransactionResult === 'tesSUCCESS', reason: meta?.TransactionResult === 'tesSUCCESS' ? null : 'tx_' + meta?.TransactionResult, failed: meta?.TransactionResult !== 'tesSUCCESS', hash, txr };
      }
      const cur = await request('ledger', { ledger_index: 'validated' }).catch(() => null);
      const curIdx = Number(cur?.ledger_index ?? cur?.ledger?.ledger_index);
      if (Number.isFinite(curIdx) && curIdx > prepared.LastLedgerSequence + 2) return { ok: false, reason: 'expired_unvalidated', failed: true, hash };
    }
    return { ok: false, reason: 'not_validated_yet', hash };
  };
}

// Optional Xaman sign request for the buyer payment. Only called when XAMAN_API_KEY / XAMAN_API_SECRET are configured.
async function createXamanPayload(txjson, { env = process.env, fetchImpl = globalThis.fetch, identifier, instruction, expireMin = 15 } = {}) {
  const key = env.XAMAN_API_KEY || env.XUMM_API_KEY, secret = env.XAMAN_API_SECRET || env.XUMM_API_SECRET;
  if (!key || !secret) return null;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetchImpl('https://xumm.app/api/v1/platform/payload', { method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'X-API-Key': key, 'X-API-Secret': secret },
      body: JSON.stringify({ txjson, options: { submit: true, expire: expireMin }, custom_meta: { identifier, instruction } }) });
    if (!r.ok) return null;
    const p = await r.json();
    if (!p?.uuid) return null;
    return { uuid: p.uuid, qr: p.refs?.qr_png || null, deeplink: p.next?.always || 'https://xumm.app/sign/' + p.uuid };
  } catch { return null; } finally { clearTimeout(timer); }
}

async function resolveRequest(cfg, request) { return request || createMainnetRpc({ url: cfg.rpc }); }

// Quote (records an open quote; reads the ledger only).
async function execQuote(store, b, { env = process.env, request = null, now = () => Date.now() } = {}) {
  const player = playerOf(b);
  if (!player) return [400, { ok: false, error: 'bad_session' }];
  const cfg = mainnetConfig(env);
  if (!cfg.modeEnabled) return [403, { ok: false, suspended: true, reason: 'mainnet_mode_off' }];
  let rpc; try { rpc = await resolveRequest(cfg, request); } catch { return [503, { ok: false, reason: 'rpc_unavailable' }]; }
  const r = await createMainnetQuote(store, { buyer: player, sku: String(b.sku || ''), symbol: String(b.symbol || '') }, { env, request: rpc, now });
  if (!r.ok) return [r.reason === 'unknown_sku' ? 400 : 409, { ok: false, ...r }];
  const a = MAINNET_ASSETS[b.symbol];
  return [200, { ok: true, quote: { ...r.quote, currency: a.currency, issuer: a.issuer } }];
}

function newDestinationTag(store) {
  for (let i = 0; i < 50; i++) {
    const tag = TAG_MIN + crypto.randomInt(TAG_MAX - TAG_MIN + 1);
    if (!store.db.prepare('SELECT 1 FROM ie_mn_intents WHERE destination_tag=?').get(tag)) return tag;
  }
  bad('destination_tag_exhausted');
}
const intentView = (store, it, env) => {
  const q = store.db.prepare('SELECT * FROM ie_mn_quotes WHERE id=?').get(it.quote_id);
  const a = MAINNET_ASSETS[it.symbol];
  return { id: it.id, quoteId: it.quote_id, sku: q?.sku, label: q && M.SKUS[q.sku]?.label, symbol: it.symbol, state: it.state,
    amountQuanta: it.amount_quanta, amountTokens: M.formatQuanta(BigInt(it.amount_quanta)), currency: a.currency, issuer: a.issuer,
    destination: it.destination, destinationTag: it.destination_tag, expiresAt: it.expires_ms,
    expiresInSeconds: Math.max(0, Math.ceil(((it.expires_ms || 0) - store.now()) / 1000)), txHash: it.tx_hash || null,
    payment: { TransactionType: 'Payment', Destination: it.destination, DestinationTag: it.destination_tag,
      Amount: { currency: a.currency, issuer: a.issuer, value: M.formatQuanta(BigInt(it.amount_quanta)) } } };
};

async function execIntent(store, b, { env = process.env, now = () => Date.now(), xaman = createXamanPayload } = {}) {
  const player = playerOf(b);
  if (!player) return [400, { ok: false, error: 'bad_session' }];
  if (typeof b.quoteId !== 'string' || !/^[a-f0-9]{24}$/.test(b.quoteId)) return [400, { ok: false, error: 'bad_quote' }];
  const cfg = mainnetConfig(env);
  const base = createPurchaseIntent(store, { quoteId: b.quoteId, buyer: player }, { env, now });
  if (!base.ok) return [409, base];
  if (!validateCustody(cfg.wallets, { env }).storeReceipt.ok) return [409, { ok: false, suspended: true, reason: 'store_wallet_not_ready' }];
  const it = store.tx(() => {
    let row = store.db.prepare('SELECT * FROM ie_mn_intents WHERE id=?').get(base.intent.id);
    if (row.destination_tag == null) {
      const tag = newDestinationTag(store);
      store.db.prepare('UPDATE ie_mn_intents SET destination_tag=?, destination=?, expires_ms=? WHERE id=?').run(tag, cfg.wallets.storeReceipt, now() + INTENT_TTL_MS, row.id);
      row = store.db.prepare('SELECT * FROM ie_mn_intents WHERE id=?').get(row.id);
    }
    return row;
  });
  const view = intentView(store, it, env);
  let xamanPayload = null;
  if (it.state === 'awaiting_buyer_signature' && (it.expires_ms || 0) > now()) {
    if (it.xaman_uuid) xamanPayload = { uuid: it.xaman_uuid, qr: null, deeplink: 'https://xumm.app/sign/' + it.xaman_uuid };
    else {
      xamanPayload = await xaman(view.payment, { env, identifier: 'infamous-economy-' + it.id, expireMin: Math.max(1, Math.ceil(view.expiresInSeconds / 60)),
        instruction: 'INFAMOUS store: pay exactly ' + view.amountTokens + ' ' + it.symbol + '. 90% is burned (returned to the issuer) and 10% is locked as liquidity.' }).catch(() => null);
      if (xamanPayload?.uuid) store.db.prepare('UPDATE ie_mn_intents SET xaman_uuid=? WHERE id=?').run(xamanPayload.uuid, it.id);
    }
  }
  return [200, { ok: true, repeated: !!base.repeated, intent: view, xaman: xamanPayload,
    instructions: 'Send exactly ' + view.amountTokens + ' ' + it.symbol + ' to ' + view.destination + ' with Destination Tag ' + view.destinationTag + ' before the intent expires. Do not use a partial payment.' }];
}

// Pure receipt check for a buyer payment against an intent. Returns verified | pending | quarantine.
function verifyIntentPayment(txr, intent, asset) {
  if (!txr || txr.error === 'txnNotFound') return { status: 'pending', reason: 'not_found_yet' };
  const tx = txr.tx_json ? { ...txr.tx_json } : { ...txr };
  const meta = txr.meta ?? tx.meta;
  const ledgerIndex = Number(txr.ledger_index ?? tx.ledger_index);
  if (txr.validated !== true) return { status: 'pending', reason: 'not_validated' };
  if (!meta || typeof meta !== 'object') return { status: 'quarantine', reason: 'metadata_missing' };
  if (meta.TransactionResult !== 'tesSUCCESS') return { status: 'quarantine', reason: 'tx_failed' };
  if (tx.TransactionType !== 'Payment') return { status: 'quarantine', reason: 'not_payment' };
  if ((Number(tx.Flags || 0) & TF_PARTIAL_PAYMENT) !== 0) return { status: 'quarantine', reason: 'partial_payment_flag' };
  if (Array.isArray(tx.Paths) && tx.Paths.length) return { status: 'quarantine', reason: 'paths_unsupported' };
  if (tx.SendMax !== undefined || tx.DeliverMin !== undefined) return { status: 'quarantine', reason: 'partial_payment_fields' };
  if (tx.Destination !== intent.destination) return { status: 'quarantine', reason: 'wrong_destination' };
  if ((tx.DestinationTag ?? null) !== intent.destination_tag) return { status: 'quarantine', reason: 'wrong_destination_tag' };
  if (!Number.isInteger(intent.destination_tag) || intent.destination_tag < TAG_MIN || intent.destination_tag > TAG_MAX) return { status: 'quarantine', reason: 'destination_tag_outside_infamous_range' };
  const delivered = meta.delivered_amount ?? meta.DeliveredAmount;
  if (delivered === undefined || delivered === 'unavailable') return { status: 'quarantine', reason: 'delivered_amount_unavailable' };
  if (typeof delivered !== 'object') return { status: 'quarantine', reason: 'delivered_not_issued_token' };
  if (!sameCur(delivered.currency, asset.currency)) return { status: 'quarantine', reason: 'wrong_currency' };
  if (delivered.issuer !== asset.issuer) return { status: 'quarantine', reason: 'wrong_issuer' };
  let dq; try { dq = M.normalizeTokenAmount(String(delivered.value)); } catch { return { status: 'quarantine', reason: 'delivered_amount_malformed' }; }
  const stated = tx.Amount ?? tx.DeliverMax;
  let sq = null;
  if (stated && typeof stated === 'object' && sameCur(stated.currency, asset.currency) && stated.issuer === asset.issuer) { try { sq = M.normalizeTokenAmount(String(stated.value)); } catch {} }
  if (sq == null || sq !== dq) return { status: 'quarantine', reason: 'amount_delivered_mismatch' };
  const want = BigInt(intent.amount_quanta);
  if (dq < want) return { status: 'quarantine', reason: 'underpayment', deliveredQuanta: dq };
  if (dq > want) return { status: 'quarantine', reason: 'overpayment', deliveredQuanta: dq };
  if (dq % 10n !== 0n || want % 10n !== 0n) return { status: 'quarantine', reason: 'not_10_quantum_lot', deliveredQuanta: dq };
  return { status: 'verified', deliveredQuanta: dq, ledgerIndex, source: tx.Account ?? null };
}

function quarantineReceipt(store, { hash, intent, symbol, deliveredQuanta, reason }) {
  const g = deliveredQuanta && deliveredQuanta > 0n ? deliveredQuanta : 0n;
  store.db.prepare("INSERT OR IGNORE INTO ie_mn_receipts(hash, symbol, gross_quanta, burn_quanta, lp_quanta, state, created_ms) VALUES(?,?,?,'0','0','quarantined',?)")
    .run(hash, symbol, g.toString(), store.now());
  store.db.prepare('INSERT OR IGNORE INTO ie_mn_hash_claims(hash, intent_id, outcome, reason, claimed_ms) VALUES(?,?,?,?,?)').run(hash, intent?.id ?? null, 'quarantined', reason, store.now());
  store.audit('receipt_quarantined', { hash, intentId: intent?.id ?? null, reason });
}

async function execVerify(store, b, deps = {}) {
  const { env = process.env, request = null, now = () => Date.now() } = deps;
  const player = playerOf(b);
  if (!player) return [400, { ok: false, error: 'bad_session' }];
  if (typeof b.intentId !== 'string' || !/^[a-f0-9]{24}$/.test(b.intentId)) return [400, { ok: false, error: 'bad_intent' }];
  if (typeof b.txHash !== 'string' || !HASH_RE.test(b.txHash.trim())) return [400, { ok: false, error: 'bad_tx_hash' }];
  const hash = b.txHash.trim().toUpperCase();
  const cfg = mainnetConfig(env);
  const why = gateReason(store, cfg, 'purchases') || (!cfg.flags.quotes ? 'quotes_disabled' : null);
  if (why) return [409, { ok: false, suspended: true, reason: why }];
  if (!validateCustody(cfg.wallets, { env }).storeReceipt.ok) return [409, { ok: false, suspended: true, reason: 'store_wallet_not_ready' }];

  const intent = store.db.prepare('SELECT * FROM ie_mn_intents WHERE id=?').get(b.intentId);
  if (!intent || intent.buyer !== player) return [404, { ok: false, error: 'unknown_intent' }];
  if (intent.state === 'settled') {
    if (intent.tx_hash === hash) {
      // Idempotent replay: never re-awards. Retries a settlement that was deferred (e.g. signer configured later).
      let rpc2 = request; try { rpc2 = rpc2 || await resolveRequest(cfg, request); } catch {}
      const settlement = rpc2 ? await settleObligations(store, hash, { ...deps, env, request: rpc2, now }) : settlementView(store, hash);
      return [200, { ok: true, repeated: true, settled: true, intent: intentView(store, intent, env), award: awardView(store, intent.id), settlement }];
    }
    return [409, { ok: false, error: 'intent_already_settled' }];
  }
  const claimed = store.db.prepare('SELECT * FROM ie_mn_hash_claims WHERE hash=?').get(hash);
  if (claimed) {
    if (claimed.intent_id === intent.id && claimed.outcome === 'quarantined') return [409, { ok: false, error: 'receipt_quarantined', reason: claimed.reason, quarantined: true }];
    return [409, { ok: false, error: 'tx_hash_already_used' }];
  }
  if (intent.state === 'quarantined') return [409, { ok: false, error: 'intent_quarantined', quarantined: true }];

  let rpc; try { rpc = await resolveRequest(cfg, request); } catch { return [503, { ok: false, reason: 'rpc_unavailable' }]; }
  const txr = await X.fetchTx(rpc, hash);
  const asset = MAINNET_ASSETS[intent.symbol];
  const bound = { ...intent, destination: intent.destination || cfg.wallets.storeReceipt };
  const v = verifyIntentPayment(txr, bound, asset);
  if (v.status === 'pending') return [202, { ok: true, pending: true, reason: v.reason, note: 'Waiting for a validated mainnet ledger. Nothing is granted while pending.' }];

  let reason = v.status === 'quarantine' ? v.reason : null;
  if (!reason && intent.expires_ms != null) {
    // Expiry is judged by validation time on the server clock; allow a small grace for ledger close latency.
    if (now() > intent.expires_ms + 120_000) reason = 'intent_expired';
  }
  if (reason) {
    store.tx(() => quarantineReceipt(store, { hash, intent, symbol: intent.symbol, deliveredQuanta: v.deliveredQuanta, reason }));
    return [409, { ok: false, error: 'receipt_quarantined', reason, quarantined: true, note: 'Held for review. Nothing was granted and nothing is refunded automatically.' }];
  }

  // Verified on-ledger: claim hash + settle intent + award, atomically and idempotently.
  const q = store.db.prepare('SELECT * FROM ie_mn_quotes WHERE id=?').get(intent.quote_id);
  const spec = M.SKUS[q.sku];
  const gross = v.deliveredQuanta, split = M.splitAllocation(gross);
  const settledNow = store.tx(() => {
    const cur = store.db.prepare('SELECT state, tx_hash FROM ie_mn_intents WHERE id=?').get(intent.id);
    if (cur.state === 'settled' || store.db.prepare('SELECT 1 FROM ie_mn_hash_claims WHERE hash=?').get(hash)) return false;
    store.db.prepare('INSERT INTO ie_mn_hash_claims(hash, intent_id, outcome, reason, claimed_ms) VALUES(?,?,?,?,?)').run(hash, intent.id, 'settled', null, now());
    store.db.prepare("INSERT OR IGNORE INTO ie_mn_receipts(hash, symbol, gross_quanta, burn_quanta, lp_quanta, state, created_ms) VALUES(?,?,?,?,?,'validated',?)")
      .run(hash, intent.symbol, gross.toString(), split.burnQuanta.toString(), split.liquidityQuanta.toString(), now());
    store.db.prepare("UPDATE ie_mn_intents SET state='settled', tx_hash=?, settled_ms=? WHERE id=?").run(hash, now(), intent.id);
    store.db.prepare("UPDATE ie_mn_quotes SET state='settled' WHERE id=?").run(intent.quote_id);
    store.db.prepare('INSERT OR IGNORE INTO ie_mn_awards(intent_id, player, sku, units, hash, created_ms) VALUES(?,?,?,?,?,?)').run(intent.id, player, spec.id, spec.units, hash, now());
    store.db.prepare("INSERT OR IGNORE INTO ie_mn_settlements(receipt_hash, intent_id, symbol, burn_quanta, lp_quanta, state, updated_ms) VALUES(?,?,?,?,?,'obligation_recorded',?)")
      .run(hash, intent.id, intent.symbol, split.burnQuanta.toString(), split.liquidityQuanta.toString(), now());
    store.audit('purchase_settled', { intentId: intent.id, hash, sku: spec.id, symbol: intent.symbol });
    return true;
  });
  if (!settledNow) return [409, { ok: false, error: 'tx_hash_already_used' }];
  const settlement = await settleObligations(store, hash, { ...deps, env, request: rpc, now });
  const fresh = store.db.prepare('SELECT * FROM ie_mn_intents WHERE id=?').get(intent.id);
  return [200, { ok: true, settled: true, intent: intentView(store, fresh, env), award: awardView(store, intent.id), settlement,
    allocation: { gross: M.formatQuanta(gross), burn90: M.formatQuanta(split.burnQuanta), liquidity10: M.formatQuanta(split.liquidityQuanta) } }];
}

function awardView(store, intentId) {
  const a = store.db.prepare('SELECT * FROM ie_mn_awards WHERE intent_id=?').get(intentId);
  return a ? { sku: a.sku, label: M.SKUS[a.sku]?.label, units: a.units, txHash: a.hash } : null;
}
function settlementView(store, hash) {
  const s = store.db.prepare('SELECT * FROM ie_mn_settlements WHERE receipt_hash=?').get(hash);
  return s ? { state: s.state, burn90Quanta: s.burn_quanta, liquidity10Quanta: s.lp_quanta, burnTx: s.burn_tx, depositTx: s.deposit_tx, lockTx: s.lock_tx, lpReceived: s.lp_received, reason: s.reason } : null;
}
function playerAwards(store, player) {
  return store.db.prepare('SELECT sku, SUM(units) units FROM ie_mn_awards WHERE player=? GROUP BY sku').all(player).map(r => ({ sku: r.sku, label: M.SKUS[r.sku]?.label, units: r.units }));
}

// 90% burn -> 10% single-asset AMMDeposit -> LP lock to the blackholed locker. Resumable per step; never throws to the caller.
async function settleObligations(store, hash, { env = process.env, request, submitter = null, now = () => Date.now() } = {}) {
  const cfg = mainnetConfig(env);
  const set = (fields) => {
    const keys = Object.keys(fields);
    store.db.prepare('UPDATE ie_mn_settlements SET ' + keys.map(k => k + '=?').join(', ') + ', updated_ms=? WHERE receipt_hash=?').run(...keys.map(k => fields[k]), now(), hash);
  };
  let s = store.db.prepare('SELECT * FROM ie_mn_settlements WHERE receipt_hash=?').get(hash);
  if (!s) return null;
  if (s.state === 'lp_locked' || s.state === 'lp_held_in_store') return settlementView(store, hash);
  const defer = reason => { set({ state: s.state === 'obligation_recorded' || s.state.startsWith('deferred') ? 'deferred' : s.state, reason }); return settlementView(store, hash); };
  if (!cfg.modeEnabled) return defer('mainnet_mode_off');
  if (killState(store, cfg).engaged) return defer('kill_switch');
  if (!cfg.flags.lpLock) return defer('lp_lock_disabled');
  const storeSeed = roleSeed(env, cfg, 'store');
  if (!storeSeed.seed) return defer('store_seed_not_configured');
  const custody = validateCustody(cfg.wallets, { env });
  const hold = lpHoldInTreasury(env);
  if (!custody.storeReceipt.ok || (!hold && !custody.lpLocker.ok)) return defer('custody_not_ready');
  if (!hold && (!cfg.wallets.lpLocker || cfg.wallets.lpLocker === SHARED_TREASURY || cfg.wallets.lpLocker === cfg.wallets.storeReceipt)) return defer('lp_locker_invalid');
  if (!signerStatus(env, cfg).storeSeedMatchesWallet) return defer('store_seed_address_mismatch');
  const asset = MAINNET_ASSETS[s.symbol];
  const storeWallet = cfg.wallets.storeReceipt, locker = cfg.wallets.lpLocker;
  try {
    if (!hold) {
      const bh = await verifyLockerBlackholed(request, locker);
      if (!bh.ok) return defer('locker_not_blackholed:' + bh.reasons.join('+'));
    }
    const amm = (await request('amm_info', { asset: { currency: 'XRP' }, asset2: { currency: asset.currency, issuer: asset.issuer }, ledger_index: 'validated' })).amm;
    const side = tokenSide(amm, asset);
    if (!side || side.mismatch || !amm.lp_token) return defer('pool_unavailable');
    const lpCurrency = amm.lp_token.currency, ammAccount = amm.account;
    const submit = submitter || createRpcSubmitter({ request });
    const opts = { seed: storeSeed.seed, expectedAddress: storeWallet };

    if (!s.burn_tx) {
      const tx = { TransactionType: 'Payment', Account: storeWallet, Destination: asset.issuer, Amount: { currency: asset.currency, issuer: asset.issuer, value: M.formatQuanta(BigInt(s.burn_quanta)) } };
      set({ state: 'burn_submitting' });
      const r = await submit(tx, opts);
      if (!r.ok) { set({ state: 'burn_failed', reason: r.reason || 'burn_failed', ...(r.hash && !r.failed ? { burn_tx: 'pending:' + r.hash } : {}) }); return settlementView(store, hash); }
      const chk = X.verifyBurnReceipt(r.txr, { from: storeWallet, issuer: asset.issuer, currency: asset.currency, amountQuanta: BigInt(s.burn_quanta) });
      if (chk.status !== 'validated') { set({ state: 'burn_unverified', reason: chk.reason, burn_tx: r.hash }); return settlementView(store, hash); }
      set({ state: 'burn_validated', burn_tx: r.hash, reason: null });
      store.db.prepare('UPDATE ie_mn_receipts SET burn_validated_quanta=? WHERE hash=?').run(s.burn_quanta, hash);
      store.audit('burn_validated', { receipt: hash, tx: r.hash });
    } else if (String(s.burn_tx).startsWith('pending:')) return defer('burn_pending_validation');
    s = store.db.prepare('SELECT * FROM ie_mn_settlements WHERE receipt_hash=?').get(hash);

    let lpScaled = s.lp_received ? X.decimalToScaled(s.lp_received) : 0n;
    if (!s.deposit_tx) {
      const tx = X.buildSingleAssetDeposit({ from: storeWallet, currency: asset.currency, issuer: asset.issuer, amountQuanta: BigInt(s.lp_quanta), lpCurrency, ammAccount });
      set({ state: 'deposit_submitting' });
      const r = await submit(tx, opts);
      if (!r.ok) { set({ state: 'deposit_failed', reason: r.reason || 'deposit_failed' }); return settlementView(store, hash); }
      const chk = X.verifySingleAssetDeposit(r.txr, { from: storeWallet, currency: asset.currency, issuer: asset.issuer, amountQuanta: BigInt(s.lp_quanta), ammAccount, lpCurrency });
      if (chk.status !== 'validated') { set({ state: 'deposit_unverified', reason: chk.reason, deposit_tx: r.hash }); return settlementView(store, hash); }
      lpScaled = chk.lpReceivedScaled;
      set({ state: 'deposit_validated', deposit_tx: r.hash, lp_received: chk.lpReceived, reason: null });
      store.db.prepare('UPDATE ie_mn_receipts SET lp_received=? WHERE hash=?').run(chk.lpReceived, hash);
      store.audit('amm_deposit_validated', { receipt: hash, tx: r.hash });
    }
    s = store.db.prepare('SELECT * FROM ie_mn_settlements WHERE receipt_hash=?').get(hash);

    if (hold && !s.lock_tx && lpScaled > 0n) {
      // Hold mode: the 10% LP tokens stay in the store wallet. Nothing is sent anywhere and nothing is blackholed.
      set({ state: 'lp_held_in_store', reason: null });
      store.audit('lp_held_in_store', { receipt: hash, lp: X.scaledToDecimal(lpScaled) });
    } else if (!s.lock_tx && lpScaled > 0n) {
      const lpAmount = X.scaledToDecimal(lpScaled);
      const tx = X.buildLpLockTransfer({ from: storeWallet, locker, lpCurrency, ammAccount, lpAmount });
      set({ state: 'lock_submitting' });
      const r = await submit(tx, opts);
      if (!r.ok) { set({ state: 'lock_failed', reason: r.reason || 'lock_failed' }); return settlementView(store, hash); }
      const meta = r.txr?.meta ?? r.txr?.tx_json?.meta;
      const txv = r.txr?.tx_json ? { ...r.txr.tx_json } : { ...(r.txr || {}) };
      if (r.txr?.validated !== true || meta?.TransactionResult !== 'tesSUCCESS' || txv.TransactionType !== 'Payment' || txv.Destination !== locker) { set({ state: 'lock_unverified', reason: 'lock_not_validated', lock_tx: r.hash }); return settlementView(store, hash); }
      set({ state: 'lp_locked', lock_tx: r.hash, reason: null });
      store.db.prepare('UPDATE ie_mn_receipts SET lp_locked=? WHERE hash=?').run(lpAmount, hash);
      store.audit('lp_locked', { receipt: hash, tx: r.hash });
    }
  } catch (e) {
    set({ reason: 'settlement_error:' + (e.rpcError || e.code || 'error') });
  }
  return settlementView(store, hash);
}

// ---------- rewards ----------
function gameJobRun(runId, session, env = process.env) {
  const dir = env.INFAMOUS_ECONOMY_DIR || require('./config').DATA_DIR;
  const file = path.join(dir, 'infamous-economy.db');
  if (!fs.existsSync(file)) return null;
  let db = null;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    return db.prepare('SELECT id, session, job, state FROM ie_game_jobs WHERE id=? AND session=?').get(String(runId), String(session)) || null;
  } catch { return null; } finally { try { db?.close(); } catch {} }
}

async function execReward(store, b, { env = process.env, request = null, submitter = null, now = () => Date.now(), lookupJob = gameJobRun } = {}) {
  const player = playerOf(b);
  if (!player) return [400, { ok: false, error: 'bad_session' }];
  if (typeof b.run !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(b.run)) return [400, { ok: false, error: 'bad_run' }];
  if (typeof b.recipient !== 'string' || !ADDR.test(b.recipient)) return [400, { ok: false, error: 'bad_recipient' }];
  const cfg = mainnetConfig(env);
  const why = gateReason(store, cfg, 'rewards');
  if (why) return [409, { ok: false, suspended: true, reason: why }];
  const custody = validateCustody(cfg.wallets, { env });
  if (!custody.rewardReserve.ok) return [409, { ok: false, suspended: true, reason: 'reward_reserve_not_ready' }];
  if (legacyWallets(env).has(b.recipient) || Object.values(cfg.wallets).includes(b.recipient)) return [400, { ok: false, error: 'recipient_not_allowed' }];
  const job = lookupJob(b.run, player, env);
  if (!job || job.state !== 'completed') return [409, { ok: false, error: 'job_not_completed' }];

  const symbol = 'BURN', asset = MAINNET_ASSETS.BURN;
  const rules = { delivery: 1n * Q, salvage: 2n * Q };
  const amount = rules[job.job];
  if (!amount) return [409, { ok: false, error: 'job_not_rewardable' }];
  const perTx = envQuanta(env.INFAMOUS_ECONOMY_REWARD_MAX_PER_TX_BURN, REWARD_DEFAULTS.perTxQuanta);
  const daily = envQuanta(env.INFAMOUS_ECONOMY_REWARD_DAILY_CAP_BURN, REWARD_DEFAULTS.dailyQuanta);
  const day = new Date(now()).toISOString().slice(0, 10);
  const eventId = 'job:' + job.id;

  const booked = store.tx(() => {
    const prev = store.db.prepare('SELECT * FROM ie_mn_reward_claims WHERE event_id=?').get(eventId);
    if (prev) return { repeated: true, claim: prev };
    if (amount > perTx) return { error: 'per_tx_cap_exceeded' };
    const used = store.db.prepare("SELECT quanta FROM ie_mn_reward_claims WHERE day=? AND symbol=?").all(day, symbol).reduce((a, r) => a + BigInt(r.quanta), 0n);
    if (used + amount > daily) return { error: 'daily_cap_exceeded' };
    const rs = store.db.prepare('SELECT * FROM ie_mn_reward_reserve WHERE symbol=?').get(symbol);
    if (!rs || BigInt(rs.funded_quanta) - BigInt(rs.booked_quanta) < amount) return { error: 'reserve_exhausted_or_unfunded' };
    store.db.prepare('UPDATE ie_mn_reward_reserve SET booked_quanta=? WHERE symbol=?').run((BigInt(rs.booked_quanta) + amount).toString(), symbol);
    store.db.prepare("INSERT INTO ie_mn_reward_claims(event_id,account,symbol,quanta,state,created_ms,recipient,day) VALUES(?,?,?,?,'booked_unpaid',?,?,?)")
      .run(eventId, player, symbol, amount.toString(), now(), b.recipient, day);
    store.audit('reward_booked', { eventId, quanta: amount.toString() });
    return { claim: store.db.prepare('SELECT * FROM ie_mn_reward_claims WHERE event_id=?').get(eventId) };
  });
  const view = c => ({ eventId: c.event_id, symbol: c.symbol, amountTokens: M.formatQuanta(BigInt(c.quanta)), recipient: c.recipient, state: c.state, txHash: c.tx_hash || null });
  if (booked.error) return [409, { ok: false, error: booked.error }];
  if (booked.repeated && booked.claim.state === 'paid') return [200, { ok: true, repeated: true, paid: true, reward: view(booked.claim) }];
  if (booked.repeated && booked.claim.recipient !== b.recipient) return [409, { ok: false, error: 'reward_already_claimed' }];
  if (booked.repeated && ['submitting'].includes(booked.claim.state)) return [202, { ok: true, pending: true, reward: view(booked.claim) }];

  const reserveSeed = roleSeed(env, cfg, 'reserve');
  if (!reserveSeed.seed) return [200, { ok: true, repeated: !!booked.repeated, paid: false, reward: view(booked.claim), note: 'Booked. Payout waits for the reward reserve signer.' }];
  if (!signerStatus(env, cfg).rewardReserveSeedMatchesWallet) return [200, { ok: true, paid: false, reward: view(booked.claim), reason: 'reward_reserve_seed_address_mismatch' }];
  let rpc; try { rpc = await resolveRequest(cfg, request); } catch { return [200, { ok: true, paid: false, reward: view(booked.claim), reason: 'rpc_unavailable' }]; }
  const claimed = store.tx(() => {
    const c = store.db.prepare('SELECT state FROM ie_mn_reward_claims WHERE event_id=?').get(eventId);
    if (!['booked_unpaid', 'payout_failed'].includes(c.state)) return false;
    store.db.prepare("UPDATE ie_mn_reward_claims SET state='submitting' WHERE event_id=?").run(eventId);
    return true;
  });
  if (!claimed) return [202, { ok: true, pending: true, reward: view(store.db.prepare('SELECT * FROM ie_mn_reward_claims WHERE event_id=?').get(eventId)) }];
  let res;
  try {
    const elig = await X.checkRewardEligibility(rpc, { reserve: cfg.wallets.rewardReserve, recipient: b.recipient, issuer: asset.issuer, currency: asset.currency, amountQuanta: amount });
    if (!elig.ok) res = { ok: false, reason: elig.reasons.join('+'), failed: true };
    else {
      const tx = { TransactionType: 'Payment', Account: cfg.wallets.rewardReserve, Destination: b.recipient, Amount: { currency: asset.currency, issuer: asset.issuer, value: M.formatQuanta(amount) },
        Memos: [{ Memo: { MemoData: Buffer.from('ie-reward:' + eventId, 'utf8').toString('hex').toUpperCase() } }] };
      res = await (submitter || createRpcSubmitter({ request: rpc }))(tx, { seed: reserveSeed.seed, expectedAddress: cfg.wallets.rewardReserve });
      if (res.ok) {
        const chk = X.verifyRewardReceipt(res.txr, { reserve: cfg.wallets.rewardReserve, recipient: b.recipient, issuer: asset.issuer, currency: asset.currency, amountQuanta: amount, eventId });
        if (chk.status !== 'validated') res = { ...res, ok: false, reason: chk.reason };
      }
    }
  } catch (e) { res = { ok: false, reason: 'payout_error:' + (e.rpcError || e.code || 'error') }; }
  store.tx(() => {
    if (res.ok) {
      store.db.prepare("UPDATE ie_mn_reward_claims SET state='paid', tx_hash=?, paid_ms=? WHERE event_id=?").run(res.hash, now(), eventId);
      const rs = store.db.prepare('SELECT paid_quanta FROM ie_mn_reward_reserve WHERE symbol=?').get(symbol);
      store.db.prepare('UPDATE ie_mn_reward_reserve SET paid_quanta=? WHERE symbol=?').run((BigInt(rs.paid_quanta) + amount).toString(), symbol);
      store.audit('reward_paid', { eventId, tx: res.hash });
    } else store.db.prepare('UPDATE ie_mn_reward_claims SET state=?, tx_hash=? WHERE event_id=?').run(res.failed ? 'payout_failed' : 'payout_unconfirmed', res.hash || null, eventId);
  });
  const c = store.db.prepare('SELECT * FROM ie_mn_reward_claims WHERE event_id=?').get(eventId);
  return [res.ok ? 200 : 202, { ok: !!res.ok, paid: !!res.ok, reward: view(c), ...(res.ok ? {} : { reason: res.reason || 'payout_not_validated' }) }];
}

async function execAwards(store, b) {
  const player = playerOf(b);
  if (!player) return [400, { ok: false, error: 'bad_session' }];
  return [200, { ok: true, awards: playerAwards(store, player) }];
}

function executionSummary(cfg, readiness, env) {
  const sg = signerStatus(env, cfg);
  const settle = readiness.lpLock && sg.storeSeedMatchesWallet;
  const payout = readiness.rewards && sg.rewardReserveSeedMatchesWallet;
  return { signing: settle || payout, submission: settle || payout, autoBurn: settle, autoLpLock: settle, autoPayout: payout,
    purchasesVerifiable: readiness.purchases, signers: sg };
}

// ---------- HTTP ----------
let shared = null;
function sharedStore() {
  if (!shared) { const dir = process.env.INFAMOUS_ECONOMY_DIR || require('./config').DATA_DIR; shared = openMainnetDb(path.join(dir, 'infamous-economy-mainnet.db')); }
  return shared;
}
let cache = { at: 0, key: '', value: null };
const EXEC_ROUTES = Object.freeze({
  '/api/infamous-economy/mainnet/quote': execQuote,
  '/api/infamous-economy/mainnet/intent': execIntent,
  '/api/infamous-economy/mainnet/verify': execVerify,
  '/api/infamous-economy/mainnet/reward': execReward,
  '/api/infamous-economy/mainnet/awards': execAwards,
});
async function handleMainnet(req, res, url, { json, body = null, deps = {} }) {
  const exec = EXEC_ROUTES[url.pathname];
  if (exec) {
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'method_not_allowed' }); return true; }
    let b = {};
    try { b = body ? await body() : {}; } catch { b = {}; }
    try {
      const [code, out] = await exec(sharedStore(), b && typeof b === 'object' ? b : {}, deps);
      json(res, code, out);
    } catch (e) { json(res, 503, { ok: false, error: 'mainnet_request_failed', reason: e.rpcError || e.code || 'error' }); }
    return true;
  }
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
  ASSET_POLICY, SHARED_TREASURY, TAG_MIN, TAG_MAX, validateCustodyShared: validateCustody, custodyMode, roleSeed, verifyIntentPayment, execQuote, execIntent, execVerify, execReward, execAwards, settleObligations, createRpcSubmitter,
  createXamanPayload, signerStatus, playerAwards, sharedStore,
};
