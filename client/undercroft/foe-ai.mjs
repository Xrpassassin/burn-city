// Dawnmere foe tactics on top of the existing Enemy state machine (actors.js), Dawnmere Vale only (realm 'world').
// - steering: foes walk around buildings (town footprints), water and cliffs with look-ahead feelers instead of sliding
//   into walls; the detour side is remembered for a moment so they don't dither at a corner
// - patrols: idle foes without a route wander a few metres around where they spawned, pausing between legs
// - flanking: melee foes engaging the hero spread out around them (slots by bearing) instead of stacking in one file
// - retreat: living cowards (Redcaps, wolves, boars, rats) flee once at low health, shouting for help, then rally
// - calling allies: a foe that is engaged pulls idle kin of its faction within earshot into the fight (one hop)
// - leash: foes that are not Dawnmere 2 site foes (those leash in vale-mmo.js) run home, evade hits and heal when dragged
//   too far from where they spawned
// - the Thornmother: telegraphed pounce (a ground ring at the landing spot, then she leaps there) and bite (a cone),
//   and a gap-closing pounce from range; the decals live in foe-fx.js
// Pure where it can be (steerDir, flankBearings, shouldFlee, allies, wanderPoint, shouldLeash, pounceTarget) so node tests
// can drive it with mock foes. Kill switch: ?foeai=0 (foes behave exactly as before).
export const FOEAI = !/[?&]foeai=0(&|$)/.test((globalThis.location && globalThis.location.search) || '');

export const FACTION = { skeleton: 'undead', archer: 'undead', draugr: 'undead', wraith: 'undead', minion: 'undead', boss: 'undead',
  wolf: 'beast', boar: 'beast', alpha: 'beast', spider: 'brood', rat: 'brood', thornmother: 'brood', brigand: 'redcap', cutthroat: 'redcap', chief: 'redcap' };
export const factionOf = k => FACTION[k] || k;
// health fraction below which a living foe breaks and runs (once); undead, spiders and bosses never flee
export const COWARD = { brigand: .22, cutthroat: .28, wolf: .2, boar: .15, rat: .35 };
// foes that fight at range or have their own movement (no flank slots)
export const NO_FLANK = new Set(['archer', 'cutthroat', 'wraith', 'boss', 'thornmother', 'chief']);
export const T = { callR: 14, fleeCallR: 22, fleeS: 3.4, leash: 46, feeler: 3.2, slotR: .85, flankMax: 14, wanderMin: 3, wanderMax: 9, pounceMin: 5, pounceMax: 11, pounceCd: 7, leapMax: 7 };

// ---------- steering
// is a disc of radius r at (x, z) blocked? walkable(x, z) = terrain says yes; foots = [{x, z, r}] building footprints
export function blockedAt(x, z, r, walkable, foots = []) {
  if (!walkable(x, z)) return true;
  for (const f of foots) if (Math.hypot(x - f.x, z - f.z) < f.r + r) return true;
  return false;
}
const ANG = [.45, .9, 1.35, 1.8, 2.4];
// unit direction to walk from (ex, ez) toward (tx, tz) that is clear for the next few metres, or null when boxed in.
// mem: per-foe {side, t} keeps the chosen detour side for a while (no left/right dithering at a corner)
export function steerDir(ex, ez, tx, tz, isBlocked, mem = {}, dt = 0) {
  const dx = tx - ex, dz = tz - ez, d = Math.hypot(dx, dz); if (d < 1e-4) return null;
  const ux = dx / d, uz = dz / d, look = Math.min(d, T.feeler);
  const clear = (a) => { const c = Math.cos(a), s = Math.sin(a), vx = ux * c - uz * s, vz = ux * s + uz * c;
    for (const q of [.4, .9, 1.6, look]) { const k = Math.min(q, look); if (isBlocked(ex + vx * k, ez + vz * k)) return null; } return [vx, vz]; };
  mem.t = Math.max(0, (mem.t || 0) - dt);
  if (!mem.t) { const v = clear(0); if (v) { mem.side = 0; return v; } }
  const sides = mem.side ? [mem.side, -mem.side] : [1, -1];
  // while a detour is held, try the held side first even before the straight line (keeps walking round the corner)
  for (const a of ANG) for (const s of sides) { const v = clear(a * s); if (v) { if (!mem.side || mem.side !== s) { mem.side = s; } mem.t = .8; return v; } }
  if (mem.t) { const v = clear(0); if (v) return v; }
  return null;
}

