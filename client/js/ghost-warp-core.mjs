// Pure rules for the Ember Ghost "Warp there" fast travel cutscene (client/js/ghost-warp.mjs).
// Three.js-free so node tests can check the timeline, framing and guards.

// Timeline in seconds. The move itself happens once, at MOVE, under the full tunnel flash.
export const WARP = Object.freeze({
  OPEN_END: 0.7,      // ghost opens the portal, player turns toward it, camera swings to a 3/4 shot
  ENTER_END: 1.5,     // player walks in and dematerialises into motes
  TUNNEL_IN: 1.35,    // tunnel overlay starts
  MOVE: 1.66,         // overlay fully opaque: the real teleport happens here
  TUNNEL_OUT: 1.98,   // overlay gone, arrival portal already open
  REMAT_START: 2.0,
  REMAT_END: 2.5,
  STEP_END: 2.85,     // player has stepped out onto the safe spot
  TOTAL: 3.3,         // camera back behind the player, control returned
});
export const WARP_REDUCED_MS = 420;       // prefers-reduced-motion: fade out, move, fade in
export const WARP_MIN_DISTANCE = 18;      // closer than this the Ghost just says "you're here"
export const WARP_PORTAL_AHEAD = 2.6;     // origin ring distance in front of the player (m)
export const WARP_STEP_OUT = 1.9;         // arrival ring distance behind the safe spot (m)

// Concierge destinations that are plain travel (a named safe spot via __walkTo); only these
// play the cutscene. Shops, catalogs and menus keep their own flow.
export const WARP_TRAVEL_IDS = Object.freeze(['estates-visit','airport','pirate-roost','chicken-run','fishing','boat','emberbar','undercroft']);
export function isWarpTravelAction(id) { return typeof id === 'string' && WARP_TRAVEL_IDS.includes(id); }
export function warpLabel(label) {
  const s = typeof label === 'string' ? label : '';
  return /^travel to /i.test(s) ? '⟡ Warp to ' + s.slice(10) : '⟡ Warp · ' + s;
}

const clamp01 = v => Math.max(0, Math.min(1, Number(v) || 0));
const smooth = v => { const u = clamp01(v); return u * u * (3 - 2 * u); };
const span = (t, a, b) => clamp01((t - a) / (b - a));
export const easeInOut = t => { const u = clamp01(t); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };

export function warpPhase(t) {
  const s = Number(t) || 0;
  if (s < WARP.OPEN_END) return 'open';
  if (s < WARP.ENTER_END) return 'enter';
  if (s < WARP.TUNNEL_OUT) return 'tunnel';
  if (s < WARP.STEP_END) return 'arrive';
  if (s < WARP.TOTAL) return 'settle';
  return 'done';
}

// Everything the runtime draws at time t, as plain numbers.
export function warpVisuals(t) {
  const s = Math.max(0, Number(t) || 0);
  // Origin ring grows while the ghost projects it, holds, then collapses behind the player.
  const originGrow = smooth(span(s, 0.12, 0.62));
  const originShut = smooth(span(s, 1.42, 1.72));
  const destGrow = smooth(span(s, 1.7, 2.05));
  const destShut = smooth(span(s, 2.78, 3.15));
  // Dissolve: 0 = solid, 1 = fully gone. Player starts breaking up as they touch the ring.
  const dissolveOut = smooth(span(s, 0.95, 1.48));
  const rematerialise = smooth(span(s, WARP.REMAT_START, WARP.REMAT_END));
  const dissolve = s < WARP.MOVE ? dissolveOut : 1 - rematerialise;
  const tunnelUp = smooth(span(s, WARP.TUNNEL_IN, 1.58));
  const tunnelDown = smooth(span(s, 1.74, WARP.TUNNEL_OUT));
  const flash = Math.max(0, 1 - Math.abs(s - 1.64) / 0.09);
  return {
    phase: warpPhase(s),
    originScale: s < WARP.MOVE ? originGrow * (1 - originShut) : 0,
    destScale: s >= WARP.MOVE ? destGrow * (1 - destShut) : 0,
    dissolve,
    overlay: tunnelUp * (1 - tunnelDown),
    flash,
    walkIn: easeInOut(span(s, 0.62, 1.42)),        // origin: player -> ring centre
    turn: smooth(span(s, 0.05, 0.6)),              // origin: face the ring
    walkOut: easeInOut(span(s, 2.08, WARP.STEP_END)), // arrival: ring -> safe spot
    settle: easeInOut(span(s, WARP.STEP_END - 0.05, WARP.TOTAL)),
    fovOffset: s < WARP.MOVE ? -6 * smooth(span(s, 0.7, 1.5)) + 14 * tunnelUp : 8 * (1 - smooth(span(s, 1.7, 2.3))),
    ghostFlare: Math.min(1, 0.35 + originGrow * 0.65 * (1 - originShut) + destGrow * 0.65 * (1 - destShut)),
    done: s >= WARP.TOTAL,
  };
}

