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

// Existing local named civilians may visibly flinch at an actual nearby
// finite incident presentation. Their movement, schedule, local memory and
// targets remain completely untouched. Shared/faction/beach actors retain
// their existing owners; chat and ordinary wanted proximity are excluded.
export function namedCivilianEligible(a) {
  return (a?.named?.id === 'maya' || a?.named?.id === 'skye') &&
    !a.named.faction && !a.authorityBound && !a.sharedResidentMissing &&
    !a.beach && !a.hidden && !a.ko && !a.scuffling;
}
export function namedCivilianCue(a, threats, now, interrupted = false) {
  if (interrupted || !namedCivilianEligible(a) || !Number.isFinite(now)) return null;
  let kind = null, panic = 0;
  for (const t of threats || []) {
    if ((t.kind !== 'shot' && t.kind !== 'blast') || ![t.x,t.z,t.r,t.until].every(Number.isFinite) ||
        t.r <= 0 || t.r > CROWD[t.kind] || t.until <= now) continue;
    const k = 1 - Math.hypot(a.x-t.x,a.z-t.z)/t.r;
    if (k > panic) { kind = t.kind; panic = k; }
  }
  return kind ? { kind, panic, gestureOnly:true } : null;
}

// Cosmetic panic posture, never a movement target. The same small root angle
// is applied to near and distant people; only nearby rigs add arm/head beats.
// A burst reacts once per continuous episode (ordinary wanted proximity and
// cruisers just make a citizen hurry). Movement/authority are unchanged.
const burstKind = k => k === 'shot' || k === 'blast' || k === 'carjack' || k === 'assault';
const clamp01 = n => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
const blend = (from, target, rate, dt) => from + (target - from) * (1 - Math.exp(-rate * dt));
export function clearCrowdPanicPose(a) { delete a.crowdPanicPose; }
export function stepCrowdPanicPose(a, fleeing, dt) {
  const active = !!fleeing, burst = active && burstKind(fleeing.kind);
  if (!active && !a.crowdPanicPose) return null;
  const p = a.crowdPanicPose || (a.crowdPanicPose = { hurry:0, flinch:0, root:0, age:0, cooldown:0, burst:false,
    variant:Number.isInteger(a.crowdSlot) ? ((Math.abs(a.crowdSlot)*37)%97)/96 : clamp01(((a.pace||1)-.92)/.16) });
  dt = Math.min(.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
  p.cooldown = Math.max(0, p.cooldown - dt);
  if (burst && !p.burst && p.cooldown === 0) { p.age = -.025 - .13*p.variant; p.cooldown = 1.4; }
  p.burst = burst;
  p.age = Math.min(1.4, p.age + dt);
  const intensity = active ? clamp01(fleeing.panic) : 0;
  // Fast visible flinch settling in under a second, with restrained
  // acceleration lean that follows existing actual gait speed, not threat alone.
  const beat = Math.sin(Math.PI * clamp01(p.age / .82)) ** 2;
  const flinchGoal = burst && p.cooldown > .45 ? beat * (.45 + .55 * intensity) : 0;
  const speed = clamp01((Math.max(0, a.v || 0) - .55) / 3.2);
  const hurryGoal = active && !fleeing.gestureOnly ? (.45 + .55 * intensity) * (.85+.15*p.variant) * speed : 0;
  p.flinch = blend(p.flinch, flinchGoal, burst ? 15 : 8, dt);
  p.hurry = blend(p.hurry, hurryGoal, active ? 9 : 4.5+p.variant, dt);
  p.root = .075 * p.hurry - .05 * p.flinch;
  if (!active && p.flinch < .002 && p.hurry < .002 && p.cooldown === 0) { clearCrowdPanicPose(a); return null; }
  return p;
}
