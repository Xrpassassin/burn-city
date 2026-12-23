// Cosmetic only. Reads resolved gameplay timers; never updates input, camera, ammo, or hit logic.
const clamp = n => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const smooth = n => (n = clamp(n), n * n * (3 - 2 * n));
const pulse = (n, start, end) => Math.sin(clamp((n - start) / (end - start)) * Math.PI) ** 2;
export function blendVisual(from, to, dt, hz) {
  return to + (from - to) * Math.exp(-Math.max(0, Number.isFinite(dt) ? dt : 0) * hz);
}
export function stepRecharge(out, reload, duration, compact, dt) {
  const r = reload > 0 && duration > 0 ? 1 - clamp(reload / duration) : 0;
  const load = reload > 0 ? smooth(r / .25) * smooth((1 - r) / .34) : 0;
  const settle = reload > 0 ? pulse(r, .5, .86) * (compact ? .65 : 1) : 0;
  out.load = blendVisual(out.load || 0, load, dt, 22);
  out.settle = blendVisual(out.settle || 0, settle, dt, 22);
}
export function actionMotion({ swapAge, move, phase, ads, shotAge, recovery, recharge }, out) {
  out.load = recharge?.load || 0;
  out.settle = recharge?.settle || 0;
  out.raise = 1 - smooth(swapAge / .32);
  const gait = clamp(move) * (1 - clamp(ads) * .84);
  out.sway = Math.sin(phase) * gait;
  out.bob = Math.cos(phase * 2) * gait;
  const age = Math.max(0, Number.isFinite(shotAge) ? shotAge : Infinity);
  out.kick = recovery > 0 && age < recovery * 4 ? Math.exp(-age / recovery) : 0;
  return out;
}

// Map the presentation sample to a camera-relative prop; never move the camera.
export function poseHeldProp(prop, camera, origin, scratch, p, fx, ads, compact, jab = 0) {
  scratch.set(.17 * (1 - ads) + p.sway * .022 + jab * .06,
    -.19 + .06 * ads - p.load * .09 - p.raise * .13 + p.bob * .009,
    -.42 + fx.kick * p.kick * .52 + .06 * ads + p.load * .045 - jab * .14);
  prop.position.copy(scratch.applyQuaternion(camera.quaternion).add(camera.position));
  if (origin) prop.position.sub(origin);
  prop.quaternion.copy(camera.quaternion);
  prop.rotateX(fx.lift * p.kick * .66 + p.load * .45 + p.raise * .5 + jab * .27 - p.bob * .018);
  prop.rotateZ(p.load * (compact ? .24 : -.16) + p.settle * .1 + p.sway * .026);
}
