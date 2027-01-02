// Capital ships + fleet battles (Dec 10 2026; Derrik: "Fleet ships like the big ones in Star Wars Battlefront II … take
// down the enemy ship's shield by boarding and fighting off the enemy ships, destroy the heart of the ship from within,
// a cutscene where the ship is blown up, parts of the ship around the map, enemies scatter, then that faction controls
// that part of the sector and can launch ground battles").
// Pure rules shared by the client (client/space/capital-battle.mjs) and the server (server/space-gof.mjs cap-sync op):
// which flagship each power fields, where it sits in a contested sector, the battle's phase machine, contribution and
// the winner, the debris field. No three.js, no DOM, no timers: every function takes the clock as an argument.
import { SECTOR, SECTORS, POWERS } from './war-core.mjs';

// ---------- the flagships (local coords: nose −Z, up +Y, metres; length along Z) ----------
// model 'proc:*' = built in client/space/capital-ships.mjs (procedural kitbash, no downloaded art);
// 'glb:*' = an existing race base model in client/assets/space/races (CC-BY-4.0, already credited in city-credits.html).
const C = (id, power, name, cls, model, len, m) => Object.freeze({ id, power, name, cls, model, len, ...m });
export const CAPITALS = Object.freeze({
  league: C('lea-dominion', 'league', 'LNS Dominion', 'Dreadwake dreadnought', 'proc:dreadwake', 720, {
    hangar: [0, -46, 40], hw: 150, hh: 46, turrets: [[-150, 30, 120], [150, 30, 120], [-95, 52, -60], [95, 52, -60], [-210, 18, 250], [210, 18, 250]],
    shield: [330, 150, 420], escorts: ['lea-escort', 'lea-escort', 'cov-escort'], hue: 0xc9ced6, glow: 0x7fd4ff }),
  corsairs: C('cor-maw', 'corsairs', 'The Rusted Maw', 'Raider carrier', 'proc:carrier', 560, {
    hangar: [0, -38, -20], hw: 120, hh: 40, turrets: [[-90, 46, -150], [90, 46, -150], [-120, 30, 60], [120, 30, 60], [0, 70, 160], [0, -40, 200]],
    shield: [230, 140, 330], escorts: ['cor-skiff', 'cor-skiff', 'cor-brute'], hue: 0xb8845a, glow: 0xff8a4a }),
  covenant: C('cov-cathedral', 'covenant', 'Ember Cathedral', 'Battle cruiser', 'proc:hammer', 640, {
    hangar: [0, -40, 30], hw: 130, hh: 42, turrets: [[-170, 20, -230], [170, 20, -230], [-60, 60, -40], [60, 60, -40], [-80, 30, 170], [80, 30, 170]],
    shield: [260, 140, 380], escorts: ['cov-escort', 'cov-escort', 'lea-escort'], hue: 0xd8cfb8, glow: 0xc9f27a }),
  vorr: C('vorr-brood', 'vorr', 'Brood Mother', 'Hive carrier', 'glb:vorr-hive', 600, {
    hangar: [0, -50, 0], hw: 140, hh: 50, turrets: [[-120, 40, -120], [120, 40, -120], [-160, 0, 80], [160, 0, 80], [0, 60, 120], [0, -50, -160]],
    shield: [280, 170, 360], escorts: ['vorr-stinger', 'vorr-stinger', 'vorr-reaver'], hue: 0xb0d080, glow: 0xff5a8a }),
  lattice: C('lat-arbiter', 'lattice', 'Arbiter Prime', 'Spire dreadnought', 'glb:lattice-capital', 620, {
    hangar: [0, -44, 20], hw: 130, hh: 44, turrets: [[-130, 30, -160], [130, 30, -160], [-150, 10, 60], [150, 10, 60], [0, 70, 0], [0, -40, 190]],
    shield: [270, 150, 370], escorts: ['lattice-drone', 'lattice-drone', 'lattice-sentinel'], hue: 0xbfe6ff, glow: 0x9fe8ff }),
});
export const capitalOf = power => CAPITALS[power] || null;

