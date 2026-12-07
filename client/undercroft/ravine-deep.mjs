// Thornback Deep: the ravine dungeon v1 of Dawnmere Vale. Pure rules + layout (no DOM, no three.js), import-free so rpg-core
// can import cleanDeep. The runtime is ravine-deep.js. Kill switch: ?dungeon=0 (no door, no quest entry point, nothing spawns).
//
// Where it lives: an instanced space parked OUTSIDE the vale's 2 km map (local origin ORIGIN, floor y 0), so nothing of the
// vale is within the camera's far plane while you are inside, the vale's chunk stream keeps streaming around the door
// (ENTRANCE, the anchor), and no surface foe, critter or townsperson can wander in. The door stands on the floor of
// Thornback Ravine near its west end; Captain Isolde Varn's side quest "Below the Thorn" (vale-story.mjs 'deep') opens it.
// Layout (local metres, +z runs deeper): the Thorn Stair -> Silk Hall (checkpoint brazier) -> west passage to the Lever Crypt
// (the lever lifts the hall's north portcullis) -> Thorn Gallery (checkpoint brazier) -> the Mother's Altar (boss arena; its
// gate shuts while the Herald fights). Exits: the stair's rope at the entrance, and a way up behind the altar once she falls.
// Save (bcUndercroftRPG, cleaned by cleanDeep): save.deep = { cp: 0|1|2 checkpoint, lever: 0|1, runs: clears, first: epoch ms }.
// A run resets (cp 0, lever down) when the Herald dies; packs behind the reached checkpoint stay cleared on a re-entry.
export const ON = (() => { try { return !/[?&]dungeon=0\b/.test(globalThis.location ? globalThis.location.search : ''); } catch (e) { return true; } })();

