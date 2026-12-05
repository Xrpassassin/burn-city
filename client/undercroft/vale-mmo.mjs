// Dawnmere 2: MMO-style zone content for Dawnmere Vale. Pure data + functions (no DOM, no three.js), Node-testable.
//   - the new foes (stats live in rpg-core ENEMY; looks/behaviour knobs here), their spawn sites, level bands,
//   - the open-world AI rules every new foe follows: aggro radius, leash back home (evading, healing), respawn timers,
//   - town layouts (KayKit CC0 pieces placed by name) with collision footprints, town folk and guard posts (realistic folk bodies).
// Original names and writing; nothing here touches XRP or paid items. Kill switch: ?vale2=0 (dawnmere-gen VALE2).
import { POIS2, VALE2, heightAt, walkable, HALF } from './dawnmere-gen.mjs';

export const ON = VALE2;
export const poi = id => POIS2.find(p => p.id === id);

// ---------- foes. model: 'folk' (realistic folk bodies dressed by vale-gear.js: the heroes' CC0 Quaternius bodies + arsenal weapons),
// 'wolf'|'spider' (Quaternius, CC0, already in the vale). look/outfit/head/weapon say how a folk foe is dressed.
// band: shown level range; stats are rolled at max(hero level, band[0]) and capped at band[1] (so a fresh hero feels the danger).
export const ROSTER = {
  brigand: { n: 'Redcap Brigand', band: [3, 6], model: 'folk', look: { hair: 1, armor: 'ragged_robe' }, vary: 1, outfit: 0xb84a36, outfitK: .6, head: 'redcap', kind: 'one', weapon: 'axe', shield: 'shield_round', tint: 0xa8322a, size: 1.0, aggroR: 15, leash: 48 },
  cutthroat: { n: 'Redcap Cutthroat', band: [3, 6], model: 'folk', look: { hair: 1, armor: 'leather_cuirass' }, vary: 1, outfit: 0x4c4642, dye: 1, head: 'hood', kind: 'crossbow', weapon: 'crossbow', tint: 0x7a2a24, size: .98, aggroR: 19, leash: 52 },
  chief: { n: 'Grimjaw, Redcap Chief', band: [7, 9], model: 'folk', look: { skin: 1, hair: 1, hairCol: 2, armor: 'iron_plate' }, steel: 0x6a6058, metal: .42, head: 'chiefcap', mantle: 1, kind: 'two', weapon: 'greataxe', tint: 0x8a1a12, size: 1.16, w: 1.12, aggroR: 14, leash: 44, named: 1, enrage: .4 },
  alpha: { n: 'Ashmane, the Pack Alpha', band: [5, 7], model: 'wolf', tint: 0x3a3a44, size: 1.5, aggroR: 21, leash: 62, named: 1, howl: .5 },
  thornmother: { n: 'The Thornmother', band: [10, 12], model: 'spider', tint: 0x2a5a2a, size: 2.9, aggroR: 24, leash: 72, boss: 1 },
};
// town guards (same folk bodies): steel plate, a kettle-hat helm, arming sword and heater shield
export const GUARD_KIT = { model: 'folk', look: { hair: 1, armor: 'iron_plate' }, vary: 1, steel: 0xb8c0cc, head: 'helm', kind: 'one', weapon: 'sword', shield: 'shield_heater', size: 1.02 };
export const NEW_KINDS = Object.keys(ROSTER);
export const FOLK_KINDS = NEW_KINDS.filter(k => ROSTER[k].model === 'folk');
export const bandLevel = (kind, heroLvl = 1) => { const b = (ROSTER[kind] || { band: [heroLvl, heroLvl] }).band; return Math.max(b[0], Math.min(b[1], heroLvl | 0 || 1)); };

