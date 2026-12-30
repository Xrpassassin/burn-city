// Real cruiser runtime and frustum, isolated straight-road kit and pursuit inputs.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

test('departing cruisers occupy resident slots until culled', async t => {
  const hook = registerHooks({ resolve(id, context, next) {
    return next(id === 'three' ? new URL('../vendor/three/build/three.module.min.js', import.meta.url).href : id, context);
  } });
  t.after(() => { hook.deregister(); delete globalThis.window; delete globalThis.location; });
  let clock = 1000;
  t.mock.method(performance, 'now', () => clock);
  let seed = 123;
  t.mock.method(Math, 'random', () => (seed = seed * 16807 % 2147483647) / 2147483647);
  const THREE = await import('three');
  const grp = new THREE.Group(), C = new THREE.PerspectiveCamera(90, 1, .1, 500);
  const kit = {
    grp, geo: new THREE.BoxGeometry(), mat: new THREE.MeshBasicMaterial(),
    lightbar: [.95, 1.42, -.2, 1.3],
    nodes: [-60,-40,-20,0,20,40,60].flatMap(x => [{x,z:-95},{x,z:95}]).concat([{x:0,z:-190}]),
    route: (x,z,tx,tz) => [{x:tx,z:tz}],
  };
  globalThis.location = { search:'' };
  globalThis.window = { __cityEvents:{ policeKit:kit } };
  const { makeInfamousPolice } = await import('./infamous-police.mjs');
  const rt = makeInfamousPolice(), w = { C, TIER:'low' };
  const local = { id:'local', local:true, heat:3, ev:0, pos:{x:0,z:0} };
  const split = [{...local,id:'other',local:false}, {...local,heat:1}];
  const tick = pursuits => {
    clock += 50;
    rt.frame(w,pursuits,.05,clock);
    assert.equal(grp.children.length,rt.stats.cars);
    return rt.stats.cars;
  };
  C.rotation.y = Math.PI; // normal out-of-view spawn
  for (let i=1;i<=3;i++) assert.equal(tick([local]),i);
  for (let cycle=0;cycle<5;cycle++) {
    C.rotation.y = 0; // visible departures must not disappear to make room
    tick([]);
    const departing = [...grp.children], positions = departing.map(g => g.position.clone());
    assert.equal(departing.length,3);
    assert(rt.cars().every(c => c.visible && c.state === 'leave'));
    assert.equal(kit.extraUnits.length,0);
    // Nodes behind camera allow immediate re-entry if the cap is missing.
    const wanted = cycle%2 ? [local] : split;
    const counts = Array.from({length:3},()=>tick(wanted));
    console.log('cycle',cycle,'resident counts',counts);
    assert.deepEqual(counts,[3,3,3]);
    assert(departing.every(g => g.parent === grp));
    assert(departing.some((g,i) => g.position.distanceTo(positions[i]) > .01));
    assert.equal(kit.extraUnits.length,0);
    C.rotation.y = Math.PI;
    assert.equal(tick(wanted),0);
    for (let i=1;i<=3;i++) assert.equal(tick(wanted),i);
    assert.equal(rt.cars().filter(c => c.id==='local').length,cycle%2 ? 3 : 2);
    assert.equal(kit.extraUnits.length,3);
  }
  // Keep all exit endpoints in view, beyond spawn range. Renew the same ID.
  kit.nodes = [-60,0,60].flatMap(x => [{x,z:-170},{x,z:95}]);
  C.rotation.y = 0;
  tick([]);
  const held = [...grp.children], spawned = rt.stats.spawned;
  const route = kit.route;
  let attempts = 0;
  kit.route = () => { attempts++; return null; };
  let previous = 0;
  for (let i=1;i<=800;i++) {
    if (i===401) {
      assert(attempts<=24,'failed plans back off per car');
      assert.equal(previous,0);
      kit.route = route;
    }
    const before = held.map(g => g.position.clone());
    tick([local]);
    if (kit.extraUnits.length>previous) {
      assert(held.every((g,j) => g.position.distanceTo(before[j]) < 1.2),'continuous renewal');
    }
    assert.equal(grp.children.length,3);
    assert(held.every(g => g.parent === grp && g.visible));
    assert(kit.extraUnits.length <= previous+1);
    previous = kit.extraUnits.length;
  }
  console.log('40s visible renewal',rt.stats, 'failed attempts',attempts);
  assert.equal(rt.stats.spawned,spawned);
  assert.equal(kit.extraUnits.length,3);
  assert(rt.cars().every(c => c.id==='local'));
  assert(attempts>0);
  rt.clear();
  assert.equal(grp.children.length,0);
  assert.equal(rt.stats.spawned,rt.stats.removed);
});