// ---------- tuning ----------
export const CAP = Object.freeze({
  pool: 12, poolPerPilot: 4, poolMax: 28,    // escort ships + turrets to clear before the hangar opens (shared by everyone)
  syncMs: 900, killsPerSync: 3,             // one cap-sync per ~0.9 s per pilot, at most 3 kills reported in one
  fightKm: 3.2, boardR: 450,                // kills count within 3.2 km of the flagship; boarding within 450 m of the hangar mouth
  genMinS: 20, coreMinS: 15, escapeS: 22,   // shortest plausible time inside for the shield generator / the core; escape timer
  winCdMs: 2 * 3600e3, practiceCdMs: 30 * 60e3, idleMs: 10 * 60e3, debrisMs: 6 * 3600e3, debrisMax: 8,
  pilotsMax: 32, groundMs: 30 * 60e3,       // the winners can launch a ground battle from the sector for 30 min
  score: Object.freeze({ kill: 1, board: 3, gen: 10, core: 15 }),
});
export const PHASES = Object.freeze(['escort', 'board', 'reactor', 'escape', 'down']);
export const PHASE_TEXT = Object.freeze({
  escort: 'Destroy the escorts and turrets', board: 'Shield up · fly into the hangar and board', reactor: 'Shield down · destroy the reactor core',
  escape: 'Reactor critical · get out!', down: 'Flagship destroyed',
});

// ---------- placement ----------
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// a flagship parks above its sector's centre, nose along a stable per-sector heading
export function capitalPose(sectorId) {
  const s = SECTOR[sectorId]; if (!s) return null;
  const h = hash(sectorId), yaw = (h % 6283) / 1000, off = 240 + (h >> 13) % 160;
  return { x: s.at.x + Math.cos(yaw + 1.3) * off, y: s.at.y + 180 + (h >> 7) % 90, z: s.at.z + Math.sin(yaw + 1.3) * off, yaw };
}
// local (ship) → world; yaw turns the nose (−Z) like the flight model (forward = (sin yaw, 0, −cos yaw))
export function toWorld(pose, l) {
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  return { x: pose.x + l[0] * c - l[2] * s, y: pose.y + l[1], z: pose.z + l[0] * s + l[2] * c };
}
export function toLocal(pose, p) {
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw), dx = p.x - pose.x, dz = p.z - pose.z;
  return [dx * c + dz * s, p.y - pose.y, -dx * s + dz * c];
}
export const hangarAt = (pose, cap) => toWorld(pose, cap.hangar);
// inside the shield ellipsoid (k > 1 = outside)
export const shieldK = (pose, cap, p) => { const l = toLocal(pose, p); return Math.hypot(l[0] / cap.shield[0], l[1] / cap.shield[1], l[2] / cap.shield[2]); };
// a point inside the hull's rough box (flight push-out): half-extents from the shield, shrunk
export function inHull(pose, cap, p, pad = 0) {
  const l = toLocal(pose, p), hx = cap.shield[0] * .62 + pad, hy = cap.shield[1] * .45 + pad, hz = cap.len / 2 + pad;
  return Math.abs(l[0]) < hx * (1 - .5 * Math.max(0, -l[2]) / hz) && Math.abs(l[1]) < hy && Math.abs(l[2]) < hz;
}
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// ---------- battle state (server-authoritative; the client only draws a view) ----------
// { s: sector, own: defending power, ph, pool, pool0, at, last, genAt, coreAt, boomAt, win, seed, by: { key: { f, d, b, n } } }
export function newBattle(sectorId, own, ms) {
  return { s: sectorId, own, ph: 'escort', pool: CAP.pool, pool0: CAP.pool, at: ms, last: ms, genAt: 0, coreAt: 0, boomAt: 0, win: null, seed: hash(sectorId + ':' + ms) % 1e6, by: {} };
}
export function phaseAt(bat, ms) { return bat.ph === 'escape' && ms >= bat.boomAt ? 'down' : bat.ph; }
export const shieldUp = ph => ph === 'escort' || ph === 'board';

