// Wallet-bound cloud progress (Dec 7, 2026, hark/progress-sync; Derrik asked): Chicken Run / Roost training, Space
// (Space War + Orbital Frontier local saves) and the Undercroft RPG follow the signed-in wallet across devices.
// One blob per (wallet, game) in DATA_DIR/account-sync.db; nothing is held in RAM beyond sqlite's 256 KB page cache.
// The blob is a map of the game's own localStorage keys → their string values (whitelisted per game, size-capped).
// Last write wins with a version guard: a write must name the version it was based on, else 409 + the current copy.
// The previous copy is kept (one level) as a safety net.
// Money: these saves are browser-local game progress with NO real-money value and NO server module reads them
// (test/progress-sync.test.js greps for that). On top of that, in-game currency fields are clamped on write
// (absolute cap + a per-hour growth allowance since the last stored copy), so a synced blob can't be used to
// inflate a balance on another device. Server-authoritative economies (shop, Estates, GoF credits, jetpacks…) are untouched.
// Routes: GET /api/progress?games=a,b  ·  POST /api/progress {game, baseV, data[, token]} (token in body = sendBeacon)
//         GET /api/sessions  ·  POST /api/sessions/trust {trusted}  ·  POST /api/sessions/revoke {id|'this'} | {others:true}
// Kill switch: PROGRESS_SYNC=0 closes /api/progress (sessions stay on: they are the sign-in security).
'use strict';
const Sessions = require('./auth-sessions');

const KB = 1024;
// keys: exact localStorage keys; prefixes: key families (≤ 16 keys each game). cap: bytes of the JSON blob.
const GAMES = Object.freeze({
  rpg: { keys: ['bcUndercroftRPG'], prefixes: [], cap: 96 * KB },
  space: { keys: ['burn-city.space-war.v1', 'burn-city.orbital-frontier.v1', 'bc.datapad.tour.v1', 'bc.gof.daxWing'], prefixes: ['burn-city.space-', 'burn-city.orbital-'], cap: 64 * KB },
  roost: { keys: ['bc.roost.preview.training.1', 'bc.roost.preview.name'], prefixes: ['bc.roost.preview.training.1:', 'bc.roost.owned.selected.'], cap: 64 * KB },
});
const MAX_PREFIX_KEYS = 16;
// in-game currencies inside the blobs: [game, key, path, absolute cap, growth allowance per hour]
const CURRENCY = Object.freeze([
  ['rpg', 'bcUndercroftRPG', ['hero', 'gold'], 5e6, 40000],
  ['space', 'burn-city.orbital-frontier.v1', ['market', 'credits'], 5e6, 60000],
]);
const ROOST_SKILLS = ['speed', 'swimming', 'flying', 'climbing', 'agility', 'stamina'];

let db = null;
function open() {
  if (db) return db;
  db = Sessions._db();
  db.exec(`CREATE TABLE IF NOT EXISTS saves (acct TEXT NOT NULL, game TEXT NOT NULL, v INTEGER NOT NULL, at INTEGER NOT NULL,
    data TEXT NOT NULL, prev TEXT, PRIMARY KEY (acct, game));`);
  return db;
}
const enabled = () => process.env.PROGRESS_SYNC !== '0';
const allowedKey = (g, k) => GAMES[g].keys.includes(k) || GAMES[g].prefixes.some(p => k.startsWith(p));

const getPath = (o, p) => p.reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o);
function setPath(o, p, v) { let a = o; for (const k of p.slice(0, -1)) a = a[k]; a[p.at(-1)] = v; }
const num = v => Number.isFinite(v) ? v : 0;