// ---------- spawn sites. respawn: seconds after the site was cleared; persist: 'boss' → the kill time is saved (save.vale2.boss)
export const SITES = [
  { id: 'm_hide', n: 'Redcap Hideout', poi: 'hideout', x: 380, z: 470, kinds: ['brigand', 'brigand', 'cutthroat', 'brigand', 'cutthroat', 'brigand'], spread: 11, respawn: 300, social: 1, camp: 1 },
  { id: 'm_chief', n: 'Grimjaw\u2019s tent', poi: 'hideout', x: 385, z: 475, kinds: ['chief'], spread: 0, respawn: 600, social: 1, link: 'm_hide' },
  { id: 'm_road', n: 'Redcap road gang', type: 'patrol', path: [[232, 294], [330, 290], [405, 190], [452, 50], [405, 190], [330, 290]], kinds: ['brigand', 'cutthroat'], spread: 2.5, respawn: 240, social: 1 },
  { id: 'm_den', n: 'Ashmane\u2019s Den', poi: 'den', x: -690, z: 110, kinds: ['alpha', 'wolf', 'wolf', 'wolf'], spread: 6, respawn: 420, social: 1, camp: 1 },
  { id: 'm_brood1', n: 'Thornback brood', x: -655, z: 627, kinds: ['spider', 'spider', 'spider'], spread: 5, respawn: 240, social: 1 },
  { id: 'm_brood2', n: 'Thornback brood', x: -845, z: 523, kinds: ['spider', 'spider', 'spider'], spread: 5, respawn: 240, social: 1 },
  { id: 'm_boss', n: 'The Thornmother', poi: 'ravine', x: -770, z: 560, kinds: ['thornmother'], spread: 0, respawn: 1800, persist: 'boss', boss: 1 },
  // named rares (loot depth): a lone named foe that shows up only sometimes (RARES[id].p per respawn cycle) and always drops its unique
  { id: 'r_gnarl', n: 'Old Gnarl', x: -600, z: 60, kinds: ['wolf'], spread: 0, respawn: 900, rare: 'gnarl' },
  { id: 'r_vessa', n: 'Vessa Redhand', x: 440, z: 540, kinds: ['cutthroat'], spread: 0, respawn: 900, rare: 'vessa' },
  { id: 'r_warden', n: 'The Broodwarden', x: -720, z: 640, kinds: ['spider'], spread: 0, respawn: 900, rare: 'broodwarden' },
];
// named rares: kills still count as their base kind (quests, deeds); stats scale like elites; the unique drop is an ITEMS entry with r 4
export const RARES = {
  gnarl: { n: 'Old Gnarl', title: 'Old Gnarl, the Grey', p: .35, hp: 2.8, dmg: 1.4, xp: 4, scale: 1.45, lvl: [5, 7], drop: 'gnarl_fang', d: 'A scarred grey wolf older than the roads.' },
  vessa: { n: 'Vessa Redhand', title: 'Vessa Redhand, Redcap captain', p: .35, hp: 3, dmg: 1.35, xp: 4, scale: 1.08, lvl: [6, 8], drop: 'redhand', d: 'Grimjaw\u2019s best shot, and she knows it.' },
  broodwarden: { n: 'The Broodwarden', title: 'The Broodwarden', p: .35, hp: 3.2, dmg: 1.4, xp: 4.5, scale: 1.6, lvl: [7, 9], drop: 'thornguard', d: 'The Thornmother\u2019s eldest, armoured in old silk.' },
};
export const rareReady = (r = Math.random, id) => r() < RARES[id].p;
export const SITE_SPAWN_R = 150, SITE_DESPAWN_R = 240;
export function sitePos(S, t = 0) {
  if (S.type !== 'patrol') return { x: S.x, z: S.z };
  const pts = S.path, segs = pts.map((a, i) => { const b = pts[(i + 1) % pts.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), tot = segs.reduce((a, b) => a + b, 0);
  let d = ((t * 1.25) % tot + tot) % tot;
  for (let i = 0; i < pts.length; i++) { if (d <= segs[i]) { const a = pts[i], b = pts[(i + 1) % pts.length], k = d / (segs[i] || 1); return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k }; } d -= segs[i]; }
  return { x: pts[0][0], z: pts[0][1] };
}
// offsets of a group around its site (deterministic ring)
export function groupSpots(S) { return S.kinds.map((k, i) => { if (!S.spread) return [0, 0]; const a = i / S.kinds.length * Math.PI * 2 + .4, r = S.spread * (i % 2 ? .65 : 1); return [Math.cos(a) * r, Math.sin(a) * r]; }); }

// ---------- open-world AI rules (the Enemy class keeps its combat moves; these decide when to engage and when to give up)
export const AI = { evadeHeal: .6, homeEps: 1.6, leashSpeed: 1.45 };
export const shouldAggro = ({ state, d, aggroR, sees = true }) => state === 'idle' && sees && d < aggroR;
// give up when dragged too far from home, when the target got far away (ran, rode or travelled off), or when the fight drifted off the spot
export const shouldLeash = ({ homeD, leash, d, aggroR }) => homeD > leash || d > leash * 1.25 || (homeD > aggroR * 1.6 && d > aggroR * 2.2);
// one step of the leash run home: returns { x, z, hp, done }
export function leashStep({ x, z, hx, hz, hp, max, spd, dt }) {
  const dx = hx - x, dz = hz - z, d = Math.hypot(dx, dz), step = Math.min(d, spd * AI.leashSpeed * dt);
  const nx = d > 1e-6 ? x + dx / d * step : x, nz = d > 1e-6 ? z + dz / d * step : z;
  const nhp = Math.min(max, hp + max * AI.evadeHeal * dt), done = Math.hypot(hx - nx, hz - nz) < AI.homeEps;
  return { x: nx, z: nz, hp: done ? max : nhp, done };
}
export const respawnReady = (clearedAt, now, respawnS) => clearedAt == null || now - clearedAt >= respawnS;
// a tiny state machine used by tests (and mirrored by the runtime): idle → chase → leash → idle, dead → (respawn) → idle
export function aiNext(s, ev) {
  if (s === 'dead') return ev.respawn ? 'idle' : 'dead';
  if (ev.killed) return 'dead';
  if (s === 'leash') return ev.home ? 'idle' : 'leash';
  if (s === 'idle') return shouldAggro({ state: s, ...ev }) || ev.hit ? 'chase' : 'idle';
  return shouldLeash(ev) ? 'leash' : s;   // chase / attack keep fighting
}
// world boss timer, persisted: save.vale2.boss = epoch ms of the last kill
export const bossUp = (save, now = Date.now()) => { const t = save && save.vale2 && save.vale2.boss; return !t || now - t >= SITES.find(s => s.persist === 'boss').respawn * 1000; };
export const bossEta = (save, now = Date.now()) => { const t = save && save.vale2 && save.vale2.boss; if (!t) return 0; return Math.max(0, SITES.find(s => s.persist === 'boss').respawn * 1000 - (now - t)); };

// ---------- towns: KayKit Medieval Hexagon pieces (CC0) placed by name. s = scale, y = yaw. foot = collision circle radius (m)
const T = (n, dx, dz, y = 0, s = 7, foot = 0) => ({ n, dx, dz, y, s, foot });
export const TOWNS = {
  crossing: { poi: 'crossing', pieces: [
    T('building_tavern_green', -14, -16, 0.35, 7.5, 5.4), T('building_blacksmith_green', 17, -13, -0.5, 7, 5),
    T('building_market_green', 2, 20, Math.PI, 6.5, 0), T('building_well_green', 0, 0, 0, 4.2, 1.6),
    T('building_windmill_green', -34, 20, 2.4, 7, 4.2), T('building_tower_A_green', 34, 6, -1.2, 6, 3.2),
    T('building_tower_A_green', -30, -2, 1.9, 6, 3.2), T('building_home_A_green', 24, 24, 3.8, 7.5, 3.4),
    T('building_home_B_green', -20, 32, 0.9, 7, 3.6), T('building_home_A_green', 30, -30, 2.6, 7.5, 3.4),
    T('building_barracks_green', -36, -26, 0.8, 6.5, 5.4), T('building_grain', -46, 42, 0.3, 4, 0),
    T('building_stage_A', 10, 32, Math.PI, 5, 0),
    T('barrel', 21, -6, 0, 4.5), T('barrel', 22.2, -5, 1, 4.5), T('crate_A_big', 20, -4, .4, 4.5), T('weaponrack', 14, -6, -0.5, 6),
    T('crate_open', -5, 18, 0.2, 4.5), T('sack', 6, 17, 1, 6), T('sack', 7, 18, 2, 6), T('wheelbarrow', -8, 22, 2.2, 5),
    T('bucket_water', 2.2, -1.6, 0, 5), T('flag_green', 7, -8, 0, 9), T('flag_green', -7, -8, 0, 9),
    T('resource_lumber', -28, 26, 1.1, 5), T('pallet', -31, -18, .3, 5), T('barrel', -30, -19, 0, 4.5),
  ] },
  outpost: { poi: 'outpost', pieces: [
    T('building_tower_A_green', -10, -8, 0.6, 6, 3.2), T('building_barracks_green', 10, -10, -0.4, 6.5, 5.4),
    T('tent', -12, 9, 0.3, 5, 1.4), T('tent', -4, 13, 1.2, 5, 1.4), T('tent', 6, 12, 2.6, 5, 1.4),
    T('wall_straight', -20, 0, Math.PI / 2, 4, 0), T('wall_straight', -20, -8, Math.PI / 2, 4, 0), T('wall_corner_A_outside', -19, -16, 0, 4, 0),
    T('fence_wood_straight', 20, 4, 0, 3), T('fence_wood_straight', 20, 8, 0, 3), T('fence_wood_straight_gate', 20, -1, 0, 3),
    T('weaponrack', 4, -2, 0, 6), T('target', 14, 6, -1.2, 6), T('target', 16, 10, -1.4, 6), T('crate_A_big', -6, -2, .2, 4.5), T('barrel', -7, -1, 0, 4.5), T('flag_green', 0, -14, 0, 9),
  ] },
  hideout: { poi: 'hideout', pieces: [
    T('tent', -8, -5, 0.6, 5.5, 1.5), T('tent', 7, -7, -0.8, 5.5, 1.5), T('tent', 9, 11, 2.4, 6.5, 1.7), T('tent', -10, 9, 3.6, 5.5, 1.5),
    T('crate_open', 2, -10, .4, 4.5), T('crate_A_big', 3.5, -11, 1, 4.5), T('barrel', -3, 12, 0, 4.5), T('weaponrack', 12, 3, -1.6, 6), T('wheelbarrow', -13, 1, 1.2, 5),
    T('building_destroyed', -20, -16, 0.9, 6.5, 0),
  ] },
  ravine: { poi: 'ravine', pieces: [
    T('building_destroyed', 18, -24, 0.4, 7, 0), T('wall_straight', -22, 14, 0.9, 4, 0), T('wall_corner_A_outside', 26, 6, 2.2, 4, 0),
  ] },
};
// crags on Thornback Heights (absolute, deterministic): KayKit mountain pieces as rock outcrops
export const CRAGS = (() => { const out = []; let a = 0x7A11; const r = () => { a = (a * 1103515245 + 12345) >>> 0; return a / 4294967296; };
  for (let i = 0; i < 60 && out.length < 14; i++) { const ang = r() * Math.PI * 2, d = 70 + r() * 120, x = -770 + Math.cos(ang) * d, z = 560 + Math.sin(ang) * d; if (heightAt(x, z) < 30) continue; out.push({ n: r() < .5 ? 'mountain_A' : 'mountain_B', x: Math.round(x), z: Math.round(z), y: r() * 6.28, s: 6 + r() * 5 }); }
  return out; })();
export function townPieces(id) { const Tn = TOWNS[id], P = poi(Tn.poi); return Tn.pieces.map(p => ({ ...p, x: P.x + p.dx, z: P.z + p.dz })); }
export const FOOTPRINTS = Object.keys(TOWNS).flatMap(id => townPieces(id).filter(p => p.foot > 0).map(p => ({ x: p.x, z: p.z, r: p.foot, n: p.n })));
// push a point (radius r) out of every building footprint
export function pushOut(x, z, r = .4, list = FOOTPRINTS) {
  for (const f of list) { const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz), m = f.r + r; if (d < m) { if (d < 1e-6) { x = f.x + m; continue; } x = f.x + dx / d * m; z = f.z + dz / d * m; } }
  return [x, z];
}

