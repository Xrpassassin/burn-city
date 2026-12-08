'use strict';
// Dawnmere / Ithren presence shards. Isolated from rooms.tron and rooms.zombie:
// this module never touches findRoom or the rooms map in server.js. No ranked tickets,
// no paid entry, no rewards. Progression stays on the player's device.

const crypto = require('crypto');
const { FoeWorld, FOE_HZ } = require('./shared-foes');

// Shared Dawnmere foes (server/shared-foes.js): the camps, grottos and patrols of client/undercroft/vale-life.mjs,
// stats from rpg-core.mjs, both loaded read-only from the client modules. ITHREN_FOES=0 turns this off and every
// client keeps its own local spawner (the same fallback used offline / when the content fails to load).
let FOE = null;
if (process.env.ITHREN_FOES !== '0') {
  Promise.all([import('../client/undercroft/vale-life.mjs'), import('../client/undercroft/rpg-core.mjs')])
    .then(([VL, R]) => { FOE = { VL, R }; })
    .catch(e => console.warn('[ithren] shared foes off:', e && e.message));
}
function patrolPos(p, t) {   // same loop walk as game.js patrolPos (1.3 m/s around the path)
  const pts = p.path, segs = pts.map((a, i) => { const b = pts[(i + 1) % pts.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), tot = segs.reduce((a, b) => a + b, 0);
  let d = (t * 1.3) % tot;
  for (let i = 0; i < pts.length; i++) { if (d <= segs[i]) { const a = pts[i], b = pts[(i + 1) % pts.length], k = d / segs[i]; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k }; } d -= segs[i]; }
  return { x: pts[0][0], z: pts[0][1] };
}
let SITES = null;
function foeSites() {
  if (SITES || !FOE) return SITES || [];
  const { VL } = FOE, mk = (S, g, patrol) => ({ id: S.id, x: S.x, y: 0, z: S.z, ring: S.ring, g, kinds: n => VL.groupKinds(g, n), patrol });
  SITES = [...VL.CAMPS.map(c => mk(c, c.g)), ...VL.GROTTOS.map(g => mk(g, g.guard)),
    ...VL.PATROLS.map(p => mk({ ...p, x: p.path[0][0], z: p.path[0][1] }, p.g, t => patrolPos(p, t)))];
  return SITES;
}
function foeWorld() {
  return new FoeWorld({
    dims: 2, sites: foeSites, site: id => foeSites().find(s => s.id === id),
    near: (p, pos) => inInterest(p, pos),
    spread: (S, i) => S.patrol ? 2.5 : 4 + (i % 2) * 3,
    stat: (k, S, near) => {   // as game.js spawnVale: hero level (highest nearby) + the ring's level, elite roll, ring scaling
      const { VL, R } = FOE, lvl = Math.max(1, ...near.map(p => p.lv || 1)), el = VL.rollElite(k, S.ring);
      const st = VL.scaleStats(R.enemyStats(k, lvl + VL.RINGS[S.ring].lvl), S.ring, el);
      return { max: st.hp, spd: st.spd || 3, extra: el ? el.title : 0 };
    },
    reach: 45, hitCap: 400, dpsCap: 900, aggroR: 13, leash: 48, stop: 1.6, respawnS: FOE ? FOE.VL.RESPAWN_S : 240, idleS: 30
  });
}

const CHUNK = 128;
const HALF = 1024;             // Dawnmere is [-1024, 1024] on x/z (see dawnmere-gen.mjs)
const CAP = 24;
const INTEREST = 2;            // Chebyshev chunk radius (~256 m), about the medium load ring
const SNAP_HZ = 10;
const RESUME_MS = 45_000;
const SAY_MAX = 80;
const SAY_MS = 4_000;
const NAME_MAX = 16;
const ANIM_RE = /^[A-Za-z0-9_]{1,40}$/;
const ID_RE = /^[a-z0-9_]{1,24}$/;
const RACES = new Set(['human', 'ashenborn', 'cinderkin', 'veilborn', 'stonekin', 'duskelf', 'orckin', 'fae']);

function chunkOf(x, z) {
  return [Math.floor((x + HALF) / CHUNK), Math.floor((z + HALF) / CHUNK)];
}
function inInterest(a, b, r = INTEREST) {
  if (!a || !b) return false;
  const [ax, az] = chunkOf(a.x, a.z), [bx, bz] = chunkOf(b.x, b.z);
  return Math.max(Math.abs(ax - bx), Math.abs(az - bz)) <= r;
}
function clamp(v, lo, hi, d = 0) {
  const n = +v;
  if (!Number.isFinite(n)) return d;
  return Math.max(lo, Math.min(hi, n));
}
function cleanName(s) {
  return String(s || '').replace(/[^\w \-'.]/g, '').trim().slice(0, NAME_MAX);
}
function cleanLook(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const race = String(o.race || o.r || 'human').toLowerCase();
  return {
    sex: o.sex === 'f' || o.s === 'f' ? 'f' : 'm',
    skin: clamp(o.skin != null ? o.skin : o.k, 0, 8, 0) | 0,
    hair: clamp(o.hair != null ? o.hair : o.h, 0, 16, 0) | 0,
    hairCol: clamp(o.hairCol != null ? o.hairCol : o.c, 0, 16, 0) | 0,
    race: RACES.has(race) ? race : 'human'
  };
}
function cleanGear(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const one = v => { const s = String(v || ''); return ID_RE.test(s) ? s : ''; };
  return { w: one(o.w), a: one(o.a), s: one(o.s) };
}
function cleanAnim(a) {
  const s = String(a || 'Idle');
  return ANIM_RE.test(s) ? s : 'Idle';
}

class Shard {
  constructor(id) {
    this.id = id;
    this.players = new Map();
    this.nextId = 1;
    this.foes = null;
  }
  live() { return [...this.players.values()].filter(p => p.ws && p.ws.readyState === 1); }
  get full() { return this.live().length >= CAP; }
  peerPayload(p) {
    const out = {
      id: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
      yaw: +p.yaw.toFixed(3), a: p.anim, look: p.look, g: p.gear, name: p.name
    };
    if (p.say && Date.now() - p.sayAt < SAY_MS) out.say = p.say;
    return out;
  }
  snapshotFor(p) {
    const peers = [];
    for (const q of this.live()) {
      if (q === p) continue;
      if (inInterest(p, q)) peers.push(this.peerPayload(q));
    }
    return { t: 'ithren', e: 'snap', n: this.live().length, room: this.id, peers };
  }
}

const shards = [];
let seq = 1;
let timer = null;

function findShard() {
  let s = shards.find(x => !x.full);
  if (!s) { s = new Shard(seq++); shards.push(s); }
  return s;
}

function findByResume(rk) {
  if (!rk) return null;
  for (const s of shards) {
    for (const p of s.players.values()) if (p.rk === rk) return { shard: s, p };
  }
  return null;
}

function send(p, obj) {
  const ws = p && p.ws;
  if (!ws || ws.readyState !== 1) return;
  if (ws.bufferedAmount > 64e3) return;
  try { ws.send(JSON.stringify(obj)); } catch (_) { /* drop */ }
}

function makePlayer(shard, ws, seed) {
  const p = {
    id: shard.nextId++,
    ws,
    rk: crypto.randomBytes(12).toString('hex'),
    shard,
    x: 0, y: 0, z: 0, yaw: 0,
    anim: 'Idle',
    look: cleanLook(null),
    gear: cleanGear(null),
    name: '',
    say: '',
    sayAt: 0,
    seen: Date.now(),
    resumeUntil: 0
  };
  if (seed) applyState(p, seed);
  shard.players.set(p.id, p);
  return p;
}

function applyState(p, m) {
  if (!m || typeof m !== 'object') return;
  p.x = clamp(m.x, -WORLD_LIM, WORLD_LIM, p.x);
  p.y = clamp(m.y, -30, 240, p.y);
  p.z = clamp(m.z, -WORLD_LIM, WORLD_LIM, p.z);
  if (m.yaw != null) p.yaw = clamp(m.yaw, -Math.PI * 4, Math.PI * 4, p.yaw);
  if (m.a) p.anim = cleanAnim(m.a);
  if (m.look || m.s || m.k != null) p.look = cleanLook(m.look || m);
  if (m.g) p.gear = cleanGear(m.g);
  if (m.n != null || m.name != null) p.name = cleanName(m.n || m.name);
  if (m.lv != null) p.lv = clamp(m.lv, 1, 60, 1) | 0;
  if (m.x != null && m.z != null) p.seenPos = true;
  p.seen = Date.now();
}

const WORLD_LIM = 1100;

function join(ws, opts = {}) {
  const resume = opts.resume && String(opts.resume);
  expire(); // A delayed tick must not extend an expired reconnect window.
  const found = findByResume(resume);
  if (found) {
    const { shard, p } = found;
    const prior = p.ws;
    p.ws = ws;
    if (prior && prior !== ws && prior.readyState === 1) {
      try { prior.close(4001, 'ithren_resumed_elsewhere'); } catch (_) { /* */ }
    }
    p.resumeUntil = 0;
    p.seen = Date.now();
    if (opts.state) applyState(p, opts.state);
    return p;
  }
  const shard = findShard();
  if (shard.full) {
    try { ws.close(4005, 'ithren_full'); } catch (_) { /* */ }
    return null;
  }
  return makePlayer(shard, ws, opts.state);
}

function leave(p, ws = p?.ws) {
  if (!p?.shard || !p.ws || p.ws !== ws) return;
  p.ws = null;
  p.resumeUntil = Date.now() + RESUME_MS;
}

function expire() {
  const now = Date.now();
  for (const s of shards) {
    for (const [id, p] of s.players) {
      if (p.ws) continue; // close handler starts the grace period, even for a CLOSING socket
      if (!p.resumeUntil || now >= p.resumeUntil) s.players.delete(id);
    }
  }
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    if (!s.players.size) shards.splice(i, 1);
  }
}

function onMessage(p, raw) {
  let m;
  try { m = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(String(raw)); }
  catch (_) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'st' || m.t === 'state') { applyState(p, m); return; }
  if (m.t === 'fhit') { const s = p.shard; if (s && s.foes) s.foes.hit(p, m.id, m.a); return; }
  if (m.t === 'say') {
    const text = String(m.m || m.say || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, SAY_MAX);
    if (!text) return;
    p.say = text;
    p.sayAt = Date.now();
  }
}

function attach(ws, url) {
  const u = url instanceof URL ? url : new URL(String(url || '/'), 'http://x');
  if (u.searchParams.get('ranked') || u.searchParams.get('buyin') || u.searchParams.get('ticket')) {
    try { ws.close(4003, 'ithren_not_ranked'); } catch (_) { /* */ }
    return null;
  }
  const p = join(ws, { resume: u.searchParams.get('resume') });
  if (!p) return null;
  const onMsg = data => { if (p.ws === ws) onMessage(p, data); };
  const onClose = () => leave(p, ws);
  if (typeof ws.on === 'function') {
    ws.on('message', onMsg);
    ws.on('close', onClose);
  } else {
    ws.onmessage = ev => onMsg(ev && ev.data);
    ws.onclose = onClose;
  }
  send(p, { t: 'ithren', e: 'init', me: p.id, rk: p.rk, room: p.shard.id, cap: CAP, hz: SNAP_HZ, foes: FOE ? FOE_HZ : 0 });
  p.foeSeen = new Map();   // a (re)joined socket gets every foe in interest again
  send(p, p.shard.snapshotFor(p));
  return p;
}

let foeTick = 0;
function tick() {
  expire();
  const foesNow = FOE && ++foeTick % Math.max(1, Math.round(SNAP_HZ / FOE_HZ)) === 0;
  for (const s of shards) {
    const live = s.live();
    for (const p of live) send(p, s.snapshotFor(p));
    if (!foesNow || !live.length) continue;
    if (!s.foes) s.foes = foeWorld();
    s.foes.step(1 / FOE_HZ, live);
    for (const p of live) { const f = s.foes.frameFor(p); if (f) { f.t = 'ithren'; send(p, f); } }
    s.foes.endTick();
  }
}

function start() {
  if (timer) return timer;
  timer = setInterval(tick, Math.round(1000 / SNAP_HZ));
  if (timer.unref) timer.unref();
  return timer;
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
}

function reset() {
  stop();
  shards.length = 0;
  seq = 1;
}

function isMode(url) {
  try { return new URL(String(url), 'http://x').searchParams.get('mode') === 'ithren'; }
  catch (_) { return false; }
}

module.exports = {
  CHUNK, HALF, CAP, INTEREST, SNAP_HZ, RESUME_MS, SAY_MAX,
  chunkOf, inInterest, cleanLook, cleanGear, cleanAnim, cleanName,
  Shard, findShard, findByResume, join, leave, attach, onMessage, applyState,
  tick, start, stop, reset, shards, isMode,
  foesReady: () => !!FOE, _foeWorld: foeWorld
};
