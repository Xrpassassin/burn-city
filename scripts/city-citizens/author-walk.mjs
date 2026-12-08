#!/usr/bin/env node
// City citizens: author a human walk cycle straight onto each scan's rig. ANIMATION ONLY (Walk clip).
//
//   node scripts/city-citizens/author-walk.mjs [--check] [model-id ...]
//
// Replaces the Blender-authored Walk of scripts/city-citizens/citizen_gait.py (#635), which looked robotic:
// thighs never went behind the hip (hip angle 0..+55 deg: every step a high-knee march), knees bent 72-93 deg in
// swing and 30-50 deg in stance on one leg (a crouching limp, see fix-leg-joints.mjs), elbows locked (6 deg of
// motion), and the police/army officers on an older clip with a 76 deg hip swing and an 8 cm head bob.
// Run fix-leg-joints.mjs first. Then rebake the far LOD with bake-far-walk.mjs.
//
// Model frame: +Y up, +Z forward, +X the person's left; ground y = 0. One cycle = two steps, left heel strike at
// phase 0, right at 0.5. Sagittal targets follow normal adult gait (Winter, Perry): stance knee 3-5 deg at heel
// strike, ~15 deg loading response, ~4 deg mid/terminal stance, ~38 deg at toe-off; swing knee peak ~60 deg at
// ~73 % of the cycle, full extension before the next strike; hip +25..30 deg at strike to -10..-12 deg at
// toe-off; foot: heel strike toes-up, foot flat, heel rise about the ball, toe-off ~20 deg; pelvis rotation,
// list and lateral shift; thorax counter-rotation; arms swing opposite the legs with the elbow lagging and bending
// more on the forward swing (15-40 deg); head kept level and steady.
// Stance feet are planted exactly: the contact point (heel, then sole, then ball) moves back at ground speed,
// so with the runtime's distance-driven phase (phase += distance / strideMetersPerCycle) nothing slides.
import { writeFileSync } from 'node:fs';
import { CROWD, THREE, loadCitizen, restWorld, posOf, save, shoe } from './citizen-gltf.mjs';
const { Vector3, Quaternion, Matrix4, Object3D } = THREE;

export const FRAMES = 32;           // keys per cycle (+1 closing key); LINEAR, 1 s long
const TAU = Math.PI * 2, D = Math.PI / 180;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const clamp01 = u => Math.min(1, Math.max(0, u));
const smooth = u => { u = clamp01(u); return u * u * (3 - 2 * u); };
const minJerk = u => { u = clamp01(u); return u * u * u * (10 - 15 * u + 6 * u * u); };
const lerp = (a, b, t) => a + (b - a) * t;
// piecewise-smooth curve through [phase, value] keys (smoothstep between keys)
const curve = (keys, p) => { for (let i = 0; i < keys.length - 1; i++) { const [a, va] = keys[i], [b, vb] = keys[i + 1]; if (p <= b) return lerp(va, vb, smooth((p - a) / (b - a))); } return keys[keys.length - 1][1]; };

