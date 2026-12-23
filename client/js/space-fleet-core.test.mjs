// Space Fleet pure rules + wiring. node client/js/space-fleet-core.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLEET_PADS, PORTS, ISS_BERTHS, issBerth, stationPort, holdPoint, takenPads, nearestPad, poseOf, shipField, lerpAngle } from './space-fleet-core.mjs';
import { PAD } from './city-space-core.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ok', name); };
const rd = f => readFileSync(new URL(f, import.meta.url), 'utf8');

t('six pads, pad 0 is the original CB1 pad, no two overlap', () => {
  assert.equal(FLEET_PADS.length, 6); assert.deepEqual([FLEET_PADS[0].x, FLEET_PADS[0].z], [PAD.x, PAD.z]);
  for (const a of FLEET_PADS) for (const b of FLEET_PADS) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r + 4, `pads ${a.i}/${b.i} overlap`);
  for (const p of FLEET_PADS) { assert.ok(p.x > 145 || p.z < -660, 'pads stay off the apron / ATC tower'); assert.ok(Math.abs(p.z - -672) > p.r || p.x > 200, 'clear of the taxiway'); }
});
t('ports match the server and berths are distinct', () => {
  const S = rd('../../server/space-fleet.js'); assert.match(S, /PORTS = \{ iss: 4, bst: 6 \}/); assert.deepEqual({ ...PORTS }, { iss: 4, bst: 6 });
  assert.equal(ISS_BERTHS.length, PORTS.iss); assert.equal(new Set(ISS_BERTHS.map(b => b.join())).size, PORTS.iss);
  assert.deepEqual(issBerth(0), { right: 0, up: 0 }); assert.deepEqual(issBerth(99), issBerth(0));
});
t('Burn Station ports sit on the dock ring, 60° apart, all different', () => {
  const ctr = { x: 100, y: 5, z: -50 }, dock = { x: 400, y: 30, z: -50 }, pts = [];
  for (let s = 0; s < PORTS.bst; s++) { const p = stationPort(dock, ctr, s); assert.ok(Math.abs(Math.hypot(p.x - ctr.x, p.z - ctr.z) - 300) < 1e-6); assert.equal(p.y, 30); pts.push(p); }
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) > 250);
  assert.deepEqual(stationPort(dock, ctr, 0), { x: 400, y: 30, z: -50 });
});
t('holding pattern circles outside the station', () => {
  const c = { x: 0, y: 0, z: 0 }; for (let k = 0; k < 20; k++) { const h = holdPoint(c, 420, k * 3); assert.ok(Math.abs(Math.hypot(h.x, h.z) - 420) < 1e-6); assert.ok(Math.abs(h.dir.x * h.x + h.dir.z * h.z) < 1e-6, 'tangent'); }
});
t('pads taken by peers, nearest pad', () => {
  assert.deepEqual([...takenPads([[0, 0, 0, 0, 0, 2], null, 0, [1, 1, 1, 0, 0, 5]])].sort(), [2, 5]);
  const p = FLEET_PADS[3]; assert.equal(nearestPad(p.x + 3, p.z).pad.i, 3); assert.equal(nearestPad(p.x + p.r + 2, p.z).gap, 2); assert.equal(nearestPad(0, 0), null);
});
t('ship field: rounding + pose convention (yaw = atan2(dx,-dz))', () => {
  assert.deepEqual(shipField({ x: 1.234, y: 2.25, z: -3.06 }, { x: 0, y: 0, z: -1 }, 4), [1.2, 2.3, -3.1, 0, 0, 4]);
  const e = poseOf({ x: 1, y: 0, z: 0 }); assert.ok(Math.abs(e.yaw - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(poseOf({ x: 0, y: 1, z: 0 }).pitch - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(lerpAngle(3.1, -3.1, .5) - Math.PI) < .02, 'shortest way round');
});
t('wiring: kill switches, lazy import, socket hooks, transitions, no lights', () => {
  const cs = rd('./city-space.mjs'), city = rd('./city.js'), rt = rd('./space-fleet.mjs'), srv = rd('../../server/city.js');
  assert.match(cs, /Q\.get\('fleet'\) !== '0'/); assert.match(cs, /import\('\.\/space-fleet\.mjs'\)/); assert.match(rt, /Q\.get\('fleet'\) !== '0'/);
  assert.match(cs, /fleettest/); for (const st of ['glide', 'hold', 'launch-out', 'dock-req']) assert.ok(cs.includes(`'${st}'`), st);
  assert.match(cs, /GLIDE_S = 2\.6, UNDOCK_S = 2\.2/); assert.ok(+cs.match(/PILOT_LIFT_S = fleetEnabled \? ([\d.]+)/)[1] <= 3);
  assert.match(cs, /skipTransition/); assert.match(cs, /warm\(m\)/);
  assert.match(city, /pm,sh\] of m\.p/); assert.match(city, /m\.t==='dock'\)\{window\.__cityDock/); assert.match(city, /\.\.\.\(sh\?\{sh\}:\{\}\)/);
  assert.match(srv, /Fleet\.shipState\(m\.sh/); assert.match(srv, /Fleet\.release\(c\)/); assert.match(srv, /c\.sh \|\| 0\]/);
  assert.doesNotMatch(rt, /new THREE\.(Point|Spot|Directional|Hemisphere)Light/); assert.match(rt, /compileAsync/);
  assert.match(rd('../sw.js'), /js\/space-fleet\.mjs/); assert.match(rd('../sw.js'), /js\/space-fleet-core\.mjs/);
});
console.log(`space-fleet-core: ${n} passed`);
