// Outfitting bay (gof-hangar-core.mjs + gof-hangar-fx.mjs): rules, stat bonuses through getShipStats, compare cards,
// persistence shape, visible FX, and wiring. Runs in `npm run test:orbital` (pilot-*.test.mjs glob).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from './gof-hangar-core.mjs';
import { ITEMS, createMarketState, getShipStats } from './pilot-market.mjs';
import { advanceSpaceFlight, spaceState } from '../js/space-roam-core.mjs';

const rich = () => ({ ...createMarketState(), credits: 50000, inventory: { ...createMarketState().inventory, talon: 1, prospector: 1, vanguard: 1 } });
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

test('every frontier hull has a spec; catalog has 7 categories × 4 classes with rising prices and values', () => {
  for (const id of Object.keys(ITEMS).filter(k => ITEMS[k].group === 'Hulls')) assert.ok(H.HULL_SPECS[id], id);
  assert.equal(H.CATEGORY_IDS.length, 7);
  for (const c of H.CATEGORY_IDS) {
    const tiers = [1, 2, 3, 4].map(t => H.MODULES[`${c}-${t}`]);
    tiers.forEach((m, i) => { assert.equal(m.tier, i + 1); if (i) { assert.ok(m.price > tiers[i - 1].price); assert.ok(m.value > tiers[i - 1].value); } });
  }
  for (const s of H.CORE_SLOTS) for (const id of H.CORE[s].items) assert.equal(ITEMS[id].slot, s);
  assert.ok(H.sellPrice('armor-2') < H.MODULES['armor-2'].price);
});

test('cleanHangar: junk, unknown ids, over-fitting, duplicate categories and too many bays are dropped', () => {
  assert.deepEqual(H.cleanHangar(null), H.defaultHangar());
  assert.deepEqual(H.cleanHangar('x'), H.defaultHangar());
  const h = H.cleanHangar({ owned: { 'armor-1': 1, 'cargo-2': 2, 'bogus-1': 5, '__proto__': 3, 'armor-2': -1 },
    fit: { cb1: ['armor-1', 'armor-1', 'cargo-2', 'cargo-2', 'cargo-2'], talon: ['cargo-2'], nope: ['cargo-2'], prospector: ['armor-1'] } });
  assert.deepEqual(h.owned, { 'armor-1': 1, 'cargo-2': 2 });
  assert.deepEqual(h.fit.cb1, ['armor-1', null]);           // 2 bays; 2nd armor = same category; cargo would be bay 3
  assert.deepEqual(h.fit.talon, ['cargo-2', null]);
  assert.equal(h.fit.prospector, undefined);                 // the only armor-1 is already on cb1
  assert.equal(h.fit.nope, undefined);
});

test('buy → fit → bonus → compare → unequip → sell, credits exact and inputs untouched', () => {
  let m = rich(), h = H.defaultHangar();
  const b = H.buyModule(h, m, 'armor-3'); assert.ok(b.ok); assert.equal(b.market.credits, m.credits - H.MODULES['armor-3'].price);
  assert.equal(h.owned['armor-3'], undefined); assert.equal(m.credits, 50000);
  const f = H.fitModule(b.hangar, b.market, 'talon', 0, 'armor-3'); assert.ok(f.ok);
  const base = getShipStats({ ...m, ship: 'talon' }, H.defaultHangar()), up = getShipStats({ ...m, ship: 'talon' }, f.hangar);
  assert.equal(up.hull - base.hull, H.MODULES['armor-3'].value);
  assert.equal(base.hull, ITEMS.talon.hull + H.HULL_SPECS.talon.armor);
  assert.equal(base.handling, H.HULL_SPECS.talon.handling);
  // compare card: an armor-4 candidate shows the exact delta vs the fitted armor-3
  const c = H.card(getShipStats, m, f.hangar, 'talon', { module: 'armor-4' });
  assert.equal(c.rows.find(r => r.id === 'hull').delta, H.MODULES['armor-4'].value - H.MODULES['armor-3'].value);
  assert.ok(c.rows.every(r => r.frac >= 0 && r.frac <= 1));
  const ci = H.card(getShipStats, m, f.hangar, 'talon', { item: ITEMS['boost-fusion'] });
  assert.ok(ci.rows.find(r => r.id === 'boost').delta > 0);
  assert.equal(H.sellModule(f.hangar, b.market, 'armor-3').ok, false);   // fitted, no spare
  assert.equal(H.fitModule(f.hangar, b.market, 'prospector', 0, 'armor-3').ok, false);   // one unit, already on talon
  const u = H.fitModule(f.hangar, b.market, 'talon', 0, null); assert.ok(u.ok);
  const s = H.sellModule(u.hangar, b.market, 'armor-3'); assert.ok(s.ok);
  assert.equal(s.market.credits, b.market.credits + H.sellPrice('armor-3')); assert.equal(s.hangar.owned['armor-3'], undefined);
  assert.equal(H.buyModule(h, { ...m, credits: 10 }, 'armor-1').ok, false);
  assert.equal(H.fitModule(h, m, 'raptor', 0, 'armor-1').ok, false);   // hull not owned
  assert.equal(H.fitModule(f.hangar, m, 'talon', 5, null).ok, false);  // no such bay
});

