'use strict';
// Space presence (ws ?mode=space): other pilots flying in the same star system, and other players walking inside
// Burn Station. Same shape as server/ithren.js: isolated from rooms.tron/zombie, no rewards, no payments.
// Zones: 'sys:burn' | 'sys:ashfall' | 'sys:crimson' (flight) and 'bst' (station interior). Each zone splits into
// shards of CAP players (the "room"); snapshots at SNAP_HZ carry only peers in your shard. The faction tag shown over
// a player comes from the server-side GoF save (tagOf), never from the client. SPACE_MMO=0 refuses connections.

const patrol=require('./space-patrol');
const CAP = 16;
const SNAP_HZ = 5;
const NAME_MAX = 16;
const ZONES = new Set(['sys:burn', 'sys:ashfall', 'sys:crimson', 'bst']);
const SHIPS = new Set(['cb1', 'talon', 'prospector', 'raptor', 'warden', 'mender', 'vanguard']);
const LIM = { 'bst': 80, sys: 14000 };
const MSG_PER_SEC = 12, EMPTY_PATROL_MS=120000;
// Squadron wingmen in presence (Dec 9 2026): `wg` = up to 6 × [x, y, z, yaw, pitch, cls 0..3, shared ship id it fires at, dps].
// Kept per pilot (≤ 6 small objects), fed to the shared battle (space-patrol.js wing shells) and relayed to the shard so
// other pilots draw your squadron with its real hulls. Relay is thinned to every other snapshot (2.5 Hz) and to peers
// within WING_SEE metres. SPACE_WINGSHARE=0 = ignored and never relayed.
const WING_SEE = 6000, WING_LEASH = 3000;
function cleanWings(raw, p) {
  if (process.env.SPACE_WINGSHARE === '0' || !Array.isArray(raw)) return null;
  const out = [];
  for (const w of raw.slice(0, 6)) {
    if (!Array.isArray(w) || w.length < 6) continue;
    const [x, y, z, yaw, pitch, c, t = 0, dps = 0] = w.map(Number);
    if (![x, y, z, yaw, pitch, c].every(Number.isFinite)) continue;
    if (Math.hypot(x - p.x, y - p.y, z - p.z) > WING_LEASH) continue;
    out.push({ x: Math.round(x), y: Math.round(y), z: Math.round(z), yaw: clamp(yaw, -7, 7), pitch: clamp(pitch, -1.6, 1.6), c: clamp(c, 0, 3) | 0,
      t: Number.isSafeInteger(t) && t > 0 ? t : 0, dps: clamp(dps, 0, 30) });
  }
  return out.length ? out : null;
}

const shards = new Map();   // zone -> [{ id, players: Set }]
const EMPTY_GRACE_MS = 45_000;
let nextId = 1, nextShardId = 1, timer = null;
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
  p.war=false;p.trigger=false;p.special=false;
  p.zone = zone; p.shard = zone ? shardFor(zone) : null;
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
  for (const list of shards.values()) for (const s of list) {
    const now=Date.now();
    if (!s.players.size){if(now-(s.emptySince||0)>EMPTY_PATROL_MS)s.patrol=null;continue;}
    const all = [...s.players].filter(p => p.ws && p.ws.readyState === 1 && p.seen);
    if(all[0]?.zone==='sys:burn'&&patrol.ON()){
      if(all.some(p=>p.war)&&!s.patrol)s.patrol=patrol.createPatrol();
      if(s.patrol)patrol.tickPatrol(s.patrol,all,now,send);
    }
    const foes=patrol.snapshot(s.patrol), tracers=patrol.tracerSnapshot(s.patrol), tk=patrol.tracerKinds(s.patrol), bm=patrol.beamSnapshot(s.patrol), wingTick=(s.wingTick=(s.wingTick|0)+1)%2===0;
    for (const p of all) {
      const peers = [];
      for (const q of all) if (q !== p) peers.push({ id: q.id, x: +q.x.toFixed(1), y: +q.y.toFixed(1), z: +q.z.toFixed(1), yaw: +q.yaw.toFixed(3), pitch: +q.pitch.toFixed(3),
        lv: q.lv, a: q.a, ship: q.ship, n: q.name, tag: q.tag,
        ...(wingTick && q.wg && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < WING_SEE && { wg: q.wg.map(w => [w.x, w.y, w.z, +w.yaw.toFixed(2), +w.pitch.toFixed(2), w.c]) }) });
      send(p, { t: 'space', e: 'snap', zone: p.zone, room: s.id, n: all.length, cap: CAP, peers, ...(wingTick && { wt: 1 }),
        ...(p.zone==='sys:burn'&&patrol.ON()&&{patrol:foes,tracers,...(tk.some(Boolean)&&{tk}),...(bm.length&&{bm}),patrolEpoch:s.patrol?.epoch||null,hg:patrol.hostileTo(s.patrol,p),...patrol.feedback(p)}) });
    }
  }
}

