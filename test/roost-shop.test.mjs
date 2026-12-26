import fs from 'node:fs';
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

import { birdCharacterLook, cleanLookValue } from '../client/js/roost-shop-core.mjs';
import { roostLook } from '../client/js/chicken-arena-core.mjs';

// characterCues lives in roost-bird-visual.mjs, which imports the bare 'three' specifier; load it with the vendored build.
const { register } = await import('node:module');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { if (s === 'three') return { url: new URL('./client/vendor/three/build/three.module.min.js', '${new URL('../', import.meta.url).href}').href, shortCircuit: true }; return next(s, c); }`));
const { characterCues } = await import('../client/js/roost-bird-visual.mjs');

test('character sliders map to halo / horns, angry / nice, scary / not-scary cues scaled by intensity', () => {
  const good = characterCues({ alignment: 100, temperament: 0, fear: 0, intensity: 100 });
  assert.equal(good.good, 1); assert.equal(good.evil, 0);
  const evil = characterCues({ alignment: -100, temperament: 0, fear: 0, intensity: 100 });
  assert.equal(evil.evil, 1); assert.equal(evil.good, 0);
  const angry = characterCues({ alignment: 0, temperament: -100, fear: 0, intensity: 100 });
  assert.equal(angry.angry, 1); assert.equal(angry.nice, 0);
  const nice = characterCues({ alignment: 0, temperament: 80, fear: 0, intensity: 100 });
  assert.ok(Math.abs(nice.nice - 0.8) < 1e-9); assert.equal(nice.angry, 0);
  const scary = characterCues({ alignment: 0, temperament: 0, fear: 100, intensity: 50 });
  assert.equal(scary.scary, 0.5); assert.equal(scary.calm, 0);
  const calm = characterCues({ alignment: 0, temperament: 0, fear: -60, intensity: 100 });
  assert.ok(Math.abs(calm.calm - 0.6) < 1e-9); assert.equal(calm.scary, 0);
  const off = characterCues({ alignment: 100, temperament: -100, fear: 100, intensity: 0 });
  assert.deepEqual([off.good, off.angry, off.scary], [0, 0, 0], 'zero intensity hides every cue');
  const none = characterCues(null);
  assert.equal(none.intensity, 0);
  assert.deepEqual(roostLook({ alignment: 250, fear: -400, intensity: 140 }), { intensity: 100, alignment: 100, temperament: 0, fear: -100 });
  assert.equal(cleanLookValue('look_alignment', 140), 100);
  assert.equal(cleanLookValue('look_intensity', -5), 0);
  assert.deepEqual(birdCharacterLook({ look_alignment: 40, look_fear: 15 }, { look_alignment: -10 }), { alignment: -10, temperament: 0, fear: 15, intensity: 60 });
  const visual = fs.readFileSync(new URL('../client/js/roost-bird-visual.mjs', import.meta.url), 'utf8');
  assert.match(visual, /roost-cue-halo/); assert.match(visual, /roost-cue-horns/);
  assert.match(visual, /show\(character\.halo, cues\.good/); assert.match(visual, /show\(character\.horns, cues\.evil/);
});

test('per-bird look drafts only patch the selected bird', () => {
  const a = { ...birds[0], look_alignment: 10 }, b = { ...birds[1], look_alignment: -30 };
  assert.deepEqual(wardrobePatch(a, { look_alignment: 70 }), { look_alignment: 70 });
  assert.equal(wardrobePatch(b, { look_alignment: -30 }), null, 'unchanged bird B produces no patch');
  assert.equal(b.look_alignment, -30);
});

// ---- open-source apparel, layered feathers and upgrade growth ----
const visualModule = await import('../client/js/roost-bird-visual.mjs');
const THREE = await import('../client/vendor/three/build/three.module.min.js');

async function loadHenFigure() {
  const { GLTFLoader } = await import('../client/vendor/three/examples/jsm/loaders/GLTFLoader.js');
  globalThis.self ??= globalThis;
  const buf = fs.readFileSync(new URL('../client/assets/chicken-arena/blacktide-hen.glb', import.meta.url));
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
  const figure = gltf.scene;
  figure.scale.setScalar(.13);
  const bind = new THREE.Group();
  bind.add(figure);
  return { bind, figure };
}
const countFeathers = root => { let n = 0; root.traverse(o => { if (o.name === 'roost-feather') n++; }); return n; };
const plumageGroups = root => { const names = new Set(); root.traverse(o => { if (/^roost-plumage-/.test(o.name)) names.add(o.name); }); return names; };

test('upgradeScale grows chickens from 1.00x at Lvl 0 to ~1.40x when maxed, feet grounded at y=0', async () => {
  const { upgradeScale, upgradeProgress, UPGRADE_SCALE_MAX } = visualModule;
  const max = { speed: 3, flying: 3, swimming: 3, climbing: 3 };
  assert.equal(upgradeScale({}, 0), 1);
  assert.equal(upgradeScale(null), 1);
  assert.equal(UPGRADE_SCALE_MAX, 1.4);
  assert.ok(Math.abs(upgradeScale(max) - 1.4) < 1e-9, 'maxed skills + cyber tier reach 1.40x');
  const mid = upgradeScale({ speed: 2, flying: 2, climbing: 1 });
  assert.ok(mid > 1 && mid < 1.4, 'mid upgrades sit between starter and apex');
  let prev = 0;
  for (let lvl = 0; lvl <= 3; lvl++) {
    const p = upgradeProgress({ speed: lvl, flying: lvl, swimming: lvl, climbing: lvl });
    assert.ok(p >= prev, 'progress never decreases');
    prev = p;
  }
  const { bind, figure } = await loadHenFigure();
  const apply = visualModule.createRoostBirdVisual(bind, figure);
  figure.updateMatrixWorld(true);
  figure.position.y -= new THREE.Box3().setFromObject(figure).min.y;
  apply({ levels: {} });
  bind.updateMatrixWorld(true);
  const starter = new THREE.Box3().setFromObject(figure);
  assert.equal(apply.upgradeScale(), 1);
  assert.ok(Math.abs(starter.min.y) < 1e-6, 'starter feet at y=0');
  apply({ levels: max });
  bind.updateMatrixWorld(true);
  const apex = new THREE.Box3().setFromObject(figure);
  assert.ok(Math.abs(apply.upgradeScale() - 1.4) < 1e-9);
  assert.equal(bind.scale.x, apply.upgradeScale());
  assert.ok(Math.abs(apex.min.y) < 1e-6, 'maxed feet stay planted at y=0');
  assert.ok(apex.max.y > starter.max.y * 1.3, 'maxed chicken is visibly taller');
});

test('layered 3D feather groups are created and grow fuller with upgrades', async () => {
  const { bind, figure } = await loadHenFigure();
  const apply = visualModule.createRoostBirdVisual(bind, figure);
  apply({ levels: {} });
  const groups = plumageGroups(bind);
  for (const name of ['roost-plumage-tail', 'roost-plumage-wings', 'roost-plumage-ruff', 'roost-plumage-crest']) assert.ok(groups.has(name), name + ' exists');
  const starter = countFeathers(bind);
  assert.ok(starter > 0, 'starter hen already has layered feathers');
  apply({ levels: { speed: 2, flying: 2, climbing: 1 } });
  const mid = countFeathers(bind);
  apply({ levels: { speed: 3, flying: 3, swimming: 3, climbing: 3 } });
  const apex = countFeathers(bind);
  assert.ok(mid > starter, 'mid upgrades add feathers');
  assert.ok(apex > mid, 'maxed upgrades add more feathers');
  const tail = [];
  bind.traverse(o => { if (o.name === 'roost-plumage-tail') tail.push(o); });
  assert.ok(tail[0].children.length >= 5, 'tail plume fan is layered');
});

test('open-source apparel GLBs and SOURCES.txt attribution match the manifest', () => {
  const { CHICKEN_APPAREL_ASSETS } = visualModule;
  const dir = new URL('../client/assets/chicken-apparel/', import.meta.url);
  const sources = fs.readFileSync(new URL('SOURCES.txt', dir), 'utf8');
  const entries = Object.values(CHICKEN_APPAREL_ASSETS);
  assert.equal(entries.length, 5);
  assert.deepEqual(entries.map(e => e.file).sort(), ['aviator-goggles.glb', 'aviator-sunglasses.glb', 'bandana.glb', 'gold-crown.glb', 'spiked-collar.glb']);
  for (const asset of entries) {
    const buf = fs.readFileSync(new URL(asset.file, dir));
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', asset.file + ' is a GLB');
    assert.ok(buf.length < 150_000, asset.file + ' stays lightweight');
    assert.equal(asset.license, 'CC BY 4.0');
    assert.ok(sources.includes(asset.file), 'SOURCES.txt lists ' + asset.file);
    assert.ok(sources.includes('"' + asset.title + '"'), 'SOURCES.txt credits title ' + asset.title);
    assert.ok(sources.includes(asset.author), 'SOURCES.txt credits author ' + asset.author);
    // embedded Sketchfab metadata must agree with the manifest and attribution
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const extras = json.asset?.extras || {};
    assert.equal(extras.title, asset.title);
    assert.match(extras.license || '', /CC-BY-4\.0/);
    assert.ok(sources.includes(extras.source), 'SOURCES.txt links ' + extras.source);
    assert.ok((extras.author || '').includes(asset.author), 'author matches embedded metadata');
  }
  assert.match(sources, /CC BY 4\.0/);
  const visual = fs.readFileSync(new URL('../client/js/roost-bird-visual.mjs', import.meta.url), 'utf8');
  assert.match(visual, /assets\/chicken-apparel\//);
});
