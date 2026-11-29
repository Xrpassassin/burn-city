// Homefront refuge survivors: walking that matches the ground they cover (NPC walking part 2, Nov 29, 2026).
// Before: the Walk clip played at timeScale 1 whatever the survivor's speed (1.1-1.34 m/s), so the feet slid; every start
// called walkAction.reset() (the cycle popped back to frame 0); yaw was set to atan2(...) every frame and snapped to the
// post's facing on arrival. Now: the clip's own ground speed is measured once from its planted feet and the Walk plays at
// measured speed / clip speed; walk / work / idle weights crossfade without restarting any clip; turns are rate-limited.
// Transform/animation only: no mesh, material or draw change. ?gait=classic restores the old behaviour.
export const on = typeof location === 'undefined' || new URLSearchParams(location.search).get('gait') !== 'classic';
export const FADE = .25;   // seconds for a full walk <-> idle/work crossfade

export { clipSpeed } from './clip-ground-speed.mjs';

// Shortest-way turn toward `target`, eased and capped at `rate` rad/s (no per-frame snap, no spin the long way round).
export function easeYaw(cur, target, dt, rate = 7, k = 9) {
  const d = Math.atan2(Math.sin(target - cur), Math.cos(target - cur));
  const s = d * Math.min(1, dt * k), cap = rate * dt;
  return cur + Math.max(-cap, Math.min(cap, s));
}

// Per-frame animation state for a skinned survivor: crossfades Walk / Work / Idle (every action keeps playing from where it
// is, so nothing pops back to frame 0) and sets the Walk playback rate from the ground speed it really covered.
export function blendSurvivor(actor, dt, moving, working) {
  const o = actor.object, g = actor.gait || (actor.gait = { walk: 0, work: 0, idle: 1, x: o.position.x, z: o.position.z, v: 0 });
  let step = Math.hypot(o.position.x - g.x, o.position.z - g.z); g.x = o.position.x; g.z = o.position.z;
  if (step > 1) step = 0;   // a re-render / respawn jump is not walking
  if (dt > 0) g.v += (step / dt - g.v) * Math.min(1, dt * 10);
  const want = moving ? 'walk' : working && actor.workAction ? 'work' : 'idle', r = dt / FADE;
  for (const n of ['walk', 'work', 'idle']) g[n] = n === want ? Math.min(1, g[n] + r) : Math.max(0, g[n] - r);
  const sum = g.walk + g.work + g.idle || 1;
  for (const [n, a] of [['walk', actor.walkAction], ['work', actor.workAction], ['idle', actor.idleAction]]) if (a) { a.enabled = true; a.setEffectiveWeight(g[n] / sum); }
  if (actor.walkAction && actor.clipSpeed > 0) actor.walkAction.setEffectiveTimeScale(walkRate(g.v, actor.clipSpeed));
  return g;
}
// playback rate so one clip cycle covers what the body walks; slows (feet stay planted) as the survivor brakes
export function walkRate(v, clipV) { return Math.max(.3, Math.min(2, v / clipV)); }
