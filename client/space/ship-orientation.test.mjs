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
console.log(`ship orientation ok (${pilotable.length} models, ${checks} pose checks)`);
