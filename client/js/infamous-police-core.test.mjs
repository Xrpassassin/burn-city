import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POLICE, wantedCruisers, chaseTarget, allocate, pickSpawn, followPath, trimTail, tierCap, blockedAhead } from './infamous-police-core.mjs';
import { EVADE } from './infamous-pursuit-core.mjs';
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok', name); };

ok('cruisers scale with heat and leave once the patrol lost you', () => {
  assert.deepEqual([1, 2, 3].map(h => wantedCruisers(h, 0)), [2, 3, 4]);
  assert.equal(wantedCruisers(2, EVADE.EVADING), 3, 'searching cruisers stay out');
  assert.equal(wantedCruisers(3, EVADE.LOST), 0);
  assert.equal(wantedCruisers(0, 0), 0);
  assert.ok(tierCap('low') <= 3, 'phones draw at most 3 cruisers (9 draws)');
});
ok('they chase the player while seen and the last-seen point while evading', () => {
  assert.deepEqual(chaseTarget({ x: 1, z: 2 }, 0, { x: 9, z: 9 }), { x: 1, z: 2 });
  assert.deepEqual(chaseTarget({ x: 1, z: 2 }, 1, { x: 9, z: 9 }), { x: 9, z: 9 });
  assert.deepEqual(chaseTarget({ x: 1, z: 2 }, 1, null), { x: 1, z: 2 });
});
ok('the cap goes to your own pursuit first, then the nearest', () => {
  const a = allocate([{ id: 2, want: 3, camDist: 10 }, { id: 1, local: true, want: 3, camDist: 90 }, { id: 3, want: 2, camDist: 40 }], 4);
  assert.equal(a.get(1), 3); assert.equal(a.get(2), 1); assert.equal(a.get(3), 0);
});
ok('spawns are far from the target and never pop in near the camera in view', () => {
  const nodes = []; for (let x = -200; x <= 200; x += 10) for (let z = -200; z <= 200; z += 10) nodes.push({ x, z });
  const cam = { x: 0, z: -8 }, target = { x: 0, z: 0 };
  const inView = (x, z) => z > cam.z && Math.abs(x) < (z - cam.z); // a 90° cone looking +z
  for (let k = 0; k < 50; k++) {
    const i = pickSpawn(nodes, target, cam, inView, Math.random);
    assert.ok(i >= 0); const p = nodes[i], d = Math.hypot(p.x, p.z);
    assert.ok(d >= POLICE.spawnMin && d <= POLICE.spawnMax);
    assert.ok(!(inView(p.x, p.z) && Math.hypot(p.x - cam.x, p.z - cam.z) < 140), 'no visible pop-in');
  }
  assert.equal(pickSpawn([{ x: 1, z: 1 }], target, cam, inView), -1, 'nothing suitable → no spawn');
});
ok('a cruiser drives the path, slows down and stops short of the target', () => {
  const path = trimTail([{ x: 0, z: 0 }, { x: 0, z: 50 }, { x: 0, z: 100 }, { x: 0, z: 103 }], { x: 0, z: 108 }, 7);
  assert.equal(path.at(-1).z, 100, 'tail inside the gap trimmed');
  const c = { x: 0, z: 0, yaw: 0, path, i: 0, speed: 0 };
  let t = 0, maxV = 0, done = false;
  while (!done && t < 30) { done = followPath(c, 1 / 30, 18); maxV = Math.max(maxV, c.speed); t += 1 / 30; }
  assert.ok(done && t < 12, 'arrives in ' + t.toFixed(1) + ' s');
  assert.ok(maxV <= 18.01 && maxV > 12);
  assert.equal(c.speed, 0); assert.equal(c.z, 100);
});
ok('crowd: people back off wanted players, scatter from shots, calm down after', async () => {
  const { CROWD, threat, prune, fleeTarget } = await import('./infamous-crowd-core.mjs');
  const T = [threat('wanted', 0, 0, 0), threat('shot', 50, 0, 0)];
  const f = fleeTarget(3, 0, T, 100);
  assert.ok(f && f.x > 3 && f.kind === 'wanted', 'away from the wanted player');
  assert.ok(Math.hypot(f.x - 3, f.z) <= 3.5, 'target stays under the citizens motion snap distance');
  assert.equal(fleeTarget(20, 0, [threat('wanted', 0, 0, 0)], 100), null, 'outside the radius: calm');
  const s = fleeTarget(40, 0, T, 100); assert.equal(s.kind, 'shot'); assert.ok(s.x < 40, 'runs from the gunfire');
  assert.equal(fleeTarget(40, 0, T, CROWD.shotMs + 1), null, 'shots expire');
  const list = Array.from({ length: 40 }, (_, i) => threat('shot', i, 0, i)); prune(list, 0);
  assert.equal(list.length, CROWD.max);
});
ok('cruisers queue behind a parked one instead of stacking on the same spot', () => {
  const parked = { x: 0, z: 10, yaw: 0, state: 'park' };
  assert.equal(blockedAhead({ x: 0, z: 5, yaw: 0, state: 'in' }, [parked]), true, 'parked car 5 m ahead');
  assert.equal(blockedAhead({ x: 0, z: 15, yaw: 0, state: 'in' }, [parked]), false, 'parked car behind');
  assert.equal(blockedAhead({ x: 0, z: -5, yaw: 0, state: 'in' }, [parked]), false, 'far enough');
  const over = { x: 0.5, z: 10.5, yaw: Math.PI, state: 'in' };
  assert.equal(blockedAhead(over, [parked]), true, 'overlapping');
  assert.ok(Math.hypot(over.x - parked.x, over.z - parked.z) >= 6, 'pushed out of the overlap');
  const fast = { x: 0, z: 7, yaw: 0, state: 'in' }; blockedAhead(fast, [parked]);
  assert.ok(Math.abs(fast.z - 3.5) < 1e-9, 'backed off to the queue gap after a big step');
  assert.equal(blockedAhead({ x: 0, z: 5, yaw: 0, state: 'in' }, [{ ...parked, state: 'in' }]), false, 'only parked cars block');
});
ok('wiring: runtime has a kill switch, no lights, reuses the police kit, and the server uses the shared rules', () => {
  const rt = readFileSync(new URL('./infamous-police.mjs', import.meta.url), 'utf8');
  assert.match(rt, /infamous'\) === 'classic'/); assert.doesNotMatch(rt, /new THREE\.\w*Light/);
  assert.match(rt, /policeKit/);
  const ev = readFileSync(new URL('./events.js', import.meta.url), 'utf8');
  assert.match(ev, /EV\.policeKit = \{/); assert.match(ev, /concat\(EV\.extraUnits\)/);
  const srv = readFileSync(new URL('../../server/city-wanted.js', import.meta.url), 'utf8');
  assert.match(srv, /infamous-pursuit-core\.mjs/);
});
console.log(n + ' infamous police/pursuit tests passed');