// Gait profiles. stride = metres per cycle per metre of hip-joint height (the rig's leg: build_citizen.py puts
// the hip pivots at ~47 % of the height, so a stride scaled by body height overreaches; ~1.5 x leg is a normal
// adult walk at ~1.2-1.3 m/s). width = half the step width (x height).
// Men: upright, relaxed long stride, fuller arm swing. Women: narrower line, more pelvis list/rotation.
// Heels: shorter step, feet near one line, little heel rocker (the heel tip lands nearly flat), straighter knee.
const BASE = {
  m: { stride: 1.50, duty: .61, width: .030, kneeLoad: 15, kneeSwing: 60, hipFlex: 27, heel: 18, toeOff: 22, lift: .014,
       yaw: 4.5, list: 4.0, shift: .012, tilt: 4, lean: 2.5, chestYaw: 6.5, chestList: 2.5,
       arm: 17, armBack: 6, elbow: 16, elbowSwing: 24, abduct: 4 },
  f: { stride: 1.45, duty: .61, width: .022, kneeLoad: 14, kneeSwing: 60, hipFlex: 26, heel: 16, toeOff: 24, lift: .013,
       yaw: 6.0, list: 5.5, shift: .014, tilt: 4, lean: 1.5, chestYaw: 5.0, chestList: 3.0,
       arm: 14, armBack: 5, elbow: 18, elbowSwing: 20, abduct: 3 },
};
const HEELS = { stride: 1.32, width: .012, kneeLoad: 9, kneeSwing: 55, hipFlex: 24, heel: 6, toeOff: 14, yaw: 7, list: 6.5 };
export const GAIT = {
  'casual-w': { sex: 'f' },                                               // sneakers, jeans
  'blonde-black': { sex: 'f', stride: 1.42, list: 6 },                     // ankle boots
  'elegance-black-b': { sex: 'f', heels: true },                          // stilettos
  'gothic-elegance': { sex: 'f', heels: true, stride: 1.26 },              // platform heels, long coat
  'athletic-black': { sex: 'f', stride: 1.50, arm: 16, kneeSwing: 62 },    // trainers: brisk
  'exec-navy': { sex: 'm', arm: 14, chestYaw: 5.5 },                      // suit: a touch reserved
  'trekker': { sex: 'm', width: .034, stride: 1.53 },                      // boots: long easy stride
  'casual-m-b': { sex: 'm', hold: 'R' },                                  // right hand in pocket
  'keys-portrait': { sex: 'm', hold: 'R', chestYaw: 7.5 },                // keys in the right hand: swagger
  'inked-warrior': { sex: 'm', width: .036, abduct: 7, arm: 19 },         // broad build
  'patrol-officer': { sex: 'm', arm: 13, lean: 1.5 },                     // duty belt: arms a little out
  'army-officer': { sex: 'm', arm: 15, lean: 1, stride: 1.48 },            // upright bearing
};
export function gaitFor(id) {
  const g = GAIT[id] || { sex: 'm' }, p = { ...BASE[g.sex] };
  if (g.heels) Object.assign(p, HEELS);
  for (const k in g) if (!['sex', 'heels'].includes(k)) p[k] = g[k];
  return p;
}
export const strideFor = (id, hipY) => +(gaitFor(id).stride * hipY).toFixed(4);

// ---------- rig ----------
function buildRig(c) {
  const J = c.json, objs = J.nodes.map(n => { const o = new Object3D(); o.name = n.name; o.position.fromArray(n.translation || [0, 0, 0]); o.quaternion.fromArray(n.rotation || [0, 0, 0, 1]); o.scale.fromArray(n.scale || [1, 1, 1]); return o; });
  J.nodes.forEach((n, i) => (n.children || []).forEach(ch => objs[i].add(objs[ch])));
  const root = new Object3D(); J.scenes[J.scene || 0].nodes.forEach(i => root.add(objs[i]));
  const by = name => objs[c.node(name)];
  const rest = objs.map(o => ({ p: o.position.clone(), q: o.quaternion.clone() }));
  root.updateMatrixWorld(true);
  return { root, objs, by, rest, reset() { objs.forEach((o, i) => { o.position.copy(rest[i].p); o.quaternion.copy(rest[i].q); }); root.updateMatrixWorld(true); } };
}
const wq = o => o.getWorldQuaternion(new Quaternion());
const wpos = o => o.getWorldPosition(new Vector3());
// set a bone's WORLD rotation
function setWorldQ(o, q) { const pq = wq(o.parent); o.quaternion.copy(pq.invert().multiply(q)); o.updateMatrixWorld(true); }
// rotate a bone in world space by dq (about its own pivot)
function rotWorld(o, dq) { setWorldQ(o, dq.clone().multiply(wq(o))); }
// turn a bone so the direction from it to `childPos` (its child joint) points along dir
function aim(o, child, dir) { const cur = wpos(child).sub(wpos(o)).normalize(); rotWorld(o, new Quaternion().setFromUnitVectors(cur, dir.clone().normalize())); }
const qAxis = (axis, a) => new Quaternion().setFromAxisAngle(axis, a);