export const ORIGIN = { x: 1600, z: 1600 };       // |x|, |z| > 1024: off the vale's map
export const FLOOR = 0;
export const ENTRANCE = { x: -925, z: 466, yaw: Math.PI / 2, r: 3.6, out: { x: -919.5, z: 468, yaw: Math.PI / 2 } };   // on the ravine floor (walkable, tested)
export const ROOMS = [
  { id: 'stair', n: 'The Thorn Stair', x0: -4, x1: 4, z0: 0, z1: 12 },
  { id: 'c1', n: 'The Thorn Stair', x0: -1.8, x1: 1.8, z0: 12, z1: 26 },
  { id: 'hall', n: 'Silk Hall', x0: -10, x1: 10, z0: 26, z1: 44 },
  { id: 'c2', n: 'Silk Hall', x0: -22, x1: -10, z0: 33, z1: 37 },
  { id: 'crypt', n: 'The Lever Crypt', x0: -32, x1: -22, z0: 28, z1: 44 },
  { id: 'c3', n: 'The Briar Gate', x0: -1.8, x1: 1.8, z0: 44, z1: 54 },
  { id: 'gallery', n: 'Thorn Gallery', x0: -10, x1: 10, z0: 54, z1: 72 },
  { id: 'c4', n: 'Thorn Gallery', x0: -1.8, x1: 1.8, z0: 72, z1: 80 },
  { id: 'altar', n: 'The Mother\u2019s Altar', x0: -15, x1: 15, z0: 80, z1: 108 },
];
export const GATES = {
  briar: { x0: -1.8, x1: 1.8, z0: 49.2, z1: 50.6 },   // lifted by the crypt lever
  arena: { x0: -1.8, x1: 1.8, z0: 78.6, z1: 80 },     // shuts behind you while the Herald fights
};
export const PILLARS = [[-5, 30], [5, 30], [-5, 40], [5, 40], [-5.5, 58], [5.5, 58], [-5.5, 68], [5.5, 68], [-10, 86], [10, 86], [-10, 102], [10, 102]].map(([x, z]) => ({ x, z, r: .75 }));
export const SPOTS = {
  spawn: { x: 0, z: 3.2, yaw: 0 },
  exit: { x: 0, z: .9, r: 2 },
  lever: { x: -30.6, z: 36, r: 2.4 },
  cp1: { x: 8.4, z: 27.6, r: 2.4, at: { x: 6.6, z: 29.2, yaw: 0 } },     // Silk Hall brazier
  cp2: { x: 8.4, z: 55.6, r: 2.4, at: { x: 6.6, z: 57.2, yaw: 0 } },     // Thorn Gallery brazier
  chest: { x: 0, z: 105.4, r: 2.4 },
  up: { x: -8, z: 105.4, r: 2.4 },                                         // the way out behind the altar (after the Herald)
  boss: { x: 0, z: 97, yaw: Math.PI },
  arenaIn: 82.5,                                                          // crossing this z wakes the Herald
};
// zone: 0 before the first checkpoint, 1 after it, 2 after the second. A re-entry at checkpoint k spawns only packs with zone >= k.
export const PACKS = [
  { id: 'hall', zone: 0, foes: [['zealot', -4, 34], ['zealot', 4, 36], ['lurker', 0, 41]] },
  { id: 'crypt', zone: 0, foes: [['warden', -26, 31], ['warden', -26, 41], ['lurker', -29, 36]] },
  { id: 'gallery', zone: 1, foes: [['zealot', -5, 62], ['warden', 0, 66], ['lurker', 5, 60], ['lurker', -3, 69]] },
  { id: 'altar', zone: 2, foes: [['zealot', -6, 84], ['zealot', 6, 84]] },
];
export const KINDS = ['zealot', 'warden', 'lurker', 'herald'];
// looks (vale-gear.js dressFolk specs; the lurker is the vale's Quaternius spider) and AI tuning
export const ROSTER = {
  zealot: { n: 'Thornbound Zealot', model: 'folk', look: { hair: 1, armor: 'leather_cuirass' }, vary: 1, outfit: 0x2f3a26, dye: 1, head: 'hood', kind: 'dagger', weapon: 'dagger', size: 1.0, aggroR: 13, leash: 26, lvl: [7, 11] },
  warden: { n: 'Briar Warden', model: 'folk', look: { hair: 1, armor: 'iron_plate' }, vary: 1, steel: 0x4d5a44, metal: .42, head: 'helm', kind: 'one', weapon: 'sword', shield: 'shield_heater', size: 1.06, aggroR: 12, leash: 24, lvl: [8, 12] },
  lurker: { n: 'Silk Lurker', model: 'spider', tint: 0x3d4a2a, size: 1.35, aggroR: 14, leash: 28, lvl: [7, 11] },
  herald: { n: 'Ysolde, Herald of the Mother', model: 'folk', look: { sex: 'f', skin: 1, hair: 2, hairCol: 2, armor: 'iron_plate' }, steel: 0x3a4436, metal: .42, head: 'hood', mantle: 1, kind: 'two', weapon: 'greataxe', size: 1.12, w: 1.06, aggroR: 99, leash: 99, lvl: [10, 14], boss: 1 },
};
// enemy attacks (merged into actors.js ATK at runtime; clip names map to the folk rig in hero.js CLIP / the spider's own clips)
export const ATK = {
  zealot: [{ clip: '1H_Melee_Attack_Stab', wind: .3, hit: .4, end: .82, reach: 2, arc: .7, m: 1 }, { clip: '1H_Melee_Attack_Slice_Diagonal', wind: .28, hit: .4, end: .8, reach: 2, arc: .9, m: .9 }],
  warden: [{ clip: '1H_Melee_Attack_Chop', wind: .46, hit: .58, end: 1.15, reach: 2.3, arc: .7, m: 1.15 }, { clip: '1H_Melee_Attack_Slice_Horizontal', wind: .38, hit: .5, end: 1, reach: 2.25, arc: 1, m: 1 }],
  lurker: [{ clip: 'Attack', wind: .26, hit: .4, end: .82, reach: 1.9, arc: 1.4, m: 1 }, { clip: 'Jump', wind: .22, hit: .4, end: .9, reach: 2.3, arc: 2, m: 1.2, n: 'leap' }],
  herald: [{ clip: '2H_Melee_Attack_Chop', wind: .62, hit: .78, end: 1.5, reach: 3.1, arc: .6, m: 1.2, n: 'cleave' }, { clip: '2H_Melee_Attack_Slice', wind: .5, hit: .64, end: 1.35, reach: 3.1, arc: 1.3, m: .95, n: 'sweep' }, { clip: '2H_Melee_Attack_Spin', wind: .55, hit: .76, end: 1.55, reach: 3.3, arc: 3.2, m: 1.05, n: 'spin' }],
};

