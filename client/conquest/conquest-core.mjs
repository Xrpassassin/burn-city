// Ground Conquest (Battlefront II / Xbox Conquest feel), pure rules: no DOM, no three. One planet-surface battlefield per
// war sector, 3 command posts, reinforcement tickets that bleed while one side holds more posts, capture by standing in a
// ring, spawn at owned posts, three classes, AI soldiers on both sides. Shared by the page runtime (conquest.mjs) and the
// tests. Sides: 'p' = the player's faction, 'e' = the enemy power (another faction, the Vorr or the Lattice).
export const RING = 9, FIELD = 120, BLEED_S = 2.5, MAX_S = 480, RESPAWN_S = 4, TICKETS = 150;
import { gunOf, falloff } from './gunplay-core.mjs';
import { TERRAIN, terrainRocks } from './incursion-core.mjs';
import { dressMap, dentAt, segSeg2 } from './incursion-maps.mjs';
import { shieldMax, absorb, regen, onDeath, sees, noise, tactics, tickNades, formSquads, leaderOf, NADES, HEAR_R } from './combat-core.mjs';
// Classes (Battlefront II style): three open from the start, three unlocked with renown (server-recorded, war-core
// RENOWN; in-game only). One ability each (Q / the ability button; AI uses theirs too). unlock = renown needed.
export const CLASSES = Object.freeze({
  trooper: Object.freeze({ id: 'trooper', name: 'Trooper', hp: 100, speed: 5.2, dmg: 11, rate: .16, range: 62, acc: .5, mag: 30, reload: 1.8, unlock: 0,
    blurb: 'Assault rifle · all-rounder', ab: Object.freeze({ id: 'sprint', name: 'Sprint', cd: 14, dur: 4, text: 'Run 60 % faster for 4 s' }) }),
  heavy: Object.freeze({ id: 'heavy', name: 'Heavy', hp: 150, speed: 4.1, dmg: 8, rate: .095, range: 52, acc: .4, mag: 60, reload: 3.0, unlock: 0,
    blurb: 'Machine gun + launcher', ab: Object.freeze({ id: 'rocket', name: 'Launcher', cd: 10, dur: 0, text: 'Next shot is a rocket: 55 splash damage' }) }),
  sniper: Object.freeze({ id: 'sniper', name: 'Sniper', hp: 80, speed: 5.6, dmg: 44, rate: 1.0, range: 115, acc: .72, mag: 5, reload: 2.2, unlock: 0,
    blurb: 'Long-range marksman', ab: Object.freeze({ id: 'focus', name: 'Focus', cd: 12, dur: 6, text: 'Next shot: double damage, steady aim' }) }),
  engineer: Object.freeze({ id: 'engineer', name: 'Engineer', hp: 110, speed: 5.0, dmg: 14, rate: .5, range: 30, acc: .62, mag: 8, reload: 2.0, unlock: 150,
    blurb: 'Shotgun · repairs + ammo', ab: Object.freeze({ id: 'supply', name: 'Supply drop', cd: 18, dur: 0, text: 'Heal 40 + refill ammo for allies within 8 m' }) }),
  officer: Object.freeze({ id: 'officer', name: 'Officer', hp: 100, speed: 5.2, dmg: 16, rate: .3, range: 48, acc: .58, mag: 14, reload: 1.6, unlock: 400,
    blurb: 'Sidearm · aim aura for allies', ab: Object.freeze({ id: 'rally', name: 'Rally', cd: 20, dur: 6, text: 'Allies within 12 m: +25 health, +25 % damage for 6 s' }) }),
  elite: Object.freeze({ id: 'elite', name: 'Vanguard Elite', hp: 220, speed: 6.0, dmg: 15, rate: .12, range: 70, acc: .6, mag: 40, reload: 1.6, unlock: 900,
    blurb: 'Hero-grade armour · one per side', ab: Object.freeze({ id: 'shield', name: 'Overshield', cd: 22, dur: 5, text: 'Take 60 % less damage for 5 s' }), max: 1 }),
});
export const CLASS_IDS = Object.freeze(Object.keys(CLASSES));
export const OLD_CLASS = Object.freeze({ rifleman: 'trooper', scout: 'sniper' });   // saved prefs from the first build
export const AURA_R = 10, SUPPLY_R = 8, RALLY_R = 12, SPLASH_R = 4, ROCKET_DMG = 55;
export const unlocked = (cls, renown) => (CLASSES[cls]?.unlock ?? 1e9) <= (renown | 0);
// gun model per power and class (client/assets/guns, CC-BY-4.0, credits city-credits.html#guns); no launcher model yet:
// the Heavy's launcher fires from its machine gun's body
export const GUNS = Object.freeze({
  league: Object.freeze({ trooper: 'bullpup', heavy: 'heavy-lmg', sniper: 'marksman', engineer: 'scatter-shotgun', officer: 'plasma-pistol', elite: 'sg553' }),
  corsairs: Object.freeze({ trooper: 'sg553', heavy: 'heavy-lmg', sniper: 'marksman', engineer: 'scatter-shotgun', officer: 'plasma-pistol', elite: 'bullpup' }),
  covenant: Object.freeze({ trooper: 'sg553', heavy: 'heavy-lmg', sniper: 'marksman', engineer: 'scatter-shotgun', officer: 'plasma-pistol', elite: 'bullpup' }),
  vorr: Object.freeze({ trooper: 'vorr-lancer', heavy: 'vorr-spitter', sniper: 'vorr-lancer', engineer: 'vorr-spitter', officer: 'vorr-lancer', elite: 'vorr-spitter' }),
  lattice: Object.freeze({ trooper: 'plasma-pistol', heavy: 'scatter-shotgun', sniper: 'marksman', engineer: 'scatter-shotgun', officer: 'plasma-pistol', elite: 'sg553' }),
});
// Sandbox-only equipment. Ranked/online units never receive a secondary slot.
const SIDEARMS = Object.freeze({
  pulse: Object.freeze({ name: 'Pulse sidearm', model: 'plasma-pistol', mag: 10, reload: 1.4, dmg: 12, rate: .26, range: 37, acc: .61 }),
  scatter: Object.freeze({ name: 'Scatter backup', model: 'scatter-shotgun', mag: 4, reload: 1.85, dmg: 24, rate: .52, range: 23, acc: .63 }),
  carbine: Object.freeze({ name: 'Compact carbine', model: 'bullpup', mag: 14, reload: 1.65, dmg: 9, rate: .2, range: 43, acc: .56 }),
});
export function sidearmFor(cls) {
  if (cls === 'heavy' || cls === 'engineer') return SIDEARMS[cls === 'heavy' ? 'scatter' : 'pulse'];
  if (cls === 'officer' || cls === 'sniper' || cls === 'elite') return SIDEARMS.carbine;
  return SIDEARMS.pulse;
}
export function equipSandbox(u) {
  u.gear = { active: false, spare: sidearmFor(u.cls).mag, charges: 2, pending: null };
}
// u.wx = the player's loadout-adjusted weapon stats (loadout-core applyLoadout) while it matches the class
export const weaponOf = u => u.pick ? CLASSES[u.pick.cls] : u.gear?.active ? sidearmFor(u.cls) : u.wx?.id === u.cls ? u.wx : CLASSES[u.cls];   // u.pick = a weapon taken from a fallen enemy (combat-core)
export function swapSandbox(u) {
  if (!u.alive || !u.gear || u.reload > 0 || u.rocket || u.focus) return false;
  [u.mag, u.gear.spare] = [u.gear.spare, u.mag];
  u.gear.active = !u.gear.active;
  u.cd = Math.max(u.cd, .32);
  return true;
}
export const throwableFor = cls => ['engineer', 'sniper', 'officer'].includes(cls) ? 'Disruptor' : 'Pulse grenade';
export function queueSandboxThrow(st, u, yaw) {
  const gear = u.gear;
  if (!u.alive || !gear?.charges || gear.pending || st.over || !Number.isFinite(yaw)) return false;
  let x = u.x, z = u.z;
  for (let d = 2; d <= 20; d += 2) {
    const tx = u.x + Math.sin(yaw) * d, tz = u.z - Math.cos(yaw) * d;
    if (Math.abs(tx) > FIELD || Math.abs(tz) > FIELD || !los(st.map, u, { x: tx, z: tz })) break;
    x = tx; z = tz;
  }
  if (x === u.x && z === u.z) return false;
  gear.charges--;
  gear.pending = { x, z, until: st.t + .65, disrupt: throwableFor(u.cls) === 'Disruptor' };
  return true;
}
export function tickSandboxThrow(st, u) {
  const p = u.gear?.pending;
  if (!p || p.until > st.t) return;
  u.gear.pending = null;
  if (st.over) return;
  for (const v of st.units) {
    if (!v.alive || v.side === u.side || Math.hypot(v.x - p.x, v.z - p.z) > (p.disrupt ? 5 : 4) || !los(st.map, p, v)) continue;
    if (p.disrupt) v.cd = Math.max(v.cd, 1.6);
    else hurt(st, v, 24, u);
  }
  (st.booms ||= []).push({ x: p.x, z: p.z, t: st.t });
  if (st.booms.length > 8) st.booms.shift();
}
export const SURFACE = Object.freeze({ burn: { name: 'Moon dust plain', ground: 0x8a8a86, sky: 0x223044, fog: 0x2a3446 },
  ashfall: { name: 'Ashfall rock shelf', ground: 0x9a6a46, sky: 0x4a2c1e, fog: 0x5a3626 }, crimson: { name: 'Crimson Veil moon', ground: 0x6e3a40, sky: 0x2a0e18, fog: 0x3a1420 } });

