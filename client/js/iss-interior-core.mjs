// Enterable ISS interior: pure zero-g float logic (no three.js; unit-tested in iss-interior-core.test.mjs).
// Everything here is interior-local metres: +Y is the station's "up" (deck overhead), -Z runs down the lab.
// The free space is a union of simple convex volumes (boxes and axis-aligned cylinders); the player is a short
// upright capsule (three spheres) that is pushed back into that union and slides along the walls.
//   node (Harmony-style hub) · lab (-Z, racks + blinking panels) · crew quarters (+X) · Cupola (below the node,
//   windows down on Earth) · hatch tunnel (+Z, back to the docked CB1).

export const INTERIOR_ORIGIN = Object.freeze({ x: 0, y: 120000, z: 0 });   // far from the City and the space zone (own camera layer anyway)

export const VOLUMES = Object.freeze([
  { id: 'node', name: 'Harmony node', kind: 'box', c: [0, 0, 0], h: [2.1, 2.1, 2.1] },
  { id: 'lab', name: 'Destiny lab', kind: 'cyl', axis: 2, a: -14, b: -.5, c: [0, 0], r: 1.85 },
  { id: 'quarters', name: 'Crew quarters', kind: 'cyl', axis: 0, a: .5, b: 10, c: [0, 0], r: 1.75 },
  { id: 'cupola', name: 'Cupola', kind: 'cyl', axis: 1, a: -2.75, b: .5, c: [0, 0], r: 1.42 },
  { id: 'cupola', name: 'Cupola', kind: 'cyl', axis: 1, a: -3.38, b: -2.0, c: [0, 0], r: .9 },
  { id: 'tunnel', name: 'Hatch to CB1', kind: 'cyl', axis: 2, a: .5, b: 5.4, c: [0, 0], r: 1.15 }
].map(v => Object.freeze(v)));

export const HATCH = Object.freeze({ x: 0, y: 0, z: 5.4 });          // the CB1 hatch at the end of the tunnel
export const SPAWN = Object.freeze({ x: 0, y: 0, z: 3.3, yaw: 0, pitch: 0 });   // just inside the hatch, facing the node (-Z)
export const CUPOLA_VIEW = Object.freeze({ x: 0, y: -2.35, z: 0 });
export const BODY = Object.freeze({ r: .33, half: .5 });             // capsule: spheres at centre and ±half (feet/head)
export const FLOAT = Object.freeze({ accel: 3.2, max: 2.4, boost: 1.6, damp: .85, bounce: .2, push: 1.3, pushCool: .7, rollKick: .22, rollRight: 1.1, rollMax: .35 });
export const PROMPT_RANGE = Object.freeze({ hatch: 1.7 });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const len = (x, y, z) => Math.hypot(x, y, z);

// Closest point of one volume shrunk by r (so a sphere of radius r at that point fits inside the volume).
export function projectVolume(v, p, r) {
  if (v.kind === 'box') {
    return [0, 1, 2].map(i => clamp(p[i], v.c[i] - v.h[i] + r, v.c[i] + v.h[i] - r));
  }
  const ax = v.axis, u = ax === 0 ? 1 : 0, w = ax === 2 ? 1 : 2;   // the two radial axes
  const out = [0, 0, 0];
  out[ax] = clamp(p[ax], v.a + r, v.b - r);
  let du = p[u] - v.c[0], dw = p[w] - v.c[1]; const d = Math.hypot(du, dw), lim = Math.max(0, v.r - r);
  if (d > lim) { du *= lim / d; dw *= lim / d; }
  out[u] = v.c[0] + du; out[w] = v.c[1] + dw;
  return out;
}
// Nearest point of the free space (union of shrunk volumes): exact for a union of convex sets.
export function projectFree(p, r, vols = VOLUMES) {
  let best = null, bd = Infinity;
  for (const v of vols) {
    const q = projectVolume(v, p, r), d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
    if (d < bd) { bd = d; best = q; if (d === 0) break; }
  }
  return { p: best, d: Math.sqrt(bd) };
}
export const isFree = (p, r, vols = VOLUMES) => projectFree(p, r, vols).d < 1e-6;

