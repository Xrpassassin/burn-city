#!/usr/bin/env node
// City citizens: re-bake the far-LOD walk frames (vertex animation, <id>.far.bin) from the near rig's Walk clip,
// so a citizen walks the same near and far. No Blender: the far mesh's skin is recovered from the shipped data.
//
//   node scripts/city-citizens/bake-far-walk.mjs [--check] [model-id ...]
//
// The far mesh is a decimated copy of the near scan (build_citizen.py / rebake_walk.py) and carries no skin. Each far
// vertex takes the skin of the nearest near-mesh vertex (both posed at Idle t=0, the pose its stored idle frame was
// sampled in), and its bind-space position is found by undoing that skinning on the stored idle frame. Proof that
// this skin is right: re-skinning with the CLASSIC rig and Walk clip reproduces the classic far walk frames
// (as shipped before this work) to within a few millimetres (printed, and asserted < 15 mm mean in the test). Then the new
// frames are skinned with the current rig/weights/Walk at phase i / walkFrames. The idle frame, UVs, indices and
// vertex order are kept, so citizens.mjs and its shader read the file exactly as before.
// Inputs: <id>.gltf (current) and the ORIGINAL rig, skin, Walk and far files read from git (BASE below: origin/main
// before the Nov 29, 2026 human-motion work), so the far skin is recovered from untouched data on every run.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { CROWD, DIR, THREE } from './citizen-gltf.mjs';
const { Vector3, Matrix4, Matrix3 } = THREE;
const { registerHooks } = await import('node:module');
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../../client/vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener() {} removeEventListener() {} };
globalThis.document ??= { createElementNS: () => ({}), createElement: () => ({ getContext: () => null }) };
const _fetch = globalThis.fetch;
globalThis.fetch = async u => { const url = typeof u === 'string' ? u : u.url; if (url.startsWith('file:')) { try { return new Response(readFileSync(new URL(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } } return _fetch(u); };
const { GLTFLoader } = await import(new URL('../../client/vendor/three/examples/jsm/loaders/GLTFLoader.js', import.meta.url).href);
const quiet = async f => { const w = console.warn, e = console.error; console.warn = console.error = () => {}; try { return await f(); } finally { console.warn = w; console.error = e; } };

export const BASE = process.env.CITIZEN_BASE || 'e6b97ae9';
const ORIG = '/tmp/citizens-orig-' + BASE + '/';
function original(id) {
  mkdirSync(ORIG, { recursive: true });
  const get = f => writeFileSync(ORIG + f, execFileSync('git', ['show', BASE + ':client/assets/citizens/' + f], { cwd: DIR, maxBuffer: 1 << 26 }));
  get(id + '.gltf'); for (const b of JSON.parse(readFileSync(ORIG + id + '.gltf', 'utf8')).buffers) get(b.uri); get(id + '.far.json'); get(id + '.far.bin');
}
async function rig(file, dir = DIR) {
  const g = await quiet(() => new GLTFLoader().loadAsync('file://' + dir + file)); let mesh; g.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const mixer = new THREE.AnimationMixer(g.scene);
  const pose = (name, t) => { mixer.stopAllAction(); const a = mixer.clipAction(g.animations.find(x => x.name === name)); a.play(); a.time = t; mixer.update(0); g.scene.updateMatrixWorld(true); mesh.skeleton.update(); };
  // blended skinning matrix of vertex i (bindMatrix is identity for these scans)
  const S = mesh.geometry.attributes.skinIndex, Wt = mesh.geometry.attributes.skinWeight, m = new Matrix4(), b = new Matrix4();
  const skinM = (i, out = new Matrix4()) => { out.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = Wt.getComponent(i, k); if (!w) continue; const j = S.getComponent(i, k);
      b.multiplyMatrices(mesh.skeleton.bones[j].matrixWorld, mesh.skeleton.boneInverses[j]); for (let e = 0; e < 16; e++) out.elements[e] += b.elements[e] * w; }
    return out; };
  return { g, mesh, pose, skinM };
}

function readFar(id, dir) {
  const meta = JSON.parse(readFileSync(dir + id + '.far.json', 'utf8')), bin = readFileSync(dir + id + '.far.bin');
  const buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), V = meta.verts, F = meta.frames;
  const qp = new Int16Array(buf, meta.posOffset, V * F * 3), qn = new Int8Array(buf, meta.nrmOffset, V * F * 3);
  const P = (f, v) => new Vector3(...[0, 1, 2].map(c => meta.min[c] + (qp[(f * V + v) * 3 + c] + 32768) / 65535 * meta.size[c]));
  const N = (f, v) => new Vector3(...[0, 1, 2].map(c => qn[(f * V + v) * 3 + c] / 127));
  return { meta, bin: new Uint8Array(buf), P, N };
}

export async function bake(id, write = true) {
  original(id);
  const old = await rig(id + '.gltf', ORIG), cur = await rig(id + '.gltf'), far = readFar(id, ORIG), M = far.meta, V = M.verts;
  // 1) far vertex -> nearest near vertex, both at Idle t=0
  old.pose('Idle', 0);
  const near = old.mesh.geometry.attributes.position.count, np = new Float32Array(near * 3), t = new Vector3();
  for (let i = 0; i < near; i++) { old.mesh.getVertexPosition(i, t); np.set([t.x, t.y, t.z], i * 3); }
  const map = new Int32Array(V), bind = [], bindN = [], sm = new Matrix4(), nm = new Matrix3();
  // classic skinning matrices per walk frame, cached per near vertex on demand
  const walkDur = old.g.animations.find(a => a.name === 'Walk').duration, cache = new Map(), idleM = new Map();
  for (let i = 0; i < near; i++) { /* idle matrices computed lazily below */ }
  const candidates = p => { const best = []; for (let i = 0; i < near; i++) { const d = (np[i * 3] - p.x) ** 2 + (np[i * 3 + 1] - p.y) ** 2 + (np[i * 3 + 2] - p.z) ** 2;
    if (best.length < 8 || d < best[best.length - 1][0]) { best.push([d, i]); best.sort((a, b) => a[0] - b[0]); if (best.length > 8) best.pop(); } } return best.map(x => x[1]); };
  const cand = [], idleOf = i => idleM.get(i) || (idleM.set(i, old.skinM(i)), idleM.get(i));
  for (let v = 0; v < V; v++) cand.push(candidates(far.P(M.idleFrame, v)));
  for (const c of cand) for (const i of c) idleOf(i);
  const frameM = [];
  for (let f = 0; f < M.walkFrames; f++) { old.pose('Walk', f / M.walkFrames * walkDur); const mm = new Map(); for (const c of cand) for (const i of c) if (!mm.has(i)) mm.set(i, old.skinM(i)); frameM.push(mm); }
  // the near vertex whose skin best reproduces this far vertex's classic walk frames
  for (let v = 0; v < V; v++) { const p = far.P(M.idleFrame, v); let best = 1e9, bi = cand[v][0];
    for (const i of cand[v]) { const bp = p.clone().applyMatrix4(idleOf(i).clone().invert()); let e = 0; for (let f = 0; f < M.walkFrames; f++) e += bp.clone().applyMatrix4(frameM[f].get(i)).distanceTo(far.P(f, v)); if (e < best) { best = e; bi = i; } }
    map[v] = bi; const inv = idleOf(bi).clone().invert(); bind.push(p.clone().applyMatrix4(inv)); bindN.push(far.N(M.idleFrame, v).applyMatrix3(nm.getNormalMatrix(inv)).normalize()); }
  old.pose('Idle', 0);
  // 2) proof: classic rig + classic Walk reproduce the classic far walk frames
  let err = 0, errMax = 0, bad = 0;
  for (let f = 0; f < M.walkFrames; f++) { old.pose('Walk', f / M.walkFrames * old.g.animations.find(a => a.name === 'Walk').duration);
    for (let v = 0; v < V; v++) { const q = bind[v].clone().applyMatrix4(old.skinM(map[v], sm)), d = q.distanceTo(far.P(f, v)); err += d; errMax = Math.max(errMax, d); if (d > .03) bad++; } }
  err /= M.walkFrames * V;
  // 3) new frames from the current rig + Walk (same frame count; the idle frame is kept as shipped)
  const shoeV = []; { const si = cur.mesh.geometry.attributes.skinIndex, sw = cur.mesh.geometry.attributes.skinWeight, bn = cur.mesh.skeleton.bones.map(b => b.name);
    for (let i = 0; i < si.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (/^foot[LR]$/.test(bn[si.getComponent(i, k)])) w += sw.getComponent(i, k); if (w > .5) shoeV.push(i); } }
  const frames = [], normals = [], snap = [], dur = cur.g.animations.find(a => a.name === 'Walk').duration;
  for (let f = 0; f < M.walkFrames; f++) { cur.pose('Walk', f / M.walkFrames * dur); const fp = [], fn = [];
    for (let v = 0; v < V; v++) { cur.skinM(map[v], sm); fp.push(bind[v].clone().applyMatrix4(sm)); fn.push(bindN[v].clone().applyMatrix3(nm.getNormalMatrix(sm)).normalize()); }
    // the decimated far shoe can sit a few cm off the floor where the near shoe touches (heel strike on a rounded,
    // decimated heel): lift/lower the frame so its lowest point is where the near mesh's lowest point is
    let nearLo = 1e9; for (const i of shoeV) { cur.mesh.getVertexPosition(i, t); nearLo = Math.min(nearLo, t.y); }
    const farLo = Math.min(...fp.map(p => p.y)), dy = Math.max(-.04, Math.min(.04, nearLo - farLo)); for (const p of fp) p.y += dy; snap.push(dy);
    frames.push(fp); normals.push(fn); }
  frames.push([...Array(V)].map((_, v) => far.P(M.idleFrame, v))); normals.push([...Array(V)].map((_, v) => far.N(M.idleFrame, v)));
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const fp of frames) for (const p of fp) p.toArray().forEach((x, c) => { lo[c] = Math.min(lo[c], x); hi[c] = Math.max(hi[c], x); });
  const size = hi.map((h, c) => h - lo[c]), out = new Uint8Array(far.bin), qp = new Int16Array(out.buffer, M.posOffset, V * M.frames * 3), qn = new Int8Array(out.buffer, M.nrmOffset, V * M.frames * 3);
  frames.forEach((fp, f) => fp.forEach((p, v) => p.toArray().forEach((x, c) => { qp[(f * V + v) * 3 + c] = Math.round((x - lo[c]) / size[c] * 65535 - 32768); })));
  normals.forEach((fn, f) => fn.forEach((n, v) => n.toArray().forEach((x, c) => { qn[(f * V + v) * 3 + c] = Math.max(-127, Math.min(127, Math.round(x * 127))); })));
  const walk = JSON.parse(readFileSync(DIR + id + '.gltf', 'utf8')).animations.find(a => a.name === 'Walk');
  const meta = { ...M, min: lo, size, strideMetersPerCycle: walk.extras?.strideMetersPerCycle ?? M.strideMetersPerCycle, walkBake: 'bake-far-walk.mjs (Nov 2026)' };
  if (write) { writeFileSync(DIR + id + '.far.bin', out); writeFileSync(DIR + id + '.far.json', JSON.stringify(meta, null, 1) + '\n'); }
  return { err, errMax, bad: bad / (M.walkFrames * V), snap: Math.max(...snap.map(Math.abs)), stride: meta.strideMetersPerCycle };
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const args = process.argv.slice(2), CHECK = args.includes('--check'), ids = args.filter(a => !a.startsWith('--'));
  for (const id of ids.length ? ids : CROWD) { const r = await bake(id, !CHECK);
    console.log(id.padEnd(17), 'classic reproduced: mean', (r.err * 1000).toFixed(1), 'mm, max', (r.errMax * 1000).toFixed(0), 'mm, > 3 cm', (r.bad * 100).toFixed(2) + '% of vertex-frames; floor snap max', (r.snap * 100).toFixed(1), 'cm; stride', r.stride); }
}
