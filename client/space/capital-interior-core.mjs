// Capital-ship boarding: pure rules for the on-foot fight inside an enemy flagship (Dec 10 2026; Derrik: land in the hangar,
// get out easily, fight the hangar crew, push through the corridors to the shield generator and the reactor; Halo-style
// combat: recharging shields + health, grenades, melee, squads with leaders whose crew flee when the leader dies,
// cover-seeking enemies, weapon pickups from the fallen; phone-friendly). Runtime: capital-interior.mjs. No three.js/DOM.
// Floor plan (metres, y up, the hangar mouth at +z): hangar bay → corridor A → (left) shield generator room → corridor B →
// (right) bridge → blast door (opens when the server says the shield is down) → reactor chamber with the core in a pit.
import { FPS_WEAPONS, newAim, fireAim, stepAim, falloff, swapWeapon, headMul, swayOf } from './boarding-gunplay.mjs';

const R = (id, x0, x1, z0, z1, h, room, extra = {}) => Object.freeze({ id, x0, x1, z0, z1, h, room, ...extra });
export const RECTS = Object.freeze([
  R('hangar', -30, 30, -35, 35, 16, 'hangar'),
  R('corA', -3, 3, -86, -35, 4.6, 'corridor'),
  R('genLink', -10, -3, -88, -80, 4.6, 'corridor'),
  R('gen', -36, -10, -98, -70, 11, 'gen'),
  R('corB', -3, 3, -118, -86, 4.6, 'corridor'),
  R('bridgeLink', 3, 8, -108, -102, 4.6, 'corridor'),
  R('bridge', 8, 26, -114, -96, 6, 'bridge'),
  R('blast', -3, 3, -122, -118, 4.6, 'door', { locked: true }),
  R('corC', -3, 3, -135, -122, 4.6, 'corridor'),
  R('reactor', -16, 16, -167, -135, 20, 'reactor'),
]);
// solid things on the floor: crates/consoles (cover: block movement and line of sight below 1.4 m … treated as full
// blockers for sight between torsos), the generator column, the emitter pedestals, the core pit
const B = (x, z, w, d, h = 1.35) => Object.freeze({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });
export const CRATES = Object.freeze([
  B(-12, -10, 3, 2), B(10, -18, 4, 2), B(-8, -24, 2, 2), B(14, 4, 3, 3), B(-18, 10, 2, 4), B(20, -28, 3, 2), B(-22, -26, 2, 3),
  B(1.8, -55, 1.4, 1.4), B(-1.8, -70, 1.4, 1.4),
  B(-27, -73, 2, 2), B(-16, -91, 2, 2), B(-33, -90, 1.5, 3),
  B(1.8, -96, 1.4, 1.4), B(12, -110, 6, 1, 1.1), B(23, -100, 1, 6, 1.1),
  B(-10, -141, 2.2, 2.2), B(10, -141, 2.2, 2.2), B(-11, -161, 2.2, 2.2), B(11, -161, 2.2, 2.2),
]);
export const PILLARS = Object.freeze([{ x: -23, z: -84, r: 3, h: 10.5 }, { x: 0, z: -151, r: 5.5, h: .8 }]);   // generator column, core pit rim (you shoot over it)
export const SHIP_AT = Object.freeze({ x: 0, z: 16 }), SPAWN = Object.freeze({ x: 4.5, z: 6, yaw: 0 });   // yaw 0 = facing −z (the door)
export const EXIT_R = 7;          // stand within 7 m of your ship to take off
export const DOOR_MARKERS = Object.freeze([{ x: 0, z: -35, to: 'Corridor · shield generator' }, { x: -3, z: -84, to: 'Shield generator' }, { x: 0, z: -120, to: 'Reactor (blast door)' }, { x: 3, z: -105, to: 'Bridge' }]);
export const NODES = Object.freeze([{ id: 'n1', x: -33, z: -73, y: 2.2, r: 1.1 }, { id: 'n2', x: -33, z: -95, y: 2.2, r: 1.1 }]);
export const CORE = Object.freeze({ x: 0, z: -151, y: 5, r: 3.4 });
export const TUNE = Object.freeze({
  eye: 1.62, walk: 4.6, run: 7, radius: .42,
  shield: 100, hp: 100, shieldDelay: 3.5, shieldRate: 45, hpDelay: 6, hpRate: 12, respawnS: 3,
  melee: { dmg: 70, range: 2.3, cone: .5, cd: .8 }, nade: { n: 2, max: 4, fuse: 2.2, r: 6.5, dmg: 95, speed: 13, self: .5, cd: .9 },
  node: 260, core: 650, foeDmgK: .5,
});
const POWER_GUNS = { league: ['rifle', 'marksman'], corsairs: ['carbine', 'shotgun'], covenant: ['carbine', 'marksman'], vorr: ['lancer', 'shotgun'], lattice: ['pistol', 'marksman'] };
// squads: room, trigger (player zone), leader + crew positions
const SQUADS = Object.freeze([
  { id: 'hangar', room: 'hangar', at: () => true, leader: [0, -22], crew: [[-10, -28], [9, -26], [-4, -15]] },
  { id: 'corA', room: 'corridor', at: p => p.z < -36, leader: [0, -80], crew: [[1.2, -66], [-1.2, -74]] },
  { id: 'gen', room: 'gen', at: p => p.z < -74 || p.x < -4, leader: [-24, -94], crew: [[-30, -78], [-18, -74], [-14, -94]] },
  { id: 'bridge', room: 'bridge', at: p => p.z < -92, leader: [20, -108], crew: [[14, -98], [22, -100]], marksman: true },
  { id: 'reactor', room: 'reactor', at: (p, w) => w.blastOpen && p.z < -114, leader: [0, -140], crew: [[-12, -150], [12, -150], [-8, -163], [8, -163]] },
]);
export const MAX_ALIVE = 7;

