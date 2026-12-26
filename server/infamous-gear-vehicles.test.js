'use strict';
// INFAMOUS combat gear (armor, ammo, grenades) + purchasable vehicle lineup.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const G = require('../client/js/infamous-gear-core.mjs');
const { makeWanted } = require('./city-wanted');
const { layout } = require('./city-blockers');
const { CITY_PULSE: P } = require('../client/js/city-pulse-spec.mjs');
const V = () => layout().v;
const root = path.join(__dirname, '..');

test('body armor absorbs a share of damage before shield/health and depletes; breaks at 0', () => {
  const s = { health: 100, shield: 50, gear: G.newGear() };
  const r = G.applyDamage(s, 10);
  assert.ok(Math.abs(r.armor - 6) < 1e-9 && Math.abs(r.shield - 4) < 1e-9);
  assert.equal(s.gear.armor.plates, 44);
  assert.equal(s.shield, 46);
  assert.equal(s.health, 100);
  // drain plates: 44 plates absorb 6 per 10-point hit -> after 8 hits plates are gone
  let broke = false;
  for (let i = 0; i < 8; i++) broke = G.applyDamage(s, 10).broke || broke;
  assert.equal(s.gear.armor.plates, 0);
  assert.ok(broke, 'armor break reported');
  const shieldBefore = s.shield;
  const after = G.applyDamage(s, 10);
  assert.equal(after.armor, 0);
  assert.equal(s.shield, shieldBefore - 10, 'no armor left: shield takes it all');
});

test('stowed armor does not absorb; spare plate fits only when plates are spent', () => {
  const gear = G.newGear();
  assert.equal(G.fitArmor(gear), 'intact');
  assert.equal(G.toggleArmor(gear), false);
  const s = { health: 100, shield: 50, gear };
  assert.equal(G.applyDamage(s, 10).armor, 0);
  assert.equal(s.shield, 40);
  gear.armor.plates = 0;
  assert.equal(G.fitArmor(gear), 'fitted');
  assert.equal(gear.armor.plates, G.ARMOR.plates);
  assert.equal(gear.armor.spare, 0);
  gear.armor.plates = 0;
  assert.equal(G.fitArmor(gear), 'empty');
});

test('ammo: magazine reload draws from reserve; ammo packs refill reserve up to the cap', () => {
  const pulse = { rounds: 2, reserve: 3 };
  assert.equal(G.reloadMagazine(pulse), 3);
  assert.deepEqual(pulse, { rounds: 5, reserve: 0 });
  const gear = G.newGear();
  assert.equal(G.resupply(pulse, gear), 'resupplied');
  assert.equal(pulse.reserve, G.AMMO.packSize);
  assert.equal(gear.packs, G.AMMO.packs - 1);
  assert.equal(G.reloadMagazine(pulse), 1);
  pulse.reserve = G.AMMO.reserveMax;
  assert.equal(G.resupply(pulse, gear), 'full');
  pulse.reserve = 0; gear.packs = 0;
  assert.equal(G.resupply(pulse, gear), 'empty');
});

test('grenade: arc rises and lands, fuse ends at 1.8 s, cooldown and count gate throws', () => {
  const n = G.launchGrenade({ x: 0, y: 0, z: 0 }, 0);
  let peak = n.y, burst = false, steps = 0;
  while (!burst && steps < 500) { burst = G.stepGrenade(n, 1 / 60); peak = Math.max(peak, n.y); steps++; }
  assert.ok(burst);
  assert.ok(peak > 2.5, 'lobbed arc rises');
  assert.ok(Math.abs(n.t - G.GRENADES.fuseMs / 1000) < 0.02);
  assert.ok(n.z > 4, 'travels forward along +z for yaw 0');
  assert.ok(n.y < 0.2, 'ends on the street');
  const gear = G.newGear();
  assert.equal(G.canThrow(gear, 1000), true);
  gear.nades.lastThrow = 1000;
  assert.equal(G.canThrow(gear, 1000 + G.GRENADES.cooldownMs - 1), false);
  gear.nades.count = 0;
  assert.equal(G.canThrow(gear, 99999), false);
  const wall = G.launchGrenade({ x: 0, y: 0, z: 0 }, 0);
  for (let i = 0; i < 20; i++) G.stepGrenade(wall, 1 / 60, () => true);
  assert.ok(wall.z <= 0.61, 'walls bounce the grenade back');
});

test('grenade blast falls off with distance and stops at the radius', () => {
  const c = { x: 0, y: 0, z: 0 };
  assert.equal(G.blastDamage(c, { x: 0, y: 0, z: 0 }), G.GRENADES.damage);
  const mid = G.blastDamage(c, { x: G.GRENADES.radius / 2, y: 0, z: 0 });
  assert.ok(mid < G.GRENADES.damage && mid > G.GRENADES.minDamage);
  assert.equal(G.blastDamage(c, { x: G.GRENADES.radius, y: 0, z: 0 }), G.GRENADES.minDamage);
  assert.equal(G.blastDamage(c, { x: G.GRENADES.radius + 0.1, y: 0, z: 0 }), 0);
  assert.equal(G.blastDamage(c, { x: 0, y: 5, z: 0 }), 0, 'other floors are safe');
});

function setup() {
  const a = { id: 1, x: 4, y: 0, z: 54, md: 'w', seen: true, posAt: 1000 };
  const b = { ...a, id: 2, x: 8 };
  const bystander = { ...a, id: 3, x: 6 };
  const messages = [], events = [];
  const w = makeWanted(new Map([a, b, bystander].map(q => [q.id, q])), e => events.push(e), () => {}, {
    citywide: true, pulse: true, reply: (c, e) => messages.push({ id: c.id, ...e })
  });
  for (const c of [a, b]) w.handle(c, { op: 'street-start', layoutV: V() }, 1000);
  return { a, b, bystander, w, messages, events };
}
const kitOf = (messages, id) => messages.filter(x => x.id === id && x.t === 'wanted-kit').at(-1);