// foot geometry from the mesh: heel / ball / toe points in each foot bone's local frame (bind = rest here)
export function footGeo(c, W) {
  // Each foot's heel / ball / toe in its bone's frame, found by putting the shoe flat: turn the foot's vertices about
  // the ankle (-50..50 deg, about the left-right axis) and keep the pitch where the most sole vertices touch the
  // floor (within 8 mm of the lowest). Robust to a foot scanned toe-down and to trouser cuffs (they never touch).
  const J = c.json, prim = J.meshes[0].primitives[0], P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0), out = {};
  for (const s of 'LR') {
    const fi = c.node('foot.' + s), jf = J.skins[0].joints.indexOf(fi), M = W[fi], ank = posOf(M), pts = [];
    for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (JO.arr[i * 4 + k] === jf) w += WE.arr[i * 4 + k]; if (w > .5 && P.arr[i * 3 + 1] < ank.y + .02) pts.push(new Vector3().fromArray(P.arr, i * 3).sub(ank)); }
    let best = null;
    for (let q = -50; q <= 50; q += .5) { const r = pts.map(p => p.clone().applyAxisAngle(X, q * D)), lo = Math.min(...r.map(p => p.y)), n = r.filter(p => p.y < lo + .008).length;
      if (!best || n > best.n || (n === best.n && Math.abs(q) < Math.abs(best.q))) best = { q, n, r, lo }; }
    const band = best.r.filter(p => p.y < best.lo + .01), low = best.r.filter(p => p.y < best.lo + .03);
    const heel = band.reduce((a, b) => (b.z < a.z ? b : a)), front = band.reduce((a, b) => (b.z > a.z ? b : a)), toe = low.reduce((a, b) => (b.z > a.z ? b : a));
    const ball = heel.clone().lerp(front, .8); ball.y = best.lo;   // where the sole bends at heel rise
    const back = v => v.clone().applyAxisAngle(X, -best.q * D).add(ank).applyMatrix4(M.clone().invert());
    out[s] = { ank, heel: back(heel), ball: back(ball), toe: back(toe), restPitch: -best.q * D, M, contact: best.n };
  }
  return out;
}

// triangles welding each arm (forearm/hand) to the legs or pelvis (dominant-bone test)
export function weldedArms(c) {
  const J = c.json, prim = J.meshes[0].primitives[0], JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0), joints = J.skins[0].joints;
  const idx = c.view(prim.indices).arr, dom = new Int32Array(JO.count);
  for (let i = 0; i < JO.count; i++) { let bw = -1; for (let k = 0; k < 4; k++) if (WE.arr[i * 4 + k] > bw) { bw = WE.arr[i * 4 + k]; dom[i] = JO.arr[i * 4 + k]; } }
  const J0 = n => joints.indexOf(c.node(n)), leg = new Set([J0('thigh.L'), J0('thigh.R'), J0('hips')]), out = { L: 0, R: 0 };
  const arm = { L: new Set([J0('forearm.L'), J0('hand.L')]), R: new Set([J0('forearm.R'), J0('hand.R')]) };
  for (let t = 0; t < idx.length; t += 3) { const d = [dom[idx[t]], dom[idx[t + 1]], dom[idx[t + 2]]];
    for (const s of 'LR') if (d.some(x => arm[s].has(x)) && d.some(x => leg.has(x))) out[s]++; }
  return out;
}

