// Other pilots' ship motion between 5 Hz snapshots (Dec 26 2026 smoothness pass). Before: an exponential approach to the
// LATEST snapshot (k = 1 - e^(-6 dt)), so a ship flying 250 m/s was drawn ~40 m behind where it was, and every late or
// bunched snapshot (phone radio, server event-loop jitter) showed up as a visible hitch. Now: each snapshot also yields a
// velocity (from the previous one, clamped), the drawn pose is extrapolated along it for up to MAX_LEAD s, and a soft
// spring (k = 1 - e^(-CATCH dt)) closes the remaining error, so straight flight is smooth and turns converge in ~0.2 s.
// Teleports (jumps, respawns: > SNAP_M) snap. ?peersmooth=0 (or `classic` true) = the old approach.
export const PEER_SMOOTH_ON = (() => { try { return new URLSearchParams(globalThis.location?.search || '').get('peersmooth') !== '0'; } catch { return true; } })();
export const MAX_LEAD = .35, CATCH = 3, MAX_SPEED = 2500, MIN_DT = .08, MAX_DT = .6;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// a new snapshot target t = {x,y,z,yaw,pitch} for q at time now (seconds)
export const SNAP_S = .2;   // server snapshot cadence (server/space-mmo.js SNAP_HZ 5)
export function ingest(q, t, now) {
  const prev = q.tgt;
  // samples are SNAP_S apart on the server even when the radio bunches them: velocity uses that spacing, and the sample's
  // own time is estimated on a steady clock (re-synced when an arrival is far off it) instead of its jittery arrival time
  const est = q.tAt == null ? now : q.tAt + SNAP_S;
  q.tAt = Math.abs(now - est) > .3 ? now : Math.min(now, est);
  if (prev) {
    let vx = (t.x - prev.x) / SNAP_S, vy = (t.y - prev.y) / SNAP_S, vz = (t.z - prev.z) / SNAP_S;
    if (Math.hypot(vx, vy, vz) > MAX_SPEED) { vx = vy = vz = 0; }   // a jump, not flight
    const o = q.vel, b = o ? .35 : 1;   // light blend: one odd sample can't kick the ship
    q.vel = { x: (o?.x || 0) * (1 - b) + vx * b, y: (o?.y || 0) * (1 - b) + vy * b, z: (o?.z || 0) * (1 - b) + vz * b, yaw: wrap(t.yaw - prev.yaw) / SNAP_S, pitch: (t.pitch - prev.pitch) / SNAP_S };
  } else q.vel = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  q.tgt = t;
}
// move q.cur toward the extrapolated target; snapM = distance that counts as a teleport
export function advance(q, dt, now, { snapM = 1500, classic = !PEER_SMOOTH_ON, catchK = CATCH } = {}) {
  const t = q.tgt, cu = q.cur; if (!t) return;
  if (Math.hypot(t.x - cu.x, t.y - cu.y, t.z - cu.z) > snapM) Object.assign(cu, t);
  if (classic || !q.vel) {
    const k = 1 - Math.exp(-dt * 6);
    cu.x += (t.x - cu.x) * k; cu.y += (t.y - cu.y) * k; cu.z += (t.z - cu.z) * k; cu.yaw += wrap(t.yaw - cu.yaw) * k; cu.pitch += (t.pitch - cu.pitch) * k; return;
  }
  const lead = Math.min(MAX_LEAD, Math.max(0, now - q.tAt)), v = q.vel;
  const px = t.x + v.x * lead, py = t.y + v.y * lead, pz = t.z + v.z * lead, pyaw = t.yaw + v.yaw * lead, pp = t.pitch + v.pitch * lead;
  // move with the ship's own velocity, then spring out the error (no lag on straight flight)
  if (now - q.tAt < MAX_LEAD) { cu.x += v.x * dt; cu.y += v.y * dt; cu.z += v.z * dt; }
  const k = 1 - Math.exp(-dt * catchK);
  cu.x += (px - cu.x) * k; cu.y += (py - cu.y) * k; cu.z += (pz - cu.z) * k;
  cu.yaw += wrap(pyaw - cu.yaw) * Math.min(1, k * 1.2); cu.pitch += (pp - cu.pitch) * Math.min(1, k * 1.2);
}
