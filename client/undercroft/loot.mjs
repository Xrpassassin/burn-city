// Loot depth (Dawnmere milestone 2, part B): rarity tiers and affix rolls on gear instances, sell/buy prices.
// Pure and import-free (rpg-core imports it; it must not import rpg-core). Node-tested in loot.test.mjs.
// An inventory entry keeps its base id and gains two optional fields (saved in bcUndercroftRPG, cleaned by cleanInst):
//   x: tier 0..4 (Common, Uncommon, Rare, Epic, Legendary)   a: [[affixId, value], ...] (max 3)
// A base item's own rarity (ITEMS[id].r) is its floor; unique items (r 4) never roll affixes.
// Kill switch ?loot2=0: no rolls, affixes and tiers are ignored (saved data is kept), no vendor or paperdoll UI.
export const ON = (() => { try { return !/[?&]loot2=0\b/.test(globalThis.location ? globalThis.location.search : ''); } catch (e) { return true; } })();

// colours match rpg-core RARITY (Eternal Grind's) so the inventory, drops and vendors agree
export const TIERS = [
  { n: 'Common', c: '#bbb', col: 0xe8e2d0, mul: 1, aff: 0 },
  { n: 'Uncommon', c: '#4c4', col: 0x5fd35f, mul: 1.4, aff: 1 },
  { n: 'Rare', c: '#4af', col: 0x4a9cff, mul: 1.9, aff: 2 },
  { n: 'Epic', c: '#b5f', col: 0xb45cff, mul: 2.7, aff: 3 },
  { n: 'Legendary', c: '#fa3', col: 0xffb830, mul: 4, aff: 3 },
];
export const MAX_TIER = TIERS.length - 1;
export const GEAR = ['weapon', 'shield', 'armor'];

// affixes: slot, prefix (pre) or suffix, the stat it changes, how (add | pct of the base), range at tier 1 (grows with the tier)
// stats rpg-core stats() reads from equipped gear: dmg spd crit reach spell stagger (weapon), ar (armor/shield), hp mp stam crit (any worn piece), blk (shield)
export const AFFIXES = {
  keen: { slot: 'weapon', pre: 1, n: 'Keen', stat: 'crit', how: 'add', lo: 3, hi: 6, fmt: v => `+${v}% critical chance` },
  heavy: { slot: 'weapon', pre: 1, n: 'Heavy', stat: 'dmg', how: 'pct', lo: 8, hi: 14, fmt: v => `+${v}% damage` },
  swift: { slot: 'weapon', pre: 1, n: 'Swift', stat: 'spd', how: 'pct', lo: 5, hi: 9, fmt: v => `+${v}% attack speed` },
  long: { slot: 'weapon', pre: 1, n: 'Long', stat: 'reach', how: 'add', lo: .15, hi: .3, d: 2, fmt: v => `+${v} m reach`, melee: 1 },
  embers: { slot: 'weapon', n: 'of Embers', stat: 'spell', how: 'add', lo: 6, hi: 12, pctv: 1, fmt: v => `+${v}% Firebolt damage` },
  bear: { slot: 'any', n: 'of the Bear', stat: 'hp', how: 'add', lo: 6, hi: 12, fmt: v => `+${v} health` },
  owl: { slot: 'any', n: 'of the Owl', stat: 'mp', how: 'add', lo: 6, hi: 12, fmt: v => `+${v} magicka` },
  drover: { slot: 'any', n: 'of the Drover', stat: 'stam', how: 'add', lo: 6, hi: 12, fmt: v => `+${v} stamina` },
  ruin: { slot: 'weapon', n: 'of Ruin', stat: 'stagger', how: 'add', lo: .1, hi: .2, d: 2, fmt: v => `+${Math.round(v * 100)}% stagger`, melee: 1 },
  sturdy: { slot: 'armor', pre: 1, n: 'Sturdy', stat: 'ar', how: 'pct', lo: 10, hi: 18, fmt: v => `+${v}% armor` },
  warded: { slot: 'shield', pre: 1, n: 'Warded', stat: 'blk', how: 'add', lo: 2, hi: 4, pctv: 1, fmt: v => `+${v}% block` },
  braced: { slot: 'shield', pre: 1, n: 'Braced', stat: 'ar', how: 'pct', lo: 12, hi: 20, fmt: v => `+${v}% armor` },
  fox: { slot: 'any', n: 'of the Fox', stat: 'crit', how: 'add', lo: 2, hi: 4, fmt: v => `+${v}% critical chance`, notOn: 'weapon' },
};
export const AFFIX_IDS = Object.keys(AFFIXES);
const fits = (A, t, D) => (A.slot === t || (A.slot === 'any' && A.notOn !== t)) && !(A.melee && D && ['bow', 'crossbow', 'thrown'].includes(D.kind));
// the largest value an affix can roll at any tier (validation clamps to it)
export const maxOf = A => +(A.hi * (1 + .25 * MAX_TIER)).toFixed(A.d || 0);