// One pilot's sync: { x,y,z, kills, board, part: 'gen'|'core' }. Returns { ok, reason?, bat, events: [] }.
// Plausibility only (positions are client-reported, like kills/raids elsewhere in the war): sector + range + phase order +
// minimum time inside; rates are the caller's job (one sync per CAP.syncMs).
export function syncBattle(bat0, key, faction, req, ms) {
  const bat = { ...bat0, by: { ...bat0.by } }, ev = [], cap = CAPITALS[bat.own], pose = capitalPose(bat.s);
  if (!cap || !pose) return { ok: false, reason: 'bad_sector', bat: bat0, events: ev };
  const ph = phaseAt(bat, ms); bat.ph = ph;
  const p = req && [req.x, req.y, req.z].every(Number.isFinite) ? { x: req.x, y: req.y, z: req.z } : null;
  if (!p) return { ok: false, reason: 'bad_pos', bat, events: ev };
  if (ph === 'down') return { ok: true, bat, events: ev };
  if (d3(p, pose) > CAP.fightKm * 1000) return { ok: false, reason: 'too_far', bat, events: ev };
  const f = POWERS[faction]?.joinable && faction !== bat.own ? faction : null;
  let me = bat.by[key];
  if (!me) {
    if (Object.keys(bat.by).length >= CAP.pilotsMax) return { ok: false, reason: 'full', bat, events: ev };
    me = { f, d: 0, b: 0, n: 0 };
    if (ph === 'escort' && Object.keys(bat.by).length > 0) { const add = Math.min(CAP.poolPerPilot, CAP.poolMax - bat.pool0); if (add > 0) { bat.pool0 += add; bat.pool += add; } }
  } else me = { ...me, f: f || me.f };
  bat.by[key] = me; bat.last = ms;
  const kills = Math.max(0, Math.min(CAP.killsPerSync, req.kills | 0));
  if (kills && ph === 'escort') {
    const k = Math.min(kills, bat.pool); bat.pool -= k; me.d += k * CAP.score.kill; me.n += k;
    if (bat.pool <= 0) { bat.ph = 'board'; ev.push({ e: 'hangar' }); }
  }
  const hangar = hangarAt(pose, cap);
  if (req.board && (bat.ph === 'board' || bat.ph === 'reactor') && d3(p, hangar) <= CAP.boardR) { if (!me.b) { me.b = ms; me.d += CAP.score.board; ev.push({ e: 'boarded' }); } }
  if (req.part === 'gen') {
    if (bat.ph !== 'board') return { ok: false, reason: 'phase', bat, events: ev };
    if (!me.b || ms - me.b < CAP.genMinS * 1000) return { ok: false, reason: 'too_soon', bat, events: ev };
    bat.ph = 'reactor'; bat.genAt = ms; me.d += CAP.score.gen; ev.push({ e: 'shield' });
  }
  if (req.part === 'core') {
    if (bat.ph !== 'reactor') return { ok: false, reason: 'phase', bat, events: ev };
    if (!me.b || ms - Math.max(bat.genAt, me.b) < CAP.coreMinS * 1000) return { ok: false, reason: 'too_soon', bat, events: ev };
    bat.ph = 'escape'; bat.coreAt = ms; bat.boomAt = ms + CAP.escapeS * 1000; me.d += CAP.score.core;
    bat.win = winnerOf(bat); ev.push({ e: 'core', win: bat.win });
  }
  return { ok: true, bat, events: ev };
}
// the member faction (not the defender) with the most contribution; null = only factionless pilots fought (practice)
export function winnerOf(bat) {
  const t = {}; for (const r of Object.values(bat.by)) if (r.f && r.f !== bat.own && POWERS[r.f]?.joinable) t[r.f] = (t[r.f] || 0) + r.d;
  let best = null; for (const [f, v] of Object.entries(t)) if (v > 0 && (best === null || v > t[best])) best = f;
  return best;
}
// idle battles (nobody synced for CAP.idleMs) reset; a finished one leaves debris and puts the sector on cooldown
export const idle = (bat, ms) => bat.ph !== 'escape' && bat.ph !== 'down' && ms - bat.last > CAP.idleMs;

