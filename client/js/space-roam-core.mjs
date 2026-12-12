// Open-space free roam for CB1 (pure, no three.js; unit-tested in space-roam-core.test.mjs).
// Space is its own zone far above BURN City in the City scene (SPACE_ORIGIN): every position here is
// zone-local metres. Earth (with BURN City on top) fills the view below, the ISS station-keeps near
// the entry point, the Meme Planet, the Moon and an asteroid belt sit further out. Soft bounds turn
// the ship back instead of hitting a wall.
import { issOrbit } from './city-space-core.mjs';
import { STATION_BODY } from './burn-station-core.mjs';
// Burn Station (burn-station-core.mjs): the fleet base is a dockable body unless ?station=0.
const STATION_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('station') !== '0';

export const SPACE_ORIGIN = Object.freeze({ x: 0, y: 60000, z: 0 });
export const ENTRY_ALTITUDE = 1150;          // City y where CB1 leaves the atmosphere (City flight ceiling is 1250)
export const SPACE_SPEED = Object.freeze({ cruise: 340, boost: 760 });
export const BOUNDS = Object.freeze({ x: 0, y: 600, z: -4000, soft: 10500, hard: 13000 });
export const EARTH = Object.freeze({ x: 0, y: -21300, z: 0, radius: 20000 });   // big and close below, so its curve fills the lower view
// The in-game beacon drawn over BURN City. Cinder uses the same scene prop, never the whole planet.
export const BURN_CITY_BEACON = Object.freeze({ id:'burn-city-beacon', x:0, y:EARTH.y + EARTH.radius + 30, z:0, radius:100 });
export const SPAWN = Object.freeze({ x: 0, y: 300, z: 600, pitch: .1 });
export const ISS_SPACE_ORBIT = Object.freeze({ cx: 700, cz: -1500, r: 420, y: 240, wobble: 35, period: 360 });
export const SUN_DIR = Object.freeze(norm({ x: -.75, y: .42, z: .3 }));   // from the upper left, a little behind the entry view, so destinations ahead are lit

