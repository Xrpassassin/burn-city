import { guardStorage } from '../js/safe-save-core.mjs';   // validated saves + backup slot (Jan 1, 2027)
// Galaxy on Fire 2-style outfitting bay (rules only, no DOM / three). Built ON the Orbital Frontier economy: credits,
// hulls and the four core systems (weapon, shield, booster, mining laser) are the frontier save's items
// (pilot-market.mjs ITEMS, fitted with fitItem). This module adds per-hull specs (armor, handling, weapon hardpoints,
// equipment bays) and tiered bay modules (armor plating, shield capacitors, maneuvering thrusters, cargo expansions,
// scanners, tractor beam emitters, drone bays) kept in their own save key (burn-city.space-hangar.v1, carried to the
// wallet by the #848 progress sync's `burn-city.space-*` prefix). In-game credits only; no wallet, no XRP, no wagers.
// Kill switch ?gofhangar=0: no bonuses (getShipStats exactly as before) and no outfitting bay.
export const HANGAR_KEY = 'burn-city.space-hangar.v1';
export const FRONTIER_KEY = 'burn-city.orbital-frontier.v1';
export const GOF_HANGAR_ON = (() => { try { return new URLSearchParams(globalThis.location?.search || '').get('gofhangar') !== '0'; } catch { return true; } })();

// Per-hull specs. hull/cargo/wing slots stay in pilot-market ITEMS; weapon hardpoints mirror GoF mounts where the hull is
// sold there. handling = turn-rate multiplier (space-roam-core clamps .6–1.5).
export const HULL_SPECS = Object.freeze({
  cb1:        Object.freeze({ armor: 0,  handling: 1.00, hardpoints: 1, bays: 2, role: 'Explorer' }),
  talon:      Object.freeze({ armor: 10, handling: 1.15, hardpoints: 2, bays: 2, role: 'Fighter' }),
  raptor:     Object.freeze({ armor: 15, handling: 1.22, hardpoints: 3, bays: 3, role: 'Interceptor' }),
  prospector: Object.freeze({ armor: 25, handling: 0.86, hardpoints: 1, bays: 4, role: 'Hauler' }),
  mender:     Object.freeze({ armor: 20, handling: 0.96, hardpoints: 2, bays: 4, role: 'Support' }),
  warden:     Object.freeze({ armor: 40, handling: 0.82, hardpoints: 3, bays: 3, role: 'Gunship' }),
  vanguard:   Object.freeze({ armor: 45, handling: 0.76, hardpoints: 2, bays: 5, role: 'Carrier' }),
  striker:    Object.freeze({ armor: 30, handling: 1.12, hardpoints: 3, bays: 3, role: 'Heavy fighter' }),
  zenith:     Object.freeze({ armor: 60, handling: 0.72, hardpoints: 4, bays: 5, role: 'Battlecruiser' }),
});
export const HULL_IDS = Object.freeze(Object.keys(HULL_SPECS));
export const validHull = id => typeof id === 'string' && Object.hasOwn(HULL_SPECS, id);

// GoF-style item classes. Colour per class is shared by the UI badge and the stat bars.
export const CLASSES = Object.freeze([
  Object.freeze({ id: 1, name: 'Class I', short: 'I', color: '#b8c4cc' }),
  Object.freeze({ id: 2, name: 'Class II', short: 'II', color: '#6fe08a' }),
  Object.freeze({ id: 3, name: 'Class III', short: 'III', color: '#5ab8ff' }),
  Object.freeze({ id: 4, name: 'Class IV', short: 'IV', color: '#c58cff' }),
]);
const PRICE_K = [1, 2.4, 5, 9];

