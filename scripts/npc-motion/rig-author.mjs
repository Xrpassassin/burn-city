// Shared clip author for the NPC rigs in Homefront / Zombies (human motion pass, Nov 29, 2026). ANIMATION ONLY.
// Reads a GLB, rebuilds its node hierarchy as plain three.js Object3Ds (rest pose straight from the glTF nodes), poses
// the real joints with IK legs (heel strike -> foot flat -> heel rise -> toe-off on the measured sole, knees always bend
// forward), pelvis bob / list / yaw, counter-rotating chest, arm swing with elbow bend aimed in the chest's frame (works
// from T-pose and A-pose rests alike) and a stabilised head, then writes NEW animation samplers. Mesh, skin, joints,
// inverse binds, node rest transforms, materials and textures keep their exact bytes; the replaced clips stay in the
// file renamed '<name>@classic' so ?gait=classic can play them (client/arena/gait-clips.mjs).
// In-house procedural motion, no third-party animation data.
import { readFileSync, writeFileSync } from 'node:fs';
const THREE = await import(new URL('../../client/vendor/three/build/three.module.min.js', import.meta.url).href);
const { Vector3, Quaternion, Matrix4, Object3D } = THREE;
export { THREE };
export const TAU = Math.PI * 2;
export const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);   // +Z forward, +X the body's left
export const clamp01 = u => Math.min(1, Math.max(0, u));
export const smooth = u => { u = clamp01(u); return u * u * (3 - 2 * u); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const CLASSIC = '@classic';

// ---------- GLB in / out ----------
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array };
export function readGlb(file) {
  const b = readFileSync(file); const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jl)); const o = 20 + jl; const bl = b.readUInt32LE(o);
  return { json, bin: new Uint8Array(b.buffer, b.byteOffset + o + 8, bl).slice() };
}
export function writeGlb(file, json, bin) {
  const js = Buffer.from(JSON.stringify(json)); const jp = (4 - js.length % 4) % 4, bp = (4 - bin.byteLength % 4) % 4;
  const total = 12 + 8 + js.length + jp + 8 + bin.byteLength + bp, out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546C67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(js.length + jp, 12); out.writeUInt32LE(0x4E4F534A, 16); js.copy(out, 20); out.fill(0x20, 20 + js.length, 20 + js.length + jp);
  const o = 20 + js.length + jp; out.writeUInt32LE(bin.byteLength + bp, o); out.writeUInt32LE(0x004E4942, o + 4); Buffer.from(bin.buffer, bin.byteOffset, bin.byteLength).copy(out, o + 8);
  writeFileSync(file, out); return total;
}
export function readAccessor(gltf, bin, index) {
  const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView], T = ARRAY[a.componentType];
  const n = COMPONENTS[a.type], start = (view.byteOffset || 0) + (a.byteOffset || 0), stride = view.byteStride || n * T.BYTES_PER_ELEMENT;
  const out = new T(a.count * n), dv = new DataView(bin.buffer, bin.byteOffset);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) {
    const off = start + i * stride + c * T.BYTES_PER_ELEMENT;
    out[i * n + c] = T === Float32Array ? dv.getFloat32(off, true) : T === Uint16Array ? dv.getUint16(off, true) : T === Uint8Array ? dv.getUint8(off) : T === Uint32Array ? dv.getUint32(off, true) : T === Int16Array ? dv.getInt16(off, true) : dv.getInt8(off);
  }
  if (a.normalized && T !== Float32Array) { const m = { 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType]; return Float32Array.from(out, v => Math.max(-1, v / m)); }
  return out;
}