export const BODIES = Object.freeze([
  { id: 'memes-planet', name: 'Meme Planet', kind: 'planet', x: -3800, y: 1400, z: -6500, radius: 420, prompt: 650, margin: 60,
    action: 'land', label: 'Land on Meme Planet' },
  { id: 'iss', name: 'ISS', kind: 'station', radius: 45, prompt: 260, action: 'dock', label: 'Dock at ISS' },
  { id: 'earth', name: 'BURN City', kind: 'earth', ...EARTH, prompt: 900, margin: 150,
    action: 'return', label: 'Return to BURN City', marker: { x: 0, y: EARTH.y + EARTH.radius, z: 0 } },
  { id: 'moon', name: 'Moon', kind: 'moon', x: 5200, y: 2600, z: -9800, radius: 1100, prompt: 900, margin: 80,
    action: 'scan', label: 'Scan the Moon', info: 'Moon · no landing site yet' },
  { id: 'belt', name: 'Asteroid belt', kind: 'belt', x: 2600, y: 700, z: -4600, radius: 1500, width: 360, prompt: 450,
    action: 'scan', label: 'Scan the asteroid belt', info: 'Asteroid belt · use the Orbital Frontier navigator to find mapped ore deposits' },
  ...(STATION_ON ? [STATION_BODY] : [])
].map(Object.freeze));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const blend = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
function norm(v) { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function spaceDirection(yaw, pitch) {
  const flat = Math.cos(pitch);
  return { x: Math.sin(yaw) * flat, y: Math.sin(pitch), z: -Math.cos(yaw) * flat };
}
// yaw/pitch that point along v (same convention as spaceDirection / free-flight.mjs)
export function headingTo(v) { return { yaw: Math.atan2(v.x, -v.z), pitch: Math.atan2(v.y, Math.hypot(v.x, v.z)) }; }

export function issSpacePosition(t) { return issOrbit(t, ISS_SPACE_ORBIT); }

// Body centre (the ISS moves on its station-keeping loop).
export function bodyCenter(body, t) { return body.id === 'iss' ? issSpacePosition(t).pos : { x: body.x, y: body.y, z: body.z }; }

// Distance from p to the body's surface (0 inside). The belt is a flat torus in the xz plane.
export function surfaceDistance(body, p, t = 0) {
  const c = bodyCenter(body, t), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
  if (body.kind === 'belt') return Math.max(0, Math.hypot(Math.hypot(dx, dz) - body.radius, dy) - body.width / 2);
  return Math.max(0, Math.hypot(dx, dy, dz) - body.radius);
}

// Where a HUD marker for the body points: BURN City's spot on Earth, the nearest point of the belt, else the centre.
export function markerPoint(body, p, t = 0) {
  if (body.marker) return { ...body.marker };
  const c = bodyCenter(body, t);
  if (body.kind === 'belt') {
    const dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1;
    return { x: c.x + dx / l * body.radius, y: c.y, z: c.z + dz / l * body.radius };
  }
  return c;
}

// Nearby physical actions first; scans are useful but should not outrank docking or landing.
export function nearbySpacePrompts(p, t = 0, bodies = BODIES) {
  const hits = [];
  for (const b of bodies) {
    const distance = surfaceDistance(b, p, t);
    if (distance <= b.prompt) hits.push({ id:b.id, action:b.action, label:b.label, distance, info:b.info || '' });
  }
  return hits.sort((a,b) => Number(a.action === 'scan') - Number(b.action === 'scan') || a.distance - b.distance);
}
export function nearestPrompt(p,t,bodies) { return nearbySpacePrompts(p,t,bodies)[0] || null; }

// Destinations for the HUD (nearest first): name, marker point and surface range.
export function destinations(p, t = 0, bodies = BODIES) {
  return bodies.map(b => ({ id: b.id, name: b.name, action: b.action, point: markerPoint(b, p, t), distance: surfaceDistance(b, p, t) }))
    .sort((a, b) => a.distance - b.distance);
}

export function spaceState(pos, yaw, pitch = SPAWN.pitch, speed = 0) {
  return { x: pos.x, y: pos.y, z: pos.z, yaw, pitch, roll: 0, speed, turning: false, bumped: false };
}

// Soft bounds: past `soft` the nose is steered back toward the zone centre, harder the further out;
// `hard` is a last-resort radial clamp that normal flight never reaches.
export function boundsPull(p, b = BOUNDS) {
  const r = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z);
  return r <= b.soft ? 0 : clamp((r - b.soft) / (b.hard - b.soft), 0, 1);
}

