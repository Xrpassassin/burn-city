// Chicken Academy rules (Duck Life style): pure functions, no I/O. Server-authoritative: stat gains, race results, seeds, shop.
// Skill-based only: race results are a deterministic function of saved stats, the course and the player's boost taps.
// Nothing here touches XRPL, payments or payouts. Seeds are a free soft currency earned in play.
'use strict';
const Drills = require('../client/js/chicken-drill-core.mjs');

const STATS = Object.freeze(['run', 'swim', 'fly', 'climb', 'stamina']);
const STAT_CAP = 100;
const LEAGUES = Object.freeze(['bronze', 'silver', 'gold', 'burn']);
const LEAGUE_INFO = Object.freeze({
  bronze: { name: 'Bronze League', mult: 1, lo: 3, hi: 14 },
  silver: { name: 'Silver League', mult: 1.5, lo: 12, hi: 28 },
  gold: { name: 'Gold League', mult: 2, lo: 26, hi: 46 },
  burn: { name: 'Burn League', mult: 3, lo: 45, hi: 70 },
});
const ENERGY = Object.freeze({ train: 1, race: 2, regenMs: 45e3, base: 8, perStamina: 8 });
const BASE_SPEED = Object.freeze({ run: 9, swim: 6.5, fly: 8, climb: 4.5 });
const MAX_BOOSTS = 6, BOOST = 0.012, PELLET = 0.06;

// segments are [terrain, length]; each league has two practice races and a cup (win the cup to open the next league)
const SHAPES = [
  [['run', 60], ['swim', 30], ['run', 50]],
  [['run', 40], ['swim', 50], ['climb', 15], ['run', 40]],
  [['run', 40], ['swim', 35], ['fly', 40], ['climb', 20], ['run', 35]],
];
const RACE_NAMES = {
  bronze: ['Meadow Dash', 'Pond Hop', 'Bronze Cup'], silver: ['Reed Run', 'Cliffside Scramble', 'Silver Cup'],
  gold: ['Canal Sprint', 'Skyline Flap', 'Gold Cup'], burn: ['Ember Road', 'Ashfall Ridge', 'Burn Cup'],
};
const LEN = { bronze: 1, silver: 1.15, gold: 1.3, burn: 1.5 };
const RACES = {};
for (const lg of LEAGUES) SHAPES.forEach((shape, i) => {
  const id = lg + '-' + (i + 1);
  RACES[id] = { id, league: lg, index: i, cup: i === 2, name: RACE_NAMES[lg][i], segments: shape.map(([terrain, len]) => ({ terrain, len: Math.round(len * LEN[lg]) })) };
});
const RIVAL_NAMES = ['Rusty', 'Skipper', 'Crowbar', 'Mooncomb', 'Pepper', 'Biscuit', 'Ember', 'Gizzard', 'Clover', 'Nugget', 'Ashley', 'Marlow'];
const SPECIAL = ['run', 'swim', 'fly', 'climb'];

const clampN = (n, a, b) => Math.min(b, Math.max(a, n));
const statCurve = s => 1 + 0.9 * s / (s + 50);        // 0 -> 1.0, 50 -> 1.45, 100 -> 1.6: diminishing returns in the race too

const newChicken = (now = Date.now()) => ({
  name: 'Clucky', stats: { run: 1, swim: 1, fly: 1, climb: 1, stamina: 1 }, seeds: 20, energy: ENERGY.base, energyAt: now,
  league: 'bronze', won: [], cups: [], items: {}, equipped: { hat: null, gear: null }, fx: { pellet: 0, feast: 0 },
  trained: 0, raced: 0, wins: 0, created: now,
});
const totalStats = c => STATS.reduce((a, k) => a + c.stats[k], 0);
const level = c => 1 + Math.floor((totalStats(c) - STATS.length) / 8);
const energyMax = c => ENERGY.base + Math.floor(c.stats.stamina / ENERGY.perStamina);
function regen(c, now) {
  const max = energyMax(c);
  if (c.energy >= max) { c.energy = Math.min(c.energy, max); c.energyAt = now; return c; }
  const n = Math.floor((now - c.energyAt) / ENERGY.regenMs);
  if (n > 0) { c.energy = Math.min(max, c.energy + n); c.energyAt = c.energy >= max ? now : c.energyAt + n * ENERGY.regenMs; }
  return c;
}

// ---- training
function trainGain(stat, cleared, feast) {
  const frac = clampN(cleared, 0, Drills.OBSTACLES) / Drills.OBSTACLES;
  return 3 * frac / (1 + stat / 18) * (feast ? 1.5 : 1);        // each point is harder than the last
}
function applyTraining(c, drill, cleared) {
  const stat = Drills.STAT_OF[drill], feast = c.fx.feast > 0;
  const g = trainGain(c.stats[stat], cleared, feast);
  c.stats[stat] = Math.min(STAT_CAP, +(c.stats[stat] + g).toFixed(3));
  const sg = trainGain(c.stats.stamina, cleared, feast) * 0.25;
  c.stats.stamina = Math.min(STAT_CAP, +(c.stats.stamina + sg).toFixed(3));
  if (feast) c.fx.feast--;
  const seeds = cleared > 0 ? 2 + Math.floor(cleared / 2) : 0;
  c.seeds += seeds; c.energy -= ENERGY.train; c.trained++;
  return { stat, gain: +g.toFixed(3), staminaGain: +sg.toFixed(3), seeds };
}

