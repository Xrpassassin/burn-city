// Arena Zombies walking (NPC walking part 3): no lockstep (own start phase + ±6 % cadence), clip rate from the clip's
// measured ground speed (real licensed GLBs), loops keep their cycle across clip changes, eased yaw, a distance-driven
// gait for the far instanced LOD, and the renderers never write the snapshot copies (visual only: ranked/daily fair).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('./vendor/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.fetch = async u => new Response(readFileSync(fileURLToPath((typeof u === 'string' ? u : u.url).split('?')[0])));
const ZG = await import('./zombie-gait.mjs');
const T = await import('./vendor/three.module.min.js');
const { GLTFLoader } = await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const { clipSpeed } = await import('./clip-ground-speed.mjs');
const { ZOMBIE_SKETCHFAB_MODELS } = await import('./zombie-sketchfab-cast.mjs');

// 1) no lockstep: a wave of 24 spawned on the same frame starts spread around the cycle, cadences differ a little
{ const ids = [...Array(24)].map((_, i) => 1000 + i), u = ids.map(id => ZG.loopStartTime(null, { duration: 1 }, id));
  const C = u.reduce((a, x) => a + Math.cos(x * 2 * Math.PI), 0) / u.length, S = u.reduce((a, x) => a + Math.sin(x * 2 * Math.PI), 0) / u.length;
  assert.ok(Math.hypot(C, S) < .35, `start phases cluster (resultant ${Math.hypot(C, S).toFixed(2)})`);
  const sorted = [...u].sort((a, b) => a - b); assert.ok(sorted.every((x, i) => !i || x - sorted[i - 1] > 1e-4), 'distinct phases');
  const j = ids.map(ZG.rateJitter); assert.ok(j.every(x => x >= .94 - 1e-9 && x <= 1.06 + 1e-9), 'jitter within ±6 %'); assert.ok(Math.max(...j) - Math.min(...j) > .05, 'jitter varies');
  assert.equal(ZG.startPhase('a-7'), ZG.startPhase('a-7'), 'deterministic per id'); }
// 2) a loop taking over from a loop keeps the cycle position; a one-shot (LoopOnce 2200) falls back to the zombie's phase
{ const prev = { loop: 2201, time: .3, getClip: () => ({ duration: 1 }) };
  assert.ok(Math.abs(ZG.loopStartTime(prev, { duration: 2 }, 5) - .6) < 1e-9, 'walk -> run keeps the cycle');
  assert.ok(Math.abs(ZG.loopStartTime({ ...prev, loop: 2200 }, { duration: 2 }, 5) - ZG.startPhase(5) * 2) < 1e-9, 'after a one-shot: own phase'); }
// 3) playback rate: measured clip speed when readable, old assumed strides otherwise, clamped .3-2.2
{ assert.ok(Math.abs(ZG.walkRate(1.2, 1.5, 9, false) - 1.2 / 1.5 * ZG.rateJitter(9)) < 1e-9);
  assert.ok(Math.abs(ZG.walkRate(1.4, 0, 9, false) - ZG.rateJitter(9)) < 1e-9, 'fallback: speed / 1.4 for walkers');
  assert.ok(Math.abs(ZG.walkRate(3.5, 0, 9, true) - ZG.rateJitter(9)) < 1e-9, 'fallback: speed / 3.5 for runners');
  assert.equal(ZG.walkRate(40, 1, 9, false), 2.2); assert.equal(ZG.walkRate(0, 1, 9, false), .3); }
// 4) yaw: eased, capped, shortest way
{ let y = 0; for (let i = 0; i < 4; i++) { const n = ZG.easeYaw(y, 3, 1 / 60); assert.ok(Math.abs(n - y) <= 9 / 60 + 1e-9); y = n; }
  assert.ok(ZG.easeYaw(3.0, -3.0, 1 / 60) > 3.0, 'short way across ±pi'); let z = 0; for (let i = 0; i < 90; i++) z = ZG.easeYaw(z, 1, 1 / 60); assert.ok(Math.abs(z - 1) < 1e-3); }
