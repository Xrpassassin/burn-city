// INFAMOUS pursuit rules (pure, shared by server/city-wanted.js and the client HUD/police).
// GTA-style "lose the cops": the patrol keeps a last-seen point that chases the
// player at a bounded speed while it can see them. Break line of sight (a
// building between you and that point) or outrun the search radius, stay hidden
// for the evade time, and the patrol loses you: pulses stop until your next
// offence. Heat never moves here except through `offence` / `evaded`.
export const PURSUIT = Object.freeze({
  // Search radius by heat (index 0 passive). Out of it, the patrol cannot see you.
  radius: Object.freeze([0, 60, 80, 105]),
  // How long you must stay unseen to lose them, by heat.
  evadeMs: Object.freeze([0, 7000, 10000, 13000]),
  // How fast the patrol's eyes (last-seen point) follow you while you are seen, m/s.
  // A runner (11 m/s) cannot outrun heat 2+, but a car can; corners always work.
  chase: Object.freeze([0, 9, 12, 16]),
  // Inside this distance the patrol sees you through anything.
  closeSight: 12,
  // How often the server re-checks sight (ms); cityBlocked is not free.
  sightMs: 250,
});
export const EVADE = Object.freeze({ SEEN: 0, EVADING: 1, LOST: 2 });
const lvl = h => Math.max(1, Math.min(3, h | 0));
export function newPursuit(pos, now) {
  return { seen: { x: pos.x, y: pos.y || 0, z: pos.z }, state: EVADE.SEEN, evadeAt: 0, checkAt: now, at: now };
}
// Advance the pursuit to `now`. `blocked(a,b)` is the authoritative wall test.
// Returns the transition name ('evading' | 'spotted' | 'lost') or null.
export function stepPursuit(p, pos, heat, now, blocked) {
  if (!p || !pos) return null;
  const h = lvl(heat), dt = Math.max(0, Math.min(1, (now - p.at) / 1000));
  p.at = now;
  if (p.state === EVADE.LOST) return null;
  if (now < p.checkAt) {
    if (p.state === EVADE.SEEN) follow(p, pos, PURSUIT.chase[h] * dt);
    return null;
  }
  p.checkAt = now + PURSUIT.sightMs;
  const d = Math.hypot(pos.x - p.seen.x, pos.z - p.seen.z);
  const visible = d <= PURSUIT.radius[h] && (d <= PURSUIT.closeSight || !blocked(eye(p.seen), eye(pos)));
  if (visible) {
    follow(p, pos, PURSUIT.chase[h] * dt);
    if (p.state === EVADE.EVADING) { p.state = EVADE.SEEN; p.evadeAt = 0; return 'spotted'; }
    return null;
  }
  if (p.state === EVADE.SEEN) { p.state = EVADE.EVADING; p.evadeAt = now; return 'evading'; }
  if (now - p.evadeAt >= PURSUIT.evadeMs[h]) { p.state = EVADE.LOST; p.evadeAt = 0; return 'lost'; }
  return null;
}
// A new offence: the patrol knows exactly where you are again.
export function offence(p, pos, now) {
  if (!p || !pos) return null;
  const was = p.state;
  p.seen = { x: pos.x, y: pos.y || 0, z: pos.z }; p.state = EVADE.SEEN; p.evadeAt = 0; p.checkAt = now + PURSUIT.sightMs; p.at = now;
  return was === EVADE.SEEN ? null : 'spotted';
}
export const patrolCanHit = p => !p || p.state === EVADE.SEEN;
// 0..1 progress of an evasion for the HUD.
export function evadeProgress(state, startedAt, heat, now) {
  if (state === EVADE.LOST) return 1;
  if (state !== EVADE.EVADING || !startedAt) return 0;
  return Math.max(0, Math.min(1, (now - startedAt) / PURSUIT.evadeMs[lvl(heat)]));
}
function eye(p) { return { x: p.x, y: (p.y || 0), z: p.z }; }
function follow(p, pos, step) {
  const dx = pos.x - p.seen.x, dz = pos.z - p.seen.z, d = Math.hypot(dx, dz);
  if (d <= step || d < 1e-6) { p.seen.x = pos.x; p.seen.z = pos.z; }
  else { p.seen.x += dx / d * step; p.seen.z += dz / d * step; }
  p.seen.y = pos.y || 0;
}