// ---------- rig ----------
export function buildRig(gltf, yaw = 0) {
  const objs = gltf.nodes.map(n => { const o = new Object3D(); o.name = n.name || '';
    if (n.matrix) new Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); return o; });
  gltf.nodes.forEach((n, i) => (n.children || []).forEach(c => objs[i].add(objs[c])));
  const root = new Object3D(); root.quaternion.setFromAxisAngle(Y, yaw);   // authoring frame: +Z forward
  for (const i of gltf.scenes[gltf.scene || 0].nodes) root.add(objs[i]);
  root.updateMatrixWorld(true);
  const byName = {}; objs.forEach((o, i) => { byName[o.name] = { o, i }; });
  return { root, objs, byName, B: n => { const r = byName[n]; if (!r) throw new Error('no joint ' + n); return r.o; } };
}
// skinned vertices (bind pose, authoring frame) grouped by dominant joint index
export function skinnedRest(gltf, bin, rig) {
  const skin = gltf.skins[0], IBM = readAccessor(gltf, bin, skin.inverseBindMatrices);
  const jm = skin.joints.map((node, k) => rig.objs[node].matrixWorld.clone().multiply(new Matrix4().fromArray(IBM, k * 16)));
  const pts = new Map(); const v = new Vector3(), acc = new Vector3();
  for (const m of gltf.meshes) for (const prim of m.primitives) {
    if (!prim.attributes.JOINTS_0) continue;
    const P = readAccessor(gltf, bin, prim.attributes.POSITION), J = readAccessor(gltf, bin, prim.attributes.JOINTS_0), W = readAccessor(gltf, bin, prim.attributes.WEIGHTS_0);
    for (let i = 0; i < P.length / 3; i++) { acc.set(0, 0, 0); let best = -1, bw = 0;
      for (let c = 0; c < 4; c++) { const w = W[i * 4 + c]; if (!w) continue; acc.addScaledVector(v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(jm[J[i * 4 + c]]), w); if (w > bw) { bw = w; best = skin.joints[J[i * 4 + c]]; } }
      if (best < 0) continue; if (!pts.has(best)) pts.set(best, []); pts.get(best).push(acc.clone()); }
  }
  return pts;
}

// ---------- posing helpers (world = authoring frame) ----------
const _q2 = new Quaternion();
export const worldQ = (o, out = new Quaternion()) => o.getWorldQuaternion(out);
export const worldP = (o, out = new Vector3()) => o.getWorldPosition(out);
export function setWorldQ(o, q) { o.parent.getWorldQuaternion(_q2).invert(); o.quaternion.copy(_q2.multiply(q)); o.updateMatrixWorld(true); }
export function rotWorld(o, axis, angle) { if (!angle) return; setWorldQ(o, new Quaternion().setFromAxisAngle(axis, angle).multiply(worldQ(o))); }
// turn bone `o` (about its own position) so the direction to `child` points along `dir`
export function aimDir(o, child, dir) {
  const cur = worldP(child).sub(worldP(o)).normalize(), want = dir.clone().normalize();
  setWorldQ(o, new Quaternion().setFromUnitVectors(cur, want).multiply(worldQ(o)));
}