// ---- races
function rivalStats(race, j) {
  const L = LEAGUE_INFO[race.league], base = L.lo + (L.hi - L.lo) * (race.index / 2), m = [1.12, 1, 0.88][j] || 1;
  const spec = SPECIAL[(race.index * 3 + j + LEAGUES.indexOf(race.league)) % 4], s = {};
  for (const k of STATS) s[k] = clampN(Math.round(base * m * (k === spec ? 1.2 : k === 'stamina' ? 0.9 : 0.95) * 10) / 10, 1, STAT_CAP);
  return { stats: s, specialty: spec };
}
function racerTimes(stats, race, { boosts = 0, pellet = false } = {}) {
  const n = race.segments.length, bonus = 1 + Math.min(MAX_BOOSTS, Math.max(0, boosts)) * BOOST + (pellet ? PELLET : 0);
  const st = stats.stamina / (stats.stamina + 40);
  let t = 0; const ends = [];
  race.segments.forEach((seg, k) => {
    const fatigue = 1 - 0.18 * (1 - st) * (n > 1 ? k / (n - 1) : 0);
    t += seg.len / (BASE_SPEED[seg.terrain] * statCurve(stats[seg.terrain]) * fatigue * bonus);
    ends.push(+t.toFixed(3));
  });
  return { ends, total: ends[n - 1] };
}
// rivals: AI birds, with one slot given to a real player's saved chicken ("ghost") when another player has unlocked this league
function buildRivals(race, ghosts = []) {
  const out = [0, 1, 2].map(j => {
    const r = rivalStats(race, j);
    return { id: 'ai' + j, name: RIVAL_NAMES[(LEAGUES.indexOf(race.league) * 3 + race.index + j * 4) % RIVAL_NAMES.length], human: false, specialty: r.specialty, stats: r.stats, hat: null };
  });
  if (ghosts[0]) out[2] = { id: 'ghost', name: ghosts[0].name, human: true, stats: ghosts[0].stats, hat: ghosts[0].hat || null };
  return out;
}
function raceTimeline(race, c, rivals, opts) {
  const racers = [{ id: 'you', name: c.name, human: true, you: true, hat: c.equipped.hat, ...racerTimes(c.stats, race, opts) }];
  for (const r of rivals) racers.push({ id: r.id, name: r.name, human: r.human, hat: r.hat, ...racerTimes(r.stats, race, {}) });
  return racers;
}
const placeOf = racers => [...racers].sort((a, b) => a.total - b.total || (b.you ? 1 : 0) - (a.you ? 1 : 0)).findIndex(r => r.you) + 1;
const PAY = [40, 20, 10, 5];
function applyRace(c, race, place) {
  const L = LEAGUE_INFO[race.league], first = place === 1 && !c.won.includes(race.id);
  let seeds = Math.round(PAY[place - 1] * L.mult) + (first ? Math.round(50 * L.mult) : 0), unlocked = null;
  if (place === 1) {
    if (first) c.won.push(race.id);
    if (race.cup && !c.cups.includes(race.league)) {
      c.cups.push(race.league);
      const nxt = LEAGUES[LEAGUES.indexOf(race.league) + 1];
      if (nxt && LEAGUES.indexOf(nxt) > LEAGUES.indexOf(c.league)) { c.league = nxt; unlocked = nxt; }
    }
    c.wins++;
  }
  if (c.fx.pellet > 0) c.fx.pellet--;
  c.seeds += seeds; c.energy -= ENERGY.race; c.raced++;
  return { seeds, firstWin: first, unlocked };
}
const leagueOpen = (c, lg) => LEAGUES.indexOf(lg) <= LEAGUES.indexOf(c.league);

