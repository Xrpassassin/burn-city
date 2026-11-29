// Articulated limbs for the City's primitive event people (cops, firefighters, medics, suspects, street-show fans and
// performers; events.js). Before: one merged capsule + two stiff leg boxes, no limb motion at all (the whole body bobbed).
// Now the same ONE merged mesh per person (same material, same draw call) gets hip -> knee -> ankle legs and
// shoulder -> elbow arms, posed on the CPU by bending each part's vertices about its joints: heel strike -> foot flat
// -> toe-off, knee ~60 deg in swing and nearly straight in stance, thigh behind the hip at push-off, arms swinging
// opposite the legs with the elbow bending on the forward swing. Driven by npc-gait.mjs's distance-based phase.
// Pure (three.js math only); tested in npc-limbs.test.mjs.
import * as THREE from 'three';

const TAU = Math.PI * 2, D = Math.PI / 180;
// body layout (metres, person faces +Z, +X = their left). Joint heights for a ~1.75 m figure.
export const J = { hip: .86, knee: .47, ankle: .08, shoulder: 1.42, elbow: 1.13, hipX: .1, shX: .25 };
const PART = { body: 0, thighL: 1, shinL: 2, footL: 3, thighR: 4, shinR: 5, footR: 6, upperL: 7, foreL: 8, upperR: 9, foreR: 10 };
const smooth = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const curve = (keys, p) => { for (let i = 0; i < keys.length - 1; i++) { const [a, va] = keys[i], [b, vb] = keys[i + 1]; if (p <= b) return va + (vb - va) * smooth((p - a) / (b - a)); } return keys[keys.length - 1][1]; };

// One gait cycle for a leg, p in [0,1) with heel strike at 0 (normal adult gait, degrees): hip flexion (+ forward),
// knee flexion, ankle (foot pitch relative to the shin; + toes down)
export const legAngles = p => ({
  hip: curve([[0, 25], [.12, 22], [.5, -12], [.62, -6], [.75, 18], [.88, 28], [1, 25]], p),
  knee: curve([[0, 4], [.12, 16], [.3, 6], [.45, 5], [.62, 38], [.72, 60], [.85, 30], [.95, 3], [1, 4]], p),
  ankle: curve([[0, -2], [.08, 6], [.3, -8], [.48, -12], [.62, 16], [.72, -10], [.9, -4], [1, -2]], p),
});
// arm: shoulder flexion (+ forward) opposite the same-side leg, elbow flexion bending on the forward swing
export const armAngles = p => { const s = -Math.cos(TAU * (p - .06)); return { shoulder: 16 * s - 4, elbow: 16 + 22 * Math.max(0, s) }; };

// build the person: same look as the old merged figure (torso capsule, head, cap, belt, legs, plus arms and shoes)
export function buildPerson(colors, { colored, box }) {
  const [shirt, pants, cap, belt] = colors, parts = [], tag = (g, id) => { parts.push([g, id]); return g; };
  tag(colored(new THREE.CapsuleGeometry(.21, .5, 2, 6).translate(0, 1.12, 0), shirt), PART.body);
  tag(colored(new THREE.SphereGeometry(.15, 8, 6).translate(0, 1.66, 0), 0xc89a78), PART.body);
  tag(colored(new THREE.SphereGeometry(.17, 8, 5, 0, TAU, 0, Math.PI / 2).translate(0, 1.72, 0), cap), PART.body);
  tag(box(.36, .08, .2, 0, .85, 0, belt), PART.body);
  for (const [s, x] of [['L', J.hipX], ['R', -J.hipX]]) {
    tag(box(.14, J.hip - J.knee + .02, .16, x, (J.hip + J.knee) / 2, 0, pants), PART['thigh' + s]);
    tag(box(.12, J.knee - J.ankle, .14, x, (J.knee + J.ankle) / 2, 0, pants), PART['shin' + s]);
    tag(box(.12, .08, .26, x, .04, .05, 0x15161a), PART['foot' + s]);
  }
  for (const [s, x] of [['L', J.shX], ['R', -J.shX]]) {
    tag(box(.1, J.shoulder - J.elbow, .11, x, (J.shoulder + J.elbow) / 2, 0, shirt), PART['upper' + s]);
    tag(box(.09, .28, .1, x, J.elbow - .14, 0, shirt), PART['fore' + s]);
    tag(box(.085, .09, .1, x, J.elbow - .32, 0, 0xc89a78), PART['fore' + s]);   // hand rides the forearm
  }
  const geos = parts.map(([g]) => g), part = new Uint8Array(geos.reduce((n, g) => n + g.attributes.position.count, 0));
  let o = 0; parts.forEach(([g, id]) => { part.fill(id, o, o + g.attributes.position.count); o += g.attributes.position.count; });
  return { geos, part };
}