// ---------- flanking: spread n attackers around the hero, keeping each near its current bearing
// list: [{id, x, z}] -> Map(id -> bearing) where bearing is atan2(dx, dz) from the hero to the slot
export function flankBearings(px, pz, list) {
  const n = list.length, out = new Map(); if (!n) return out;
  const b = list.map(e => ({ id: e.id, a: Math.atan2(e.x - px, e.z - pz) })).sort((p, q) => p.a - q.a);
  if (n === 1) { out.set(b[0].id, b[0].a); return out; }
  const gap = Math.min(Math.PI * 2 / n, 1.5);   // up to ~86° apart; a full ring once there are 5+
  // centre the fan on the circular mean of current bearings, slots in the same angular order as the foes
  let sx = 0, sz = 0; for (const e of b) { sx += Math.sin(e.a); sz += Math.cos(e.a); }
  const mean = Math.atan2(sx, sz);
  // order foes by bearing relative to the mean so the fan maps onto them without crossings
  const rel = b.map(e => ({ id: e.id, r: Math.atan2(Math.sin(e.a - mean), Math.cos(e.a - mean)) })).sort((p, q) => p.r - q.r);
  rel.forEach((e, i) => out.set(e.id, mean + (i - (n - 1) / 2) * gap));
  return out;
}
export const slotPoint = (px, pz, bearing, reach) => [px + Math.sin(bearing) * reach * T.slotR, pz + Math.cos(bearing) * reach * T.slotR];

// ---------- retreat / allies / patrol / leash
export function shouldFlee({ k, hp, max, fled, d }) { const c = COWARD[k]; return !!c && !fled && hp > 0 && hp / max < c && d < 16; }
// idle foes of the same faction within r of (x, z) that a call would bring in
export function allies(e, list, r = T.callR) { const f = factionOf(e.k); return list.filter(m => m !== e && m.alive && !m.aggro && m.state === 'idle' && factionOf(m.k) === f && Math.hypot(m.x - e.x, m.z - e.z) <= r); }
// deterministic wander target n around home (ring wanderMin..wanderMax m), seeded per foe
export function wanderPoint(hx, hz, seed, n) { let h = (seed * 2654435761 + n * 40503) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; const a = (h % 6283) / 1000, r = T.wanderMin + ((h >>> 13) % 1000) / 1000 * (T.wanderMax - T.wanderMin); return [hx + Math.sin(a) * r, hz + Math.cos(a) * r]; }
export function shouldLeash({ homeD, d, leash = T.leash }) { return homeD > leash && d > 8; }
// where the Thornmother lands: ahead of the hero by their velocity over the wind-up, no further than leapMax from her
export function pounceTarget(bx, bz, px, pz, vx = 0, vz = 0, wind = .4) {
  let x = px + vx * wind, z = pz + vz * wind; const dx = x - bx, dz = z - bz, d = Math.hypot(dx, dz);
  if (d > T.leapMax) { x = bx + dx / d * T.leapMax; z = bz + dz / d * T.leapMax; }
  return [x, z];
}

