// Space War ship models: asset budget, mapping coverage, kill switch, credits (npm run test:orbital).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
const SM = await import('./space-ship-models.mjs');
const W = await import('./space-combat-core.mjs');
const RM = await import('./race-models.mjs');
const DIR = new URL('../assets/space/ships/', import.meta.url);

// 1) mapping: every class, every combat hull except cb1 (CB1 GLB), every enemy type has a model in the pack
for (const c of Object.keys(W.CLASSES)) assert.ok(SM.MODEL_IDS.includes(SM.ALLY_MODEL[c]), 'ally class ' + c);
for (const h of Object.keys(W.HULL_CLASS)) if (h !== 'cb1') assert.ok(SM.MODEL_IDS.includes(SM.HULL_MODEL[h]), 'hull ' + h);
// enemy types: a pack hull, or a race/convoy registry entry (race-models.mjs) whose own GLB exists or that reuses a pack hull,
// always with a pack-hull fallback for loading / errors / ?racemodels=0
const REG = new Set(Object.keys(RM.RACE_MODELS));
for (const t of Object.keys(W.ENEMIES)) {
  const id = SM.ENEMY_MODEL[t];
  if (REG.has(id)) { const m = RM.RACE_MODELS[id]; assert.ok(SM.MODEL_IDS.includes(m.fallback), 'registry fallback ' + id); assert.ok(m.file || SM.MODEL_IDS.includes(m.ship), 'registry model ' + id); if (m.file) readFileSync(new URL(m.file, RM.RACE_DIR)); if (m.lo) readFileSync(new URL(m.lo, RM.RACE_DIR)); }
  else assert.ok(SM.MODEL_IDS.includes(id), 'enemy ' + t);
}
// each class reads differently: distinct models per ally class, per enemy type, and enemies never reuse a player hull model
assert.equal(new Set(Object.values(SM.ALLY_MODEL)).size, Object.keys(W.CLASSES).length);
assert.equal(new Set(Object.values(SM.ENEMY_MODEL)).size, Object.keys(W.ENEMIES).length);
for (const id of Object.values(SM.ENEMY_MODEL).filter(id => !REG.has(id))) assert.ok(!Object.values(SM.HULL_MODEL).includes(id), 'pirate reuses a player hull: ' + id);
assert.equal(SM.SHIP_MODELS_ON, true, 'on by default');

// 2) kill switch: ?shipmodels=0
globalThis.location = { search: '?shipmodels=0' };
assert.equal((await import('./space-ship-models.mjs?killswitch')).SHIP_MODELS_ON, false);
delete globalThis.location;

