// Pure placement rules for a tower's singularity. Radius and altitude use the
// same verified burn fraction. Pending issuer markers retain legacy placement.
export function blackHoleAltitude({ rooftop, radius, fraction, verified }) {
  const top = Number.isFinite(rooftop) ? rooftop : 0;
  const R = Number.isFinite(radius) && radius >= 0 ? radius : 0;
  const f = verified && Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  // 12 units minimum clearance; at 100% the centre climbs another 50 units.
  // Floor (Dec 3, 2026): the centre sits at least 1.5 R + 8 above the roof, so the black-hole dive's close-up band
  // (1.45 R, blackhole-dive-core LEAVE_K) never reaches a rooftop. Only lifts big unverified/low-burn holes (e.g. a pending
  // BURN marker); verified BURN at ~96 % and every small hole keep their old height.
  return Math.max(top + R + 12 + 50 * Math.pow(f, 0.8), top + 1.5 * R + 8);
}
