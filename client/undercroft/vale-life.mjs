// Dawnmere Vale, alive: difficulty rings around Ashwick, camps and roaming patrols, elites, crowd scaling,
// hidden caches and grottos, and rarity-tiered loot tables. Pure data + functions (Node-testable).
// Progression stays in the local save; nothing here touches XRP or paid items.
// always the ORIGINAL terrain/POIs (the *Base exports), so Dawnmere 2 (?vale2) never moves a camp, cache or grotto (or a save's opened caches)
import { POIS_BASE as POIS, HALF, heightAtBase as heightAt, biomeAtBase as biomeAt, WATER, roadDistBase as roadDist } from './dawnmere-gen.mjs';

const P = id => POIS.find(p => p.id === id);
export const ASHWICK = P('ashwick');
// rings: 0 safe-ish near Ashwick, 3 = the far wilds
export const RINGS = [
  { r: 260, n: 'the Ashwick fields', lvl: 0, hp: 1, dmg: 1 },
  { r: 520, n: 'the middle vale', lvl: 2, hp: 1.25, dmg: 1.12 },
  { r: 800, n: 'the outer wilds', lvl: 4, hp: 1.55, dmg: 1.25 },
  { r: 1e9, n: 'the Ithren marches', lvl: 6, hp: 1.9, dmg: 1.4 },
];
export function ringAt(x, z) { const d = Math.hypot(x - ASHWICK.x, z - ASHWICK.z); for (let i = 0; i < RINGS.length; i++) if (d < RINGS[i].r) return i; return RINGS.length - 1; }

// mulberry32 for deterministic placement
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const dry = (x, z) => Math.abs(x) < HALF - 40 && Math.abs(z) < HALF - 40 && heightAt(x, z) > WATER + 1 && biomeAt(x, z) !== 'water';
const clearOfPois = (x, z, pad = 50) => POIS.every(p => Math.hypot(p.x - x, p.z - z) > (p.r || 10) + pad);
function findSpot(r, tries, ok) { for (let i = 0; i < tries; i++) { const x = (r() * 2 - 1) * (HALF - 60), z = (r() * 2 - 1) * (HALF - 60); if (ok(x, z)) return { x: Math.round(x), z: Math.round(z) }; } return null; }

// group templates: kinds come from the existing roster plus CC0 wildlife threats
export const GROUPS = {
  reavers: { n: 'Reaver camp', kinds: ['skeleton', 'skeleton', 'archer', 'skeleton'], fire: true },
  draugr: { n: 'Draugr barrow', kinds: ['draugr', 'skeleton', 'draugr'], fire: false },
  wolves: { n: 'Wolf den', kinds: ['wolf', 'wolf', 'wolf'], fire: false },
  boars: { n: 'Boar wallow', kinds: ['boar', 'boar'], fire: false },
  wraiths: { n: 'Wraith circle', kinds: ['wraith', 'wraith', 'skeleton'], fire: false },
  nest: { n: 'Spider hollow', kinds: ['spider', 'spider', 'rat', 'rat'], fire: false },
};
const BY_RING = [['boars', 'wolves', 'reavers'], ['wolves', 'reavers', 'boars', 'nest'], ['reavers', 'draugr', 'wolves', 'nest'], ['draugr', 'wraiths', 'reavers', 'wolves']];

// camps across the 2x2 km vale (deterministic); Hollow Ford Camp stays its own POI
export const CAMPS = (() => {
  const r = rng(0xCA4F), out = [];
  for (let i = 0; out.length < 14 && i < 400; i++) {
    const s = findSpot(r, 30, (x, z) => dry(x, z) && clearOfPois(x, z, 60) && roadDist(x, z) > 30 && out.every(c => Math.hypot(c.x - x, c.z - z) > 170) && Math.hypot(x - ASHWICK.x, z - ASHWICK.z) > 150);
    if (!s) continue; const ring = ringAt(s.x, s.z), opts = BY_RING[ring], g = opts[Math.floor(r() * opts.length)];
    out.push({ id: 'c' + out.length, ...s, ring, g, n: GROUPS[g].n, fire: GROUPS[g].fire });
  }
  return out;
})();

// roaming patrols: loops between waypoints, mostly along the road and the vale edges
export const PATROLS = [
  { id: 'p0', g: 'reavers', path: [[60, 420], [120, 300], [40, 120], [-40, 40]], size: 3 },
  { id: 'p1', g: 'wolves', path: [[-420, -200], [-300, -60], [-380, 120], [-520, -40]], size: 3 },
  { id: 'p2', g: 'draugr', path: [[520, 300], [640, 80], [560, -120], [420, 60]], size: 3 },
  { id: 'p3', g: 'boars', path: [[-120, 200], [-40, 320], [-200, 380]], size: 2 },
  { id: 'p4', g: 'wraiths', path: [[300, -620], [520, -560], [600, -760], [360, -800]], size: 2 },
  { id: 'p5', g: 'reavers', path: [[-640, -520], [-760, -320], [-560, -260]], size: 3 },
].map(p => ({ ...p, ring: ringAt(p.path[0][0], p.path[0][1]) }));

