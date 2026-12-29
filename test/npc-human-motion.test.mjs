// Human motion pass (Nov 29, 2026): re-authored NPC clips in Homefront / Zombies (scripts/npc-motion/*.mjs).
//  1) ANIMATION ONLY: everything in each re-authored GLB except its animations (JSON of nodes / meshes / skins /
//     materials / textures / images + the bytes of every non-animation buffer view) hashes to the original
//     (test/npc-human-motion-baseline.json), and every replaced clip is still there as '<name>@classic' with its
//     original channels and sampler bytes (the ?gait=classic kill switch plays them).
//  2) Clip sanity on the new clips, sampled through three.js on the real rig: no NaN, knees never bend backwards and stay
//     in a human range, walking knees really flex (>= 40 deg) and straighten (<= 25 deg), the planted foot stays on the
//     floor (lowest skinned vertex within 2 % of leg length of the rest floor; no sinking, no floating), loops close,
//     arms swing against the legs on human walks, no frozen frames, idles breathe (motion > 0).
//  3) client/arena/gait-clips.mjs: pick() / fadeIn() behaviour and the wiring in homefront.html / homefront-community-art.mjs.
// Regenerate the baseline only from the ORIGINAL files: node test/npc-human-motion.test.mjs --write <dir with originals>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), BASE = join(ROOT, 'test/npc-human-motion-baseline.json');
const sha = b => createHash('sha256').update(b).digest('hex');
export const FILES = {
  'client/arena/assets/zombies/zombie-ash.glb': { family: 'yard-zombie', clips: ['Walk', 'Idle', 'Idle_Attack'] },
  'client/arena/assets/zombies/zombie-frost.glb': { family: 'yard-zombie', clips: ['Walk', 'Idle', 'Idle_Attack'] },
  'client/arena/assets/zombies/zombie-rust.glb': { family: 'yard-zombie', clips: ['Walk', 'Idle', 'Idle_Attack'] },
  'client/arena/assets/community/homefront-male-survivor.glb': { family: 'human', clips: ['Walk', 'Run'] }
};
function glb(file) { const b = readFileSync(file), jl = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + jl)), o = 20 + jl; return { json, bin: b.subarray(o + 8, o + 8 + b.readUInt32LE(o)) }; }
const viewBytes = (g, vi) => { const v = g.json.bufferViews[vi]; return g.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
const accBytes = (g, ai) => { const a = g.json.accessors[ai]; return sha(Buffer.concat([Buffer.from(JSON.stringify({ ...a, bufferView: 0, byteOffset: 0 })), viewBytes(g, a.bufferView).subarray(a.byteOffset || 0)])); };
export function masked(g) {
  const anim = new Set(g.json.animations.flatMap(a => a.samplers.flatMap(s => [s.input, s.output])));
  const parts = [JSON.stringify(['nodes', 'meshes', 'skins', 'materials', 'textures', 'images', 'samplers', 'scenes', 'extensionsUsed'].map(k => g.json[k]))];
  g.json.accessors.forEach((a, i) => { if (!anim.has(i)) parts.push(accBytes(g, i)); });
  for (const im of g.json.images || []) if (im.bufferView != null) parts.push(sha(viewBytes(g, im.bufferView)));
  return sha(parts.join('|'));
}
export const clipHash = (g, a) => sha(JSON.stringify(a.channels.map(c => [g.json.nodes[c.target.node].name, c.target.path, a.samplers[c.sampler].interpolation, accBytes(g, a.samplers[c.sampler].input), accBytes(g, a.samplers[c.sampler].output)])));

if (process.argv[2] === '--write') {
  const src = process.argv[3], out = {};
  for (const [f, spec] of Object.entries(FILES)) { const g = glb(join(src, f.split('/').pop())); out[f] = { masked: masked(g), clips: Object.fromEntries(spec.clips.map(n => [n, clipHash(g, g.json.animations.find(a => a.name === n))])) }; }
  writeFileSync(BASE, JSON.stringify({ note: 'original (origin/main e6b97ae9) non-animation hash + replaced clip hashes of the GLBs re-authored by scripts/npc-motion (npc-human-motion.test.mjs)', files: out }, null, 1) + '\n');
  console.log('wrote', BASE); process.exit(0);
}

// ---- 1) animation only + classic clips kept
const baseline = JSON.parse(readFileSync(BASE, 'utf8')).files;
for (const [f, spec] of Object.entries(FILES)) {
  const g = glb(join(ROOT, f)), b = baseline[f];
  assert.equal(masked(g), b.masked, f + ': mesh / skin / bind / material / texture data byte-identical to the original');
  for (const n of spec.clips) {
    const c = g.json.animations.find(a => a.name === n + '@classic'); assert.ok(c, f + ': ' + n + '@classic kept');
    assert.equal(clipHash(g, c), b.clips[n], f + ': ' + n + '@classic is the original clip, byte for byte');
    assert.ok(g.json.animations.find(a => a.name === n), f + ': new ' + n);
  }
}

// ---- 2) clip sanity through three.js
const { registerHooks } = await import('node:module');
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: pathToFileURL(join(ROOT, 'client/vendor/three/build/three.module.min.js')).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis;
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.ProgressEvent ??= class extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
const _fetch = globalThis.fetch; globalThis.fetch = async u => { const url = typeof u === 'string' ? u : u.url; if (!url.startsWith('file:')) return _fetch(u); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _warn = console.warn, _err = console.error; console.warn = console.error = () => {};
const THREE = await import('three');
const { GLTFLoader } = await import(pathToFileURL(join(ROOT, 'client/vendor/three/examples/jsm/loaders/GLTFLoader.js')).href);
const GC = await import(pathToFileURL(join(ROOT, 'client/arena/gait-clips.mjs')).href);
const load = f => { const b = readFileSync(join(ROOT, f)); return new Promise((res, rej) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), pathToFileURL(join(ROOT, f)).href.replace(/[^/]*$/, ''), res, rej)); };
const V = () => new THREE.Vector3();
const report = {};
for (const [f, spec] of Object.entries(FILES)) {
  const g = await load(f), root = g.scene, bones = []; root.traverse(o => { if (o.isBone) bones.push(o); });
  const find = re => bones.find(b => re.test(b.name));
  const leg = s => s === 'L' ? [find(/^(mixamorigLeftUpLeg|thighL)$/), find(/^(mixamorigLeftLeg|shinL)$/), find(/^(mixamorigLeftFoot|footL)$/)] : [find(/^(mixamorigRightUpLeg|thighR)$/), find(/^(mixamorigRightLeg|shinR)$/), find(/^(mixamorigRightFoot|footR)$/)];
  const hand = s => find(s === 'L' ? /^(mixamorigLeftHand|handL)$/ : /^(mixamorigRightHand|handR)$/), hips = find(/^(mixamorigHips|pelvis)$/);
  const meshes = []; root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  root.updateMatrixWorld(true);
  const lowest = () => { let lo = Infinity; const v = V(); for (const m of meshes) { m.skeleton.update(); const p = m.geometry.attributes.position, st = Math.max(1, Math.floor(p.count / 3000)); for (let k = 0; k < p.count; k += st) { m.getVertexPosition(k, v); v.applyMatrix4(m.matrixWorld); lo = Math.min(lo, v.y); } } return lo; };
  const rest = lowest(), [tL, sL, fL] = leg('L'), legLen = tL.getWorldPosition(V()).distanceTo(sL.getWorldPosition(V())) + sL.getWorldPosition(V()).distanceTo(fL.getWorldPosition(V()));
  report[f] = {};
  for (const name of spec.clips) {
    const clip = g.animations.find(a => a.name === name), mixer = new THREE.AnimationMixer(root), act = mixer.clipAction(clip); act.play();
    const n = 40, fr = [];
    for (let i = 0; i <= n; i++) { mixer.setTime(clip.duration * i / n); root.updateMatrixWorld(true);
      const r = { low: lowest() }; for (const s of ['L', 'R']) { const [t, k, a] = leg(s).map(b => b.getWorldPosition(V())); r['t' + s] = t; r['k' + s] = k; r['a' + s] = a; r['h' + s] = hand(s).getWorldPosition(V()); } r.hip = hips.getWorldPosition(V());
      r.nan = bones.some(b => !Number.isFinite(b.matrixWorld.elements[12] + b.matrixWorld.elements[13] + b.matrixWorld.elements[14] + b.quaternion.w)); fr.push(r); }
    act.stop(); mixer.uncacheRoot(root);
    const m = { kneeMin: 180, kneeMax: 0, back: 0, ground: [Infinity, -Infinity] };
    for (const r of fr) { assert.ok(!r.nan, `${f} ${name}: NaN in a joint`);
      for (const s of ['L', 'R']) { const u = V().subVectors(r['t' + s], r['k' + s]).normalize(), w = V().subVectors(r['a' + s], r['k' + s]).normalize(), flex = 180 - Math.acos(Math.max(-1, Math.min(1, u.dot(w)))) * 180 / Math.PI;
        m.kneeMin = Math.min(m.kneeMin, flex); m.kneeMax = Math.max(m.kneeMax, flex);
        const mid = V().addVectors(r['t' + s], r['a' + s]).multiplyScalar(.5); if (flex > 12 && V().subVectors(r['k' + s], mid).z < -.01 * legLen) m.back++; }
      m.ground[0] = Math.min(m.ground[0], (r.low - rest) / legLen); m.ground[1] = Math.max(m.ground[1], (r.low - rest) / legLen); }
    // loop closes: last sample == first (same pose)
    const seam = Math.max(...['aL', 'aR', 'hL', 'hR', 'hip'].map(k => fr[0][k].distanceTo(fr[n][k]))) / legLen;
    // arms against legs (walks): left hand forward while the RIGHT foot is forward
    const corr = (x, y) => { const mx = x.reduce((a, b) => a + b) / x.length, my = y.reduce((a, b) => a + b) / y.length; let a = 0, b = 0, c = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; }); return a / Math.sqrt(b * c || 1); };
    const counter = corr(fr.map(r => r.hL.z - r.hip.z), fr.map(r => r.aR.z - r.hip.z));
    let still = 0; for (let i = 0; i < n; i++) { const d = Math.max(...['aL', 'aR', 'hL', 'hR', 'hip'].map(k => fr[i][k].distanceTo(fr[i + 1][k]))); if (d < 2e-4 * legLen) still++; }
    Object.assign(m, { seam: +seam.toFixed(4), counter: +counter.toFixed(2), still });
    report[f][name] = { knee: [Math.round(m.kneeMin), Math.round(m.kneeMax)], back: m.back, ground: m.ground.map(x => +x.toFixed(3)), seam: m.seam, counter: m.counter, still };
    assert.equal(m.back, 0, `${f} ${name}: a knee bends backwards`);
    assert.ok(m.kneeMax < 150, `${f} ${name}: knee flex ${m.kneeMax} beyond human range`);
    assert.ok(seam < .01, `${f} ${name}: loop seam ${seam}`);
    assert.ok(still === 0, `${f} ${name}: ${still} frozen frames`);
    assert.ok(m.ground[0] > -.02, `${f} ${name}: body sinks into the floor (${m.ground[0]} leg lengths)`);
    if (/Walk|Run/.test(name)) {
      assert.ok(m.kneeMax >= 40, `${f} ${name}: swing knee only ${m.kneeMax} deg (stiff, robotic legs)`);
      assert.ok(m.kneeMin <= 25, `${f} ${name}: stance knee never straightens below ${m.kneeMin} deg`);
      if (name === 'Walk') assert.ok(m.ground[1] < .02, `${f} ${name}: both feet off the floor at walking pace (${m.ground[1]})`);   // in place: some foot is planted
      else assert.ok(m.ground[1] > .02 && m.ground[1] < .12, `${f} ${name}: a run has a short flight phase (${m.ground[1]})`);
      if (spec.family === 'human') assert.ok(counter > .5, `${f} ${name}: arms do not swing against the legs (${counter})`);
    }
    if (name === 'Walk' && spec.family === 'human') { const up = Math.max(...fr.map(r => Math.max(r.hL.y, r.hR.y) - r.hip.y)); assert.ok(up < .45 * legLen, `${f} ${name}: arms held up (T-pose)`); }
  }
}
console.warn = _warn; console.error = _err;

