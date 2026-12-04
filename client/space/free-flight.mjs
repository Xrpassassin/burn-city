const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const blend = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

export const FLIGHT_LIMITS = Object.freeze({ minY: 205, maxY: 1250, radius: 1450 });
export const FLIGHT_SPEED = 155;
export const BOOST_SPEED = 245;

export function flightDirection(yaw, pitch) {
  const flat = Math.cos(pitch);
  return { x: Math.sin(yaw) * flat, y: Math.sin(pitch), z: -Math.cos(yaw) * flat };
}

export function flightState(position, yaw, pitch = 0) {
  return { ...position, yaw, pitch, roll: 0, speed: 0, limited: false };
}

export function advanceFreeFlight(flight, delta, controls) {
  if (!Number.isFinite(delta) || delta <= 0) return flight;
  const dt = Math.min(delta, .05);
  const turn = clamp(controls.x || 0, -1, 1), tilt = clamp(controls.y || 0, -1, 1);
  const yaw = flight.yaw + turn * 1.55 * dt;
  const pitch = clamp(flight.pitch + tilt * 1.2 * dt, -1.39, 1.39);
  const bank = clamp(turn * .48 + (controls.roll || 0) * .8, -.95, .95);
  const roll = blend(flight.roll, bank, 5.5, dt);
  const throttle = clamp(controls.throttle || 0, 0, 1);
  const targetSpeed = controls.brake ? 0 : controls.boost ? BOOST_SPEED : throttle * FLIGHT_SPEED;
  const speed = blend(flight.speed, targetSpeed, controls.brake ? 5.5 : 2.4, dt);
  const dir = flightDirection(yaw, pitch);
  let x = flight.x + dir.x * speed * dt, z = flight.z + dir.z * speed * dt;
  const nextY = flight.y + dir.y * speed * dt;
  const y = clamp(nextY, FLIGHT_LIMITS.minY, FLIGHT_LIMITS.maxY);
  const r = Math.hypot(x, z);
  if (r > FLIGHT_LIMITS.radius) {
    x *= FLIGHT_LIMITS.radius / r;
    z *= FLIGHT_LIMITS.radius / r;
  }
  return { x, y, z, yaw, pitch, roll, speed, limited: y !== nextY || r > FLIGHT_LIMITS.radius };
}

export function flightCourse(flight, destination) {
  const x = destination.x - flight.x, y = destination.y - flight.y, z = destination.z - flight.z;
  const heading = Math.atan2(x, -z) - flight.yaw;
  return {
    range: Math.hypot(x, y, z),
    yaw: Math.atan2(Math.sin(heading), Math.cos(heading)),
    pitch: Math.atan2(y, Math.hypot(x, z)) - flight.pitch
  };
}

export function reachedDestination(point, destination) {
  return Math.hypot(point.x - destination.x, point.y - destination.y, point.z - destination.z) <= destination.arrivalRange + .01;
}
