'use strict';
// INFAMOUS economy - Gate 2: gameplay-only stores, inventory and free city jobs with SIMULATED receipts.
//
//   GET  /api/infamous-economy                 catalog, stores, jobs, synthetic reward status, gameplay session state
//   POST /api/infamous-economy/quote           {session, sku, currency}  -> simulated quote (expires)
//   POST /api/infamous-economy/simulate        {session, quote, outcome?} -> simulated receipt; grants gameplay inventory
//   POST /api/infamous-economy/jobs/start      {session, job}           -> server-timed free job run
//   POST /api/infamous-economy/jobs/complete   {session, run}           -> completion + simulated reward receipt
//
// Isolation:
//   - Off unless INFAMOUS_ECONOMY=1 (production stays off). No wallet auth, no signing, no XRPL calls, no custody.
//   - Own SQLite file DATA_DIR/infamous-economy.db with its own ie_game_* tables. Never opens data/shop.db and never
//     reads or writes Estates tables, routes or flags.
//   - The browser session id is a random gameplay handle, not an identity: nothing here grants ownership or rewards.
//   - Real BURN/FUSE token rewards are NOT available in Gate 2: the synthetic reserve is unfunded (availability zero).
//   - Browser-local City Credits are never read or imported.
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const M = require('./infamous-economy-model');

const SESSION = /^[a-f0-9]{32}$/;
const SYNTHETIC_ISSUERS = Object.freeze({ BURN: 'rSyntheticBurnIssuerXXXXXXXXXXXXXX', FUSE: 'rSyntheticFuseIssuerXXXXXXXXXXXXXX' });
const SYNTHETIC_RECEIVER = 'rSyntheticEconomyReceiverXXXXXXXXX';
// Synthetic fixture prices (XRP per whole token). Not a live price, not an oracle.
const SYNTHETIC_PRICE_XRP = Object.freeze({ BURN: '0.5', FUSE: '0.25' });
const QUOTE_TTL_MS = 120_000;
const STORES = Object.freeze([
  { id: 'weapon', label: 'Weapon shop', icon: '🔫' }, { id: 'ammo', label: 'Ammo depot', icon: '🔋' },
  { id: 'shield', label: 'Shield outfitter', icon: '🛡️' }, { id: 'armor', label: 'Armor depot', icon: '🦺' }, { id: 'grenade', label: 'Grenade supply', icon: '💣' },
  { id: 'vehicle', label: 'Vehicle showroom', icon: '🚗' }, { id: 'special', label: 'Special items', icon: '✨' },
]);
const JOB_RULES = Object.freeze({
  delivery: Object.freeze({ id: 'delivery', label: 'Parcel delivery run', detail: 'Carry a parcel across the district checkpoint.', minSeconds: 20, synthQuanta: '5' }),
  salvage:  Object.freeze({ id: 'salvage',  label: 'Salvage sweep',       detail: 'Recover marked salvage from the scrap yard.',   minSeconds: 30, synthQuanta: '10' }),
});
const STARTER_GEAR = Object.freeze([{ id: 'baton', label: 'Practice baton', free: true }]);

const SCHEMA = `
PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS ie_game_quotes(id TEXT PRIMARY KEY, session TEXT NOT NULL, sku TEXT NOT NULL, currency TEXT NOT NULL, issuer TEXT NOT NULL,
  amount_quanta TEXT NOT NULL, target_drops TEXT NOT NULL, state TEXT NOT NULL, created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_game_inventory(session TEXT NOT NULL, sku TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(session, sku));
CREATE TABLE IF NOT EXISTS ie_game_receipts(id TEXT PRIMARY KEY, session TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, body TEXT NOT NULL, created_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_game_jobs(id TEXT PRIMARY KEY, session TEXT NOT NULL, job TEXT NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL,
  started_ms INTEGER NOT NULL, completed_ms INTEGER);
`;

function enabled(env = process.env) { return env.INFAMOUS_ECONOMY === '1'; }

