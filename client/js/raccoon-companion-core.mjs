// RACC-holder Raccoon Companion: pure follow / idle / gating math (no three.js), shared by the runtime
// (raccoon-companion.mjs) and the unit tests.
//
// Facing convention: BURN City avatars face -Z at yaw 0 (avatar.rotation.y = atan2(-vx, -vz)), while the
// raccoon model faces +Z, so a raccoon heading h (direction of travel) maps to rotation.y = atan2(hx, hz).

export const FOLLOW = Object.freeze({
  back: 1.15,          // metres behind the player
  side: 0.8,           // metres to the player's right
  arrive: 0.22,        // stop this close to the follow slot
  resume: 0.5,         // start moving again once the slot drifts this far
  walkSpeed: 1.6,      // m/s amble
  runSpeed: 4.2,       // m/s trot
  sprintSpeed: 7.5,    // m/s catch-up
  snapDistance: 14,    // farther than this (or a player teleport) -> reappear beside the player
  teleportJump: 6,     // player moved more than this in one frame -> teleport
  turnRate: 9          // yaw smoothing (1/s)
});

export const COMPANION_KEY = 'bc-racc-companion';

export function wrapAngle(a) { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; }

export function approachAngle(from, to, k) { return from + wrapAngle(to - from) * Math.max(0, Math.min(1, k)); }

// Player forward / right on the ground plane for an avatar yaw.
export function playerForward(yaw) { return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; }
export function playerRight(yaw) { return { x: Math.cos(yaw), z: -Math.sin(yaw) }; }

// The follow slot: behind and slightly to the right of the player.
export function followSlot(px, pz, yaw, cfg = FOLLOW) {
  const f = playerForward(yaw), r = playerRight(yaw);
  return { x: px - f.x * cfg.back + r.x * cfg.side, z: pz - f.z * cfg.back + r.z * cfg.side };
}

export function createFollowState(x = 0, z = 0, yaw = 0) {
  return { x, z, yaw, moving: false, speed: 0, px: null, pz: null, snapped: false };
}

// Advance one companion toward its follow slot. Returns the state (mutated).
export function stepFollow(s, target, dt, cfg = FOLLOW) {
  dt = Math.max(0, Math.min(0.1, dt || 0));
  s.snapped = false;
  const { px, pz, yaw: pyaw } = target;
  const slot = followSlot(px, pz, pyaw, cfg);
  const jumped = s.px != null && Math.hypot(px - s.px, pz - s.pz) > cfg.teleportJump;
  s.px = px; s.pz = pz;
  const far = Math.hypot(px - s.x, pz - s.z) > cfg.snapDistance;
  if (jumped || far || target.snap) {
    s.x = slot.x; s.z = slot.z; s.yaw = pyaw + Math.PI; s.moving = false; s.speed = 0; s.snapped = true;
    return s;
  }
  const dx = slot.x - s.x, dz = slot.z - s.z, d = Math.hypot(dx, dz);
  if (s.moving ? d < cfg.arrive : d < cfg.resume) {
    s.moving = false;
    s.speed += (0 - s.speed) * (1 - Math.exp(-dt * 8));
    // idle: face the same way as the player
    s.yaw = approachAngle(s.yaw, pyaw + Math.PI, 1 - Math.exp(-dt * 3));
    return s;
  }
  s.moving = true;
  const playerGap = Math.hypot(px - s.x, pz - s.z);
  const want = playerGap > 6 ? cfg.sprintSpeed : d > 2.2 ? cfg.runSpeed : cfg.walkSpeed;
  s.speed += (want - s.speed) * (1 - Math.exp(-dt * 6));
  const step = Math.min(d, s.speed * dt);
  if (d > 1e-6) { s.x += dx / d * step; s.z += dz / d * step; }
  s.yaw = approachAngle(s.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * cfg.turnRate));
  return s;
}

// Run clip playback rate from ground speed (the clip is one gallop cycle of ~0.79 s).
export function runTimeScale(speed) {
  if (!(speed > 0.15)) return 0;
  return Math.max(0.6, Math.min(2.2, speed / 2.2));
}

// Local preference: { account, on } in localStorage, only honoured for the account that saved it.
export function readPreference(storage, account) {
  if (!account) return false;
  try { const v = JSON.parse((storage ?? globalThis.localStorage)?.getItem(COMPANION_KEY)); return !!(v && v.account === account && v.on === true); }
  catch { return false; }
}
export function writePreference(storage, account, on) {
  try {
    const st = storage ?? globalThis.localStorage;
    if (!account || !on) st?.removeItem(COMPANION_KEY);
    else st?.setItem(COMPANION_KEY, JSON.stringify({ account, on: true }));
  } catch {}
}

// Gate: the companion shows only when the connected, signed-in wallet is a verified RACC holder and opted in.
export function companionAllowed({ account, token, holder, on }) {
  return !!(account && token && holder && on);
}

// Server snapshot map rc: { <peer id>: 1 }. Missing / malformed -> none (old servers send nothing).
export function peerCompanionOn(rc, id) {
  return !!(rc && typeof rc === 'object' && !Array.isArray(rc) && (rc[id] === 1 || rc[id] === true));
}

// Hide the local companion while the player is seated in a vehicle/boat, flying (drone, aircraft, jetpack,
// fleet ship) or in first person; it reappears as soon as the player is back on foot in third person.
export function localCompanionHidden({ mode = 'explore', fp = false, boat = false, driving = false, fleetShip = false, avatarHidden = false, jet = false } = {}) {
  return mode !== 'explore' || !!fp || !!boat || !!driving || !!fleetShip || !!avatarHidden || !!jet;
}

// Remote peers: md 'w' = walking on foot; cv = curb car seat, b = boat, j = jetpack, sh = fleet ship.
export function remoteCompanionHidden(p) {
  if (!p) return true;
  return p.md !== 'w' || !!p.cv || !!p.b || !!p.j || !!p.sh;
}