const clampT = x => Math.max(0, Math.min(MAX_TIER, x | 0));
export const tierOf = (D, inst) => !D ? 0 : clampT(ON && inst && inst.x != null ? Math.max(inst.x, D.r || 0) : (D.r || 0));
// tier roll: ring = how dangerous the area is (0..3), bonus = elite/named. Returns 0..3 (epic ~1.5% at ring 0; legendary only from uniques)
export function rollTier(r = Math.random, ring = 0, bonus = 0) { const x = r() + ring * .06 + bonus; return x > .985 ? 3 : x > .88 ? 2 : x > .66 ? 1 : 0; }

// roll an instance for a gear base at a tier: { x, a } (or null for non-gear / uniques / loot2 off)
export function roll(D, tier, r = Math.random) {
  if (!ON || !D || !GEAR.includes(D.t) || (D.r || 0) >= 4) return null;
  const x = clampT(Math.max(tier, D.r || 0)), n = TIERS[x].aff, pool = AFFIX_IDS.filter(id => fits(AFFIXES[id], D.t, D)), a = [];
  let pre = false;
  for (let k = 0; k < n && pool.length; k++) {
    const opts = pool.filter(id => !a.some(([b]) => b === id || AFFIXES[b].stat === AFFIXES[id].stat) && !(pre && AFFIXES[id].pre)); if (!opts.length) break;
    const id = opts[Math.floor(r() * opts.length) % opts.length], A = AFFIXES[id], v = (A.lo + (A.hi - A.lo) * r()) * (1 + .25 * (x - 1));
    a.push([id, +v.toFixed(A.d || 0) || +(A.lo).toFixed(A.d || 0)]); if (A.pre) pre = true;
  }
  return { x, a };
}

// the effective definition of an inventory entry: base stats + affixes, a decorated name, its tier and affix lines
export function apply(D, inst) {
  if (!D) return D; const x = tierOf(D, inst), a = ON && inst && Array.isArray(inst.a) ? inst.a : [];
  if (!a.length && x === (D.r || 0)) return x ? { ...D, x } : D;
  const o = { ...D, x, aff: [] }; let pre = '', suf = '';
  for (const [id, v] of a) { const A = AFFIXES[id]; if (!A || !fits(A, D.t, D)) continue;
    const base = o[A.stat] || 0, val = A.pctv ? v / 100 : v;
    o[A.stat] = A.how === 'pct' ? base * (1 + v / 100) : base + val;
    if (A.pre && !pre) pre = A.n; else if (!A.pre && !suf) suf = A.n; o.aff.push(A.fmt(v)); }
  for (const k of ['dmg', 'ar']) if (o[k] != null) o[k] = Math.round(o[k]);
  for (const k of ['spd', 'reach', 'stagger']) if (o[k] != null) o[k] = +o[k].toFixed(2);
  for (const k of ['spell', 'blk']) if (o[k] != null) o[k] = +o[k].toFixed(3);
  o.n = (pre ? pre + ' ' : '') + D.n + (suf ? ' ' + suf : ''); o.base = D.n;
  o.val = Math.round((D.val || 0) * TIERS[x].mul);
  return o;
}

