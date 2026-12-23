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

// Nose registry (space-ship-models.mjs RACE_NOSE_OFFSET), checked on the shipped point clouds, desktop + phone files.
// References: renders in HANDOFF "Ship orientation audit" + each model's Sketchfab shot (SOURCES.md).
const { BufferGeometry, Float32BufferAttribute, Vector3 } = await import('three');
const SM = await import('./space-ship-models.mjs');
for (const id of Object.keys(RM.RACE_MODELS).filter(k => RM.RACE_MODELS[k].file)) assert.ok(Array.isArray(SM.RACE_NOSE_OFFSET[id]), 'race nose registry entry ' + id);
assert.deepEqual(Object.keys(SM.RACE_NOSE_OFFSET).filter(id => SM.RACE_NOSE_OFFSET[id][0] || SM.RACE_NOSE_OFFSET[id][1]), ['lattice-capital'], 'only the Spire Warden flies nose-backwards in its GLB');
assert.equal(SM.NOSE_OFFSET['lattice-capital'], undefined, 'race offsets are baked at load, never applied again at pose time');
function cloud(id, lo) {
  const f = RM.raceFile(id, lo), g = glb(new URL(f, RM.RACE_DIR)), J = g.json;
  const node = J.nodes.find(n => n.mesh === 0) || J.nodes[0], a = J.accessors[J.meshes[0].primitives[0].attributes.POSITION], v = J.bufferViews[a.bufferView];
  assert.equal(a.componentType, 5122, f + ' int16 positions');
  const data = [], base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? 6, sc = node.scale || [1, 1, 1], tr = node.translation || [0, 0, 0];
  for (let i = 0; i < a.count; i++) for (let j = 0; j < 3; j++) data.push(Math.max(-1, g.bin.readInt16LE(base + stride * i + 2 * j) / 32767) * sc[j] + tr[j]);
  return RM.alignRaceGeometry(id, new BufferGeometry().setAttribute('position', new Float32BufferAttribute(data, 3)));
}
// width (x span) of the hull within the first / last 15 % of its length
function ends(geo) {
  geo.computeBoundingBox(); const bb = geo.boundingBox, L = bb.max.z - bb.min.z, P = geo.attributes.position, span = (lo, hi) => { let a = Infinity, b = -Infinity; for (let i = 0; i < P.count; i++) { const z = P.getZ(i); if (z >= lo && z <= hi) { a = Math.min(a, P.getX(i)); b = Math.max(b, P.getX(i)); } } return b - a; };
  return { front: span(bb.min.z, bb.min.z + L * .15), rear: span(bb.max.z - L * .15, bb.max.z), bb };
}
for (const lo of [false, true]) {
  const cap = ends(cloud('lattice-capital', lo));
  assert.ok(cap.front < cap.rear * .5, `lattice-capital ${lo ? 'lo' : 'hi'}: the pointed prow leads at -Z after alignment (${cap.front.toFixed(1)} vs ${cap.rear.toFixed(1)})`);
  const rig = cloud('frt-rigger', lo); rig.computeBoundingBox(); const r = rig.boundingBox, P = rig.attributes.position;
  const med = k => { const a = []; for (let i = 0; i < P.count; i++) a.push(P['get' + k](i)); a.sort((x, y) => x - y); return a[a.length >> 1]; }, mx = med('X'), my = med('Y');
  // G9 "Twilight" layout: one long side wing (+X) and one ventral wing (-Y) off a hull that runs along Z, upright, untouched
  assert.ok(r.max.x - mx > (mx - r.min.x) * 1.3 && my - r.min.y > (r.max.y - my) * 1.3, `frt-rigger ${lo ? 'lo' : 'hi'}: side wing + ventral wing, upright (${[mx, my].map(v => v.toFixed(1))})`);
}
console.log('race nose registry ok');
