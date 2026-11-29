// Tiny glTF (JSON + external .bin) reader/writer for the City citizen scans. No Blender, no network.
// Used by fix-leg-joints.mjs, author-walk.mjs and the tests. three.js is only used for its math.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DIR = ROOT + 'client/assets/citizens/';
export const THREE = await import(new URL('client/vendor/three/build/three.module.min.js', 'file://' + ROOT).href);
const { Matrix4, Vector3, Quaternion } = THREE;

export const CROWD = ['casual-w', 'blonde-black', 'exec-navy', 'trekker', 'elegance-black-b', 'gothic-elegance',
  'athletic-black', 'casual-m-b', 'keys-portrait', 'inked-warrior', 'patrol-officer', 'army-officer'];

const TYPES = { 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5120: Int8Array, 5122: Int16Array };
const COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function loadCitizen(id, dir = DIR) {
  const path = dir + id + '.gltf', json = JSON.parse(readFileSync(path, 'utf8'));
  const bufs = json.buffers.map(b => { const d = readFileSync(dir + decodeURIComponent(b.uri)); return new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice(); });
  const c = { id, dir, path, json, bufs, dirty: new Set() };
  c.node = name => json.nodes.findIndex(n => n.name === name);
  c.view = idx => { const a = json.accessors[idx], bv = json.bufferViews[a.bufferView], T = TYPES[a.componentType], n = COMPS[a.type];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0), buf = bufs[bv.buffer];
    if (bv.byteStride && bv.byteStride !== n * T.BYTES_PER_ELEMENT) throw new Error('strided accessor ' + idx);
    return { arr: new T(buf.buffer, buf.byteOffset + off, a.count * n), n, count: a.count, buffer: bv.buffer }; };
  c.parents = {}; json.nodes.forEach((n, i) => (n.children || []).forEach(ch => { c.parents[ch] = i; }));
  return c;
}

export const local = n => new Matrix4().compose(new Vector3(...(n.translation || [0, 0, 0])), new Quaternion(...(n.rotation || [0, 0, 0, 1])), new Vector3(...(n.scale || [1, 1, 1])));
// rest world matrix of every node (scene root at identity)
export function restWorld(c) {
  const W = {}, get = i => W[i] || (W[i] = c.parents[i] === undefined ? local(c.json.nodes[i]) : get(c.parents[i]).clone().multiply(local(c.json.nodes[i])));
  c.json.nodes.forEach((_, i) => get(i)); return W;
}
export const posOf = m => new Vector3().setFromMatrixPosition(m);

export function save(c, which = null) {
  writeFileSync(c.path, JSON.stringify(c.json, null, '\t') + '\n');
  c.json.buffers.forEach((b, i) => { if (which === null || which.includes(i)) writeFileSync(c.dir + decodeURIComponent(b.uri), c.bufs[i]); });
}

// Shoe landmarks of one foot measured on the mesh (vertices mostly weighted to that foot), in rest world space.
// The shoe's own long axis (sagittal PCA) is used, so a foot scanned toe-down (the back foot of a mid-stride scan,
// heel lifted) is measured along itself, not along the floor. restPitch > 0: toes lower than the heel.
export function shoe(c, s, W = restWorld(c)) {
  const { Vector3 } = THREE, J = c.json, prim = J.meshes[0].primitives[0], P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0);
  const fi = c.node('foot.' + s), jf = J.skins[0].joints.indexOf(fi), ank = posOf(W[fi]), pts = [];
  for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (JO.arr[i * 4 + k] === jf) w += WE.arr[i * 4 + k]; if (w > .5) pts.push(new Vector3().fromArray(P.arr, i * 3)); }
  const lo = Math.min(...pts.map(p => p.y)), foot = pts.filter(p => p.y < lo + .2 * (ank.y - lo) + .1);
  const cy = foot.reduce((a, p) => a + p.y, 0) / foot.length, cz = foot.reduce((a, p) => a + p.z, 0) / foot.length;
  let syy = 0, szz = 0, syz = 0; for (const p of foot) { syy += (p.y - cy) ** 2; szz += (p.z - cz) ** 2; syz += (p.y - cy) * (p.z - cz); }
  const th = .5 * Math.atan2(2 * syz, szz - syy);
  const along = p => (p.z - cz) * Math.cos(th) + (p.y - cy) * Math.sin(th), upv = p => (p.y - cy) * Math.cos(th) - (p.z - cz) * Math.sin(th);
  const a0 = Math.min(...foot.map(along)), a1 = Math.max(...foot.map(along)), len = a1 - a0;
  const lowIn = (f0, f1) => foot.filter(p => along(p) >= a0 + len * f0 && along(p) <= a0 + len * f1).reduce((a, b) => (upv(b) < upv(a) ? b : a));
  const heel = lowIn(0, .2).clone(), ball = lowIn(.62, .8).clone(), toe = foot.reduce((a, b) => (along(b) > along(a) ? b : a)).clone();
  // forefoot sole line (front half, lowest band): its slope compares the two feet's pitch without the heel/cuff
  const fore = foot.filter(p => along(p) > a0 + len * .45 && upv(p) < Math.min(...foot.map(upv)) + .03);
  let sz = 0, sy = 0, szz2 = 0, szy = 0; for (const p of fore) { sz += p.z; sy += p.y; szz2 += p.z * p.z; szy += p.z * p.y; }
  const n = fore.length, slope = (n * szy - sz * sy) / Math.max(1e-9, n * szz2 - sz * sz);
  return { ank, heel, ball, toe, len, restPitch: Math.atan2(heel.y - ball.y, ball.z - heel.z), forePitch: -Math.atan(slope), M: W[fi] };
}

