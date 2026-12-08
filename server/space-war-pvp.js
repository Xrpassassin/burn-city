'use strict';
// Faction War PvP over the space presence socket (server/space-mmo.js calls message() for every frame it receives;
// only frames that look like {t:'pvp'} are parsed). No timer, no tick: each shot request is resolved on arrival.
// Rules (all server-side): attacker and target in the same shard and star system, both members of DIFFERENT joinable
// factions (from their server-held GoF saves), both inside the same CONTESTED war sector (never a home station),
// target within RANGE and inside the attacker's nose cone, positions fresh, at most one burst per HIT_MS per
// attacker, 20 s spawn protection after a knock-out. Ship hull for PvP is a separate 100-point pool with closed-form
// regen (computed lazily). A knock-out tells the victim to limp home (no credit loss) and credits the killer through
// warPvp.kill (daily cap, same-victim cooldown, influence + XP). SPACE_WAR=0 (via runtime.on) disables everything.
const HIT_MS = 800, RANGE = 900, CONE = Math.cos(24 * Math.PI / 180), HP = 100, REGEN_DELAY = 5000, REGEN_PER_S = 6,
  PROTECT_MS = 20000, FRESH_MS = 2000;
// Space Fleet (Dec 8 2026): SPACE_PVP=0 turns PvP off on its own (war map/ranks stay). Docking ports are safe: nobody can
// shoot from or into the 700 m bubble round the ISS (moving, closed form from space-roam-core) or Burn Station, a pilot who
// left a bubble (undocked) is protected for UNDOCK_MS, and a pilot who just entered a flight zone for SPAWN_MS.
// Positions come from track(p) on every presence frame (no timer).
const SAFE_R = 700, UNDOCK_MS = 10000, SPAWN_MS = 10000;
const pvpOn = () => process.env.SPACE_PVP !== '0';
let roamCore = null; try { roamCore = require('../client/js/space-roam-core.mjs'); } catch (_) { import('../client/js/space-roam-core.mjs').then(m => { roamCore = m; }).catch(() => {}); }   // node 22 require(esm)
function inSafe(p, t) {
  if (p.zone !== 'sys:burn' || !roamCore) return false;
  const iss = roamCore.issSpacePosition(t / 1000).pos, st = roamCore.BODIES.find(b => b.id === 'burn-station');
  if (Math.hypot(p.x - iss.x, p.y - iss.y, p.z - iss.z) < SAFE_R) return true;
  return !!st && Math.hypot(p.x - st.x, p.y - st.y, p.z - st.z) < st.radius + SAFE_R;
}
const DMG = { cb1: 12, talon: 14, raptor: 13, prospector: 10, warden: 17, mender: 8, vanguard: 11 };
const SYS = { 'sys:burn': 'burn', 'sys:ashfall': 'ashfall', 'sys:crimson': 'crimson' };
// Ground Conquest co-op rooms reuse the presence shards: zone 'gc:<sector>:<faction>' (same faction, same sector battle).
// Keep the sector list in step with client/space/war-core.mjs (space-war.test.mjs checks it).
const WAR_SECTORS = ['burn-drift', 'burn-belt', 'burn-moon', 'ash-field', 'ash-gate', 'cri-gate', 'cri-shoals'];
const CONQUEST_ZONES = WAR_SECTORS.flatMap(s => ['league', 'corsairs', 'covenant'].map(f => `gc:${s}:${f}`));
const GC_MAX = 2000, GC_PER_S = 6;

const dirOf = (yaw, pitch) => { const f = Math.cos(pitch); return { x: Math.sin(yaw) * f, y: Math.sin(pitch), z: -Math.cos(yaw) * f }; };
function hpOf(q, t) {   // lazy regen: full after REGEN_DELAY + time
  const s = q.pvp; if (!s) return HP;
  if (t - s.hitAt > REGEN_DELAY) { s.hp = Math.min(HP, s.hp + (t - Math.max(s.regenFrom, s.hitAt + REGEN_DELAY)) / 1000 * REGEN_PER_S); s.regenFrom = t; }
  return s.hp;
}

