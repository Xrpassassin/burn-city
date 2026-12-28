'use strict';
// NPC takedowns (Derrik, Dec 28, 2026: "I want all of the NPCs to be able to be attacked and taken out by the
// player (they're just sent to the hospital, I don't want them to actually die)").
// Server authority for WHICH City NPC is down, so every player in the room sees the same person go down, get
// picked up and come back from BURN CITY MEDICAL. Crowd citizens are simulated on each client, so they sync by
// id + the down point the attacker reported (validated against the attacker's server-known position).
// Rules + timeline: client/js/npc-takedown-core.mjs. Events: 'nko' {op:'hit'|'down'|'up'|'busy'}.
// Economy hook: InfamousEvents 'npc-hospitalized' (facts only, never money). Kill switch: CITY_NPC_TAKEDOWN=0.
const K = require('../client/js/npc-takedown-core.mjs');

const enabled = (env = process.env) => env.CITY_NPC_TAKEDOWN !== '0';
const r1 = v => Math.round(v * 10) / 10;

function makeNpcTakedown({ clients, broadcast, reply = () => {}, wanted = () => null, driver = () => null, onEvent = () => {} } = {}) {
  const downs = new Map();     // id -> {x, z, yaw, at, quick, m, by, kind}
  const health = new Map();    // id -> {hp, at}
  const buckets = new WeakMap();
  const stats = { hits: 0, downs: 0, rejected: Object.create(null) };
  const no = why => { stats.rejected[why] = (stats.rejected[why] || 0) + 1; return why; };
  const fire = (type, c, data) => { try { onEvent(type, { id: c?.id ?? null, acct: c?.acct || null, at: Date.now(), ...data }); } catch {} };

  function attackerPose(c, w) {
    const W = wanted();
    if (w === 'car') { const d = driver(c); return d && Number.isFinite(d.x) ? { x: d.x, z: d.z } : null; }
    const p = W?.position?.(c) || c;
    return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, z: p.z } : null;
  }

  // Returns null when accepted, or a short reason (tests / stats).
  function handle(c, m, now = Date.now()) {
    if (!c || clients.get(c.id) !== c) return no('client');
    if (!m || !K.validId(m.id) || !K.KINDS.includes(m.k) || !K.WEAPONS.includes(m.w) || m.w === 'carSlow') return no('shape');
    const npc = { x: +m.x, z: +m.z };
    if (!K.inBounds(npc)) return no('bounds');
    if (!c.seen || now - (c.posAt || 0) > 6500) return no('stale');
    let b = buckets.get(c); if (!b) buckets.set(c, b = K.newBucket());
    if (!K.allowHit(b, now)) return no('rate');
    const W = wanted();
    // Guns only exist inside INFAMOUS (the Pulse / Lancer kit); a car hit needs a car you are driving.
    if ((m.w === 'pulse' || m.w === 'lancer' || m.w === 'baton') && !W?.position?.(c)) return no('unarmed');
    const from = attackerPose(c, m.w); if (!from) return no('pose');
    if (Math.hypot(from.x - npc.x, from.z - npc.z) > K.REACH[m.w] + K.SERVER_SLACK[m.w]) return no('reach');
    const id = m.k === 'x' ? ('x' + c.id + '.' + m.id).slice(0, 48) : m.id;   // event crews / travellers are local to each client
    if (downs.has(id)) return no('down');
    const speed = m.w === 'car' ? Math.max(0, Math.min(40, +m.s || 0)) : 0;
    const dmg = K.damageFor(m.w, speed); if (!dmg) return no('weak');
    const quick = m.k === 'n';
    const rec = K.applyHit(health.get(id), dmg, now);
    stats.hits++;
    if (rec.hp > 0 || !K.allowDown(b, now) || downs.size >= K.LIMITS.roomDown) {
      if (rec.hp <= 0) { rec.hp = 1; reply(c, { t: 'nko', op: 'busy', id }); }
      health.set(id, rec);
      broadcast({ t: 'nko', op: 'hit', id, by: c.id, x: r1(npc.x), z: r1(npc.z), w: m.w });
      W?.assault?.(c, now, { npc: id, down: false });
      return null;
    }
    health.delete(id);
    b.downs.push(now);
    const yaw = Math.round(K.fallYaw(npc, from) * 100) / 100;
    const model = K.validModel(m.m) ? m.m : null;
    downs.set(id, { x: r1(npc.x), z: r1(npc.z), yaw, at: now, quick, m: model, by: c.id, kind: m.k });
    stats.downs++;
    broadcast({ t: 'nko', op: 'down', id, by: c.id, x: r1(npc.x), z: r1(npc.z), yaw, q: quick ? 1 : 0, w: m.w, ...(model ? { m: model } : {}) });
    W?.assault?.(c, now, { npc: id, down: !quick });
    if (!quick) fire('npc-hospitalized', c, { npc: id, kind: m.k, weapon: m.w, x: r1(npc.x), z: r1(npc.z) });
    else fire('npc-knocked-out', c, { npc: id, kind: m.k, weapon: m.w, x: r1(npc.x), z: r1(npc.z) });
    return null;
  }
  // A carjacked driver knocked out by the jack itself (server/city-carjack.js): no hit-points, no reach check (the jack
  // was validated there). Scheduled for `at` (the animation beat) and shared like any other down. Returns false when
  // BURN CITY MEDICAL is full (the driver then just flees).
  const pending = [];
  function forceDown(c, { id, x, z, kind = 'x', weapon = 'fist', model = null, at = Date.now() } = {}) {
    if (!c || clients.get(c.id) !== c || !K.validId(id) || !K.inBounds({ x, z }) || downs.has(id)) return false;
    if (downs.size + pending.length >= K.LIMITS.roomDown) return false;
    pending.push({ c, id, x: r1(x), z: r1(z), kind, weapon, model: K.validModel(model) ? model : null, at });
    return true;
  }
  function tick(now = Date.now()) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i]; if (p.at > now) continue; pending.splice(i, 1);
      if (downs.has(p.id)) continue;
      const from = attackerPose(p.c, 'fist') || { x: p.x + 1, z: p.z };
      const yaw = Math.round(K.fallYaw(p, from) * 100) / 100;
      downs.set(p.id, { x: p.x, z: p.z, yaw, at: now, quick: false, m: p.model, by: p.c.id, kind: p.kind });
      stats.downs++;
      broadcast({ t: 'nko', op: 'down', id: p.id, by: p.c.id, x: p.x, z: p.z, yaw, q: 0, w: p.weapon, ...(p.model ? { m: p.model } : {}) });
      fire('npc-hospitalized', p.c, { npc: p.id, kind: p.kind, weapon: p.weapon, x: p.x, z: p.z, carjack: true });
    }
    for (const [id, d] of downs) if (K.koDone(now - d.at, d.quick)) { downs.delete(id); broadcast({ t: 'nko', op: 'up', id }); }
    if (health.size > 256) for (const [id, r] of health) if (now - r.at >= K.KO.regenMs) health.delete(id);
  }
  // For the welcome packet: every NPC that is down / in hospital now, with its age (ms) so a joiner lands mid-timeline.
  const snapshot = (now = Date.now()) => [...downs].map(([id, d]) => [id, d.x, d.z, d.yaw, now - d.at, d.quick ? 1 : 0, d.m || '']);
  return { handle, tick, snapshot, forceDown, stats: () => ({ ...stats, down: downs.size }), downs };
}
module.exports = { makeNpcTakedown, npcTakedownEnabled: enabled };
