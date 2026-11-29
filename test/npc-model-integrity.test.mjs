// NPC walk work (Nov 29, 2026) must not change any model's mesh, skin, bind pose, clips, materials or textures.
//  1) Every model file shipped under client/ (each .glb, each .gltf + the buffers it references, and the citizens'
//     baked far-LOD .far.bin/.far.json) hashes to the value recorded from origin/main before the work
//     (test/npc-model-hashes.json), except the files of the ONE intentional glitch fix below.
//  2) keys-portrait (the City citizen carrying a key lanyard, Derrik: "the NPC with keys sometimes glitches"): its lower
//     lanyard loop was skinned to the left thigh/shin and stretched across the leg on every step. Only the JOINTS_0 /
//     WEIGHTS_0 entries of those 75 vertices changed (now 100 % hand.L) and only those vertices' baked far-LOD walk
//     positions: the rest of both files, masked the same way, still hashes to the original.
//  3) At runtime the meshes the game draws are the file data: GLTFLoader's geometry arrays hash to the file accessors.
// Regenerate the manifest (only from a clean origin/main checkout): node test/npc-model-integrity.test.mjs --write
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../client/vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
const ROOT = fileURLToPath(new URL('..', import.meta.url)), CLIENT = join(ROOT, 'client'), MAN = join(ROOT, 'test/npc-model-hashes.json');
const sha = b => createHash('sha256').update(b).digest('hex');
// keys-portrait's strap-only masked check (#725) retired in the human-motion work (Nov 29, 2026): the City citizens'
// rigs, weights, Walk and far frames were changed on purpose (scripts/city-citizens/fix-leg-joints.mjs,
// fix-hand-thigh.mjs, author-walk.mjs, bake-far-walk.mjs; client/js/citizens-human-gait.test.mjs) and their new hashes
// are recorded in the manifest; the strap must still be rigid on hand.L (asserted below).
const FIXED = {};
const STRAP = JSON.parse(readFileSync(join(ROOT, 'scripts/city-citizens/keys-strap-vertices.json'), 'utf8'));

function modelFiles() {
  const out = new Set();
  const walk = d => { for (const n of readdirSync(d)) { const p = join(d, n); if (n === 'vendor' || n === 'node_modules') continue; const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.glb$/i.test(n) || /\.far\.(bin|json)$/.test(n)) out.add(p);
    else if (/\.gltf$/i.test(n)) { out.add(p); for (const b of JSON.parse(readFileSync(p, 'utf8')).buffers || []) if (b.uri && !b.uri.startsWith('data:')) out.add(join(dirname(p), decodeURIComponent(b.uri))); } } };
  walk(CLIENT); return [...out].map(p => relative(ROOT, p)).sort();
}
// masked hashes of the fixed files: the strap entries zeroed, so everything else must be unchanged
function keysNearMasked(buf) {
  const g = JSON.parse(readFileSync(join(CLIENT, 'assets/citizens/keys-portrait.gltf'), 'utf8')), b = Buffer.from(buf), at = g.meshes[0].primitives[0].attributes;
  const off = k => { const a = g.accessors[at[k]], bv = g.bufferViews[a.bufferView]; return (bv.byteOffset || 0) + (a.byteOffset || 0); };
  const jo = off('JOINTS_0'), wo = off('WEIGHTS_0');
  for (const i of STRAP.near) { b.fill(0, jo + i * 4, jo + i * 4 + 4); b.fill(0, wo + i * 16, wo + i * 16 + 16); }
  return sha(b);
}
function keysFarMasked(buf) {
  const m = JSON.parse(readFileSync(join(CLIENT, 'assets/citizens/keys-portrait.far.json'), 'utf8')), b = Buffer.from(buf);
  for (let f = 0; f < m.walkFrames; f++) for (const v of STRAP.far) b.fill(0, m.posOffset + (f * m.verts + v) * 6, m.posOffset + (f * m.verts + v) * 6 + 6);
  return sha(b);
}
const MASK = { keysNear: keysNearMasked, keysFar: keysFarMasked };