test('one module per category per hull: equipping into another bay moves it; each category feeds its stat', () => {
  let m = rich(), h = H.defaultHangar();
  for (const id of ['cargo-1', 'cargo-4', 'shieldcap-2', 'thrusters-3', 'scanner-2', 'tractor-4', 'drone-3']) ({ hangar: h, market: m } = H.buyModule(h, m, id));
  h = H.fitModule(h, m, 'vanguard', 0, 'cargo-1').hangar;
  const r = H.fitModule(h, m, 'vanguard', 2, 'cargo-4'); assert.ok(r.ok); h = r.hangar;
  assert.deepEqual(H.baysOf(h, 'vanguard').slice(0, 3), [null, null, 'cargo-4']);
  assert.equal(H.bayFor(h, 'vanguard', 'cargo'), 2); assert.equal(H.bayFor(h, 'vanguard', 'drone'), 0);
  for (const [i, id] of ['shieldcap-2', 'thrusters-3', 'scanner-2', 'tractor-4'].entries()) h = H.fitModule(h, m, 'vanguard', [0, 1, 3, 4][i], id).hangar;
  const b = H.bonusFor(h, 'vanguard');
  assert.equal(b.cargo, 30); assert.equal(b.shield, 22); assert.equal(b.shieldTier, 2); assert.equal(b.scan, .1); assert.equal(b.tractor, 2.2); assert.equal(b.tractorTier, 4);
  assert.equal(b.handling, +(H.HULL_SPECS.vanguard.handling * 1.2).toFixed(3));
  assert.equal(H.fitModule(h, m, 'vanguard', 0, 'drone-3').ok, true);   // swaps out the capacitor in bay 0
  const st = getShipStats({ ...m, ship: 'vanguard', fitted: { ...m.fitted, mining: 'laser-basic' } }, H.fitModule(h, m, 'vanguard', 0, 'drone-3').hangar);
  assert.equal(st.mining, ITEMS['laser-basic'].power + 1.5);
  assert.equal(st.cargoLimit, ITEMS.vanguard.cargoLimit + 30); assert.equal(st.scan, .1);
});

test('no browser storage (node) / no bonus: getShipStats is exactly the pre-hangar numbers', () => {
  const s = getShipStats({ ...createMarketState(), ship: 'raptor' });
  assert.equal(s.hull, ITEMS.raptor.hull); assert.equal(s.cargoLimit, ITEMS.raptor.cargoLimit); assert.equal(s.handling, undefined);
  assert.equal(H.storedBonus('raptor'), null); assert.equal(H.flyingBonus(), null);
});