function attach(ws, url, { tagOf = () => '', ident = {}, pvp = null } = {}) {
  if (process.env.SPACE_MMO === '0') { try { ws.close(4003, 'space_mmo_off'); } catch (_) {} return null; }
  const p = { id: nextId++, ws, zone: null, shard: null, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lv: 0, a: 0, ship: 'cb1', name: '', tag: '', seen: 0, msgs: [], tagAt: 0 };
  const refreshTag = () => { try { Promise.resolve(tagOf(ident)).then(t => { p.tag = String(t || '').slice(0, 32); }).catch(() => {}); } catch (_) {} p.tagAt = Date.now(); };
  refreshTag();
  send(p, { t: 'space', e: 'hello', id: p.id, cap: CAP });
  ws.on('message', raw => {
    if (p.ws !== ws) return;
    const t = Date.now(); p.msgs = p.msgs.filter(x => t - x < 1000); if (p.msgs.length >= MSG_PER_SEC) return; p.msgs.push(t);
    let m; try { m = JSON.parse(String(raw)); } catch (_) { return; }
    if (!m || typeof m !== 'object') return;
    if(m.t==='engage'&&p.zone==='sys:burn'&&p.shard?.patrol){patrol.requestEngage(p.shard.patrol,p,m.site,t);return;}
    if(m.t!=='st')return;
    const zone = ZONES.has(m.zone) ? m.zone : null;
    setZone(p, zone); if (!zone) return;
    const lim = zone === 'bst' ? LIM.bst : LIM.sys;
    p.x = clamp(m.x, -lim, lim, p.x); p.y = clamp(m.y, zone === 'bst' ? -20 : -lim, lim, p.y); p.z = clamp(m.z, -lim, lim, p.z);
    p.yaw = clamp(m.yaw, -7, 7, p.yaw); p.pitch = clamp(m.pitch, -2, 2, 0); p.lv = clamp(m.lv, 0, 2, 0) | 0; p.a = clamp(m.a, 0, 2, 0) | 0;
    if (SHIPS.has(m.ship)) p.ship = m.ship;
    p.gun = typeof m.gun === 'string' && patrol.GUNS.has(m.gun) ? m.gun : null;   // fitted weapon item (shared battle damage; capped)
    if (m.n != null) p.name = cleanName(m.n);
    p.war=zone==='sys:burn'&&m.war===1;
    p.trigger=p.war&&m.trigger===1;
    p.special=p.war&&(m.special===1||p.special===true);
    p.lock=p.war&&Number.isSafeInteger(m.lock)&&m.lock>0?m.lock:0;   // the shared ship this pilot has locked (lock-and-fire joins its fight)
    p.wg = zone === 'bst' ? null : cleanWings(m.wg, p);   // squadron wingmen (shared battle + relayed to the shard)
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
module.exports = { attach, stats, CAP, SNAP_HZ, EMPTY_GRACE_MS, WING_SEE, cleanWings, _tick: tick };
