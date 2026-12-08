'use strict';
// Space presence (ws ?mode=space): other pilots flying in the same star system, and other players walking inside
// Burn Station. Same shape as server/ithren.js: isolated from rooms.tron/zombie, no rewards, no payments.
// Zones: 'sys:burn' | 'sys:ashfall' | 'sys:crimson' (flight) and 'bst' (station interior). Each zone splits into
// shards of CAP players (the "room"); snapshots at SNAP_HZ carry only peers in your shard. The faction tag shown over
// a player comes from the server-side GoF save (tagOf), never from the client. SPACE_MMO=0 refuses connections.

const { FoeWorld, FOE_HZ } = require('./shared-foes');
const CAP = 16;
const SNAP_HZ = 5;
const NAME_MAX = 16;
const ZONES = new Set(['sys:burn', 'sys:ashfall', 'sys:crimson', 'bst']);
const SHIPS = new Set(['cb1', 'talon', 'prospector', 'raptor', 'warden', 'mender', 'vanguard']);
const LIM = { 'bst': 80, sys: 14000 };
const MSG_PER_SEC = 12;

const shards = new Map();   // zone -> [{ id, players: Set }]
const EMPTY_GRACE_MS = 45_000;
let nextId = 1, nextShardId = 1, timer = null;
// Shared pirate patrols (server/shared-foes.js) in the X system: the faction zones and patrol rolls of
// client/space/space-combat-core.mjs (ZONES / patrolFor / ENEMIES), loaded read-only. One FoeWorld per 'sys:burn' shard.
// Foes are sent to pilots within RADAR of them (a subset of the shard, which is the player interest here); a zone wakes
// when a pilot flies within its radius + WAKE. SPACE_FOES=0 (or the content failing to load) keeps every client local.
let W = null;
if (process.env.SPACE_FOES !== '0') import('../client/space/space-combat-core.mjs').then(m => { W = m; }).catch(e => console.warn('[space-mmo] shared foes off:', e && e.message));
const FOE_ZONES = new Set(['sys:burn']), RADAR = 6000, WAKE = 1500;
const d3 = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z);
function foeWorld() {
  let seed = (Date.now() / 1000) | 0;
  const sites = () => W.ZONES.map(z => ({ id: z.id, x: z.x, y: z.y, z: z.z, r: z.radius, kinds: n => W.patrolFor(z.id, 1 + 2 * Math.min(3, n - 1), ++seed).slice(0, W.MAX_ENEMIES) }));
  return new FoeWorld({
    dims: 3, sites, site: id => sites().find(s => s.id === id),
    near: (p, f) => d3(p, f) < RADAR, wake: (p, pos, S) => d3(p, pos) < (S.r || 1000) + WAKE,
    spread: (S, i) => 700 + (i * 97) % 300,
    stat: k => { const e = W.ENEMIES[k]; return { max: Math.round(e.hull + e.shield), spd: e.speed * .6 }; },   // hull+shield pool; cruise below dogfight speed
    reach: 2600, hitCap: 400, dpsCap: 1500, aggroR: 2400, leash: 5200, stop: 260, respawnS: 45, idleS: 20
  });
}
const clamp = (v, lo, hi, d = 0) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const cleanName = s => String(s || '').replace(/[^\w \-'.]/g, '').trim().slice(0, NAME_MAX);

function shardFor(zone) {
  expireEmptyShards();
  let list = shards.get(zone); if (!list) shards.set(zone, list = []);
  let s = list.find(x => x.players.size < CAP);
  if (!s) { s = { id: nextShardId++, players: new Set(), emptySince: null }; list.push(s); }
  return s;
}
function setZone(p, zone) {
  if (p.zone === zone) return;
  if (p.shard) {
    p.shard.players.delete(p);
    if (!p.shard.players.size) p.shard.emptySince = Date.now();
  }
  p.zone = zone; p.shard = zone ? shardFor(zone) : null;
  p.foeSeen = new Map();
  if (p.shard) {
    p.shard.emptySince = null; p.shard.players.add(p);
    if (!timer) { timer = setInterval(tick, 1000 / SNAP_HZ); timer.unref(); }
  }
}
function send(p, o) { const ws = p.ws; if (!ws || ws.readyState !== 1 || ws.bufferedAmount > 64e3) return; try { ws.send(JSON.stringify(o)); } catch (_) {} }

function expireEmptyShards(now = Date.now()) {
  for (const [zone, list] of shards) {
    for (let i = list.length - 1; i >= 0; i--) {
      const { players, emptySince } = list[i];
      if (!players.size && emptySince !== null && now - emptySince >= EMPTY_GRACE_MS) list.splice(i, 1);
    }
    if (!list.length) shards.delete(zone);
  }
}
function tick() {
  expireEmptyShards();
  if (!shards.size && timer) { clearInterval(timer); timer = null; }
  for (const [zone, list] of shards) for (const s of list) {
    if (!s.players.size) continue;
    const all = [...s.players].filter(p => p.ws && p.ws.readyState === 1 && p.seen);
    if (W && FOE_ZONES.has(zone) && all.length) {
      if (!s.foes) s.foes = foeWorld();
      for (const p of all) p.seenPos = true;
      s.foes.step(1 / FOE_HZ, all);
      for (const p of all) { const f = s.foes.frameFor(p); if (f) { f.t = 'space'; send(p, f); } }
      s.foes.endTick();
    }
    for (const p of all) {
      const peers = [];
      for (const q of all) if (q !== p) peers.push({ id: q.id, x: +q.x.toFixed(1), y: +q.y.toFixed(1), z: +q.z.toFixed(1), yaw: +q.yaw.toFixed(3), pitch: +q.pitch.toFixed(3),
        lv: q.lv, a: q.a, ship: q.ship, n: q.name, tag: q.tag });
      send(p, { t: 'space', e: 'snap', zone: p.zone, room: s.id, n: all.length, cap: CAP, peers });
    }
  }
}

function attach(ws, url, { tagOf = () => '', ident = {}, pvp = null } = {}) {
  if (process.env.SPACE_MMO === '0') { try { ws.close(4003, 'space_mmo_off'); } catch (_) {} return null; }
  const p = { id: nextId++, ws, zone: null, shard: null, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lv: 0, a: 0, ship: 'cb1', name: '', tag: '', seen: 0, msgs: [], tagAt: 0 };
  const refreshTag = () => { try { Promise.resolve(tagOf(ident)).then(t => { p.tag = String(t || '').slice(0, 32); }).catch(() => {}); } catch (_) {} p.tagAt = Date.now(); };
  refreshTag();
  send(p, { t: 'space', e: 'hello', id: p.id, cap: CAP, foes: W ? FOE_HZ : 0 });
  ws.on('message', raw => {
    if (p.ws !== ws) return;
    const t = Date.now(); p.msgs = p.msgs.filter(x => t - x < 1000); if (p.msgs.length >= MSG_PER_SEC) return; p.msgs.push(t);
    let m; try { m = JSON.parse(String(raw)); } catch (_) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'fsync') { p.foeSeen = new Map(); return; }   // client (re)started listening: resend every foe in range
    if (m.t === 'fhit') { if (p.shard && p.shard.foes) p.shard.foes.hit(p, m.id, m.a); return; }
    if (m.t !== 'st') return;
    const zone = ZONES.has(m.zone) ? m.zone : null;
    setZone(p, zone); if (!zone) return;
    const lim = zone === 'bst' ? LIM.bst : LIM.sys;
    p.x = clamp(m.x, -lim, lim, p.x); p.y = clamp(m.y, zone === 'bst' ? -20 : -lim, lim, p.y); p.z = clamp(m.z, -lim, lim, p.z);
    p.yaw = clamp(m.yaw, -7, 7, p.yaw); p.pitch = clamp(m.pitch, -2, 2, 0); p.lv = clamp(m.lv, 0, 2, 0) | 0; p.a = clamp(m.a, 0, 2, 0) | 0;
    if (SHIPS.has(m.ship)) p.ship = m.ship;
    if (m.n != null) p.name = cleanName(m.n);
    p.seen = t; if (t - p.tagAt > 30000) refreshTag();
    if (pvp?.track) try { pvp.track(p); } catch (_) {}   // PvP safe bubbles / undock + spawn protection (space-war-pvp.js)
  });
  ws.on('close', () => { setZone(p, null); p.ws = null; });
  // Faction War PvP (server/space-war-pvp.js): its own listener so only {t:'pvp'} frames are parsed there
  if (pvp) { p.ident = ident; ws.on('message', raw => { if (p.ws === ws) try { pvp.message(p, raw, ident, { send, peers: () => p.shard ? p.shard.players : [] }); } catch (_) {} }); }
  return p;
}
function stats() { const out = {}; for (const [z, list] of shards) out[z] = list.map(s => s.players.size); return out; }
// Ground Conquest co-op rooms (zone 'gc:<sector>:<faction>', see space-war-pvp.js) ride the same shards and snapshots
for (const z of require('./space-war-pvp').CONQUEST_ZONES) ZONES.add(z);
module.exports = { attach, stats, CAP, SNAP_HZ, EMPTY_GRACE_MS, _tick: tick, foesReady: () => !!W };