// ---------- the poser ----------
// map: { hips, spine: [..lower to upper], neck, head, L/R: { thigh, shin, foot, toe?, clav?, uarm, farm, hand } }
export function makePoser(gltf, bin, map, opts = {}) {
  const rig = buildRig(gltf, opts.yaw || 0), B = rig.B;
  const bones = gltf.skins[0].joints.map(i => rig.objs[i]);
  const rest = new Map(bones.map(o => [o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }]));
  const restWQ = new Map(bones.map(o => [o, worldQ(o)])), restWP = new Map(bones.map(o => [o, worldP(o)]));
  const reset = () => { for (const [o, r] of rest) { o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); } rig.root.updateMatrixWorld(true); };
  const verts = skinnedRest(gltf, bin, rig);
  const J = {}; J.hips = B(map.hips); J.spine = map.spine.map(B); J.neck = map.neck && B(map.neck); J.head = B(map.head);
  const side = {};
  for (const s of ['L', 'R']) { const m = map[s], o = {};
    for (const k of ['thigh', 'shin', 'foot', 'toe', 'clav', 'uarm', 'farm', 'hand']) if (m[k]) o[k] = B(m[k]);
    o.sign = Math.sign(restWP.get(o.thigh).x) || (s === 'L' ? 1 : -1);
    o.a = restWP.get(o.thigh).distanceTo(restWP.get(o.shin)); o.b = restWP.get(o.shin).distanceTo(restWP.get(o.foot));
    o.ankle = restWP.get(o.foot).clone();
    // sole: vertices of the foot (+toe) joints near their lowest point
    const ids = [rig.byName[m.foot].i, m.toe && rig.byName[m.toe].i].filter(i => i != null);
    let fp = ids.flatMap(i => verts.get(i) || []);
    if (fp.length < 8) fp = [o.ankle.clone().setY(o.ankle.y - (opts.ankleHeight || .06)).add(new Vector3(0, 0, -.04)), o.ankle.clone().setY(o.ankle.y - (opts.ankleHeight || .06)).add(new Vector3(0, 0, .12))];
    const minY = Math.min(...fp.map(p => p.y)), sole = fp.filter(p => p.y < minY + (opts.soleBand || .02) * (o.a + o.b));
    const zs = sole.map(p => p.z), cx = sole.reduce((a, p) => a + p.x, 0) / sole.length;
    o.ground = minY; o.heel = new Vector3(cx, minY, Math.min(...zs) + .02 * (o.a + o.b)); o.toeTip = new Vector3(cx, minY, Math.max(...zs) - .01 * (o.a + o.b));
    o.ball = o.toe ? restWP.get(o.toe).clone().setY(minY) : o.heel.clone().lerp(o.toeTip, .72);   // with a toe joint the foot rolls over it
    o.rel = {}; for (const k of ['heel', 'ball', 'toeTip']) o.rel[k] = o[k].clone().sub(o.ankle); o.rel.mid = o.rel.heel.clone().lerp(o.rel.ball, .5);
    o.ankleY = o.ankle.y - minY; o.hipX = Math.abs(restWP.get(o.thigh).x - (restWP.get(map.hips && B(map.hips)) || new Vector3()).x) || .1;
    side[s] = o; }
  const ground = Math.min(side.L.ground, side.R.ground), legLen = (side.L.a + side.L.b + side.R.a + side.R.b) / 2;
  const hipZ = (restWP.get(side.L.thigh).z + restWP.get(side.R.thigh).z) / 2;
  const height = Math.max(...[...verts.values()].flat().map(p => p.y)) - ground;
  const P = { rig, B, bones, J, side, ground, legLen, hipZ, height, restWQ, restWP, reset };
  // ankle for a foot pitched by `pitch` (+ = toes down) pivoting on contact point `key` placed at `pt`
  P.ankleAbout = (o, pt, key, pitch) => pt.clone().sub(o.rel[key].clone().applyAxisAngle(X, pitch));
  // hips translation (authoring frame offset from rest) + rotations
  P.trunk = ({ dy = 0, dx = 0, dz = 0, yaw = 0, list = 0, tilt = 0, spineLean = 0, spineYaw = 0, spineList = 0, neckFollow = .5, headYaw = 0, headPitch = 0, headRoll = 0, keepHead = true }) => {
    reset();
    const hp = restWP.get(J.hips).clone().add(new Vector3(dx, dy, dz)); J.hips.position.copy(J.hips.parent.worldToLocal(hp));
    const R = new Quaternion().setFromAxisAngle(Y, yaw).multiply(new Quaternion().setFromAxisAngle(Z, list)).multiply(new Quaternion().setFromAxisAngle(X, tilt));
    setWorldQ(J.hips, R.multiply(restWQ.get(J.hips)));
    // the legs hang from the hips: keep the thigh roots' rest world orientation (IK re-aims them anyway)
    const n = J.spine.length;
    for (const sp of J.spine) { rotWorld(sp, X, (spineLean - tilt) / n); rotWorld(sp, Y, (spineYaw - yaw) / n); rotWorld(sp, Z, (spineList - list) / n); }
    if (J.neck) setWorldQ(J.neck, worldQ(J.neck).slerp(restWQ.get(J.neck), neckFollow));
    const look = new Quaternion().setFromAxisAngle(Y, headYaw).multiply(new Quaternion().setFromAxisAngle(X, headPitch)).multiply(new Quaternion().setFromAxisAngle(Z, headRoll));
    if (keepHead) setWorldQ(J.head, look.multiply(restWQ.get(J.head)));
    else setWorldQ(J.head, look.multiply(worldQ(J.head)));
  };
  // two-bone IK: ankle to `ankle`, knee in the plane toward +Z (slightly out), foot pitched; returns the miss distance
  P.leg = (s, ankle, pitch = 0, { kneeOut = .08, toeBend = 0, footYaw = 0 } = {}) => {
    const o = side[s]; const hip = worldP(o.thigh), ray = ankle.clone().sub(hip), dist = ray.length(), dir = ray.clone().normalize();
    const reach = Math.min(dist, (o.a + o.b) * .9995), along = (o.a * o.a - o.b * o.b + reach * reach) / (2 * reach);
    const fwd = new Vector3(o.sign * kneeOut, 0, 1).normalize(), bend = fwd.sub(dir.clone().multiplyScalar(fwd.dot(dir))).normalize();
    const knee = hip.clone().addScaledVector(dir, along).addScaledVector(bend, Math.sqrt(Math.max(0, o.a * o.a - along * along)));
    aimDir(o.thigh, o.shin, knee.clone().sub(hip)); aimDir(o.shin, o.foot, hip.clone().addScaledVector(dir, reach).sub(knee));
    setWorldQ(o.foot, new Quaternion().setFromAxisAngle(Y, footYaw).multiply(new Quaternion().setFromAxisAngle(X, pitch)).multiply(restWQ.get(o.foot)));
    if (o.toe && toeBend) rotWorld(o.toe, X, -toeBend);
    return dist - reach;
  };
  // arm: upper arm hangs `down` from the shoulder, swung forward by `swing` (rad, about the chest's lateral axis),
  // out by `abduct`, elbow flexed by `elbow` (forearm comes forward/up), wrist follows. Directions in the chest frame.
  P.arm = (s, { swing = 0, abduct = .12, elbow = .2, twist = 0, clav = 0, forward = 0 } = {}) => {
    const o = side[s]; if (!o.uarm) return; const chest = J.spine[J.spine.length - 1];
    const d = worldQ(chest).multiply(restWQ.get(chest).clone().invert()); const xc = X.clone().applyQuaternion(d);
    if (o.clav && clav) rotWorld(o.clav, Z.clone().applyQuaternion(d), -o.sign * clav);
    const up = new Vector3(0, -1, 0).applyAxisAngle(Z, o.sign * abduct).applyAxisAngle(X, -swing).applyQuaternion(d);
    aimDir(o.uarm, o.farm, up);
    const fd = up.clone().applyAxisAngle(xc, -elbow).add(new Vector3(-o.sign * forward, 0, 0).applyQuaternion(d)).normalize();
    aimDir(o.farm, o.hand, fd);
    if (twist) rotWorld(o.farm, fd, o.sign * twist);
    // hand: keep its rest pose relative to the forearm (it inherits); nothing to do
  };
  P.snapshot = () => bones.map(o => ({ name: o.name, q: o.quaternion.toArray(), p: o.position.toArray(), s: o.scale.toArray() }));
  return P;
}

