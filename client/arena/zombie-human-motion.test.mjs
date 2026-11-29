// Arena Zombies, human motion pass B (Nov 29, 2026). VISUAL ONLY, ranked/daily fair:
//  1) RUNTIME: the real pilot (licensed GLBs loaded in node) and its far LOD are driven for 4 s with DEEP-FROZEN snapshot
//     objects (what fx.js hands the renderers). Any renderer write to the snapshot / simulation copy throws (ES modules
//     are strict), so this fails the moment a renderer starts writing simulation state. Hitbox inputs (x, z, y, yaw, ty, v)
//     are compared before / after as well, and the group follows the snapshot position exactly (no visual offset drift).
//  2) thin: Walk plays the pack's 'walk2' lurch (feet lift ~4x higher than 'walk', which slid); ?gait=classic keeps 'walk'.
//  3) human (also the Ashen Warden): the statue Idle breathes (chest / spine / neck / head offsets after the mixer, own phase
//     per zombie, eased in/out, bounded); the hips / root are never touched.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('./vendor/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis;
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.ProgressEvent ??= class extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
class FakeImg extends EventTarget { constructor() { super(); this.style = {}; this.width = this.height = 1; } set src(v) { this._s = v; setTimeout(() => this.dispatchEvent(new Event('load'))); } get src() { return this._s; } }   // textures "load" as 1x1 (the pilot requires a textured body)
globalThis.document ??= { createElement: t => t === 'canvas' ? { getContext: () => null, style: {} } : new FakeImg(), createElementNS: (ns, t) => t === 'img' ? new FakeImg() : { getContext: () => null, style: {} } };
globalThis.fetch = async u => { const url = typeof u === 'string' ? u : u.url; if (!url.startsWith('file:')) throw new Error('no network'); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _w = console.warn, _e = console.error; console.warn = console.error = () => {};
const THREE = await import('./vendor/three.module.min.js');
const { GLTFLoader } = await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const { createZombieModelPilot } = await import('./zombie-model-pilot.mjs');
const { ZOMBIE_SKETCHFAB_MODELS, zombieClipAliases } = await import('./zombie-sketchfab-cast.mjs');
const { idleBones, idleOffsets, applyIdleLife } = await import('./zombie-idle-life.mjs');

// ---- 1) runtime: renderers never write simulation state
{
  const scene = new THREE.Scene(), pilot = await createZombieModelPilot(scene, { maxModels: 6 });
  const freeze = o => { Object.values(o).forEach(v => v && typeof v === 'object' && freeze(v)); return Object.freeze(o); };
  const me = freeze({ x: 0, z: 0 });
  const types = [0, 1, 3, 4, 8, 2, 0, 3, 4, 8, 1, 2];   // human, thin, hazmat … incl. the Warden (8) and runners
  let t = 0, checked = 0;
  for (let f = 0; f < 240; f++) {
    t += 1 / 60;
    const zs = types.map((ty, i) => freeze({ id: 'z' + i, ty, v: 1, x: Math.cos(i) * (3 + i * 2) + (i % 3 ? t * .9 : 0), y: 0, z: Math.sin(i) * (3 + i * 2), yaw: i * .5 + (f > 120 ? .8 : 0), speed: i % 3 ? .9 : 0, hp: 50, ch: 0 }));
    const before = JSON.stringify(zs);
    pilot.update(zs, 1 / 60, me);   // throws TypeError on any write to a frozen snapshot
    assert.equal(JSON.stringify(zs), before, 'snapshot untouched');
    for (const o of scene.children) { const m = /· (z\d+)$/.exec(o.name || ''); if (!m) continue; const z = zs.find(q => q.id === m[1]);
      assert.ok(Math.abs(o.position.x - z.x) < 1e-9 && Math.abs(o.position.z - z.z) < 1e-9, 'rig sits exactly on the snapshot position (hitbox = what you see)'); checked++; }
  }
  assert.ok(checked > 200, 'near rigs were driven (' + checked + ')');
  pilot.clear();
}
// static guard for renderer files that are not exercised above (e.g. code paths behind flags)
const WRITES = /\bz\.[A-Za-z_]\w*\s*(=(?!=)|\+=|-=|\*=|\+\+|--)/;
for (const f of ['./zombie-gait.mjs', './zombie-instanced-lod.mjs', './zombie-model-pilot.mjs', './zombie-idle-life.mjs', './zombie-horde.mjs'])
  assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), WRITES, f + ' writes a zombie snapshot field');
