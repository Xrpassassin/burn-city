// Single-player station economy. Credits never leave this flight save.
// Outfitting bay (gof-hangar-core.mjs): per-hull armor/handling + bay modules add to getShipStats in the browser only
// (no localStorage → null bonus, so node tests and ?gofhangar=0 keep the numbers below exactly).
import { storedBonus, bonusFor } from './gof-hangar-core.mjs';
export const ITEM_GROUPS = Object.freeze(['Ore', 'Commodity', 'Mining', 'Shields', 'Boosters', 'Weapons', 'Hulls']);
const makeCatalog = entries => Object.freeze(Object.fromEntries(entries.map(([id, name, group, price, details]) =>
  [id, Object.freeze({ id, name, group, price, ...details })])));
export const ITEMS = makeCatalog([
  ['iron', 'Iron ore', 'Ore', 16, { volume: 1 }],
  ['cobalt', 'Cobalt ore', 'Ore', 32, { volume: 2 }],
  ['iridium', 'Iridium ore', 'Ore', 66, { volume: 3 }],
  ['intact-core', 'Intact asteroid core', 'Ore', 185, { volume: 3, recoveredOnly: true }],
  ['silica', 'Silica concentrate', 'Ore', 12, { volume: 1 }],
  ['ice', 'Water ice', 'Ore', 20, { volume: 2 }],
  ['titanium', 'Titanium ore', 'Ore', 44, { volume: 2 }],
  ['fuel', 'Reactor fuel', 'Commodity', 24, { volume: 1 }],
  ['food', 'Ration crates', 'Commodity', 13, { volume: 1 }],
  ['meds', 'Medical packs', 'Commodity', 48, { volume: 1 }],
  ['alloys', 'Refined alloys', 'Commodity', 52, { volume: 2 }],
  ['circuits', 'Avionics chips', 'Commodity', 74, { volume: 1 }],
  ['fabric', 'Pressure fabric', 'Commodity', 22, { volume: 1 }],
  ['laser-basic', 'Survey mining laser', 'Mining', 105, { slot: 'mining', power: 1 }],
  ['laser-pulse', 'Pulse mining laser', 'Mining', 220, { slot: 'mining', power: 2 }],
  ['laser-deep', 'Deep-core cutter', 'Mining', 530, { slot: 'mining', power: 4 }],
  ['shield-basic', 'Deflector array', 'Shields', 110, { slot: 'shield', power: 20 }],
  ['shield-vector', 'Vector shields', 'Shields', 310, { slot: 'shield', power: 48 }],
  ['shield-bastion', 'Bastion shield', 'Shields', 690, { slot: 'shield', power: 82 }],
  ['boost-basic', 'Burst thruster', 'Boosters', 120, { slot: 'boost', power: 1.22 }],
  ['boost-ion', 'Ion afterburner', 'Boosters', 275, { slot: 'boost', power: 1.58 }],
  ['boost-fusion', 'Fusion injector', 'Boosters', 610, { slot: 'boost', power: 1.9 }],
  ['gun-basic', 'Pulse emitter', 'Weapons', 125, { slot: 'weapon', power: 12 }],
  ['gun-ion', 'Twin ion cannons', 'Weapons', 390, { slot: 'weapon', power: 21 }],
  ['gun-lance', 'Plasma lance', 'Weapons', 760, { slot: 'weapon', power: 34 }],
  // weapon types (Dec 9 2026, space-combat-core.mjs WEAPON_TYPES): distinct shots + feel, same weapon slot
  ['gun-plasma', 'Plasma repeater', 'Weapons', 980, { slot: 'weapon', power: 30, wtype: 'plasma' }],
  ['gun-acid', 'Acid projector', 'Weapons', 1150, { slot: 'weapon', power: 28, wtype: 'acid' }],
  ['gun-beam', 'Burn beam laser', 'Weapons', 1400, { slot: 'weapon', power: 36, wtype: 'beam' }],
  ['cb1', 'CB1 Explorer', 'Hulls', 435, { hull: 100, cargoLimit: 30, wingSlots: 2 }],
  ['prospector', 'Prospector Hauler', 'Hulls', 750, { hull: 145, cargoLimit: 68, wingSlots: 2 }],
  ['raptor', 'Raptor Interceptor', 'Hulls', 1050, { hull: 180, cargoLimit: 40, wingSlots: 3 }],
  ['vanguard', 'Vanguard Carrier', 'Hulls', 1800, { hull: 240, cargoLimit: 82, wingSlots: 4 }],
  // Space War combat hulls (class in space-combat-core.mjs HULL_CLASS); sold at stations and the ISS hangar.
  ['talon', 'Talon Fighter', 'Hulls', 620, { hull: 150, cargoLimit: 24, wingSlots: 3 }],
  ['mender', 'Mender Support', 'Hulls', 980, { hull: 170, cargoLimit: 30, wingSlots: 4 }],
  ['warden', 'Warden Gunship', 'Hulls', 1450, { hull: 260, cargoLimit: 36, wingSlots: 3 }],
  // Dec 26 2026 hangar pass: tier-III hulls at the top of the fighter and gunship lines (Quaternius Striker / Zenith, CC0)
  ['striker', 'Striker Heavy Fighter', 'Hulls', 2150, { hull: 215, cargoLimit: 30, wingSlots: 3, requires: 'talon' }],
  ['zenith', 'Zenith Battlecruiser', 'Hulls', 3300, { hull: 330, cargoLimit: 64, wingSlots: 5, requires: 'warden' }],
]);
const station = (id, name, region, description, local, gear) => Object.freeze({
  id, name, region, description, local: Object.freeze(local), gear: Object.freeze(gear),
});
export const STATIONS = Object.freeze({
  cinder: station('cinder', 'Cinder Gate', 'Near Orbit', 'A well-supplied port close to home. Good prices on food and structural parts.',
    { food: 70, alloys: 81, iron: 125, cobalt: 120, ice: 98, titanium: 120, iridium: 125, 'intact-core': 115, circuits: 108 },
    ['laser-basic', 'laser-pulse', 'shield-basic', 'shield-vector', 'boost-basic', 'boost-ion', 'gun-basic', 'gun-ion', 'gun-plasma', 'cb1', 'prospector', 'talon', 'mender', 'striker', 'zenith']),
  helios: station('helios', 'Helios Refinery', 'Foundry Belt', 'Ore is plentiful here. The refinery crew pays a premium for food, fuel and medical supplies.',
    { iron: 62, cobalt: 65, titanium: 70, silica: 72, alloys: 68, food: 144, meds: 136, fuel: 132, fabric: 127, 'intact-core': 143 },
    ['laser-basic', 'laser-pulse', 'laser-deep', 'shield-basic', 'boost-basic', 'gun-basic', 'gun-acid', 'cb1', 'prospector', 'warden', 'striker', 'zenith']),
  veil: station('veil', 'Veil Outpost', 'Outer Reach', 'A remote patrol base that exports rare ore and avionics, and pays extra for supplies.',
    { iridium: 65, circuits: 65, ice: 75, food: 148, meds: 145, fuel: 133, fabric: 132, alloys: 129, 'intact-core': 106 },
    ['laser-basic', 'shield-basic', 'shield-vector', 'shield-bastion', 'boost-ion', 'boost-fusion', 'gun-basic', 'gun-ion', 'gun-lance', 'gun-plasma', 'gun-acid', 'gun-beam', 'cb1', 'raptor', 'vanguard', 'talon', 'mender', 'warden', 'striker', 'zenith']),
});