// Generic periodic gait. G: { duration, stride (leg lengths per cycle), duty, width, footZ, lift, drag: {L,R}, heelPitch, toeOff,
// bob, hips: {yaw,list,shift,tilt}, spine: {lean,yaw,list}, head: {pitch,roll,yaw}, arm: {L:{...}, R:{...}, swing, lag}, lurch }
// Every clip starts at left heel strike, right at half cycle. Returns { frames, float, duration, stride (model units) }.
export function gaitClip(P, G, fps = 30) {
  const N = 2 * Math.max(12, Math.round(G.duration * fps / 2)), stride = G.stride * P.legLen, ll = P.legLen;
  const S = P.side, legs = [['L', 0], ['R', .5]];
  const footTarget = (s, ph) => {   // ph 0..1 in this leg's own cycle (0 = heel strike)
    const o = S[s], g = (G.drag && G.drag[s]) || {}, duty = G.duty + (g.duty || 0);
    const flatAt = p => new Vector3(o.sign * (G.width ?? 1) * o.hipX, o.ankleY + P.ground, P.hipZ + G.footZ * ll + stride * (duty / 2 - Math.min(p, duty)) - o.rel.mid.z);
    const heelPitch = g.heelPitch ?? G.heelPitch, toeOff = g.toeOff ?? G.toeOff;
    const stanceAt = p => { const u = p / duty, flat = flatAt(p), at = k => flat.clone().add(o.rel[k]).setY(P.ground);
      if (u < .14) { const pitch = heelPitch * (1 - smooth(u / .14)); return { a: P.ankleAbout(o, at('heel'), 'heel', pitch), pitch, toe: 0 }; }
      if (u < (G.flatUntil || .55)) return { a: flat.clone(), pitch: 0, toe: 0 };
      const k = smooth((u - (G.flatUntil || .55)) / (1 - (G.flatUntil || .55))), pitch = toeOff * Math.pow(k, 1.15);
      return { a: P.ankleAbout(o, at(S[s].toe ? 'ball' : 'toeTip'), S[s].toe ? 'ball' : 'toeTip', pitch), pitch, toe: S[s].toe ? pitch : 0 }; };
    if (ph < duty) return stanceAt(ph);
    const w = (ph - duty) / (1 - duty), a0 = stanceAt(duty - 1e-6), a1 = stanceAt(0);
    const travel = -stride * (1 - duty), wl = .9, ww = Math.min(1, w / wl);
    const h = [2 * ww ** 3 - 3 * ww * ww + 1, ww ** 3 - 2 * ww * ww + ww, -2 * ww ** 3 + 3 * ww * ww, ww ** 3 - ww * ww];
    const z1 = a1.a.z + travel * (wl - 1), m0 = travel * .45 * wl, m1 = travel * wl;
    const a = a0.a.clone().lerp(a1.a, smooth(ww)); a.z = w < wl ? h[0] * a0.a.z + h[1] * m0 + h[2] * z1 + h[3] * m1 : a1.a.z + travel * (w - 1);
    const lift = (g.lift ?? G.lift) * ll; a.y += lift * Math.sin(Math.PI * Math.pow(w, .7)) ** 2 * 1.1;
    a.x += o.sign * (g.circum || .01) * ll * Math.sin(Math.PI * w);
    const dorsi = g.dorsi ?? -.15; // toes up in swing (negative pitch); a drag foot keeps toes down (scuff)
    const pitch = a0.pitch * (1 - smooth(w / .4)) + dorsi * Math.sin(Math.PI * clamp01(w / .85)) ** 2 + a1.pitch * smooth((w - .55) / .35);
    return { a, pitch, toe: a0.toe * (1 - smooth(w / .3)) };
  };
  const trunkAt = (u, dy) => { const c = Math.cos(TAU * u), s1 = Math.sin(TAU * u), Hh = G.hips || {}, Sp = G.spine || {}, Hd = G.head || {}, lur = G.lurch || 0;
    P.trunk({ dy, dx: (Hh.shift || 0) * ll * s1 + lur * ll * .02 * s1, yaw: -(Hh.yaw || 0) * c, list: (Hh.list || 0) * Math.sin(TAU * (u - .04)) * (G.listBias ? 1 + G.listBias * Math.sign(Math.sin(TAU * (u - .04))) : 1), tilt: Hh.tilt || 0,
      spineLean: (Sp.lean || 0) + (Sp.bounce || 0) * Math.cos(2 * TAU * u), spineYaw: (Sp.yaw || 0) * c, spineList: (Sp.list || 0) * -s1 + (Sp.listBase || 0) + lur * .05 * s1,
      headPitch: (Hd.pitch || 0) + (Hd.nod || 0) * Math.cos(2 * TAU * (u - .1)), headRoll: (Hd.roll || 0) + (Hd.sway || 0) * Math.sin(TAU * (u - .15)), headYaw: (Hd.yaw || 0) - .25 * ((Sp.yaw || 0) - (Hh.yaw || 0)) * c, keepHead: Hd.keep !== false }); };
  // pelvis height: as low as the planted legs need (knees never forced straight past `kneeMax` extension), with a bob
  const cap = [];
  for (let k = 0; k < N; k++) { const u = k / N; trunkAt(u, 0); let lim = Infinity;
    for (const [s, off] of legs) { const ph = ((u - off) % 1 + 1) % 1, g = (G.drag && G.drag[s]) || {}; if (ph >= G.duty + (g.duty || 0)) continue;
      const t = footTarget(s, ph), hip = worldP(S[s].thigh), r = (S[s].a + S[s].b) * (G.kneeStraight ?? .995);
      lim = Math.min(lim, t.a.y + Math.sqrt(Math.max(0, r * r - (t.a.x - hip.x) ** 2 - (t.a.z - hip.z) ** 2)) - hip.y); }
    cap.push(lim); }
  const sym = cap.map((c, k) => Math.min(c, G.asym ? c : cap[(k + N / 2) % N]));
  const top = Math.max(...sym.filter(Number.isFinite)) - (G.sink || .02) * ll;
  let dys = sym.map(c => Math.min(top, c));
  for (let pass = 0; pass < 3; pass++) dys = dys.map((_, k) => { let a = 0; for (const [j, w] of [[-1, .25], [0, .5], [1, .25]]) a += dys[(k + j + N) % N] * w; return Math.min(a, sym[k]); });
  if (G.bobAmp) { const lo = Math.min(...dys); dys = dys.map((d, k) => Math.min(sym[k], lo + G.bobAmp * ll * (1 - Math.cos(2 * TAU * (k / N - G.duty / 2))) / 2)); }   // running: lowest at mid-stance, up in flight
  dys = dys.map(d => d - .002 * ll);
  let float = 0; const frames = [];
  for (let k = 0; k <= N; k++) { const u = (k % N) / N; trunkAt(u, dys[k % N]);
    for (const [s, off] of legs) { const ph = ((u - off) % 1 + 1) % 1, t = footTarget(s, ph), g = (G.drag && G.drag[s]) || {};
      const miss = P.leg(s, t.a, t.pitch, { kneeOut: G.kneeOut ?? .08, toeBend: t.toe, footYaw: S[s].sign * (G.toeOut || 0) });
      if (ph < G.duty + (g.duty || 0)) float = Math.max(float, miss); }
    const A = G.arm || {}; for (const [s, off] of legs) { const a = A[s] || {}, same = s === 'L' ? 1 : -1, kk = -Math.cos(TAU * (u - off - (A.lag || .05)));   // +1: this arm forward (opposite leg forward)
      const lk = -Math.cos(TAU * (u - off - (A.lag || .05) - .08));
      P.arm(s, { swing: (a.center || 0) + (a.swing ?? A.swing ?? .3) * kk * same * same, abduct: a.abduct ?? A.abduct ?? .12, elbow: (a.elbow ?? A.elbow ?? .25) + (a.elbowSwing ?? A.elbowSwing ?? .2) * Math.max(0, lk), forward: a.forward || 0, clav: a.clav || 0, twist: a.twist || 0 }); }
    frames.push(P.snapshot()); }
  return { frames, float, duration: G.duration, stride, N };
}
// A looping in-place clip from a pose function f(u) (u = 0..1) that calls P.trunk/P.leg/P.arm itself.
export function loopClip(P, duration, f, fps = 30) { const N = Math.max(8, Math.round(duration * fps)), frames = []; for (let k = 0; k <= N; k++) { f((k % N) / N, k); frames.push(P.snapshot()); } return { frames, duration, N }; }
export function onceClip(P, duration, f, fps = 30) { const N = Math.max(8, Math.round(duration * fps)), frames = []; for (let k = 0; k <= N; k++) { f(k / N, k); frames.push(P.snapshot()); } return { frames, duration, N }; }

