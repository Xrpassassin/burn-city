'use strict';
// Shared, server-authoritative foes for presence shards (Ithren: server/ithren.js, space: server/space-mmo.js).
// One FoeWorld per shard. The server owns spawn, position, target, HP, death and respawn; clients only draw and
// interpolate, run their own local strike animations, and report hits ({t:'fhit'}), which are validated here.
//   tick:      the owning module calls step() at FOE_HZ (4-5 Hz); payloads are per player, deltas only, and
//              cover only foes inside that player's interest (same rule the module uses for players).
//   payload:   {e:'foes', s:[[id,kind,x,y,z,hp,max,extra]], u:[[id,x,y,z,hp,tgt]], g:[ids], d:[[id,mine]]}
//              s = first sight (spawn), u = changed since last sent, g = left interest / despawned, d = died.
//   damage:    alive foe, attacker inside reach, <= HITS_PER_S hits/s per player, amount capped per hit and per second.
//   loot:      every player who dealt damage gets d:[id,1] (their own drop/credits, rolled on their device);
//              everyone else in interest gets d:[id,0] and draws the death only. Nobody can claim another's.
// Content (spawn sites, groups, stats) comes from the existing client data modules; nothing new is invented here.
const FOE_HZ = 5;
const HITS_PER_S = 12;