export function warpEligibility({ mode = 'orbit', blocked = false, busy = false, transmat = false, distance = Infinity, target = true } = {}) {
  if (busy) return { ok: false, reason: 'busy' };
  if (blocked || transmat) return { ok: false, reason: 'blocked' };
  if (mode !== 'explore') return { ok: false, reason: 'mode' };
  if (!target) return { ok: false, reason: 'target' };
  if (Number.isFinite(distance) && distance < WARP_MIN_DISTANCE) return { ok: false, reason: 'near' };
  return { ok: true, reason: '' };
}

// Which way the origin ring opens: ahead if clear, else right/left/behind. isClear(x,z) tests colliders/water.
export function pickPortalDir(pos, yaw, isClear = () => true, ahead = WARP_PORTAL_AHEAD) {
  const f = { x: -Math.sin(yaw || 0), z: -Math.cos(yaw || 0) };
  const cands = [f, { x: -f.z, z: f.x }, { x: f.z, z: -f.x }, { x: -f.x, z: -f.z }];
  for (const d of cands) {
    let ok = true;
    for (const k of [0.5, 0.8, 1, 1.25]) if (!isClear(pos.x + d.x * ahead * k, pos.z + d.z * ahead * k)) { ok = false; break; }
    if (ok) return d;
  }
  return f;
}

// Camera framing. dir = unit XZ facing (origin: toward ring; arrival: step-out direction).
// Returns three shots; side sign is chosen by the runtime with camClear().
// reach (0..1] pulls every shot in toward its subject when props block the view.
export function warpShots({ start, portal, dir, side = 1, arrival, arrivalPortal, arrivalDir, arrivalSide = 1, reach = 1, arrivalReach = 1 }) {
  const k = reach, ka = arrivalReach;
  const s = { x: -dir.z * side * k, z: dir.x * side * k };
  const gy = portal.y;
  const mid = { x: (start.x + portal.x) / 2, z: (start.z + portal.z) / 2 };
  const shotA = { cam: { x: mid.x - dir.x * 3.4 * k + s.x * 4.2, y: gy + 2.1, z: mid.z - dir.z * 3.4 * k + s.z * 4.2 }, look: { x: mid.x + dir.x * 0.6, y: gy + 1.25, z: mid.z + dir.z * 0.6 } };
  const shotA2 = { cam: { x: portal.x - dir.x * 2.2 * k + s.x * 2.5, y: gy + 1.55, z: portal.z - dir.z * 2.2 * k + s.z * 2.5 }, look: { x: portal.x, y: gy + 1.3, z: portal.z } };
  const tunnel = { cam: { x: portal.x + dir.x * 0.8, y: gy + 1.3, z: portal.z + dir.z * 0.8 }, look: { x: portal.x + dir.x * 6, y: gy + 1.3, z: portal.z + dir.z * 6 } };
  let shotB = null, shotEnd = null;
  if (arrival && arrivalPortal && arrivalDir) {
    const a = arrival, d = arrivalDir, as = { x: -d.z * arrivalSide * ka, z: d.x * arrivalSide * ka };
    shotB = { cam: { x: a.x + d.x * 3.6 * ka + as.x * 3.0, y: a.y + 1.75, z: a.z + d.z * 3.6 * ka + as.z * 3.0 }, look: { x: (a.x + arrivalPortal.x) / 2, y: a.y + 1.2, z: (a.z + arrivalPortal.z) / 2 } };
    const back = Math.max(3, 6.5 * ka);
    shotEnd = { cam: { x: a.x - d.x * back, y: a.y + 2.4, z: a.z - d.z * back }, look: { x: a.x + d.x * 4, y: a.y + 1.6, z: a.z + d.z * 4 } };
  }
  return { shotA, shotA2, tunnel, shotB, shotEnd };
}