export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
export function hash32(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// the battlefield for a sector: 3 posts on a diagonal (attacker A, centre B, defender C), cover rocks (deterministic)
// terrain (Incursions, incursion-core.mjs): an id from TERRAIN reshapes the cover + height scale; none = the classic map
// opts.dress (default on): Incursion map dressing (incursion-maps.mjs: landmarks, lanes, ruins, trenches, wire, craters);
// false (?mapdress=0) = the plain terrain layout from #1169
export function makeMap(sector, terrain = null, opts = {}) {
  const r = rng(hash32('conquest:' + sector)), posts = [{ id: 'A', x: -78, z: 62 }, { id: 'B', x: (r() - .5) * 20, z: (r() - .5) * 20 }, { id: 'C', x: 78, z: -62 }];
  if (terrain && TERRAIN[terrain]) { const T = TERRAIN[terrain], map = { sector, posts, rocks: terrainRocks(terrain, posts, r, { RING, FIELD }), terrain, hk: T.hk, slow: T.slow };
    return opts.dress === false ? map : dressMap(map, rng(hash32('dress:' + sector + ':' + terrain)), { RING, FIELD, heightAt }); }
  const rocks = [];
  for (let i = 0; rocks.length < 22 && i < 400; i++) {
    const x = (r() - .5) * FIELD * 1.8, z = (r() - .5) * FIELD * 1.8, rad = 2.2 + r() * 3.6;
    if (posts.some(p => Math.hypot(p.x - x, p.z - z) < RING + rad + 4)) continue;
    if (rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.r + rad + 3)) continue;
    rocks.push({ x, z, r: rad, h: 1.6 + r() * 3 });
  }
  return { sector, posts, rocks };
}
export const heightAt = (map, x, z) => map.dents?.length ? baseHeight(map, x, z) + dentAt(map.dents, x, z) : baseHeight(map, x, z);   // dents = shell craters (dressed Incursions)
const baseHeight = (map, x, z) => (map.hk ?? 1) * (Math.sin(x * .045 + hash32(map.sector) % 7) * 1.1 + Math.cos(z * .038) * .9 + Math.sin((x + z) * .021) * 1.6);
// cover pieces: rocks are circles at (x, z); dressed walls / sandbag lines / wrecks are capsules (x, z)-(x2, z2) of radius r.
// nearOn(o, x, z) leaves the closest point of o's axis to (x, z) in NP (scratch, no allocation in the hot loops)
export const NP = { x: 0, z: 0 };
export function nearOn(o, x, z) {
  if (o.x2 === undefined) { NP.x = o.x; NP.z = o.z; return NP; }
  const dx = o.x2 - o.x, dz = o.z2 - o.z, t = Math.max(0, Math.min(1, ((x - o.x) * dx + (z - o.z) * dz) / (dx * dx + dz * dz || 1)));
  NP.x = o.x + dx * t; NP.z = o.z + dz * t; return NP;
}
const inField = (v, F = FIELD) => Math.max(-F, Math.min(F, v));   // map.field: Battlefront assault maps are larger (battlefront-maps.mjs)
export function pushOut(map, x, z, rad = .45) {   // slide out of rocks + clamp to the field
  for (let pass = map.dress ? 2 : 1; pass--;)   // dressed maps: a second pass, so joined walls / sandbag arcs can't push you into the next piece
    for (const o of map.rocks) { const c = nearOn(o, x, z), cx = c.x, cz = c.z, dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), m = o.r + rad; if (d < m) { const k = d > 1e-6 ? m / d : 0; x = cx + dx * k || cx + m; z = cz + dz * k; } }
  return [inField(x, map.field), inField(z, map.field)];
}
// is the point (x, y, z) inside solid cover? (rocks: the drawn dodecahedron is ~0.9 r wide and 0.85 h tall at its middle)
export function solidAt(map, x, y, z) {
  for (const o of map.rocks) { const c = nearOn(o, x, z), cx = c.x, cz = c.z, dx = x - cx, dz = z - cz; if (dx * dx + dz * dz < o.r * o.r * .8 && y < heightAt(map, cx, cz) + (o.h || 3) * .85) return true; }
  return false;
}
export function los(map, a, b) {   // line of sight (rocks are tall cylinders)
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  for (const o of map.rocks) {
    if (o.low) continue;   // waist-high cover (sandbags, wire, tank traps): soldiers see and shoot over it
    if (o.x2 !== undefined) { if (segSeg2(a.x, a.z, b.x, b.z, o.x, o.z, o.x2, o.z2) < o.r * o.r * .8) return false; continue; }
    const t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / L2)), px = a.x + dx * t - o.x, pz = a.z + dz * t - o.z; if (px * px + pz * pz < o.r * o.r * .8) return false; }
  return true;
}

