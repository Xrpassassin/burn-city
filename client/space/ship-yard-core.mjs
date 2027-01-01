// Shipyard + upgrade paths (Dec 26 2026 hangar pass; Derrik: "work on the hangars and upgrade paths and screens of the ships",
// borrowing from major space games where it fits). Rules only (no DOM / three). Built on the Orbital Frontier economy:
// hulls are pilot-market ITEMS, systems are its weapon / shield / booster items, bay modules are gof-hangar-core MODULES.
// Ideas taken (mechanics only, nothing copied):
//   - ship LINES with tiers and a prerequisite hull for tier III (EVE Online's T1→T2 hull ladder, Freelancer's
//     light→heavy fighter progression); the class role names follow Galaxy on Fire 2's hangar;
//   - per-system UPGRADE TRACKS (FTL's system bars: Hull, Shields, Engines, Weapons, Cargo) with one-tap "next tier";
//   - Elite Dangerous-style module class badges (I–IV) are the existing outfitting bay classes.
import { ITEMS, getShipStats, hullUnlocked } from './pilot-market.mjs';
import { HULL_SPECS, MODULES, CORE, bonusFor, baysOf, spare, bayFor } from './gof-hangar-core.mjs';
import { HULL_CLASS, CLASSES as COMBAT } from './space-combat-core.mjs';

export const SHIPYARD_ON = (() => { try { return new URLSearchParams(globalThis.location?.search || '').get('shipyard') !== '0'; } catch { return true; } })();
export const LINES = Object.freeze([
  Object.freeze({ id: 'fighter', name: 'Fighter line', blurb: 'Fast all-rounders. Overdrive special.', hulls: Object.freeze(['cb1', 'talon', 'striker']) }),
  Object.freeze({ id: 'interceptor', name: 'Interceptor', blurb: 'Fastest hull, homing missiles.', hulls: Object.freeze(['raptor']) }),
  Object.freeze({ id: 'gunship', name: 'Gunship line', blurb: 'Heavy armor and cannons. Flak barrage.', hulls: Object.freeze(['warden', 'zenith']) }),
  Object.freeze({ id: 'industry', name: 'Haulers & support', blurb: 'Cargo, mining and squadron repairs.', hulls: Object.freeze(['prospector', 'mender', 'vanguard']) }),
]);
export const YARD_HULLS = Object.freeze(LINES.flatMap(l => l.hulls));
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
export const lineOf = id => LINES.find(l => l.hulls.includes(id)) || null;
export const tierOf = id => { const l = lineOf(id); return l ? l.hulls.indexOf(id) + 1 : 1; };
export const tierLabel = id => 'Tier ' + ROMAN[tierOf(id)];

// what the shipyard shows for one hull: stats as flown with your current systems (no bay modules: they stay with each hull),
// compare against the hull you fly now, and whether you may buy it.
export function yardEntry(market, hangar, id) {
  const it = ITEMS[id], spec = HULL_SPECS[id], cls = COMBAT[HULL_CLASS[id] || 'fighter'];
  const view = { ...market, ship: id };
  const s = getShipStats(view, hangar), cur = getShipStats(market, hangar);
  const owned = market.inventory?.[id] === 1, flying = market.ship === id, unlocked = hullUnlocked(market, id);
  return {
    id, name: it.name, price: it.price, owned, flying, unlocked, requires: it.requires || null, requiresName: it.requires ? ITEMS[it.requires].name : null,
    line: lineOf(id)?.id || null, tier: tierOf(id), cls: cls.id, clsName: cls.name, role: spec.role, special: cls.special,
    hardpoints: spec.hardpoints, bays: spec.bays, wings: it.wingSlots,
    stats: { hull: s.hull, shield: s.shield, cargo: s.cargoLimit, handling: s.handling ?? 1, speed: cls.speed },
    delta: { hull: s.hull - cur.hull, cargo: s.cargoLimit - cur.cargoLimit, handling: +((s.handling ?? 1) - (cur.handling ?? 1)).toFixed(2) },
    canBuy: !owned && unlocked && market.credits >= it.price,
  };
}