test('server grants session gear with the Pulse kit and owns armor toggle + spare plate', () => {
  const { a, w, messages } = setup();
  const k = kitOf(messages, 1);
  assert.equal(k.armor, G.ARMOR.plates); assert.equal(k.nades, G.GRENADES.count); assert.equal(k.packs, G.AMMO.packs);
  w.handle(a, { op: 'gear-armor-toggle', layoutV: V() }, 1600);
  assert.equal(kitOf(messages, 1).event, 'armor-stowed');
  w.handle(a, { op: 'gear-armor', layoutV: V() }, 2200);
  assert.equal(kitOf(messages, 1).event, 'armor-worn');
});

test('server ammo pack resupply is finite and capped', () => {
  const { a, b, w, messages } = setup();
  let now = 1600;
  const before = kitOf(messages, 1).reserve;
  w.handle(a, { op: 'gear-resupply', layoutV: V() }, now += 600);
  const k = messages.filter(x => x.id === 1 && x.event && x.event.startsWith('resupply-')).at(-1);
  assert.ok(k, 'resupply reply');
  assert.equal(k.event, 'resupply-resupplied');
  assert.equal(k.reserve, Math.min(G.AMMO.reserveMax, before + G.AMMO.packSize));
  assert.equal(k.packs, G.AMMO.packs - 1);
});

test('server grenade: validates yaw, enforces inventory + cooldown, broadcasts arc and authoritative blast', () => {
  const { a, b, bystander, w, messages, events } = setup();
  w.handle(a, { op: 'grenade', yaw: 'north', layoutV: V() }, 1600);
  assert.equal(events.filter(e => e.t === 'wanted-nade').length, 0, 'bad yaw ignored');
  w.handle(a, { op: 'grenade', yaw: Math.PI / 2, layoutV: V() }, 2200);
  const thrown = events.find(e => e.t === 'wanted-nade' && e.phase === 'throw');
  assert.ok(thrown && thrown.by === 1);
  assert.equal(kitOf(messages, 1).nades, G.GRENADES.count - 1);
  w.handle(a, { op: 'grenade', yaw: Math.PI / 2, layoutV: V() }, 2800);
  assert.equal(kitOf(messages, 1).nades, G.GRENADES.count - 1, 'cooldown blocks a second throw');
  for (let t = 2300; t <= 2200 + G.GRENADES.fuseMs + 200; t += 100) w.tick(t);
  const blast = events.find(e => e.t === 'wanted-nade' && e.phase === 'blast');
  assert.ok(blast, 'blast broadcast');
  assert.equal(blast.radius, G.GRENADES.radius);
  assert.ok(!blast.hits.some(h => h.id === bystander.id), 'passive bystanders take nothing');
  assert.ok(blast.hits.some(h => h.id === b.id), 'rival in blast radius is hit');
  const rival = w.roster().find(r => r[0] === b.id);
  if (rival) assert.ok(rival[1] < 100 || rival[2] < 50);
});

test('vehicle catalog: 6 SKUs with tiers, pricing metadata, valid lean GLBs and credits', async () => {
  const { INFAMOUS_VEHICLES } = await import('../client/js/infamous-vehicle-catalog.mjs');
  assert.equal(INFAMOUS_VEHICLES.length, 6);
  assert.deepEqual(INFAMOUS_VEHICLES.map(v => v.sku), ['vesper', 'cinder-gt', 'vigil', 'nova-tank', 'warden-mech', 'titan-mech']);
  assert.ok(INFAMOUS_VEHICLES.filter(v => v.cls === 'street' || v.cls === 'tactical').length >= 2);
  assert.equal(INFAMOUS_VEHICLES.filter(v => v.cls === 'mech').length, 2);
  assert.equal(INFAMOUS_VEHICLES.filter(v => v.cls === 'tank').length, 1);
  const top = INFAMOUS_VEHICLES.filter(v => v.tier === 'top').map(v => Number(v.xrpEquivalent));
  const low = INFAMOUS_VEHICLES.filter(v => v.tier !== 'top').map(v => Number(v.xrpEquivalent));
  assert.ok(Math.min(...top) > Math.max(...low), 'tank and mechs are top-tier priced');
  const credits = fs.readFileSync(path.join(root, 'client/city-credits.html'), 'utf8');
  for (const v of INFAMOUS_VEHICLES) {
    const file = path.join(root, 'client/assets/infamous-vehicles', v.model.file);
    const buf = fs.readFileSync(file);
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'glTF', v.sku + ' is glTF binary');
    assert.equal(buf.readUInt32LE(4), 2);
    assert.ok(buf.length < 3_000_000, v.sku + ' stays under 3 MB');
    assert.ok(credits.includes(v.model.uid), v.sku + ' credited by Sketchfab uid');
    assert.ok(v.collider.length > 0 && v.collider.width > 0 && v.collider.height > 0);
  }
  const section = credits.slice(credits.indexOf('id="infamous-vehicles"'));
  assert.equal((section.slice(0, section.indexOf('</ul>')).match(/<li>/g) || []).length, 6);
  for (const author of ['Lexyc16', 'willdudley', 'Jasmin Daniel', 'Wawann', 'aushtonk', 'Midknight']) assert.ok(section.includes(author));
});

test('real-token economy stays off by default', () => {
  const src = fs.readFileSync(path.join(root, 'server/infamous-economy.js'), 'utf8');
  assert.match(src, /env\.INFAMOUS_ECONOMY === '1'/);
});
