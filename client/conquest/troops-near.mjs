// Ground Conquest near-LOD troopers (Dec 10, 2026; Derrik: NPC models had trouble loading on his iPhone, and slimming them
// must NOT look like Roblox: realistic proportions, PBR + normal maps, proper animation blending, LODs).
// LOD0 (this module): the full rigged CC-BY citizen soldier (client/assets/conquest/troops/<id>.glb, baked by
// scripts/conquest-troops/bake.mjs: meshopt-compressed mesh, 512 px webp base colour + normal map, Walk/Idle clips) for the few AI
// soldiers closest to the camera, each with its own AnimationMixer cross-fading Idle <-> Walk by speed.
// LOD1: the instanced vertex-animation crowd mesh (infantry-model.mjs) for everyone else. Stand-in: the primitive rig until
// either has loaded. Pool: 4 on phones / low tier, 8 elsewhere; hysteresis (in < 20 m, out > 25 m) so nobody pops back and
// forth. One draw per pooled soldier, materials shared per model × side (one program).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from '../vendor/meshopt/meshopt_decoder.mjs';   // meshoptimizer 1.3.0, MIT (client/vendor/meshopt/LICENSE.md)
const BASE = new URL('../assets/conquest/troops/', import.meta.url);
export const NEAR_IN = 20, NEAR_OUT = 25;
// two-bone arm IK so pooled soldiers hold their rifle: right hand on the grip, left hand on the fore-grip, elbows down and
// out. Bone length axis = the child's rest offset (rig-agnostic). Runs after the mixer, before render.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qr = new THREE.Quaternion();
function aimBone(bone, axisLocal, target) {
  bone.getWorldPosition(_a); bone.getWorldQuaternion(_q);
  _b.copy(axisLocal).applyQuaternion(_q).normalize(); _c.subVectors(target, _a).normalize();
  _qr.setFromUnitVectors(_b, _c); _q.premultiply(_qr);
  bone.parent.getWorldQuaternion(_qp); bone.quaternion.copy(_qp.invert().multiply(_q)); bone.updateMatrixWorld(true);
}
function armIK(arm, target, pole) {
  arm.up.getWorldPosition(_d); arm.fore.getWorldPosition(_e); const a = _d.distanceTo(_e); arm.hand.getWorldPosition(_a); const b = _e.distanceTo(_a);
  const S = _d.clone(), T = target, dir = _b.subVectors(T, S), dist = Math.min(dir.length(), (a + b) * .999); dir.normalize();
  const along = (a * a - b * b + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, a * a - along * along));
  const perp = _c.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = S.clone().addScaledVector(dir, along).addScaledVector(perp, h), hand = S.clone().addScaledVector(dir, dist);
  aimBone(arm.up, arm.upAxis, elbow); aimBone(arm.fore, arm.foreAxis, hand);
}
function arm(root, side) {
  const by = n => root.getObjectByName(n + '.' + side) || root.getObjectByName(n + side);   // GLTFLoader sanitises 'upperarm.R' to 'upperarmR'
  const up = by('upperarm'), fore = by('forearm'), hand = by('hand');
  if (!up || !fore || !hand) return null;
  return { up, fore, hand, upAxis: fore.position.clone().normalize(), foreAxis: hand.position.clone().normalize() };
}