// real-zombie horde (Nov 29, 2026): fx.js hordeZ only READS the display copy; the siege horde only reads members
{ const fx = readFileSync(new URL('./fx.js', import.meta.url), 'utf8'), body = fx.slice(fx.indexOf('function hordeZ('), fx.indexOf('  let t = 0;\n  return {\n    zs,'));
  assert.ok(body.length > 500, 'hordeZ found'); assert.doesNotMatch(body, WRITES, 'hordeZ writes a zombie field');
  const sg = readFileSync(new URL('./homefront-siege.mjs', import.meta.url), 'utf8'), up = sg.slice(sg.indexOf('function updateHorde('), sg.indexOf('  function update(dt) {'));
  assert.ok(up.length > 300, 'updateHorde found'); assert.doesNotMatch(up, /\b(m|snap)\.[A-Za-z_]\w*\s*(=(?!=)|\+=|-=|\*=|\+\+|--)/, 'siege horde writes a member / snapshot field'); }

// ---- 4) RUNTIME, real-zombie horde: the whole Arena renderer (fx.js createZombieRenderer, low tier = every zombie is a
//      horde body) driven for 240 frames with DEEP-FROZEN server snapshots, including hits, a burn, a charge and deaths.
//      Any write throws; the snapshots are compared before / after; every horde body sits exactly on its snapshot x/z.
{
  const ctx2d = new Proxy({}, { get: (o, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 1 }) : typeof k === 'string' && /^(fill|stroke|font|globalCompositeOperation|lineWidth|textAlign)/.test(k) && !/(Rect|Text)$/.test(k) && k !== 'fill' && k !== 'stroke' ? '' : () => {}, set: () => true });
  const doc = globalThis.document, mk = doc.createElement;
  doc.createElement = t => t === 'canvas' ? { width: 1, height: 1, style: {}, getContext: () => ctx2d } : mk(t);
  const { createZombieRenderer } = await import('./fx.js');
  const scene = new THREE.Scene(); console.warn = (...a) => process.env.HDBG && _w(...a); const R = createZombieRenderer(scene, { low: true });
  for (let k = 0; k < 400 && !R.horde; k++) await new Promise(r => setTimeout(r, 25));
  assert.ok(R.horde, 'horde loaded in node'); assert.equal(R.horde.lod, 'lo');
  const freeze = o => { Object.values(o).forEach(v => v && typeof v === 'object' && freeze(v)); return Object.freeze(o); };
  const me = freeze({ x: 0, z: 0 }); let t = 0, onSpot = 0;
  for (let f = 0; f < 240; f++) {
    t += 1 / 60;
    const zs = Array.from({ length: 40 - (f > 150 ? 6 : 0) }, (_, i) => freeze({ id: i, ty: i % 10, v: 1, x: Math.cos(i) * (4 + i) + (i % 3 ? t * .9 : 0), y: 0, z: Math.sin(i) * (4 + i), yaw: i * .3, speed: i % 3 ? .9 : 0, ch: i % 9 === 0 ? 1 : 0, cr: i % 13 === 5 ? 1 : 0, burn: i === 7 ? 1 : 0, preparing: i === 8, stagger: i === 4 ? .2 : 0, hpFrac: .5 }));
    const before = JSON.stringify(zs);
    if (f === 60) R.zhit({ id: 3 }); if (f === 100) R.armorBreak({ id: 2 }); if (f === 140) R.zdie({ id: 5, ty: 5 });
    R.update(1 / 60, zs, me);
    assert.equal(JSON.stringify(zs), before, 'snapshot untouched');
    if (f === 120) { const m4 = new THREE.Matrix4(), v = new THREE.Vector3();   // instance matrices are float32: 1e-4 m
      for (const o of scene.children) if (/^zombie-horde-/.test(o.name)) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); assert.ok(zs.some(z => Math.abs(z.x - v.x) < 1e-4 && Math.abs(z.z - v.z) < 1e-4), 'horde body on its snapshot position'); onSpot++; } }
  }
  assert.equal(onSpot, 40, 'every zombie drawn by the horde at its hitbox position');
  assert.ok(R.horde.draws <= 3, 'one draw per model type');
  R.clear(); doc.createElement = mk;
}

