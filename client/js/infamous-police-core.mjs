// INFAMOUS police cruisers (pure rules, node-tested). The runtime (infamous-police.mjs) renders
// them with the city's own police-car model and routes them on the city events road graph.
// Cosmetic: the server owns heat, sight and damage; every client derives the same chase from the
// shared pursuit state (heat, seen / evading / lost, last-seen point) it already receives.
export const POLICE = Object.freeze({
  // Cruisers per wanted player by heat (index 0 unused).
  perHeat: Object.freeze([0, 2, 3, 4]),
  // Total cruisers drawn at once (3 draws each: body + 2 light bars).
  cap: Object.freeze({ low: 3, medium: 4, high: 6 }),
  speed: Object.freeze([0, 15, 18, 22]),   // m/s on the way in
  approach: 6,                             // m/s for the last stretch
  slowWithin: 22,                          // m before the path end where they slow down
  spawnMin: 75, spawnMax: 150,             // distance from the target when a cruiser appears
  spawnCamMin: 55,                         // never appear closer than this to the camera
  rerouteMs: 2500, rerouteMove: 14,        // re-plan when the target moved this far
  leaveMs: 25000,                          // give up leaving after this and vanish out of view
  viewCull: 210,                           // farther than this from the camera: hidden
});
export const tierCap = tier => POLICE.cap[tier] ?? POLICE.cap.medium;
// How many cruisers a pursuit wants. ev: 0 seen, 1 evading (they search the last-seen point), 2 lost.
export function wantedCruisers(heat, ev) {
  if (!heat || ev === 2) return 0;
  return POLICE.perHeat[Math.max(1, Math.min(3, heat | 0))];
}
// Where the patrol drives: the player while seen, the last-seen point while evading.
export function chaseTarget(pos, ev, seen) {
  if (ev === 1 && seen && Number.isFinite(seen.x) && Number.isFinite(seen.z)) return { x: seen.x, z: seen.z };
  return pos ? { x: pos.x, z: pos.z } : null;
}
// Share the global cap between pursuits, nearest to the camera first (local player first).
export function allocate(pursuits, cap) {
  const order = [...pursuits].sort((a, b) => (b.local ? 1 : 0) - (a.local ? 1 : 0) || a.camDist - b.camDist);
  let left = cap; const out = new Map();
  for (const p of order) { const n = Math.max(0, Math.min(left, p.want)); out.set(p.id, n); left -= n; }
  return out;
}
// Pick a spawn node: far enough from the target and camera, and preferably out of view.
// nodes: [{x,z}], inView(x,z) -> bool. Returns the node index or -1.
export function pickSpawn(nodes, target, cam, inView, rnd = Math.random, taken = []) {
  let best = -1, bestScore = -Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], d = Math.hypot(n.x - target.x, n.z - target.z);
    if (d < POLICE.spawnMin || d > POLICE.spawnMax) continue;
    const dc = Math.hypot(n.x - cam.x, n.z - cam.z);
    if (dc < POLICE.spawnCamMin) continue;
    if (taken.some(t => Math.hypot(t.x - n.x, t.z - n.z) < 18)) continue;
    const visible = inView(n.x, n.z);
    if (visible && dc < 140) continue; // no pop-in in plain sight
    const score = (visible ? 0 : 100) - Math.abs(d - 100) * .4 + rnd() * 20;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}
// Advance along a polyline path. c: {x,z,yaw,path,i,speed}. Returns true at the end.
export function followPath(c, dt, maxSpeed) {
  if (!c.path || c.i >= c.path.length - 1) { c.speed = 0; return true; }
  const end = c.path[c.path.length - 1], left = remaining(c);
  const want = left < POLICE.slowWithin ? Math.max(1.5, Math.min(maxSpeed, POLICE.approach + (left - 4) * .6)) : maxSpeed;
  c.speed += Math.max(-14 * dt, Math.min(9 * dt, want - c.speed));
  let move = Math.max(0, c.speed) * dt;
  while (move > 0 && c.i < c.path.length - 1) {
    const b = c.path[c.i + 1], dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz);
    if (d <= move) { c.x = b.x; c.z = b.z; c.i++; move -= d; }
    else { c.x += dx / d * move; c.z += dz / d * move; move = 0; }
    if (d > .05) { let dy = Math.atan2(dx, dz) - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * Math.min(1, dt * 7); }
  }
  if (c.i >= c.path.length - 1) { c.x = end.x; c.z = end.z; c.speed = 0; return true; }
  return false;
}
export function remaining(c) {
  if (!c.path) return 0;
  let L = 0, px = c.x, pz = c.z;
  for (let k = c.i + 1; k < c.path.length; k++) { const p = c.path[k]; L += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; if (L > 60) break; }
  return L;
}
// Queue behind a cruiser that already pulled up: a car still driving in parks when another parked
// cruiser sits within `gap` metres ahead of it (so a pursuit's cars line up instead of stacking).
// A big frame step can carry it past that point, so it is also backed off to `gap` (or pushed out
// of an overlap). Returns true when the car should park here.
export function blockedAhead(c, others, gap = 6.5) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  for (const o of others) {
    if (o === c || o.state !== 'park') continue;
    const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz), ahead = dx * fx + dz * fz;
    if (d >= gap || ahead <= 0 && d >= 2.6) continue;
    if (ahead > 0) { const back = gap - d; c.x -= fx * back; c.z -= fz * back; }
    else { const k = d > 1e-3 ? (gap - d) / d : 0; c.x -= dx * k || fx * gap; c.z -= dz * k || fz * gap; }
    return true;
  }
  return false;
}
// Stop short of the target: trim the path's tail so the cruiser parks `gap` metres away.
export function trimTail(path, target, gap = 7) {
  if (!path || path.length < 2) return path;
  const out = [...path];
  while (out.length > 2) {
    const last = out[out.length - 1];
    if (Math.hypot(last.x - target.x, last.z - target.z) >= gap) break;
    out.pop();
  }
  return out;
}
