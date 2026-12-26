import test from 'node:test';
import assert from 'node:assert/strict';
import { loadoutTabs, previewLook, wardrobePatch, finishChoices, visualLevels, buyStep, BUY_TAB, cyberTierForLevels } from '../client/js/roost-shop-core.mjs';
import { laserEquipped, laserPowered, pickLaserTarget, laserShot, isHostileTarget, readLaserPref, writeLaserPref, LASER_COOLDOWN_MS } from '../client/js/roost-laser-core.mjs';

const birds = [
  { id: 'RC' + 'A'.repeat(24), name: 'Marrow', sku: 'starter', finish: 'ember', face: 'brass', neck: 'none' },
  { id: 'RC' + 'B'.repeat(24), name: 'Gully', sku: 'deluxe', finish: 'midnight', face: 'none', neck: 'tide' },
];

test('loadout tabs list practice, owned loadouts and a buy tab', () => {
  const tabs = loadoutTabs(birds, birds[1].id);
  assert.deepEqual(tabs.map(t => t.label), ['Practice', 'Loadout 1', 'Loadout 2', '+ Buy Chicken']);
  assert.equal(tabs[2].selected, true);
  assert.equal(tabs[1].finish, 'ember');
  assert.equal(tabs[2].sku, 'deluxe');
  const buy = loadoutTabs(birds, birds[1].id, { buyMode: true });
  assert.equal(buy.at(-1).selected, true);
  assert.equal(buy.filter(t => t.selected).length, 1);
  assert.equal(buy.at(-1).id, BUY_TAB);
});

test('preview look follows buy sku, owned drafts and hover', () => {
  assert.equal(previewLook({ mode: 'buy', buySku: 'deluxe' }).finish, 'midnight');
  assert.equal(previewLook({ mode: 'buy', buySku: 'starter' }).finish, 'natural');
  const owned = previewLook({ mode: 'owned', bird: birds[0], draft: { neck: 'captain' } });
  assert.equal(owned.finish, 'ember');
  assert.equal(owned.face, 'brass');
  assert.equal(owned.neck, 'captain');
  const hovered = previewLook({ mode: 'owned', bird: birds[0], hover: { finish: 'copper' } });
  assert.equal(hovered.finish, 'copper');
  assert.equal(hovered.previewing, true);
  assert.equal(previewLook({ mode: 'owned', bird: birds[0], hover: { finish: 'nope' } }).finish, 'ember');
});

test('visual upgrade mapping: skill levels, pending slider levels, cyber tiers', () => {
  assert.deepEqual(visualLevels({ speed: 8, swimming: 24, flying: 3, climbing: 16 }), { speed: 1, swimming: 3, flying: 0, climbing: 2 });
  assert.deepEqual(visualLevels({ speed: 8 }, { speed: 2, flying: 1 }), { speed: 3, swimming: 0, flying: 1, climbing: 0 });
  assert.equal(cyberTierForLevels({}), 0);
  assert.equal(cyberTierForLevels({ speed: 1, flying: 1 }), 1);
  assert.equal(cyberTierForLevels({ speed: 3, flying: 2 }), 2);
  assert.equal(cyberTierForLevels({ speed: 3, flying: 3, swimming: 3 }), 3);
  const look = previewLook({ mode: 'owned', bird: birds[1], xp: { speed: 16 }, pending: { speed: 1 } });
  assert.equal(look.levels.speed, 3);
});

test('wardrobe patch only includes changed valid fields and respects Deluxe-only Midnight', () => {
  assert.equal(wardrobePatch(birds[0], {}), null);
  assert.deepEqual(wardrobePatch(birds[0], { face: 'smoked', neck: 'none' }), { face: 'smoked' });
  assert.equal(wardrobePatch(birds[0], { finish: 'midnight' }), null);
  assert.deepEqual(wardrobePatch(birds[1], { finish: 'midnight' }), null);
  assert.deepEqual(wardrobePatch(birds[0], { finish: 'copper' }), { finish: 'copper' });
  assert.equal(finishChoices('starter').find(c => c.id === 'midnight').locked, true);
  assert.equal(finishChoices('deluxe').find(c => c.id === 'midnight').locked, false);
  assert.equal(buyStep({}), 1);
  assert.equal(buyStep({ order: { id: 'x' } }), 2);
  assert.equal(buyStep({ justBought: true }), 3);
});

test('laser attachment state and INFAMOUS firing gate with passive immunity', () => {
  assert.equal(laserEquipped({ owner: true, companionActive: true, pref: true }), true);
  assert.equal(laserEquipped({ owner: false, companionActive: true, pref: true }), false);
  assert.equal(laserEquipped({ owner: true, companionActive: false, pref: true }), false);
  assert.equal(laserPowered({ equipped: true, infamous: false }), false);
  assert.equal(laserPowered({ equipped: true, infamous: true }), true);

  const from = { x: 0, z: 0 };
  const passive = { id: 'p', x: 1, z: 0, wanted: false };
  const hostile = { id: 'w', x: 5, z: 0, wanted: true };
  const flaggedPassive = { id: 'q', x: 2, z: 0, wanted: true, passive: true };
  assert.equal(isHostileTarget(passive), false);
  assert.equal(isHostileTarget(flaggedPassive), false);
  assert.equal(pickLaserTarget(from, [passive, flaggedPassive]), null);
  assert.equal(pickLaserTarget(from, [passive, hostile]).id, 'w');
  assert.equal(pickLaserTarget(from, [{ ...hostile, x: 40 }]), null);

  // Not INFAMOUS: never fires.
  assert.equal(laserShot({ equipped: true, infamous: false, now: 5000, from, peers: [hostile] }), null);
  // Not equipped: never fires.
  assert.equal(laserShot({ equipped: false, infamous: true, now: 5000, from, peers: [hostile] }), null);
  const shot = laserShot({ equipped: true, infamous: true, now: 5000, from, peers: [passive, hostile] });
  assert.equal(shot.kind, 'target');
  assert.equal(shot.target.id, 'w');
  // Only passive players nearby: forward defensive pulse, not aimed at them.
  const fwd = laserShot({ equipped: true, infamous: true, now: 5000, from, yaw: 0, peers: [passive] });
  assert.equal(fwd.kind, 'forward');
  assert.equal(fwd.target, null);
  // Cooldown.
  assert.equal(laserShot({ equipped: true, infamous: true, now: 5000 + LASER_COOLDOWN_MS - 1, lastShot: 5000, from, peers: [hostile] }), null);

  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(readLaserPref(storage, 'rABC'), false);
  writeLaserPref(storage, 'rABC', true);
  assert.equal(readLaserPref(storage, 'rABC'), true);
  assert.equal(readLaserPref(storage, 'rOTHER'), false);
  assert.equal(readLaserPref(storage, ''), false);
});
