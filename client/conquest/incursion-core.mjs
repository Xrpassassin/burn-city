// Incursions (Dec 27, 2026; Derrik: "can you change ground battles into what we need? And name them something better
// maybe. Maybe something like (area and terrain) incursion"). Pure rules layered on the Ground Conquest core
// (conquest-core.mjs): no three.js, no DOM. Ideas only; nothing is copied from the games named below.
//
//  - Naming: every battle is "<Area> <Terrain> Incursion" from where it is fought: the sector gives the area word, and its
//    terrain comes from a small per-sector pool that rotates by UTC day (so a sector does not always play the same ground).
//  - Terrain (small, layout only): height amplitude, how many / how tall the cover rocks are, canyon walls, a crater rim,
//    marsh mud that slows everyone a little. Fed to makeMap/heightAt/speedOf through map fields (hk, slow).
//  - Battlefront II Conquest core is the existing conquest-core (posts, rings, tickets, bleed, respawn at posts, time cap).
//  - Mount & Blade: you lead the first friendly squad (it follows you when it has nothing to shoot); per-battle renown is the
//    existing server path (war-battle-end, per battle + daily cap). The HUD shows your party.
//  - Enlisted: when you go down and a squadmate is still standing, you take over that soldier at once (up to SWAPS per
//    deployment); the squadmate's slot refills from a post later, as a normal respawn.
//  - War Thunder: a battle rating from your renown + class scales enemy toughness/accuracy (st.toughK / st.spreadK), and hits
//    can crit a component: weapon jammed (forced reload) or leg hit (slowed).
// Kill switch: page ?incursion=0 (old Ground Conquest everywhere), server INCURSIONS=0 (the war view says incursion:false,
// the space prompt adds ?incursion=0 and the page turns the rules off). Internal ids/routes stay "conquest".
import { battleRating as spaceBR, rollCrit as spaceCrit, CQ } from '../space/space-conquest-core.mjs';
export const AREAS = Object.freeze({
  'burn-drift': 'Iron', 'burn-belt': 'Scrapfall', 'burn-moon': 'Frost', 'ash-field': 'Ashen',
  'ash-gate': 'Ember', 'cri-gate': 'Redline', 'cri-shoals': 'Saltveil',
});
const POOLS = Object.freeze({
  'burn-drift': ['ridge', 'flats'], 'burn-belt': ['crater', 'canyon'], 'burn-moon': ['canyon', 'crater'], 'ash-field': ['ridge', 'flats'],
  'ash-gate': ['marsh', 'canyon'], 'cri-gate': ['dunes', 'canyon'], 'cri-shoals': ['marsh', 'dunes'],
});
// hk = terrain height scale, rocks = cover count, rh = rock height scale, rr = rock radius scale, slow = move speed factor
export const TERRAIN = Object.freeze({
  ridge: Object.freeze({ name: 'Ridge', hk: 1.8, rocks: 26, rh: 1.35, rr: 1, slow: 1, tint: 0x6a5a4a, blurb: 'High ground and tall cover' }),
  dunes: Object.freeze({ name: 'Dunes', hk: 1.4, rocks: 12, rh: .55, rr: 1.3, slow: .94, tint: 0xc9a46a, blurb: 'Open sand, long sightlines' }),
  marsh: Object.freeze({ name: 'Marsh', hk: .45, rocks: 16, rh: .7, rr: .8, slow: .86, tint: 0x4a5a3a, blurb: 'Mud slows every soldier' }),
  canyon: Object.freeze({ name: 'Canyon', hk: 1.2, rocks: 12, rh: 1.6, rr: 1, slow: 1, walls: true, tint: 0x8a5a3a, blurb: 'Rock walls funnel the fight' }),
  crater: Object.freeze({ name: 'Crater', hk: .9, rocks: 10, rh: 1.1, rr: 1, slow: 1, rim: true, tint: 0x5a5a5e, blurb: 'A rim ring guards the centre post' }),
  flats: Object.freeze({ name: 'Flats', hk: .6, rocks: 10, rh: .9, rr: 1, slow: 1, tint: 0x9a8a72, blurb: 'Little cover, fast captures' }),
});
export const TERRAIN_IDS = Object.freeze(Object.keys(TERRAIN));
export const SWAPS = 3;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const dayOf = (ms = Date.now()) => Math.floor(ms / 86400000);
export function terrainFor(sector, day = dayOf(), force = null) {
  if (force && Object.hasOwn(TERRAIN, force)) return force;
  const pool = POOLS[sector] || ['flats'];
  return pool[((day % pool.length) + pool.length) % pool.length];
}
export function incursionName(sector, terrain) {
  const area = AREAS[sector] || 'Frontier', t = TERRAIN[terrain] || TERRAIN.flats;
  return `${area} ${t.name} Incursion`;
}
export const allNames = (day = dayOf()) => Object.keys(AREAS).map(s => incursionName(s, terrainFor(s, day)));
export const everyName = () => Object.keys(AREAS).flatMap(s => POOLS[s].map(t => incursionName(s, t)));