// what clients see (no keys, no per-pilot data except your own)
export function viewBattle(bat, ms, key = null) {
  if (!bat) return null;
  const ph = phaseAt(bat, ms), me = key && bat.by[key];
  return { s: bat.s, own: bat.own, ph, pool: Math.max(0, bat.pool), pool0: bat.pool0, pilots: Object.keys(bat.by).length, boomIn: ph === 'escape' ? Math.max(0, Math.round((bat.boomAt - ms) / 100) / 10) : 0,
    win: bat.win, seed: bat.seed, me: me ? { d: me.d, b: !!me.b, n: me.n } : null };
}

// ---------- debris field (persistent for CAP.debrisMs after a flagship dies) ----------
// chunk i of the model (the client cuts the hull into CHUNKS by octant + slab) drifts from where it sat on the hull
export const CHUNKS = 12;
export function debrisField(d) {
  const cap = CAPITALS[d.own], pose = capitalPose(d.s); if (!cap || !pose) return [];
  let r = d.seed >>> 0 || 1; const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296);
  const out = [];
  for (let i = 0; i < CHUNKS; i++) {
    const a = rnd() * Math.PI * 2, el = (rnd() - .5) * 1.1, dist = cap.len * (.35 + rnd() * 1.1);
    out.push({ i, x: pose.x + Math.cos(a) * Math.cos(el) * dist, y: pose.y + Math.sin(el) * dist * .5, z: pose.z + Math.sin(a) * Math.cos(el) * dist,
      rx: rnd() * 6.28, ry: rnd() * 6.28, rz: rnd() * 6.28, spin: (rnd() - .5) * .04, axis: [rnd() - .5, rnd() - .5, rnd() - .5], k: .85 + rnd() * .3 });
  }
  return out;
}
export const debrisLive = (d, ms) => ms - d.at < CAP.debrisMs;

// server store hygiene: battles keyed by sector, debris list, cooldowns and ground unlocks
export function cleanCap(raw, ms) {
  const out = { b: {}, d: [], cd: {}, won: {} };
  if (!raw || typeof raw !== 'object') return out;
  for (const [s, b] of Object.entries(raw.b || {})) {
    if (!SECTOR[s] || SECTOR[s].home || !b || !CAPITALS[b.own] || !PHASES.includes(b.ph)) continue;
    const by = {}; let n = 0;
    for (const [k, r] of Object.entries(b.by || {})) { if (n++ >= CAP.pilotsMax || typeof k !== 'string' || k.length > 80) break; by[k] = { f: POWERS[r?.f]?.joinable ? r.f : null, d: Math.max(0, +r?.d || 0), b: +r?.b || 0, n: Math.max(0, r?.n | 0) }; }
    out.b[s] = { s, own: b.own, ph: b.ph, pool: Math.max(0, b.pool | 0), pool0: Math.max(1, Math.min(CAP.poolMax, b.pool0 | 0 || CAP.pool)), at: +b.at || ms, last: +b.last || ms,
      genAt: +b.genAt || 0, coreAt: +b.coreAt || 0, boomAt: +b.boomAt || 0, win: POWERS[b.win] ? b.win : null, seed: (b.seed >>> 0) % 1e6, by };
  }
  if (Array.isArray(raw.d)) out.d = raw.d.filter(d => d && SECTOR[d.s] && CAPITALS[d.own] && debrisLive({ at: +d.at }, ms)).slice(-CAP.debrisMax).map(d => ({ s: d.s, own: d.own, at: +d.at, seed: (d.seed >>> 0) % 1e6, win: POWERS[d.win] ? d.win : null }));
  for (const [s, t] of Object.entries(raw.cd || {})) if (SECTOR[s] && +t > ms) out.cd[s] = +t;
  for (const [s, w] of Object.entries(raw.won || {})) if (SECTOR[s] && POWERS[w?.f] && +w.until > ms) out.won[s] = { f: w.f, foe: POWERS[w.foe] ? w.foe : null, until: +w.until };
  return out;
}
export const SECTOR_IDS = Object.freeze(SECTORS.filter(s => !s.home).map(s => s.id));