// ---------------------------------------------------------------- space
export const toLocal = (x, z) => [x - ORIGIN.x, z - ORIGIN.z];
export const toWorld = (lx, lz) => [lx + ORIGIN.x, lz + ORIGIN.z];
export const inBox = (x, z) => x > ORIGIN.x - 40 && x < ORIGIN.x + 24 && z > ORIGIN.z - 8 && z < ORIGIN.z + 116;   // the whole dungeon (world coords)
const inR = (R, x, z, m = 0) => x >= R.x0 - m && x <= R.x1 + m && z >= R.z0 - m && z <= R.z1 + m;
export function roomAt(lx, lz) { let best = null; for (const R of ROOMS) if (inR(R, lx, lz)) { if (!best || (R.x1 - R.x0) * (R.z1 - R.z0) > (best.x1 - best.x0) * (best.z1 - best.z0)) best = R; } return best; }
export function gateClosed(id, st = {}) { if (id === 'briar') return !st.lever; if (id === 'arena') return !!st.fight; return false; }
// is a local point walkable? st: { lever, fight }
export function walkL(lx, lz, st = {}) {
  if (!ROOMS.some(R => inR(R, lx, lz))) return false;
  for (const [id, Gt] of Object.entries(GATES)) if (gateClosed(id, st) && inR(Gt, lx, lz)) return false;
  for (const p of PILLARS) if (Math.hypot(lx - p.x, lz - p.z) < p.r) return false;
  return true;
}
export const walkable = (x, z, st) => { const [lx, lz] = toLocal(x, z); return walkL(lx, lz, st); };
const discOk = (lx, lz, r, st) => walkL(lx, lz, st) && walkL(lx + r, lz, st) && walkL(lx - r, lz, st) && walkL(lx, lz + r, st) && walkL(lx, lz - r, st);
// slide along walls: try the move, then each axis alone, else stay
export function collide(x, z, r, ox, oz, st) {
  const [lx, lz] = toLocal(x, z), [px, pz] = toLocal(ox, oz), rr = r || .4;
  if (discOk(lx, lz, rr, st)) return [x, z];
  if (discOk(lx, pz, rr, st)) return [x, oz];
  if (discOk(px, lz, rr, st)) return [ox, z];
  if (discOk(px, pz, rr, st)) return [ox, oz];
  // stuck inside a shutting gate or a wall: step to the nearest open spot along z
  for (let d = .5; d < 6; d += .5) for (const s of [-1, 1]) if (discOk(px, pz + s * d, rr, st)) return toWorld(px, pz + s * d);
  return [ox, oz];
}

// ---------------------------------------------------------------- progress
export function cleanDeep(raw) {
  const o = { cp: 0, lever: 0, runs: 0 }; if (!raw || typeof raw !== 'object') return o;
  const n = (v, hi) => Number.isFinite(+v) ? Math.max(0, Math.min(hi, Math.floor(+v))) : 0;
  o.cp = n(raw.cp, 2); o.lever = raw.lever ? 1 : 0; o.runs = n(raw.runs, 9999);
  if (Number.isFinite(+raw.first) && +raw.first > 0) o.first = Math.min(9e15, Math.floor(+raw.first));
  return o;
}
export const QUEST = 'deep';   // vale-story.mjs quest id ("Below the Thorn", Captain Isolde Varn)
// the door opens once the quest has been taken (or always when the story layer is off)
export function canEnter(save, storyOn = true) { if (!ON) return false; if (!storyOn) return true; const q = save && save.vale2 && save.vale2.st && save.vale2.st[QUEST]; return !!(q && q.s); }
export const packsFor = cp => PACKS.filter(p => p.zone >= (cp || 0));
export const entrySpot = cp => cp >= 2 ? SPOTS.cp2.at : cp >= 1 ? SPOTS.cp1.at : SPOTS.spawn;
// kindle a brazier: checkpoints only move forward within a run
export function kindle(st, n) { if (n > (st.cp || 0)) { st.cp = n; return true; } return false; }
export function pullLever(st) { if (st.lever) return false; st.lever = 1; return true; }
// the Herald falls: count the clear and reset the run (next entry starts fresh at the stair, lever down)
export function cleared(st, now = Date.now()) { st.runs = (st.runs || 0) + 1; if (!st.first) st.first = now; st.cp = 0; st.lever = 0; return st.runs; }
export function lvlFor(kind, heroLvl) { const b = (ROSTER[kind] || {}).lvl || [8, 12]; return Math.max(b[0], Math.min(b[1], heroLvl || 1)); }

