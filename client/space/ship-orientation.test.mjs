// Ship-orientation audit (Space Fleet, Dec 8 2026): every pilotable hull and wingman has a nose registry entry, and every
// pose path the game uses (shipQuat for space + City peers, Matrix4.lookAt for wingmen, Object3D.lookAt + rotateY(π) for
// your own hull, the City ship-field yaw/pitch round trip) puts the model's nose on the flight direction. node this file.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
const THREE = await import('three');
const SM = await import('./space-ship-models.mjs');
const { spaceDirection } = await import('../js/space-roam-core.mjs');
const { poseOf, shipField, fieldHull, FLEET_HULLS } = await import('../js/space-fleet-core.mjs');

const pilotable = ['cb1', ...Object.values(SM.HULL_MODEL), ...Object.values(SM.ALLY_MODEL)];
for (const id of pilotable) assert.ok(Array.isArray(SM.NOSE_OFFSET[id]) && SM.NOSE_OFFSET[id].length === 2, 'nose registry entry ' + id);
for (const h of FLEET_HULLS) assert.ok(h === 'cb1' || SM.HULL_MODEL[h], 'fleet hull has a model ' + h);
const poses = [[0, 0], [.7, .3], [2, -.4], [-1.2, .6], [3.1, -1.2], [-2.6, 1.3]];
const near = (a, b, m) => assert.ok(a.x * b.x + a.y * b.y + a.z * b.z > .9999, m + ' ' + JSON.stringify([a, b]));
const v = o => new THREE.Vector3(o.x, o.y, o.z);
let checks = 0;
for (const id of pilotable) for (const [yaw, pitch] of poses) {
  const d = v(spaceDirection(yaw, pitch));
  // peers (space-mmo, City fleet proxies): shipQuat
  near(SM.noseDir(id, SM.shipQuat(id, yaw, pitch, .4)), d, `shipQuat ${id}`);
  // wingmen (space-combat drawModels): Matrix4.lookAt(P, P + d) then the registry offset
  const M = new THREE.Matrix4().lookAt(new THREE.Vector3(), d, new THREE.Vector3(0, 1, 0)); SM.applyNoseM(id, M);
  near(SM.noseDir(id, new THREE.Quaternion().setFromRotationMatrix(M)), d, `wingman lookAt ${id}`);
  // your hull in open space (pilot-game): Object3D.lookAt (+Z at the target) → rotateY(π) → roll → offset
  const o = new THREE.Object3D(); o.lookAt(d); o.rotateY(Math.PI); o.rotateZ(-.3); SM.applyNose(id, o.quaternion);
  near(SM.noseDir(id, o.quaternion), d, `own hull ${id}`);
  // City ship field: what a pilot sends (poseOf) is what peers draw
  const f = shipField({ x: 0, y: 0, z: 0 }, d, 0, FLEET_HULLS.includes(id) ? id : 'cb1');
  near(SM.noseDir(id, SM.shipQuat(id, f[3], f[4])), d, `ship field round trip ${id}`);   // 0.01 rad rounding
  checks += 4;
}
// the hull index rides the ship field only for non-CB1 hulls, and reads back
assert.equal(shipField({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: -1 }, 2).length, 6);
assert.equal(fieldHull(shipField({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: -1 }, 2, 'raptor')), 'raptor');
assert.equal(fieldHull([0, 0, 0, 0, 0, 1, 99]), 'cb1');
// a non-zero offset is honoured: a model whose GLB nose is +X, corrected by yaw +π/2 (NOSE_OFFSET [π/2, 0]), still flies nose-first
const fake = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0, "YXZ"));
for (const [yaw, pitch] of poses) { const q = SM.shipQuat('cb1', yaw, pitch).multiply(fake); near(new THREE.Vector3(1, 0, 0).applyQuaternion(q), v(spaceDirection(yaw, pitch)), 'offset math'); }
// ---- free flight under the space root (Dec 9 fix): pilot-game poses your hull with LOCAL coordinates inside the
// space_roam root at y 60 km. Object3D.lookAt takes a world target, so the old path aimed every custom hull at the ground.
// Expected nose offsets per pilotable model (audit renders: every GLB nose already −Z): a change here must be deliberate.
const EXPECTED_NOSE = { cb1: [0, 0], talon: [0, 0], raptor: [0, 0], prospector: [0, 0], warden: [0, 0], mender: [0, 0], vanguard: [0, 0], striker: [0, 0], zenith: [0, 0] };
for (const [id, o] of Object.entries(EXPECTED_NOSE)) assert.deepEqual([...SM.NOSE_OFFSET[id]], o, 'nose offset ' + id);
for (const id of pilotable) assert.ok(id in EXPECTED_NOSE, 'expected nose offset listed for ' + id);
assert.equal(typeof SM.poseShip, 'function'); assert.equal(SM.SHIP_FACING_ON, true);
const root = new THREE.Group(); root.position.set(0, 60000, 0); const grp = new THREE.Group(); root.add(grp);
let oldWrong = 0;
for (const id of Object.keys(EXPECTED_NOSE)) for (const [yaw, pitch] of poses) for (const roll of [0, .5, -.9]) {
  const d = v(spaceDirection(yaw, pitch)), f = { x: 1200 * Math.sin(yaw), y: -300 + 40 * pitch, z: 800, yaw, pitch, roll };
  const m = new THREE.Object3D(); grp.add(m);
  SM.poseShip(m, id, f.x, f.y, f.z, yaw, pitch, roll); root.updateMatrixWorld(true);
  const q = m.getWorldQuaternion(new THREE.Quaternion()); near(SM.noseDir(id, q), d, `free-flight hull ${id}`);
  const w = m.getWorldPosition(new THREE.Vector3()); assert.ok(Math.abs(w.y - (60000 + f.y)) < 1e-6 && Math.abs(w.x - f.x) < 1e-6, 'position local to root ' + id);
  // bank matches the CB1 group (faceAlong + rotateZ(-roll)): right wing (+X) goes the same way
  const cb = new THREE.Object3D(); cb.lookAt(d.clone().negate()); cb.rotateZ(-roll);
  assert.ok(new THREE.Vector3(1, 0, 0).applyQuaternion(cb.quaternion).dot(new THREE.Vector3(1, 0, 0).applyQuaternion(SM.shipQuat(id, yaw, pitch, roll))) > .9999, 'bank matches CB1 ' + id);
  // the old path (?shipfacing=0) points nowhere near the flight line: guard that the test would catch it
  const o2 = new THREE.Object3D(); grp.add(o2); o2.position.set(f.x, f.y, f.z); o2.lookAt(f.x + d.x, f.y + d.y, f.z + d.z); o2.rotateY(Math.PI);
  if (SM.noseDir(id, o2.getWorldQuaternion(new THREE.Quaternion())).dot(d) < .9) oldWrong++;
  grp.remove(m, o2); checks += 2;
}
assert.ok(oldWrong > 0, 'old lookAt path is detected as wrong');
// pilot-game uses the shared pose (and keeps the old path only behind ?shipfacing=0)
const fsmod = await import('node:fs');
const pg = fsmod.readFileSync(new URL('./pilot-game.mjs', import.meta.url), 'utf8');
assert.match(pg, /if \(SHIP_FACING_ON\) poseShip\(model, HULL_MODEL\[id\] \|\| id, f\.x, f\.y, f\.z, f\.yaw, f\.pitch/);
console.log(`ship orientation ok (${pilotable.length} models, ${checks} pose checks)`);