// ---- 3) kill switch + crossfade helper + wiring
{ const mk = n => ({ name: n, clone() { return { name: n, clone: this.clone }; } });
  const anims = [mk('Walk'), mk('Walk@classic'), mk('Idle')];
  assert.deepEqual(GC.pick(anims, false).map(a => a.name), ['Walk', 'Idle'], 'default: the @classic copies are dropped');
  const cl = GC.pick(anims, true); assert.deepEqual(cl.map(a => a.name), ['Walk', 'Idle'], 'classic: same names'); assert.notEqual(cl[0], anims[0], 'classic: Walk is the old clip');
  let resets = 0; const act = { time: .4, enabled: false, isRunning: () => false, reset() { resets++; this.time = 0; return this; }, fadeIn() { return this; }, play() { return this; } };
  GC.fadeIn(act, .2, false); assert.equal(resets, 0); assert.equal(act.time, .4, 'fadeIn keeps the cycle position'); assert.ok(act.enabled);
  GC.fadeIn(act, .2, true); assert.equal(resets, 1, 'classic: reset as before'); }
const hf = readFileSync(join(ROOT, 'client/arena/homefront-classic.html'), 'utf8'), ca = readFileSync(join(ROOT, 'client/arena/homefront-community-art.mjs'), 'utf8');
assert.ok(hf.includes("animations:GC.pick(gltf.animations||[])"), 'homefront assets go through GC.pick');
assert.ok(/walkAction\.time=ZG\.startPhase\(zid\)\*walkClip\.duration;walkAction\.timeScale=ZG\.walkRate\(/.test(hf), 'yard zombies: own phase + stride-matched rate');
assert.ok(hf.includes('GC.fadeIn(actor.walkAction,.18)') && hf.includes('GC.fadeIn(actor.idleAction,.18)'), 'yard zombies: no frame-0 pop');
assert.ok(/WP\.on\?WP\.advance\(yardAvatar\.userData\.gaitPh/.test(hf) && hf.includes(':yardMotion.phase,yardMotion.amp,'), 'yard avatar steps by distance (classic path kept)');
assert.ok(ca.includes('gltf.animations=GC.pick(gltf.animations||[])') && /speed\/\(v\*ws\)/.test(ca), 'licensed survivor: picked clips, stride-matched playback');
console.log('npc human motion: 4 GLBs animation-only (classic clips kept byte for byte), clip sanity ok', JSON.stringify(report));