// ---------------------------------------------------------------- loot tier (rolled with loot.mjs through rpg-core rollItems)
export const DEEP_RING = 3;                                   // the deepest ring of the vale: better tier odds than any surface camp
export const BONUS = { zealot: .06, warden: .1, lurker: .04, herald: .45 };
export const CHEST = { gold: [90, 150], sure: [['potion_hp_greater', 2]], arms: ['steel_longsword', 'lumen_edge', 'gilded_bow', 'wardens_heater', 'quarry_maul', 'fang_dagger', 'ashwood_longbow'], pick: 2, bonus: .3 };
export function chestLoot(r = Math.random) {
  const C = CHEST, gold = C.gold[0] + Math.floor(r() * (C.gold[1] - C.gold[0] + 1)), arms = C.arms.slice(), items = C.sure.map(x => x.slice());
  for (let k = 0; k < C.pick && arms.length; k++) items.push([arms.splice(Math.floor(r() * arms.length) % arms.length, 1)[0], 1]);
  return { gold, items };
}

// ---------------------------------------------------------------- the Herald: phases and telegraphed specials
// phase 1 (> 66 %): greataxe combos + Thorn Line (a long strip in front of her). Phase 2 (> 33 %): she calls two zealots and adds
// Briar Snare (three rings round the hero). Phase 3: enraged (faster, harder) and adds Thorn Nova (a wide ring round herself).
// Every special shows its ground decal for its whole wind-up; a dodge-roll (i-frames) or stepping out avoids it.
export const PHASES = [{ at: 1, n: 'Ysolde, Herald of the Mother', b: 'The Mother\u2019s voice below the ravine' }, { at: .66, n: 'The Herald calls her faithful', b: 'Zealots answer from the dark' }, { at: .33, n: 'Ysolde tears off her hood', b: 'The briars rise with her fury' }];
export const ENRAGE = { dmg: 1.25, spd: 1.2, cd: .75 };
export const SPECIAL = {
  line: { wind: 1.15, len: 13, w: 2.6, m: 1.15 },
  snare: { wind: 1.3, r: 2.6, n: 3, m: 1 },
  nova: { wind: 1.7, r: 7.5, m: 1.4 },
  summon: { n: 2, max: 2 },
};
export const CADENCE = { 1: { line: 9 }, 2: { line: 8, snare: 11, summon: 26 }, 3: { line: 7, snare: 8, nova: 10, summon: 30 } };
export const phaseOf = f => f > .66 ? 1 : f > .33 ? 2 : 3;
// a fresh timer set when a phase starts: phase 2 summons at once, phase 3 novas soon
export function phaseTimers(phase) { const C = CADENCE[phase], T = {}; for (const k of Object.keys(C)) T[k] = C[k] * .6; if (phase === 2) T.summon = 0; if (phase === 3) T.nova = 1.5; return T; }
// which special is due (priority nova > summon > snare > line), given its timers; adds = live summoned zealots
export function nextSpecial(phase, T, { adds = 0, d = 0 } = {}) {
  const C = CADENCE[phase]; for (const k of ['nova', 'summon', 'snare', 'line']) { if (!(k in C) || T[k] > 0) continue; if (k === 'summon' && adds >= SPECIAL.summon.max) continue; if (k === 'line' && d > 16) continue; return k; } return null;
}
export function tickTimers(T, dt) { for (const k of Object.keys(T)) T[k] -= dt; return T; }
export const resetTimer = (phase, k) => CADENCE[phase][k] || 9;
// hit tests for the decals (x, z = the hero)
export function inLine(x, z, ox, oz, yaw, len, w) { const fx = Math.sin(yaw), fz = Math.cos(yaw), dx = x - ox, dz = z - oz, a = dx * fx + dz * fz, b = Math.abs(dx * fz - dz * fx); return a >= -.5 && a <= len && b <= w / 2; }
export const inRing = (x, z, cx, cz, r) => Math.hypot(x - cx, z - cz) <= r;
// snare rings: one where the hero is heading, two to the sides
export function snareSpots(px, pz, vx = 0, vz = 0) { const x = px + vx * .45, z = pz + vz * .45, a = Math.atan2(vx || .001, vz || 1); return [[x, z], [x + Math.cos(a) * 3.4, z - Math.sin(a) * 3.4], [x - Math.cos(a) * 3.4, z + Math.sin(a) * 3.4]]; }