function create({ runtime = () => null, now = () => Date.now(), isSafe = inSafe } = {}) {
  const stats = { shots: 0, hits: 0, kills: 0, refused: {} };
  const refuse = (why) => { stats.refused[why] = (stats.refused[why] || 0) + 1; return why; };
  // returns null when the frame isn't a pvp frame; else the outcome string (for tests)
  function track(p) { const t = now(); if (p.pvpZone !== p.zone) { p.pvpZone = p.zone; p.zoneAt = t; } if (isSafe(p, t)) p.safeAt = t; }
  function message(p, raw, ident, { send, peers }) {
    const str = typeof raw === 'string' ? raw : String(raw);
    if (str.length <= GC_MAX && str.startsWith('{"t":"gc"')) return relay(p, str, peers, send);
    if (str.length > 120 || str.indexOf('"pvp"') < 0) return null;
    let m; try { m = JSON.parse(str); } catch (_) { return null; }
    if (!m || m.t !== 'pvp') return null;
    const war = runtime(); if (!war || !war.on() || !pvpOn()) return refuse('off');
    const t = now(); stats.shots++;
    if (t - (p.pvpShotAt || 0) < HIT_MS) return refuse('rate');
    p.pvpShotAt = t;
    const system = SYS[p.zone]; if (!system || !p.shard) return refuse('zone');
    const q = [...peers()].find(x => x.id === (m.target | 0) && x !== p);
    if (!q || q.zone !== p.zone || q.shard !== p.shard) return refuse('no_target');
    if (t - p.seen > FRESH_MS || t - q.seen > FRESH_MS) return refuse('stale');
    if (isSafe(p, t)) return refuse('safe_zone');
    if (q.pvp && q.pvp.protect > t) return refuse('protected');
    if (p.pvp && p.pvp.protect > t) p.pvp.protect = 0;   // shooting ends your own protection
    const fa = war.faction(ident), fb = q.ident ? war.faction(q.ident) : null;
    if (!fa || !fb || fa === fb) return refuse('faction');
    const za = war.zone(system, p), zb = war.zone(system, q);
    if (!za || za !== zb) return refuse('not_contested');
    if (isSafe(q, t) || t - (q.safeAt || 0) < UNDOCK_MS || t - (q.zoneAt || 0) < SPAWN_MS) return refuse('protected');
    const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz);
    if (d > RANGE || d < 1) return refuse('range');
    const f = dirOf(p.yaw, p.pitch); if ((f.x * dx + f.y * dy + f.z * dz) / d < CONE) return refuse('aim');
    const hp = hpOf(q, t), dmg = DMG[p.ship] || 12;
    q.pvp = { hp: Math.max(0, hp - dmg), hitAt: t, regenFrom: t, protect: 0, by: p.id };
    stats.hits++;
    const out = { t: 'space', e: 'pvpHit', from: p.id, to: q.id, hp: Math.round(q.pvp.hp), dmg };
    send(p, out); send(q, out);
    if (q.pvp.hp > 0) return 'hit';
    stats.kills++;
    q.pvp = { hp: HP, hitAt: 0, regenFrom: t, protect: t + PROTECT_MS };
    let credit = null; try { credit = war.kill(ident, q.ident, za); } catch (_) {}
    const ev = { t: 'space', e: 'pvpDown', from: p.id, to: q.id, sector: za, killer: p.name || 'A pilot', victim: q.name || 'a pilot', credited: !!credit?.credited, xp: credit?.xp || 0, inf: credit?.inf || 0 };
    for (const x of peers()) if (x.zone === p.zone) send(x, ev);
    return 'kill';
  }
  // Conquest co-op relay: a frame from one battle member goes to the others in the same gc: shard, untouched except
  // for the sender id. Size and rate capped; nothing is simulated or stored here (the battle host is a client).
  function relay(p, str, peers, send) {
    if (process.env.SPACE_CONQUEST === '0') return 'gc_off';
    if (!p.zone || !p.zone.startsWith('gc:') || !p.shard) return 'gc_zone';
    const t = now(); p.gcMsgs = (p.gcMsgs || []).filter(x => t - x < 1000); if (p.gcMsgs.length >= GC_PER_S) return 'gc_rate'; p.gcMsgs.push(t);
    let m; try { m = JSON.parse(str); } catch (_) { return 'gc_bad'; }
    if (!m || typeof m.d !== 'object' || m.d === null) return 'gc_bad';
    const out = { t: 'space', e: 'gc', from: p.id, d: m.d };
    for (const q of peers()) if (q !== p && q.zone === p.zone) send(q, out);
    stats.relayed = (stats.relayed || 0) + 1;
    return 'gc';
  }
  return { message, track, stats, _hp: hpOf, _safe: isSafe };
}
// players per joinable faction in one sector's Conquest rooms (for the faction pick), from space-mmo stats()
function rooms(stats, sector) {
  if (!WAR_SECTORS.includes(sector)) return null;
  const out = {}; for (const f of ['league', 'corsairs', 'covenant']) out[f] = (stats[`gc:${sector}:${f}`] || []).reduce((a, n) => a + n, 0);
  return out;
}
module.exports = { create, rooms, inSafe, HIT_MS, RANGE, HP, PROTECT_MS, DMG, SAFE_R, UNDOCK_MS, SPAWN_MS, CONQUEST_ZONES, WAR_SECTORS };