export function moduleAt(p, vols = VOLUMES) {
  // the node box wins inside its walls; past a hatch ring the module you floated into takes over
  const order = ['node', 'cupola', 'tunnel', 'lab', 'quarters'];
  for (const id of order) for (const v of vols) if (v.id === id && projectVolume(v, p, 0).every((q, i) => Math.abs(q - p[i]) < 1e-6)) return v;
  return vols[0];
}

// Capsule push-out: correct the three body spheres and move the centre by the largest correction (2 passes).
export function collideBody(c, vols = VOLUMES) {
  let p = [...c], nx = 0, ny = 0, nz = 0, hit = false;
  for (let pass = 0; pass < 3; pass++) {
    let bx = 0, by = 0, bz = 0, bl = 0;
    for (const off of [0, -BODY.half, BODY.half]) {
      const s = [p[0], p[1] + off, p[2]], q = projectFree(s, BODY.r, vols);
      if (q.d > bl) { bl = q.d; bx = q.p[0] - s[0]; by = q.p[1] - s[1]; bz = q.p[2] - s[2]; }
    }
    if (bl < 1e-6) break;
    hit = true; p = [p[0] + bx, p[1] + by, p[2] + bz]; nx += bx; ny += by; nz += bz;
  }
  const l = len(nx, ny, nz) || 1;
  return { p, hit, n: hit ? [nx / l, ny / l, nz / l] : null };
}

// Camera look vector: yaw 0 looks down -Z (into the node/lab), pitch up is positive (same as space-roam-core).
export function lookDir(yaw, pitch) { const f = Math.cos(pitch); return [Math.sin(yaw) * f, Math.sin(pitch), -Math.cos(yaw) * f]; }
export function rightDir(yaw) { return [Math.cos(yaw), 0, Math.sin(yaw)]; }

export function floatState(at = SPAWN) {
  return { p: [at.x, at.y, at.z], v: [0, 0, 0], yaw: at.yaw || 0, pitch: at.pitch || 0, roll: 0, contact: 0, n: null, pushCool: 0, pushes: 0, bumps: 0 };
}

