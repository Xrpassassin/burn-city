// Dawnmere "vale alive" dressing (vale-dress.js): grass / flower fields on a scrolling cell grid, sky dressing, terrain +
// water shader detail, the shared sway program and the ?valefx=0 kill switch.
// Covers: the scatter is deterministic and respects biomes (no grass on water or road, none under the waterline);
// moving one cell re-scatters only one row of cells (never the whole field) and the per-frame budget holds; the field
// window stays centred on the hero; every dress material keeps ONE program key (constants as uniforms) and their shader
// patches find the chunks they hook; nothing adds a light; dispose frees everything; dawnmere.js wires it behind VALEFX
// and the nature sway shares one program; the kill switch turns it all off.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx2d = { createRadialGradient: () => ({ addColorStop() { } }), fillRect() { }, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() { } };
globalThis.document = { createElement: () => ({ width: 64, height: 64, getContext: () => ctx2d }) };
const THREE = await import('three');
const W = await import('./dawnmere-gen.mjs');
const D = await import('./vale-dress.js');

// ---------- scatter: deterministic, biome-aware
assert.equal(D.VALEFX, true, 'on by default');
assert.equal(D.hcell(3, -7, 2, 1), D.hcell(3, -7, 2, 1)); assert.notEqual(D.hcell(3, -7, 2, 1), D.hcell(3, -7, 3, 1));
for (let i = 0; i < 2000; i++) { const h = D.hcell(i, -i * 3, i % 7, i % 5); assert.ok(h >= 0 && h < 1); }
let grassN = 0, flowerN = 0, wet = 0;
for (let cx = -150; cx < 150; cx += 7) for (let cz = -150; cz < 150; cz += 7) {
  const a = D.scatterCell(cx, cz, 16, 6, W, 'grass'), b = D.scatterCell(cx, cz, 16, 6, W, 'grass');
  assert.deepEqual(a, b, 'same cell scatters the same (grass never swims when a cell is refilled)');
  for (const t of a) if (t) { grassN++; const bi = W.biomeAt(t.x, t.z); assert.ok(bi !== 'water' && bi !== 'road', 'no grass on ' + bi); assert.ok(t.y >= W.WATER + .25, 'grass above the waterline'); assert.ok(t.x >= cx * 6 && t.x < (cx + 1) * 6 && t.z >= cz * 6 && t.z < (cz + 1) * 6, 'stays in its cell'); assert.ok(t.c.every(v => v > 0 && v < 1.2)); }
  else wet++;
  for (const t of D.scatterCell(cx, cz, 4, 6, W, 'flower')) if (t) { flowerN++; assert.ok(D.FLOWER_BIOME[W.biomeAt(t.x, t.z)] > 0); }
}
assert.ok(grassN > 10000 && wet > 1000 && flowerN > 500, `grass ${grassN}, hidden ${wet}, flowers ${flowerN}`);

// ---------- cell window + slots
for (const K of [9, 13, 17]) {
  const seen = new Set(); for (let cz = 40; cz < 40 + K; cz++) for (let cx = -20; cx < -20 + K; cx++) seen.add(D.slotOf(cx, cz, K));
  assert.equal(seen.size, K * K, 'a KxK window maps onto every slot exactly once');
  const w = D.cellWindow(100.5, -33, 6, K); assert.equal(w.x1 - w.x0 + 1, K); assert.ok(100.5 >= w.x0 * 6 && 100.5 < (w.x1 + 1) * 6 && -33 >= w.z0 * 6 && -33 < (w.z1 + 1) * 6);
}