// prices: what a vendor asks (buy) and pays (sell); m = the vendor's regard multiplier (vale-story priceMul, 0.8..1.2)
export function buyPrice(D, m = 1) { return Math.max(1, Math.round((D.val || 1) * 1.6 * m)); }
export function sellPrice(D, m = 1) { if (!D || D.t === 'quest' || !(D.val > 0)) return 0; return Math.max(1, Math.floor((D.val || 0) * .4 / m)); }

// validation of the instance fields of one saved inventory entry (returns the fields to keep, or {})
export function cleanInst(raw, D) {
  const o = {}; if (!raw || !D || !GEAR.includes(D.t)) return o;
  if (Number.isFinite(+raw.x)) o.x = clampT(Math.floor(+raw.x));
  if (Array.isArray(raw.a)) { const a = []; for (const e of raw.a.slice(0, 10)) { if (!Array.isArray(e) || a.length >= 3) continue; const A = AFFIXES[e[0]]; if (!A || !fits(A, D.t, D) || a.some(([b]) => b === e[0] || AFFIXES[b].stat === A.stat || (A.pre && AFFIXES[b].pre))) continue; const v = +e[1]; if (!Number.isFinite(v) || v <= 0) continue; a.push([e[0], Math.min(maxOf(A), v)]); } if (a.length) o.a = a; }
  return o;
}

// item comparison (Dec 5, 2026 polish): the hovered/tapped piece vs the one worn in that slot. Rows only for stats either has.
// k: stat, n: label, f: format, dir: +1 higher is better, -1 lower is better (stamina cost per swing)
const pct = v => Math.round(v * 100) + '%', fx = d => v => (+v).toFixed(d);
export const CMP_STATS = [
  { k: 'dmg', n: 'Damage', f: fx(0), dir: 1 }, { k: 'spd', n: 'Speed', f: fx(2), dir: 1 }, { k: 'reach', n: 'Reach', f: v => (+v).toFixed(2) + ' m', dir: 1 },
  { k: 'st', n: 'Stamina per swing', f: fx(0), dir: -1, only: 'weapon' }, { k: 'crit', n: 'Critical', f: v => (+v).toFixed(0) + '%', dir: 1 }, { k: 'stagger', n: 'Stagger', f: pct, dir: 1 },
  { k: 'spell', n: 'Firebolt', f: v => '+' + pct(v), dir: 1 }, { k: 'ar', n: 'Armor', f: fx(0), dir: 1 }, { k: 'blk', n: 'Block', f: pct, dir: 1 },
  { k: 'hp', n: 'Health', f: v => '+' + (+v).toFixed(0), dir: 1 }, { k: 'mp', n: 'Magicka', f: v => '+' + (+v).toFixed(0), dir: 1 }, { k: 'stam', n: 'Stamina', f: v => '+' + (+v).toFixed(0), dir: 1 },
];
// A = candidate (effective def), B = worn (effective def or null). [{ k, n, a, b, d, better: 1 | -1 | 0, txt }]
export function compare(A, B) {
  if (!A) return []; const out = [], num = (D, k) => D && Number.isFinite(+D[k]) ? +D[k] : 0;
  for (const S of CMP_STATS) { if (S.only && A.t !== S.only) continue; const a = num(A, S.k), b = num(B, S.k); if (!a && !b) continue;
    const d = +(a - b).toFixed(4), better = Math.abs(d) < 1e-6 ? 0 : Math.sign(d) * S.dir;
    const dt = !B || !d ? '' : (d > 0 ? '+' : '\u2212') + S.f(Math.abs(d)).replace(/^\+/, '');
    out.push({ k: S.k, n: S.n, a, b, d, better, txt: S.f(a), dtxt: dt }); }
  return out;
}
// the equipment slot a definition is worn in (weapon, shield, armor) or null
export const slotOf = D => D && GEAR.includes(D.t) ? D.t : null;
