// Homefront refuge survivors walk (NPC walking part 2): loads the real survivor.glb, fits it to 1.65 m like
// homefront-classic.html's fittedAsset, measures the Walk clip's ground speed and checks the planted feet barely slide at the
// survivors' 1.1-1.34 m/s (vs timeScale 1 before); crossfades never restart a clip; turns are eased and rate-limited;
// homefront-classic.html is wired and keeps the old path behind ?gait=classic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('./vendor/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.fetch = async u => new Response(readFileSync(fileURLToPath((typeof u === 'string' ? u : u.url).split('?')[0])));
const _w = console.warn; console.warn = () => {};
const T = await import('./vendor/three.module.min.js');
const { GLTFLoader } = await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const SG = await import('./homefront-survivor-gait.mjs');
const gltf = await new GLTFLoader().loadAsync(new URL('./assets/homefront/survivor.glb', import.meta.url).href);
console.warn = _w;
const model = gltf.scene; const b0 = new T.Box3().setFromObject(model), h0 = b0.getSize(new T.Vector3()).y;
model.scale.setScalar(1.65 / h0); model.updateWorldMatrix(true, true);
const walk = gltf.animations.find(c => /walk/i.test(c.name));   // what survivorAnimationProfile picks
assert.ok(walk, 'survivor.glb has a Walk clip');
const cv = SG.clipSpeed(T, model, walk);
assert.ok(cv > .5 && cv < 2.5, `Walk clip ground speed ${cv} m/s is plausible for a 1.65 m adult`);
assert.equal(SG.clipSpeed(T, model, walk), cv, 'cached');

// walk forward (+z) at v with the clip at `rate`; planted-foot world slide as a share of the distance walked
const feet = []; model.traverse(n => { if (/^foot[._]?[lr]$/i.test(n.name)) feet.push(n); });
assert.equal(feet.length, 2, 'two feet found');
function slip(v, rate, secs = 3, dt = 1 / 60) {
  const mixer = new T.AnimationMixer(model), act = mixer.clipAction(walk); act.play(); act.timeScale = rate;
  model.position.set(0, 0, 0); const P = new T.Vector3(); const prev = feet.map(() => null); let slide = 0, n = 0, lo = feet.map(() => Infinity), hi = feet.map(() => -Infinity);
  const tracks = [];
  for (let t = 0; t < secs; t += dt) { mixer.update(dt); model.position.z += v * dt; model.updateWorldMatrix(true, true); tracks.push(feet.map(f => P.setFromMatrixPosition(f.matrixWorld).clone())); }
  feet.forEach((_, k) => { for (const fr of tracks) { lo[k] = Math.min(lo[k], fr[k].y); hi[k] = Math.max(hi[k], fr[k].y); } });
  // net drift of each planted foot over its whole contact (what reads as sliding), per metre the body moved meanwhile
  feet.forEach((_, k) => { const cut = lo[k] + (hi[k] - lo[k]) * .04; let st = -1;
    for (let i = 0; i < tracks.length; i++) { const d = tracks[i][k].y <= cut;
      if (d && st < 0) st = i;
      if (st >= 0 && (!d || i === tracks.length - 1)) { const e = d ? i : i - 1; if (e > st && st > 0 && d === false) { const a = tracks[st][k], b = tracks[e][k]; slide += Math.hypot(b.x - a.x, b.z - a.z); n += (e - st) * dt; } st = -1; } } });
  act.stop(); mixer.uncacheRoot(model);
  return slide / Math.max(1e-6, v * n);   // slide per metre the body moved while a foot was planted
}
const rows = [];
for (const v of [1.1, 1.22, 1.34]) {
  const before = slip(v, 1), after = slip(v, SG.walkRate(v, cv));
  rows.push(`${v} m/s: planted-foot slide ${(before * 100).toFixed(0)}% -> ${(after * 100).toFixed(0)}% (rate ${SG.walkRate(v, cv).toFixed(2)})`);
  assert.ok(after < .08, `at ${v} m/s the planted foot still slides ${(after * 100).toFixed(0)}%`);
  assert.ok(after < before, `${v} m/s: not better than timeScale 1`);
}

