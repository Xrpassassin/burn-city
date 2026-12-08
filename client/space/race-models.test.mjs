// Race / convoy / sky assets (npm run test:orbital): budgets, GLB rules, credits, kill switches.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
const RM = await import('./race-models.mjs');
function glb(url) { const b = readFileSync(url), jl = b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, 20 + jl).toString()), bin: b.subarray(20 + jl + 8), bytes: b.length }; }
function webpSize(buf) { const t = buf.toString('ascii', 12, 16);
  if (t === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (t === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (t === 'VP8L') { const v = buf.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; } throw new Error('not webp'); }
const img = (g, i) => { const bv = g.json.bufferViews[g.json.images[i].bufferView]; return Buffer.from(g.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)); };
const report = {};
for (const [id, m] of Object.entries(RM.RACE_MODELS)) {
  if (!m.file) continue;
  for (const [f, lo] of [[m.file, false], ...(m.lo ? [[m.lo, true]] : [])]) {
    const g = glb(new URL(f, RM.RACE_DIR)), J = g.json, ext = J.extensionsUsed || [];
    assert.equal(J.meshes.length, 1, f + ' one mesh'); assert.equal(J.meshes[0].primitives.length, 1, f + ' one primitive = one draw');
    assert.ok(ext.includes('KHR_mesh_quantization'), f + ' quantised');
    assert.ok(!ext.includes('KHR_draco_mesh_compression') && !ext.includes('EXT_meshopt_compression'), f + ': no wasm decoder (City CSP)');
    const p = J.meshes[0].primitives[0], tris = J.accessors[p.indices].count / 3, cap = lo ? 6000 : (m.role === 'capital' ? 17000 : 9000);
    assert.ok(tris <= cap && tris >= 100, `${f} ${tris} tris`);
    assert.ok(g.bytes <= (lo ? 400e3 : 1e6), `${f} ${g.bytes} bytes`);
    for (let i = 0; i < (J.images || []).length; i++) { assert.equal(J.images[i].mimeType, 'image/webp'); const [w, h] = webpSize(img(g, i)); assert.ok(w <= (lo ? 512 : 1024) && h <= (lo ? 512 : 1024), `${f} texture ${w}x${h}`); }
    report[f] = tris;
  }
}
assert.ok(!existsSync(new URL('hauler.glb', RM.RACE_DIR)), 'the lumpy rocket placeholder stays dropped');
// sky dome: own mesh + UVs, 4:1 WebP, 4096 desktop / 2048 phones, unlit
const SKY = new URL('../assets/space/sky/', import.meta.url);
for (const [f, w] of [['sky-deep.glb', 4096], ['sky-deep-lo.glb', 2048]]) {
  const g = glb(new URL(f, SKY)), J = g.json; assert.deepEqual(webpSize(img(g, 0)), [w, w / 4], f); assert.ok(J.extensionsUsed.includes('KHR_materials_unlit'));
  assert.ok(J.meshes[0].primitives[0].attributes.TEXCOORD_0 != null, f + ' keeps its UVs');
}
// credits: every CC-BY line in the SOURCES files is in city-credits.html (as linked html) and names the model + author
const credits = readFileSync(new URL('../city-credits.html', import.meta.url), 'utf8');
for (const src of [new URL('SOURCES.md', RM.RACE_DIR), new URL('SOURCES.md', SKY)]) {
  for (const line of readFileSync(src, 'utf8').split('\n').filter(l => l.startsWith('- This work is based on'))) {
    const m = line.match(/"(.+)" \((\S+)\) by (.+) \((\S+)\) licensed under CC-BY-4\.0/); assert.ok(m, line);
    assert.ok(credits.includes(`href="${m[2]}"`) && credits.includes(`"${m[1]}"`) && credits.includes(`>${m[3]}</a>`), 'credited: ' + m[1]);
  }
}
for (const id of Object.keys(RM.RACE_MODELS).filter(k => RM.RACE_MODELS[k].file)) assert.ok(readFileSync(new URL('SOURCES.md', RM.RACE_DIR), 'utf8').includes(`| ${id} |`), 'SOURCES row ' + id);
// kill switches
globalThis.location = { search: '?racemodels=0' }; assert.equal((await import('./race-models.mjs?k')).RACE_MODELS_ON, false);
const roam = readFileSync(new URL('../js/space-roam.mjs', import.meta.url), 'utf8'); assert.match(roam, /get\('skybox'\) !== '0'/); assert.match(roam, /depthWrite: false/);
assert.match(readFileSync(new URL('gof.mjs', import.meta.url), 'utf8'), /Q\.get\('races'\) !== '0'/);
console.log('race models ok', JSON.stringify(report));

// Check both shipped G9 point clouds, not just a synthetic rotation. Its narrow
// cockpit boom occupies +X; its broad engine block sits at the other end.
const { BufferGeometry, Float32BufferAttribute, Vector3 } = await import('three');
for (const lo of [false, true]) {
  const f = RM.raceFile('frt-rigger', lo), g = glb(new URL(f, RM.RACE_DIR)), J = g.json;
  const node = J.nodes[0], a = J.accessors[J.meshes[0].primitives[0].attributes.POSITION], v = J.bufferViews[a.bufferView];
  assert.equal(a.componentType, 5122);
  const data = [], base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? 6;
  for (let i = 0; i < a.count; i++) for (let j = 0; j < 3; j++) {
    data.push(Math.max(-1, g.bin.readInt16LE(base + stride * i + 2 * j) / 32767) * node.scale[j] + node.translation[j]);
  }
  const geo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(data, 3));
  const tip = data.filter((_, i) => i % 3 === 0).indexOf(Math.max(...data.filter((_, i) => i % 3 === 0)));
  RM.alignRaceGeometry('frt-rigger', geo);
  geo.computeBoundingBox();
  const sz = geo.boundingBox.getSize(new Vector3());
  assert.ok(sz.z > sz.x * 1.2 && sz.z > 59 && sz.z <= 60.01, f + ' full length follows the flight axis');
  assert.ok(geo.attributes.position.getZ(tip) < -29, f + ' actual cockpit tip is at negative Z');
}
const corrective = Object.keys(RM.RACE_MODELS).filter(id => RM.RACE_MODELS[id].noseYaw);
assert.deepEqual(corrective, ['frt-rigger'], 'do not rotate models that are already aligned');