// One step of zero-g floating. input: x strafe (-1..1), y forward, up (-1..1), boost (bool).
export function stepFloat(s0, input = {}, dt = 1 / 60, vols = VOLUMES) {
  const s = { ...s0, p: [...s0.p], v: [...s0.v] };
  dt = clamp(dt, 0, .1);
  const n = Math.max(1, Math.ceil(dt / .02)), h = dt / n;
  for (let k = 0; k < n; k++) stepOnce(s, input, h, vols);
  return s;
}
function stepOnce(s, input, dt, vols) {
  const f = lookDir(s.yaw, s.pitch), r = rightDir(s.yaw);
  let ax = f[0] * (input.y || 0) + r[0] * (input.x || 0), ay = f[1] * (input.y || 0) + (input.up || 0), az = f[2] * (input.y || 0) + r[2] * (input.x || 0);
  const al = len(ax, ay, az); if (al > 1) { ax /= al; ay /= al; az /= al; }
  const boost = input.boost ? FLOAT.boost : 1, acc = FLOAT.accel * boost;
  s.v[0] += ax * acc * dt; s.v[1] += ay * acc * dt; s.v[2] += az * acc * dt;
  // push off a wall you are touching: pushing away from it gives one firm shove (handrail feel)
  s.pushCool = Math.max(0, s.pushCool - dt); s.contact = Math.max(0, s.contact - dt);
  if (s.contact > 0 && s.n && !s.pushCool && al > .3) {
    const away = (ax * s.n[0] + ay * s.n[1] + az * s.n[2]) / Math.max(al, 1e-6);
    if (away > .55) { s.v[0] += s.n[0] * FLOAT.push; s.v[1] += s.n[1] * FLOAT.push; s.v[2] += s.n[2] * FLOAT.push; s.pushCool = FLOAT.pushCool; s.pushes++; }
  }
  const damp = Math.exp(-FLOAT.damp * dt); s.v = s.v.map(x => x * damp);
  const sp = len(...s.v), max = FLOAT.max * boost * (s.pushCool > FLOAT.pushCool - .25 ? 1.5 : 1);
  if (sp > max) s.v = s.v.map(x => x * max / sp);
  const want = [s.p[0] + s.v[0] * dt, s.p[1] + s.v[1] * dt, s.p[2] + s.v[2] * dt];
  const c = collideBody(want, vols); s.p = c.p;
  if (c.hit) {
    const vn = s.v[0] * c.n[0] + s.v[1] * c.n[1] + s.v[2] * c.n[2];
    if (vn < 0) {   // soft bump: lose the inward speed (a little bounce), keep the slide
      for (let i = 0; i < 3; i++) s.v[i] -= (1 + FLOAT.bounce) * vn * c.n[i];
      if (vn < -.6) { s.bumps++; s.roll += clamp(-vn * FLOAT.rollKick, 0, .2) * (c.n[0] * r[0] + c.n[2] * r[2] >= 0 ? 1 : -1); }
    }
    s.contact = .35; s.n = c.n;
  }
  // gentle bank into strafes, then the station slowly rights you
  s.roll += (input.x || 0) * .25 * dt;
  s.roll -= s.roll * (1 - Math.exp(-FLOAT.rollRight * dt));
  s.roll = clamp(s.roll, -FLOAT.rollMax, FLOAT.rollMax);
}

export function look(s, dYaw, dPitch) {
  return { ...s, yaw: Math.atan2(Math.sin(s.yaw + dYaw), Math.cos(s.yaw + dYaw)), pitch: clamp(s.pitch + dPitch, -1.45, 1.45) };
}

// Third-person close camera that never leaves the free space: march from the head back toward the wanted
// spot and stop at the last free point. Returns the camera point and how far back it got.
export function cameraFor(s, { back = 2.2, lift = .35, rad = .16, step = .08 } = {}, vols = VOLUMES) {
  const f = lookDir(s.yaw, s.pitch), head = [s.p[0], s.p[1] + .55, s.p[2]];
  const want = [head[0] - f[0] * back, head[1] - f[1] * back + lift, head[2] - f[2] * back];
  const d = [want[0] - head[0], want[1] - head[1], want[2] - head[2]], L = len(...d) || 1;
  let ok = 0;
  if (isFree(head, rad, vols)) for (let t = step; t <= L + 1e-6; t += step) {
    const q = [head[0] + d[0] * t / L, head[1] + d[1] * t / L, head[2] + d[2] * t / L];
    if (!isFree(q, rad, vols)) break; ok = t;
  }
  ok = Math.max(0, ok - step * .5);
  return { pos: [head[0] + d[0] * ok / L, head[1] + d[1] * ok / L, head[2] + d[2] * ok / L], dist: ok, head };
}

// What the player can do where they are floating.
export function promptAt(p) {
  const dh = len(p[0] - HATCH.x, p[1] - HATCH.y, p[2] - HATCH.z);
  if (dh <= PROMPT_RANGE.hatch) return { id: 'exit', label: 'Exit hatch · back to CB1' };
  if (p[1] < -1.5 && Math.hypot(p[0], p[2]) < 1.3) return { id: 'earth', label: 'Look at Earth' };
  return null;
}
export const EARTH_PITCH = -1.32;

