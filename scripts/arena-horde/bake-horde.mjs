#!/usr/bin/env node
// Arena horde bake (Nov 29, 2026): turns the licensed, rigged zombie GLBs (and the Homefront survivor) into
// vertex-animation data for ONE instanced draw per model type (client/arena/zombie-horde.mjs).
//
//   node scripts/arena-horde/bake-horde.mjs [--check] [model-id ...]
//
// Per model: every skinned mesh is merged into one welded mesh, simplified with meshoptimizer to two budgets
// (hi: desktop, lo: phones / low tier), its base-colour textures are packed into one atlas (so one material, one
// draw), and each clip the horde needs (idle / walk / run / crawl / attack / death) is skinned on the CPU at N
// frames. Per frame the lowest vertex is snapped to y = 0 (a walking, standing or attacking body always has a
// foot on the floor), the model is fitted to 1.72 m at its idle pose exactly as zombie-model-pilot.mjs fits the
// near rig, and normals are recomputed with seams welded. Output: client/arena/assets/zombies/horde/
//   <id>.horde.json            meta (both LODs, clip rows, measured stride speeds, loop-closure errors)
//   <id>.<lod>.bin             uv (f32x2) | index (u16) | positions (i16x3 per frame per vertex) | normals (i8x3)
//   <id>.<lod>.webp            colour atlas (alpha kept for cut-outs)
// Tools (not repo deps): meshoptimizer + sharp, from HORDE_TOOLS (default /workspace/work/ship/gt/node_modules).
// --check bakes in memory and prints the numbers without writing.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: pathToFileURL(ROOT + 'client/arena/vendor/three.module.min.js').href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.document ??= { createElementNS: () => ({ style: {} }), createElement: () => ({ getContext: () => null, style: {} }) };
globalThis.fetch = async u => { const url = typeof u === 'string' ? u : u.url; try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const quiet = async f => { const w = console.warn, e = console.error; console.warn = console.error = () => {}; try { return await f(); } finally { console.warn = w; console.error = e; } };
const THREE = await import('three');
const { GLTFLoader } = await import(pathToFileURL(ROOT + 'client/vendor/three/examples/jsm/loaders/GLTFLoader.js').href);
const { clipSpeed } = await import(pathToFileURL(ROOT + 'client/arena/clip-ground-speed.mjs').href);
const TOOLS = process.env.HORDE_TOOLS || '/workspace/work/ship/gt/node_modules';
const req = createRequire(TOOLS + '/');
const sharp = req('sharp');
const { MeshoptSimplifier } = await import(pathToFileURL(TOOLS + '/meshoptimizer/index.js').href);

export const OUT = ROOT + 'client/arena/assets/zombies/horde/';
export const TARGET_HEIGHT = 1.72;
// clip roles: [role, clip name, frames, loop]
export const MODELS = [
  { id: 'human', file: 'client/arena/assets/zombies/zombie-aiden.glb', tris: { hi: 5000, lo: 1400 },
    clips: [['idle', 'Idle', 12, 1], ['walk', 'Walk1', 20, 1], ['attack', 'Attack1.001', 14, 1]] },
  { id: 'hazmat', file: 'client/arena/assets/zombies/zombie-hazmat.glb', tris: { hi: 5000, lo: 1400 }, rootFix: 'Zombie_Walk_Root',
    clips: [['idle', 'Zombie_Idle', 14, 1], ['walk', 'Zombie_Walk_Root', 20, 1], ['attack', 'Zombie_Skill', 16, 1]] },
  { id: 'thin', file: 'client/arena/assets/zombies/zombie-thin.glb', tris: { hi: 3400, lo: 1300 },
    clips: [['idle', 'idle', 12, 1], ['walk', 'walk2', 20, 1], ['run', 'run', 16, 1], ['attack', 'attack1_r', 14, 1], ['death', 'dead1', 16, 0]] },
  { id: 'survivor', file: 'client/arena/assets/community/homefront-male-survivor.glb', tris: { hi: 2400, lo: 1300 },
    clips: [['idle', 'Idle2', 12, 1], ['walk', 'Walk', 16, 1]] }
];
const TILE = { hi: 512, lo: 256 }, PAD = 4;

// same root-motion fix as zombie-model-pilot.mjs removeHazmatRootMotion (gameplay moves the body; keep the bounce)
function removeRootMotion(clip) {
  const c = clip.tracks.filter(t => t.name.endsWith('.position') && /(?:Root|Hips|Armature)/i.test(t.name)); if (!c.length) return;
  const ch = c.find(t => /Root/i.test(t.name)) || c[0];
  if (ch.values?.length >= 6) { const x = ch.values[0], z = ch.values[2]; for (let i = 0; i < ch.values.length; i += 3) { ch.values[i] = x; ch.values[i + 2] = z; } }
}

function glbJson(buf) { const jl = buf.readUInt32LE(12); const json = JSON.parse(buf.subarray(20, 20 + jl).toString()); const bo = 20 + jl; const bl = buf.readUInt32LE(bo); return { json, bin: buf.subarray(bo + 8, bo + 8 + bl) }; }
function baseColorImage({ json, bin }, matIndex) {
  const m = json.materials[matIndex], pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [1, 1, 1, 1];
  const ti = pbr.baseColorTexture?.index; if (ti == null) return { bytes: null, factor: f };
  const t = json.textures[ti], src = t.source ?? t.extensions?.EXT_texture_webp?.source, img = json.images[src], bv = json.bufferViews[img.bufferView];
  return { bytes: bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), factor: f };
}

