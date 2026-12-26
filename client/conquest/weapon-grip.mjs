import * as THREE from 'three';

// two-bone arm IK so pooled soldiers hold their rifle: right hand on the grip, left hand on the fore-grip, elbows down and
// out. Bone length axis = the child's rest offset (rig-agnostic). Runs after the mixer, before render.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qr = new THREE.Quaternion();
const _elbow = new THREE.Vector3(), _hand = new THREE.Vector3();
function aimBone(bone, axisLocal, target) {
  bone.getWorldPosition(_a); bone.getWorldQuaternion(_q);
  _b.copy(axisLocal).applyQuaternion(_q).normalize(); _c.subVectors(target, _a).normalize();
  _qr.setFromUnitVectors(_b, _c); _q.premultiply(_qr);
  bone.parent.getWorldQuaternion(_qp); bone.quaternion.copy(_qp.invert().multiply(_q)); bone.updateMatrixWorld(true);
}
export function armIK(arm, target, pole) {
  arm.up.getWorldPosition(_d); arm.fore.getWorldPosition(_e); const a = _d.distanceTo(_e); arm.hand.getWorldPosition(_a); const b = _e.distanceTo(_a);
  const S = _d, dir = _b.subVectors(target, S), full = dir.length(); if (full < 1e-5 || a < 1e-5 || b < 1e-5) return;
  const dist = Math.max(Math.abs(a - b) + 1e-5, Math.min(full, (a + b) * .999)); dir.divideScalar(full);
  const along = (a * a - b * b + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, a * a - along * along));
  const perp = _c.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = _elbow.copy(S).addScaledVector(dir, along).addScaledVector(perp, h), hand = _hand.copy(S).addScaledVector(dir, dist);
  aimBone(arm.up, arm.upAxis, elbow); aimBone(arm.fore, arm.foreAxis, hand);
}
export function arm(root, side) {
  const by = n => root.getObjectByName(n + '.' + side) || root.getObjectByName(n + side) || root.getObjectByName((n === 'forearm' ? 'lowerarm' : n) + '_' + side.toLowerCase());   // GLTFLoader sanitises 'upperarm.R' to 'upperarmR'
  const up = by('upperarm'), fore = by('forearm'), hand = by('hand');
  if (!up || !fore || !hand) return null;
  return { up, fore, hand, upAxis: fore.position.clone().normalize(), foreAxis: hand.position.clone().normalize() };
}

// Cache bones per loaded avatar. Restore each animation pose before its mixer advances.
export function createPlayerWeaponGrip() {
  let handle, right, left;
  const saved = new Map(), pole = new THREE.Vector3();
  return {
    restore() { for (const [bone, quat] of saved) bone.quaternion.copy(quat); },
    apply(root, avatar, yaw, grip, support) {
      if (avatar !== handle) {
        handle = avatar; right = arm(root, 'R'); left = arm(root, 'L'); saved.clear();
        for (const a of [right, left]) if (a) for (const bone of [a.up, a.fore]) saved.set(bone, bone.quaternion.clone());
      }
      if (!right && !left) return false;
      root.updateMatrixWorld(true);
      for (const [bone, quat] of saved) quat.copy(bone.quaternion);
      const x = Math.cos(yaw) * .6, z = Math.sin(yaw) * .6;
      if (right) armIK(right, grip, pole.set(x, -1, z));
      if (left) armIK(left, support, pole.set(-x, -1, -z));
      return true;
    }
  };
}
