import { layoutTowers, pickTowers, QUARTER, zoneAngles } from './memes-circle-core.mjs';

export const PLANET = Object.freeze({ x: -580, y: 435, z: -940, radius: 72, arrivalRange: 120 });
export const DISTRICT_EDGE = .59;
export const PLANET_ANGLE = -Math.PI / 4;

// Project the city's quarter onto the planet's north cap. Tower height is measured along the local normal.
export function planetSurface(x, z, radius) {
  const scale = radius * DISTRICT_EDGE / QUARTER.R;
  const px = x * scale, pz = z * scale;
  return { x: px, y: Math.sqrt(Math.max(0, radius * radius - px * px - pz * pz)), z: pz };
}

export function planetDistricts(data, options) {
  return layoutTowers(pickTowers(data), { x: 0, z: 0 }, PLANET_ANGLE, QUARTER.R, options);
}

export const districtAngles = zoneAngles(PLANET_ANGLE);

export function planetApproachPoint(from, progress) {
  const dx = from.x - PLANET.x, dy = from.y - PLANET.y, dz = from.z - PLANET.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance <= PLANET.arrivalRange) return { ...from };
  const u = Math.max(0, Math.min(1, progress));
  const travel = (1 - PLANET.arrivalRange / distance) * u * u * (3 - 2 * u);
  return { x: from.x - dx * travel, y: from.y - dy * travel, z: from.z - dz * travel };
}

// Match issuers through eco's node keys. Symbols are display labels and can collide.
export function planetPoolRoutes(rows, eco) {
  const towerKeys = new Set(rows.map(row => row.t.key));
  const nodes = new Map([['XRP', 'XRP']]);
  for (const node of eco?.nodes || []) {
    if (node.name === 'XRP') continue;
    nodes.set(node.name, nodes.has(node.name) ? null : node.key);
  }
  return (eco?.pools || []).flatMap(pool => {
    const a = nodes.get(pool.a), b = nodes.get(pool.b);
    const visible = key => key === 'XRP' || towerKeys.has(key);
    return a && b && a !== b && visible(a) && visible(b) && pool.tvl_xrp > 0 ? [{ ...pool, a, b }] : [];
  }).sort((a, b) => b.tvl_xrp - a.tvl_xrp);
}