const lerpP = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const lerpShot = (a, b, k) => ({ cam: lerpP(a.cam, b.cam, k), look: lerpP(a.look, b.look, k) });

// Camera pose at time t. startShot = where the player's camera was when the warp began.
export function warpCamera(t, startShot, shots) {
  const s = Math.max(0, Number(t) || 0);
  if (s < WARP.OPEN_END) return lerpShot(startShot, shots.shotA, easeInOut(s / WARP.OPEN_END));
  if (s < WARP.ENTER_END) return lerpShot(shots.shotA, shots.shotA2, easeInOut(span(s, WARP.OPEN_END, WARP.ENTER_END)));
  if (s < WARP.MOVE || !shots.shotB) return lerpShot(shots.shotA2, shots.tunnel, easeInOut(span(s, WARP.ENTER_END, WARP.MOVE)));
  if (s < WARP.STEP_END - 0.05) {
    // Slow drift toward the arriving player.
    const pull = { cam: lerpP(shots.shotB.cam, shots.shotB.look, 0.12), look: shots.shotB.look };
    return lerpShot(shots.shotB, pull, easeInOut(span(s, WARP.MOVE, WARP.STEP_END)));
  }
  return lerpShot(shots.shotB, shots.shotEnd, easeInOut(span(s, WARP.STEP_END - 0.05, WARP.TOTAL)));
}

// Side (+1/-1) for a shot so the camera is not inside a building. clear(x,z,y) -> bool.
export function pickCamSide(make, clear = () => true) {
  for (const side of [1, -1]) { const c = make(side); if (clear(c.x, c.z, c.y)) return side; }
  return 1;
}
// First framing whose shots all pass ok(shots): both sides at full reach, then pulled in.
export const FRAMINGS = Object.freeze([[1, 1], [-1, 1], [1, 0.65], [-1, 0.65], [1, 0.4], [-1, 0.4]]);
export function pickFraming(ok = () => true) {
  for (const [side, reach] of FRAMINGS) if (ok(side, reach)) return { side, reach };
  return { side: 1, reach: 0.4 };
}

// Target ring for a Ghost landmark: nearest clear ground within 36 m of its anchor.
export function warpArrivalTarget(lm) {
  if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.z)) return null;
  return { x: lm.x, z: lm.z, inner: 0, outer: 36 };
}

// "warp me to burn tower", "teleport to the plaza", "fast travel to IMM spire".
export function ghostWarpIntent(question, landmarks = []) {
  if (typeof question !== 'string' || question.length > 160) return null;
  const q = question.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\b(?:don't|dont|not|never|cancel|stop|how|why|what|where|when|and|then|or)\b/.test(q)) return null;
  const m = q.match(/^(?:(?:hey |ok |okay )?(?:ghost |ember ghost )?(?:please )?)(?:(?:can|could|would|will) you )?(?:please )?(?:warp|teleport|fast travel|transmat)(?: me)? to (?:the )?(.+?)(?: please)?$/);
  if (!m) return null;
  const dest = m[1].trim();
  for (const lm of landmarks) {
    if (!lm || lm.navigable === false) continue;
    const names = [lm.id, lm.name, lm.short].filter(Boolean).map(n => String(n).toLowerCase().replace(/^the /, ''));
    if (names.some(n => n === dest)) return lm.id;
  }
  return null;
}