function createGame({ file, now = () => Date.now() } = {}) {
  if (file && file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file || ':memory:');
  db.exec(SCHEMA);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const day = () => new Date(now()).toISOString().slice(0, 10);
  const inv = (s, sku) => db.prepare('SELECT quantity FROM ie_game_inventory WHERE session=? AND sku=?').get(s, sku)?.quantity ?? 0;

  function catalog() {
    return Object.values(M.SKUS).map(s => ({
      id: s.id, store: s.store, label: s.label, kind: s.kind, units: s.units, capacity: s.capacity, tier: s.tier || (s.store === 'vehicle' ? 'vehicle' : ['cells', 'shield'].includes(s.id) ? 'everyday' : 'standard'),
      xrpEquivalent: (Number(s.targetDrops) / 1e6).toFixed(2), targetDrops: s.targetDrops.toString(),
      simulatedTokens: Object.fromEntries(Object.keys(SYNTHETIC_ISSUERS).map(c => {
        const ex = M.exactQuoteQuanta(s.targetDrops, SYNTHETIC_PRICE_XRP[c]);
        const r = ((ex.num + ex.den * 10n - 1n) / (ex.den * 10n)) * 10n;
        return [c, M.formatQuanta(r)];
      })),
    }));
  }

  function state(session) {
    const inventory = Object.fromEntries(db.prepare('SELECT sku, quantity FROM ie_game_inventory WHERE session=?').all(session).map(r => [r.sku, r.quantity]));
    const receipts = db.prepare('SELECT body FROM ie_game_receipts WHERE session=? ORDER BY created_ms DESC, rowid DESC LIMIT 20').all(session).map(r => JSON.parse(r.body));
    const t0 = now();
    db.prepare("UPDATE ie_game_quotes SET state='expired' WHERE session=? AND state IN ('open','pending') AND expires_ms<=?").run(session, t0);
    const open = db.prepare("SELECT * FROM ie_game_quotes WHERE session=? AND state IN ('open','pending') AND expires_ms>? ORDER BY created_ms DESC LIMIT 1").get(session, t0);
    const last = db.prepare('SELECT * FROM ie_game_quotes WHERE session=? ORDER BY created_ms DESC, rowid DESC LIMIT 1').get(session);
    const runs = db.prepare("SELECT id, job, started_ms FROM ie_game_jobs WHERE session=? AND state='active'").all(session)
      .map(r => ({ run: r.id, job: r.job, readyInSeconds: Math.max(0, Math.ceil((r.started_ms + JOB_RULES[r.job].minSeconds * 1000 - now()) / 1000)) }));
    const done = db.prepare("SELECT job, COUNT(*) n FROM ie_game_jobs WHERE session=? AND day=? AND state='completed' GROUP BY job").all(session, day());
    const lastQuote = last && ['declined', 'expired', 'pending', 'simulated_granted', 'testnet_granted', 'quarantined'].includes(last.state) ? { ...publicQuote(last), state: last.state } : null;
    return { inventory, receipts, openQuote: open ? publicQuote(open) : null, lastQuote, activeRuns: runs,
      jobsToday: Object.fromEntries(done.map(r => [r.job, r.n])), completedToday: done.reduce((a, r) => a + r.n, 0) };
  }
  const publicQuote = q => ({ id: q.id, sku: q.sku, label: M.SKUS[q.sku].label, currency: q.currency, issuer: q.issuer, receiver: SYNTHETIC_RECEIVER,
    amountTokens: M.formatQuanta(BigInt(q.amount_quanta)), xrpEquivalent: (Number(q.target_drops) / 1e6).toFixed(2), expiresAt: q.expires_ms,
    expiresInSeconds: Math.max(0, Math.ceil((q.expires_ms - now()) / 1000)), state: q.state, simulated: true, networkFee: 'none (simulation)', transferFee: 'none (simulation)' });

  function overview(session) {
    return { ok: true, enabled: true, gate: 2, simulated: true, realPayments: false, realRewards: false, policyVersion: M.POLICY_VERSION,
      notice: 'Gameplay simulation only. Receipts are simulated: no wallet, no token transfer, no real payment, no custody.',
      starterGear: STARTER_GEAR, stores: STORES, catalog: catalog(), currencies: Object.keys(SYNTHETIC_ISSUERS),
      syntheticPrices: SYNTHETIC_PRICE_XRP,
      jobs: Object.values(JOB_RULES).map(j => ({ ...j, free: true })),
      rewards: { available: false, syntheticReserveQuanta: '0', status: 'paused_unfunded', paidHistory: [],
        note: 'Real token rewards are not available. A reward reserve is unfunded until a later, separately approved gate.' },
      creditsNote: 'Browser-local City Credits stay a valueless practice rehearsal and are never imported here.',
      session: SESSION.test(session || '') ? state(session) : null, testnet: testnetStatus() };
  }

  function quote(b) {
    if (!SESSION.test(b.session || '')) return [400, { ok: false, error: 'bad_session' }];
    const spec = M.SKUS[b.sku]; if (!spec) return [400, { ok: false, error: 'unknown_sku' }];
    const issuer = SYNTHETIC_ISSUERS[b.currency]; if (!issuer) return [400, { ok: false, error: 'unsupported_currency' }];
    return tx(() => {
      const t = now();
      db.prepare("UPDATE ie_game_quotes SET state='expired' WHERE session=? AND state IN ('open','pending') AND expires_ms<=?").run(b.session, t);
      const have = inv(b.session, spec.id);
      const reserved = db.prepare("SELECT COUNT(*) n FROM ie_game_quotes WHERE session=? AND sku=? AND state IN ('open','pending')").get(b.session, spec.id).n * spec.units;
      if (have + reserved + spec.units > spec.capacity) return [409, { ok: false, error: spec.kind === 'permanent' ? 'already_owned_or_reserved' : 'capacity_reached' }];
      const ex = M.exactQuoteQuanta(spec.targetDrops, SYNTHETIC_PRICE_XRP[b.currency]);
      const amount = ((ex.num + ex.den * 10n - 1n) / (ex.den * 10n)) * 10n;
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO ie_game_quotes(id,session,sku,currency,issuer,amount_quanta,target_drops,state,created_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(id, b.session, spec.id, b.currency, issuer, amount.toString(), spec.targetDrops.toString(), 'open', t, t + QUOTE_TTL_MS);
      return [200, { ok: true, quote: publicQuote(db.prepare('SELECT * FROM ie_game_quotes WHERE id=?').get(id)) }];
    });
  }

  function simulate(b) {
    if (!SESSION.test(b.session || '')) return [400, { ok: false, error: 'bad_session' }];
    if (typeof b.quote !== 'string') return [400, { ok: false, error: 'bad_quote' }];
    const outcome = b.outcome ?? 'approve';
    if (!['approve', 'decline', 'pending'].includes(outcome)) return [400, { ok: false, error: 'bad_outcome' }];
    return tx(() => {
      const q = db.prepare('SELECT * FROM ie_game_quotes WHERE id=?').get(b.quote);
      if (!q || q.session !== b.session) return [404, { ok: false, error: 'unknown_quote' }];
      if (q.state === 'simulated_granted') {   // idempotent: a repeated approval returns the same receipt, never a second grant
        const r = db.prepare("SELECT body FROM ie_game_receipts WHERE ref=? AND kind='purchase'").get(q.id);
        return [200, { ok: true, repeated: true, receipt: JSON.parse(r.body), state: state(b.session) }];
      }
      if (q.state === 'pending' && outcome === 'approve') { /* a pending receipt may still resolve; approval retry is allowed below */ }
      else if (q.state !== 'open' && !(q.state === 'pending' && outcome === 'decline')) return [409, { ok: false, error: 'quote_' + q.state }];
      if (q.expires_ms <= now()) { db.prepare("UPDATE ie_game_quotes SET state='expired' WHERE id=?").run(q.id); return [409, { ok: false, error: 'quote_expired', state: state(b.session) }]; }
      if (outcome === 'decline') {
        if (q.state === 'pending') return [409, { ok: false, error: 'quote_pending', state: state(b.session) }];
        db.prepare("UPDATE ie_game_quotes SET state='declined' WHERE id=?").run(q.id); return [200, { ok: true, declined: true, state: state(b.session) }];
      }
      if (outcome === 'pending') {
        // Simulated "submitted, awaiting validated ledger" state. Nothing is granted while pending.
        db.prepare("UPDATE ie_game_quotes SET state='pending' WHERE id=?").run(q.id);
        return [202, { ok: true, pending: true, quote: publicQuote(db.prepare('SELECT * FROM ie_game_quotes WHERE id=?').get(q.id)), state: state(b.session) }];
      }
      const spec = M.SKUS[q.sku];
      if (inv(b.session, spec.id) + spec.units > spec.capacity) return [409, { ok: false, error: 'capacity_reached' }];
      db.prepare('INSERT INTO ie_game_inventory(session,sku,quantity) VALUES(?,?,?) ON CONFLICT(session,sku) DO UPDATE SET quantity=quantity+excluded.quantity').run(b.session, spec.id, spec.units);
      db.prepare("UPDATE ie_game_quotes SET state='simulated_granted' WHERE id=?").run(q.id);
      const gross = BigInt(q.amount_quanta), split = M.splitAllocation(gross);
      const receipt = { id: 'SIM-' + crypto.randomBytes(6).toString('hex').toUpperCase(), kind: 'purchase', simulated: true, status: 'simulated_granted',
        sku: spec.id, label: spec.label, units: spec.units, currency: q.currency, issuer: q.issuer, amountTokens: M.formatQuanta(gross),
        xrpEquivalent: (Number(q.target_drops) / 1e6).toFixed(2), quote: q.id,
        allocationPreview: { issuerReturn90: M.formatQuanta(split.burnQuanta), sameTokenAmm10: M.formatQuanta(split.liquidityQuanta), executed: false },
        note: 'Simulated receipt. No tokens moved, nothing was burned or deposited.', at: now() };
      db.prepare('INSERT INTO ie_game_receipts(id,session,kind,ref,body,created_ms) VALUES(?,?,?,?,?,?)').run(receipt.id, b.session, 'purchase', q.id, JSON.stringify(receipt), now());
      return [200, { ok: true, receipt, state: state(b.session) }];
    });
  }

  function jobStart(b) {
    if (!SESSION.test(b.session || '')) return [400, { ok: false, error: 'bad_session' }];
    const rule = JOB_RULES[b.job]; if (!rule) return [400, { ok: false, error: 'unknown_job' }];
    return tx(() => {
      const active = db.prepare("SELECT id FROM ie_game_jobs WHERE session=? AND job=? AND state='active'").get(b.session, rule.id);
      if (active) return [200, { ok: true, run: active.id, resumed: true, state: state(b.session) }];
      const id = crypto.randomUUID();
      db.prepare("INSERT INTO ie_game_jobs(id,session,job,day,state,started_ms) VALUES(?,?,?,?, 'active', ?)").run(id, b.session, rule.id, day(), now());
      return [200, { ok: true, run: id, minSeconds: rule.minSeconds, state: state(b.session) }];
    });
  }

  function jobComplete(b) {
    if (!SESSION.test(b.session || '')) return [400, { ok: false, error: 'bad_session' }];
    if (typeof b.run !== 'string') return [400, { ok: false, error: 'bad_run' }];
    return tx(() => {
      const r = db.prepare('SELECT * FROM ie_game_jobs WHERE id=?').get(b.run);
      if (!r || r.session !== b.session) return [404, { ok: false, error: 'unknown_run' }];
      if (r.state === 'completed') {
        const prev = db.prepare("SELECT body FROM ie_game_receipts WHERE ref=? AND kind='job'").get(r.id);
        return [200, { ok: true, repeated: true, receipt: JSON.parse(prev.body), state: state(b.session) }];
      }
      const rule = JOB_RULES[r.job], elapsed = now() - r.started_ms;
      if (elapsed < rule.minSeconds * 1000) return [409, { ok: false, error: 'job_not_finished', readyInSeconds: Math.ceil((rule.minSeconds * 1000 - elapsed) / 1000) }];
      db.prepare("UPDATE ie_game_jobs SET state='completed', completed_ms=?, day=? WHERE id=?").run(now(), day(), r.id);
      const receipt = { id: 'JOB-' + crypto.randomBytes(6).toString('hex').toUpperCase(), kind: 'job', simulated: true, status: 'completed_free_job',
        job: rule.id, label: rule.label, syntheticRewardQuanta: rule.synthQuanta, rewardPaid: false, rewardStatus: 'reserve_paused_unfunded',
        note: 'Free city job completed. Synthetic reward units are recorded for review only; no tokens are paid in this gate.', at: now() };
      db.prepare('INSERT INTO ie_game_receipts(id,session,kind,ref,body,created_ms) VALUES(?,?,?,?,?,?)').run(receipt.id, b.session, 'job', r.id, JSON.stringify(receipt), now());
      // Hourly skill leaderboard: server-verified job completion earns points (best effort; never affects the job result).
      try { const LB = require('./infamous-hourly-leaderboard'); const ls = LB.gameplayStore(); if (ls) LB.recordJobCompleted(ls, { session: b.session, run: r.id, at: now() }); } catch {}
      return [200, { ok: true, receipt, state: state(b.session) }];
    });
  }

  return { db, overview, quote, simulate, jobStart, jobComplete, state, close: () => db.close() };
}

let shared = null;
function game() {
  if (!shared) {
    const dir = process.env.INFAMOUS_ECONOMY_DIR || require('./config').DATA_DIR;
    shared = createGame({ file: path.join(dir, 'infamous-economy.db') });
  }
  return shared;
}

// Gate 3 hook: optional XRPL Testnet status. Read-only; loaded lazily and only reports configuration.
// Testnet mode needs INFAMOUS_ECONOMY=1 + INFAMOUS_ECONOMY_TESTNET=1 + an allowlisted Testnet RPC. Otherwise simulated Gate 2.
function testnetStatus(env = process.env) {
  try { const c = require('./infamous-economy-xrpl').testnetConfig(env); return { enabled: c.enabled, mode: c.enabled ? 'xrpl_testnet' : 'simulated', reasons: c.reasons, allowlistConfigured: !!c.allowlist }; }
  catch { return { enabled: false, mode: 'simulated', reasons: ['adapter_unavailable'], allowlistConfigured: false }; }
}

async function handle(req, res, url, { json, gate, ip, body }) {
  if (!enabled()) { json(res, 404, { ok: false, error: 'infamous_economy_disabled' }); return true; }
  // Gate 4: read-only mainnet readiness / kill-switch / eligibility / reconciliation status.
  if (url.pathname === '/api/infamous-economy/mainnet') return require('./infamous-economy-mainnet').handleMainnet(req, res, url, { json });
  // Gate 4B: gated mainnet execution routes (quote / intent / verify / reward / awards). All OFF unless their opt-in flags are set.
  // Hourly BURN skill leaderboard: read-only GET .../leaderboard; POST .../leaderboard/link binds a gameplay session to the signed-in wallet.
  if (url.pathname === '/api/infamous-economy/mainnet/leaderboard' || url.pathname === '/api/infamous-economy/mainnet/leaderboard/link') {
    if (req.method === 'POST' && gate('ie-mn-ip:' + ip, 30, 60e3)) { json(res, 429, { ok: false, error: 'slow_down' }); return true; }
    return require('./infamous-hourly-leaderboard').handleLeaderboard(req, res, url, { json, body });
  }
  if (url.pathname.startsWith('/api/infamous-economy/mainnet/')) {
    if (req.method === 'POST' && gate('ie-mn-ip:' + ip, 30, 60e3)) { json(res, 429, { ok: false, error: 'slow_down' }); return true; }
    return require('./infamous-economy-mainnet').handleMainnet(req, res, url, { json, body });
  }
  if (url.pathname === '/api/infamous-economy/testnet' && req.method === 'GET') {
    const t = testnetStatus();
    json(res, 200, { ok: true, gate: 3, testnet: t, realPayments: false, note: 'Testnet adapter status only. No signing, no submission, no mainnet.' });
    return true;
  }
  if (gate('ie-ip:' + ip, 90, 60e3)) { json(res, 429, { ok: false, error: 'slow_down' }); return true; }
  const p = url.pathname, G = game();
  if (p === '/api/infamous-economy' && req.method === 'GET') { json(res, 200, G.overview(url.searchParams.get('session') || '')); return true; }
  if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'method_not_allowed' }); return true; }
  const b = await body();
  const route = { '/api/infamous-economy/quote': G.quote, '/api/infamous-economy/simulate': G.simulate,
    '/api/infamous-economy/jobs/start': G.jobStart, '/api/infamous-economy/jobs/complete': G.jobComplete }[p];
  if (!route) { json(res, 404, { ok: false, error: 'not_found' }); return true; }
  const [code, out] = route(b && typeof b === 'object' ? b : {});
  json(res, code, out);
  return true;
}

module.exports = { enabled, createGame, handle, testnetStatus, STORES, JOB_RULES, SYNTHETIC_ISSUERS, QUOTE_TTL_MS };