// ---------- the dress: one program key per material, no lights, budgeted re-scatter
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, .15, 800), windU = { value: 0 };
for (const tier of ['low', 'medium', 'high']) {
  const T = D.dressTier(tier), dr = D.createValeDress({ scene, camera, tier, W, windU });
  assert.equal(dr.grass.n, T.K * T.K * T.per); assert.equal(dr.flowers.n, T.K * T.K * T.fl);
  let lights = 0; dr.grp.traverse(o => { if (o.isLight) lights++; }); assert.equal(lights, 0, 'no lights (a new light recompiles every lit program)');
  // first frame fills the nearest 12 cells, the rest over the next frames
  dr.update(.016, 0, 0, {}); assert.equal(dr.grass.filled, 12, 'first frame budget'); 
  for (let i = 0; i < 40 && dr.grass.queue.length; i++) dr.update(.016, 0, 0, {});
  assert.equal(dr.grass.filled, T.K * T.K, 'whole field filled');
  // walk exactly one cell east: only one column of cells re-scatters
  const f0 = dr.grass.filled; for (let i = 0; i < 4; i++) dr.update(.016, T.cell, 0, {}); assert.equal(dr.grass.filled - f0, T.K, 'one column per cell walked');
  // a waystone jump re-fills the whole window, nearest first, 12 cells a frame
  const f1 = dr.grass.filled; dr.update(.016, 300, 240, {}); assert.equal(dr.grass.filled - f1, 12);
  const q = dr.grass.queue; for (let i = 1; i < q.length; i++) assert.ok(q[i][2] >= q[i - 1][2], 'nearest cells first');
  // sky dressing follows the time of day: stars + moon only at night, sun glow by day
  const sunUp = new THREE.Vector3(.3, .8, .2), sunDown = new THREE.Vector3(.3, -.8, .2);
  dr.update(.016, 300, 240, { night: 0, sunDir: sunUp, pal: { horizon: 0xaaccee, sun: 0xffffff } }); let s = dr.state(); assert.equal(s.stars, 0); assert.equal(s.moon, 0); assert.ok(s.sun > .3); assert.ok(!dr.stars.visible && !dr.moon.visible && dr.sunG.visible, 'unseen sky parts cost no draw');
  dr.update(.016, 300, 240, { night: 1, sunDir: sunDown, pal: { horizon: 0x16213e, sun: 0xb8c8f0 } }); s = dr.state(); assert.ok(s.stars > .8 && s.moon > .8 && s.sun === 0, JSON.stringify(s));
  dr.update(.016, 300, 240, { night: 1, rain: 1, sunDir: sunDown }); s = dr.state(); assert.equal(s.stars, 0, 'rain hides the stars'); assert.equal(s.moon, 0);
  // shader patches: find their hooks in three's real chunks, keep one program key
  for (const m of [dr.grass.mesh.material, dr.flowers.mesh.material]) {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    m.onBeforeCompile(sh); assert.match(sh.vertexShader, /uniform float uFade/); assert.match(sh.vertexShader, /instanceMatrix\[3\]/); assert.ok(sh.uniforms.uTime === windU && sh.uniforms.uEye, 'shared uniforms');
    assert.match(sh.fragmentShader, /varying float vH/); assert.doesNotMatch(sh.vertexShader + sh.fragmentShader, /\d\.\d{4,}/, 'no baked per-tier constants');
  }
  assert.equal(dr.grass.mesh.material.customProgramCacheKey(), 'vale-grass'); assert.equal(dr.flowers.mesh.material.customProgramCacheKey(), 'vale-flowers');
  assert.ok(dr.grass.mesh.frustumCulled === false && !dr.grass.mesh.castShadow, 'one always-drawn instanced mesh, no shadow pass');
  const n0 = scene.children.length; dr.dispose(); assert.equal(scene.children.length, n0 - 1, 'dispose removes the group');
}
// terrain + water patches hook real chunks and keep one key each
const tm = new THREE.MeshStandardMaterial(); D.dressTerrain(tm, W.WATER);
let sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; tm.onBeforeCompile(sh);
assert.match(sh.fragmentShader, /vdN\(q \* \.045\)/); assert.equal(sh.uniforms.uWater.value, W.WATER); assert.equal(tm.customProgramCacheKey(), 'vale-terrain');
const wm = new THREE.MeshStandardMaterial(); D.dressWater(wm, { uTime: windU, uSky: { value: new THREE.Color() } });
sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; wm.onBeforeCompile(sh);
assert.match(sh.fragmentShader, /uniform vec3 uSky/); assert.match(sh.fragmentShader, /normal = normalize\(normal \+/); assert.match(sh.fragmentShader, /outgoingLight = mix\(outgoingLight, uSky/); assert.equal(wm.customProgramCacheKey(), 'vale-water');
// every #include stays on its own line (a glued include fails to compile and draws nothing)
for (const src of [sh.vertexShader, sh.fragmentShader]) for (const line of src.split('\n')) if (line.includes('#include')) assert.match(line, /^\s*#include/, line);
// sky keys: 24 h, sorted, every key complete
let prev = -1; for (const k of D.SKY_KEYS_FX) { assert.ok(k.t > prev); prev = k.t; for (const f of ['zenith', 'horizon', 'fog', 'sun', 'amb', 'hemi', 'dir', 'exp']) assert.ok(Number.isFinite(k[f]), f); }
assert.equal(D.SKY_KEYS_FX[0].t, 0); assert.equal(D.SKY_KEYS_FX.at(-1).t, 24);

// ---------- wiring in dawnmere.js / game.js
const dm = read('./dawnmere.js'), game = read('./game.js');
assert.match(dm, /import \{ VALEFX, SKY_KEYS_FX, createValeDress, dressTerrain, dressWater \} from '\.\/vale-dress\.js'/);
assert.match(dm, /vale\.dress = VALEFX \? createValeDress\(/); assert.match(dm, /if \(vale\.dress\) vale\.dress\.dispose\(\)/);
assert.match(dm, /customProgramCacheKey = \(\) => VALEFX \? 'sway' : 'sway' \+ k/, 'nature sway: one shared program (no per-model constant)');
assert.match(dm, /uniform float uSwayK/); assert.doesNotMatch(dm, /\$\{k\.toFixed\(3\)\}/);
assert.match(game, /o\.name === 'modelTrees' \|\| o\.name === 'undergrowth'/, 'warm-up links LOD-hidden trees');
assert.match(game, /vale-\(stars\|moon\|sun\)/, 'warm-up links the night sky by day');
for (const line of game.split('\n')) if (/Vale\.VALEFX/.test(line)) assert.doesNotMatch(line.replace(/\/\/[^'"`]*$/, ''), /\/\/.*\bG\./, 'no mid-line // comment swallowing code');

// ---------- kill switch: ?valefx=0
globalThis.location = { search: '?from=crossroads&valefx=0' };
const off = await import('./vale-dress.js?killswitch');
assert.equal(off.VALEFX, false, '?valefx=0 turns the dressing off');
globalThis.location = { search: '?valefx=1' }; assert.equal((await import('./vale-dress.js?on')).VALEFX, true);
console.log(`vale-dress ok: grass ${grassN} / flowers ${flowerN} sampled, fields + sky + shaders + kill switch`);