// ---------- town folk (folk bodies from the CC0 Quaternius set, like Ashwick) and guard posts (folk bodies in GUARD_KIT)
export const NPCS = [
  { id: 'hale', n: 'Warden Hale', role: 'captain of the Crossing watch', town: 'crossing', dx: 6, dz: -5, yaw: 3.6, look: { race: 'human', sex: 'm', skin: 1, hair: 2, hairCol: 0, armor: 'iron_plate' } },
  { id: 'wrenna', n: 'Wrenna Thistle', role: 'keeper of the Gilded Acorn', town: 'crossing', dx: -9, dz: -8, yaw: 0.4, look: { race: 'human', sex: 'f', skin: 0, hair: 1, hairCol: 2, armor: 'ragged_robe' } },
  { id: 'tobin', n: 'Tobin', role: 'stablemaster', town: 'crossing', dx: -29, dz: -19, yaw: 0.8, look: { race: 'stonefolk', sex: 'm', skin: 2, hair: 0, hairCol: 1, armor: 'leather_cuirass' }, service: 'ride' },
  { id: 'isolde', n: 'Captain Isolde Varn', role: 'commander of Greywatch', town: 'outpost', dx: 0, dz: -4, yaw: Math.PI, look: { race: 'skyborn', sex: 'f', skin: 1, hair: 3, hairCol: 1, armor: 'iron_plate' } },
  { id: 'pell', n: 'Pell', role: 'outrider', town: 'outpost', dx: 9, dz: 3, yaw: -1.2, look: { race: 'human', sex: 'm', skin: 2, hair: 1, hairCol: 2, armor: 'leather_cuirass' }, service: 'ride' },
].map(n => { const P = poi(n.town); return { ...n, x: P.x + n.dx, z: P.z + n.dz }; });
export const GUARDS = [
  { town: 'crossing', dx: -52, dz: -6, yaw: -Math.PI / 2 }, { town: 'crossing', dx: -52, dz: 4, yaw: -Math.PI / 2 },   // west gate (East Road)
  { town: 'crossing', dx: 46, dz: -40, yaw: 2.3 }, { town: 'crossing', dx: 12, dz: -2, yaw: 3.2 },
  { town: 'outpost', dx: 23, dz: 2, yaw: Math.PI / 2 }, { town: 'outpost', dx: 23, dz: -4, yaw: Math.PI / 2 },
].map(g => { const P = poi(g.town); return { ...g, x: P.x + g.dx, z: P.z + g.dz }; });
export const BOARDS = [{ id: 'board_crossing', town: 'crossing', x: 300 + 5, z: 300 + 6, yaw: Math.PI }, { id: 'board_outpost', town: 'outpost', x: -540 - 5, z: 600 - 3, yaw: Math.PI }];
// where riding / waystone travel sets you down (in front of the town, on the road, clear of buildings)
export const ARRIVE = { crossing: { x: 286, z: 302 }, outpost: { x: -528, z: 604 } };

// sanity used by tests and the build: is a spot inside the playable vale and walkable
export const onVale = (x, z) => Math.abs(x) < HALF - 12 && Math.abs(z) < HALF - 12 && walkable(x, z);

// save block (save.vale2) cleaner lives in the import-free vale-save.mjs so rpg-core can validate it cheaply
export { cleanVale2 } from './vale-save.mjs';
