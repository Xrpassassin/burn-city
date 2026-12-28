// INFAMOUS shared view rules (pure, node-tested); rendering lives in infamous-shared-fx.mjs.
const RANGE = 34;
export const FEED_RANGE = 220;
// Pure: tracer end point for a shot cue (explicit target, else along yaw: +x = sin, +z = cos).
export function tracerEnd(m, range = RANGE) {
  if (Number.isFinite(m.tx) && Number.isFinite(m.tz)) return { x: m.tx, z: m.tz };
  const yaw = Number.isFinite(m.yaw) ? m.yaw : 0;
  return { x: m.x + Math.sin(yaw) * range, z: m.z + Math.cos(yaw) * range };
}
// Pure: kill feed line for a round that ended, from the local player's point of view (null = no line).
export function feedLine(m, nameOf, self) {
  if (!m || m.active !== false || m.why !== 'caught') return null;
  const who = m.id === self ? 'You' : nameOf(m.id);
  if (!who) return null;
  if (m.down === 'wasted') {
    const by = m.by === self ? 'you' : m.by != null ? nameOf(m.by) : null;
    if (m.id === self) return by ? 'Wasted by ' + by : null;
    return who + ' got wasted' + (by ? ' by ' + by : '');
  }
  return m.id === self ? null : who + ' was busted';
}