// ---------- geometry ----------
const inRect = (r, x, z, pad = 0) => x >= r.x0 + pad && x <= r.x1 - pad && z >= r.z0 + pad && z <= r.z1 - pad;
export function walkable(w, x, z, pad = TUNE.radius) {
  let ok = false;
  for (const r of RECTS) { if (r.locked && !w.blastOpen) continue; if (inRect(r, x, z, -0.001) && (inRect(r, x, z, pad) || nearInside(w, x, z, pad))) { ok = true; break; } }
  if (!ok) return false;
  for (const c of CRATES) if (x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad) return false;
  for (const c of PILLARS) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
  return true;
}
// a point near a rect edge is still walkable when the padded circle is covered by the union (doorways)
function nearInside(w, x, z, pad) {
  for (const [dx, dz] of [[pad, 0], [-pad, 0], [0, pad], [0, -pad], [pad * .7, pad * .7], [-pad * .7, pad * .7], [pad * .7, -pad * .7], [-pad * .7, -pad * .7]])
    if (!RECTS.some(r => (!r.locked || w.blastOpen) && inRect(r, x + dx, z + dz, -0.001))) return false;
  return true;
}
export const roomAt = (w, x, z) => RECTS.find(r => (!r.locked || w.blastOpen) && inRect(r, x, z, -0.001)) || null;
export const ceilingAt = (w, x, z) => roomAt(w, x, z)?.h || 4.6;
// slide movement: x then z, sub-stepped (no tunnelling through 1 m crates)
export function move(w, b, dx, dz) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .3));
  for (let i = 0; i < n; i++) {
    if (walkable(w, b.x + dx / n, b.z)) b.x += dx / n;
    if (walkable(w, b.x, b.z + dz / n)) b.z += dz / n;
  }
  return b;
}
// line of sight between two floor points at torso height (crates block it, so they are real cover)
export function los(w, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / .45));
  for (let i = 1; i < n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n; if (!walkable(w, x, z, 0) && solidAt(w, x, z, 1.3)) return false; }
  return true;
}
// is there something solid at (x, y, z)? crates and pillars have heights, walls are full height
function solidAt(w, x, z, y) {
  const c = CRATES.find(c => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1); if (c) return y < c.h;
  const pl = PILLARS.find(c => Math.hypot(x - c.x, z - c.z) < c.r); if (pl) return y < pl.h;
  return true;
}
// distance along a 3D ray (origin o at eye height, unit dir d) to the first wall/crate/ceiling
export function wallT(w, o, d, max = 140) {
  for (let t = .3; t < max; t += .25) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < 0 || y > ceilingAt(w, x, z)) return t;
    if (!walkable(w, x, z, 0) && solidAt(w, x, z, y)) return t;
  }
  return max;
}
// ray vs a standing body (vertical capsule ~ cylinder r .45, 0..1.85 m; head above 1.5 m)
export function rayBody(o, d, f) {
  const ox = o.x - f.x, oz = o.z - f.z, a = d.x * d.x + d.z * d.z; if (a < 1e-6) return null;
  const bq = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - .45 * .45, disc = bq * bq - 4 * a * c; if (disc < 0) return null;
  const t = (-bq - Math.sqrt(disc)) / (2 * a); if (t < 0) return null;
  const y = o.y + d.y * t, top = f.lying ? .5 : 1.85; if (y < 0 || y > top) return null;
  return { t, head: !f.lying && y > 1.5 };
}
export function raySphere(o, d, s) { const ox = o.x - s.x, oy = o.y - s.y, oz = o.z - s.z, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - s.r * s.r, h = b * b - c; if (h < 0) return null; const t = -b - Math.sqrt(h); return t >= 0 ? t : null; }

