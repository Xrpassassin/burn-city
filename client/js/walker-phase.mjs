// Distance-driven cycle phase for the shared primitive walker rig (walker.js poseWalker's `ph`), NPC walking part 4,
// Nov 29, 2026. The mounted player bodies (reaper / Gas Mask Guy) already step by measured speed inside poseWalker;
// `ph` drives only the primitive parts (legs, arms, torso sway) that show while a model file is missing, and the old
// NFT character rig. Those advanced with wall time (t*9, now*0.012, dt*9) whatever the speed, so feet skated. Now one
// cycle = the ground a swing of ±0.7·amp rad on ~0.85 m legs covers (two steps), capped at 3.2 Hz. ?gait=classic: old.
export const on = typeof location === 'undefined' || new URLSearchParams(location.search).get('gait') !== 'classic';
export const LEG = .85, SWING = .7, MAX_HZ = 3.2, TAU = Math.PI * 2;
// metres (walker units × scale) one full cycle carries the body at swing amplitude `amp`
export function cycleLength(amp = 1, scale = 1) { return 4 * LEG * Math.sin(SWING * Math.max(.3, Math.min(1, amp))) * Math.max(.05, scale); }
// advance a phase holder `s` (any object; keeps s.ph) by a step of ground covered; teleports (> 3 m) don't count
export function advance(s, step, dt, amp = 1, scale = 1) {
  if (!Number.isFinite(s.ph)) s.ph = 0;
  if (!(step >= 0) || step > 3) step = 0;
  s.ph += Math.min(TAU * step / cycleLength(amp, scale), Math.max(0, dt) * TAU * MAX_HZ);
  return s.ph;
}
// same, reading the ground covered from an object's world matrix between calls (for anim(t, ...) callbacks that get no
// speed): uses the matrix the last render left, so it lags one frame, which is invisible at walking speed. Each body
// starts at its own phase (from obj.id) so a crowd never steps in lockstep. amp 0 = not moving (no steps). When the
// moving flag is on but no ground was covered (previews, a body walking on the spot), it steps in place at the old
// wall-time rate (IN_PLACE rad/s) so the animation keeps going.
export const IN_PLACE = 9;
export function startPhase(id) { const n = Number.isFinite(+id) ? +id : String(id ?? '').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7); return .35 + (((Math.abs(n) + 1) * .6180339887) % 1) * (TAU - .7); }
export function trackPhase(obj, t, amp = 1) {
  const u = obj.userData || (obj.userData = {}), e = obj.matrixWorld?.elements;
  if (!u.gaitTrack) u.gaitTrack = { x: e ? e[12] : 0, z: e ? e[14] : 0, t, ph: startPhase(obj.id) };
  const s = u.gaitTrack; if (!e) return (u.gaitPh = s.ph);
  const dt = Number.isFinite(t) && Number.isFinite(s.t) ? t - s.t : 0, step = Math.hypot(e[12] - s.x, e[14] - s.z);
  s.x = e[12]; s.z = e[14]; if (Number.isFinite(t)) s.t = t;
  const scale = Math.hypot(e[0], e[1], e[2]) || 1;
  if (dt > 0 && dt < .5 && amp > 0) { if (step < 1e-6) s.ph += dt * IN_PLACE; else advance(s, step, dt, amp, scale); }
  return (u.gaitPh = s.ph);
}