// ---------- per-frame tick (actors.js calls this in the vale; returns true when it handled the frame)
// uses only: e.{k,x,z,hp,max,state,aggro,alive,mm,st,cd,a,G}, e.moveToward/faceTo/place/startAttack, G.{player,enemies,t,sfx,foeSay}
export function tick(e, dt, d) {
  const G = e.G, P = G.player;
  if (!e.aiHome) { e.aiHome = [e.x, e.z]; e.aiSeed = (Math.abs(Math.round(e.x * 7 + e.z * 13)) + 1) | 0; e.aiN = 0; e.aiWait = 1 + (e.aiSeed % 30) / 10; }
  const s = e.state;
  if (s === 'idle') {   // patrol: wander around home unless the game already drives a route (patrol groups, Dawnmere 2 sites)
    if (e.patrol || e.mm || e.k === 'boss') return false;
    if (e.patrolTo && Math.hypot(e.patrolTo[0] - e.x, e.patrolTo[1] - e.z) > 2.5) return false;
    e.aiWait -= dt; if (e.aiWait <= 0) { e.aiN++; e.patrolTo = wanderPoint(e.aiHome[0], e.aiHome[1], e.aiSeed, e.aiN); e.aiWait = 4 + ((e.aiSeed + e.aiN * 7) % 50) / 10; }
    else if (e.patrolTo && Math.hypot(e.patrolTo[0] - e.x, e.patrolTo[1] - e.z) <= 2.5) e.patrolTo = null;
    return false;
  }
  if (s === 'leash' && !e.mm) {   // non-site foes run home evading (takeHit evades in 'leash'), healing on arrival
    const hd = Math.hypot(e.aiHome[0] - e.x, e.aiHome[1] - e.z);
    if (hd < 2) { e.state = 'idle'; e.aggro = false; e.hp = e.max; e.fled = false; e.called = false; e.patrolTo = null; return false; }
    e.moveToward(e.aiHome[0], e.aiHome[1], dt, e.st.spd * 1.35); if (e.a.curName !== 'Running_A') e.a.play('Running_A'); e.place(dt); return true;
  }
  if (s === 'dormant' || s === 'awaken' || s === 'taunt' || s === 'stagger' || s === 'guardhit' || s === 'attack' || s === 'cast' || s === 'blink' || s === 'dead' || s === 'aim' || s === 'shoot' || s === 'leash') return false;
  if (!e.aggro || !P.alive) return false;
  // engaged: call kin once
  if (!e.called) { e.called = true; const al = allies(e, G.enemies); for (const m of al) { m.state = 'chase'; m.aggro = true; m.called = true; } if (al.length && G.sfx) G.sfx('alert', e); }
  // leash (Dawnmere 2 site foes leash in vale-mmo.js)
  if (!e.mm && e.k !== 'boss' && shouldLeash({ homeD: Math.hypot(e.aiHome[0] - e.x, e.aiHome[1] - e.z), d })) { e.state = 'leash'; e.aggro = false; e.atk = null; e.guard = 0; if (G.foeSay) G.foeSay(e, 'Evade'); return false; }
  // retreat once at low health, shouting for help; rally when the run is over
  if (e.aiFlee > 0) {
    e.aiFlee -= dt; if (e.aiFlee <= 0) { e.cd = Math.min(e.cd, .3); return false; }
    const ax = e.x - P.x, az = e.z - P.z, l = Math.hypot(ax, az) || 1; e.moveToward(e.x + ax / l * 6, e.z + az / l * 6, dt, e.st.spd * 1.15); if (e.a.curName !== 'Running_A') e.a.play('Running_A'); e.place(dt); return true;
  }
  if (shouldFlee({ k: e.k, hp: e.hp, max: e.max, fled: e.fled, d })) {
    e.fled = true; e.aiFlee = T.fleeS; e.atk = null; e.guard = 0; if (G.foeSay) G.foeSay(e, 'Flees!');
    for (const m of allies(e, G.enemies, T.fleeCallR)) { m.state = 'chase'; m.aggro = true; m.called = true; }
    return true;
  }
  // the Thornmother closes the gap with a telegraphed pounce
  if (e.k === 'thornmother' && e.cd <= 0 && d > T.pounceMin && d < T.pounceMax && (e.aiPounceCd || 0) <= G.t && e.startAttack && e.pounceAtk) { e.aiPounceCd = G.t + T.pounceCd; e.startAttack(e.pounceAtk); return true; }
  // self-learning tactics (foe-learn.js; ?learnai=0 or Options > Adaptive foes off = skipped)
  if (G.foeLearn && G.foeLearn.steer(e, dt, d)) return true;
  // flank: melee foes take a slot around the hero before closing in
  if (NO_FLANK.has(e.k) || e.think) return false;
  const reach = e.st.reach || 1.9; if (d > T.flankMax) return false;
  if (!G.aiFlank || G.aiFlank.t + .5 < G.t) {
    const melee = G.enemies.filter(m => m.alive && m.aggro && !NO_FLANK.has(m.k) && !m.think && !(m.aiFlee > 0) && m.state === 'chase' && Math.hypot(m.x - P.x, m.z - P.z) < T.flankMax);
    melee.forEach((m, i) => { if (m.aiId == null) m.aiId = (G.aiNextId = (G.aiNextId || 0) + 1); });
    G.aiFlank = { t: G.t, map: flankBearings(P.x, P.z, melee.map(m => ({ id: m.aiId, x: m.x, z: m.z }))) };
  }
  const b = e.aiId != null ? G.aiFlank.map.get(e.aiId) : undefined; if (b == null) return false;
  const cb = Math.atan2(e.x - P.x, e.z - P.z), diff = Math.atan2(Math.sin(b - cb), Math.cos(b - cb));
  if (Math.abs(diff) < .35 && d <= reach * 1.05) return false;   // in its slot and in reach: fight
  let [sx, sz] = slotPoint(P.x, P.z, b, reach);
  if (Math.abs(diff) >= .35) { const nb = cb + Math.max(-.6, Math.min(.6, diff)), rr = Math.max(reach * 1.2, Math.min(d, 6) - .6); sx = P.x + Math.sin(nb) * rr; sz = P.z + Math.cos(nb) * rr; }   // orbit round to the slot instead of cutting through the hero
  else if (Math.hypot(sx - e.x, sz - e.z) < .5) return false;
  e.moveToward(sx, sz, dt, e.st.spd * (d > 6 ? 1 : .9));
  const run = d > 5 ? 'Running_A' : 'Walking_A'; if (e.a.curName !== run) e.a.play(run);
  e.place(dt); return true;
}
