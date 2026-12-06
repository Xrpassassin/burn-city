import { flightCourse } from './free-flight.mjs';

const site = (id, kind, name, x, y, z, range, extra = {}) => Object.freeze({ id, kind, name, x, y, z, range, ...extra });
export const SITES = Object.freeze([
  site('cinder', 'station', 'Cinder Gate', 315, 385, -210, 180),
  site('helios', 'station', 'Helios Refinery', 2440, 850, -3580, 205),
  site('veil', 'station', 'Veil Outpost', -1960, 910, -3860, 205),
  site('iron-belt', 'ore', 'Iron Drift', 1020, 415, -1150, 195, { item: 'iron', units: 7 }),
  site('cobalt-belt', 'ore', 'Cobalt Seam', 2000, 695, -3000, 200, { item: 'cobalt', units: 6 }),
  site('iridium-belt', 'ore', 'Iridium Pocket', -1450, 790, -3090, 200, { item: 'iridium', units: 4 }),
  site('drifter', 'hostile', 'Cinder Drifter', 1690, 530, -2010, 345, { hull: 68, dps: 5, bounty: 135, xp: 40 }),
  site('raider', 'hostile', 'Veil Raider', -2180, 1140, -4730, 360, { hull: 146, dps: 12, bounty: 305, xp: 75 }),
  site('corsair', 'hostile', 'Belt Corsair', 3340, 1010, -4410, 365, { hull: 218, dps: 17, bounty: 450, xp: 110 }),
]);
export const LINK_SPEED = 90;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const inActionRange = (flight, site, target = site) => !!flight && distance(flight, target) <= site.range
  && (site.kind === 'hostile' || flight.speed <= LINK_SPEED);

export function assistFlight(flight, site) {
  const c = flightCourse(flight, site);
  const turning = Math.abs(c.yaw) + Math.abs(c.pitch);
  if (c.range <= site.range * .74) {
    if (site.kind === 'ore' && turning > .23) {
      return { arrived: false, controls: { brake: true, x: clamp(c.yaw * 2.4, -1, 1), y: clamp(c.pitch * 2.6, -1, 1) } };
    }
    return { arrived: true, controls: { brake: true } };
  }
  return { arrived: false, controls: {
    x: clamp(c.yaw * 2.4, -1, 1), y: clamp(c.pitch * 2.6, -1, 1),
    throttle: turning > .85 ? .08 : clamp((c.range - site.range * .69) / 660, .14, 1),
    boost: c.range > 1850 && turning < .18,
  } };
}

export function hostilePosition(site, t, flight, fighting) {
  const phase = t * .72 + site.x * .003;
  const loop = { x: site.x + Math.cos(phase) * 52, y: site.y + Math.sin(phase * 2) * 15, z: site.z + Math.sin(phase) * 52 };
  if (!fighting || !flight) return loop;
  // Purely arcade behavior: sway into and out of the player's weapon range near the encounter.
  const r = distance(loop, flight), lunge = Math.max(0, Math.min(42, r - 86)) / Math.max(1, r);
  return { x: loop.x + (flight.x - loop.x) * lunge, y: loop.y + (flight.y - loop.y) * lunge, z: loop.z + (flight.z - loop.z) * lunge };
}

export function repairDamage(shield, hull, incoming) {
  const n = Math.max(0, incoming);
  return { shield: Math.max(0, shield - n), hull: Math.max(0, hull - Math.max(0, n - shield)) };
}
