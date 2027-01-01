'use strict';
// INFAMOUS hourly BURN skill leaderboard (1-year / 8,760-hour fixed budget, top-3 split 60/25/15).
//
// Skill-based competition only: points come from server-verified INFAMOUS play (city jobs, wanted-heat survival, combat
// takedowns against unique opponents, and the rotating hourly Hot Zone). No entry fee, no purchase, no chance element.
//
// Safety:
//   - Live payouts are OFF by default. Nothing in this module signs, submits or books a transaction. Hour finalization only
//     RECORDS the podium and its would-be allocation in ie_mn_lb_podiums; payment stays a separate, later, approved step.
//   - While INFAMOUS_ECONOMY_REWARDS_ENABLED is off, the reserve is unfunded, or the kill switch is engaged, the hourly pot is
//     reported as 0 / paused.
//   - Own tables (ie_mn_lb_*) inside the existing Gate 4 mainnet SQLite file. Never opens data/shop.db or Estates tables.
//   - Amounts are integer BigInt quanta (10^-6 BURN).
//   - Scoring subjects are server-side: the signed-in XRPL wallet for city play, or the gameplay session for jobs until that
//     session is linked to a wallet through a verified sign-in token (POST .../leaderboard/link).

const crypto = require('crypto');
const M = require('./infamous-economy-model');

const HOUR_MS = 3_600_000;
const PROGRAM_HOURS = 8760;                       // 365 days x 24 hours
const SPLIT_PCT = Object.freeze([60, 25, 15]);
const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const SESSION_RE = /^[a-f0-9]{32}$/;

