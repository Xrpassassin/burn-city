// Weapon loadouts (Dec 10, 2026; Derrik: "each gun can have its own default sight, plus attachments and a short per-weapon
// upgrade tree, as long as it doesn't get too diluted"). Pure, no DOM; shared by Ground Conquest and anything else that uses
// gunplay-core profiles (space boarding combat can import it as-is).
// - 4 attachment slots (optic, muzzle, grip, magazine), 3-4 options each, every option a clear trade-off.
// - one upgrade tree per class: 2 tiers × 2 mutually exclusive nodes + a capstone (5 nodes), paid with weapon XP earned by
//   fighting with that class. Attachments unlock with renown (server-recorded). In-game progression only: nothing tradable.
// applyLoadout(cls, loadout) -> { g: gunplay profile, w: weapon stats } with every modifier folded in; the base tables stay
// frozen. A loadout is { optic, muzzle, grip, mag, tree: [node ids] }; unknown/locked/foreign entries are dropped by clean().
import { GUNPLAY, SIGHTS } from './gunplay-core.mjs';

export const SLOTS = Object.freeze(['optic', 'muzzle', 'grip', 'mag']);
export const SLOT_NAMES = Object.freeze({ optic: 'Optic', muzzle: 'Muzzle', grip: 'Grip / stock', mag: 'Magazine' });
// m = multipliers on gunplay/weapon fields (spread, move, climb, patK = horizontal recoil, raise, fall = falloff ranges,
// dmg, rate = seconds between shots, mag, reload, flash = muzzle flash size, loud = how far AI hear it (perception, later PRs))
export const ATTACHMENTS = Object.freeze({
  optic: Object.freeze({
    iron: { name: 'Iron sights', text: 'Fastest to raise', unlock: 0 },
    dot: { name: 'Red dot', text: 'Clear dot, near-instant', unlock: 0 },
    acog: { name: 'ACOG 4x', text: '4x zoom · slower to raise, wider when moving', unlock: 60 },
    scope: { name: 'Sniper scope', text: '8x · sway, hold breath · slow', unlock: 120, only: ['sniper', 'elite', 'trooper'] },
  }),
  muzzle: Object.freeze({
    none: { name: 'Standard', text: '—', unlock: 0, m: {} },
    comp: { name: 'Compensator', text: '−25 % climb · bigger flash', unlock: 30, m: { climb: .75, flash: 1.4 } },
    supp: { name: 'Suppressor', text: 'Quiet, small flash · −8 % damage', unlock: 90, m: { dmg: .92, flash: .35, loud: .3 } },
    long: { name: 'Long barrel', text: '+25 % range · slower to raise', unlock: 150, m: { fall: 1.25, raise: 1.15 } },
  }),
  grip: Object.freeze({
    none: { name: 'Standard', text: '—', unlock: 0, m: {} },
    vert: { name: 'Vertical grip', text: '−30 % side recoil · +8 % climb', unlock: 20, m: { patK: .7, climb: 1.08 } },
    angled: { name: 'Angled grip', text: '−30 % raise time · +10 % hip spread', unlock: 70, m: { raise: .7, spread: 1.1 } },
    stock: { name: 'Heavy stock', text: '−30 % move spread · −8 % speed', unlock: 110, m: { move: .7, speed: .92 } },
  }),
  mag: Object.freeze({
    std: { name: 'Standard', text: '—', unlock: 0, m: {} },
    ext: { name: 'Extended', text: '+50 % rounds · +20 % reload', unlock: 40, m: { mag: 1.5, reload: 1.2 } },
    quick: { name: 'Quick-draw', text: '−35 % reload · −20 % rounds', unlock: 80, m: { reload: .65, mag: .8 } },
  }),
});
export const DEFAULT_LOADOUT = Object.freeze({ muzzle: 'none', grip: 'none', mag: 'std', tree: Object.freeze([]) });
// per-class upgrade tree: a1|a2 (pick one), b1|b2 (pick one, needs tier a), cap (needs tier b). cost = weapon XP.
const tree = (a1, a2, b1, b2, cap) => Object.freeze({ a1: { ...a1, tier: 'a', cost: 40 }, a2: { ...a2, tier: 'a', cost: 40 }, b1: { ...b1, tier: 'b', cost: 90 }, b2: { ...b2, tier: 'b', cost: 90 }, cap: { ...cap, tier: 'c', cost: 160 } });
export const TREES = Object.freeze({
  trooper: tree({ name: 'Hair trigger', text: '+12 % fire rate · +20 % bloom', m: { rate: .89, fire: 1.2 } }, { name: 'Steady hands', text: '−20 % bloom · −6 % fire rate', m: { fire: .8, rate: 1.06 } },
    { name: 'Heavy bolts', text: '+12 % damage · +15 % climb', m: { dmg: 1.12, climb: 1.15 } }, { name: 'Match barrel', text: '+20 % range · −5 % damage', m: { fall: 1.2, dmg: .95 } },
    { name: 'Veteran', text: '+20 % headshot damage', m: { head: 1.2 } }),
  heavy: tree({ name: 'Spun barrels', text: '+15 % fire rate · +25 % climb', m: { rate: .87, climb: 1.25 } }, { name: 'Bipod brace', text: '−25 % ADS spread · slower raise', m: { ads: .75, raise: 1.25 } },
    { name: 'Belt feed', text: '+40 % rounds · +25 % reload', m: { mag: 1.4, reload: 1.25 } }, { name: 'Tracer rounds', text: '+10 % damage · bigger flash', m: { dmg: 1.1, flash: 1.3 } },
    { name: 'Suppressive fire', text: 'Hits suppress harder (AI miss more)', m: { sup: 1.6 } }),
  sniper: tree({ name: 'Free-float barrel', text: '−30 % scope sway · slower raise', m: { sway: .7, raise: 1.15 } }, { name: 'Light bolt', text: '−20 % time between shots · +20 % climb', m: { rate: .8, climb: 1.2 } },
    { name: 'Deep lungs', text: '+50 % hold-breath time', m: { breath: 1.5 } }, { name: 'Hollow points', text: '+15 % body damage · −20 % headshot bonus', m: { dmg: 1.15, head: .8 } },
    { name: 'One shot', text: '+25 % headshot damage', m: { head: 1.25 } }),
  engineer: tree({ name: 'Choke', text: '−25 % pellet spread · −10 % damage', m: { spread: .75, dmg: .9 } }, { name: 'Slug ready', text: '+30 % range', m: { fall: 1.3 } },
    { name: 'Shell holder', text: '+2 shells · +15 % reload', m: { magAdd: 2, reload: 1.15 } }, { name: 'Pump polish', text: '−20 % time between shots', m: { rate: .8 } },
    { name: 'Breacher', text: '+15 % damage up close', m: { dmg: 1.15 } }),
  officer: tree({ name: 'Hair trigger', text: '+15 % fire rate · +20 % bloom', m: { rate: .87, fire: 1.2 } }, { name: 'Long slide', text: '+20 % range', m: { fall: 1.2 } },
    { name: 'Plasma charge', text: '+15 % damage · −2 rounds', m: { dmg: 1.15, magAdd: -2 } }, { name: 'Fast hands', text: '−30 % reload', m: { reload: .7 } },
    { name: 'Command presence', text: '−15 % spread while aiming', m: { ads: .85 } }),
  elite: tree({ name: 'Overclock', text: '+10 % fire rate · +15 % climb', m: { rate: .91, climb: 1.15 } }, { name: 'Gyro stabiliser', text: '−25 % move spread', m: { move: .75 } },
    { name: 'AP rounds', text: '+10 % damage · −10 % rounds', m: { dmg: 1.1, mag: .9 } }, { name: 'Twin mag', text: '−35 % reload', m: { reload: .65 } },
    { name: 'Vanguard', text: '+15 % headshot damage · −10 % bloom', m: { head: 1.15, fire: .9 } }),
});
export const TREE_IDS = Object.freeze(['a1', 'a2', 'b1', 'b2', 'cap']);
const owns = (l, id) => (l.tree || []).includes(id);
// can this node be bought now? (exclusive within a tier, needs the tier below, enough XP)
export function canBuy(cls, l, id, xp) {
  const n = TREES[cls]?.[id]; if (!n || owns(l, id)) return false;
  const t = l.tree || [], tierA = t.includes('a1') || t.includes('a2'), tierB = t.includes('b1') || t.includes('b2');
  if (n.tier === 'a' && tierA) return false;
  if (n.tier === 'b' && (!tierA || tierB)) return false;
  if (n.tier === 'c' && !tierB) return false;
  return (xp | 0) >= n.cost;
}
export const treeSpent = (cls, l) => (l.tree || []).reduce((n, id) => n + (TREES[cls]?.[id]?.cost || 0), 0);
export const optionOk = (cls, slot, id, renown) => { const a = ATTACHMENTS[slot]?.[id]; return !!a && (renown | 0) >= a.unlock && (!a.only || a.only.includes(cls)) && !(slot === 'optic' && cls === 'engineer' && (id === 'acog' || id === 'scope')); };
// keep only valid, unlocked entries (save files from older builds, other devices, hand edits)
export function clean(cls, l = {}, renown = 0) {
  const g = GUNPLAY[cls] || GUNPLAY.trooper, out = { optic: g.sight, muzzle: 'none', grip: 'none', mag: 'std', tree: [] };
  for (const s of SLOTS) if (l[s] && optionOk(cls, s, l[s], renown)) out[s] = l[s];
  const t = []; for (const id of TREE_IDS) if ((l.tree || []).includes(id) && canBuy(cls, { tree: t }, id, 1e9)) t.push(id);
  out.tree = t; return out;
}
// fold attachments + tree into a gunplay profile + weapon stats
export function applyLoadout(cls, base, l) {
  const g0 = GUNPLAY[cls] || GUNPLAY.trooper, m = {};
  const mul = o => { for (const [k, v] of Object.entries(o || {})) m[k] = k === 'magAdd' ? (m[k] || 0) + v : (m[k] ?? 1) * v; };
  for (const s of SLOTS) if (s !== 'optic') mul(ATTACHMENTS[s][l[s]]?.m);
  for (const id of l.tree || []) mul(TREES[cls]?.[id]?.m);
  const k = x => m[x] ?? 1;
  const g = { ...g0, sight: SIGHTS[l.optic] ? l.optic : g0.sight, spread: g0.spread * k('spread'), ads: g0.ads * k('ads'), move: g0.move * k('move'), fire: g0.fire * k('fire'), climb: g0.climb * k('climb'),
    pat: g0.pat.map(p => p * k('patK')), fall: [g0.fall[0] * k('fall'), g0.fall[1] * k('fall'), g0.fall[2]], head: g0.head * k('head'), raiseK: k('raise'), swayK: k('sway'), breathK: k('breath'), flashK: k('flash'), loud: k('loud'), supK: k('sup') };
  const w = { ...base, dmg: base.dmg * k('dmg'), rate: base.rate * k('rate'), mag: Math.max(1, Math.round(base.mag * k('mag')) + (m.magAdd || 0)), reload: base.reload * k('reload'), range: base.range * Math.sqrt(k('fall')), speed: base.speed * k('speed') };
  return { g, w, m };
}
// weapon XP for one battle with a class (kills and captures; in-game only)
export const xpFor = ({ kills = 0, caps = 0, won = false } = {}) => Math.min(120, kills * 6 + caps * 15 + (won ? 20 : 5));