// whitelist + parse checks + currency clamps → { data, clamped } or { error }
function sanitize(game, raw, prevData, prevAt, now) {
  const G = GAMES[game]; if (!G) return { error: 'unknown_game' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'bad_data' };
  const out = {}; let pre = 0, clamped = false;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== 'string' || k.length > 96 || typeof v !== 'string' || !allowedKey(game, k)) continue;
    if (!G.keys.includes(k) && ++pre > MAX_PREFIX_KEYS) continue;
    out[k] = v;
  }
  if (!Object.keys(out).length) return { error: 'empty' };
  if (JSON.stringify(out).length > G.cap) return { error: 'too_big', cap: G.cap };
  // game-specific value rules
  if (game === 'roost') for (const k of Object.keys(out)) {
    if (k === 'bc.roost.preview.name') { out[k] = out[k].replace(/[<>&"]/g, '').slice(0, 24); continue; }
    if (k.startsWith('bc.roost.owned.selected.')) { out[k] = out[k].replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 80); continue; }
    let o; try { o = JSON.parse(out[k]); } catch { delete out[k]; continue; }   // training xp: ints 0..24 per skill (roost-training-core trainingStats)
    const t = {}; for (const s of ROOST_SKILLS) { const n = o?.[s]; t[s] = Number.isInteger(n) ? Math.min(24, Math.max(0, n)) : 0; if (n !== t[s] && n !== undefined) clamped = true; }
    out[k] = JSON.stringify(t);
  }
  for (const [g, key, p, cap, perHour] of CURRENCY) {
    if (g !== game || !(key in out)) continue;
    let o; try { o = JSON.parse(out[key]); } catch { return { error: 'bad_json', key }; }
    const cur = getPath(o, p); if (cur === undefined || !o || typeof o !== 'object') continue;
    let prev = null; try { prev = prevData && prevData[key] ? getPath(JSON.parse(prevData[key]), p) : null; } catch {}
    const hours = prevAt ? Math.max(0, (now - prevAt) / 3600e3) : 0;
    const limit = Math.min(cap, prev == null ? cap : Math.max(0, num(prev)) + perHour * Math.max(hours, 1 / 60));
    const v = Math.max(0, Math.min(num(cur), limit));
    if (v !== cur) { setPath(o, p, Math.floor(v)); out[key] = JSON.stringify(o); clamped = true; }
  }
  return { data: out, clamped };
}

function read(acct, game) {
  const r = open().prepare('SELECT v, at, data FROM saves WHERE acct=? AND game=?').get(acct, game);
  if (!r) return { v: 0, at: 0, data: null };
  let data = null; try { data = JSON.parse(r.data); } catch {}
  return { v: r.v, at: r.at, data };
}
// version-guarded write → { ok, v, at, clamped } | { conflict, v, at, data } | { error }
function write(acct, game, baseV, raw, now = Date.now()) {
  if (!GAMES[game]) return { error: 'unknown_game' };
  const cur = read(acct, game);
  if (!Number.isInteger(baseV) || baseV !== cur.v) return { conflict: true, ...cur };
  const s = sanitize(game, raw, cur.data, cur.at, now); if (s.error) return s;
  const v = cur.v + 1, text = JSON.stringify(s.data);
  const d = open();
  if (cur.v) d.prepare('UPDATE saves SET v=?, at=?, prev=data, data=? WHERE acct=? AND game=? AND v=?').run(v, now, text, acct, game, cur.v);
  else d.prepare('INSERT INTO saves (acct, game, v, at, data) VALUES (?,?,?,?,?)').run(acct, game, v, now, text);
  return { ok: true, v, at: now, clamped: s.clamped, ...(s.clamped ? { data: s.data } : {}) };
}

// small per-wallet rate limiter (pruned as it goes)
const hits = new Map();
function slow(key, n, ms) {
  const t = Date.now(), a = (hits.get(key) || []).filter(x => t - x < ms); a.push(t); hits.set(key, a);
  if (hits.size > 2000) for (const [k, v] of hits) if (!v.length || t - v.at(-1) > ms) hits.delete(k);
  return a.length > n;
}
async function readBody(req, cap) {
  let b = ''; for await (const c of req) { b += c; if (b.length > cap) return { tooBig: true }; }
  try { const o = JSON.parse(b || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
}
const bearer = req => (req.headers.authorization || '').replace(/^Bearer /, '');

// returns true when handled
async function handle(req, res, url, { json, checkToken, sign }) {
  const p = url.pathname;
  if (p !== '/api/progress' && p !== '/api/sessions' && !p.startsWith('/api/sessions/')) return false;
  if (p === '/api/progress') {
    if (!enabled()) return json(res, 503, { error: 'sync_off', off: true }), true;
    if (req.method === 'GET') {
      const u = checkToken(bearer(req)); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }), true;
      if (slow('pr:' + u.acct, 40, 60e3)) return json(res, 429, { error: 'slow_down' }), true;
      const want = String(url.searchParams.get('games') || '').split(',').filter(g => GAMES[g]).slice(0, 3), out = {};
      for (const g of want) out[g] = read(u.acct, g);
      return json(res, 200, { games: out, now: Date.now() }), true;
    }
    if (req.method === 'POST') {
      const b = await readBody(req, 140 * KB); if (b.tooBig) return json(res, 413, { error: 'too_big' }), true;
      const u = checkToken(bearer(req) || (typeof b.token === 'string' ? b.token : '')); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }), true;
      if (slow('pw:' + u.acct, 30, 60e3)) return json(res, 429, { error: 'slow_down' }), true;
      const r = write(u.acct, String(b.game || ''), b.baseV, b.data);
      return json(res, r.conflict ? 409 : r.error ? (r.error === 'too_big' ? 413 : 400) : 200, r), true;
    }
    return json(res, 405, { error: 'method' }), true;
  }
  // ---- device sessions
  const tok = bearer(req), u = checkToken(tok); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }), true;
  if (slow('se:' + u.acct, 30, 60e3)) return json(res, 429, { error: 'slow_down' }), true;
  if (p === '/api/sessions' && req.method === 'GET') return json(res, 200, { sessions: Sessions.list(u.acct, u.sid), current: Sessions.info(u.sid)?.id || null, policy: { trusted: Sessions.POLICY.trusted, untrusted: Sessions.POLICY.untrusted, perWallet: Sessions.POLICY.perWallet } }), true;
  if (req.method !== 'POST') return json(res, 405, { error: 'method' }), true;
  const b = await readBody(req, 2 * KB);
  if (p === '/api/sessions/trust') {
    if (!u.sid) return json(res, 400, { error: 'sign_in_again' }), true;
    const r = Sessions.setTrusted(u.sid, u.acct, !!b.trusted); if (r.error) return json(res, 400, r), true;
    return json(res, 200, { ok: true, trusted: r.trusted, token: sign({ acct: u.acct, exp: r.exp, sid: u.sid, tr: r.trusted ? 1 : 0 }), exp: r.exp }), true;
  }
  if (p === '/api/sessions/revoke') {
    const r = b.others ? Sessions.revokeOthers(u.acct, u.sid) : Sessions.revoke(u.acct, String(b.id || ''), u.sid);
    return json(res, r.error ? 404 : 200, r), true;
  }
  return json(res, 404, { error: 'not_found' }), true;
}

module.exports = { GAMES, CURRENCY, sanitize, read, write, handle, enabled };
