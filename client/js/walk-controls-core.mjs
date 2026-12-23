// BURN City on-foot controls, as numbers (pure, no DOM). Derrik, Dec 9, 2026: walking inside Burn Station and the
// other station interiors must feel exactly like walking in the City. app.js reads these for the City itself, and the
// station interiors (burn-station-interior.mjs, iss-interior.mjs, space/pilot-station.mjs) read the same table through
// walk-controls.mjs, so a change here changes every place at once.
//
// City conventions (app.js): the thumb stick is a 120 px pad whose knob travels 50 px for full deflection; the mapping
// is linear (no curve), clamped to the unit circle, and anything above 5 % moves. One finger dragging on the 3D view
// turns the camera by 0.005 rad per px (finger right = look right, finger down = look down); on desktop a right-button
// drag turns 0.0028 rad/px and pointer lock 0.0022 rad/px; pitch is clamped to ±1.3 rad. Running is the » button
// (held) or Shift; pushing the stick to its rim only walks faster, it never switches to a run.
export const CITY_WALK = Object.freeze({
  stickSize: 120,      // px, #joy
  stickRadius: 50,     // px of knob travel for full deflection (app.js: (clientX - left - 60) / 50)
  knobSize: 50,        // px, #knob
  knobTravel: 40,      // px the knob is drawn moving at full deflection (app.js: 35 + dx * 40)
  moveDeadzone: .05,   // below this the player stands (app.js: ml > .05)
  lookTouch: .005,     // rad per px, one-finger drag on the view
  lookMouse: .0028,    // rad per px, right-button drag (desktop)
  lookLock: .0022,     // rad per px, pointer lock
  pitchMin: -1.3,
  pitchMax: 1.3,
});

const fin = v => (Number.isFinite(v) ? v : 0);

// Stick: finger offset from the pad centre (screen px, +y down) -> {x right, y down} in -1..1, exactly as app.js's #joy.
export function cityStick(dx, dy, radius = CITY_WALK.stickRadius) {
  const r = radius > 0 ? radius : CITY_WALK.stickRadius;
  let x = fin(dx) / r, y = fin(dy) / r; const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  return { x, y };
}
// Same, scaled to a pad of another size (the station pads are sized like the City's, but this keeps them honest if a
// layout shrinks one): the knob's full deflection is the same fraction of the pad as in the City (50 / 120).
export function cityStickForPad(dx, dy, padSize = CITY_WALK.stickSize) {
  const size = padSize > 0 ? padSize : CITY_WALK.stickSize;
  return cityStick(dx, dy, CITY_WALK.stickRadius * size / CITY_WALK.stickSize);
}
// Walk intent from a stick reading: forward = up on screen.
export const stickIntent = s => ({ x: fin(s?.x), forward: -fin(s?.y) });
export const moving = (x, forward) => Math.min(1, Math.hypot(fin(x), fin(forward))) > CITY_WALK.moveDeadzone;

// Look rate for a pointer kind: 'touch' | 'pen' (finger-like), 'mouse' (drag), 'lock' (pointer lock).
export function lookRate(kind = 'touch') {
  if (kind === 'mouse') return CITY_WALK.lookMouse;
  if (kind === 'lock') return CITY_WALK.lookLock;
  return CITY_WALK.lookTouch;
}
// Look delta for a drag, in the City's yaw convention (yaw grows to the LEFT: forward = (-sin yaw, -cos yaw)).
export function cityLook(dx, dy, kind = 'touch') {
  const k = lookRate(kind);
  return { yaw: -fin(dx) * k, pitch: -fin(dy) * k };
}
// The same turn for code whose yaw grows to the RIGHT (forward = (sin yaw, -cos yaw)): Burn Station, ISS, pilot ports.
export function rightYawLook(dx, dy, kind = 'touch') {
  const k = lookRate(kind);
  return { yaw: fin(dx) * k, pitch: -fin(dy) * k };
}
export const clampPitch = (p, lo = CITY_WALK.pitchMin, hi = CITY_WALK.pitchMax) => Math.max(lo, Math.min(hi, fin(p)));

// Kill switch: ?stationcontrols=classic (or =0) puts every station back on its own pre-Dec-9 controls.
export function stationControlsMode(search = '') {
  let q; try { q = new URLSearchParams(search || ''); } catch { q = new URLSearchParams(); }
  const v = (q.get('stationcontrols') || '').toLowerCase();
  return v === 'classic' || v === '0' || v === 'off' ? 'classic' : 'city';
}
export const stationControlsTest = (search = '') => { try { const q = new URLSearchParams(search || ''); return q.has('stationcontrolstest') || q.get('debug') === '1'; } catch { return false; } };