const M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4(), V = new THREE.Vector3();
const about = (out, x, y, z, angle) => out.multiply(T.makeTranslation(x, y, z)).multiply(R.makeRotationX(angle)).multiply(T.makeTranslation(-x, -y, -z));
// world-of-figure matrices for each part from the pose (rotation about X: forward swing of a hanging limb = negative)
export function partMatrices(pose, out = Array.from({ length: 11 }, () => new THREE.Matrix4())) {
  out[0].identity();
  for (const [s, sx, o] of [['L', J.hipX, 1], ['R', -J.hipX, 4]]) {
    const L = pose.legs[s];
    out[o].identity(); about(out[o], sx, J.hip, 0, -L.hip * D);
    out[o + 1].copy(out[o]); about(out[o + 1], sx, J.knee, 0, L.knee * D);
    out[o + 2].copy(out[o + 1]); about(out[o + 2], sx, J.ankle, 0, L.ankle * D);
  }
  for (const [s, sx, o] of [['L', J.shX, 7], ['R', -J.shX, 9]]) {
    const A = pose.arms[s];
    out[o].identity(); about(out[o], sx, J.shoulder, 0, -A.shoulder * D);
    out[o + 1].copy(out[o]); about(out[o + 1], sx, J.elbow, 0, -A.elbow * D);
  }
  return out;
}

// pose for a body at gait phase ph (0..1, left heel strike at 0) and walk weight w (0 standing .. 1 walking)
export function poseAt(ph, w) {
  const legs = {}, arms = {};
  for (const [s, off] of [['L', 0], ['R', .5]]) { const p = (ph + off) % 1, l = legAngles(p), a = armAngles(p);
    legs[s] = { hip: l.hip * w, knee: 3 + (l.knee - 3) * w, ankle: l.ankle * w }; arms[s] = { shoulder: a.shoulder * w, elbow: 12 + (a.elbow - 12) * w }; }
  return { legs, arms };
}

// how far the lowest point of the posed legs sits above (+) or below (-) the floor; the body is lifted by -this
export function footDrop(mats, rest, part) {
  let lo = 1e9; for (let i = 0; i < part.length; i++) { const k = part[i]; if (k !== 3 && k !== 6) continue; V.fromArray(rest, i * 3).applyMatrix4(mats[k]); if (V.y < lo) lo = V.y; } return lo;
}

// write the posed positions/normals of one person's geometry from its rest arrays
const NM = Array.from({ length: 11 }, () => new THREE.Matrix3());
export function applyPose(geo, rest, restN, part, mats, lift = 0) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array;
  for (let k = 1; k < 11; k++) NM[k].getNormalMatrix(mats[k]);
  for (let i = 0; i < part.length; i++) { const k = part[i];
    if (k === 0) { P[i * 3] = rest[i * 3]; P[i * 3 + 1] = rest[i * 3 + 1] + lift; P[i * 3 + 2] = rest[i * 3 + 2]; continue; }
    V.fromArray(rest, i * 3).applyMatrix4(mats[k]); P[i * 3] = V.x; P[i * 3 + 1] = V.y + lift; P[i * 3 + 2] = V.z;
    V.fromArray(restN, i * 3).applyMatrix3(NM[k]).normalize(); N[i * 3] = V.x; N[i * 3 + 1] = V.y; N[i * 3 + 2] = V.z; }
  geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
}
