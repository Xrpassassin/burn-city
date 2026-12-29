// Real-zombie instanced horde (zombie-horde.mjs, Nov 29, 2026): bake sanity, shared program, phase / cadence, the
// procedural fallback path and the Homefront siege wiring. Fairness (renderers never write simulation state) lives
// in zombie-human-motion.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const THREE = await import('./vendor/three.module.min.js');
const H = await import('./zombie-horde.mjs');
const dir = new URL('./assets/zombies/horde/', import.meta.url);
const BUDGET = { lo: 1500, hi: 5000 }, IDS = ['human', 'hazmat', 'thin', 'survivor'];
const metas = {};
for (const id of IDS) {
  const meta = JSON.parse(readFileSync(new URL(id + '.horde.json', dir), 'utf8')); metas[id] = meta;
  assert.ok(meta.clips.idle && meta.clips.walk, id + ': idle + walk baked');
  if (id !== 'survivor') assert.ok(meta.clips.attack, id + ': attack baked');
  for (const lod of ['hi', 'lo']) {
    const L = meta.lods[lod], buf = readFileSync(new URL(id + '.' + lod + '.bin', dir));
    assert.equal(buf.length, L.bytes, id + ' ' + lod + ' bin size');
    assert.ok(existsSync(new URL(L.atlas.file, dir)), id + ' atlas');
    assert.ok(L.tris <= BUDGET[lod], `${id} ${lod}: ${L.tris} tris <= ${BUDGET[lod]}`);
    assert.ok(L.verts <= 4096, 'VAT width fits every phone (<= 4096)');
    const d = H.decodeHordeBake(meta, lod, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    for (const x of d.P) assert.ok(Number.isFinite(x), 'no NaN position');
    for (const x of d.uv) assert.ok(x >= 0 && x <= 1, 'uv inside the atlas');
    for (let k = 0; k < d.index.length; k++) assert.ok(d.index[k] < d.V);
    let nl = 0; for (let i = 0; i < d.N.length; i += 3) nl += Math.hypot(d.N[i], d.N[i + 1], d.N[i + 2]); assert.ok(Math.abs(nl / (d.N.length / 3) - 1) < .02, 'unit normals');
    const frame = f => d.P.subarray(f * d.V * 3, (f + 1) * d.V * 3);
    const lowY = f => { let lo = Infinity; const p = frame(f); for (let i = 1; i < p.length; i += 3) lo = Math.min(lo, p[i]); return lo; };
    const span = (a, b) => { let m = 0; const p = frame(a), q = frame(b); for (let i = 0; i < p.length; i += 3) m = Math.max(m, Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1], p[i + 2] - q[i + 2])); return m; };
    for (const [role, c] of Object.entries(meta.clips)) {
      // feet on the ground: the lowest vertex of every frame is on the floor (death included: the corpse lies on it)
      for (let f = c.row; f < c.row + c.frames; f++) assert.ok(Math.abs(lowY(f)) < .004, `${id} ${lod} ${role} frame ${f - c.row}: lowest point ${lowY(f).toFixed(4)} m`);
      // height: an upright idle / walk is a person-sized body (fitted 1.72 m at idle)
      if (role === 'idle') { let hi = -Infinity; const p = frame(c.row); for (let i = 1; i < p.length; i += 3) hi = Math.max(hi, p[i]); assert.ok(hi > 1.4 && hi < 2.1, `${id} idle height ${hi.toFixed(2)}`); }
      if (!c.loop) continue;
      // loops close: wrapping last -> first is no bigger a jump than the clip's own frame steps (+ the bake's own measure)
      let step = 0; for (let f = c.row; f < c.row + c.frames - 1; f++) step = Math.max(step, span(f, f + 1));
      const wrap = span(c.row + c.frames - 1, c.row);
      assert.ok(wrap <= step * 1.6 + .01, `${id} ${lod} ${role}: wrap ${wrap.toFixed(3)} vs step ${step.toFixed(3)}`);
      assert.ok(c.loopClose < .04, `${id} ${role}: clip end vs start ${c.loopClose} m`);
    }
  }
}
// strides were measured from planted feet (not assumed) for the walkers
for (const id of ['human', 'hazmat', 'thin', 'survivor']) assert.ok(metas[id].clips.walk.speed > .1, id + ' walk ground speed measured');
assert.ok(metas.thin.clips.run.speed > metas.thin.clips.walk.speed, 'thin run is faster than its walk');
assert.ok(metas.thin.clips.death && !metas.thin.clips.death.loop, 'thin has a one-shot death');