// 3) the GLBs: one mesh per id, one primitive, quantised + webp, budgets, 2 material signatures (= 2 programs) per tier
function glb(file) {
  const b = readFileSync(new URL(file, DIR)), jl = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + jl).toString());
  return { json, bin: b.subarray(20 + jl + 8), bytes: b.length };
}
function webpSize(buf) {   // VP8X / VP8 / VP8L canvas size
  const t = buf.toString('ascii', 12, 16);
  if (t === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (t === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (t === 'VP8L') { const v = buf.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  throw new Error('not webp');
}
function view(g, i) {
  const bv = g.json.bufferViews[i];
  return Buffer.from(g.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));   // copy: aligned typed-array views
}
// Dec 26 2026: +2 player hulls (striker, zenith) raised the pack budget (was 28k tris / 1.4 MB and 15k / 700 kB)
const BUDGET = { 'ships.glb': { hero: 3000, other: 2600, total: 28500, tex: 1024, heroNormal: true, bytes: 1_520_000 },
  'ships-lo.glb': { hero: 1300, other: 2000, total: 16500, tex: 512, heroNormal: false, bytes: 760_000 } };
const report = {};
for (const [file, B] of Object.entries(BUDGET)) {
  const g = glb(file), J = g.json;
  assert.ok(g.bytes <= B.bytes, `${file} ${g.bytes} bytes`);
  assert.ok(J.extensionsUsed.includes('KHR_mesh_quantization') && J.extensionsUsed.includes('EXT_texture_webp'), file + ' extensions');
  assert.ok(!J.extensionsUsed.includes('EXT_meshopt_compression') && !J.extensionsUsed.includes('KHR_draco_mesh_compression'), file + ': no WebAssembly decoder (CSP has no wasm-unsafe-eval)');
  assert.deepEqual(J.meshes.map(m => m.name).sort(), [...SM.MODEL_IDS].sort(), file + ' mesh ids');
  const sigs = new Set(); let total = 0; const tris = {};
  for (const mesh of J.meshes) {
    assert.equal(mesh.primitives.length, 1, mesh.name + ' one primitive = one draw');
    const p = mesh.primitives[0], mat = J.materials[p.material], pbr = mat.pbrMetallicRoughness;
    const hero = !!mat.emissiveTexture;
    const sig = ['base', hero && 'emissive', mat.normalTexture && 'normal', pbr.metallicRoughnessTexture && 'mr', mat.occlusionTexture && 'ao'].filter(Boolean).join('+'); sigs.add(sig);
    assert.ok(!pbr.metallicRoughnessTexture && !mat.occlusionTexture, mesh.name + ' no MR/AO maps');
    assert.equal(!!mat.normalTexture, hero && B.heroNormal, mesh.name + ' normal map only on desktop heroes');
    assert.notEqual(mat.alphaMode, 'BLEND', mesh.name + ' opaque');
    const ia = J.accessors[p.indices], n = ia.count / 3; tris[mesh.name] = n; total += n;
    assert.ok(n <= (hero ? B.hero : B.other) && n >= 300, `${file} ${mesh.name} ${n} tris`);
    // decode the index buffer: every index points at a real vertex
    const vc = J.accessors[p.attributes.POSITION].count, ib = view(g, ia.bufferView), IA = ia.componentType === 5125 ? new Uint32Array(ib.buffer, ib.byteOffset + (ia.byteOffset || 0), ia.count) : new Uint16Array(ib.buffer, ib.byteOffset + (ia.byteOffset || 0), ia.count);
    let max = 0; for (const i of IA) max = Math.max(max, i); assert.ok(max < vc, mesh.name + ' indices');
    // real length (node dequantise scale × accessor bounds along z) is a sensible ship size, nose axis = z
    const node = J.nodes.find(x => x.mesh === J.meshes.indexOf(mesh)), pa = J.accessors[p.attributes.POSITION], sc = node.scale || [1, 1, 1];
    const len = (pa.max[2] - pa.min[2]) * sc[2] * (pa.normalized ? 1 / 32767 : 1);
    assert.ok(len > 10 && len < 36, `${mesh.name} length ${len.toFixed(1)}`);
  }
  assert.ok(sigs.size <= 2, file + ' material signatures ' + [...sigs]);
  assert.ok(total <= B.total, `${file} total ${total} tris`);
  for (const img of J.images) {
    assert.equal(img.mimeType, 'image/webp');
    const [w, h] = webpSize(view(g, img.bufferView)); assert.ok(w <= B.tex && h <= B.tex, `${file} ${img.name} ${w}x${h}`);
  }
  report[file] = { bytes: g.bytes, tris: total, sigs: [...sigs] };
}
// 4) hangar thumbnail strip: 128 px per hull cell, in THUMB_ORDER
const th = readFileSync(new URL('hull-thumbs.webp', DIR)); assert.deepEqual(webpSize(th), [128 * SM.THUMB_ORDER.length, 128]);
for (const id of SM.THUMB_ORDER) assert.match(SM.thumbStyle(id), /hull-thumbs\.webp/);
// three CC-BY hero hulls (talon, raptor, mender) carry emissive maps
for (const f of Object.keys(BUDGET)) { const J = glb(f).json; assert.deepEqual(J.meshes.filter(m => J.materials[m.primitives[0].material].emissiveTexture).map(m => m.name).sort(), ['mender', 'raptor', 'talon'], f + ' heroes'); }
// 5) credits: CC-BY hulls credited exactly; CC0 pack named; no Sketchfab model without its licence line
const credits = readFileSync(new URL('../city-credits.html', import.meta.url), 'utf8'), sources = readFileSync(new URL('SOURCES.md', DIR), 'utf8');
for (const s of [credits, sources]) {
  assert.match(s, /This work is based on "space ship" \(https:\/\/sketchfab\.com\/3d-models\/space-ship-356a3acb00164c698d657146caa5ebf3\) by yanix \(https:\/\/sketchfab\.com\/yanix\) licensed under CC-BY-4\.0/);
  assert.match(s, /This work is based on "space ship" \(https:\/\/sketchfab\.com\/3d-models\/space-ship-91aad43c4a7449278d10c362aeac1c12\) by wildcake \(https:\/\/sketchfab\.com\/wildcake\) licensed under CC-BY-4\.0/);
  assert.match(s, /This work is based on "Space Ship" \(https:\/\/sketchfab\.com\/3d-models\/space-ship-75443bb3a8914533afa350b742ad1fb0\) by yacinebel \(https:\/\/sketchfab\.com\/yacinebel\) licensed under CC-BY-4\.0/);
  assert.match(s, /Quaternius[\s\S]{0,200}Ultimate Spaceships/);
}
// 6) runtime hooks: kill switch + compile-before-swap + one InstancedMesh per model type
const rt = readFileSync(new URL('space-combat.mjs', import.meta.url), 'utf8');
assert.match(rt, /if \(SHIP_MODELS_ON\) (Promise\.all\(\[)?loadShipModels/); assert.match(rt, /p = R\.compileAsync\(mg, C, S\)/); assert.match(rt, /pendingShips && C\.layers\.isEnabled\(layer\)/); assert.match(rt, /new THREE\.InstancedMesh\(m\.geometry, m\.material, n\)/);
console.log('Ship models:', JSON.stringify(report));
