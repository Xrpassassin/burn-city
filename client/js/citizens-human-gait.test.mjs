// City citizens walk like people (Nov 29, 2026, Derrik: "legs walking in weird movements"). Loads every crowd scan's
// real glTF (near LOD) and far vertex-animation file and checks the authored Walk (scripts/city-citizens/
// author-walk.mjs), the leg-pivot fix (fix-leg-joints.mjs), the hand/thigh weights (fix-hand-thigh.mjs) and the far
// re-bake (bake-far-walk.mjs) against a human gait: knees in range and bending forward, both legs straighten in
// stance (no limp), the thigh extends behind the hip, planted feet on the ground and moving at ground speed, no feet
// through the floor, legs never cross, arms counter-swing with elbow motion, steady head, no NaN; far frames match.
// Also: the ?gait=classic files exist and still carry the original Walk.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener() {} removeEventListener() {} };
globalThis.document ??= { createElementNS: () => ({}), createElement: () => ({ getContext: () => null }) };
globalThis.fetch = async u => { try { return new Response(readFileSync(fileURLToPath((typeof u === 'string' ? u : u.url).split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const THREE = await import('three'); const { GLTFLoader } = await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const DIR = new URL('../assets/citizens/', import.meta.url);
const models = JSON.parse(readFileSync(new URL('models.json', DIR))).models.map(m => m.id);
const HOLD = { 'casual-m-b': 'R', 'keys-portrait': 'R' };   // a hand in a pocket / holding keys: that arm barely swings
const deg = r => r * 180 / Math.PI, v3 = () => new THREE.Vector3();
const quiet = async f => { const w = console.warn, e = console.error; console.warn = console.error = () => {}; try { return await f(); } finally { console.warn = w; console.error = e; } };
const N = 32, rows = [];

for (const id of models) {
  const json = JSON.parse(readFileSync(new URL(id + '.gltf', DIR), 'utf8')), walkJ = json.animations.find(a => a.name === 'Walk');
  assert.equal(walkJ.extras?.authoredBy, 'scripts/city-citizens/author-walk.mjs', id + ': Walk is the authored human gait');
  const g = await quiet(() => new GLTFLoader().loadAsync(new URL(id + '.gltf', DIR).href)); let mesh; const B = {};
  g.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; if (o.isBone) B[o.name] = o; });
  const clip = g.animations.find(a => a.name === 'Walk'); assert.ok(Math.abs(clip.duration - 1) < 1e-6, id + ': 1 s cycle');
  for (const t of clip.tracks) assert.ok(t.values.every(Number.isFinite) && t.times.every(Number.isFinite), id + ': no NaN in ' + t.name);
  const mixer = new THREE.AnimationMixer(g.scene), act = mixer.clipAction(clip); act.play();
  const pose = ph => { act.time = ph; mixer.update(0); g.scene.updateMatrixWorld(true); };
  if(id==='casual-m-b'){
    g.scene.updateMatrixWorld(true);
    const anchor = B.thighR.worldToLocal(B.handR.getWorldPosition(v3()));
    let error = 0;
    for (let f=0; f<N; f++) {
      pose(f/N);
      error=Math.max(error, B.thighR.worldToLocal(B.handR.getWorldPosition(v3())).distanceTo(anchor));
    }
    console.log('Pocket max wrist excursion:',error.toFixed(4),'meters');
    assert.ok(error<.015,'pocketed wrist stays within 1.5 cm of its original anchor');
  }
    const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, bones = mesh.skeleton.bones.map(b => b.name), feet = { L: [], R: [] };
  // each leg's shoe + ankle: vertices low in the bind pose and mostly skinned to that leg (foot, shin or thigh)
  const pos0 = mesh.geometry.attributes.position, Hgt = Math.max(...Array.from({ length: pos0.count }, (_, i) => pos0.getY(i)));
  for (let i = 0; i < si.count; i++) { if (pos0.getY(i) > .1 * Hgt) continue; const w = { L: 0, R: 0 }; for (let k = 0; k < 4; k++) { const n = bones[si.getComponent(i, k)]; if (/^(foot|shin|thigh)[LR]$/.test(n)) w[n.slice(-1)] += sw.getComponent(i, k); }
    for (const sd of 'LR') if (w[sd] > .5) feet[sd].push(i); }
  const shoe = { L: [], R: [] }; for (let i = 0; i < si.count; i++) { let w = { L: 0, R: 0 }; for (let k = 0; k < 4; k++) { const n = bones[si.getComponent(i, k)]; if (n === 'footL' || n === 'footR') w[n.slice(-1)] += sw.getComponent(i, k); } for (const sd of 'LR') if (w[sd] > .5) shoe[sd].push(i); }
  const lowest = list => { let lo = null; const p = v3(); for (const i of list) { mesh.getVertexPosition(i, p); if (!lo || p.y < lo.y) lo = p.clone(); } return lo; };
  const wp = o => o.getWorldPosition(v3());
  const far = JSON.parse(readFileSync(new URL(id + '.far.json', DIR), 'utf8')), stride = far.strideMetersPerCycle;
  assert.ok(Math.abs(stride - walkJ.extras.strideMetersPerCycle) < 1e-6, id + ': near and far share the stride');
  const s = { knee: { L: [], R: [] }, thigh: { L: [], R: [] }, back: { L: 0, R: 0 }, foot: { L: [], R: [] }, ankX: { L: [], R: [] }, handZ: { L: [], R: [] }, elbow: { L: [], R: [] }, head: [] };
  for (let f = 0; f < N; f++) { pose(f / N);
    for (const sd of 'LR') { const h = wp(B['thigh' + sd]), k = wp(B['shin' + sd]), a = wp(B['foot' + sd]);
      s.knee[sd].push(deg(k.clone().sub(h).angleTo(a.clone().sub(k))));
      const line = a.clone().sub(h), proj = h.clone().add(line.clone().multiplyScalar(k.clone().sub(h).dot(line) / line.lengthSq()));
      if (k.z - proj.z < -.01 && s.knee[sd][f] > 8) s.back[sd]++;                       // knee bent backward
      s.thigh[sd].push(deg(Math.atan2(k.z - h.z, h.y - k.y)));                           // + = thigh forward of vertical
      s.foot[sd].push(lowest(feet[sd])); (s.shoe ??= { L: [], R: [] })[sd].push(lowest(shoe[sd])); s.ankX[sd].push(a.x);
      const ua = wp(B['upperarm' + sd]), fa = wp(B['forearm' + sd]), ha = wp(B['hand' + sd]);
      s.elbow[sd].push(deg(fa.clone().sub(ua).angleTo(ha.clone().sub(fa)))); s.handZ[sd].push(ha.z - wp(B.hips).z); }
    s.head.push(wp(B.head)); }
  const mn = a => Math.min(...a), mx = a => Math.max(...a);
  const row = { id };
  for (const sd of 'LR') {
    const k = s.knee[sd], th = s.thigh[sd], ft = s.foot[sd];
    assert.ok(mn(k) < 12, `${id} ${sd}: the knee straightens in stance (min ${mn(k).toFixed(1)} deg; a leg that never straightens is the old limp)`);
    assert.ok(mx(k) > 45 && mx(k) < 72, `${id} ${sd}: swing knee flexion ${mx(k).toFixed(1)} deg (human ~60)`);
    assert.equal(s.back[sd], 0, `${id} ${sd}: the knee never bends backward`);
    assert.ok(mn(th) < 2 && mx(th) < 45 && mx(th) - mn(th) > 28 && mx(th) - mn(th) < 72, `${id} ${sd}: thigh swings back to/behind the hip and never marches up (range ${mn(th).toFixed(0)}..${mx(th).toFixed(0)} deg; the old clip: 0..+55)`);
    row['floor' + sd] = +(mn(ft.map(p => p.y)) * 100).toFixed(1);
    assert.ok(mn(ft.map(p => p.y)) > -.03, `${id} ${sd}: no shoe through the floor (${row['floor' + sd]} cm; the shoe itself is kept >= 0, a heel edge skinned to the shin may dip 2-3 cm)`);
    // planted: the lowest foot point is on the floor for at least 45 % of the cycle, and while it is, it moves back
    // at ground speed (stride per cycle): the runtime advances the phase by distance / stride, so this is foot slip
    const planted = []; for (let f = 0; f < N; f++) if (s.shoe[sd][f].y < .012) planted.push(f);
    assert.ok(planted.length >= N * .45, `${id} ${sd}: foot on the ground ${planted.length}/${N} frames`);
    // follow ONE sole vertex (the lowest at mid-stance) while it touches the floor: it must move back at ground speed
    const mid = sd === 'L' ? Math.round(N * .25) : Math.round(N * .75); pose(mid / N);
    let vi = shoe[sd][0], lo = 1e9; { const p = v3(); for (const i of shoe[sd]) { mesh.getVertexPosition(i, p); if (p.y < lo) { lo = p.y; vi = i; } } }
    const track = []; for (let f = 0; f < N; f++) { pose(f / N); const p = v3(); mesh.getVertexPosition(vi, p); track.push(p); }
    let slip = 0, n = 0; for (let f = 0; f < N; f++) { const g2 = (f + 1) % N; if (track[f].y > .012 || track[g2].y > .012) continue; slip += Math.abs((track[g2].z - track[f].z) + stride / N); n++; }
    assert.ok(n >= N * .25, `${id} ${sd}: the mid-stance sole point is down for ${n} frame steps`);
    row['slip' + sd] = +(slip / Math.max(1, n) / (stride / N) * 100).toFixed(1);
    assert.ok(row['slip' + sd] < 25, `${id} ${sd}: planted foot slip ${row['slip' + sd]} % of ground speed`);
    if (HOLD[id] !== sd) assert.ok(mx(s.elbow[sd]) - mn(s.elbow[sd]) > 12, `${id} ${sd}: the elbow bends and straightens (${(mx(s.elbow[sd]) - mn(s.elbow[sd])).toFixed(0)} deg)`);
    row['knee' + sd] = `${mn(k).toFixed(0)}..${mx(k).toFixed(0)}`; row['thigh' + sd] = `${mn(th).toFixed(0)}..${mx(th).toFixed(0)}`;
  }
  // legs never cross (L is +X), arms swing opposite the legs, head steady
  assert.ok(s.ankX.L.every((x, i) => x - s.ankX.R[i] > .02), id + ': ankles never cross');
  const corr = (a, b) => { const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length; let q = 0, da = 0, db = 0; a.forEach((x, i) => { q += (x - ma) * (b[i] - mb); da += (x - ma) ** 2; db += (b[i] - mb) ** 2; }); return q / Math.sqrt(da * db + 1e-12); };
  for (const sd of 'LR') if (HOLD[id] !== sd) { const o = sd === 'L' ? 'R' : 'L', c = corr(s.handZ[sd], s.foot[o].map(p => p.z)); assert.ok(c > .5, `${id} ${sd}: arm swings with the opposite leg (corr ${c.toFixed(2)})`); }
  row.headBob = +((mx(s.head.map(p => p.y)) - mn(s.head.map(p => p.y))) * 100).toFixed(1);
  assert.ok(row.headBob > 1.5 && row.headBob < 7, id + ': head bob ' + row.headBob + ' cm (human ~4-5)');
  // far LOD: decodes, finite, on the floor, and its walk frames are the near walk at the same phase
  const bin = readFileSync(new URL(id + '.far.bin', DIR)), buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), V = far.verts;
  const qp = new Int16Array(buf, far.posOffset, V * far.frames * 3), P = (f, v) => [0, 1, 2].map(c => far.min[c] + (qp[(f * V + v) * 3 + c] + 32768) / 65535 * far.size[c]);
  assert.ok(far.min.every(Number.isFinite) && far.size.every(x => Number.isFinite(x) && x > 0), id + ': far bounds finite');
  for (let f = 0; f < far.walkFrames; f++) { let lo = 1e9; for (let v = 0; v < V; v++) lo = Math.min(lo, P(f, v)[1]); assert.ok(lo > -.012 && lo < .012, `${id}: far frame ${f} stands on the floor (the classic bake floated up to 3.9 cm) (${(lo * 100).toFixed(1)} cm)`); }
  { // far feet follow the near feet: per side, the centroid of everything below 8 cm (shoe + ankle), far vs near
    let mid = 0; for (let v = 0; v < V; v++) mid += P(far.idleFrame, v)[0]; mid /= V;
    let d = 0, n = 0; const p = v3();
    for (let f = 0; f < far.walkFrames; f++) { pose(f / far.walkFrames);
      for (const sd of 'LR') { const fc = [0, 0, 0]; let fn = 0; for (let v = 0; v < V; v++) { const q = P(f, v); if (q[1] < .08 && (sd === 'L' ? q[0] > mid : q[0] < mid)) { fc[0] += q[0]; fc[2] += q[2]; fn++; } }
        const nc = [0, 0, 0]; let nn = 0; for (let i = 0; i < mesh.geometry.attributes.position.count; i += 3) { mesh.getVertexPosition(i, p); if (p.y < .08 && (sd === 'L' ? p.x > mid : p.x < mid)) { nc[0] += p.x; nc[2] += p.z; nn++; } }
        if (fn && nn) { d += Math.hypot(fc[0] / fn - nc[0] / nn, fc[2] / fn - nc[2] / nn); n++; } } }
    row.farFoot = +(d / n * 100).toFixed(1); assert.ok(row.farFoot < 8, `${id}: far feet within ${row.farFoot} cm of the near feet`); }
  // kill switch files
  for (const f of [id + '.classic.gltf', id + '.classic.far.json', id + '.classic.far.bin']) assert.ok(existsSync(new URL(f, DIR)), f + ' exists (?gait=classic)');
  const cj = JSON.parse(readFileSync(new URL(id + '.classic.gltf', DIR), 'utf8')), cw = cj.animations.find(a => a.name === 'Walk');
  assert.ok(cw.extras?.classic && cw.samplers.every(x => cj.accessors[x.input] && cj.accessors[x.output]), id + ': classic gltf carries the original Walk');
  assert.deepEqual(cj.meshes, json.meshes, id + ': classic uses the same mesh'); assert.deepEqual(cj.skins, json.skins, id + ': and the same skin');
  rows.push(row);
}
// runtime wiring: citizens.mjs fetches the classic files only with ?gait=classic, and still one shared far program
const src = readFileSync(new URL('./citizens.mjs', import.meta.url), 'utf8');
assert.match(src, /GAIT_ON \? file : file\.replace\(.*classic/, 'citizens.mjs swaps to <id>.classic.* with ?gait=classic');
assert.match(src, /customProgramCacheKey = \(\) => 'vat-shared'/, 'one shared far-LOD program');
console.table(rows);
console.log(`citizens human gait: ${rows.length} scans walk with straight stance knees, real hip extension, planted feet, counter-swinging arms; far LOD matches`);