// Bay module categories. `stat` is the one number the module adds; `fx` names the visible change in flight.
export const CATEGORIES = Object.freeze({
  armor:    Object.freeze({ id: 'armor', name: 'Armor plating', icon: '◆', stat: 'hull', unit: ' hull', base: 140, values: [15, 35, 60, 90], names: ['Ferro plating', 'Titan weave', 'Reactive armor', 'Ablative bastion'], blurb: 'Bolted plates. More hull before you are towed home.' }),
  shieldcap:Object.freeze({ id: 'shieldcap', name: 'Shield capacitor', icon: '◍', stat: 'shield', unit: ' shield', base: 160, values: [10, 22, 36, 52], names: ['Cap cell', 'Twin capacitor', 'Flux reservoir', 'Aegis lattice'], blurb: 'Stores extra shield charge. Adds a shimmer to your hull.', fx: 'shield' }),
  thrusters:Object.freeze({ id: 'thrusters', name: 'Maneuvering thrusters', icon: '↻', stat: 'handling', unit: '% turn', pct: true, base: 150, values: [.06, .12, .2, .28], names: ['RCS kit', 'Vector jets', 'Gimbal array', 'Inertial dampers'], blurb: 'Turn and pitch faster.' }),
  cargo:    Object.freeze({ id: 'cargo', name: 'Cargo expansion', icon: '▤', stat: 'cargo', unit: ' cargo', base: 120, values: [6, 12, 20, 30], names: ['Strap racks', 'Pod rail', 'Compressed hold', 'Fold-space bay'], blurb: 'More room for ore and trade goods.' }),
  scanner:  Object.freeze({ id: 'scanner', name: 'Scanner', icon: '◎', stat: 'scan', unit: '% bounty', pct: true, base: 170, values: [.05, .1, .16, .22], names: ['Survey scanner', 'Deep scanner', 'Signal analyzer', 'Omni array'], blurb: 'Finds weak spots and salvage: extra frontier bounty.' }),
  tractor:  Object.freeze({ id: 'tractor', name: 'Tractor beam', icon: '⇉', stat: 'tractor', unit: '% range', pct: true, base: 130, values: [.25, .5, .8, 1.2], names: ['Tow emitter', 'Graviton tether', 'Mag-lock beam', 'Singularity hook'], blurb: 'Reach wrecks from further away.', fx: 'tractor' }),
  drone:    Object.freeze({ id: 'drone', name: 'Drone bay', icon: '✦', stat: 'mining', unit: ' mining', base: 210, values: [.5, 1, 1.5, 2], names: ['Mite drone', 'Twin mites', 'Harvester wing', 'Swarm hive'], blurb: 'Mining drones fly with you and add drill power.', fx: 'drones' }),
});
export const CATEGORY_IDS = Object.freeze(Object.keys(CATEGORIES));

export const MODULES = Object.freeze(Object.fromEntries(CATEGORY_IDS.flatMap(cat => CATEGORIES[cat].values.map((value, i) => {
  const c = CATEGORIES[cat], id = `${cat}-${i + 1}`;
  return [id, Object.freeze({ id, cat, tier: i + 1, name: c.names[i], value, price: Math.round(c.base * PRICE_K[i] / 5) * 5 })];
}))));
export const SELL_RATE = 0.48;                        // same as pilot-market surplus tech
export const sellPrice = id => MODULES[id] ? Math.floor(MODULES[id].price * SELL_RATE) : 0;

// Core systems = the frontier's existing fitted slots and their items (tiers by price order).
export const CORE = Object.freeze({
  weapon: Object.freeze({ name: 'Weapon', icon: '✸', items: Object.freeze(['gun-basic', 'gun-ion', 'gun-lance']), unit: ' dmg' }),
  shield: Object.freeze({ name: 'Shield generator', icon: '◈', items: Object.freeze(['shield-basic', 'shield-vector', 'shield-bastion']), unit: ' shield' }),
  boost:  Object.freeze({ name: 'Booster', icon: '➤', items: Object.freeze(['boost-basic', 'boost-ion', 'boost-fusion']), unit: '× boost' }),
  mining: Object.freeze({ name: 'Mining laser', icon: '⚒', items: Object.freeze(['laser-basic', 'laser-pulse', 'laser-deep']), unit: ' mining' }),
});
export const CORE_SLOTS = Object.freeze(Object.keys(CORE));
export const coreTier = itemId => { for (const s of CORE_SLOTS) { const i = CORE[s].items.indexOf(itemId); if (i >= 0) return i + 1; } return 0; };
// Booster tier → engine glow colour in flight + the hangar preview (stock = CB1 amber).
export const ENGINE_GLOW = Object.freeze([0xff8a3a, 0xffb050, 0x4fd8ff, 0xc070ff]);

const int = (v, lo, hi, d) => Number.isSafeInteger(v) && v >= lo && v <= hi ? v : d;
const own = (o, k) => !!o && typeof o === 'object' && Object.hasOwn(o, k);