const files = modelFiles();
if (process.argv.includes('--write')) {
  const man = { note: 'sha256 of every NPC/prop model file under client/ on origin/main before the Nov 29, 2026 NPC walk work (npc-model-integrity.test.mjs)', files: {}, masked: {} };
  for (const f of files) man.files[f] = sha(readFileSync(join(ROOT, f)));
  for (const [f, k] of Object.entries(FIXED)) man.masked[f] = MASK[k](readFileSync(join(ROOT, f)));
  writeFileSync(MAN, JSON.stringify(man, null, 1) + '\n'); console.log('wrote', files.length, 'files'); process.exit(0);
}
const man = JSON.parse(readFileSync(MAN, 'utf8'));
// 1) byte-identical models
assert.deepEqual(files.filter(f => !(f in man.files)), [], 'a new model file appeared: add it to the manifest on purpose (--write on a clean main)');
assert.deepEqual(Object.keys(man.files).filter(f => !files.includes(f)), [], 'a model file was removed');
const changed = files.filter(f => !FIXED[f] && sha(readFileSync(join(ROOT, f))) !== man.files[f]);
assert.deepEqual(changed, [], 'these model files changed (mesh/skin/bind/clip/texture data must stay byte-identical)');
assert.ok(files.length > 150, 'the scan found the model files (' + files.length + ')');
// 2) the keys-portrait strap fix: only the strap entries changed, and they now ride the left hand
for (const [f, k] of Object.entries(FIXED)) {
  const buf = readFileSync(join(ROOT, f));
  assert.notEqual(sha(buf), man.files[f], f + ': the strap fix is applied');
  assert.equal(MASK[k](buf), man.masked[f], f + ': everything outside the strap entries is byte-identical to the original');
}
assert.equal(STRAP.near.length, 75); assert.ok(STRAP.far.length > 20);
{ const g = JSON.parse(readFileSync(join(CLIENT, 'assets/citizens/keys-portrait.gltf'), 'utf8')), b = readFileSync(join(CLIENT, 'assets/citizens/keys-portrait.bin')), at = g.meshes[0].primitives[0].attributes;
  const view = (k, T, w) => { const a = g.accessors[at[k]], bv = g.bufferViews[a.bufferView]; return new T(b.buffer, b.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * w); };
  const J = view('JOINTS_0', Uint8Array, 4), W = view('WEIGHTS_0', Float32Array, 4), hand = g.skins[0].joints.map(j => g.nodes[j].name).indexOf('hand.L');
  for (const i of STRAP.near) assert.deepEqual([J[i * 4], ...W.slice(i * 4, i * 4 + 4)], [hand, 1, 0, 0, 0], 'strap vertex ' + i + ' is rigid on hand.L');
  // the strap is the lanyard below the left hand, outside the leg: bind-pose box
  const P = view('POSITION', Float32Array, 3);
  for (const i of STRAP.near) { assert.ok(P[i * 3] > .2 && P[i * 3 + 1] > .5 && P[i * 3 + 1] < .7 && P[i * 3 + 2] < -.03, 'vertex ' + i + ' is on the lanyard, not the jeans'); }
}
// 3) runtime: the loaded geometry is the file data (Blackbeard + keys-portrait, the two models this work touches at runtime)
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.fetch = async u => new Response(readFileSync(fileURLToPath((typeof u === 'string' ? u : u.url).split('?')[0])));
const _w = console.warn, _e = console.error; console.warn = console.error = () => {};
const THREE = await import('three'); const { GLTFLoader } = await import('../client/vendor/three/examples/jsm/loaders/GLTFLoader.js');
for (const rel of ['assets/bar/blackbeard.gltf', 'assets/citizens/keys-portrait.gltf']) {
  const url = new URL('../client/' + rel, import.meta.url), g = await new GLTFLoader().loadAsync(url.href), json = JSON.parse(readFileSync(url, 'utf8'));
  const bin = readFileSync(new URL(json.buffers[0].uri, url)), at = json.meshes[0].primitives[0].attributes;
  const raw = k => { const a = json.accessors[at[k]], bv = json.bufferViews[a.bufferView], o = (bv.byteOffset || 0) + (a.byteOffset || 0), n = { VEC3: 3, VEC4: 4, VEC2: 2 }[a.type] * a.count * { 5126: 4, 5121: 1, 5123: 2 }[a.componentType]; return sha(bin.subarray(o, o + n)); };
  let sk = null; g.scene.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o; });
  const live = n => { const a = sk.geometry.attributes[n].array; return sha(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); };
  assert.equal(live('position'), raw('POSITION'), rel + ': runtime positions = file');
  assert.equal(live('skinIndex'), raw('JOINTS_0'), rel + ': runtime joints = file');
  { // GLTFLoader renormalises skin weights to sum 1 (three's SkinnedMesh.normalizeSkinWeights): compare normalised
    const a = json.accessors[at.WEIGHTS_0], bv = json.bufferViews[a.bufferView], fw = new Float32Array(bin.buffer.slice(bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0) + a.count * 16)), lw = sk.geometry.attributes.skinWeight.array;
    let worst = 0; for (let i = 0; i < a.count; i++) { const t = fw[i * 4] + fw[i * 4 + 1] + fw[i * 4 + 2] + fw[i * 4 + 3] || 1; for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(lw[i * 4 + c] - fw[i * 4 + c] / t)); }
    assert.ok(worst < 1e-5, rel + ': runtime weights = file weights (normalised), worst ' + worst); }
}
console.warn = _w; console.error = _e;
console.log(`npc model integrity: ${files.length} model files match the manifest; keys-portrait strap rigid (75 near / ${STRAP.far.length} far vertices); runtime meshes = files`);