export function advanceSpaceFlight(f, delta, controls = {}, t = 0, bodies = BODIES) {
  if (!Number.isFinite(delta) || delta <= 0) return f;
  const dt = Math.min(delta, .05);
  const turn = clamp(controls.x || 0, -1, 1), tilt = clamp(controls.y || 0, -1, 1);
  const agile = clamp(controls.turnScale ?? 1, .6, 1.5);   // hull handling + maneuvering thrusters (gof-hangar-core)
  let yaw = f.yaw + turn * 1.3 * agile * dt;
  let pitch = clamp(f.pitch + tilt * 1.1 * agile * dt, -1.35, 1.35);
  const roll = blend(f.roll, clamp(turn * .55 + (controls.roll || 0) * .8, -1, 1), 5, dt);
  const throttle = clamp(controls.throttle ?? 0, 0, 1);
  const targetSpeed = controls.brake ? 0 : controls.boost ? SPACE_SPEED.boost * clamp(controls.boostScale ?? 1, .8, 1.6) : throttle * SPACE_SPEED.cruise;
  const speed = blend(f.speed, targetSpeed, controls.brake ? 4.5 : controls.boost ? 1.4 : 1.8, dt);
  const pull = boundsPull(f);
  if (pull > 0) {
    const home = headingTo({ x: BOUNDS.x - f.x, y: BOUNDS.y - f.y, z: BOUNDS.z - f.z });
    const k = 1 - Math.exp(-(.7 + 3 * pull) * dt);
    yaw += wrap(home.yaw - yaw) * k;
    pitch += (home.pitch - pitch) * k;
  }
  const dir = spaceDirection(yaw, pitch);
  let x = f.x + dir.x * speed * dt, y = f.y + dir.y * speed * dt, z = f.z + dir.z * speed * dt;
  const r = Math.hypot(x - BOUNDS.x, y - BOUNDS.y, z - BOUNDS.z);
  if (r > BOUNDS.hard) { const s = BOUNDS.hard / r; x = BOUNDS.x + (x - BOUNDS.x) * s; y = BOUNDS.y + (y - BOUNDS.y) * s; z = BOUNDS.z + (z - BOUNDS.z) * s; }
  // never fly into a planet: slide along it at radius + margin, nose lifted away from the surface
  let bumped = false;
  for (const b of bodies) {
    if (!b.margin) continue;
    const dx = x - b.x, dy = y - b.y, dz = z - b.z, d = Math.hypot(dx, dy, dz), min = b.radius + b.margin;
    if (d >= min) continue;
    const s = min / (d || 1); x = b.x + dx * s; y = b.y + dy * s; z = b.z + dz * s; bumped = true;
    const away = headingTo({ x: dx, y: dy, z: dz });
    if (away.pitch > pitch) pitch = blend(pitch, Math.min(away.pitch, .6), 4, dt);
  }
  return { x, y, z, yaw: wrap(yaw), pitch, roll, speed, turning: pull > 0, bumped };
}

// Scripted approach toward a body: eased straight line that stops `stop` metres from its surface.
export function approachPoint(from, center, radius, stop, u) {
  const dx = from.x - center.x, dy = from.y - center.y, dz = from.z - center.z, d = Math.hypot(dx, dy, dz);
  const end = radius + stop;
  if (d <= end) return { ...from };
  const k = clamp(u, 0, 1), e = k * k * (3 - 2 * k), travel = (1 - end / d) * e;
  return { x: from.x - dx * travel, y: from.y - dy * travel, z: from.z - dz * travel };
}

// Off-screen indicator: NDC (x,y in -1..1) of a projected point; `behind` when it is behind the camera.
// On screen returns the point; otherwise a spot on the screen edge in its direction plus the arrow angle.
export function edgeMarker(nx, ny, behind, edge = { x: .9, y: .84 }) {
  if (!behind && Math.abs(nx) <= edge.x && Math.abs(ny) <= edge.y) return { on: true, x: nx, y: ny, angle: 0 };
  let x = behind ? -nx : nx, y = behind ? -ny : ny;
  if (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4) y = -1;   // dead behind: point down
  const s = 1 / Math.max(Math.abs(x) / edge.x, Math.abs(y) / edge.y);
  return { on: false, x: x * s, y: y * s, angle: Math.atan2(y, x) };
}

export function formatRange(m) {
  if (!Number.isFinite(m)) return '';
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

// Speed-line opacity: none while cruising slowly, full at boost.
export function streakAmount(speed) { return clamp((speed - 260) / (SPACE_SPEED.boost - 260), 0, 1); }

// Chase-camera field of view widens with speed (Galaxy on Fire style).
export function chaseFov(speed, base = 58) { return base + 14 * clamp(speed / SPACE_SPEED.boost, 0, 1) ** 1.5; }

// City <-> space hand-over points.
export const toWorld = p => ({ x: p.x + SPACE_ORIGIN.x, y: p.y + SPACE_ORIGIN.y, z: p.z + SPACE_ORIGIN.z });
export const toLocal = p => ({ x: p.x - SPACE_ORIGIN.x, y: p.y - SPACE_ORIGIN.y, z: p.z - SPACE_ORIGIN.z });