// ---- shared program: same cache key + identical shader text for every model (one compile for the whole horde)
{
  const mats = IDS.map(id => H.hordeMaterial(THREE, null, new THREE.DataTexture(), new THREE.DataTexture(), metas[id].lods.lo.verts, metas[id].frames));
  const keys = new Set(mats.map(m => m.customProgramCacheKey())); assert.deepEqual([...keys], ['horde-vat']);
  const texts = new Set(mats.map(m => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: '' }; m.onBeforeCompile(sh); assert.ok(sh.uniforms.vatInfo.value.x > 0); return sh.vertexShader; }));
  assert.equal(texts.size, 1, 'per-model sizes ride in uniforms, not shader text');
  const [vs] = texts; assert.match(vs, /vec3 transformed = mix\(vatAt\(vatP, vrA\), vatAt\(vatP, vrB\), aB\.w\)/); assert.doesNotMatch(vs, /gl_InstanceID/);
  assert.ok(mats.every(m => m.alphaTest === mats[0].alphaTest && m.side === mats[0].side), 'same defines');
}
// ---- loader + writer in node (no textures): one InstancedMesh per model, draws = model types with bodies
const fetchFn = async u => new Response(readFileSync(fileURLToPath(u)));
const models = await H.loadHordeModels(THREE, H.HORDE_ARENA_MODELS, { lod: 'lo', capacity: 48, fetchFn, loadTexture: async () => null });
assert.deepEqual([...models.keys()].sort(), ['hazmat', 'human', 'thin']);
for (const m of models.values()) { assert.ok(m.mesh.isInstancedMesh && m.mesh.instanceColor, 'instanced + colour before compile'); assert.ok(m.tris <= 1500); }
const W = H.createHordeWriter(THREE, models), motion = H.createHordeMotion();
W.begin(); assert.equal(W.end(), 0, 'no bodies: no draws');
W.begin(); for (let i = 0; i < 40; i++) W.put(['human', 'thin', 'hazmat'][i % 3], i, 0, 0, 0, 0, 0, 1, 1, 1, motion.step('z' + i, models.get(['human', 'thin', 'hazmat'][i % 3]).meta, 'walk', 1 / 30, { speed: 1.2 }), 1, 1, 1);
assert.equal(W.end(), 3, '40 zombies, 3 model types: 3 draws');
assert.ok([...models.values()].every(m => m.mesh.visible && m.mesh.count > 0));
// ---- phase / cadence: own phase per zombie, rate from the measured stride, cross-fade on a state change
{
  const meta = metas.thin, a = H.createHordeMotion();
  const p1 = a.step('z1', meta, 'walk', 0, { speed: 1 }).A[2], p2 = a.step('z2', meta, 'walk', 0, { speed: 1 }).A[2];
  assert.notEqual(p1, p2, 'each zombie starts at its own phase');
  const c = meta.clips.walk, dt = .1, before = a.step('z3', meta, 'walk', 0, { speed: 1, scale: 1 }).A[2], after = a.step('z3', meta, 'walk', dt, { speed: 1, scale: 1 }).A[2];
  const want = Math.max(.3, Math.min(2.2, 1 / c.speed * H.hordeJitter('z3'))) * dt / c.duration;
  assert.ok(Math.abs(((after - before + 1) % 1) - want) < 1e-9, 'phase rate = ground speed / measured stride speed');
  const big = a.step('z4', meta, 'walk', dt, { speed: 1, scale: 1.5 }); a.step('z4', meta, 'walk', dt, { speed: 1, scale: 1.5 });
  const sw = a.step('z4', meta, 'attack', 1 / 60, { speed: 0 }); assert.equal(sw.A[0], meta.clips.attack.row); assert.equal(sw.B[0], meta.clips.walk.row); assert.ok(sw.B[3] > .8, 'old clip fades out');
  for (let i = 0; i < 20; i++) a.step('z4', meta, 'attack', 1 / 60); assert.equal(a.step('z4', meta, 'attack', 1 / 60).B[3], 0, 'fade done in ~0.18 s');
  const d = a.step('z5', meta, 'death', 0, { oneShotTime: meta.clips.death.duration * 2 }); assert.equal(d.A[3], 0, 'death is a one-shot'); assert.equal(d.A[2], 1, 'death clamps on its last frame');
  const h = a.step('h1', metas.human, 'death', 0, {}); assert.equal(h.role, 'idle', 'no death clip: the body holds a pose (fx.js topples it)');
  void big;
}
// ---- flags + fallback
assert.equal(H.hordeEnabled('?horde=classic'), false); assert.equal(H.hordeEnabled(''), true); assert.equal(H.hordeEnabled('?q=low'), true);
assert.equal(H.hordeLod({ low: true }), 'lo'); assert.equal(H.hordeLod({ mobile: true }), 'lo'); assert.equal(H.hordeLod({}), 'hi');
await assert.rejects(H.loadHordeModels(THREE, ['human'], { fetchFn: async () => new Response('', { status: 404 }), loadTexture: async () => null }), 'a missing bake rejects (callers keep the procedural rig)');
const fx = readFileSync(new URL('./fx.js', import.meta.url), 'utf8');
assert.match(fx, /\.catch\(e => \{ horde = null; console\.warn\('\[Zombies\] real-zombie horde unavailable; procedural fallback:'/, 'bake failure keeps the procedural rig');
assert.match(fx, /const hordeWanted = hordeEnabled\(\);/, '?horde=classic keeps the procedural rig');
assert.match(fx, /await H\.compileHorde\(renderer, camera, scene, models, THREE\);[^\n]*\n\s*for \(const m of models\.values\(\)\) scene\.add\(m\.mesh\);/, 'program compiled before the meshes join the scene');
assert.match(fx, /distantLOD: !hordeWanted/, 'the horde replaces the frozen-idle distant LOD');
assert.match(fx, /lod: H\.hordeLod\(\{ low, mobile \}\)/, 'phones / low tier get the decimated bake');
const arena = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
assert.match(arena, /createZombieFX\(scene, \{ low: LOW, renderer: r, camera: cam, mobile \}\)/, 'Arena hands the renderer + camera for the boot compile');
// ---- Homefront siege: same horde, boxes as fallback, guards are the survivor
const siege = readFileSync(new URL('./homefront-siege.mjs', import.meta.url), 'utf8');
const S = await import('./homefront-siege.mjs');
assert.deepEqual([...S.SIEGE_HORDE_MODELS], ['thin', 'human', 'survivor']);
assert.equal(S.siegeMemberModel({ id: 'x', brute: true }), 'human', 'brutes: the bulkier real human');
assert.ok(new Set(Array.from({ length: 40 }, (_, i) => S.siegeMemberModel({ id: 'm' + i }))).size === 2, 'regulars mix thin + human');
assert.match(siege, /if \(hordeEnabled\(\)\) \{/); assert.match(siege, /box fallback/);
assert.match(siege, /bodies\.visible = heads\.visible = false;/, 'boxes hidden only once the horde is ready');
assert.match(readFileSync(new URL('./homefront-classic.html', import.meta.url), 'utf8'), /createSiegeView\(THREE,scene,\{coarse:matchMedia\('\(pointer: coarse\)'\)\.matches,renderer,camera\}\)/);
{ // siege horde in node: 30 members + 2 guards -> 3 draws, walkers walk, members at the wall attack
  const sm = await H.loadHordeModels(THREE, S.SIEGE_HORDE_MODELS, { lod: 'lo', capacity: 36, fetchFn, loadTexture: async () => null });
  const w = H.createHordeWriter(THREE, sm), mo = H.createHordeMotion(); w.begin();
  for (let i = 0; i < 30; i++) { const m = { id: 'm' + i, brute: i % 7 === 0 }, id = S.siegeMemberModel(m); w.put(id, 0, 0, 0, 0, 0, 0, 1, 1, 1, mo.step(m.id, sm.get(id).meta, i < 10 ? 'attack' : 'walk', 1 / 30, { speed: 1.2 }), 1, 1, 1); }
  for (let g = 0; g < 2; g++) w.put('survivor', 0, 0, 0, 0, 0, 0, 1, 1, 1, mo.step('g' + g, sm.get('survivor').meta, 'idle', 1 / 30), 1, 1, 1);
  assert.equal(w.end(), 3, 'siege: thin + human + survivor = 3 draws (boxes: 2 + 2 per guard)');
}
console.log('zombie horde: bakes sane (no NaN, unit normals, feet on the floor every frame, loops close, tri budgets lo<=1500 / hi<=5000), one shared program, own phase + measured-stride cadence + cross-fades, 3 draws for a 40-zombie wave, fallback + ?horde=classic wired, Homefront siege on the same horde');