export async function loadNearTroops(scene, { ids, lowTier = false, tint = {} } = {}) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), models = new Map();
  await Promise.all(ids.map(id => loader.loadAsync(new URL(id + '.glb', BASE).href).then(g => { models.set(id, g); }).catch(e => console.warn('troop', id, e.message))));
  if (!models.size) throw Error('no near troop models');
  const N = lowTier ? 4 : 8, mats = new Map(), slots = [];
  const matFor = (id, side, src) => { const k = id + side; if (!mats.has(k)) { const m = src.clone(); m.color = new THREE.Color(0xffffff).lerp(new THREE.Color(tint[side] || 0xffffff), .35); mats.set(k, m); } return mats.get(k); };
  for (let i = 0; i < N; i++) for (const [id, g] of models) {
    if (slots.filter(s => s.id === id).length >= N) continue;
    const root = SkeletonUtils.clone(g.scene); root.visible = false; root.name = 'cq_troop_' + id + '_' + i;
    let mesh = null; root.traverse(o => { if (o.isSkinnedMesh || o.isMesh) { mesh ||= o; o.frustumCulled = false; } });
    const mixer = new THREE.AnimationMixer(root), clip = n => g.animations.find(a => a.name === n) || g.animations[0];
    const walk = mixer.clipAction(clip('Walk')), idle = mixer.clipAction(clip('Idle'));
    walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
    scene.add(root); slots.push({ id, root, mesh, src: mesh?.material, mixer, walk, idle, unit: null, w: 0, side: null, armR: arm(root, 'R'), armL: arm(root, 'L') });
  }
  const want = new Set(), byUnit = new Map(), G1 = new THREE.Vector3(), G2 = new THREE.Vector3(), P1 = new THREE.Vector3();
  return {
    slots, pool: N,
    // assign the nearest AI soldiers (within NEAR_IN, kept until NEAR_OUT) to pooled full models; returns the set of unit
    // ids drawn here (the caller skips them in the instanced crowd). skinOf(u) = model id the crowd would use for u.
    update(units, cam, dt, skinOf, yOf, gripOf = null) {
      want.clear();
      const cand = [];
      for (const u of units) { const d = Math.hypot(u.x - cam.x, u.z - cam.z); if (d < (byUnit.has(u.id) ? NEAR_OUT : NEAR_IN)) cand.push([d, u]); }
      cand.sort((a, b) => a[0] - b[0]);
      for (const s of slots) if (s.unit && !cand.some(([, u]) => u === s.unit && models.has(skinOf(u)))) { byUnit.delete(s.unit.id); s.unit = null; s.root.visible = false; }
      for (const [, u] of cand) {
        if (want.size >= N) break;
        let s = byUnit.get(u.id); const id = models.has(skinOf(u)) ? skinOf(u) : [...models.keys()][0];
        if (!s) { s = slots.find(x => !x.unit && x.id === id) || slots.find(x => !x.unit); if (!s) continue; s.unit = u; byUnit.set(u.id, s); s.w = u.moving ? 1 : 0; }
        want.add(u.id);
        if (s.side !== u.side && s.mesh) { s.mesh.material = matFor(s.id, u.side, s.src); s.side = u.side; }
        s.root.visible = true; s.root.position.set(u.x, yOf(u.x, u.z), u.z); s.root.rotation.y = Math.PI - u.yaw;
        s.w += ((u.moving ? 1 : 0) - s.w) * (1 - Math.exp(-dt * 6));   // cross-fade Idle <-> Walk
        s.walk.setEffectiveWeight(s.w); s.idle.setEffectiveWeight(1 - s.w); s.walk.timeScale = .9 + s.w * .25;
        s.mixer.update(dt);
        if (gripOf && s.armR && s.armL && gripOf(u, G1, G2)) {   // hands onto the gun (grip + fore-grip, world space)
          s.root.updateMatrixWorld(true); const rx = Math.cos(u.yaw), rz = Math.sin(u.yaw);
          armIK(s.armR, G1, P1.set(rx * .6, -1, rz * .6)); armIK(s.armL, G2, P1.set(-rx * .6, -1, -rz * .6));
        }
      }
      for (const s of slots) if (s.unit && !want.has(s.unit.id)) { byUnit.delete(s.unit.id); s.unit = null; s.root.visible = false; }   // over the pool cap: back to the crowd
      return want;
    },
    hideAll() { for (const s of slots) { s.root.visible = false; s.unit = null; } byUnit.clear(); },
    stats: () => ({ pool: N, shown: slots.filter(s => s.root.visible).length, models: [...models.keys()] }),
  };
}
