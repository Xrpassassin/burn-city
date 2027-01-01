export const BREACH_RANGE = 4.8;
export const BREACHABLE_TYPES = new Set([
  'wall', 'barricade', 'bunker', 'gate', 'wood_wall', 'wooden_wall', 'scrap_wall',
  'concrete_wall', 'metal_wall', 'woodwall', 'scrapwall', 'bunkerwall', 'concretewall',
  'fortified_gate', 'sandbag',
]);
const FRIENDLY_OR_NEUTRAL = new Set(['garrison', 'human', 'contested', 'none', 'unclaimed']);

export function breachEligibility(f, myKey, ownPlot) {
  if (!f || !myKey) return 'fort_not_found';
  if (f.hp !== undefined && !(Number(f.hp) > 0)) return 'fort_not_found';
  if (!BREACHABLE_TYPES.has(f.type)) return 'not_breachable';
  if (f.ownerKey === myKey || f.owner === myKey) return 'cannot_breach_own';
  const owner = f.ownerKey || f.owner;
  if (!owner || FRIENDLY_OR_NEUTRAL.has(owner)) return 'not_enemy_structure';
  if (ownPlot && Math.hypot(f.x - ownPlot.x, f.z - ownPlot.z) <= ownPlot.radius) return 'cannot_breach_own_plot';
  return null;
}

export function breachPositionError(f, x, z, yaw, tolerance = 0) {
  if (![x, z, f?.x, f?.z].every(Number.isFinite)) return 'out_of_range';
  const dx = f.x - x, dz = f.z - z;
  const d = Math.hypot(dx, dz);
  if (d > BREACH_RANGE + tolerance) return 'out_of_range';
  if (d > 0.6) {
    if (!Number.isFinite(yaw)) return 'not_facing';
    const dot = (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d;
    if (dot < 0.35) return 'not_facing';
  }
  return null;
}