// 5) far LOD gait: phase from distance (one cycle per 1.3 m × scale), still when standing, teleports ignored, bounded
{ const z = { id: 'far-1', x: 0, z: 0 }, dt = 1 / 30; ZG.farGait(z, dt, 1, false); const s = ZG.farState.get('far-1'), ph0 = s.ph;
  for (let i = 0; i < 39; i++) { z.z += 1.3 / 39; ZG.farGait(z, dt, 1, false); }
  assert.ok(Math.abs(s.ph - ph0 - 2 * Math.PI) < 1e-9, 'one cycle per 1.3 m');
  let g; for (let i = 0; i < 60; i++) { z.z += 1 * dt; g = ZG.farGait(z, dt, 1, false); assert.ok(g.bob >= 0 && g.bob <= .028 + 1e-9 && Math.abs(g.roll) <= .07 + 1e-9 && g.pitch <= .07 + 1e-9); }
  assert.ok(g.pitch > .03, 'leans into the walk');
  const ph1 = s.ph; for (let i = 0; i < 90; i++) g = ZG.farGait(z, dt, 1, false); assert.equal(s.ph, ph1, 'standing: no cycle'); assert.ok(g.bob < .002 && Math.abs(g.roll) < .005, 'settles when standing');
  z.x += 50; ZG.farGait(z, dt, 1, false); assert.equal(s.ph, ph1, 'teleport ignored');
  // a wave walking together: their far bobs are not in step
  const w = [...Array(12)].map((_, i) => ({ id: 'w' + i, x: i, z: 0 })); let rolls;
  for (let f = 0; f < 45; f++) { rolls = w.map(q => { q.z += 1.2 * dt; return ZG.farGait(q, dt, 1, false).roll; }); }
  assert.ok(Math.max(...rolls) - Math.min(...rolls) > .07, 'far wave not in lockstep'); }