// ---------- waypoint graph (doorways + room hubs) for moving between rooms when there is no straight line ----------
export const NAV = Object.freeze([
  [0, 8], [0, -20], [0, -36], [0, -60], [0, -84], [-6.5, -84], [-14, -84], [-23, -75], [-32, -84], [-23, -93],
  [0, -100], [5.5, -105], [16, -105], [0, -120], [0, -128], [0, -138], [-10, -150], [10, -150], [0, -163],
].map(([x, z], i) => Object.freeze({ i, x, z })));
const NAV_EDGES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 6], [4, 10], [10, 11], [11, 12], [10, 13], [13, 14], [14, 15], [15, 16], [15, 17], [16, 18], [17, 18]];
export const NAV_LINKS = Object.freeze(NAV_EDGES.map(e => Object.freeze(e)));
const ADJ = NAV.map(() => []); for (const [a, b] of NAV_EDGES) { ADJ[a].push(b); ADJ[b].push(a); }
function nearestNode(w, p) { let best = null, bd = Infinity; for (const n of NAV) { if (n.i === 13 && !w.blastOpen) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd && los(w, p, n)) { bd = d; best = n; } } return best; }
// next point to walk to on the way from `a` to `b` (straight if in sight, else along the graph); null = no way
export function nextStep(w, a, b) {
  if (los(w, a, b)) return b;
  const s = nearestNode(w, a), g = nearestNode(w, b); if (!s || !g) return null; if (s === g) return g;
  const prev = new Map([[s.i, -1]]), q = [s.i];
  while (q.length) { const c = q.shift(); if (c === g.i) break; for (const n of ADJ[c]) { if (prev.has(n) || (n === 13 && !w.blastOpen)) continue; prev.set(n, c); q.push(n); } }
  if (!prev.has(g.i)) return null;
  let c = g.i, path = []; while (c !== -1) { path.push(NAV[c]); c = prev.get(c); } path.reverse();
  // skip nodes we can already see past
  let k = 0; while (k + 1 < path.length && los(w, a, path[k + 1])) k++;
  return Math.hypot(path[k].x - a.x, path[k].z - a.z) < .8 && path[k + 1] ? path[k + 1] : path[k];
}