// cover layout per terrain (deterministic from r = a seeded rng); posts never get blocked (ring + rock + 4 m kept clear)
export function terrainRocks(terrain, posts, r, { RING, FIELD }) {
  const T = TERRAIN[terrain] || TERRAIN.flats, rocks = [];
  const ok = (x, z, rad) => Math.abs(x) < FIELD && Math.abs(z) < FIELD && !posts.some(p => Math.hypot(p.x - x, p.z - z) < RING + rad + 4) && !rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.r + rad + 1.5);
  if (T.walls) {   // two broken walls parallel to the A→C diagonal, ±42 m off it, with gaps every few rocks
    const ax = 78 / Math.hypot(78, 62), az = -62 / Math.hypot(78, 62), nx = -az, nz = ax;
    for (const s of [-1, 1]) for (let k = -9; k <= 9; k++) { if ((k + 9) % 4 === 3) continue; const rad = 3 + r() * 1.5, x = ax * k * 9 + nx * 42 * s, z = az * k * 9 + nz * 42 * s; if (ok(x, z, rad)) rocks.push({ x, z, r: rad, h: (3 + r() * 2) * T.rh }); }
  }
  if (T.rim) {   // a rim ring round the centre post with 4 gaps
    const B = posts[1];
    for (let k = 0; k < 20; k++) { if (k % 5 === 4) continue; const a = k / 20 * Math.PI * 2, rad = 2.6 + r() * 1.2, x = B.x + Math.cos(a) * 30, z = B.z + Math.sin(a) * 30; if (ok(x, z, rad)) rocks.push({ x, z, r: rad, h: (2 + r() * 1.5) * T.rh }); }
  }
  const want = rocks.length + T.rocks;
  for (let i = 0; rocks.length < want && i < 600; i++) {
    const x = (r() - .5) * FIELD * 1.8, z = (r() - .5) * FIELD * 1.8, rad = (2.2 + r() * 3.6) * T.rr;
    if (ok(x, z, rad)) rocks.push({ x, z, r: rad, h: (1.6 + r() * 3) * T.rh });
  }
  return rocks;
}