const POINTS = Object.freeze({ job: 100, heatMinutePerLevel: 10, takedown: 60, hotZoneBonusPct: 50 });
// Diminishing returns for the n-th scoring interaction with the same opponent (wallet or shared IP) in the same hour.
const REPEAT_FACTORS = Object.freeze([1, 0.5, 0.25, 0]);
const ANTIBOT = Object.freeze({
  maxFootSpeed: 16,            // m/s; server run speed is 11 m/s, driving up to ~65 m/s
  maxDriveSpeed: 80,
  minSamplesForTiming: 12,
  roboticCv: 0.04,             // coefficient of variation of input intervals below this = fixed-interval (robotic)
  clusterWalletsPerIp: 3,      // >= 3 scoring wallets behind one IP in an hour
  trustlineTtlMs: 10 * 60_000,
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS ie_mn_lb_config(id INTEGER PRIMARY KEY CHECK(id=1), start_ms INTEGER, budget_quanta TEXT);
CREATE TABLE IF NOT EXISTS ie_mn_lb_links(session TEXT PRIMARY KEY, wallet TEXT NOT NULL, linked_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_mn_lb_events(id INTEGER PRIMARY KEY AUTOINCREMENT, hour INTEGER NOT NULL, subject TEXT NOT NULL,
  kind TEXT NOT NULL, ref TEXT, points INTEGER NOT NULL, hot INTEGER NOT NULL DEFAULT 0, opponent TEXT, opp_ip_hash TEXT,
  x REAL, z REAL, at_ms INTEGER NOT NULL, UNIQUE(kind, ref));
CREATE INDEX IF NOT EXISTS ie_mn_lb_events_hour ON ie_mn_lb_events(hour, subject);
CREATE TABLE IF NOT EXISTS ie_mn_lb_flags(hour INTEGER NOT NULL, subject TEXT NOT NULL, flag TEXT NOT NULL, at_ms INTEGER NOT NULL,
  PRIMARY KEY(hour, subject, flag));
CREATE TABLE IF NOT EXISTS ie_mn_lb_hours(hour INTEGER PRIMARY KEY, pot_quanta TEXT NOT NULL, allocated_quanta TEXT NOT NULL,
  rolled_back_quanta TEXT NOT NULL, qualified INTEGER NOT NULL, rewards_live INTEGER NOT NULL, finalized_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ie_mn_lb_podiums(hour INTEGER NOT NULL, place INTEGER NOT NULL, subject TEXT NOT NULL, wallet TEXT,
  points INTEGER NOT NULL, share_quanta TEXT NOT NULL, state TEXT NOT NULL, flags TEXT NOT NULL DEFAULT '[]', day TEXT NOT NULL,
  PRIMARY KEY(hour, place));
CREATE INDEX IF NOT EXISTS ie_mn_lb_podiums_wallet_day ON ie_mn_lb_podiums(wallet, day);
`;

const hourOf = ms => Math.floor(ms / HOUR_MS);
const dayOf = hour => new Date(hour * HOUR_MS).toISOString().slice(0, 10);
const ipHash = ip => ip ? crypto.createHash('sha256').update('ie-lb-ip:' + String(ip)).digest('hex').slice(0, 24) : null;
const shortWallet = w => (w && ADDR.test(w) ? w.slice(0, 5) + '\u2026' + w.slice(-4) : null);

function migrate(store) {
  if (!store.__lbMigrated) {
    store.db.exec(SCHEMA);
    store.db.prepare('INSERT OR IGNORE INTO ie_mn_lb_config(id, start_ms, budget_quanta) VALUES(1, NULL, NULL)').run();
    store.__lbMigrated = true;
  }
  return store;
}

// ---------- pure math ----------
// Fixed hourly pot = budget / 8,760 (floored to whole quanta). The remainder (< 8,760 quanta) stays in the reserve.
function hourlyPotQuanta(budgetQuanta) {
  const b = BigInt(budgetQuanta || 0);
  return b > 0n ? b / BigInt(PROGRAM_HOURS) : 0n;
}
// 60 / 25 / 15 of the pot; rounding dust stays in the reserve.
function splitPot(pot) {
  pot = BigInt(pot || 0);
  const shares = SPLIT_PCT.map(p => pot * BigInt(p) / 100n);
  return { shares, dust: pot - shares.reduce((a, s) => a + s, 0n) };
}
// Award the top `qualified` places; every unclaimed slice (and dust) rolls back into the reserve.
function allocateHour(pot, qualified) {
  pot = BigInt(pot || 0);
  const { shares, dust } = splitPot(pot);
  const n = Math.max(0, Math.min(3, qualified | 0));
  const awarded = shares.slice(0, n);
  const allocated = awarded.reduce((a, s) => a + s, 0n);
  return { shares, awarded, allocated, rolledBack: pot - allocated, dust };
}
function repeatFactor(priorCount) { return REPEAT_FACTORS[Math.min(Math.max(0, priorCount | 0), REPEAT_FACTORS.length - 1)]; }

// Deterministic rotating Hot Zone: same zone for everyone within a UTC hour, changes every hour.
function hotZoneForHour(hour, zones) {
  if (!zones || !zones.length) return null;
  const h = crypto.createHash('sha256').update('infamous-hot-zone:' + hour).digest();
  return zones[h.readUInt32BE(0) % zones.length];
}
function defaultZones() {
  try {
    const d = require('./city-blockers').layout()?.districts;
    if (Array.isArray(d) && d.length) return d.map(z => ({ id: String(z.id), x: z.x, z: z.z, r: z.r }));
  } catch {}
  return ['BURN', 'XRPyro', 'IMM', 'IMG', 'RLUSD', '666', 'VEGAS', 'RACC'].map(id => ({ id }));
}
function inZone(zone, x, z) {
  if (!zone || !Number.isFinite(zone.x) || !Number.isFinite(x) || !Number.isFinite(z)) return false;
  return (x - zone.x) ** 2 + (z - zone.z) ** 2 <= (zone.r || 60) ** 2;
}

// ---------- anti-bot heuristics (pure) ----------
// samples: [{x, z, at, driving}] in time order.
function impossibleSpeed(samples) {
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i], dt = (b.at - a.at) / 1000;
    if (dt <= 0) continue;
    const v = Math.hypot(b.x - a.x, b.z - a.z) / dt;
    if (v > (b.driving || a.driving ? ANTIBOT.maxDriveSpeed : ANTIBOT.maxFootSpeed)) return true;
  }
  return false;
}
// intervals: ms between consecutive inputs. Fixed-interval / zero-entropy timing is robotic.
function roboticTiming(intervals) {
  const xs = (intervals || []).filter(v => Number.isFinite(v) && v > 0);
  if (xs.length < ANTIBOT.minSamplesForTiming) return false;
  const mean = xs.reduce((a, v) => a + v, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, v) => a + (v - mean) ** 2, 0) / xs.length);
  const distinct = new Set(xs.map(v => Math.round(v / 5))).size;
  return (mean > 0 && sd / mean < ANTIBOT.roboticCv) || distinct <= 2;
}

// ---------- config / reserve ----------
function reserveBudget(store, env = process.env) {
  migrate(store);
  const c = store.db.prepare('SELECT * FROM ie_mn_lb_config WHERE id=1').get();
  if (c?.budget_quanta != null) return BigInt(c.budget_quanta);
  if (env.INFAMOUS_ECONOMY_HOURLY_BUDGET_BURN) { try { return M.normalizeTokenAmount(String(env.INFAMOUS_ECONOMY_HOURLY_BUDGET_BURN)); } catch {} }
  const rs = store.db.prepare("SELECT funded_quanta, booked_quanta FROM ie_mn_reward_reserve WHERE symbol='BURN'").get();
  if (!rs) return 0n;
  const avail = BigInt(rs.funded_quanta) - BigInt(rs.booked_quanta);
  return avail > 0n ? avail : 0n;
}
// Operator-only (no HTTP route): set the 1-year budget and program start.
function configureProgram(store, { budgetQuanta = undefined, startMs = undefined } = {}) {
  migrate(store);
  if (budgetQuanta !== undefined) store.db.prepare('UPDATE ie_mn_lb_config SET budget_quanta=? WHERE id=1').run(budgetQuanta == null ? null : BigInt(budgetQuanta).toString());
  if (startMs !== undefined) store.db.prepare('UPDATE ie_mn_lb_config SET start_ms=? WHERE id=1').run(startMs == null ? null : hourOf(startMs) * HOUR_MS);
  store.audit('hourly_leaderboard_configured', { budgetQuanta: budgetQuanta == null ? null : String(budgetQuanta), startMs: startMs ?? null });
  return store.db.prepare('SELECT * FROM ie_mn_lb_config WHERE id=1').get();
}
function programWindow(store, hour) {
  migrate(store);
  const c = store.db.prepare('SELECT start_ms FROM ie_mn_lb_config WHERE id=1').get();
  if (c?.start_ms == null) return { started: false, active: false, index: null };
  const start = hourOf(c.start_ms), index = hour - start;
  return { started: true, active: index >= 0 && index < PROGRAM_HOURS, index, startHour: start, endsHour: start + PROGRAM_HOURS };
}

// ---------- subjects ----------
function subjectForSession(store, session) {
  if (!SESSION_RE.test(session || '')) return null;
  migrate(store);
  const l = store.db.prepare('SELECT wallet FROM ie_mn_lb_links WHERE session=?').get(session);
  return l ? l.wallet : 'session:' + session;
}
function linkSession(store, { session, wallet }, now = Date.now()) {
  migrate(store);
  if (!SESSION_RE.test(session || '')) return { ok: false, error: 'bad_session' };
  if (!ADDR.test(wallet || '')) return { ok: false, error: 'wallet_sign_in_required' };
  return store.tx(() => {
    const prev = 'session:' + session;
    // Carry over points this session already earned before linking.
    store.db.prepare('UPDATE OR IGNORE ie_mn_lb_events SET subject=? WHERE subject=?').run(wallet, prev);
    store.db.prepare('UPDATE OR IGNORE ie_mn_lb_flags SET subject=? WHERE subject=?').run(wallet, prev);
    store.db.prepare('INSERT INTO ie_mn_lb_links(session, wallet, linked_ms) VALUES(?,?,?) ON CONFLICT(session) DO UPDATE SET wallet=excluded.wallet, linked_ms=excluded.linked_ms').run(session, wallet, now);
    return { ok: true, wallet: shortWallet(wallet) };
  });
}

// ---------- event recording (server-verified callers only) ----------
function noteIp(store, hour, subject, ip, at) {
  store.db.prepare('INSERT OR IGNORE INTO ie_mn_lb_flags(hour, subject, flag, at_ms) VALUES(?,?,?,?)').run(hour, subject, 'ip:' + ipHash(ip), at);
}
function recordEvent(store, { subject, kind, ref = null, basePoints, opponent = null, opponentIp = null, ip = null, x = null, z = null, at = Date.now(), zones = null }) {
  migrate(store);
  if (!subject) return { ok: false, reason: 'no_subject' };
  const hour = hourOf(at);
  if (store.db.prepare('SELECT 1 FROM ie_mn_lb_hours WHERE hour=?').get(hour)) return { ok: false, reason: 'hour_finalized' };
  if (ref != null && store.db.prepare('SELECT 1 FROM ie_mn_lb_events WHERE kind=? AND ref=?').get(kind, String(ref))) return { ok: false, reason: 'duplicate' };
  let pts = basePoints;
  if (kind === 'takedown') {
    const byOpp = opponent ? store.db.prepare("SELECT COUNT(*) n FROM ie_mn_lb_events WHERE hour=? AND subject=? AND kind='takedown' AND opponent=?").get(hour, subject, opponent).n : 0;
    const oih = ipHash(opponentIp);
    const byIp = oih ? store.db.prepare("SELECT COUNT(*) n FROM ie_mn_lb_events WHERE hour=? AND subject=? AND kind='takedown' AND opp_ip_hash=?").get(hour, subject, oih).n : 0;
    pts = Math.round(basePoints * repeatFactor(Math.max(byOpp, byIp)));
  }
  const zone = hotZoneForHour(hour, zones || defaultZones());
  const hot = inZone(zone, x, z);
  if (hot) pts = Math.round(pts * (100 + POINTS.hotZoneBonusPct) / 100);
  store.db.prepare('INSERT INTO ie_mn_lb_events(hour, subject, kind, ref, points, hot, opponent, opp_ip_hash, x, z, at_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(hour, subject, kind, ref == null ? null : String(ref), pts, hot ? 1 : 0, opponent, ipHash(opponentIp), x, z, at);
  if (ip) noteIp(store, hour, subject, ip, at);
  return { ok: true, points: pts, hot, hour };
}
function addFlag(store, { subject, flag, at = Date.now() }) {
  migrate(store);
  if (!subject || !flag) return false;
  store.db.prepare('INSERT OR IGNORE INTO ie_mn_lb_flags(hour, subject, flag, at_ms) VALUES(?,?,?,?)').run(hourOf(at), subject, String(flag).slice(0, 40), at);
  return true;
}

// In-memory trackers for movement / input timing (per process). Flags persist in ie_mn_lb_flags.
const tracks = new Map();
function track(subject) { let t = tracks.get(subject); if (!t) { t = { samples: [], lastInput: null, intervals: [], lastHeat: -Infinity }; tracks.set(subject, t); } return t; }
function observeMotion(store, { subject, x, z, driving = false, at = Date.now() }) {
  if (!subject || !Number.isFinite(x) || !Number.isFinite(z)) return;
  const t = track(subject);
  const prev = t.samples[t.samples.length - 1];
  t.samples.push({ x, z, at, driving }); if (t.samples.length > 8) t.samples.shift();
  if (prev && impossibleSpeed([prev, { x, z, at, driving }])) addFlag(store, { subject, flag: 'impossible_speed', at });
}
function observeInput(store, { subject, at = Date.now() }) {
  if (!subject) return;
  const t = track(subject);
  if (t.lastInput != null && at > t.lastInput) { t.intervals.push(at - t.lastInput); if (t.intervals.length > 40) t.intervals.shift(); }
  t.lastInput = at;
  if (roboticTiming(t.intervals)) addFlag(store, { subject, flag: 'robotic_timing', at });
}

// Server gameplay hooks.
function recordJobCompleted(store, { session, run, at = Date.now() }) {
  return recordEvent(store, { subject: subjectForSession(store, session), kind: 'job', ref: 'job:' + run, basePoints: POINTS.job, at });
}
function recordTakedown(store, { attacker, victim, attackerIp, victimIp, x, z, at = Date.now() }) {
  if (!attacker || !victim || attacker === victim) return { ok: false, reason: 'invalid_takedown' };
  return recordEvent(store, { subject: attacker, kind: 'takedown', basePoints: POINTS.takedown, opponent: victim, opponentIp: victimIp, ip: attackerIp, x, z, at });
}
function recordHeatSurvival(store, { subject, heat = 1, x, z, ip, at = Date.now() }) {
  migrate(store);
  if (!subject) return { ok: false, reason: 'no_subject' };
  // At most one survival credit per player per minute.
  const ref = 'heat:' + subject + ':' + Math.floor(at / 60_000);
  return recordEvent(store, { subject, kind: 'heat', ref, basePoints: POINTS.heatMinutePerLevel * Math.max(1, Math.min(5, heat | 0)), ip, x, z, at });
}

// ---------- standings ----------
function standings(store, hour) {
  migrate(store);
  const rows = store.db.prepare('SELECT subject, SUM(points) points, MAX(at_ms) last FROM ie_mn_lb_events WHERE hour=? GROUP BY subject HAVING SUM(points) > 0').all(hour);
  rows.sort((a, b) => b.points - a.points || a.last - b.last || (a.subject < b.subject ? -1 : 1));
  return rows;
}
function flagsOf(store, hour, subject) {
  return store.db.prepare("SELECT flag FROM ie_mn_lb_flags WHERE hour=? AND subject=? AND flag NOT LIKE 'ip:%'").all(hour, subject).map(r => r.flag);
}
function ipsOf(store, hour, subject) {
  return store.db.prepare("SELECT flag FROM ie_mn_lb_flags WHERE hour=? AND subject=? AND flag LIKE 'ip:%'").all(hour, subject).map(r => r.flag.slice(3));
}
function clusterFlags(store, hour) {
  const rows = store.db.prepare("SELECT subject, flag FROM ie_mn_lb_flags WHERE hour=? AND flag LIKE 'ip:%'").all(hour);
  const byIp = new Map();
  for (const r of rows) { const ip = r.flag.slice(3); if (!byIp.has(ip)) byIp.set(ip, new Set()); byIp.get(ip).add(r.subject); }
  const out = new Set();
  for (const set of byIp.values()) if (set.size >= ANTIBOT.clusterWalletsPerIp) for (const s of set) out.add(s);
  return out;
}
const walletOf = subject => (ADDR.test(subject) ? subject : null);
function podiumsToday(store, wallet, day) {
  if (!wallet) return 0;
  return store.db.prepare('SELECT COUNT(*) n FROM ie_mn_lb_podiums WHERE wallet=? AND day=?').get(wallet, day).n;
}

// trustline: async (wallet) => boolean. Cached.
const tlCache = new Map();
async function trustlineOk(wallet, trustline, now) {
  if (!wallet) return false;
  const c = tlCache.get(wallet);
  if (c && now - c.at < ANTIBOT.trustlineTtlMs) return c.ok;
  let ok = false;
  try { ok = !!(await trustline(wallet)); } catch { ok = false; }
  tlCache.set(wallet, { ok, at: now });
  return ok;
}
// Read-only mainnet account_lines check for an active (unfrozen) BURN trustline.
function mainnetTrustlineChecker(request) {
  const B = require('./infamous-economy-mainnet').MAINNET_ASSETS.BURN;
  return async wallet => {
    const r = await request('account_lines', { account: wallet, peer: B.issuer, ledger_index: 'validated' });
    return (r.lines || []).some(l => l.currency === B.currency && !l.freeze && !l.freeze_peer);
  };
}

function dailyCap(env) { const n = parseInt(env.INFAMOUS_ECONOMY_HOURLY_DAILY_PODIUM_CAP || '', 10); return Number.isInteger(n) && n > 0 ? n : 4; }

// Pick the qualified top 3 for an hour.
async function qualifiedTop3(store, hour, { trustline, env = process.env, now = Date.now() } = {}) {
  const rows = standings(store, hour);
  const clustered = clusterFlags(store, hour);
  const day = dayOf(hour), cap = dailyCap(env);
  const qualified = [], skipped = [];
  for (const r of rows) {
    if (qualified.length >= 3) break;
    const wallet = walletOf(r.subject);
    if (!wallet) { skipped.push({ subject: r.subject, reason: 'no_connected_wallet' }); continue; }
    if (!(await trustlineOk(wallet, trustline || (async () => false), now))) { skipped.push({ subject: r.subject, reason: 'no_burn_trustline' }); continue; }
    if (podiumsToday(store, wallet, day) >= cap) { skipped.push({ subject: r.subject, reason: 'daily_podium_cap' }); continue; }
    const flags = flagsOf(store, hour, r.subject);
    if (clustered.has(r.subject)) flags.push('ip_wallet_cluster');
    qualified.push({ subject: r.subject, wallet, points: r.points, flags });
  }
  return { qualified, skipped };
}

function rewardsLive(store, env, MN) {
  const cfg = MN.mainnetConfig(env);
  if (!cfg.flags.rewards) return { live: false, reason: 'rewards_disabled' };
  if (MN.killState(store, cfg).engaged) return { live: false, reason: 'kill_switch' };
  if (reserveBudget(store, env) <= 0n) return { live: false, reason: 'reserve_unfunded' };
  if (!programWindow(store, hourOf(store.now())).started) return { live: false, reason: 'program_not_started' };
  return { live: true, reason: null };
}

// Finalize one finished hour: record podium + allocation. Never pays, never books, never submits.
async function finalizeHour(store, hour, { env = process.env, trustline, now = Date.now(), MN = require('./infamous-economy-mainnet') } = {}) {
  migrate(store);
  const done = store.db.prepare('SELECT * FROM ie_mn_lb_hours WHERE hour=?').get(hour);
  if (done) return { repeated: true, ...done };
  const live = rewardsLive(store, env, MN);
  const win = programWindow(store, hour);
  const pot = live.live && win.active ? hourlyPotQuanta(reserveBudget(store, env)) : 0n;
  const { qualified } = await qualifiedTop3(store, hour, { trustline, env, now });
  const alloc = allocateHour(pot, qualified.length);
  store.tx(() => {
    if (store.db.prepare('SELECT 1 FROM ie_mn_lb_hours WHERE hour=?').get(hour)) return;
    store.db.prepare('INSERT INTO ie_mn_lb_hours(hour, pot_quanta, allocated_quanta, rolled_back_quanta, qualified, rewards_live, finalized_ms) VALUES(?,?,?,?,?,?,?)')
      .run(hour, pot.toString(), alloc.allocated.toString(), alloc.rolledBack.toString(), qualified.length, live.live ? 1 : 0, now);
    qualified.forEach((q, i) => {
      const held = q.flags.length > 0;
      const state = held ? 'held_for_review' : !live.live ? 'recorded_rewards_paused' : 'recorded_unpaid';
      store.db.prepare('INSERT INTO ie_mn_lb_podiums(hour, place, subject, wallet, points, share_quanta, state, flags, day) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(hour, i + 1, q.subject, q.wallet, q.points, alloc.awarded[i].toString(), state, JSON.stringify(q.flags), dayOf(hour));
    });
    store.audit('hourly_leaderboard_finalized', { hour, pot: pot.toString(), allocated: alloc.allocated.toString(), rolledBack: alloc.rolledBack.toString(), qualified: qualified.length });
  });
  return store.db.prepare('SELECT * FROM ie_mn_lb_hours WHERE hour=?').get(hour);
}

// Finalize finished hours that have events and are not yet finalized (bounded).
async function finalizeDue(store, now, opts = {}) {
  migrate(store);
  const cur = hourOf(now);
  const hours = store.db.prepare('SELECT DISTINCT e.hour FROM ie_mn_lb_events e LEFT JOIN ie_mn_lb_hours h ON h.hour=e.hour WHERE e.hour < ? AND h.hour IS NULL ORDER BY e.hour LIMIT 72').all(cur);
  for (const { hour } of hours) await finalizeHour(store, hour, { ...opts, now });
  return hours.length;
}

const fmt = q => M.formatQuanta(BigInt(q || 0));

async function leaderboardView(store, { env = process.env, trustline, now = Date.now(), zones = null, history = 24 } = {}) {
  const MN = require('./infamous-economy-mainnet');
  migrate(store);
  await finalizeDue(store, now, { env, trustline });
  const hour = hourOf(now), start = hour * HOUR_MS, end = start + HOUR_MS;
  const live = rewardsLive(store, env, MN), win = programWindow(store, hour);
  const budget = reserveBudget(store, env);
  const pot = live.live && win.active ? hourlyPotQuanta(budget) : 0n;
  const zone = hotZoneForHour(hour, zones || defaultZones());
  const rows = standings(store, hour);
  const clustered = clusterFlags(store, hour);
  const top = rows.slice(0, 10).map((r, i) => {
    const flags = flagsOf(store, hour, r.subject); if (clustered.has(r.subject)) flags.push('ip_wallet_cluster');
    const w = walletOf(r.subject);
    return { rank: i + 1, player: w ? shortWallet(w) : 'Guest (wallet not linked)', walletLinked: !!w, points: r.points, underReview: flags.length > 0 };
  });
  const past = store.db.prepare('SELECT * FROM ie_mn_lb_hours ORDER BY hour DESC LIMIT ?').all(history).map(h => ({
    hourStartUtc: new Date(h.hour * HOUR_MS).toISOString(), potBurn: fmt(h.pot_quanta), allocatedBurn: fmt(h.allocated_quanta), rolledBackBurn: fmt(h.rolled_back_quanta),
    podium: store.db.prepare('SELECT * FROM ie_mn_lb_podiums WHERE hour=? ORDER BY place').all(h.hour).map(p => ({ place: p.place, player: shortWallet(p.wallet), points: p.points, shareBurn: fmt(p.share_quanta), state: p.state })),
  }));
  return {
    ok: true, readOnly: true, kind: 'skill_leaderboard',
    hour: { startUtc: new Date(start).toISOString(), endsUtc: new Date(end).toISOString(), secondsRemaining: Math.max(0, Math.ceil((end - now) / 1000)) },
    hotZone: zone ? { id: zone.id, bonusPct: POINTS.hotZoneBonusPct } : null,
    rewards: { live: live.live, paused: !live.live, reason: live.reason, badge: live.live ? null : 'Rewards paused until funded' },
    program: { hours: PROGRAM_HOURS, started: win.started, active: win.active, hourIndex: win.index, budgetBurn: fmt(budget), splitPct: SPLIT_PCT },
    hourlyPotBurn: fmt(pot),
    projectedSharesBurn: splitPot(pot).shares.map(fmt),
    top,
    history: past,
    rules: 'Skill-based hourly contest: points from completed city jobs, wanted-heat survival, takedowns of unique opponents and the hourly Hot Zone. Top 3 split the hourly pot 60/25/15; unclaimed slices stay in the reserve. Podium places need a connected XRPL wallet with a BURN trustline.',
    payouts: 'none: this endpoint never pays, books or submits anything',
  };
}

// ---------- HTTP ----------
async function handleLeaderboard(req, res, url, { json, body = null, deps = {} }) {
  const MN = require('./infamous-economy-mainnet');
  const store = deps.store || MN.sharedStore();
  const env = deps.env || process.env;
  const now = deps.now ? deps.now() : Date.now();
  if (url.pathname === '/api/infamous-economy/mainnet/leaderboard') {
    if (req.method !== 'GET') { json(res, 405, { ok: false, error: 'method_not_allowed' }); return true; }
    let trustline = deps.trustline;
    if (!trustline) {
      try { const cfg = MN.mainnetConfig(env); trustline = mainnetTrustlineChecker(deps.request || MN.createMainnetRpc({ url: cfg.rpc })); } catch { trustline = async () => false; }
    }
    try { json(res, 200, await leaderboardView(store, { env, trustline, now })); }
    catch { json(res, 503, { ok: false, error: 'leaderboard_unavailable' }); }
    return true;
  }
  if (url.pathname === '/api/infamous-economy/mainnet/leaderboard/link') {
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'method_not_allowed' }); return true; }
    let b = {}; try { b = body ? await body() : {}; } catch { b = {}; }
    const check = deps.checkToken || (t => require('./payments').checkToken(t));
    const tok = String(req.headers?.authorization || '').replace(/^Bearer /, '');
    const who = tok ? check(tok) : null;
    if (!who || !ADDR.test(who.acct || '')) { json(res, 401, { ok: false, error: 'wallet_sign_in_required' }); return true; }
    const r = linkSession(store, { session: b?.session, wallet: who.acct }, now);
    json(res, r.ok ? 200 : 400, r);
    return true;
  }
  return false;
}

// Best-effort gameplay hook entry: opens the shared mainnet DB only when the INFAMOUS economy is enabled.
function gameplayStore(env = process.env) {
  if (env.INFAMOUS_ECONOMY !== '1') return null;
  try { return require('./infamous-economy-mainnet').sharedStore(); } catch { return null; }
}

module.exports = {
  HOUR_MS, PROGRAM_HOURS, SPLIT_PCT, POINTS, REPEAT_FACTORS, ANTIBOT,
  hourOf, hourlyPotQuanta, splitPot, allocateHour, repeatFactor, hotZoneForHour, defaultZones, inZone,
  impossibleSpeed, roboticTiming, migrate, reserveBudget, configureProgram, programWindow,
  subjectForSession, linkSession, recordEvent, addFlag, observeMotion, observeInput,
  recordJobCompleted, recordTakedown, recordHeatSurvival, standings, qualifiedTop3, finalizeHour, finalizeDue,
  leaderboardView, handleLeaderboard, mainnetTrustlineChecker, rewardsLive, gameplayStore, _tracks: tracks, _tlCache: tlCache,
};