export function defaultHangar() { return { v: 1, owned: {}, fit: {} }; }
// Any junk → a valid hangar. A hull's bays hold at most one module per category; a module fitted somewhere is one owned unit.
export function cleanHangar(raw) {
  const h = defaultHangar(); if (!raw || typeof raw !== 'object') return h;
  for (const id of Object.keys(MODULES)) { const n = int(raw.owned?.[id], 0, 99, 0); if (n) h.owned[id] = n; }
  const used = {};
  for (const hull of HULL_IDS) {
    const bays = HULL_SPECS[hull].bays, list = Array.isArray(raw.fit?.[hull]) ? raw.fit[hull] : [];
    const out = Array(bays).fill(null), cats = new Set();
    for (let i = 0; i < Math.min(bays, list.length); i++) {
      const m = MODULES[typeof list[i] === 'string' && own(MODULES, list[i]) ? list[i] : ''];
      if (!m || cats.has(m.cat) || (used[m.id] || 0) >= (h.owned[m.id] || 0)) continue;
      out[i] = m.id; cats.add(m.cat); used[m.id] = (used[m.id] || 0) + 1;
    }
    if (out.some(Boolean)) h.fit[hull] = out;
  }
  return h;
}
export const fittedCount = (h, id) => Object.values(h.fit || {}).reduce((n, l) => n + l.filter(x => x === id).length, 0);
export const spare = (h, id) => (h.owned?.[id] || 0) - fittedCount(h, id);
export const baysOf = (h, hull) => validHull(hull) ? (h.fit?.[hull] || Array(HULL_SPECS[hull].bays).fill(null)) : [];

// What a hull's bays add. Used by pilot-market getShipStats (hull, shield, cargo, mining, handling), the flight FX
// (shield/drones/tractor) and the frontier bounty (scan).
export function bonusFor(h, hull) {
  const b = { hull: 0, shield: 0, cargo: 0, mining: 0, handling: 1, scan: 0, tractor: 1, drones: 0, shieldTier: 0, tractorTier: 0 };
  if (!validHull(hull)) return b;
  const spec = HULL_SPECS[hull]; b.hull += spec.armor; b.handling = spec.handling;
  for (const id of baysOf(h, hull)) {
    const m = MODULES[id]; if (!m) continue;
    if (m.cat === 'armor') b.hull += m.value;
    else if (m.cat === 'shieldcap') { b.shield += m.value; b.shieldTier = m.tier; }
    else if (m.cat === 'thrusters') b.handling = +(b.handling * (1 + m.value)).toFixed(3);
    else if (m.cat === 'cargo') b.cargo += m.value;
    else if (m.cat === 'scanner') b.scan = m.value;
    else if (m.cat === 'tractor') { b.tractor = 1 + m.value; b.tractorTier = m.tier; }
    else if (m.cat === 'drone') { b.mining += m.value; b.drones = m.tier; }
  }
  return b;
}

// ---------- actions: (hangar, market, …) → { ok, hangar, market } | { ok:false, reason }. Pure; callers persist.
// ---------- stored hangar (browser): parsed once per change of the raw string. No storage (node tests) → null bonus, so
// pilot-market numbers stay exactly as before outside the browser and with ?gofhangar=0.
let cacheRaw, cacheH = null;
export function storedHangar(storage = globalThis.localStorage) {
  storage = guardStorage(storage);
  if (!storage) return null;
  try { const raw = storage.getItem(HANGAR_KEY); if (raw !== cacheRaw) { cacheRaw = raw; cacheH = cleanHangar(raw ? JSON.parse(raw) : null); } } catch { cacheH = cacheH || defaultHangar(); }
  return cacheH;
}
export function saveHangar(h, storage = globalThis.localStorage) {
  storage = guardStorage(storage);
  const c = cleanHangar(h); try { storage?.setItem(HANGAR_KEY, JSON.stringify(c)); } catch {} return c;
}
export function storedBonus(hull, storage) { if (!GOF_HANGAR_ON) return null; const h = storedHangar(storage); return h ? bonusFor(h, hull) : null; }
// the hull in the frontier save (the one you fly), for modules that only know the save (wreck tractor)
export function flyingBonus(storage = globalThis.localStorage) {
  if (!GOF_HANGAR_ON || !storage) return null;
  try { const ship = JSON.parse(storage.getItem(FRONTIER_KEY) || '{}')?.market?.ship; return storedBonus(validHull(ship) ? ship : 'cb1', storage); } catch { return null; }
}