// ---------- battle state
// opts: { sector, me (power), foe (power), defend (player side holds B+C), cap (max units incl. humans), bonus (extra p tickets), seed }
export function createBattle(o) {
  // o.map (Battlefront assaults, battlefront-maps.mjs): a prebuilt map with its own posts + starting owners (map.own); o.capMax lifts the 24-soldier cap
  const map = o.map || makeMap(o.sector, o.terrain, { dress: o.dress }), cap = Math.max(4, Math.min(o.capMax || 24, o.cap | 0 || 12));
  const own = map.own || (o.defend ? ['e', 'p', 'p'] : ['p', null, 'e']);
  const st = { map, me: o.me, foe: o.foe, defend: !!o.defend, t: 0, tickets: { p: TICKETS + (o.bonus | 0), e: TICKETS }, bleed: 0, over: null, seq: 1, feed: [],
    posts: map.posts.map((p, i) => ({ ...p, own: own[i], prog: own[i] === 'p' ? 1 : own[i] === 'e' ? -1 : 0, who: '' })), units: [], cap, aim: o.aim !== false, halo: o.halo !== false, shots: [], shotSeq: 0, rand: rng(o.seed || hash32(o.sector + o.me + o.foe)) };
  // AI fills both sides up to cap/2 each (the human slots are taken out of side p's half)
  const per = cap >> 1, humans = Math.max(1, o.humans | 0 || 1);
  for (let i = 0; i < per - humans; i++) addUnit(st, 'p', botClass(st, 'p', i), true);
  for (let i = 0; i < per; i++) addUnit(st, 'e', botClass(st, 'e', i), true);
  for (const u of st.units) spawn(st, u);
  if (st.halo) formSquads(st);
  return st;
}
// bots pick classes too: a fixed opening mix, then (on respawn) st.pickClass(u) from the commander when it has one
const OPENING = ['trooper', 'heavy', 'sniper', 'trooper', 'engineer', 'officer', 'trooper', 'heavy', 'sniper', 'elite', 'trooper', 'engineer'];
export function botClass(st, side, i) { const c = OPENING[i % OPENING.length], C = CLASSES[c]; return C.max && st.units.filter(u => u.side === side && u.cls === c).length >= C.max ? 'trooper' : c; }
const NAMES = { p: ['Vale', 'Ortiz', 'Kade', 'Mira', 'Juno', 'Rask', 'Bly', 'Tamsin', 'Ode', 'Pike', 'Wren', 'Sol'], e: ['Kyx', 'Thrr', 'Vek', 'Ixa', 'Zor', 'Qel', 'Mox', 'Rhi', 'Ul', 'Saz', 'Dro', 'Nyx'] };
export function addUnit(st, side, cls, ai, id = null) {
  const n = st.units.filter(u => u.side === side).length, c = CLASSES[OLD_CLASS[cls] || cls] || CLASSES.trooper;
  const u = { id: id ?? st.seq++, side, cls: c.id, ai, name: ai ? NAMES[side][n % 12] : 'You', x: 0, z: 0, yaw: 0, hp: c.hp, alive: false, respawn: ai ? 0 : 1e9, cd: 0, mag: c.mag, reload: 0, goal: null, goalT: 0, target: null, seekT: 0, moving: false, kills: 0, deaths: 0, caps: 0, abT: 0, buff: null, buffT: 0, rocket: false, focus: false, post: null };
  st.units.push(u); return u;
}
export const spawnPosts = (st, side) => st.posts.filter(p => p.own === side);
// spawn at an owned post (nearest to the front for AI; the player's choice for humans)
export function spawn(st, u, postId = null) {
  let own = spawnPosts(st, u.side); if (st.spawnOk && u.ai) { const ok = own.filter(p => st.spawnOk(u.side, p)); if (ok.length) own = ok; }   // Battlefront: no spawning inside an attacked post
  if (!own.length) return false;
  if (st.tickets[u.side] <= 0) return false;
  let p = own.find(x => x.id === postId);
  if (!p) { const foeAt = st.posts.find(x => x.own !== u.side) || st.posts[1]; p = own.slice().sort((a, b) => Math.hypot(a.x - foeAt.x, a.z - foeAt.z) - Math.hypot(b.x - foeAt.x, b.z - foeAt.z))[0]; }
  const a = st.rand() * Math.PI * 2, d = 2 + st.rand() * (RING - 3); [u.x, u.z] = pushOut(st.map, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
  const rp = u.ai && st.rally ? st.rally(u) : null; if (rp) [u.x, u.z] = pushOut(st.map, rp.x, rp.z);   // Battlefront: squad spawn on a safe squad leader
  if (u.ai && st.pickClass) { const k = st.pickClass(u); if (CLASSES[k] && !(CLASSES[k].max && st.units.some(v => v !== u && v.side === u.side && v.cls === k))) u.cls = k; }
  u.buff = null; u.buffT = 0; u.rocket = u.focus = false; u.spawnT = st.t; u.sup = 0; u.bloom = 0; u.aimId = null; u.aimT = 0; u.react = 0;
  u.shMax = shieldMax(st, u.cls); u.sh = u.shMax; u.shT = -9; u.nades = st.halo === false ? 0 : NADES; u.panicT = 0; u.coverPt = null; u.dodgeT = 0; u.pick = null; u.heard = null;
  const c = CLASSES[u.cls]; u.hp = c.hp; u.alive = true; u.mag = weaponOf(u).mag; u.reload = 0; u.cd = .6; u.target = null; u.goal = null; u.goalT = 0; u.respawn = 0;
  const mid = st.face || st.posts[1]; u.yaw = Math.atan2(mid.x - u.x, -(mid.z - u.z));   // st.face: Battlefront = the active objective
  return true;
}
const say = (st, text) => { st.feed.push({ t: st.t, text }); if (st.feed.length > 6) st.feed.shift(); };
// ---------- AI aim model (Dec 10, 2026; Derrik: "the AI are aiming too well, they should miss a few more shots instead of
// blazing everything instantly"). AI shots sample a real angular error (gaussian, radians) against a soldier-sized hitbox,
// so misses are real misses that fly past (st.shots feeds the bolt FX). The error starts wide when a target is acquired and
// shrinks with time on target (SETTLE_S); a reaction delay comes first (no instant shot on sight or on spawn). Penalties:
// shooter moving, target moving, suppression (near misses), recoil bloom from sustained fire. Bonuses: officer aura, Focus.
// Target: ~25-40 % hits for a basic trooper at mid range (test: conquest-core.test.mjs "aim model"). st.aim === false
// (?groundaim=0) restores the classic hit-chance roll. Players keep the classic roll (they aim with the crosshair).
export const AIM = Object.freeze({
  // s0 = settled spread, s1 = spread on acquiring (rad, 1 sigma, horizontal; vertical is VERT x), react = seconds before
  // the first shot (x 0.75..1.25), bloom = spread added per shot (decays), tau = settle time constant (s)
  trooper: Object.freeze({ s0: .013, s1: .06, react: .55, bloom: .003, tau: .55 }),
  heavy: Object.freeze({ s0: .022, s1: .075, react: .7, bloom: .0025, tau: .7 }),
  sniper: Object.freeze({ s0: .004, s1: .05, react: .95, bloom: .006, tau: 1 }),
  engineer: Object.freeze({ s0: .034, s1: .08, react: .5, bloom: .006, tau: .45 }),
  officer: Object.freeze({ s0: .018, s1: .065, react: .5, bloom: .004, tau: .5 }),
  elite: Object.freeze({ s0: .013, s1: .052, react: .42, bloom: .0025, tau: .45 }),
});
export const HITBOX = Object.freeze({ w: .3, h: .82 }), VERT = .6, JITTER = .3, SPAWN_REACT = .85, SUP_MAX = 1.5;
const gauss = r => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
// seconds an AI soldier needs between seeing a target and the first shot
export function reactionFor(st, u, v) {
  const a = AIM[u.cls] || AIM.trooper; let s = a.react * (.75 + st.rand() * .5) + (u.sup || 0) * .25;
  if (st.t - (u.spawnT ?? -9) < 1.5) s = Math.max(s, SPAWN_REACT);   // fresh off the dropship: look around first
  if (v && st.t - (v.spawnT ?? -9) < 1) s += .3;                       // the target just appeared
  return s;
}
// current 1-sigma angular spread for u shooting at v (pure; tests read it)
export function aimSpread(st, u, v) {
  const a = AIM[u.cls] || AIM.trooper, settle = Math.exp(-Math.max(0, (u.aimT || 0) - (u.react || 0)) / a.tau);
  let s = a.s0 + (a.s1 - a.s0) * settle + (u.bloom || 0);
  if (u.moving) s *= 1.2;
  if (v?.moving) s += .006;
  s *= 1 + (u.sup || 0) * .6;
  if (aura(st, u)) s *= .85;
  if (u.focus) s *= .4;
  if (st.spreadK) s *= st.spreadK[u.side] ?? 1;   // Incursion battle rating
  return s;
}
// shot log for the page FX: { n (seq), t, id (shooter), side, cls, to: [x,y,z], hit, kind: 'bolt'|'rocket', at (target id) }
function logShot(st, u, v, hit, x, y, z, kind = 'bolt') {
  const L = st.shots ||= []; L.push({ n: st.shotSeq = (st.shotSeq || 0) + 1, t: st.t, id: u.id, side: u.side, cls: u.cls, to: [x, y, z], hit, kind, at: v?.id ?? null });
  if (L.length > 48) L.shift();
  noise(st, u, HEAR_R);
}
// where a shot with offsets (dx lateral, dy vertical, metres at the target) ends: on the target when it hits, else past it
function shotEnd(st, u, v, dx, dy, hit) {
  const ax = v.x - u.x, az = v.z - u.z, d = Math.hypot(ax, az) || 1, fx = ax / d, fz = az / d, k = hit ? 1 : 1 + (6 + st.rand() * 10) / d;
  const x = u.x + (ax + -fz * dx) * k, z = u.z + (az + fx * dx) * k, ty = heightAt(st.map, v.x, v.z) + 1.15 + dy;
  const y = hit ? ty : Math.max(heightAt(st.map, x, z) + .05, heightAt(st.map, u.x, u.z) + 1.35 + (ty - heightAt(st.map, u.x, u.z) - 1.35) * k);
  return [x, y, z];
}
function aimedShot(st, u, v, c, d) {
  const a = AIM[u.cls] || AIM.trooper, s = aimSpread(st, u, v), dx = gauss(st.rand) * Math.hypot(s * d, JITTER), dy = gauss(st.rand) * Math.hypot(s * VERT * d, JITTER);   // JITTER: sway/strafe, metres, so close range isn't a laser either
  u.bloom = Math.min(.05, (u.bloom || 0) + a.bloom);
  const focus = u.focus; u.focus = false;
  if (u.rocket) { u.rocket = false; const ax = v.x - u.x, az = v.z - u.z, L = Math.hypot(ax, az) || 1, k = 1 + dy / Math.max(4, d) * 4;   // rockets land short/long + wide
    const bx = u.x + ax * k + -az / L * dx, bz = u.z + az * k + ax / L * dx; logShot(st, u, v, false, bx, heightAt(st.map, bx, bz) + .3, bz, 'rocket'); return splash(st, u, bx, bz); }
  const hit = Math.abs(dx) < HITBOX.w && Math.abs(dy) < HITBOX.h, end = shotEnd(st, u, v, dx, dy, hit);
  logShot(st, u, v, hit, end[0], end[1], end[2]);
  if (!hit) { if (Math.hypot(dx, dy) < 2.5) v.sup = Math.min(SUP_MAX, (v.sup || 0) + .25); return 0; }
  v.sup = Math.min(SUP_MAX, (v.sup || 0) + .15);
  return hurt(st, v, c.dmg * falloff(gunOf(u.cls, !!u.gear?.active), d) * (focus ? 2 : 1) * (u.buff === 'rally' && u.buffT > st.t ? 1.25 : 1), u);
}
// damage of one hit from u on v at distance d (falloff per weapon, headshots, Focus, Rally); the player's gunplay ray uses it
export function playerDamage(st, u, v, d, head = false, g = gunOf(u.cls, !!u.gear?.active), focus = u.focus) {
  return weaponOf(u).dmg * falloff(g, d) * (head ? g.head : 1) * (focus ? 2 : 1) * (u.buff === 'rally' && u.buffT > st.t ? 1.25 : 1);
}
// one shot from u at v (already in range + LOS); returns damage dealt (0 = miss)
export function shoot(st, u, v, bonusAcc = 0) {
  const c = weaponOf(u); if (!u.alive || !v?.alive || u.reload > 0 || u.cd > 0 || u.mag <= 0) return -1;
  u.cd = c.rate; u.mag--; if (u.mag <= 0) u.reload = c.reload;
  const d = Math.hypot(v.x - u.x, v.z - u.z); if (d > c.range) return 0;
  if (u.ai && st.aim !== false) return aimedShot(st, u, v, c, d);
  if (u.rocket) { u.rocket = false; logShot(st, u, v, true, v.x, heightAt(st.map, v.x, v.z) + .3, v.z, 'rocket'); return splash(st, u, v.x, v.z); }   // classic: rockets don't miss the ground
  const focus = u.focus; u.focus = false;
  const p = Math.max(.08, Math.min(.95, c.acc + bonusAcc + aura(st, u) + (focus ? .3 : 0) - d / c.range * .45 - (v.moving ? .08 : 0)));
  const hit = st.rand() <= p, j = hit ? 0 : (st.rand() < .5 ? -1 : 1) * (.5 + st.rand()), end = shotEnd(st, u, v, j, hit ? 0 : (st.rand() - .5), hit);
  logShot(st, u, v, hit, end[0], end[1], end[2]);
  if (!hit) return 0;
  return hurt(st, v, c.dmg * (focus ? 2 : 1) * (u.buff === 'rally' && u.buffT > st.t ? 1.25 : 1), u);
}
// officer aura: +0.1 accuracy within AURA_R of a living friendly officer (not the officer himself)
export function aura(st, u) { for (const o of st.units) if (o !== u && o.alive && o.side === u.side && o.cls === 'officer' && (o.x - u.x) ** 2 + (o.z - u.z) ** 2 <= AURA_R * AURA_R) return .1; return 0; }
export function splash(st, u, x, z) {
  let tot = 0; for (const v of st.units) { if (v.side === u.side || !v.alive) continue; const d = Math.hypot(v.x - x, v.z - z); if (d <= SPLASH_R) tot += hurt(st, v, Math.round(ROCKET_DMG * (1 - d / SPLASH_R * .6)), u); }
  (st.booms ||= []).push({ x, z, t: st.t, side: u.side, rocket: true }); if (st.booms.length > 8) st.booms.shift();
  return tot;
}
// one ability per class; returns true when it fired (cooldown in u.abT, seconds of battle time)
export function ability(st, u) {
  const c = CLASSES[u.cls], a = c?.ab; if (!a || !u.alive || u.abT > st.t) return false;
  u.abT = st.t + a.cd;
  if (a.id === 'sprint' || a.id === 'shield') { u.buff = a.id; u.buffT = st.t + a.dur; }
  else if (a.id === 'rocket') u.rocket = true;
  else if (a.id === 'focus') u.focus = true;
  else if (a.id === 'supply') { for (const v of st.units) if (v.alive && v.side === u.side && (v.x - u.x) ** 2 + (v.z - u.z) ** 2 <= SUPPLY_R * SUPPLY_R) { const C = CLASSES[v.cls]; v.hp = Math.min(C.hp, v.hp + 40); v.mag = weaponOf(v).mag; v.reload = 0; } }
  else if (a.id === 'rally') { for (const v of st.units) if (v.alive && v.side === u.side && (v.x - u.x) ** 2 + (v.z - u.z) ** 2 <= RALLY_R * RALLY_R) { v.hp = Math.min(CLASSES[v.cls].hp, v.hp + 25); v.buff = 'rally'; v.buffT = st.t + a.dur; } }
  if (!u.ai || st.feedAb) say(st, `${u.name}: ${a.name}`);
  return true;
}
export const speedOf = (st, u) => (u.wx?.id === u.cls ? u.wx.speed : CLASSES[u.cls].speed) * (u.buff === 'sprint' && u.buffT > st.t ? 1.6 : 1) * (st.map.slow ?? 1) * (u.slowT > st.t ? .65 : 1);   // terrain mud + leg crit (Incursions)
export function hurt(st, v, dmg, by = null) {
  if (!v.alive) return 0; if (v.buff === 'shield' && v.buffT > st.t) dmg *= .4; if (st.toughK) dmg *= st.toughK[v.side] ?? 1; const total = dmg; dmg = absorb(st, v, dmg); v.hp -= dmg;
  if (v.hp > 0 && st.crit) st.crit(st, v, dmg, by);   // Incursion component crits (jam / leg)
  if (v.hp <= 0) { v.hp = 0; v.alive = false; v.deaths++; v.respawn = RESPAWN_S; st.tickets[v.side] = Math.max(0, st.tickets[v.side] - 1); if (by) { by.kills++; if (!by.ai || !v.ai) say(st, `${by.name} ✖ ${v.name}`); } onDeath(st, v); }
  return total;
}
export function reload(u) { const c = weaponOf(u); if (u.alive && u.reload <= 0 && u.mag < c.mag) u.reload = c.reload; }
// AI + capture + tickets for dt seconds. humans = units controlled elsewhere (positions/firing applied by the runtime)
export function step(st, dt) {
  if (st.over) return st;
  st.t += dt;
  for (const u of st.units) {
    if (u.cd > 0) u.cd -= dt;
    if (u.sup) u.sup = Math.max(0, u.sup - dt * .5);
    if (u.bloom) u.bloom *= Math.exp(-dt * 4);
    if (u.alive && u.shMax) regen(st, u, dt);
    if (u.reload > 0) { u.reload -= dt; if (u.reload <= 0) { u.reload = 0; u.mag = weaponOf(u).mag; } }
    if (!u.alive) { if (u.ai && !u.bench && (u.respawn -= dt) <= 0) spawn(st, u); continue; }
    if (u.ai) think(st, u, dt);
  }
  if (st.halo !== false) tickNades(st, dt);
  capture(st, dt);
  if (st.rules) { st.rules(st, dt); return st; }   // Battlefront assaults (battlefront-core.mjs): staged objectives decide the battle (no bleed)
  // bleed: the side holding fewer posts loses a ticket every BLEED_S (faster the more posts it is behind)
  const np = st.posts.filter(p => p.own === 'p').length, ne = st.posts.filter(p => p.own === 'e').length;
  if (np !== ne) { st.bleed += dt * Math.abs(np - ne); while (st.bleed >= BLEED_S) { st.bleed -= BLEED_S; const s = np > ne ? 'e' : 'p'; st.tickets[s] = Math.max(0, st.tickets[s] - 1); } } else st.bleed = 0;
  // victory: tickets out, or no posts and nobody left standing, or time (more tickets wins)
  for (const s of ['p', 'e']) {
    const o = s === 'p' ? 'e' : 'p';
    if (st.tickets[s] <= 0 || (!st.posts.some(p => p.own === s) && !st.units.some(u => u.side === s && u.alive))) { st.over = { win: o, why: st.tickets[s] <= 0 ? 'tickets' : 'posts', t: st.t }; break; }
  }
  if (!st.over && st.t >= MAX_S) st.over = { win: st.tickets.p >= st.tickets.e ? 'p' : 'e', why: 'time', t: st.t };
  return st;
}
function capture(st, dt) {
  for (const p of st.posts) {
    let np = 0, ne = 0;
    for (const u of st.units) if (u.alive && (u.x - p.x) ** 2 + (u.z - p.z) ** 2 <= RING * RING) { if (u.side === 'p') np++; else ne++; }
    p.who = np && ne ? 'both' : np ? 'p' : ne ? 'e' : '';
    if (p.lock || !np === !ne) continue;   // p.lock: a Battlefront post outside the current stage (or already taken) can't change hands   // empty or contested: frozen
    const dir = np ? 1 : -1, rate = (.11 + .045 * Math.min(3, np || ne)) * dt;
    const before = p.own; p.prog = Math.max(-1, Math.min(1, p.prog + dir * rate));
    if (p.own === 'p' && p.prog <= 0) p.own = null; else if (p.own === 'e' && p.prog >= 0) p.own = null;
    if (p.prog >= 1) p.own = 'p'; else if (p.prog <= -1) p.own = 'e';
    if (p.own !== before) { say(st, p.own ? `Post ${p.id} captured by ${p.own === 'p' ? 'your side' : 'the enemy'}` : `Post ${p.id} neutralised`);
      if (p.own) for (const u of st.units) if (u.alive && u.side === p.own && (u.x - p.x) ** 2 + (u.z - p.z) ** 2 <= RING * RING) u.caps++; }
  }
}
function think(st, u, dt) {
  const c = CLASSES[u.cls];
  // Only the offline gadget lab supplies this extra visibility check.
  const current = st.canNotice && u.target != null && st.units.find(v => v.id === u.target);
  if (current && !st.canNotice(u, current, Math.hypot(current.x - u.x, current.z - u.z))) {
    u.target = null;
    u.seekT = 0;
  }
  // targets: nearest visible enemy in range, rechecked every 0.4 s
  if ((u.seekT -= dt) <= 0) {
    u.seekT = .4 + st.rand() * .2; let best = null, bd = c.range;
    for (const v of st.units) { if (v.side === u.side || !v.alive) continue; const d = Math.hypot(v.x - u.x, v.z - u.z); if (d < bd && (!st.canNotice || st.canNotice(u, v, d)) && sees(st, u, v, d) && los(st.map, u, v)) { bd = d; best = v; } }
    u.target = best ? best.id : null;
  }
  const tgt = u.target != null ? st.units.find(v => v.id === u.target && v.alive) : null;
  // aim bookkeeping: a new target restarts the reaction delay and the settle clock
  if ((tgt?.id ?? null) !== u.aimId) { u.aimId = tgt?.id ?? null; u.aimT = 0; u.react = tgt ? reactionFor(st, u, tgt) : 0; } else if (tgt) u.aimT += dt;
  // goal post every ~4 s: the commander's post for this soldier (u.post, commander.mjs) when it has one, else the nearest
  // post not ours (or being taken from us), else hold a random own post
  const ordered = (u.post && st.posts.find(p => p.id === u.post)) || u.wp || null;   // u.wp: a Battlefront squad waypoint {id, x, z, r} (battlefront-core.mjs)
  if ((u.goalT -= dt) <= 0 || !u.goal || (ordered && u.goalPost !== ordered.id)) {
    u.goalT = 3 + st.rand() * 3;
    if (ordered) { const a = st.rand() * Math.PI * 2, d = st.rand() * Math.max(.5, (ordered.r ?? RING) - 2); u.goal = { x: ordered.x + Math.cos(a) * d, z: ordered.z + Math.sin(a) * d }; u.goalPost = ordered.id; }
    else {
    u.goalPost = null;
    const want = st.posts.filter(p => p.own !== u.side || (u.side === 'p' ? p.prog < 1 : p.prog > -1));
    const pool = want.length ? want : st.posts;
    const p = pool.slice().sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z))[st.rand() < .75 ? 0 : Math.min(pool.length - 1, 1)];
    const a = st.rand() * Math.PI * 2, d = st.rand() * (RING - 2); u.goal = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d };
    }
  }
  // squads: grunts keep near their leader (loose wedge); a soldier who heard gunfire and has nothing to shoot goes to look
  if (st.halo !== false && !tgt) {
    const L = !u.lead && leaderOf(st, u);
    if (L && L.alive && L !== u && Math.hypot(L.x - u.x, L.z - u.z) > 14) { const k = (u.id % 3) - 1; u.goal = { x: L.x - Math.sin(L.yaw) * 3 + Math.cos(L.yaw) * k * 3, z: L.z + Math.cos(L.yaw) * 3 + Math.sin(L.yaw) * k * 3 }; u.goalT = Math.max(u.goalT, 1.5); }
    else if (u.heard && st.t - u.heard.t < 6 && !ordered && Math.hypot(u.heard.x - u.x, u.heard.z - u.z) > 4) { u.goal = { x: u.heard.x, z: u.heard.z }; u.goalT = Math.max(u.goalT, 2); }
  }
  // abilities: bots use theirs when it helps (cheap checks, no extra scans beyond the target already found)
  if (u.abT <= st.t && (tgt || u.hp < c.hp * .5)) {
    const a = c.ab.id, d = tgt ? Math.hypot(tgt.x - u.x, tgt.z - u.z) : 1e9;
    if ((a === 'rocket' && d < c.range * .8) || (a === 'focus' && d > 40) || (a === 'shield' && tgt) || ((a === 'supply' || a === 'rally') && (u.hp < c.hp * .6 || u.mag < c.mag * .3)) || (a === 'sprint' && !tgt)) ability(st, u);
  } else if (c.ab.id === 'sprint' && u.abT <= st.t && !tgt && u.goal && Math.hypot(u.goal.x - u.x, u.goal.z - u.z) > 40) ability(st, u);
  let mx = 0, mz = 0, sp = speedOf(st, u);
  if (tgt && st.halo !== false) {   // Halo-style tactics (combat-core): melee, dodge, grenades, cover, flank, panic
    u.yaw = Math.atan2(tgt.x - u.x, -(tgt.z - u.z));
    const d = Math.hypot(tgt.x - u.x, tgt.z - u.z), o = tactics(st, u, tgt, d, c, dt);
    if (o.fire && u.cd <= 0 && u.reload <= 0 && (st.aim === false || u.aimT >= u.react)) shoot(st, u, tgt);
    mx = o.mx; mz = o.mz; sp *= o.sp;
  } else if (tgt) {
    u.yaw = Math.atan2(tgt.x - u.x, -(tgt.z - u.z));
    if (u.cd <= 0 && u.reload <= 0 && (st.aim === false || u.aimT >= u.react)) shoot(st, u, tgt);
    const d = Math.hypot(tgt.x - u.x, tgt.z - u.z); sp *= .45;   // fight while advancing slowly, strafing a little
    const side = Math.sin(st.t * 1.3 + u.id) * .6; mx = Math.sin(u.yaw + Math.PI / 2) * side; mz = -Math.cos(u.yaw + Math.PI / 2) * side;
    if (d > c.range * .6) { mx += Math.sin(u.yaw); mz -= Math.cos(u.yaw); }
  } else if (u.goal) {
    const g = st.route ? st.route(u, u.goal) : u.goal;   // Battlefront maps: nav-node routing through doors/gates
    const dx = g.x - u.x, dz = g.z - u.z, d = Math.hypot(dx, dz);
    if (d > 1.2) { mx = dx / d; mz = dz / d; u.yaw = Math.atan2(dx, -dz); }
  }
  // Battlefront squads keep pushing for their waypoint under fire (u.bfPush from battlefront-core assignSquads), routed round walls
  if (tgt && u.bfPush && u.goal && u.hp > CLASSES[u.cls].hp * .35 && !(u.panicT > st.t)) {
    const g = st.route ? st.route(u, u.goal) : u.goal, gx = g.x - u.x, gz = g.z - u.z, gl = Math.hypot(gx, gz);
    if (gl > 2.5) { mx += gx / gl * u.bfPush; mz += gz / gl * u.bfPush; sp = Math.max(sp, speedOf(st, u) * .72); }
  }
  if (st.map.dress || st.map.bf) [mx, mz] = unstick(st, u, mx, mz, !!tgt && !u.bfPush);
  const l = Math.hypot(mx, mz); u.moving = l > .05;
  if (u.moving) {
    let nx = u.x + mx / l * sp * dt, nz = u.z + mz / l * sp * dt;
    // steer round rocks: if blocked, slide along the rock
    for (const o of st.map.rocks) { const c = nearOn(o, nx, nz), dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz); if (d < o.r + .6) { const tx = -dz / (d || 1), tz = dx / (d || 1), s = (mx * tx + mz * tz) >= 0 ? 1 : -1; nx = u.x + tx * s * sp * dt; nz = u.z + tz * s * sp * dt; } }
    [u.x, u.z] = pushOut(st.map, nx, nz);
  }
}
// dressed Incursion maps (walls, ruins, trench parapets): a soldier that has wanted to move but made < 1 m of progress in
// 1.5 s picks a sidestep detour (8 m along the blocking wall, alternating sides) for 1.6 s, then tries its goal again.
// Classic / undressed maps never call this.
function unstick(st, u, mx, mz, fighting) {
  const want = Math.hypot(mx, mz) > .05;
  if (u.detour && u.detour.until > st.t) { const dx = u.detour.x - u.x, dz = u.detour.z - u.z, d = Math.hypot(dx, dz); if (d > .8) return [dx / d, dz / d]; u.detour = null; }
  if (!u.chk || !want) { u.chk = { x: u.x, z: u.z, t: st.t }; return [mx, mz]; }
  if (st.t - u.chk.t < 1.5) return [mx, mz];
  const moved = Math.hypot(u.x - u.chk.x, u.z - u.chk.z); u.chk = { x: u.x, z: u.z, t: st.t };
  if (moved > 1 || fighting) return [mx, mz];
  u.unstuck = (u.unstuck || 0) + 1; const l = Math.hypot(mx, mz) || 1, s = u.unstuck % 2 ? 1 : -1, back = .45;
  const [x, z] = pushOut(st.map, u.x + (-mz / l * s - mx / l * back) * 8, u.z + (mx / l * s - mz / l * back) * 8, .6);
  u.detour = { x, z, until: st.t + 1.6 };
  return [u.detour.x - u.x, u.detour.z - u.z];
}
// real players fill AI slots: with n humans on side p, that many of side p's AI soldiers stand down (benched AI leave the
// field without costing a ticket and come back when a player leaves). Returns the number of AI soldiers on duty for p.
export function setHumans(st, n) {
  const ai = st.units.filter(u => u.side === 'p' && u.ai), want = Math.max(0, (st.cap >> 1) - Math.max(1, n | 0));
  ai.forEach((u, i) => { const b = i >= want; if (b && !u.bench) { u.bench = true; u.alive = false; u.respawn = 0; } else if (!b && u.bench) { u.bench = false; u.respawn = 0; } });
  return Math.min(ai.length, want);
}
// compact snapshot for co-op (host → guests) and its inverse; ~25 bytes per unit
export function snapshot(st) {
  return { t: +st.t.toFixed(1), tk: [st.tickets.p, st.tickets.e], po: st.posts.map(p => [p.own === 'p' ? 1 : p.own === 'e' ? -1 : 0, +p.prog.toFixed(3)]), ov: st.over ? st.over.win : 0,
    u: st.units.filter(u => u.ai).map(u => [u.id, u.side === 'p' ? 1 : 0, CLASS_IDS.indexOf(u.cls), +u.x.toFixed(1), +u.z.toFixed(1), +u.yaw.toFixed(2), Math.round(u.hp), u.alive ? 1 : 0, u.moving ? 1 : 0]),
    nd: (st.nades || []).slice(0, 8).map(n => [n.id, +n.x.toFixed(1), +n.y.toFixed(1), +n.z.toFixed(1), +n.vx.toFixed(1), +n.vy.toFixed(1), +n.vz.toFixed(1), +n.fuse.toFixed(2), n.side === 'p' ? 1 : 0, n.by]),
    dr: (st.drops || []).slice(-8).map(d => [d.id, +d.x.toFixed(1), +d.z.toFixed(1), CLASS_IDS.indexOf(d.cls), +(d.until - st.t).toFixed(1)]) };   // weapons on the ground   // live grenades (Halo combat) so guests see them fly
}
export function applySnapshot(st, s) {
  if (!s || !Array.isArray(s.u) || !Array.isArray(s.po)) return st;
  st.t = +s.t || st.t; st.tickets.p = s.tk?.[0] ?? st.tickets.p; st.tickets.e = s.tk?.[1] ?? st.tickets.e;
  s.po.slice(0, st.posts.length).forEach(([o, pr], i) => { st.posts[i].own = o === 1 ? 'p' : o === -1 ? 'e' : null; st.posts[i].prog = Math.max(-1, Math.min(1, +pr || 0)); });
  const seen = new Set();
  for (const a of s.u.slice(0, 48)) {   // 48: Battlefront assaults field up to 40 AI
    const [id, side, ci, x, z, yaw, hp, alive, mv] = a; seen.add(id);
    let u = st.units.find(v => v.id === id && v.ai); if (!u) u = addUnit(st, side ? 'p' : 'e', CLASS_IDS[ci] || 'rifleman', true, id);
    Object.assign(u, { x: +x, z: +z, yaw: +yaw, hp: +hp, alive: !!alive, moving: !!mv });
  }
  st.units = st.units.filter(u => !u.ai || seen.has(u.id));
  // grenades: the host's list, minus the ones this guest threw itself (st.selfGhost = its ghost id there; drawn locally)
  if (Array.isArray(s.nd)) st.nades = [...(st.nades || []).filter(n => n.local), ...s.nd.slice(0, 8).filter(a => a[9] !== st.selfGhost).map(([id, x, y, z, vx, vy, vz, fuse, side, by]) => ({ id, x: +x, y: +y, z: +z, vx: +vx, vy: +vy, vz: +vz, fuse: +fuse, side: side ? 'p' : 'e', by }))];
  if (Array.isArray(s.dr)) { const taken = st.dropsTaken ||= new Set(); st.drops = s.dr.slice(0, 8).filter(a => !taken.has(a[0]) && CLASS_IDS[a[3]]).map(([id, x, z, ci, left]) => ({ id, x: +x, z: +z, cls: CLASS_IDS[ci], side: 'e', until: st.t + Math.max(0, Math.min(30, +left || 0)) })); }
  if (s.ov && !st.over) st.over = { win: s.ov, why: 'host', t: st.t };
  return st;
}
// end-of-battle awards for one soldier (cosmetic; Battlefront II style)
export function medals(st, u) {
  const out = [], top = Math.max(0, ...st.units.filter(v => v.side === u.side && v !== u).map(v => v.kills));
  if (u.kills >= 3 && u.kills >= top) out.push('🎖 Top gun');
  if (u.caps >= 2) out.push('⚑ Post taker'); else if (u.caps === 1) out.push('⚑ Flag raiser');
  if (u.kills >= 5 && u.deaths === 0) out.push('🛡 Untouchable');
  if (u.kills >= 10) out.push('★ Veteran');
  if (st.over?.win === u.side && st.tickets[u.side] <= 20) out.push('⏳ Last stand');
  return out.length ? out : ['· No medals this time'];
}