test('stored hangar round-trips through a storage object and drives flyingBonus for the frontier ship', () => {
  const mem = new Map(), storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  mem.set(H.FRONTIER_KEY, JSON.stringify({ market: { ship: 'talon' } }));
  let m = rich(), h = H.defaultHangar(); ({ hangar: h, market: m } = H.buyModule(h, m, 'tractor-2'));
  H.saveHangar(H.fitModule(h, m, 'talon', 1, 'tractor-2').hangar, storage);
  assert.equal(JSON.parse(mem.get(H.HANGAR_KEY)).fit.talon[1], 'tractor-2');
  assert.ok(H.HANGAR_KEY.startsWith('burn-city.space-'));   // carried by the #848 progress sync prefix
  assert.equal(H.flyingBonus(storage).tractor, 1.5);
  assert.equal(H.storedBonus('talon', storage).tractorTier, 2);
});

test('handling reaches flight: turnScale speeds up the yaw rate, clamped', () => {
  const f0 = spaceState({ x: 0, y: 0, z: 0 }, 0, 0, 100);
  const a = advanceSpaceFlight(f0, .05, { x: 1, throttle: .5 }), b = advanceSpaceFlight(f0, .05, { x: 1, throttle: .5, turnScale: 1.3 }), c = advanceSpaceFlight(f0, .05, { x: 1, throttle: .5, turnScale: 9 });
  assert.ok(Math.abs(b.yaw / a.yaw - 1.3) < 1e-9); assert.ok(Math.abs(c.yaw / a.yaw - 1.5) < 1e-9);
});

test('flight FX: booster colours the engine glow, shield shimmer + hit flare, drones orbit', async () => {
  const THREE = await import('../vendor/three/build/three.module.min.js');
  const { createShipFx } = await import('./gof-hangar-fx.mjs');
  const fx = createShipFx({ THREE, layer: 5 });
  assert.equal(fx.group.children.length, 4); fx.group.traverse(o => assert.equal(o.layers.mask, 1 << 5));
  fx.set({ boost: 'boost-fusion', shieldItem: 'shield-basic', shieldTier: 0, drones: 0, length: 20 }); fx.frame(.016, .5, 30);
  assert.equal(fx.stats().glow, '#' + H.ENGINE_GLOW[3].toString(16)); assert.equal(fx.stats().shield, false);
  fx.frame(.016, .5, 20); assert.equal(fx.stats().shield, true);       // took a hit → flare
  fx.set({ boost: 'boost-ion', shieldItem: 'shield-vector', drones: 3, length: 20 }); fx.frame(.5, 1, 20);
  assert.equal(fx.stats().glow, '#' + H.ENGINE_GLOW[2].toString(16)); assert.equal(fx.stats().shieldOn, true); assert.equal(fx.stats().drones, 3);
  const slow = fx.stats().plume; fx.frame(.016, .1, 20); assert.ok(fx.stats().plume < slow);
  const mats = new Set(); fx.group.traverse(o => o.material && mats.add(o.material.type)); assert.ok(mats.size <= 2 + 1);
});

test('wiring: kill switch, entry button, frontier hooks, tractor range, precache, no weapon/projectile files touched', () => {
  assert.match(src('./gof-hangar-core.mjs'), /get\('gofhangar'\) !== '0'/);
  assert.match(src('./gof-hangar.mjs'), /gofhangartest/);
  assert.match(src('./space-fleet-ui.mjs'), /import\('\.\/gof-hangar\.mjs'\)/);
  assert.match(src('./space-fleet-ui.mjs'), /GOF_HANGAR_ON && owned/);
  const pg = src('./pilot-game.mjs');
  assert.match(pg, /turnScale: stats\.handling/); assert.match(pg, /stats\.scan/); assert.match(pg, /createShipFx/); assert.match(pg, /compileAsync\(shipFx\.group/);
  assert.match(src('./wreck-tractor.mjs'), /flyingBonus\(\)/);
  const sw = src('../sw.js');
  for (const f of ['gof-hangar-core', 'gof-hangar-fx', 'gof-hangar']) assert.ok(sw.includes(`'space/${f}.mjs'`), f);
  assert.doesNotMatch(src('./gof-hangar.mjs'), /space-combat|projectile|xrpl|wallet|payment/i);
});