export function authorWalk(c) {
  const id = c.id, G = gaitFor(id), W = restWorld(c), rig = buildRig(c), B = n => rig.by(n);
  const prim = c.json.meshes[0].primitives[0], H = Math.max(...c.view(prim.attributes.POSITION).arr.filter((_, i) => i % 3 === 1));
  const hipY = (posOf(W[c.node('thigh.L')]).y + posOf(W[c.node('thigh.R')]).y) / 2;
  const F = footGeo(c, W), stride = strideFor(id, hipY), duty = G.duty, half = stride * duty / 2;
  const legs = {}; for (const s of 'LR') { const h = posOf(W[c.node('thigh.' + s)]), k = posOf(W[c.node('shin.' + s)]), a = posOf(W[c.node('foot.' + s)]); legs[s] = { up: h.distanceTo(k), lo: k.distanceTo(a), hip0: h }; }
  const cx = (legs.L.hip0.x + legs.R.hip0.x) / 2, hipZ = (legs.L.hip0.z + legs.R.hip0.z) / 2;
  const width = G.width * H;
  // Hands scanned touching the thigh are welded to it in the mesh (triangles joining a hand vertex to a thigh vertex):
  // that side swings less and around its scanned angle, so the weld stretches as little as possible.
  const fused = weldedArms(c), armK = {}, armC = {};
  for (const s of 'LR') { armK[s] = Math.max(.55, 1 - fused[s] / 200); armC[s] = fused[s] > 20 ? 1 : .35; }
  const hipAxis = posOf(W[c.node('thigh.L')]).sub(posOf(W[c.node('thigh.R')])).normalize(), level = new Quaternion().setFromUnitVectors(hipAxis, X);
  // foot orientation in world: rest foot turned so its heel-ball line is level, then pitched (> 0 toes down) about
  // the person's left-right axis
  const footQ = (s, pitch) => qAxis(X, pitch).multiply(qAxis(X, -F[s].restPitch)).multiply(new Quaternion().setFromRotationMatrix(F[s].M));
  const pointW = (s, pitch, local) => local.clone().applyQuaternion(footQ(s, pitch));     // ankle -> point, world
  // stance: where the ankle must be so the contact point sits on the ground at z
  const ankleFor = (s, kind, contactZ, x, pitch) => { const r = pointW(s, pitch, F[s][kind]); return new Vector3(x - 0 * r.x, -r.y, contactZ - r.z); };
  // mid-foot (heel/ball middle) under the hip joint at mid-stance
  const mid = s => (F[s].heel.clone().add(F[s].ball)).multiplyScalar(.5);
  const HS = .10, FF = .38;   // fractions of the CYCLE: heel rocker ends, heel rise starts (toe-off at duty)
  function stance(s, p) {     // p in [0, duty]
    const sgn = s === 'L' ? 1 : -1, x = cx + sgn * width;
    // planted body point moves back at ground speed: the mid-foot passes under the hip at mid-stance
    const travel = half - p * stride;                                  // + ahead of the hip
    const heelZ = hipZ + travel - (pointW(s, 0, mid(s)).z - pointW(s, 0, F[s].heel).z);
    const heelPitch = -G.heel * D;
    if (p < HS) { const pitch = heelPitch * (1 - smooth(p / HS)); return { a: ankleFor(s, 'heel', heelZ, x, pitch), pitch }; }
    // flat: heel and ball on the ground, moving back with it
    if (p < FF) return { a: ankleFor(s, 'heel', heelZ, x, 0), pitch: 0 };
    // heel rise: pivot about the ball, which stays where the flat foot put it
    const w = (p - FF) / (duty - FF), pitch = G.toeOff * D * Math.pow(smooth(w), 1.1);
    const ballZ = heelZ + (pointW(s, 0, F[s].ball).z - pointW(s, 0, F[s].heel).z);
    return { a: ankleFor(s, 'ball', ballZ, x, pitch), pitch };
  }
  // the planted point really moves back at ground speed: heel position during the rocker is the ground point under it
  // (stance() above already gives heelZ moving at -stride per cycle)

  // ---- pass 1: pelvis height from the stance knee targets
  const kneeTarget = p => curve([[0, 4], [.10, G.kneeLoad], [.20, G.kneeLoad - 3], [.30, 5], [.40, 4]], p) * D;   // early/mid stance
  const pelvisAt = (phase, dz, hipShift) => {     // pose trunk, return hip joint world positions
    poseTrunk(phase, dz, hipShift); return { L: wpos(B('thigh.L')), R: wpos(B('thigh.R')) };
  };
  function poseTrunk(phase, dz, dzExtra = 0) {
    rig.reset();
    const c1 = Math.cos(TAU * phase), s1 = Math.sin(TAU * phase);   // c1 = +1 at left heel strike, s1 = +1 at left mid-stance
    const hips = B('hips');
    // translation: lateral shift over the stance foot, vertical from the legs
    const pw = hips.parent.matrixWorld.clone().invert();
    const world = wpos(hips).add(new Vector3(G.shift * H * s1, dz + dzExtra, 0)); hips.position.copy(world.applyMatrix4(pw)); hips.updateMatrixWorld(true);
    // pelvis: rotates forward with the swinging leg (left hip forward at left heel strike), lists (drops on the
    // swing side), small anterior tilt
    // a scan standing mid-stride has its pelvis turned and dropped on the back-leg side (fix-leg-joints.mjs puts that
    // hip pivot where it really is); level it first so both hip joints sit side by side, then walk
    rotWorld(hips, qAxis(Y, -G.yaw * D * c1).multiply(qAxis(Z, G.list * D * s1)).multiply(qAxis(X, G.tilt * D * .25)).multiply(level));
    rotWorld(B('spine'), level.clone().invert());
    // spine/chest: counter-rotate the shoulders against the pelvis, counter-list, slight forward lean
    rotWorld(B('spine'), qAxis(Y, G.yaw * D * c1 * .55).multiply(qAxis(Z, -G.list * D * s1 * .55)).multiply(qAxis(X, G.lean * D)));
    rotWorld(B('chest'), qAxis(Y, G.chestYaw * D * c1 * .6).multiply(qAxis(Z, -G.chestList * D * s1)));
    // neck/head: world orientation held at rest (gaze level and forward), with the faintest follow
    const headRest = new Quaternion().setFromRotationMatrix(W[c.node('head')]), neckRest = new Quaternion().setFromRotationMatrix(W[c.node('neck')]);
    setWorldQ(B('neck'), qAxis(Y, G.chestYaw * D * c1 * .15).multiply(neckRest));
    setWorldQ(B('head'), qAxis(Y, G.yaw * D * c1 * .1).multiply(headRest));
  }
  // two-bone IK: thigh/shin/foot so the ankle reaches `a` (clamped), knee bending forward, foot at world rotation q
  const kneeDir = new Vector3(0, 0, 1);
  function legIK(s, a, footPitch) {
    const th = B('thigh.' + s), sh = B('shin.' + s), ft = B('foot.' + s), L = legs[s];
    const hip = wpos(th), ray = a.clone().sub(hip), d = Math.min(ray.length(), L.up + L.lo - 1e-4), dir = ray.clone().normalize();
    const along = (L.up * L.up - L.lo * L.lo + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, L.up * L.up - along * along));
    const sgn = s === 'L' ? 1 : -1, bend = kneeDir.clone().add(new Vector3(sgn * .08, 0, 0)).sub(dir.clone().multiplyScalar(kneeDir.dot(dir))).normalize();
    const knee = hip.clone().add(dir.clone().multiplyScalar(along)).add(bend.multiplyScalar(hgt));
    aim(th, sh, knee.clone().sub(hip)); aim(sh, ft, hip.clone().add(dir.multiplyScalar(d)).sub(knee));
    setWorldQ(ft, footQ(s, footPitch));
    return { knee, reach: ray.length() - d };
  }
  // the shoe vertices (mostly skinned to the foot, with their full skin), subsampled: exact floor checks on the skinned
  // mesh. (Shoe-heel vertices skinned mostly to the shin are left out on purpose: lifting the leg for them would keep
  // the knee bent through stance; they dip at most ~2 cm, see citizens-human-gait.test.mjs.)
  const low = {}; { const J = c.json, prim = J.meshes[0].primitives[0], P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0), joints = J.skins[0].joints;
    const side = { L: new Set([joints.indexOf(c.node('foot.L'))]), R: new Set([joints.indexOf(c.node('foot.R'))]) };
    for (const s of 'LR') { const pts = [];
      for (let i = 0; i < P.count; i++) { if (P.arr[i * 3 + 1] > .1 * H) continue; let w = 0; for (let k = 0; k < 4; k++) if (side[s].has(JO.arr[i * 4 + k])) w += WE.arr[i * 4 + k]; if (w < .5) continue;
        pts.push({ p: new Vector3().fromArray(P.arr, i * 3), j: [0, 1, 2, 3].map(k => JO.arr[i * 4 + k]), w: [0, 1, 2, 3].map(k => WE.arr[i * 4 + k]) }); }
      low[s] = pts.filter((_, i) => i % Math.max(1, Math.floor(pts.length / 300)) === 0); }
    low.bones = joints.map(n => rig.objs[n]); low.ibm = joints.map(n => W[n].clone().invert()); }
  const soleLow = s => { const mats = new Map(), m = new Matrix4(), v = new Vector3(), acc = new Vector3(); let lo = 1e9;
    const M = j => mats.get(j) || (mats.set(j, low.bones[j].matrixWorld.clone().multiply(low.ibm[j])), mats.get(j));
    for (const q of low[s]) { acc.set(0, 0, 0); for (let k = 0; k < 4; k++) if (q.w[k]) acc.add(v.copy(q.p).applyMatrix4(M(q.j[k])).multiplyScalar(q.w[k])); lo = Math.min(lo, acc.y); } return lo; };
  const kneeFlex = (s) => { const h = wpos(B('thigh.' + s)), k = wpos(B('shin.' + s)), a = wpos(B('foot.' + s)); return k.clone().sub(h).angleTo(a.clone().sub(k)); };

  const N = FRAMES;
  // hip height so the leg in early/mid stance has its target knee bend (law of cosines), both halves averaged so
  // the two steps match; never higher than the trailing leg (in double support, still on its ball) can reach
  const hipH = [], cap = [];
  for (let f = 0; f < N; f++) {
    const ph = f / N; const hp = pelvisAt(ph, 0);
    let want = 0, n = 0, lim = 1e9;
    for (const s of 'LR') {
      const p = (ph + (s === 'L' ? 0 : .5)) % 1; if (p >= duty) continue;
      const { a } = stance(s, p), L = legs[s], hip = hp[s];
      const dx = a.x - hip.x, dzz = a.z - hip.z;
      const reach = L.up + L.lo - 1e-3; lim = Math.min(lim, a.y + Math.sqrt(Math.max(0, reach * reach - dx * dx - dzz * dzz)) - hip.y);
      if (p <= .40) { const k = kneeTarget(p), d = Math.sqrt(L.up * L.up + L.lo * L.lo + 2 * L.up * L.lo * Math.cos(k)); want += a.y + Math.sqrt(Math.max(0, d * d - dx * dx - dzz * dzz)) - hip.y; n++; }
    }
    hipH.push(n ? want / n : lim); cap.push(lim);
  }
  // same path for both steps, smoothed (circular), never above what the planted legs allow
  const sym = hipH.map((v, k) => (v + hipH[(k + N / 2) % N]) / 2), capS = cap.map((v, k) => Math.min(v, cap[(k + N / 2) % N]));
  const dz = sym.map((_, k) => { let a = 0; for (const [j, w] of [[-2, .1], [-1, .2], [0, .4], [1, .2], [2, .1]]) a += Math.min(sym[(k + j + N) % N], capS[(k + j + N) % N]) * w; return Math.min(a, capS[k]); });

  // ---- swing: hip and knee angle curves between the toe-off and heel-strike poses (FK in the leg plane), then IK
  // to the resulting ankle so stance and swing share one solver
  const sagittal = (s, hipPos, a) => { const L = legs[s], v = a.clone().sub(hipPos), d = Math.min(v.length(), L.up + L.lo - 1e-4);
    const kf = Math.PI - Math.acos(Math.min(1, Math.max(-1, (L.up * L.up + L.lo * L.lo - d * d) / (2 * L.up * L.lo))));
    const inner = Math.acos(Math.min(1, Math.max(-1, (L.up * L.up + d * d - L.lo * L.lo) / (2 * L.up * d))));
    const lineAng = Math.atan2(v.z, -v.y); return { hip: lineAng + inner, knee: kf, x: a.x }; };   // hip: thigh angle from vertical, + forward
  const fromAngles = (s, hipPos, hipA, kneeA, x) => { const L = legs[s], kz = Math.sin(hipA) * L.up, ky = -Math.cos(hipA) * L.up, sa = hipA - kneeA;
    return new Vector3(x, hipPos.y + ky - Math.cos(sa) * L.lo, hipPos.z + kz + Math.sin(sa) * L.lo); };

  const tracks = rig.objs.map(() => []), hipsT = []; const hipsIdx = c.node('hips');
  const report = { knee: { L: [], R: [] } };
  for (let f = 0; f <= N; f++) {
    const ph = (f % N) / N;
    poseTrunk(ph, dz[f % N]);
    for (const s of 'LR') {
      const p = (ph + (s === 'L' ? 0 : .5)) % 1;
      if (p < duty) { const { a, pitch } = stance(s, p); legIK(s, a, pitch);
        // the shoe has no toe joint: at heel rise its tip would dip into the floor, so lift by the dip (pivot on the tip)
        const lo = soleLow(s); if (lo < -.002) legIK(s, a.clone().add(new Vector3(0, -lo, 0)), pitch); continue; }
      // swing
      const u = (p - duty) / (1 - duty), hipPos = wpos(B('thigh.' + s));
      const st0 = stance(s, duty - 1e-4), st1 = stance(s, 0);
      // the start/end poses in this frame's hip frame (relative to the hip joint): toe-off foot travels with the
      // ground, so evaluate both at their own phase relative to the current hip
      const a0 = st0.a, a1 = st1.a;   // where the foot left the ground and where it will land (hip frame)
      const s0 = sagittal(s, hipPos, a0), s1 = sagittal(s, hipPos, a1);
      // hip: from extension through to slight over-flexion late in swing, then settle on the strike angle
      const over = 3 * D, eo = x => { x = clamp01(x); return .5 * (1 - (1 - x) ** 2) + .5 * minJerk(x); }, hipA = u < .8 ? lerp(s0.hip, s1.hip + over, eo(u / .8)) : lerp(s1.hip + over, s1.hip, smooth((u - .8) / .2));   // the thigh is already swinging forward at toe-off
      // knee: flex to the peak ~1/3 into swing (foot clears the ground behind), then extend fully before strike
      const K = G.kneeSwing * D, kneeA = u < .32 ? lerp(s0.knee, K, Math.sin(u / .32 * Math.PI / 2)) : lerp(K, s1.knee, minJerk((u - .32) / .6));
      const a = fromAngles(s, hipPos, hipA, kneeA, lerp(s0.x, s1.x, smooth(u)) + (s === 'L' ? 1 : -1) * .006 * H * Math.sin(Math.PI * u));
      // foot: from toe-off pitch to level by mid-swing (toes up for clearance), then set up the heel strike
      const pitch = st0.pitch * (1 - smooth(u / .4)) - 6 * D * Math.sin(Math.PI * clamp01(u / .85)) + st1.pitch * smooth((u - .55) / .45);
      legIK(s, a, pitch);
      // toe clearance: lift the foot if any sole point would touch the ground mid-swing
      { const lo = soleLow(s), need = Math.max(0, G.lift * H * Math.sin(Math.PI * u)) - lo; if (need > 0) legIK(s, a.clone().add(new Vector3(0, need, 0)), pitch); }
    }
    // arms: swing opposite the same-side leg (pendulum, elbow lags), elbows bend more on the forward swing
    for (const s of 'LR') {
      const p = (ph + (s === 'L' ? 0 : .5)) % 1, sgn = s === 'L' ? 1 : -1;
      const ua = B('upperarm.' + s), fa = B('forearm.' + s), hd = B('hand.' + s);
      const chestQ = wq(B('chest')), chestRest = new Quaternion().setFromRotationMatrix(W[c.node('chest')]);
      const toChest = chestQ.clone().multiply(chestRest.clone().invert());   // how far the chest has turned from rest
      const restUp = posOf(W[c.node('forearm.' + s)]).sub(posOf(W[c.node('upperarm.' + s)])).normalize();
      if (id === 'casual-m-b' && s === 'R') {
        // This scan's right hand actually touches the trouser pocket. Move its
        // wrist with the upper thigh, not with the turning chest. Solve the
        // elbow so both limbs keep their lengths and nothing stretches.
        const pocket = B('thigh.R'), pocketRest = W[c.node('thigh.R')];
        const q0 = n => new Quaternion().setFromRotationMatrix(W[c.node(n)]);
        const sh0 = posOf(W[c.node('upperarm.R')]), elbow0 = posOf(W[c.node('forearm.R')]), wrist0 = posOf(W[c.node('hand.R')]);
        const sh = wpos(ua), wrist = pocket.localToWorld(wrist0.clone().applyMatrix4(pocketRest.clone().invert()));
        const line = wrist.clone().sub(sh), u = sh0.distanceTo(elbow0), l = elbow0.distanceTo(wrist0);
        const reach = Math.max(Math.abs(u-l)+.0001,Math.min(line.length(),u+l-.0001));
        const d = line.normalize();
        const bend = elbow0.clone().sub(sh0).applyQuaternion(toChest);
        bend.addScaledVector(d,-bend.dot(d)).normalize();
        const along = (u*u-l*l+reach*reach)/(2*reach);
        const elbow = sh.clone().addScaledVector(d,along).addScaledVector(bend,Math.sqrt(Math.max(0,u*u-along*along)));
        aim(ua,fa,elbow.clone().sub(sh));
        aim(fa,hd,sh.clone().addScaledVector(d,reach).sub(wpos(fa)));
        setWorldQ(hd,wq(pocket).multiply(q0('thigh.R').invert()).multiply(q0('hand.R')));
        continue;
      }
      if (G.hold === s) {   // hand holding a prop keeps its scanned grip
        setWorldQ(ua, toChest.clone().multiply(new Quaternion().setFromRotationMatrix(W[c.node('upperarm.' + s)])));
        rotWorld(ua, qAxis(X, -2 * D * Math.cos(TAU * (p - .05))));
        setWorldQ(fa, wq(ua).multiply(new Quaternion().setFromRotationMatrix(W[c.node('upperarm.' + s)]).invert()).multiply(new Quaternion().setFromRotationMatrix(W[c.node('forearm.' + s)])));
        setWorldQ(hd, wq(fa).multiply(new Quaternion().setFromRotationMatrix(W[c.node('forearm.' + s)]).invert()).multiply(new Quaternion().setFromRotationMatrix(W[c.node('hand.' + s)])));
        continue;
      }
      // upper arm: keep the scan's sideways angle (clears the hips), replace the forward/back angle by the swing
      const side = Math.atan2(restUp.x * sgn, -restUp.y), restSag = Math.atan2(restUp.z, -restUp.y);
      const swing = armC[s] * restSag + armK[s] * (-G.arm * D * Math.cos(TAU * (p - .06)) - G.armBack * D);   // + forward
      const ab = Math.max(side, G.abduct * D), up = new Vector3(sgn * Math.sin(ab), -Math.cos(ab), 0).applyAxisAngle(X, -swing).applyQuaternion(qAxis(Y, G.chestYaw * .6 * D * Math.cos(TAU * ph)));
      aim(ua, fa, up);
      // elbow: relaxed bend + more as the arm comes forward, lagging the shoulder
      const lag = -Math.cos(TAU * (p - .16)), flex = (G.elbow + G.elbowSwing * Math.max(0, lag) * .9 + 3 * Math.max(0, -lag)) * D;
      const hinge = new Vector3().crossVectors(up, new Vector3(0, 0, 1)).normalize();   // bends the forearm forward
      const fdir = up.clone().applyAxisAngle(hinge, flex).normalize();
      aim(fa, hd, fdir);
      // hand: follows the forearm (rest relation), palm toward the thigh
      setWorldQ(hd, wq(fa).multiply(new Quaternion().setFromRotationMatrix(W[c.node('forearm.' + s)]).invert()).multiply(new Quaternion().setFromRotationMatrix(W[c.node('hand.' + s)])));
    }
    rig.root.updateMatrixWorld(true);
    for (const s of 'LR') report.knee[s].push(kneeFlex(s) / D);
    rig.objs.forEach((o, i) => { const q = o.quaternion.clone(), prev = tracks[i][tracks[i].length - 1]; if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); tracks[i].push(q); });
    hipsT.push(rig.objs[hipsIdx].position.clone());
  }
  return { tracks, hipsT, stride, H, report, joints: c.json.skins[0].joints, hipsIdx };
}

