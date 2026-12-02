// Coordinates are the local horizontal projection of the planet's north cap.
export const SURFACE_RADIUS = 150;
export const PAD = Object.freeze({ x: 0, z: 9, radius: 6.2, touchdown: 3 });
export const DIRECTORY = Object.freeze({ x: 0, z: -7, radius: 2.6 });
export const WALK_EDGE = 85;
export const PAD_Y = SURFACE_RADIUS + .06;
const APPROACH_HEIGHT = 58;
const LANDING_FLOOR = 10;
export const overPlaza = (x, z) => Math.hypot(x, z) <= 14.5;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function groundHeight(x, z) {
  if (Math.hypot(x - PAD.x, z - PAD.z) <= PAD.radius) return PAD_Y;
  return Math.sqrt(SURFACE_RADIUS ** 2 - x * x - z * z);
}

export function landingStart() {
  return { x: 19, z: 40, height: APPROACH_HEIGHT, landed: false };
}

export function stepLanding(state, { x = 0, z = 0, lift = 0, assist = false }, dt) {
  if (state.landed || dt <= 0) return state;
  const step = Math.min(.075, dt);
  const offsetX = PAD.x - state.x, offsetZ = PAD.z - state.z;
  const range = Math.hypot(offsetX, offsetZ);
  let nextX = clamp(state.x + (assist ? clamp(offsetX, -15 * step, 15 * step) : x * 13 * step), -55, 55);
  let nextZ = clamp(state.z + (assist ? clamp(offsetZ, -15 * step, 15 * step) : z * 13 * step), -55, 55);
  // The low-altitude corridor stays inside the plaza, away from the tower roofs.
  if (state.height < APPROACH_HEIGHT && !overPlaza(nextX, nextZ)) {
    nextX = state.x;
    nextZ = state.z;
  }
  const aligned = Math.hypot(nextX - PAD.x, nextZ - PAD.z) <= PAD.touchdown;
  const vertical = assist ? (range <= .15 ? -1 : 0) : lift;
  const floor = aligned ? 0 : overPlaza(nextX, nextZ) ? LANDING_FLOOR : APPROACH_HEIGHT;
  const height = clamp(state.height + vertical * 9 * step, floor, 65);
  return { x: nextX, z: nextZ, height, landed: aligned && height === 0 };
}

export function surfaceZone(x, z) {
  if (Math.hypot(x, z) < 15) return null;
  return x >= 0 ? (z < 0 ? 'kings' : 'grinders') : (z >= 0 ? 'watchline' : 'degens');
}

export function moveWalker(pos, dx, dz, blockers) {
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / .35));
  const blocked = (x, z) => Math.hypot(x, z) > WALK_EDGE ||
    blockers.some(b => Math.hypot(x - b.x, z - b.z) < b.radius + .38);
  let { x, z } = pos;
  for (let i = 0; i < steps; i++) {
    const nx = x + dx / steps, nz = z + dz / steps;
    if (!blocked(nx, z)) x = nx;
    if (!blocked(x, nz)) z = nz;
  }
  return { x, z };
}

export function nearestLandmark(pos, landmarks, range = 4.5) {
  let nearest = null, best = range;
  for (const item of landmarks) {
    const distance = Math.hypot(pos.x - item.x, pos.z - item.z) - item.radius;
    if (distance >= best) continue;
    best = distance;
    nearest = item;
  }
  return nearest;
}