const cap = 9_999_999;
const parts = Object.freeze({ mining: 'laser-basic', shield: 'shield-basic', boost: 'boost-basic', weapon: 'gun-basic' });
const lookup = (entries, id) => typeof id === 'string' && Object.hasOwn(entries, id) ? entries[id] : undefined;
const count = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max ? v : 0;
const failure = (state, reason) => ({ ok: false, state, reason });

export function createMarketState(raw) {
  const cargo = {}, inventory = {}, fitted = {};
  const candidate = lookup(ITEMS, raw?.ship);
  const ship = candidate?.group === 'Hulls' ? candidate.id : 'cb1';
  let capacity = ITEMS[ship].cargoLimit + (storedBonus(ship)?.cargo || 0);
  for (const item of Object.values(ITEMS)) {
    if (item.volume) {
      const units = Math.min(count(raw?.cargo?.[item.id], 999), Math.floor(capacity / item.volume));
      if (units) cargo[item.id] = units;
      capacity -= units * item.volume;
    } else if (raw?.inventory?.[item.id] === 1 || (!raw && Object.values(parts).includes(item.id))) {
      inventory[item.id] = 1;
    }
  }
  inventory[ship] = 1;
  for (const [slot, defaultId] of Object.entries(parts)) {
    const entry = lookup(ITEMS, raw ? raw.fitted?.[slot] : defaultId);
    if (entry?.slot === slot && inventory[entry.id]) fitted[slot] = entry.id;
  }
  return { credits: raw ? count(raw.credits, cap) : 330, cargo, inventory, ship, fitted };
}