class FoeWorld {
  // cfg: { sites: () => [{ id, x, y, z, ring?, kinds: (nPlayers) => [kind], patrol?: (t) => {x,y,z} }],
  //        stat: (kind, site, players) => { max, spd, extra? }, near: (player, pos) => bool (interest),
  //        reach, hitCap, dpsCap, aggroR, leash, stop, respawnS, idleS, dims: 2|3 }
  constructor(cfg) { this.cfg = cfg; this.foes = new Map(); this.sites = new Map(); this.nextId = 1; this.t = 0; }
  dist(a, b) { return this.cfg.dims === 3 ? Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z) : Math.hypot(a.x - b.x, a.z - b.z); }
  step(dt, players, now = Date.now()) {
    const C = this.cfg; this.t += dt;
    const live = players.filter(p => p && p.ws && p.ws.readyState === 1 && p.seenPos);
    for (const S of C.sites()) {
      const st = this.sites.get(S.id) || (this.sites.set(S.id, { live: new Set(), clearedAt: 0, lastNear: 0 }), this.sites.get(S.id));
      const pos = S.patrol ? S.patrol(now / 1000) : S, near = live.filter(p => (C.wake || C.near)(p, pos, S));
      if (near.length) st.lastNear = now;
      if (st.live.size) {   // despawn a group nobody has been near for a while (and that isn't fighting)
        if (!near.length && now - st.lastNear > C.idleS * 1000 && ![...st.live].some(f => f.tgt)) { for (const f of st.live) this.remove(f); st.live.clear(); }
        continue;
      }
      if (!near.length || (st.clearedAt && now - st.clearedAt < C.respawnS * 1000)) continue;
      const kinds = S.kinds(near.length); st.clearedAt = 0;
      kinds.forEach((k, i) => {
        const a = i / kinds.length * Math.PI * 2, r = C.spread(S, i), s = C.stat(k, S, near);
        const f = { id: this.nextId++, k, site: S.id, x: pos.x + Math.cos(a) * r, y: (pos.y || 0) + (C.dims === 3 ? Math.sin(a * 3) * r * .15 : 0), z: pos.z + Math.sin(a) * r,
          ox: Math.cos(a) * r, oz: Math.sin(a) * r, hp: s.max, max: s.max, spd: s.spd, extra: s.extra || 0, tgt: 0, by: new Map(), dead: false };
        f.hx = f.x; f.hy = f.y; f.hz = f.z; this.foes.set(f.id, f); st.live.add(f);
      });
    }
    // AI: hold a target while it stays inside the leash, else pick the nearest player inside aggro; move at the kind's speed
    for (const f of this.foes.values()) {
      if (f.dead) continue;
      const S = C.site(f.site), home = S && S.patrol ? (() => { const p = S.patrol(now / 1000); return { x: p.x + f.ox, y: p.y || 0, z: p.z + f.oz }; })() : { x: f.hx, y: f.hy, z: f.hz };
      let tp = f.tgt ? live.find(p => p.id === f.tgt) : null;
      if (tp && (this.dist(tp, home) > C.leash || !C.near(tp, f))) tp = null;
      if (!tp) { let bd = C.aggroR; for (const p of live) { const d = this.dist(p, f); if (d < bd && this.dist(p, home) < C.leash) { bd = d; tp = p; } } }
      f.tgt = tp ? tp.id : 0;
      const goal = tp || home, d = this.dist(goal, f), stop = tp ? C.stop : .5;
      if (d > stop) { const k = Math.min(1, (f.spd * dt) / d * (d - stop > 0 ? 1 : 0)); f.x += (goal.x - f.x) * k; f.z += (goal.z - f.z) * k; if (C.dims === 3) f.y += ((goal.y || 0) - f.y) * k; }
    }
  }
  hit(p, id, amt, now = Date.now()) {
    const f = this.foes.get(id | 0), C = this.cfg; amt = +amt;
    if (!f || f.dead || !p || !p.seenPos || !Number.isFinite(amt) || amt <= 0) return null;
    if (this.dist(p, f) > C.reach) return null;
    const h = p.foeHits || (p.foeHits = []); while (h.length && now - h[0].t > 1000) h.shift();
    if (h.length >= HITS_PER_S) return null;
    const spent = h.reduce((a, x) => a + x.a, 0); amt = Math.min(amt, C.hitCap, Math.max(0, C.dpsCap - spent)); if (amt <= 0) return null;
    h.push({ t: now, a: amt });
    f.hp = Math.max(0, f.hp - amt); f.by.set(p.id, (f.by.get(p.id) || 0) + amt); if (!f.tgt) f.tgt = p.id;
    if (f.hp <= 0) this.kill(f, now);
    return f;
  }
  kill(f, now = Date.now()) {
    f.dead = true; f.tgt = 0; f.diedAt = now;
    const st = this.sites.get(f.site); if (st) { st.live.delete(f); if (!st.live.size) st.clearedAt = now; }
    this.deaths = this.deaths || []; this.deaths.push(f);
  }
  remove(f) { this.foes.delete(f.id); }
  // per-player delta frame (null when nothing changed for this player)
  frameFor(p) {
    const C = this.cfg, seen = p.foeSeen || (p.foeSeen = new Map()), s = [], u = [], g = [], d = [], r1 = v => Math.round(v * 10) / 10;
    for (const f of this.deaths || []) if (seen.has(f.id)) { d.push([f.id, f.by.has(p.id) ? 1 : 0]); seen.delete(f.id); }
    for (const f of this.foes.values()) {
      if (f.dead) continue;
      const inside = C.near(p, f);
      if (!inside) { if (seen.has(f.id)) { g.push(f.id); seen.delete(f.id); } continue; }
      const x = r1(f.x), y = r1(f.y), z = r1(f.z), hp = Math.ceil(f.hp), sig = x + ',' + y + ',' + z + ',' + hp + ',' + f.tgt;
      if (!seen.has(f.id)) { s.push([f.id, f.k, x, y, z, hp, Math.ceil(f.max), f.extra]); seen.set(f.id, sig); }
      else if (seen.get(f.id) !== sig) { u.push([f.id, x, y, z, hp, f.tgt]); seen.set(f.id, sig); }
    }
    for (const id of [...seen.keys()]) if (!this.foes.has(id)) { g.push(id); seen.delete(id); }
    if (!s.length && !u.length && !g.length && !d.length) return null;
    const o = { e: 'foes' }; if (s.length) o.s = s; if (u.length) o.u = u; if (g.length) o.g = g; if (d.length) o.d = d; return o;
  }
  endTick() { for (const f of this.deaths || []) this.foes.delete(f.id); this.deaths = []; }
  stats() { return { foes: this.foes.size, sites: [...this.sites.values()].filter(s => s.live.size).length }; }
}
module.exports = { FoeWorld, FOE_HZ, HITS_PER_S };