// ---------- world ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
export function createWorld(power = 'league', seed = 1) {
  const guns = POWER_GUNS[power] || POWER_GUNS.league;
  return {
    power, guns, rnd: rng(seed), t: 0, blastOpen: false, phase: 'board', nextId: 1,
    player: { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw, pitch: 0, shield: TUNE.shield, hp: TUNE.hp, lastHit: -99, aim: newAim('rifle'), nades: TUNE.nade.n, meleeCd: 0, nadeCd: 0, down: 0, speed: 0, kills: 0, deaths: 0 },
    foes: [], squads: {}, drops: [], nades: [], tracers: [], events: [],
    nodes: NODES.map(n => ({ ...n, hp: TUNE.node })), core: { ...CORE, hp: TUNE.core }, genDown: false, coreDown: false,
  };
}
function spawnSquad(w, sq) {
  const alive = w.foes.filter(f => f.state !== 'dead').length; if (alive >= MAX_ALIVE) return false;
  const lead = { id: w.nextId++, squad: sq.id, leader: true, x: sq.leader[0], z: sq.leader[1], yaw: Math.PI, hp: 120, maxHp: 120, shield: 100, maxShield: 100, lastHit: -99,
    weapon: sq.marksman ? 'marksman' : w.guns[1], state: 'idle', cool: 1, burst: 0, react: .4 + w.rnd() * .4, alert: false, nades: 1, nadeCd: 6, moveTo: null, coverT: 0, fleeT: 0, deadT: 0, strafe: w.rnd() < .5 ? -1 : 1, ph: 0 };
  w.foes.push(lead);
  for (const [x, z] of sq.crew.slice(0, MAX_ALIVE - alive - 1))
    w.foes.push({ id: w.nextId++, squad: sq.id, leader: false, x, z, yaw: Math.PI, hp: 70, maxHp: 70, shield: 50, maxShield: 50, lastHit: -99, weapon: w.guns[0], state: 'idle', cool: 1.2 + w.rnd(), burst: 0,
      react: .5 + w.rnd() * .5, alert: false, nades: 0, nadeCd: 99, moveTo: null, coverT: 0, fleeT: 0, deadT: 0, strafe: w.rnd() < .5 ? -1 : 1, ph: w.rnd() * 6 });
  w.squads[sq.id] = { leaderId: lead.id, leaderDown: false };
  w.events.push({ e: 'squad', id: sq.id });
  return true;
}
// damage to a body with Halo-style shields: shields soak first, then health
function hurt(b, dmg, t) { const s = Math.min(b.shield, dmg); b.shield -= s; b.hp -= dmg - s; b.lastHit = t; return b.hp <= 0; }
function killFoe(w, f, by = 'player') {
  f.state = 'dead'; f.deadT = w.t; f.hp = 0; w.player.kills++;
  w.events.push({ e: 'kill', id: f.id, leader: f.leader, by });
  // weapon pickup (leaders always, crew 60 %); leaders also drop a grenade
  if (f.leader || w.rnd() < .6) w.drops.push({ id: w.nextId++, x: f.x + .6, z: f.z, weapon: f.weapon, ammo: FPS_WEAPONS[f.weapon].mag, nade: f.leader ? 1 : 0, t: w.t });
  if (f.leader) { const sq = w.squads[f.squad]; if (sq) sq.leaderDown = true; for (const o of w.foes) if (o.squad === f.squad && o.state !== 'dead') { o.state = 'flee'; o.fleeT = 6 + w.rnd() * 2; } w.events.push({ e: 'flee', squad: f.squad }); }
}
// cover: a crate side that hides the foe from the player (LOS from the player blocked), near the foe
function findCover(w, f, p) {
  let best = null, bd = 14;
  for (const c of CRATES) {
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, dx = cx - p.x, dz = cz - p.z, L = Math.hypot(dx, dz) || 1;
    const spot = { x: cx + dx / L * (Math.max(c.x1 - c.x0, c.z1 - c.z0) / 2 + .8), z: cz + dz / L * (Math.max(c.x1 - c.x0, c.z1 - c.z0) / 2 + .8) };
    if (!walkable(w, spot.x, spot.z)) continue;
    const d = Math.hypot(spot.x - f.x, spot.z - f.z); if (d > bd || roomAt(w, spot.x, spot.z) !== roomAt(w, f.x, f.z)) continue;
    if (los(w, p, spot)) continue;
    bd = d; best = spot;
  }
  return best;
}
function stepToward(w, f, to, speed, dt) { const dx = to.x - f.x, dz = to.z - f.z, d = Math.hypot(dx, dz); if (d < .2) return true; const s = Math.min(d, speed * dt); move(w, f, dx / d * s, dz / d * s); f.moving = true; return false; }