// 6) measured clip speeds on the real licensed rigs, and the planted foot no longer slides at their speeds
const { FOOT_RE } = await import('./clip-ground-speed.mjs');
function slip(model, clip, v, rate, secs = 4, dt = 1 / 60) {
  const feet = []; model.traverse(n => { if (FOOT_RE.test(n.name)) feet.push(n); });
  const mixer = new T.AnimationMixer(model), act = mixer.clipAction(clip); act.play(); act.timeScale = rate; model.position.set(0, 0, 0);
  const P = new T.Vector3(), tracks = [];
  for (let t = 0; t < secs; t += dt) { mixer.update(dt); model.position.z += v * dt; model.updateWorldMatrix(true, true); tracks.push(feet.map(f => P.setFromMatrixPosition(f.matrixWorld).clone())); }
  act.stop(); mixer.uncacheRoot(model); model.position.set(0, 0, 0);
  let slide = 0, n = 0;
  feet.forEach((_, k) => { const ys = tracks.map(f => f[k].y), lo = Math.min(...ys), hi = Math.max(...ys); if (hi - lo < 1e-3) return; const cut = lo + (hi - lo) * .1; let st = -1;
    for (let i = 0; i < tracks.length; i++) { const d = tracks[i][k].y <= cut; if (d && st < 0) st = i;
      if (st >= 0 && (!d || i === tracks.length - 1)) { const e = d ? i : i - 1; if (e > st && st > 0 && !d) { const a = tracks[st][k], b = tracks[e][k]; slide += Math.hypot(b.x - a.x, b.z - a.z); n += (e - st) * dt; } st = -1; } } });
  return slide / Math.max(1e-6, v * n);
}
const loader = new GLTFLoader(); const rows = [];
const _w = console.warn; console.warn = () => {};
for (const m of ZOMBIE_SKETCHFAB_MODELS) {
  const g = await loader.loadAsync(new URL('./assets/zombies/' + m.file, import.meta.url).href); const root = g.scene;
  // fitted like zombie-model-pilot.mjs: precise bounds of the animated (Idle) skinned pose, not the bind pose
  const mx = new T.AnimationMixer(root); mx.clipAction(g.animations.find(c => c.name === m.aliases.Idle)).play(); mx.update(.03); root.updateMatrixWorld(true);
  const h = new T.Box3().setFromObject(root, true).getSize(new T.Vector3()).y; mx.stopAllAction(); mx.uncacheRoot(root);
  root.scale.setScalar(1.72 / h); root.updateWorldMatrix(true, true);
  const walk = g.animations.find(c => c.name === m.aliases.Walk); const cv = clipSpeed(T, root, walk);
  rows.push(`${m.id} ${walk.name} ${cv.toFixed(2)} m/s`);
  if (cv > 0) assert.ok(cv > .12 && cv < 4, `${m.id}: implausible walk speed ${cv}`);
  // planted-foot drift per metre at a speed inside the rate clamp: old assumed stride (v / 1.4) vs measured
  if (cv > 0 && !m.aliases.Walk.includes('Root')) { const v = Math.min(2 * cv, 1.2), before = slip(root, walk, v, Math.max(.45, Math.min(1.65, v / 1.4))), after = slip(root, walk, v, v / cv);
    rows.push(`  ${v.toFixed(2)} m/s drift ${(before * 100).toFixed(0)}% -> ${(after * 100).toFixed(0)}%`);
    assert.ok(after < before * .6, `${m.id}: planted foot drifts ${(after * 100).toFixed(0)}% (was ${(before * 100).toFixed(0)}%)`); }
}
console.warn = _w;
// 7) visual only: no renderer writes the snapshot copies it is handed (z.* =), so movement / hits / ranked stay server-side
for (const f of ['./zombie-gait.mjs', './zombie-instanced-lod.mjs', './zombie-model-pilot.mjs']) {
  const src = readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bz\.[A-Za-z_]\w*\s*(=(?!=)|\+=|-=|\*=|\+\+|--)/, `${f} writes a zombie snapshot field`);
}
// 8) wiring + kill switch
{ const pilot = readFileSync(new URL('./zombie-model-pilot.mjs', import.meta.url), 'utf8'), lod = readFileSync(new URL('./zombie-instanced-lod.mjs', import.meta.url), 'utf8');
  assert.match(pilot, /if \(ZG\.on && !oneShot\) next\.time = ZG\.loopStartTime\(item\.action, clip, item\.id\);/);
  assert.match(pilot, /\} else if \(hasSpeed && item\.action\) \{\s*const locomotion = moving && !z\.ch;\s*const running = z\.ty === 1 \|\| z\.ty === 4 \|\| z\.ty === 6;\s*item\.action\.setEffectiveTimeScale\(locomotion\s*\? Math\.max\(0\.45, Math\.min\(1\.65, z\.speed \/ \(running \? 3\.5 : 1\.4\)\)\) : 1\);/, 'classic rate kept');
  assert.match(pilot, /item\.visualYaw = ZG\.on \? ZG\.easeYaw\(/);
  assert.match(lod, /const g=ZG\.farGait\(z,dt,scale,/); assert.match(lod, /\}else\{\s*pos\.set\(z\.x\|\|0,z\.y\|\|0,z\.z\|\|0\);\s*quat\.setFromAxisAngle\(UP,\(z\.yaw\|\|0\)\+wobble\);/, 'classic LOD kept');
  assert.doesNotMatch(lod + pilot, /ShaderMaterial|onBeforeCompile|new THREE\.(Mesh|InstancedMesh)\b.*gait/i, 'no new shader / program for the gait'); }
console.log(`zombie gait: no lockstep, measured strides (${rows.join(', ')}), loops keep their cycle, eased yaw, far LOD gait, visual only`);
