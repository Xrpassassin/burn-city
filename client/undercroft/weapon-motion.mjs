// Presentation only. Does not own attack windows, hit checks or inventory.
const unit = x => Math.min(1, Math.max(0, x));

export function easeMotion(x) {
  const t = unit(x);
  return t * t * (3 - 2 * t);
}

export function approachMotion(value, target, dt, rate) {
  return target + (value - target) * Math.exp(-Math.max(0, dt) * rate);
}

// Transfer the *current* pose weights, including interrupted fades. A one-shot
// can be clamped or detached from gameplay without leaving a pinned body pose.
export class PoseBlend {
  constructor() {
    this.active = new Map();
    this.current = null;
    this.age = 0;
    this.duration = 0;
  }
  play(action, duration) {
    if (this.active.size === 0 || !(duration > 0)) {
      for (const prev of this.active.keys()) if (prev !== action) prev.stop();
      this.active.clear();
      action.setEffectiveWeight(1);
      this.active.set(action, 1);
      this.duration = 0;
    } else {
      if (!this.active.has(action)) action.setEffectiveWeight(0);
      this.active.set(action, action.getEffectiveWeight());
      for (const other of this.active.keys()) if (other !== action) this.active.set(other, other.getEffectiveWeight());
      this.age = 0;
      this.duration = duration;
    }
    this.current = action;
  }
  update(dt) {
    if (!this.duration) return;
    this.age += Math.max(0, dt);
    const t = easeMotion(this.age / this.duration);
    for (const [action, start] of this.active) {
      if (t === 1 && action !== this.current) {
        action.stop();
        this.active.delete(action);
      } else {
        action.setEffectiveWeight(start + ((action === this.current ? 1 : 0) - start) * t);
      }
    }
    if (t === 1) this.duration = 0;
  }
}

export function carryBlend(aim) {
  return 1 - easeMotion(aim / .4);
}

export function gripTarget(clip) {
  // Free the off-hand for unarmed actions; blend back to held gear afterwards.
  return /^(?:Spell|Interact|PickUp|Use_Item|Cheer|Taunt|Death|Dodge)/.test(clip || '') ? 0 : 1;
}