// Loose floating objects: drift, bounce softly off walls and get shoved when the player bumps them.
export function propsState(list) { return list.map(o => ({ p: [...o.p], v: [...(o.v || [0, 0, 0])], r: o.r || .16, spin: o.spin || 0, ang: 0, hits: 0 })); }
export function stepProps(props, player, dt, vols = VOLUMES) {
  dt = clamp(dt, 0, .1);
  for (const o of props) {
    o.p = o.p.map((x, i) => x + o.v[i] * dt); o.ang += o.spin * dt;
    const d = Math.exp(-.08 * dt); o.v = o.v.map(x => x * d);
    if (player) for (const off of [0, -BODY.half, BODY.half]) {
      const dx = o.p[0] - player.p[0], dy = o.p[1] - (player.p[1] + off), dz = o.p[2] - player.p[2], l = len(dx, dy, dz), m = o.r + BODY.r + .05;
      if (l < m && l > 1e-6) {
        const n = [dx / l, dy / l, dz / l], rel = (o.v[0] - player.v[0]) * n[0] + (o.v[1] - player.v[1]) * n[1] + (o.v[2] - player.v[2]) * n[2];
        o.p = o.p.map((x, i) => x + n[i] * (m - l));
        if (rel < .4) { o.v = o.v.map((x, i) => x + n[i] * (.4 - rel + .15)); o.spin += 1.5; o.hits++; }
      }
    }
    const q = projectFree(o.p, o.r, vols);
    if (q.d > 1e-6) {
      const n = [(q.p[0] - o.p[0]) / q.d, (q.p[1] - o.p[1]) / q.d, (q.p[2] - o.p[2]) / q.d], vn = o.v[0] * n[0] + o.v[1] * n[1] + o.v[2] * n[2];
      o.p = q.p; if (vn < 0) o.v = o.v.map((x, i) => x - 1.5 * vn * n[i]);
    }
  }
  for (let i = 0; i < props.length; i++) for (let j = i + 1; j < props.length; j++) {
    const a = props[i], b = props[j], dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2], l = len(dx, dy, dz), m = a.r + b.r;
    if (l < m && l > 1e-6) {
      const n = [dx / l, dy / l, dz / l], push = (m - l) / 2;
      a.p = a.p.map((x, k) => x - n[k] * push); b.p = b.p.map((x, k) => x + n[k] * push);
      const rel = (b.v[0] - a.v[0]) * n[0] + (b.v[1] - a.v[1]) * n[1] + (b.v[2] - a.v[2]) * n[2];
      if (rel < 0) { a.v = a.v.map((x, k) => x + n[k] * rel * .9); b.v = b.v.map((x, k) => x - n[k] * rel * .9); }
    }
  }
  return props;
}
export const PROPS = Object.freeze([
  { p: [.6, .9, -.4], v: [.02, -.01, .015], spin: .3 },
  { p: [-.8, -.5, .6], v: [-.01, .02, 0], spin: .5 },
  { p: [.3, .6, -4.5], v: [0, .015, -.02], spin: .2 },
  { p: [-.6, -.7, -7.5], v: [.02, 0, .01], spin: .4 },
  { p: [.5, .2, -10.5], v: [-.015, .01, 0], spin: .25 },
  { p: [4.5, .5, .4], v: [.01, -.02, 0], spin: .35 },
  { p: [7.4, -.6, -.3], v: [-.02, .01, .01], spin: .45 },
  { p: [0, -1.4, .3], v: [.01, .01, -.01], spin: .3 }
].map(o => Object.freeze(o)));

// Input from keys / stick / buttons, all already -1..1 (pure for the wiring test).
export function combineInput({ keys = new Set(), stick = [0, 0], upHeld = 0, downHeld = 0 } = {}) {
  const k = c => keys.has(c) ? 1 : 0;
  const x = clamp(stick[0] + k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), -1, 1);
  const y = clamp(stick[1] + k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), -1, 1);
  const up = clamp(upHeld - downHeld + k('Space') + k('KeyE') - k('ControlLeft') - k('ControlRight') - k('KeyQ') - k('KeyC'), -1, 1);
  return { x, y, up, boost: keys.has('ShiftLeft') || keys.has('ShiftRight') };
}
