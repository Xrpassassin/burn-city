import { moonwalkPose } from './emote-core.mjs';
import { Quaternion, Vector3 } from 'three';

export function folkClip(state, speed, seated) {
  if (seated || state === 'Sit') return ['2H_Melee_Idle', 0];
  if (state === 'Climb') return ['Walking_A', 3];
  if (!['Walk', 'Run', 'Sprint'].includes(state) || (Number.isFinite(speed) && speed < .18)) return ['Idle', 0];
  if (state === 'Walk' || (Number.isFinite(speed) && speed < 2.5)) return ['Walking_A', 2.6];
  return state === 'Sprint' || speed >= 7 ? ['Sprint_Loop', 7] : ['Running_A', 4.4];
}

// The RPG library has no jump or swinging clip. Layer a braced pose over its idle
// animation and steer the actual skinned arm with the same IK used by the RPG.
export function createFolkMotion(hero) {
  const bones = hero.bones, saved = new Map();
  const parent = new Quaternion(), delta = new Quaternion(), model = new Quaternion();
  const modelX = new Vector3(), axis = new Vector3(), shoulder = new Vector3(), elbow = new Vector3();
  const direction = new Vector3(), thumb = new Vector3(), target = new Vector3(), palmRotation = new Quaternion();
  const scale = new Vector3();
  const active = { anchor: new Vector3(), hand: 'r', weight: 0 };
  let airBlend = 0, swingBlend = 0, climbBlend = 0;

  function remember(bone) {
    if (bone && !saved.has(bone)) saved.set(bone, bone.quaternion.clone());
  }
  function twist(name, angle) {
    const bone = bones[name];
    if (!bone || Math.abs(angle) < .001) return;
    remember(bone);
    bone.parent.getWorldQuaternion(parent).invert();
    axis.copy(modelX).applyQuaternion(parent);
    bone.quaternion.premultiply(delta.setFromAxisAngle(axis, angle));
  }
  const ease = (value, on, dt) => value + (Number(on) - value) * (1 - Math.exp(-dt * 14));
  return {
    restore() {
      for (const [bone, pose] of saved) bone.quaternion.copy(pose);
      saved.clear();
    },
    body(state, dt, verticalSpeed = 0) {
      if (state === 'Moonwalk') {
        hero.model.getWorldQuaternion(model);
        modelX.set(1, 0, 0).applyQuaternion(model);
        const pose = moonwalkPose(hero.t);
        twist('thigh_l', pose.left); twist('thigh_r', pose.right);
        twist('calf_l', -.08 - pose.leftHeel); twist('calf_r', -.08 - pose.rightHeel);
        twist('foot_l', pose.leftHeel); twist('foot_r', pose.rightHeel);
        return;
      }
      const air = state === 'Air' || state === 'Jump';
      airBlend = ease(airBlend, air, dt);
      swingBlend = ease(swingBlend, state === 'Swing', dt);
      climbBlend = ease(climbBlend, state === 'Climb', dt);
      const airborne = Math.max(airBlend, swingBlend);
      if (airborne < .001 && climbBlend < .001) return;
      hero.model.getWorldQuaternion(model);
      modelX.set(1, 0, 0).applyQuaternion(model);
      const tuck = Math.max(0, Math.min(1, ((Number.isFinite(verticalSpeed) ? verticalSpeed : 0) + 4) / 12));
      twist('spine_02', -.16 * swingBlend);
      for (const [side, sign] of [['l', -1], ['r', 1]]) {
        twist('thigh_' + side, -(.24 + tuck * .23 + swingBlend * (.12 + sign * .16)) * airborne);
        twist('calf_' + side, (.4 + tuck * .37 + swingBlend * .16) * airborne);
        const stroke = Math.sin(hero.t * 10) * sign * .45;
        twist('upperarm_' + side, -.51 * airborne + (-2.2 + stroke) * climbBlend);
        twist('lowerarm_' + side, -.22 * airborne + (.45 - stroke * .3) * climbBlend);
      }
    },
    grip(anchor, hand, out, dt) {
      if (anchor) {
        active.anchor.copy(anchor);
        active.hand = hand === 1 ? 'r' : 'l';
        active.weight = 1;
      } else {
        active.weight = ease(active.weight, false, dt);
      }
      const side = active.hand;
      if (active.weight < .01) return false;
      const upper = bones['upperarm_' + side], lower = bones['lowerarm_' + side], wrist = bones['hand_' + side];
      if (!upper || !lower || !wrist) return false;
      upper.getWorldPosition(shoulder);
      direction.copy(active.anchor).sub(shoulder).normalize();
      if (direction.lengthSq() < .5) return false;
      hero.model.getWorldQuaternion(model);
      thumb.set(side === 'r' ? 1 : -1, 0, 0).applyQuaternion(model);
      thumb.addScaledVector(direction, -thumb.dot(direction));
      if (thumb.lengthSq() < .01) thumb.set(0, 1, 0).cross(direction);
      thumb.normalize();
      lower.getWorldPosition(elbow);
      wrist.getWorldPosition(target);
      const reach = shoulder.distanceTo(elbow) + elbow.distanceTo(target);
      target.copy(shoulder).addScaledVector(direction, reach * .91);
      for (const bone of [upper, lower, wrist]) remember(bone);
      hero.grip(side, target, thumb, direction, active.weight);
      if (!anchor) return false;
      const palmScale = hero.root.getWorldScale(scale).x * hero.model.scale.x;
      wrist.getWorldQuaternion(palmRotation);
      out.set(side === 'l' ? .03 : -.03, .085, .015).multiplyScalar(palmScale).applyQuaternion(palmRotation);
      wrist.getWorldPosition(target);
      out.add(target);
      return true;
    }
  };
}
