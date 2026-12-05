import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from '../vendor/three/build/three.module.min.js';

// Use the same vendored Three.js and geometry as the browser's import map.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') {
      return next(new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, context);
    }
    if (specifier.startsWith('three/addons/')) {
      return next(new URL('../vendor/three/examples/jsm/' + specifier.slice('three/addons/'.length), import.meta.url).href, context);
    }
    return next(specifier, context);
  }
});
const { buildEstate } = await import('./estate.js');
globalThis.document = { createElement() { return { getContext() { return new Proxy({}, {
  get(target, key) { return target[key] ?? (() => {}); }
}); } }; } };

for (const low of [true, false]) {
  globalThis.window = { __lakePref: low ? .35 : 1.4 };
  const S = new THREE.Scene(), pick = [];
  const cityGround=new THREE.Mesh(new THREE.CircleGeometry(1420,96),new THREE.MeshBasicMaterial());
  cityGround.rotation.x=-Math.PI/2;cityGround.position.y=.02;S.add(cityGround);
  const estate = buildEstate({ S, U: { t: {value:0}, day: {value:1}, wet: {value:0} },
    pick, anim: [], nodes: [], low, cityGround });
  S.updateMatrixWorld(true);
  const water = S.getObjectByName('estates-city-lake-water');
  const sand = S.getObjectByName('estates-city-lake-sand');
  const bank = S.getObjectByName('estates-city-island-bank');
  const sign = S.getObjectByName('estates-city-entry-sign');
  const down = new THREE.Vector3(0, -1, 0);
  const fromAbove = point => new THREE.Raycaster(point.clone().setY(15), down);
  assert.equal(fromAbove(estate.lakeC).intersectObject(cityGround).length, 0, 'city pavement is absent beneath the island');
  assert.equal(fromAbove(estate.lakeC.clone().addScaledVector(estate.side, 120)).intersectObject(cityGround).length, 0,
    'city pavement is absent beneath the lake');
  assert(fromAbove(estate.lakeC.clone().addScaledVector(estate.dir,-estate.D*1.4)).intersectObject(cityGround).length,
    'city pavement remains beyond the beach');
  assert.equal(fromAbove(estate.lakeC).intersectObject(water).length, 0, 'water is cut out around the island');
  assert.equal(fromAbove(estate.lakeC).intersectObject(sand).length, 0, 'no flat sand layer competes with the island');
  assert(fromAbove(estate.lakeC).intersectObject(bank).length, 'opaque island top covers the cutout');
  assert.equal(bank.material.some(m => m.transparent || !m.depthWrite), false);
  for (const angle of [.013, .28, Math.PI/2+.013, 2.2, Math.PI+.013]) {
    const rim = estate.side.clone().multiplyScalar(estate.cityIsland.islandRadiusX * Math.cos(angle))
      .addScaledVector(estate.dir, estate.cityIsland.islandRadiusZ * Math.sin(angle));
    const from = estate.lakeC.clone().addScaledVector(rim, 1.05).setY(water.position.y);
    const contact = new THREE.Raycaster(from, rim.clone().negate().normalize()).intersectObject(bank)[0];
    assert(contact && contact.point.distanceTo(estate.lakeC.clone().setY(water.position.y)) >= rim.length(),
      'solid bank meets or slightly overlaps the water cutout at the water level');
  }
  assert(sign.getWorldDirection(new THREE.Vector3()).dot(estate.dir) < -.99, 'sign faces the city shore');
  assert(pick.some(target => target.userData.kind === 'estate'), 'city-side gateway remains selectable');
  assert.equal(estate.inLake(estate.lakeC.x, estate.lakeC.z), false);
  assert.equal(estate.cityIsland.mayEnterProxy(), false);
}
hooks.deregister();
console.log('City-side Estates: opaque bank closes the water seam, sign faces the city, and travel stays unchanged');