// ---------- write: replace named clips, keep the old ones as '<name>@classic' (byte-identical samplers) ----------
export function rewriteClips(gltf, bin, clips) {
  // clips: [{ name, frames, duration }]; frames[k] = [{name,q,p,s}] (bones in skin order)
  const names = new Set(clips.map(c => c.name));
  if (gltf.animations.some(a => a.name.endsWith(CLASSIC))) throw new Error('already authored (has ' + CLASSIC + ' clips): run on the original file (git show <base>:<path>)');
  const anims = gltf.animations.map(a => names.has(a.name) ? { ...a, name: a.name + CLASSIC } : a);
  const chunks = [bin], accessors = gltf.accessors.slice(), bufferViews = gltf.bufferViews.slice(); let offset = bin.byteLength;
  const push = (arr, type, mm = {}) => { const pad = (4 - offset % 4) % 4; if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).slice(); chunks.push(bytes);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength }); offset += bytes.byteLength;
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count: arr.length / COMPONENTS[type], type, ...mm }); return accessors.length - 1; };
  const nodeIndex = Object.fromEntries(gltf.nodes.map((n, i) => [n.name, i]));
  for (const c of clips) {
    const N = c.frames.length - 1, times = Float32Array.from({ length: N + 1 }, (_, k) => +(k * c.duration / N).toFixed(6));
    const ti = push(times, 'SCALAR', { min: [0], max: [times[N]] }), channels = [], samplers = [];
    c.frames[0].forEach((b0, bi) => {
      const q = c.frames.map(f => f[bi].q.slice()), rq = gltf.nodes[nodeIndex[b0.name]].rotation || [0, 0, 0, 1];
      const still = q.every(v => Math.abs(v.reduce((s, x, j) => s + x * rq[j], 0)) > 1 - 1e-9), pStill = c.frames.every(f => Math.hypot(...f[bi].p.map((x, j) => x - c.frames[0][bi].p[j])) < 1e-7);
      if (still && pStill && Math.hypot(...c.frames[0][bi].p.map((x, j) => x - (gltf.nodes[nodeIndex[b0.name]].translation || [0, 0, 0])[j])) < 1e-6) return;   // at rest the whole clip: no channel
      for (let k = 1; k <= N; k++) { const d = q[k].reduce((s, v, j) => s + v * q[k - 1][j], 0); if (d < 0) q[k] = q[k].map(v => -v); }
      samplers.push({ input: ti, interpolation: 'LINEAR', output: push(Float32Array.from(q.flat()), 'VEC4') }); channels.push({ sampler: samplers.length - 1, target: { node: nodeIndex[b0.name], path: 'rotation' } });
      const p = c.frames.map(f => f[bi].p); if (p.some(v => Math.hypot(v[0] - p[0][0], v[1] - p[0][1], v[2] - p[0][2]) > 1e-7)) {
        samplers.push({ input: ti, interpolation: 'LINEAR', output: push(Float32Array.from(p.flat()), 'VEC3') }); channels.push({ sampler: samplers.length - 1, target: { node: nodeIndex[b0.name], path: 'translation' } }); }
    });
    anims.push({ name: c.name, channels, samplers, extras: { author: c.author || 'scripts/npc-motion', ...(c.extras || {}) } });
  }
  const pad = (4 - offset % 4) % 4; if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
  const out = new Uint8Array(offset); let o = 0; for (const ch of chunks) { out.set(ch, o); o += ch.byteLength; }
  return { json: { ...gltf, accessors, bufferViews, animations: anims, buffers: [{ ...gltf.buffers[0], byteLength: out.byteLength }] }, bin: out };
}
