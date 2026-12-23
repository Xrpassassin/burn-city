// Flight yaw is atan2(dx,-dz); Three's positive Y rotation turns a -Z nose
// toward -X. Use the negated yaw, then local pitch, not the world-axis order.
export function setFlightEuler(euler, yaw, pitch = 0) {
  return euler.set(pitch, -yaw, 0, 'YXZ');
}
export function fleetFormationOffset(i, yaw, pitch, spread) {
  const rank = Math.ceil(i / 2);
  const side = (i % 2 ? 1 : -1) * rank * spread;
  const rear = rank * spread * 1.2;
  const c = Math.cos(yaw), s = Math.sin(yaw), flat = Math.cos(pitch);
  return { x: side * c - rear * s * flat, y: -rear * Math.sin(pitch), z: side * s + rear * c * flat };
}