// ---- shop. Prices are a map by currency, so another currency adapter can be registered later without touching items.
const ITEMS = Object.freeze({
  snack: { id: 'snack', kind: 'food', name: 'Seed Snack', desc: '+3 energy', prices: { seeds: 6 } },
  cob: { id: 'cob', kind: 'food', name: 'Golden Corn', desc: 'Refills all energy', prices: { seeds: 14 } },
  pellet: { id: 'pellet', kind: 'food', name: 'Power Pellet', desc: '+6% speed in your next race', prices: { seeds: 18 } },
  feast: { id: 'feast', kind: 'food', name: 'Training Feast', desc: 'Next 3 drills give 1.5x gains', prices: { seeds: 20 } },
  straw: { id: 'straw', kind: 'hat', name: 'Straw Hat', desc: 'Cosmetic', prices: { seeds: 40 }, color: '#e6c36a' },
  bandana: { id: 'bandana', kind: 'hat', name: 'Pirate Bandana', desc: 'Cosmetic', prices: { seeds: 70 }, color: '#c2332d' },
  goggles: { id: 'goggles', kind: 'hat', name: 'Aviator Goggles', desc: 'Cosmetic', prices: { seeds: 90 }, color: '#4ab3d9' },
  tophat: { id: 'tophat', kind: 'hat', name: 'Top Hat', desc: 'Cosmetic', prices: { seeds: 120 }, color: '#222222' },
  crest: { id: 'crest', kind: 'hat', name: 'Flame Crest', desc: 'Cosmetic', prices: { seeds: 150 }, color: '#ff7a1a' },
  scarf: { id: 'scarf', kind: 'gear', name: 'Sea Scarf', desc: 'Cosmetic', prices: { seeds: 50 }, color: '#2f86c9' },
  sneakers: { id: 'sneakers', kind: 'gear', name: 'Speed Sneakers', desc: 'Cosmetic', prices: { seeds: 60 }, color: '#e8e8e8' },
  cape: { id: 'cape', kind: 'gear', name: 'Ember Cape', desc: 'Cosmetic', prices: { seeds: 140 }, color: '#b3221a' },
});
const MAX_STACK = 9;
// currency adapters: { id, label, balance(c), debit(c, n) }. Only 'seeds' ships. Registering another is how token payments plug in later.
const CURRENCIES = { seeds: { id: 'seeds', label: 'Seeds', balance: c => c.seeds, debit(c, n) { if (c.seeds < n) return false; c.seeds -= n; return true; } } };
function registerCurrency(adapter) { if (!adapter || typeof adapter.id !== 'string' || Object.hasOwn(CURRENCIES, adapter.id)) throw new Error('bad_currency'); CURRENCIES[adapter.id] = adapter; }
function grantItem(c, id) { if (!Object.hasOwn(ITEMS, id)) return false; if (ITEMS[id].kind === 'food') c.items[id] = Math.min(MAX_STACK, (c.items[id] || 0) + 1); else c.items[id] = 1; return true; }
function grant(c, id) { if (ITEMS[id].kind === 'food') c.items[id] = Math.min(MAX_STACK, (c.items[id] || 0) + 1); else c.items[id] = 1; }
function buy(c, id, currency = 'seeds') {
  const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null, cur = Object.hasOwn(CURRENCIES, currency) ? CURRENCIES[currency] : null;
  if (!it) return { error: 'unknown_item' };
  if (!cur) return { error: 'unknown_currency' };
  if (cur.sync === false) return { error: 'order_required' };      // async currencies (tokens) go through a pending order, never a direct debit
  const price = it.prices[currency];
  if (!Number.isInteger(price) || price <= 0) return { error: 'not_sold_for_currency' };
  if (it.kind !== 'food' && c.items[id]) return { error: 'already_owned' };
  if (it.kind === 'food' && (c.items[id] || 0) >= MAX_STACK) return { error: 'stack_full' };
  if (!cur.debit(c, price)) return { error: 'not_enough_' + currency };
  grant(c, id); return { ok: true, item: id, price, currency };
}
function useFood(c, id, now) {
  const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null; if (!it || it.kind !== 'food' || !(c.items[id] > 0)) return { error: 'no_such_food' };
  regen(c, now);
  if (id === 'snack' || id === 'cob') {
    const max = energyMax(c); if (c.energy >= max) return { error: 'energy_full' };
    c.energy = id === 'cob' ? max : Math.min(max, c.energy + 3); c.energyAt = now;
  } else if (id === 'pellet') { if (c.fx.pellet > 0) return { error: 'already_active' }; c.fx.pellet = 1; }
  else if (id === 'feast') { if (c.fx.feast > 0) return { error: 'already_active' }; c.fx.feast = 3; }
  if (--c.items[id] <= 0) delete c.items[id];
  return { ok: true };
}
function equip(c, id, slot) {
  if (slot !== 'hat' && slot !== 'gear') return { error: 'bad_slot' };
  if (id === null) { c.equipped[slot] = null; return { ok: true }; }
  const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null; if (!it || it.kind !== slot || !c.items[id]) return { error: 'not_owned' };
  c.equipped[slot] = id; return { ok: true };
}
const cleanName = s => { const n = String(s ?? '').replace(/\s+/g, ' ').trim(); return /^[A-Za-z0-9 _'-]{2,16}$/.test(n) ? n : null; };

module.exports = { STATS, STAT_CAP, LEAGUES, LEAGUE_INFO, ENERGY, RACES, ITEMS, CURRENCIES, MAX_BOOSTS, Drills, newChicken, level, totalStats, energyMax, regen, trainGain,
  grantItem, applyTraining, rivalStats, racerTimes, buildRivals, raceTimeline, placeOf, applyRace, leagueOpen, buy, useFood, equip, registerCurrency, cleanName, statCurve };