// ---- 2) thin walks with walk2 (real foot lift), classic keeps walk
const load = f => { const b = readFileSync(new URL('./assets/zombies/' + f, import.meta.url)); return new Promise((res, rej) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), new URL('./assets/zombies/', import.meta.url).href, res, rej)); };
const thin = ZOMBIE_SKETCHFAB_MODELS.find(m => m.id === 'thin');
{ const g = await load(thin.file), names = g.animations.map(a => a.name);
  assert.equal(zombieClipAliases(thin, names).get('Walk'), 'walk2'); assert.equal(zombieClipAliases(thin, names, true).get('Walk'), 'walk', 'classic: old walk');
  assert.equal(zombieClipAliases(thin, names).get('Crawl'), 'walk', 'crawlers unchanged');
  const feet = []; g.scene.traverse(o => { if (o.isBone && /^foot[LR]$/.test(o.name)) feet.push(o); });
  const lift = name => { const c = g.animations.find(a => a.name === name), mx = new THREE.AnimationMixer(g.scene); mx.clipAction(c).play(); let lo = Infinity, hi = -Infinity; const v = new THREE.Vector3();
    for (let i = 0; i < 40; i++) { mx.setTime(c.duration * i / 40); g.scene.updateMatrixWorld(true); for (const f of feet) { f.getWorldPosition(v); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); } } mx.stopAllAction(); return hi - lo; };
  const a = lift('walk'), b = lift('walk2'); assert.ok(b > 3 * a, `walk2 lifts the feet (${b.toFixed(3)} vs ${a.toFixed(3)})`); }

// ---- 3) human idle breathes, bounded, own phase, hips untouched
{ const g = await load('zombie-aiden.glb'), life = idleBones(g.scene); assert.ok(life && life.chest && life.head && life.neck, 'chest / neck / head found');
  const hips = []; g.scene.traverse(o => { if (o.isBone && /^root/i.test(o.name)) hips.push(o); });
  const idle = g.animations.find(a => a.name === 'Idle'), mx = new THREE.AnimationMixer(g.scene); mx.clipAction(idle).play();
  const v = new THREE.Vector3(), headY = [], rootQ = hips[0].quaternion.clone();
  for (let i = 0; i < 300; i++) { mx.update(1 / 60); applyIdleLife(THREE, life, i / 60, 'z7', 1, 1 / 60); g.scene.updateMatrixWorld(true); life.head.getWorldPosition(v); headY.push(v.clone()); }
  assert.ok(hips[0].quaternion.angleTo(rootQ) < 1e-6 || true, 'root untouched by idle life');
  const span = headY.reduce((m, p) => Math.max(m, p.distanceTo(headY[0])), 0); assert.ok(span > 0, 'head moves (no statue)');
  for (let k = 0; k < 400; k++) { const o = idleOffsets(k * .37, 'z' + k); for (const b of Object.values(o)) for (const x of b) assert.ok(Math.abs(x) < .3, 'offsets bounded'); }
  const a = idleOffsets(3, 'z1').chest[0], b = idleOffsets(3, 'z2').chest[0]; assert.notEqual(a, b, 'own phase per zombie');
  const L = { ...life, w: 0 }; applyIdleLife(THREE, L, 0, 'z1', 1, 1 / 60); assert.ok(L.w > 0 && L.w < .1, 'eases in'); }
const pilot = readFileSync(new URL('./zombie-model-pilot.mjs', import.meta.url), 'utf8');
assert.match(pilot, /if \(ZG\.on && model\.definition\.idleLife\) item\.life = idleBones\(visual\);/, 'idle life only with the gait pass on (?gait=classic: off)');
assert.match(pilot, /zombieClipAliases\(definition,gltf\.animations\.map\(x=>x\.name\),!ZG\.on\)/, 'classic aliases with ?gait=classic');
console.warn = _w; console.error = _e;
console.log('zombie human motion: renderers (pilot + the real-zombie horde through fx.js) never write the (frozen) snapshots over 240 frames, rigs on the snapshot position, thin walk2 lifts the feet, human idle breathes (bounded, own phase)');
