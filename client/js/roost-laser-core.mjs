// INFAMOUS chicken micro-laser: pure state & gating (no three.js), shared by the Roost loadout UI,
// the Chicken Companion runtime and unit tests. Cosmetic only: beams are visual effects and never
// send combat messages, change health, or touch payment / ownership state.

export const LASER_RANGE = 14;          // metres from the chicken to a hostile target
export const LASER_COOLDOWN_MS = 1400;  // time between shots
export const LASER_BEAM_MS = 160;       // visible beam duration

const laserKey = acct => 'bc.roost.laser.' + (acct || '');
export function readLaserPref(storage, acct) {
  if (!acct) return false;
  try { return (storage ?? globalThis.localStorage)?.getItem(laserKey(acct)) === '1'; } catch { return false; }
}
export function writeLaserPref(storage, acct, on) {
  if (!acct) return false;
  try { (storage ?? globalThis.localStorage)?.setItem(laserKey(acct), on ? '1' : '0'); return true; } catch { return false; }
}

// The attachment is only worn by a verified owner whose Chicken Companion is out.
export function laserEquipped({ owner = false, companionActive = false, pref = false } = {}) {
  return !!owner && !!companionActive && !!pref;
}

// INFAMOUS = the local player is currently Wanted (window.__cityWanted.active).
export function laserPowered({ equipped = false, infamous = false } = {}) {
  return !!equipped && !!infamous;
}

// A peer is a legal target only if it is itself Wanted / INFAMOUS. Passive players are always immune.
export function isHostileTarget(peer) {
  return !!peer && peer.wanted === true && peer.passive !== true;
}

// peers: [{ id, x, z, wanted, passive }]
export function pickLaserTarget(from, peers, range = LASER_RANGE) {
  if (!from || !Number.isFinite(from.x) || !Number.isFinite(from.z)) return null;
  let best = null, bestD = range;
  for (const p of Array.isArray(peers) ? peers : []) {
    if (!isHostileTarget(p) || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (d <= bestD) { best = p; bestD = d; }
  }
  return best;
}

// Decide one shot. Returns null (hold fire) or { kind: 'target'|'forward', target?, to:{x,z} }.
export function laserShot({ equipped, infamous, now, lastShot = -Infinity, from, yaw = 0, peers = [] } = {}) {
  if (!laserPowered({ equipped, infamous }) || !from) return null;
  if (!(now - lastShot >= LASER_COOLDOWN_MS)) return null;
  const target = pickLaserTarget(from, peers);
  if (target) return { kind: 'target', target, to: { x: target.x, z: target.z } };
  // No hostile nearby: a short forward defensive pulse, never aimed at anyone.
  return { kind: 'forward', target: null, to: { x: from.x + Math.sin(yaw) * 6, z: from.z + Math.cos(yaw) * 6 } };
}
