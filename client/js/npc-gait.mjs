// Procedural gait for rigid (single-mesh) NPC bodies whose legs are merged into one geometry, e.g. the City events'
// responders, suspects and street-show fans (events.js). The mesh is never touched: only the object's transform.
//  * speed eases in and out (no instant start or stop) and the heading turns at a limited rate, with a short pivot
//    on the spot for big turns instead of a snap;
//  * the body bobs twice per stride (once per footfall) and rolls toward the stance foot, driven by distance covered,
//    so the cadence follows the real ground speed (a slow shuffle bobs slowly, a jog quickly);
//  * a small forward lean while moving, a lean into turns, and an idle breathing sway with each person's own phase,
//    so a group never moves in lockstep.
// Pure (no three.js / DOM); tested in npc-gait.test.mjs.
const TAU = Math.PI * 2;
const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const GAIT = {
  accel: 2.6, decel: 4.0,      // m/s²
  turn: 5.0, pivot: 1.6,       // rad/s heading rate; errors above `pivot` rad turn first, then walk
  stride: 1.25,                // m per full cycle (two steps) at 1.4 m/s; shorter when slower
  bob: .045, roll: .035, lean: .07, turnLean: .05, breathe: .012,
  arrive: .08,                 // m
};
// Stride length grows with speed like a person's (shorter steps when slow): s = stride * sqrt(v / 1.4), clamped.
export const strideAt = (v, M = GAIT) => M.stride * Math.min(1.25, Math.max(.55, Math.sqrt(Math.max(v, 0) / 1.4)));

export function makeGait(seed = Math.random()) {
  return { v: 0, yaw: null, yawRate: 0, ph: seed % 1, idle: seed * 7.3, lean: 0 };
}

// Move `g` toward (tx,tz) from (x,z) at up to `maxSpeed`. Returns the new pose { x, z, y, yaw, pitch, roll, arrived }.
export function stepGait(g, x, z, tx, tz, maxSpeed, dt, M = GAIT) {
  const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz);
  if (g.yaw === null) g.yaw = d > 1e-3 ? Math.atan2(dx, dz) : 0;
  const arrived = d <= M.arrive;
  let want = arrived ? 0 : Math.min(maxSpeed, Math.sqrt(2 * M.decel * Math.max(0, d - M.arrive * .5)));   // brake to stop on the spot
  const err = arrived ? 0 : wrap(Math.atan2(dx, dz) - g.yaw);
  if (Math.abs(err) > M.pivot) want = 0; else want *= Math.max(0, Math.cos(err));
  const prev = g.yaw; g.yaw = wrap(g.yaw + Math.max(-M.turn * dt, Math.min(M.turn * dt, err)));
  g.yawRate += (wrap(g.yaw - prev) / Math.max(dt, 1e-3) - g.yawRate) * (1 - Math.exp(-10 * dt));
  g.v = want > g.v ? Math.min(want, g.v + M.accel * dt) : Math.max(want, g.v - M.decel * dt);
  const step = Math.min(d, g.v * dt);
  const nx = d > 1e-6 ? x + Math.sin(g.yaw) * step : x, nz = d > 1e-6 ? z + Math.cos(g.yaw) * step : z;
  // pivoting on the spot still steps the feet a little
  g.ph = (g.ph + step / strideAt(g.v, M) + (g.v < .2 ? Math.abs(wrap(g.yaw - prev)) * .08 : 0)) % 1;
  g.idle += dt;
  const w = Math.min(1, g.v / .8), s = Math.sin(g.ph * TAU);
  g.lean += (Math.max(-.12, Math.min(.12, -g.yawRate * g.v * M.turnLean)) - g.lean) * (1 - Math.exp(-6 * dt));
  return {
    x: nx, z: nz, arrived: arrived && g.v < .05, yaw: g.yaw,
    y: Math.abs(s) * M.bob * w,                                            // two bobs per cycle
    roll: s * M.roll * w + g.lean + Math.sin(g.idle * 1.7) * M.breathe * (1 - w) * .6,
    pitch: M.lean * w * Math.min(1, g.v / 1.4) + Math.sin(g.idle * 1.9 + 1.3) * M.breathe * (1 - w),
  };
}