// write the Walk clip: new accessors in <id>.walk.bin (replacing the old ones); Idle and everything else untouched
export function writeWalk(c, w) {
  const J = c.json, N = FRAMES, walk = J.animations.find(a => a.name === 'Walk');
  // drop a previous walk buffer of ours (or #635's citizenWalkBase) so reruns don't accumulate
  let wb = J.buffers.findIndex(b => b.uri === c.id + '.walk.bin');
  const base = walk.extras?.citizenWalkBase;
  if (wb >= 0) {
    const firstView = J.bufferViews.findIndex(v => v.buffer === wb), firstAcc = J.accessors.findIndex(a => J.bufferViews[a.bufferView]?.buffer === wb);
    if (firstView !== J.bufferViews.length - J.bufferViews.slice(firstView).length || J.bufferViews.slice(firstView).some(v => v.buffer !== wb)) throw new Error('walk buffer views are not at the end');
    J.bufferViews.splice(firstView); J.accessors.splice(firstAcc); J.buffers.splice(wb, 1); c.bufs.splice(wb, 1);
  }
  wb = J.buffers.length;
  const data = []; let bytes = 0;
  const acc = (vals, type, count, extra = {}) => { const f = new Float32Array(vals); data.push(f); J.bufferViews.push({ buffer: wb, byteOffset: bytes, byteLength: f.byteLength }); bytes += f.byteLength; J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count, type, ...extra }); return J.accessors.length - 1; };
  const times = acc([...Array(N + 1)].map((_, i) => i / N), 'SCALAR', N + 1, { min: [0], max: [1] });
  const channels = [], samplers = [];
  for (const j of w.joints) { samplers.push({ input: times, output: acc(w.tracks[j].flatMap(q => [q.x, q.y, q.z, q.w]), 'VEC4', N + 1) }); channels.push({ sampler: samplers.length - 1, target: { node: j, path: 'rotation' } }); }
  samplers.push({ input: times, output: acc(w.hipsT.flatMap(v => [v.x, v.y, v.z]), 'VEC3', N + 1) }); channels.push({ sampler: samplers.length - 1, target: { node: w.hipsIdx, path: 'translation' } });
  walk.channels = channels; walk.samplers = samplers; walk.extras = { authoredBy: 'scripts/city-citizens/author-walk.mjs', strideMetersPerCycle: w.stride };
  const buf = new Uint8Array(bytes); let o = 0; for (const f of data) { buf.set(new Uint8Array(f.buffer), o); o += f.byteLength; }
  J.buffers.push({ byteLength: bytes, uri: c.id + '.walk.bin' }); c.bufs.push(buf);
  return wb;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const args = process.argv.slice(2), CHECK = args.includes('--check'), ids = args.filter(a => !a.startsWith('--'));
  for (const id of ids.length ? ids : CROWD) {
    const c = loadCitizen(id), w = authorWalk(c), k = w.report.knee;
    const r = a => `${Math.min(...a).toFixed(0)}..${Math.max(...a).toFixed(0)}`;
    console.log(id.padEnd(17), 'stride', w.stride.toFixed(2), 'm  knee L', r(k.L), 'R', r(k.R));
    if (!CHECK) { const wb = writeWalk(c, w); save(c, [wb]); }
  }
}