async function atlas(tiles, T) {
  const cols = Math.ceil(Math.sqrt(tiles.length)), rows = Math.ceil(tiles.length / cols), W = cols * T, H = rows * T, inner = T - PAD * 2;
  const comps = [];
  for (let i = 0; i < tiles.length; i++) {
    const { bytes, factor } = tiles[i], c = i % cols, r = (i / cols) | 0;
    let img = bytes ? sharp(bytes).ensureAlpha().resize(inner, inner, { fit: 'fill' })
      : sharp({ create: { width: inner, height: inner, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } });
    let raw = await img.raw().toBuffer();
    for (let p = 0; p < raw.length; p += 4) for (let k = 0; k < 4; k++) raw[p + k] = Math.round(raw[p + k] * factor[k]);
    const tile = await sharp(raw, { raw: { width: inner, height: inner, channels: 4 } }).extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, extendWith: 'copy' }).png().toBuffer();
    comps.push({ input: tile, left: c * T, top: r * T });
  }
  const webp = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  return { webp, W, H, cols, uv: (i, u, v) => [((i % cols) * T + PAD + Math.min(1, Math.max(0, u)) * inner) / W, (((i / cols) | 0) * T + PAD + Math.min(1, Math.max(0, v)) * inner) / H] };
}

export async function bakeModel(def, write = true) {
  const buf = readFileSync(ROOT + def.file), glb = glbJson(buf);
  const g = await quiet(() => new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), pathToFileURL(ROOT + def.file).href.replace(/[^/]*$/, ''), res, rej)));
  const clips = new Map(g.animations.map(a => [a.name, a]));
  if (def.rootFix) removeRootMotion(clips.get(def.rootFix));
  const scene = g.scene, mixer = new THREE.AnimationMixer(scene);
  const meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const pose = (clip, t) => { mixer.stopAllAction(); const a = mixer.clipAction(clip); a.play(); mixer.setTime(t); scene.updateMatrixWorld(true); };
  const skinned = (m, i, out) => { out.fromBufferAttribute(m.geometry.attributes.position, i); if (m.isSkinnedMesh) m.applyBoneTransform(i, out); return out.applyMatrix4(m.matrixWorld); };
  // fit exactly like the pilot: idle at 0.03 s, height -> 1.72 m
  const idleClip = clips.get(def.clips.find(c => c[0] === 'idle')[1]);
  pose(idleClip, .03); const box = new THREE.Box3().setFromObject(scene, true), scale = TARGET_HEIGHT / (box.max.y - box.min.y);
  // weld: one vertex per (mesh, position, uv)
  const tiles = meshes.map(m => baseColorImage(glb, g.parser.associations.get(m.material)?.materials ?? 0));
  const verts = [], key = new Map(), idx = [], v = new THREE.Vector3();
  meshes.forEach((m, mi) => {
    const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv, ix = m.geometry.index, n = ix ? ix.count : p.count;
    const remap = new Int32Array(p.count).fill(-1);
    for (let i = 0; i < p.count; i++) { const k = mi + ':' + [p.getX(i), p.getY(i), p.getZ(i), uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0].map(x => Math.round(x * 1e5)).join(',');
      let w = key.get(k); if (w === undefined) { w = verts.length; key.set(k, w); verts.push({ m: mi, i, u: uv ? uv.getX(i) : .5, v: uv ? uv.getY(i) : .5 }); } remap[i] = w; }
    for (let k = 0; k < n; k++) idx.push(remap[ix ? ix.getX(k) : k]);
  });
  // drop degenerate triangles left by welding
  const tri = []; for (let k = 0; k < idx.length; k += 3) { const [a, b, c] = [idx[k], idx[k + 1], idx[k + 2]]; if (a !== b && b !== c && a !== c) tri.push(a, b, c); }
  pose(idleClip, .03);
  const rest = new Float32Array(verts.length * 3); verts.forEach((q, k) => { skinned(meshes[q.m], q.i, v); rest.set([v.x * scale, v.y * scale, v.z * scale], k * 3); });
  await MeshoptSimplifier.ready;
  const meta = { id: def.id, source: def.file.split('/').pop(), bake: 'scripts/arena-horde/bake-horde.mjs (Nov 2026)', targetHeight: TARGET_HEIGHT, sourceTris: tri.length / 3, clips: {}, lods: {} };
  // clips (shared by both LODs): positions for every welded vertex per frame
  let row = 0; const frames = [];
  for (const [role, name, N, loop] of def.clips) {
    const clip = clips.get(name); if (!clip) throw Error(def.id + ': missing clip ' + name);
    const dur = clip.duration, list = [];
    const sampleAt = t => { pose(clip, t); const P = new Float32Array(verts.length * 3); let lo = Infinity;
      verts.forEach((q, k) => { skinned(meshes[q.m], q.i, v); P[k * 3] = v.x * scale; P[k * 3 + 1] = v.y * scale; P[k * 3 + 2] = v.z * scale; lo = Math.min(lo, P[k * 3 + 1]); });
      for (let k = 0; k < verts.length; k++) P[k * 3 + 1] -= lo; return { P, lo }; };
    for (let f = 0; f < N; f++) list.push(sampleAt(loop ? dur * f / N : dur * f / (N - 1)));
    // loop closure: the pose at t = duration vs frame 0 (the shader wraps N-1 -> 0)
    let close = 0; if (loop) { const end = sampleAt(dur * .99999).P, a = list[0].P; for (let k = 0; k < verts.length; k++) close = Math.max(close, Math.hypot(end[k * 3] - a[k * 3], end[k * 3 + 1] - a[k * 3 + 1], end[k * 3 + 2] - a[k * 3 + 2])); }
    // measured ground speed (m/s at playback rate 1) on a fitted copy
    let speed = 0; if (/walk|run|crawl/.test(role) && role !== 'crawl') { scene.scale.setScalar(scale); scene.updateMatrixWorld(true); speed = clipSpeed(THREE, scene, clip); scene.scale.setScalar(1); scene.updateMatrixWorld(true); }
    meta.clips[role] = { clip: name, row, frames: N, loop: !!loop, duration: +dur.toFixed(4), speed: +speed.toFixed(4), loopClose: +close.toFixed(4), floorSnapMax: +Math.max(...list.map(x => Math.abs(x.lo - list[0].lo))).toFixed(4) };
    frames.push(...list.map(x => x.P)); row += N;
  }
  meta.frames = row;
  const files = {};
  for (const lod of ['hi', 'lo']) {
    const target = Math.min(tri.length / 3, def.tris[lod]) * 3;
    let ind = new Uint32Array(tri);
    if (target < tri.length) { let [out] = MeshoptSimplifier.simplify(ind, rest, 3, target, 1, []);
      // scan meshes with many UV islands stop above the budget (seams are kept); finish with the sloppy pass
      if (out.length > target * 1.05) [out] = MeshoptSimplifier.simplifySloppy(ind, rest, 3, null, target, 1); ind = out; }
    // compact
    const used = new Int32Array(verts.length).fill(-1), order = []; for (const i of ind) if (used[i] < 0) { used[i] = order.length; order.push(i); }
    const V = order.length, I = ind.length, at = await atlas(tiles, TILE[lod]);
    if (V > 65535) throw Error('too many verts');
    const uv = new Float32Array(V * 2); order.forEach((w, k) => { const q = verts[w]; uv.set(at.uv(q.m, q.u, q.v), k * 2); });
    const index = new Uint16Array(I); for (let k = 0; k < I; k++) index[k] = used[ind[k]];
    // bounds over all frames, normals per frame with seams welded by position
    // floor snap again on this LOD's own vertices (the simplifier may drop the very lowest heel vertex)
    const floorF = frames.map(P => { let lo = Infinity; for (const w of order) lo = Math.min(lo, P[w * 3 + 1]); return lo; });
    const val = (P, f, w, c) => P[w * 3 + c] - (c === 1 ? floorF[f] : 0);
    const lo3 = [Infinity, Infinity, Infinity], hi3 = [-Infinity, -Infinity, -Infinity];
    frames.forEach((P, f) => { for (const w of order) for (let c = 0; c < 3; c++) { const x = val(P, f, w, c); lo3[c] = Math.min(lo3[c], x); hi3[c] = Math.max(hi3[c], x); } });
    const size = hi3.map((h, c) => Math.max(1e-6, h - lo3[c])), F = frames.length;
    const pkey = new Map(), grp = new Int32Array(V); order.forEach((w, k) => { const kk = [rest[w * 3], rest[w * 3 + 1], rest[w * 3 + 2]].map(x => Math.round(x * 1e4)).join(','); let gI = pkey.get(kk); if (gI === undefined) { gI = pkey.size; pkey.set(kk, gI); } grp[k] = gI; });
    const qp = new Int16Array(V * F * 3), qn = new Int8Array(V * F * 3), acc = new Float32Array(pkey.size * 3);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    let nan = 0;
    frames.forEach((P, f) => {
      acc.fill(0);
      for (let k = 0; k < I; k += 3) { const [a, b, c] = [order[index[k]], order[index[k + 1]], order[index[k + 2]]];
        A.fromArray(P, a * 3); B.fromArray(P, b * 3); C.fromArray(P, c * 3); N.subVectors(C, B).cross(A.sub(B));   // area-weighted
        for (const j of [index[k], index[k + 1], index[k + 2]]) { const gI = grp[j]; acc[gI * 3] += N.x; acc[gI * 3 + 1] += N.y; acc[gI * 3 + 2] += N.z; } }
      for (let k = 0; k < V; k++) { const w = order[k], o = (f * V + k) * 3;
        for (let c = 0; c < 3; c++) { const x = val(P, f, w, c); if (!Number.isFinite(x)) nan++; qp[o + c] = Math.max(-32768, Math.min(32767, Math.round((x - lo3[c]) / size[c] * 65535 - 32768))); }
        N.fromArray(acc, grp[k] * 3); const l = N.length() || 1; N.multiplyScalar(1 / l); qn[o] = Math.round(N.x * 127); qn[o + 1] = Math.round(N.y * 127); qn[o + 2] = Math.round(N.z * 127); }
    });
    if (nan) throw Error(def.id + ' ' + lod + ': NaN in bake');
    const uvOff = 0, idxOff = uv.byteLength, posOff = idxOff + index.byteLength + (index.byteLength % 4), nrmOff = posOff + qp.byteLength;
    const bin = new Uint8Array(nrmOff + qn.byteLength);
    bin.set(new Uint8Array(uv.buffer), uvOff); bin.set(new Uint8Array(index.buffer), idxOff); bin.set(new Uint8Array(qp.buffer), posOff); bin.set(new Uint8Array(qn.buffer), nrmOff);
    meta.lods[lod] = { verts: V, tris: I / 3, indices: I, uvOffset: uvOff, idxOffset: idxOff, posOffset: posOff, nrmOffset: nrmOff, bytes: bin.length, min: lo3.map(x => +x.toFixed(5)), size: size.map(x => +x.toFixed(5)), atlas: { file: def.id + '.' + lod + '.webp', width: at.W, height: at.H, bytes: at.webp.length } };
    files[def.id + '.' + lod + '.bin'] = bin; files[def.id + '.' + lod + '.webp'] = at.webp;
  }
  if (write) { mkdirSync(OUT, { recursive: true }); for (const [f, b] of Object.entries(files)) writeFileSync(OUT + f, b); writeFileSync(OUT + def.id + '.horde.json', JSON.stringify(meta, null, 1) + '\n'); }
  return meta;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), CHECK = args.includes('--check'), ids = args.filter(a => !a.startsWith('--'));
  for (const def of MODELS.filter(m => !ids.length || ids.includes(m.id))) {
    const m = await bakeModel(def, !CHECK);
    console.log(m.id.padEnd(9), 'src tris', m.sourceTris, Object.entries(m.lods).map(([k, l]) => `${k}: ${l.tris} tris ${l.verts} v ${(l.bytes / 1024).toFixed(0)} KB + atlas ${l.atlas.width}x${l.atlas.height} ${(l.atlas.bytes / 1024).toFixed(0)} KB`).join(' | '));
    for (const [r, c] of Object.entries(m.clips)) console.log('   ', r.padEnd(7), c.clip.padEnd(18), c.frames + 'f', 'dur', c.duration, 'speed', c.speed, 'm/s', 'loopClose', c.loopClose, 'm', 'snap', c.floorSnapMax);
  }
}
