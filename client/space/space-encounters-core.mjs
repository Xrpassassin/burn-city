// Pop-up encounter pockets (Dec 27 2026, Derrik: "small local enemy spawn pockets in space"). Pure rules shared by the
// shared battle (server/space-patrol.js spawns them server-side, authoritative HP/damage/credit) and the client's local
// fallback (space-combat.mjs, when the shared battle is off: ?sharedfoes=0 / SPACE_PATROL=0). No three.js, no DOM.
//
// A pocket is a small spot (POCKET_R) in open space between the Burn-system landmarks, away from the faction patrol
// zones and the ISS / Burn Station safe bubbles. Fly within TRIGGER_R of its centre and a small pack (2-4 ships) drops in
// around it; once it is cleared or left behind the pocket rests for COOLDOWN_MS. Kill switch: ?encounters=0 (client),
// SPACE_ENCOUNTERS=0 (server).

export const TRIGGER_R = 1100, POCKET_R = 480, COOLDOWN_MS = 75000, MAX_POCKET_GROUPS = 2;
const pocket = (id, name, faction, x, y, z, minLevel, pool) => Object.freeze({ id, name, faction, x, y, z, minLevel, pool: Object.freeze(pool) });
export const POCKETS = Object.freeze([
  pocket('scrap-eddy', 'Scrap Eddy', 'corsairs', -1500, 500, -2900, 1, ['cor-skiff', 'cor-skiff', 'cor-brute']),
  pocket('ember-gap', 'Ember Gap', 'corsairs', 400, -200, -3200, 1, ['cor-skiff', 'rai-dart', 'cor-skiff']),
  pocket('cinder-wake', 'Cinder Wake', 'corsairs', 2800, 300, -300, 1, ['cor-skiff', 'cor-skiff', 'cor-brute']),
  pocket('redline-nest', 'Redline Nest', 'raiders', -3200, 900, -1600, 2, ['rai-dart', 'rai-dart', 'rai-hex']),
  pocket('hollow-drift', 'Hollow Drift', 'raiders', -900, 1200, -5800, 2, ['rai-dart', 'rai-hex', 'cor-skiff']),
  pocket('iron-lantern', 'Iron Lantern', 'syndicate', 1800, 1500, -7600, 3, ['syn-lancer', 'rai-hex', 'syn-lancer', 'syn-dread']),
]);
export const pocketIndex = id => POCKETS.findIndex(p => p.id === id);
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// nearest pocket whose centre is within r of p (null when none)
export function pocketNear(p, r = TRIGGER_R) {
  let best = null, bd = r;
  for (const k of POCKETS) { const d = d3(p, k); if (d < bd) { bd = d; best = k; } }
  return best;
}
function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// 2..4 enemy types for a pocket pack (one more per 3 player levels above the pocket's floor), deterministic per seed
export function pocketTypes(k, level = 1, seed = 1) {
  if (!k) return [];
  const r = rng(seed * 31 + 7), n = Math.max(2, Math.min(4, 2 + Math.floor(Math.max(0, level - k.minLevel) / 3) + (r() < .3 ? 1 : 0)));
  const out = [];
  for (let i = 0; i < n; i++) out.push(k.pool[Math.min(k.pool.length - 1, Math.floor(r() * (i === 0 ? 2 : k.pool.length)))]);
  return out;
}
// may this pocket spawn now? (cooldowns: Map/obj id → until ms; active: Set of pocket ids with a live pack)
export function pocketReady(k, now, cooldowns, active) {
  if (!k) return false;
  const until = cooldowns instanceof Map ? cooldowns.get(k.id) : cooldowns?.[k.id];
  return !(until > now) && !(active && active.has?.(k.id));
}
// Safety: every pocket keeps clear of the patrol zones and safe bubbles (tested).
export function pocketClearOf(points, minD) { return POCKETS.every(k => points.every(q => d3(k, q) - (q.radius || 0) >= minD)); }
export function encountersOn(search = (typeof location !== 'undefined' ? location.search : '')) {
  try { return new URLSearchParams(search).get('encounters') !== '0'; } catch { return true; }
}