// ---- War Thunder battle rating + component crits: the SAME rules as Space Conquest (client/space/space-conquest-core.mjs,
// #1168), imported, not copied. Ground maps its inputs: class tier stands in for hull tier (base classes 1, Engineer /
// Officer 2, Vanguard Elite 3) and renown/100 for pilot level; BR 1.0 … 4.0. Space's "engine" crit is a leg hit here
// (slowed), its "guns" crit a jammed weapon (forced reload); durations and cooldown come from the space CQ table.
const CLASS_TIER = Object.freeze({ trooper: 1, heavy: 1, sniper: 1, engineer: 2, officer: 2, elite: 3 });
export function battleRating(renown = 0, cls = 'trooper') {
  return spaceBR(CLASS_TIER[cls] ?? 1, 1 + Math.floor(clamp(+renown || 0, 0, 1100) / 100));
}
// enemy scale for a BR: tough = damage the enemy takes (< 1 = tougher), spread = enemy aim error (< 1 = sharper)
export function scaleFor(br) {
  const b = clamp(+br || 1, 1, 4), k = b - 1;   // 0..3
  return { br: b, tough: +(1.12 - k * .08).toFixed(2), spread: +(1.15 - k * .1).toFixed(2), label: brLabel(b) };
}
export const brLabel = br => (Math.round(clamp(+br || 1, 1, 4) * 10) / 10).toFixed(1);
export function applyRating(st, br) {
  const s = scaleFor(br);
  st.toughK = { p: 1, e: s.tough }; st.spreadK = { p: 1, e: s.spread }; st.br = s.br;
  return s;
}
export const CRIT = Object.freeze({ slowK: .65, cdS: CQ.critCdS });
// called from conquest-core hurt() through st.crit (rolled with the battle's rng, so the host decides); kind or null
export function critHook(st, v, dmg) {
  if (!v.alive || (v.critCd || 0) > st.t) return null;
  const c = spaceCrit(dmg, st.rand); if (!c) return null;
  const k = c.kind === 'guns' ? 'jam' : 'leg';
  v.critCd = st.t + CRIT.cdS; v.crit = { k, t: st.t };
  if (k === 'jam') v.reload = Math.max(v.reload || 0, c.s);
  else v.slowT = st.t + c.s;
  return k;
}
export const critText = k => k === 'jam' ? 'Weapon jammed' : k === 'leg' ? 'Leg hit · slowed' : '';

// ---- Mount & Blade party / Enlisted squad swap
// the player leads the first friendly AI squad; returns that squad id (or null when none)
export function leadSquad(st, P) {
  const mates = st.units.filter(u => u.ai && u.side === P.side && u.squad);
  if (!mates.length) return null;
  const sq = P.squad && mates.some(u => u.squad === P.squad) ? P.squad : mates[0].squad;
  for (const u of mates) if (u.squad === sq) u.lead = false;
  P.squad = sq; P.lead = true; P.role = 'lead';
  return sq;
}
export const party = (st, P) => st.units.filter(u => u !== P && u.ai && !u.bench && u.side === P.side && P.squad && u.squad === P.squad);
// the squadmate you would take over: alive, in your squad, nearest to where you fell (max 90 m)
export function swapTarget(st, P) {
  let best = null, bd = 90;
  for (const u of party(st, P)) { if (!u.alive) continue; const d = Math.hypot(u.x - P.x, u.z - P.z); if (d < bd) { bd = d; best = u; } }
  return best;
}
// take over squadmate u: you appear where they stand with their health and class; they leave the field (no extra ticket:
// your own fall already cost one) and refill from a post after REFILL_S
export const REFILL_S = 12;
export function takeOver(st, P, u) {
  const keep = { id: P.id, name: P.name, ai: false, kills: P.kills, deaths: P.deaths, caps: P.caps, squad: P.squad };
  P.x = u.x; P.z = u.z; P.yaw = u.yaw; P.cls = u.cls; P.hp = u.hp; P.mag = u.mag; P.reload = 0; P.alive = true; P.respawn = 0;
  P.sh = u.sh; P.shMax = u.shMax; P.shT = u.shT; P.nades = u.nades; P.buff = null; P.buffT = 0; P.slowT = 0; P.crit = null;
  P.spawnT = st.t; P.bloom = 0; P.sup = 0; P.pick = null; P.gear = null; P.wx = null; P.rocket = P.focus = false;
  Object.assign(P, keep); P.lead = true; P.role = 'lead';
  u.alive = false; u.respawn = REFILL_S; u.lead = false; u.target = null;
  for (const o of st.units) if (o !== P && o.squad === P.squad) o.lead = false;
  return P;
}