// `hangar` (optional) = an outfitting-bay save to price a what-if (compare cards); default = the stored one.
export function getShipStats(state, hangar) {
  const hull = lookup(ITEMS, state?.ship);
  const design = hull?.group === 'Hulls' ? hull : ITEMS.cb1;
  const bonus = hangar ? bonusFor(hangar, design.id) : storedBonus(design.id);
  const effect = (slot, base) => {
    const item = lookup(ITEMS, state?.fitted?.[slot]);
    return item?.slot === slot && state?.inventory?.[item.id] === 1 ? item.power : base;
  };
  const cargoUsed = Object.values(ITEMS).reduce((sum, item) =>
    sum + (item.volume || 0) * count(state?.cargo?.[item.id], 999), 0);
  const out = { cargoLimit: design.cargoLimit, cargoUsed, hull: design.hull, shield: effect('shield', 0),
    weapon: effect('weapon', 0), mining: effect('mining', 0), boost: effect('boost', 1), wingSlots: design.wingSlots,
    weaponType: (() => { const g = lookup(ITEMS, state?.fitted?.weapon); return g?.slot === 'weapon' && state?.inventory?.[g.id] === 1 ? g.wtype || 'bolt' : 'bolt'; })() };
  if (bonus) {
    out.cargoLimit += bonus.cargo; out.hull += bonus.hull; out.shield += bonus.shield; out.mining = +(out.mining + bonus.mining).toFixed(2);
    out.handling = bonus.handling; out.scan = bonus.scan;
  }
  return out;
}

export function getStationQuote(stationId, itemId) {
  const port = lookup(STATIONS, stationId), item = lookup(ITEMS, itemId);
  if (!port || !item) return null;
  if (item.volume) {
    const buy = Math.max(2, Math.round(item.price * (port.local[item.id] ?? 100) / 100));
    return { buy: item.recoveredOnly ? null : buy, sell: Math.max(1, Math.floor(buy * 0.8)) };
  }
  // Outlets don't all carry the same models, but buy surplus tech below every retail price.
  return { buy: port.gear.includes(item.id) ? item.price : null, sell: Math.floor(item.price * 0.48) };
}

export function addCargo(state, itemId, quantity = 1) {
  const item = lookup(ITEMS, itemId);
  if (!item?.volume) return failure(state, 'That item cannot be loaded as cargo.');
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) return failure(state, 'Choose a quantity from 1 to 99.');
  const { cargoUsed, cargoLimit } = getShipStats(state);
  if (cargoUsed + item.volume * quantity > cargoLimit) return failure(state, 'Cargo hold is full.');
  return { ok: true, state: { ...state, cargo: { ...state.cargo, [itemId]: (state.cargo[itemId] || 0) + quantity } } };
}

export function tradeAtStation(state, stationId, itemId, side, quantity = 1) {
  const quote = getStationQuote(stationId, itemId);
  if (!quote || (side !== 'buy' && side !== 'sell')) return failure(state, 'No station quote is available.');
  const item = ITEMS[itemId];
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > (item.volume ? 99 : 1)) {
    return failure(state, 'Choose a valid quantity.');
  }
  const price = quote[side];
  if (!price) return failure(state, 'Not stocked at this station.');
  const total = price * quantity;
  if (side === 'buy') {
    if (state.credits < total) return failure(state, 'Not enough credits.');
    if (!item.volume) {
      if (state.inventory[itemId]) return failure(state, 'You already own this equipment or hull.');
      if (!hullUnlocked(state, itemId)) return failure(state, `Own the ${ITEMS[item.requires].name} first: the ${item.name} is the next step on its line.`);
      return { ok: true, total, state: { ...state, credits: state.credits - total, inventory: { ...state.inventory, [itemId]: 1 } } };
    }
    const load = addCargo(state, itemId, quantity);
    return load.ok ? { ok: true, total, state: { ...load.state, credits: state.credits - total } } : load;
  }
  const key = item.volume ? 'cargo' : 'inventory';
  if ((state[key][itemId] || 0) < quantity) return failure(state, 'You do not own enough to sell.');
  if (state.ship === itemId || (item.slot && state.fitted[item.slot] === itemId)) return failure(state, 'Swap out equipped gear or your active ship first.');
  if (state.credits + total > cap) return failure(state, 'Credit balance limit reached.');
  const next = { ...state[key], [itemId]: state[key][itemId] - quantity };
  if (!next[itemId]) delete next[itemId];
  return { ok: true, total, state: { ...state, credits: state.credits + total, [key]: next } };
}

// Upgrade path (Dec 26 2026): a tier-III hull (`requires`) is sold only to pilots who own the hull before it on its line.
export const hullUnlocked = (state, id) => { const it = lookup(ITEMS, id); return !it?.requires || state?.inventory?.[it.requires] === 1; };
export function fitItem(state, itemId) {
  const item = lookup(ITEMS, itemId);
  if (!item || state.inventory[itemId] !== 1) return failure(state, 'You must own that hull or equipment.');
  if (item.group === 'Hulls') {
    const { cargoUsed } = getShipStats(state);
    if (cargoUsed > item.cargoLimit + (storedBonus(itemId)?.cargo || 0)) return failure(state, 'Unload some cargo before switching to this hull.');
    return { ok: true, state: { ...state, ship: itemId } };
  }
  if (!item.slot) return failure(state, 'That item cannot be fitted.');
  return { ok: true, state: { ...state, fitted: { ...state.fitted, [item.slot]: itemId } } };
}