// ---- upgrade tracks for one hull: Hull, Shields, Engines, Weapons, Cargo. Each tier is a bay module or a core item;
// `next` is the cheapest tier above what is fitted now (null at the top). Core items move with you between hulls, bay
// modules stay with the hull (the outfitting bay's rules).
export const TRACKS = Object.freeze([
  Object.freeze({ id: 'hull', name: 'Hull', icon: '◆', steps: Object.freeze([['module', 'armor']]) }),
  Object.freeze({ id: 'shields', name: 'Shields', icon: '◈', steps: Object.freeze([['core', 'shield'], ['module', 'shieldcap']]) }),
  Object.freeze({ id: 'engines', name: 'Engines', icon: '➤', steps: Object.freeze([['core', 'boost'], ['module', 'thrusters']]) }),
  Object.freeze({ id: 'weapons', name: 'Weapons', icon: '✸', steps: Object.freeze([['core', 'weapon']]) }),
  Object.freeze({ id: 'cargo', name: 'Cargo', icon: '▤', steps: Object.freeze([['module', 'cargo']]) }),
]);
const coreItems = slot => slot === 'weapon'
  ? Object.values(ITEMS).filter(x => x.slot === 'weapon').sort((a, b) => a.power - b.power || a.price - b.price).map(x => x.id)   // by damage: the next step always hits harder
  : CORE[slot].items;
export function upgradePath(market, hangar, hull) {
  const bays = baysOf(hangar, hull);
  return TRACKS.map(t => {
    const tiers = [];
    for (const [kind, key] of t.steps) {
      if (kind === 'core') for (const id of coreItems(key)) {
        const it = ITEMS[id];
        tiers.push({ kind, slot: key, id, name: it.name, price: it.price, owned: market.inventory?.[id] === 1, fitted: market.fitted?.[key] === id });
      } else for (let i = 1; i <= 4; i++) {
        const id = `${key}-${i}`, m = MODULES[id];
        tiers.push({ kind, cat: key, id, name: m.name, tier: i, price: m.price, owned: spare(hangar, id) > 0, fitted: bays.includes(id) });
      }
    }
    // a step's "level" = index of its fitted tier (core and module steps count separately, then add up)
    let level = 0, next = null;
    for (const [kind, key] of t.steps) {
      const part = tiers.filter(x => (kind === 'core' ? x.slot === key : x.cat === key));
      const at = part.findIndex(x => x.fitted);
      level += at + 1;
      const n = part[at + 1];
      if (!next && n) {
        const bay = n.kind === 'module' ? bayFor(hangar, hull, n.cat) : 0;
        next = { ...n, bay, blocked: n.kind === 'module' && bay < 0 ? 'bays-full' : null };
      }
    }
    return { id: t.id, name: t.name, icon: t.icon, level, max: tiers.length, tiers, next };
  });
}
// one-line summary of the hull as a GoF-style spec plate (shown under the preview)
export function specLine(id) {
  const spec = HULL_SPECS[id], it = ITEMS[id];
  return `${spec.role} · ${tierLabel(id)} · ${spec.hardpoints} hardpoint${spec.hardpoints > 1 ? 's' : ''} · ${spec.bays} bays · ${it.wingSlots} wings`;
}
export { bonusFor };
// buy a hull outright at catalog price (ISS hangar / shipyard). Pure: (market, id) → { ok, market } | { ok:false, reason }
export function buyHull(market, id) {
  const it = ITEMS[id];
  if (!it || it.group !== 'Hulls') return { ok: false, reason: 'Unknown hull.' };
  if (market.inventory?.[id] === 1) return { ok: false, reason: 'You already own this hull.' };
  if (!hullUnlocked(market, id)) return { ok: false, reason: `Own the ${ITEMS[it.requires].name} first: the ${it.name} is the next step on its line.` };
  if (!(market.credits >= it.price)) return { ok: false, reason: 'Not enough credits.' };
  return { ok: true, market: { ...market, credits: market.credits - it.price, inventory: { ...market.inventory, [id]: 1 } }, total: it.price };
}