// Put a shoe flat: turn the foot's vertices (mostly weighted to foot.<s>, below the ankle) about the ankle, about
// the left-right axis, and keep the pitch q (deg) where the most vertices touch the floor (within 8 mm of the lowest).
// Returns q and, in that flat pose relative to the ankle: heel (back-most contact), front (front-most contact), toe, lo.
export function flatFoot(c, s, W = restWorld(c)) {
  const { Vector3 } = THREE, X = new Vector3(1, 0, 0), D = Math.PI / 180, J = c.json, prim = J.meshes[0].primitives[0];
  const P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0);
  const fi = c.node('foot.' + s), jf = J.skins[0].joints.indexOf(fi), M = W[fi], ank = posOf(M), pts = [];
  for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (JO.arr[i * 4 + k] === jf) w += WE.arr[i * 4 + k]; if (w > .5 && P.arr[i * 3 + 1] < ank.y + .02) pts.push(new Vector3().fromArray(P.arr, i * 3).sub(ank)); }
  let best = null;
  for (let q = -50; q <= 50; q += .5) { const r = pts.map(p => p.clone().applyAxisAngle(X, q * D)), lo = Math.min(...r.map(p => p.y)), n = r.filter(p => p.y < lo + .008).length;
    if (!best || n > best.n || (n === best.n && Math.abs(q) < Math.abs(best.q))) best = { q, n, r, lo }; }
  const band = best.r.filter(p => p.y < best.lo + .01), low = best.r.filter(p => p.y < best.lo + .03);
  return { q: best.q, n: best.n, lo: best.lo, ank, M, heel: band.reduce((a, b) => (b.z < a.z ? b : a)), front: band.reduce((a, b) => (b.z > a.z ? b : a)), toe: low.reduce((a, b) => (b.z > a.z ? b : a)) };
}

// Where this leg's real ankle is: fit the other (reference) shoe, mirrored left-right, onto this shoe (pitch, yaw and
// translation; mean nearest-point distance) and carry the reference ankle along. The two shoes are a mirrored pair,
// so this finds the ankle of a foot scanned toe-down (heel lifted) without trusting where its pivot was put.
export function shoePoints(c, s, maxY) {
  const { Vector3 } = THREE, J = c.json, prim = J.meshes[0].primitives[0], P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0);
  const ids = new Set(['thigh', 'shin', 'foot'].map(n => J.skins[0].joints.indexOf(c.node(n + '.' + s)))), out = [];
  for (let i = 0; i < P.count; i++) { if (P.arr[i * 3 + 1] > maxY) continue; let bw = 0, bj = -1; for (let k = 0; k < 4; k++) if (WE.arr[i * 4 + k] > bw) { bw = WE.arr[i * 4 + k]; bj = JO.arr[i * 4 + k]; } if (ids.has(bj)) out.push(new Vector3().fromArray(P.arr, i * 3)); }
  return out;
}
export function fitShoe(src, srcAnk, dst) {
  const { Vector3, Quaternion, Euler } = THREE, D = Math.PI / 180;
  const sub = (a, n) => a.filter((_, i) => i % Math.max(1, Math.floor(a.length / n)) === 0);
  const S = sub(src, 160).map(p => new Vector3(-p.x, p.y, p.z)), A = new Vector3(-srcAnk.x, srcAnk.y, srcAnk.z), T = sub(dst, 500);
  const cen = a => a.reduce((m, p) => m.add(p), new Vector3()).multiplyScalar(1 / a.length), cS = cen(S), cT = cen(T);
  const nn = p => { let b = 1e9, q = null; for (const t of T) { const d = p.distanceToSquared(t); if (d < b) { b = d; q = t; } } return [Math.sqrt(b), q]; };
  const evalPose = (pitch, yaw, off) => { const q = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ')); let e = 0; const pairs = [];
    for (const p of S) { const x = p.clone().sub(cS).applyQuaternion(q).add(cT).add(off); const [d, t] = nn(x); e += d; pairs.push([x, t]); } return { e: e / S.length, q, pairs }; };
  let best = null;
  const refine = (pitch, yaw) => { let off = new Vector3(), r; for (let it = 0; it < 6; it++) { r = evalPose(pitch, yaw, off); const m = new Vector3(); for (const [x, t] of r.pairs) m.add(t.clone().sub(x)); off.add(m.multiplyScalar(1 / r.pairs.length)); } r = evalPose(pitch, yaw, off); return { ...r, pitch, yaw, off }; };
  for (let p = -45; p <= 45; p += 5) for (let y = -20; y <= 20; y += 10) { const r = refine(p * D, y * D); if (!best || r.e < best.e) best = r; }
  for (let p = -4; p <= 4; p += 1) for (let y = -6; y <= 6; y += 3) { const r = refine(best.pitch + p * D, best.yaw + y * D); if (r.e < best.e) best = r; }
  const ank = A.clone().sub(cS).applyQuaternion(best.q).add(cT).add(best.off);
  return { ank, err: best.e, pitch: best.pitch / D, yaw: best.yaw / D };
}
