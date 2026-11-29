// Arena Zombies walking (NPC walking part 3, Nov 29, 2026). VISUAL ONLY: reads the display copies fx.js hands the
// renderers (position, yaw, speed from the server snapshot) and never writes them; movement, hitboxes, damage, spawns
// and ranked/daily rules stay server-authoritative. ?gait=classic restores the old look.
// Before: animated rigs restarted every clip at frame 0 (a wave spawned together walked in lockstep), played at
// speed / 1.4 or 3.5 (assumed strides, clamped .45-1.65: sliding outside it), snapped yaw to the snapshot each frame;
// the far instanced LOD was one frozen idle pose gliding along.
import { stableZombieHash } from './zombie-model-selection.mjs';
export const on = typeof location === 'undefined' || new URLSearchParams(location.search).get('gait') !== 'classic';
const TAU = Math.PI * 2;
// shortest-way turn toward the snapshot yaw, eased and capped (rad/s); the hitbox keeps the server yaw
export function easeYaw(cur, target, dt, rate = 9, k = 14) {
  const d = Math.atan2(Math.sin(target - cur), Math.cos(target - cur)), s = d * Math.min(1, dt * k), cap = rate * dt;
  return cur + Math.max(-cap, Math.min(cap, s));
}
const h32 = id => { let h = (typeof id === 'number' ? id : stableZombieHash(String(id))) >>> 0; h = Math.imul(h ^ h >>> 16, 0x45d9f3b); h = Math.imul(h ^ h >>> 16, 0x45d9f3b); return (h ^ h >>> 16) >>> 0; };
// each zombie's own place in the cycle (0..1) and a small cadence jitter (±6 %) so a wave never moves as one
export const startPhase = id => (h32(id) % 10007) / 10007;
export const rateJitter = id => 1 + ((h32(id) >>> 12) % 1001 / 1000 - .5) * .12;
// clip playback rate from ground speed: measured clip speed when the rig has readable feet, else the old assumed strides
export function walkRate(speed, clipV, id, running) {
  const base = clipV > .2 && clipV < 8 ? speed / clipV : speed / (running ? 3.5 : 1.4);
  return Math.max(.3, Math.min(2.2, base * rateJitter(id)));
}
// When a looping clip takes over from another loop, keep the cycle position (feet stay where they are); the first
// clip of a new zombie starts at its own phase.
export function loopStartTime(prev, clip, id) {
  const u = prev && prev.loop !== 2200 && prev.getClip().duration > 0 ? (prev.time / prev.getClip().duration) % 1 : startPhase(id);
  return u * clip.duration;
}

// Far instanced LOD gait: a whole-body bob, side-to-side weight shift and forward lean driven by distance moved, per
// instance in its matrix (no shader, no new program, no extra draw). Stride per cycle ≈ 1.3 m × scale (walker),
// 2.0 m × scale for runners. Returns { bob (m), roll, pitch } for this frame.
const far = new Map(); let farFrame = 0;
export function farGait(z, dt, scale, running) {
  let s = far.get(z.id);
  if (!s) { s = { x: z.x || 0, z: z.z || 0, ph: startPhase(z.id) * TAU, v: 0, env: 0, f: 0 }; far.set(z.id, s); }
  let step = Math.hypot((z.x || 0) - s.x, (z.z || 0) - s.z); s.x = z.x || 0; s.z = z.z || 0;
  if (step > 3) step = 0;   // a respawn / re-entry is not a stride
  if (dt > 0) s.v += (step / dt - s.v) * Math.min(1, dt * 6);
  s.env += ((s.v > .15 ? 1 : 0) - s.env) * Math.min(1, dt * 5); s.f = farFrame;
  s.ph += TAU * step / ((running ? 2 : 1.3) * Math.max(.3, scale));
  const sn = Math.sin(s.ph), c2 = Math.cos(2 * s.ph);
  return { bob: .028 * scale * s.env * (.5 - .5 * c2), roll: .07 * s.env * sn, pitch: (running ? .14 : .07) * s.env * Math.min(1, s.v / 1.4) };
}
// call once per LOD update after the loop: forget zombies not seen for a while
export function farSweep() { farFrame++; if (farFrame % 120) return; for (const [id, s] of far) if (farFrame - s.f > 120) far.delete(id); }
export const farState = far;
