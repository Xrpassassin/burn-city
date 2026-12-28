// INFAMOUS crowd reaction (pure, node-tested). Anywhere in the city, citizens back away from
// wanted players, scatter from gunfire / blasts and give patrol cruisers room. Threats come from
// the shared room state (roster, broadcast shots and blasts), so every client's crowd reacts to
// the same events. Visual only: no server authority, no damage.
export const CROWD = Object.freeze({
  wanted: 7,        // back away from a wanted player within this radius (m)
  shot: 26,         // scatter from shots fired within this radius
  shotMs: 7000,
  blast: 32, blastMs: 9000,
  cruiser: 6,
  run: 3,           // how far ahead the flee target sits (m); stays under citizens-motion's 3.5 m snap
  max: 24,          // most threats considered at once
});
export function threat(kind, x, z, now, extra = {}) {
  const r = CROWD[kind] ?? CROWD.wanted, ms = kind === 'shot' ? CROWD.shotMs : kind === 'blast' ? CROWD.blastMs : 0;
  return { kind, x, z, r, until: ms ? now + ms : Infinity, ...extra };
}
// Drop expired threats in place and keep the newest `max`.
export function prune(list, now) {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].until <= now) list.splice(i, 1);
  if (list.length > CROWD.max) list.splice(0, list.length - CROWD.max);
  return list;
}
// Where a citizen at (x,z) should head instead of their own target, or null when calm.
// Strongest (closest relative to radius) threat wins; out-of-range ones are ignored.
export function fleeTarget(x, z, threats, now, out = {}) {
  let best = null, bestK = 1;
  for (const t of threats) {
    if (t.until <= now) continue;
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz), k = d / t.r;
    if (k < bestK) { bestK = k; best = t; out.dx = dx; out.dz = dz; out.d = d; }
  }
  if (!best) return null;
  const d = out.d || 1e-3, ux = d > 1e-3 ? out.dx / d : 1, uz = d > 1e-3 ? out.dz / d : 0;
  out.x = x + ux * CROWD.run; out.z = z + uz * CROWD.run; out.yaw = Math.atan2(ux, uz); out.kind = best.kind; out.panic = 1 - bestK;
  return out;
}