// crossfade: a stop -> start never resets the Walk (its time keeps running), weights move at most dt / FADE per frame
{ const mixer = new T.AnimationMixer(model), mk = c => { const a = mixer.clipAction(c); a.play(); return a; };
  const idle = gltf.animations.find(c => /^idle$/i.test(c.name)), wa = mk(walk), ia = mk(idle); wa.setEffectiveWeight(0);
  const actor = { object: new T.Object3D(), walkAction: wa, idleAction: ia, workAction: null, clipSpeed: cv, speed: 1.2 };
  let last = null, maxJump = 0, dt = 1 / 60; const seq = [...Array(60).fill(1), ...Array(30).fill(0), ...Array(60).fill(1)];
  let tPrev = wa.time;
  for (const m of seq) { if (m) actor.object.position.z += 1.2 * dt; const g = SG.blendSurvivor(actor, dt, !!m, false); mixer.update(dt);
    if (last != null) maxJump = Math.max(maxJump, Math.abs(g.walk - last)); last = g.walk;
    const adv = (wa.time - tPrev + walk.duration) % walk.duration; assert.ok(adv < .1, 'walk time never jumps back to 0 on a start'); tPrev = wa.time;
    assert.ok(Math.abs(wa.getEffectiveWeight() + ia.getEffectiveWeight() - 1) < 1e-6, 'weights sum to 1'); }
  assert.ok(maxJump <= dt / SG.FADE + 1e-9, 'walk weight ramps, no pop');
  assert.ok(Math.abs(wa.getEffectiveTimeScale() - SG.walkRate(1.2, cv)) < .02, 'walk rate follows the measured speed'); }

// turns: eased, capped, shortest way round
{ let y = 0; const dt = 1 / 60; for (let i = 0; i < 5; i++) { const n = SG.easeYaw(y, Math.PI * .9, dt); assert.ok(Math.abs(n - y) <= 7 * dt + 1e-9, 'turn rate capped'); y = n; }
  assert.ok(SG.easeYaw(3.0, -3.0, 1 / 60) > 3.0, 'turns the short way across +-pi');
  let z = 0; for (let i = 0; i < 120; i++) z = SG.easeYaw(z, 1.2, 1 / 60); assert.ok(Math.abs(z - 1.2) < 1e-3, 'settles on the target'); }

// wiring in homefront-classic.html, old path intact behind ?gait=classic
{ const html = readFileSync(new URL('./homefront-classic.html', import.meta.url), 'utf8');
  assert.match(html, /import \* as SG from '\.\/homefront-survivor-gait\.mjs';/);
  assert.match(html, /if\(SG\.on&&actor\.walkAction&&actor\.idleAction\)\{actor\.moving=moving;actor\.working=working;SG\.blendSurvivor\(actor,dt,moving,working\)\}else if\(actor\.moving!==moving\|\|actor\.working!==working\)/, 'blend wired, classic switch kept');
  assert.match(html, /actor\.walkAction\.reset\(\)\.fadeIn\(\.15\)\.play\(\)/, 'classic reset path still there for ?gait=classic');
  assert.match(html, /clipSpeed:SG\.on&&walkClip\?SG\.clipSpeed\(THREE,model,walkClip\):0/, 'clip speed measured once per survivor model');
  assert.match(html, /o\.rotation\.y=SG\.on\?SG\.easeYaw\(o\.rotation\.y,Math\.atan2\(steering\.x,steering\.z\),dt\):Math\.atan2\(steering\.x,steering\.z\)/, 'walking turns eased'); }
console.log(`homefront survivor gait: Walk clip ${cv.toFixed(3)} m/s; ${rows.join('; ')}; crossfades keep the cycle; turns eased`);