// hidden caches off the road and grottos (rock-ringed hollows with a guarded hoard)
export const CACHES = (() => {
  const r = rng(0xCAC4E), out = [];
  for (let i = 0; out.length < 16 && i < 600; i++) {
    const s = findSpot(r, 30, (x, z) => dry(x, z) && clearOfPois(x, z, 25) && roadDist(x, z) > 18 && out.every(c => Math.hypot(c.x - x, c.z - z) > 110));
    if (s) out.push({ id: 'k' + out.length, ...s, ring: ringAt(s.x, s.z), kind: out.length % 3 === 0 ? 'stump' : out.length % 3 === 1 ? 'cairn' : 'buried' });
  }
  return out;
})();
export const GROTTOS = [
  { id: 'g0', n: 'Mossback Grotto', guard: 'nest', ...nearDry(-560, 260) },
  { id: 'g1', n: 'Hollow Barrow', guard: 'draugr', ...nearDry(640, -420) },
  { id: 'g2', n: 'Foxglove Hollow', guard: 'wolves', ...nearDry(260, 620) },
].map(g => ({ ...g, ring: ringAt(g.x, g.z) }));
function nearDry(x, z) { for (let k = 0; k < 400; k++) { const a = k * 2.4, d = k * 1.5, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (dry(px, pz) && clearOfPois(px, pz, 40)) return { x: Math.round(px), z: Math.round(pz) }; } return { x, z }; }

// crowd scaling: more players in the shard nearby means bigger groups (capped)
export const crowdScale = players => Math.min(2.6, 1 + .4 * Math.max(0, (players | 0) - 1));
export function groupKinds(g, players = 1, r = Math.random) { const base = GROUPS[g].kinds, n = Math.round(base.length * crowdScale(players)); const out = []; for (let i = 0; i < n; i++) out.push(base[i % base.length]); if (r() < .5 && n > 2) out.pop(); return out; }
export const RESPAWN_S = 240;

// elites and named enemies: a small chance per group, scaled stats and a better drop
const NAMED = { wolf: ['Greyjaw', 'Old Scar'], boar: ['Tusker'], skeleton: ['Captain Brannoc', 'Ser Hollowmail'], draugr: ['Barrow-Thane Ulf'], wraith: ['The Pale Widow'], archer: ['Deadeye Moss'], spider: ['Mother Silk'], rat: ['King Gnaw'] };
export function rollElite(kind, ring, r = Math.random) {
  const p = .06 + ring * .05; if (r() > p) return null;
  const named = r() < .35 && NAMED[kind]; const nm = named ? NAMED[kind][Math.floor(r() * NAMED[kind].length)] : null;
  return { named: !!nm, title: nm || 'Elite', hp: nm ? 2.4 : 1.7, dmg: nm ? 1.45 : 1.25, xp: nm ? 4 : 2.2, scale: nm ? 1.3 : 1.15 };
}
export function scaleStats(st, ring, elite) { const R0 = RINGS[ring], e = elite || { hp: 1, dmg: 1, xp: 1 }; return { ...st, n: elite ? (elite.named ? elite.title + ', ' + st.n : 'Elite ' + st.n) : st.n, hp: Math.round(st.hp * R0.hp * e.hp), dmg: st.dmg * R0.dmg * e.dmg, xp: Math.round(st.xp * (1 + ring * .35) * e.xp), poise: st.poise * (elite ? 1.5 : 1) }; }

// rarity tiers (glow colours), and loot rolls by ring
export const RARITY = [
  { n: 'Common', col: 0xe8e2d0 }, { n: 'Uncommon', col: 0x5fd35f }, { n: 'Rare', col: 0x4a9cff }, { n: 'Epic', col: 0xb45cff }, { n: 'Legendary', col: 0xffb830 },
];
export function rollRarity(ring, bonus = 0, r = Math.random) { const x = r() + ring * .07 + bonus; return x > 1.12 ? 3 : x > .93 ? 2 : x > .68 ? 1 : 0; }
// pool by rarity: filled from the item table at runtime (keeps this module free of rpg-core)
export function poolFrom(ITEMS) { const pool = [[], [], [], []]; for (const [id, D] of Object.entries(ITEMS)) { if (!['weapon', 'shield', 'armor'].includes(D.t) || D.r == null || D.r > 3) continue; if (/^(hollow_|wardens_|scribes_)/.test(id)) continue; pool[D.r].push(id); } return pool; }
export function rollLoot({ ring = 0, bonus = 0, gear = .35, ITEMS, r = Math.random }) {
  const pool = poolFrom(ITEMS), out = { gold: Math.round((4 + r() * 10) * (1 + ring * .8) * (1 + bonus * 2)), items: [], rarity: 0 };
  const pot = r(); if (pot < .45) out.items.push([ring >= 2 && r() < .5 && ITEMS.potion_hp_greater ? 'potion_hp_greater' : 'potion_hp', 1]); else if (pot < .65) out.items.push(['potion_mp', 1]);
  if (r() < gear + bonus) { const t = rollRarity(ring, bonus, r), list = pool[t].length ? pool[t] : pool[0]; out.items.push([list[Math.floor(r() * list.length)], 1]); out.rarity = Math.max(out.rarity, t); }
  if (ITEMS.amber && r() < .12 + ring * .05 + bonus) { const gem = r() < .3 + bonus ? 'moonstone' : 'amber'; out.items.push([gem, 1]); out.rarity = Math.max(out.rarity, ITEMS[gem].r); }
  return out;
}
// an entry may carry a rolled gear instance ([id, q, { x: tier }], loot.mjs): its tier wins over the base rarity
export const rarityOf = (items, ITEMS) => Math.min(RARITY.length - 1, items.reduce((m, [id, , ex]) => Math.max(m, ex && ex.x != null ? ex.x : (ITEMS[id] && ITEMS[id].r) || 0), 0));