// one simulation step. input: { mx, mz (move, local: x right, z forward, -1..1), run, look:{yaw,pitch} (absolute), fire, ads,
// melee, nade, use (pickup / take off), reload }. Returns events since the last step.
export function step(w, dt, input = {}) {
  dt = Math.min(.1, Math.max(0, dt)); w.t += dt; w.events = []; w.tracers = w.tracers.filter(x => w.t - x.t < .12);
  const p = w.player;
  // ---- player
  if (p.down > 0) { p.down -= dt; if (p.down <= 0) { Object.assign(p, { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw, pitch: 0, shield: TUNE.shield, hp: TUNE.hp, lastHit: -99 }); w.events.push({ e: 'respawn' }); } }
  else {
    if (input.look) { p.yaw = input.look.yaw; p.pitch = Math.max(-1.2, Math.min(1.2, input.look.pitch)); }
    const sp = (input.run ? TUNE.run : TUNE.walk) * (p.aim.ads > .5 ? .55 : 1), mx = input.mx || 0, mz = input.mz || 0, m = Math.min(1, Math.hypot(mx, mz));
    const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
    const ox = p.x, oz = p.z; move(w, p, (rx * mx + fx * mz) * sp * dt, (rz * mx + fz * mz) * sp * dt); p.speed = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-4);
    // recharge: shields after a short quiet spell, health slower
    if (w.t - p.lastHit > TUNE.shieldDelay) p.shield = Math.min(TUNE.shield, p.shield + TUNE.shieldRate * dt);
    if (w.t - p.lastHit > TUNE.hpDelay) p.hp = Math.min(TUNE.hp, p.hp + TUNE.hpRate * dt);
    const corr = stepAim(p.aim, dt, { ads: !!input.ads, firing: !!input.fire }); p.pitch += corr.pitch; p.yaw += corr.yaw;
    if (input.reload) { const a = p.aim; if (a.ammo < FPS_WEAPONS[a.id].mag && a.reload <= 0) { a.reload = FPS_WEAPONS[a.id].reload; w.events.push({ e: 'reload' }); } }
    if (input.fire) shoot(w, m);
    p.meleeCd = Math.max(0, p.meleeCd - dt); p.nadeCd = Math.max(0, p.nadeCd - dt);
    if (input.melee && p.meleeCd <= 0) melee(w);
    if (input.nade && p.nadeCd <= 0 && p.nades > 0) throwNade(w, p, true);
    // pickups: same gun = ammo refill + grenade automatically; another gun = offered (input.use swaps)
    for (const dr of w.drops) {
      if (Math.hypot(dr.x - p.x, dr.z - p.z) > 1.8) continue;
      if (dr.nade && p.nades < TUNE.nade.max) { p.nades++; dr.nade = 0; w.events.push({ e: 'pick', what: 'grenade' }); }
      if (dr.weapon === p.aim.id && dr.ammo) { p.aim.ammo = FPS_WEAPONS[p.aim.id].mag; p.aim.reload = 0; dr.ammo = 0; w.events.push({ e: 'pick', what: 'ammo' }); }
    }
    w.drops = w.drops.filter(d => d.ammo || d.nade || d.weapon !== p.aim.id);
    const offer = pickupOffer(w);
    if (input.use && offer) { const old = p.aim.id; p.aim = swapWeapon(p.aim, offer.weapon); offer.weapon = old; offer.ammo = FPS_WEAPONS[old].mag; w.events.push({ e: 'swap', weapon: p.aim.id }); }
  }
  // ---- squads spawn as you reach their part of the ship
  for (const sq of SQUADS) if (!w.squads[sq.id] && sq.at(p, w)) spawnSquad(w, sq);
  // ---- foes
  for (const f of w.foes) {
    f.moving = false;
    if (f.state === 'dead') continue;
    if (w.t - f.lastHit > 5) f.shield = Math.min(f.maxShield, f.shield + 20 * dt);
    const d = Math.hypot(p.x - f.x, p.z - f.z), see = p.down <= 0 && d < 45 && los(w, f, p);
    if (see && !f.alert) { f.react -= dt; if (f.react <= 0) { f.alert = true; f.state = f.state === 'flee' ? 'flee' : 'fight'; } }
    if (f.state === 'flee') {   // leader down: run away from you, no shooting, then rally (worse aim)
      f.fleeT -= dt; const away = { x: f.x + (f.x - p.x) * 3, z: f.z + (f.z - p.z) * 3 }; stepToward(w, f, away, 5.2, dt); f.yaw = Math.atan2(f.x - p.x, -(f.z - p.z));
      if (f.fleeT <= 0) { f.state = 'fight'; f.shaken = true; }
      continue;
    }
    if (!f.alert) continue;
    if (see) f.seen = { x: p.x, z: p.z }; else if (f.state === 'fight' && f.seen) {   // lost you: hunt along the corridors to where you were last seen
      const to = nextStep(w, f, f.seen); if (to) { f.yaw = Math.atan2(to.x - f.x, -(to.z - f.z)); if (stepToward(w, f, to, 3.4, dt) && to === f.seen) f.seen = null; } continue;
    }
    f.yaw = Math.atan2(p.x - f.x, -(p.z - f.z));
    // cover: shields popped or hurt → hide behind the nearest crate that blocks your sight, then peek
    if ((f.shield <= 0 || f.hp < f.maxHp * .5) && f.state === 'fight' && f.coverT <= 0) { const c = findCover(w, f, p); if (c) { f.state = 'cover'; f.moveTo = c; f.coverT = 2 + w.rnd() * 1.5; } }
    if (f.state === 'cover') { const there = stepToward(w, f, f.moveTo, 4.8, dt); if (there) { f.coverT -= dt; if (f.coverT <= 0 || f.shield > f.maxShield * .8) { f.state = 'fight'; f.coverT = -3; } } }
    else {
      f.coverT += dt * (f.coverT < 0 ? 1 : 0);
      // keep a fighting distance and strafe
      const want = f.weapon === 'shotgun' ? 5 : f.weapon === 'marksman' ? 22 : 12;
      const nx = (p.x - f.x) / (d || 1), nz = (p.z - f.z) / (d || 1), side = f.strafe;
      const dx = nx * (d - want) * .6 + -nz * side * 1.4, dz = nz * (d - want) * .6 + nx * side * 1.4, L = Math.hypot(dx, dz) || 1;
      const ox = f.x, oz = f.z; move(w, f, dx / L * 3.2 * dt, dz / L * 3.2 * dt); f.moving = Math.hypot(f.x - ox, f.z - oz) > .01;
      if (!f.moving || w.rnd() < dt * .3) f.strafe = -f.strafe;
    }
    // melee if you are in their face
    if (d < 1.8 && (f.meleeCd = (f.meleeCd || 0) - dt) <= 0 && p.down <= 0) { f.meleeCd = 1.3; hitPlayer(w, 25, f); continue; }
    // grenades (leaders): you camping behind cover at mid range
    f.nadeCd -= dt; if (f.nades > 0 && f.nadeCd <= 0 && d > 6 && d < 20 && !see) { f.nadeCd = 10; f.nades--; throwNade(w, f, false, p); }
    // bursts
    f.cool -= dt;
    if (see && f.cool <= 0 && f.state !== 'cover' && p.down <= 0) {
      const W = FPS_WEAPONS[f.weapon];
      if (f.burst <= 0) f.burst = W.pellets > 1 ? 1 : f.weapon === 'marksman' ? 1 : 3 + (w.rnd() * 3 | 0);
      f.burst--; f.cool = f.burst > 0 ? Math.max(W.rate, .12) : 1.3 + w.rnd() * 1.1;
      const acc = (f.leader ? .52 : .42) * (f.shaken ? .7 : 1);
      const pHit = Math.max(.06, Math.min(.7, acc - d * .009 - Math.min(1, p.speed / 7) * .16 - (p.aim.ads > .5 ? 0 : 0)));
      const hit = w.rnd() < pHit, dmg = W.dmg * W.pellets * TUNE.foeDmgK * falloff(f.weapon, d) * (W.pellets > 1 ? Math.max(.2, 1 - d / 14) : 1);
      w.tracers.push({ t: w.t, from: f.id, a: { x: f.x, y: 1.4, z: f.z }, b: { x: p.x + (hit ? 0 : (w.rnd() - .5) * 2.4), y: TUNE.eye - .2 + (hit ? 0 : (w.rnd() - .5)), z: p.z + (hit ? 0 : (w.rnd() - .5) * 2.4) }, hit, foe: true });
      w.events.push({ e: 'foeShot', id: f.id, hit });
      if (hit) hitPlayer(w, dmg, f);
    }
  }
  // ---- grenades in flight
  for (const g of w.nades) {
    g.t -= dt; g.vy -= 9.8 * dt;
    const nx = g.x + g.vx * dt, nz = g.z + g.vz * dt;
    if (walkable(w, nx, g.z, .1)) g.x = nx; else g.vx *= -.4;
    if (walkable(w, g.x, nz, .1)) g.z = nz; else g.vz *= -.4;
    g.y += g.vy * dt; if (g.y < .12) { g.y = .12; g.vy = Math.abs(g.vy) * .35; g.vx *= .6; g.vz *= .6; }
    if (g.t <= 0) boom(w, g);
  }
  w.nades = w.nades.filter(g => g.t > 0);
  w.drops = w.drops.filter(d => w.t - d.t < 90);
  return w.events;
}
function hitPlayer(w, dmg, f) {
  const p = w.player; if (p.down > 0 || w.god) return;
  const dead = hurt(p, dmg, w.t);
  w.events.push({ e: 'hurt', dmg, from: f ? { x: f.x, z: f.z } : null, shield: p.shield > 0 });
  if (dead) { p.down = TUNE.respawnS; p.deaths++; p.hp = 0; w.events.push({ e: 'down' }); }
}
// your gun: every pellet is a hitscan ray inside the live spread circle (boarding-gunplay → Conquest gunplay-core), first body / objective / wall wins
export function eyeRay(p, dyaw = 0, dpitch = 0) {
  const yaw = p.yaw + dyaw, pitch = p.pitch + dpitch;
  return { o: { x: p.x, y: TUNE.eye, z: p.z }, d: { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) } };
}
function shoot(w, moving) {
  const p = w.player, shot = fireAim(p.aim, { moving, rnd: w.rnd }); if (!shot) return;
  const W = FPS_WEAPONS[p.aim.id]; let hits = 0, kills = 0, head = false, obj = false;
  p.pitch = Math.max(-1.2, Math.min(1.2, p.pitch + shot.kick.pitch)); p.yaw += shot.kick.yaw;   // recoil climbs the view; stepAim pulls part of it back
  w.events.push({ e: 'shot', weapon: p.aim.id, kick: shot.kick });
  const sw = swayOf(p.aim, w.t);   // a scoped gun shoots where the swaying reticle is (the camera draws the same sway)
  for (const [dy, dp] of shot.dirs) {
    const { o, d } = eyeRay(p, dy + sw[0], dp + sw[1]), tw = wallT(w, o, d, W.range * 2);
    let best = null, bt = tw;
    for (const f of w.foes) { if (f.state === 'dead') continue; const h = rayBody(o, d, f); if (h && h.t < bt) { bt = h.t; best = { f, head: h.head }; } }
    for (const n of w.nodes) { if (n.hp <= 0) continue; const t = raySphere(o, d, n); if (t != null && t < bt) { bt = t; best = { n }; } }
    if (w.phase === 'reactor' && !w.coreDown) { const t = raySphere(o, d, w.core); if (t != null && t < bt) { bt = t; best = { core: true }; } }
    w.tracers.push({ t: w.t, a: o, b: { x: o.x + d.x * bt, y: o.y + d.y * bt, z: o.z + d.z * bt }, hit: !!best });
    if (!best) continue;
    const dmg = W.dmg * falloff(p.aim.id, bt);
    if (best.f) { const f = best.f, k = best.head ? headMul(p.aim.id) : 1; hits++; head ||= best.head; f.alert = true; if (f.state === 'idle') f.state = 'fight';
      if (hurt(f, dmg * k, w.t)) { kills++; killFoe(w, f); } }
    else if (best.n) { hits++; obj = true; best.n.hp -= dmg; if (best.n.hp <= 0) nodeDown(w, best.n); }
    else if (best.core) { hits++; obj = true; w.core.hp -= dmg; if (w.core.hp <= 0) coreDown(w); }
  }
  if (hits) w.events.push({ e: 'hit', kills, head, obj });
}
function nodeDown(w, n) {
  n.hp = 0; w.events.push({ e: 'node', id: n.id });
  if (!w.genDown && w.nodes.every(x => x.hp <= 0)) { w.genDown = true; w.events.push({ e: 'gen' }); }
}
function coreDown(w) { if (w.coreDown) return; w.core.hp = 0; w.coreDown = true; w.events.push({ e: 'core' }); }
function melee(w) {
  const p = w.player; p.meleeCd = TUNE.melee.cd; w.events.push({ e: 'melee' });
  const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  for (const f of w.foes) {
    if (f.state === 'dead') continue; const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz);
    if (d > TUNE.melee.range || (dx * fx + dz * fz) / (d || 1) < TUNE.melee.cone) continue;
    f.alert = true; if (f.state === 'idle') f.state = 'fight';
    const back = (Math.sin(f.yaw) * dx + -Math.cos(f.yaw) * dz) / (d || 1) > .3;   // hit from behind (they face away from you) = assassination
    if (hurt(f, back ? 999 : TUNE.melee.dmg, w.t)) killFoe(w, f, 'melee');
    w.events.push({ e: 'hit', kills: f.state === 'dead' ? 1 : 0, melee: true }); return;
  }
  for (const n of w.nodes) if (n.hp > 0 && Math.hypot(n.x - p.x, n.z - p.z) < TUNE.melee.range + n.r) { n.hp -= TUNE.melee.dmg; if (n.hp <= 0) nodeDown(w, n); w.events.push({ e: 'hit', obj: true, melee: true }); return; }
}
function throwNade(w, b, mine, at = null) {
  const T = TUNE.nade;
  if (mine) { b.nades--; b.nadeCd = T.cd; const d = eyeRay(b).d, s = T.speed; w.nades.push({ x: b.x + d.x * .6, y: TUNE.eye - .2, z: b.z + d.z * .6, vx: d.x * s, vy: d.y * s + 3.2, vz: d.z * s, t: T.fuse, mine: true }); w.events.push({ e: 'nade' }); return; }
  const dx = at.x - b.x, dz = at.z - b.z, d = Math.hypot(dx, dz) || 1, tt = T.fuse * .85, vh = d / tt;
  w.nades.push({ x: b.x, y: 1.5, z: b.z, vx: dx / d * vh, vy: 4.6, vz: dz / d * vh, t: T.fuse, mine: false }); w.events.push({ e: 'foeNade', id: b.id });
}
function boom(w, g) {
  const T = TUNE.nade; w.events.push({ e: 'boom', x: g.x, y: g.y, z: g.z, mine: g.mine });
  for (const f of w.foes) { if (f.state === 'dead') continue; const d = Math.hypot(f.x - g.x, f.z - g.z); if (d > T.r || !los(w, g, f)) continue; f.alert = true; if (f.state === 'idle') f.state = 'fight'; if (hurt(f, T.dmg * (1 - d / T.r), w.t)) killFoe(w, f, 'nade'); }
  const p = w.player, d = Math.hypot(p.x - g.x, p.z - g.z); if (d < T.r && los(w, g, p)) hitPlayer(w, T.dmg * (1 - d / T.r) * (g.mine ? T.self : 1), null);
  for (const n of w.nodes) if (n.hp > 0 && Math.hypot(n.x - g.x, n.z - g.z) < T.r) { n.hp -= T.dmg * .6; if (n.hp <= 0) nodeDown(w, n); }
}
export function pickupOffer(w) { const p = w.player; let best = null, bd = 1.8; for (const d of w.drops) { if (d.weapon === p.aim.id) continue; const k = Math.hypot(d.x - p.x, d.z - p.z); if (k < bd) { bd = k; best = d; } } return best; }
export const atShip = w => Math.hypot(w.player.x - SHIP_AT.x, w.player.z - SHIP_AT.z) < EXIT_R;
// the server's phase drives the blast door: open once the shield is down (reactor phase or later)
export function setPhase(w, ph) { w.phase = ph; if ((ph === 'reactor' || ph === 'escape') && !w.blastOpen) { w.blastOpen = true; w.events.push({ e: 'blast' }); } }
// where to go next (objective arrow)
export function objective(w) {
  if (w.phase === 'escape' || w.coreDown) return { x: SHIP_AT.x, z: SHIP_AT.z, text: 'Get back to your ship!' };
  if (!w.genDown) return { x: -23, z: -84, text: 'Destroy the shield generator emitters' };
  if (!w.blastOpen) return { x: 0, z: -118, text: 'Shield down · blast door unlocking…' };
  return { x: CORE.x, z: CORE.z, text: 'Destroy the reactor core' };
}
export { SQUADS };