const fail = reason => ({ ok: false, reason });
const CAP = 9_999_999;
const cloneH = h => ({ v: 1, owned: { ...h.owned }, fit: Object.fromEntries(Object.entries(h.fit || {}).map(([k, l]) => [k, [...l]])) });
export function buyModule(hangar, market, id) {
  const m = own(MODULES, id) ? MODULES[id] : null; if (!m) return fail('Unknown module.');
  if (!(market?.credits >= m.price)) return fail('Not enough credits.');
  const h = cloneH(cleanHangar(hangar)); if ((h.owned[id] || 0) >= 99) return fail('Storage full.');
  h.owned[id] = (h.owned[id] || 0) + 1;
  return { ok: true, hangar: h, market: { ...market, credits: market.credits - m.price }, total: m.price };
}
export function sellModule(hangar, market, id) {
  const h = cloneH(cleanHangar(hangar)), m = own(MODULES, id) ? MODULES[id] : null;
  if (!m || spare(h, id) < 1) return fail('Unequip it first, or you do not own a spare.');
  const total = sellPrice(id); if (market.credits + total > CAP) return fail('Credit balance limit reached.');
  if (!--h.owned[id]) delete h.owned[id];
  return { ok: true, hangar: h, market: { ...market, credits: market.credits + total }, total };
}
// Fit module `id` (owned spare) into `hull`'s bay `bay` (null id = empty the bay). A module of the same category already in
// another bay of this hull is swapped out (one per category per hull).
export function fitModule(hangar, market, hull, bay, id) {
  if (!validHull(hull) || market?.inventory?.[hull] !== 1) return fail('You must own that hull.');
  const h = cloneH(cleanHangar(hangar)), bays = [...baysOf(h, hull)];
  if (!Number.isSafeInteger(bay) || bay < 0 || bay >= bays.length) return fail('No such bay.');
  if (id == null) { bays[bay] = null; h.fit[hull] = bays; return { ok: true, hangar: cleanHangar(h), market }; }
  const m = own(MODULES, id) ? MODULES[id] : null; if (!m) return fail('Unknown module.');
  const same = bays.findIndex((x, i) => i !== bay && x && MODULES[x].cat === m.cat);
  if (same >= 0) bays[same] = null;
  const prev = bays[bay]; bays[bay] = null; h.fit[hull] = bays;
  if (spare(h, id) < 1) return fail('Buy one first: every fitted module needs its own unit.');
  bays[bay] = id; h.fit[hull] = bays;
  const out = cleanHangar(h);
  return { ok: true, hangar: out, market, replaced: prev && prev !== id ? prev : null };
}
// The bay a new module of category `cat` should go into: the one already holding that category, else the first empty one.
export function bayFor(hangar, hull, cat) {
  const bays = baysOf(hangar, hull); const same = bays.findIndex(x => x && MODULES[x].cat === cat);
  return same >= 0 ? same : bays.findIndex(x => !x);
}
// Core systems: buy a frontier item anywhere in the bay at its catalog price (stations sell the same at item.price).
export function buyCore(market, item) {
  if (!item || !CORE_SLOTS.includes(item.slot)) return fail('Not a core system.');
  if (market.inventory?.[item.id] === 1) return fail('You already own this equipment.');
  if (!(market.credits >= item.price)) return fail('Not enough credits.');
  return { ok: true, market: { ...market, credits: market.credits - item.price, inventory: { ...market.inventory, [item.id]: 1 } }, total: item.price };
}

// ---------- hangar card (what the UI draws): stats with bar fractions, plus compare-to-current for a candidate.
export const BAR_MAX = Object.freeze({ hull: 360, shield: 150, weapon: 34, boost: 1.9, handling: 1.6, cargo: 120, mining: 6 });
export const BAR_LABEL = Object.freeze({ hull: 'Hull', shield: 'Shield', weapon: 'Weapon', boost: 'Boost', handling: 'Handling', cargo: 'Cargo', mining: 'Mining' });
const norm = s => ({ hull: s.hull, shield: s.shield, weapon: s.weapon, boost: s.boost, handling: s.handling ?? 1, cargo: s.cargoLimit, mining: s.mining });
export function card(statsFn, market, hangar, hull, candidate = null) {
  const view = { ...market, ship: hull };
  const base = norm(statsFn(view, hangar));
  let next = null;
  if (candidate?.module) {
    const h = cloneH(cleanHangar(hangar)), bays = [...baysOf(h, hull)], m = MODULES[candidate.module];
    const at = bays.findIndex(x => x && MODULES[x].cat === m.cat); bays[at >= 0 ? at : Math.max(0, bays.findIndex(x => !x))] = m.id;
    h.fit[hull] = bays; h.owned[m.id] = 99; next = norm(statsFn(view, h));
  } else if (candidate?.item) {
    next = norm(statsFn({ ...view, inventory: { ...view.inventory, [candidate.item.id]: 1 }, fitted: { ...view.fitted, [candidate.item.slot]: candidate.item.id } }, hangar));
  }
  const rows = Object.keys(BAR_MAX).map(k => {
    const v = +base[k] || 0, n = next ? +next[k] || 0 : v;
    return { id: k, value: v, next: n, delta: +(n - v).toFixed(3), frac: Math.min(1, v / BAR_MAX[k]), nextFrac: Math.min(1, n / BAR_MAX[k]) };
  });
  return { hull, spec: HULL_SPECS[hull], stats: base, next, rows };
}
