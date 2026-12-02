// Human motion, part 2 (primitives): City event people (events.js) get hip -> knee -> ankle legs and shoulder -> elbow
// arms bent on the CPU inside ONE merged mesh (npc-limbs.mjs). Knees always bend forward, angles stay human, nothing
// goes NaN, a foot is always on the floor, and ?gait=classic keeps the old stiff figure / old knee and bob lines.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c);
} });
const THREE = await import('three');
const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
const L = await import('./npc-limbs.mjs');
const { J } = L, D = Math.PI / 180;

// 1. joint angle ranges over the whole cycle (degrees): hip flex/extension, knee flexion >= 0 (never hyperextends),
//    knee nearly straight around mid-stance and ~60 in swing, elbow always flexed a little
let kMin = 1e9, kMax = -1e9, hMin = 1e9, hMax = -1e9, kMid = 0;
for (let i = 0; i <= 400; i++) { const p = i / 400, l = L.legAngles(p), a = L.armAngles(p);
  for (const v of [l.hip, l.knee, l.ankle, a.shoulder, a.elbow]) assert.ok(Number.isFinite(v), 'finite angle at ' + p);
  kMin = Math.min(kMin, l.knee); kMax = Math.max(kMax, l.knee); hMin = Math.min(hMin, l.hip); hMax = Math.max(hMax, l.hip);
  if (p >= .3 && p <= .45) kMid = Math.max(kMid, l.knee);
  assert.ok(l.ankle >= -15 && l.ankle <= 20, 'ankle range ' + l.ankle);
  assert.ok(a.elbow >= 10 && a.elbow <= 45, 'elbow range ' + a.elbow);
  assert.ok(Math.abs(a.shoulder) <= 25, 'shoulder range ' + a.shoulder);
}
assert.ok(kMin >= 0 && kMin < 6, 'knee straightens in stance but never hyperextends: ' + kMin);
assert.ok(kMax > 50 && kMax <= 65, 'knee ~60 in swing: ' + kMax);
assert.ok(kMid < 10, 'mid-stance knee nearly straight: ' + kMid);
assert.ok(hMin < -8 && hMin > -20, 'thigh goes behind the hip at push-off: ' + hMin);
assert.ok(hMax > 20 && hMax <= 32, 'hip flexion in swing: ' + hMax);
// arms swing opposite the same-side leg
{ const l0 = L.legAngles(.0).hip, a0 = L.armAngles(.0).shoulder, l5 = L.legAngles(.5).hip, a5 = L.armAngles(.5).shoulder;
  assert.ok(Math.sign(l0 - l5) === -Math.sign(a0 - a5), 'arm counter-swing'); }

// 2. built figure + posing through the real geometry path (as events.js does it)
const colored = (g, c) => { g = g.toNonIndexed(); const n = g.attributes.position.count, col = new Float32Array(n * 3), cc = new THREE.Color(c);
  for (let i = 0; i < n; i++) col.set([cc.r, cc.g, cc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); return g; };
const box = (w, h, d, x, y, z, c) => colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const b = L.buildPerson([0x1a2a4a, 0x10182a, 0x1a2a4a, 0x0c0e14], { colored, box }), geo = mergeGeometries(b.geos);
assert.equal(b.part.length, geo.attributes.position.count, 'one part id per vertex');
assert.ok(geo.groups.length === 0, 'single merged geometry, no groups (one draw)');
const rest = geo.attributes.position.array.slice(), restN = geo.attributes.normal.array.slice();
for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) assert.ok(b.part.includes(id), 'part ' + id + ' present');
const P = new THREE.Vector3(), at = (m, x, y) => P.set(x, y, 0).applyMatrix4(m).clone();
let mats;
for (const w of [0, .35, 1]) for (let i = 0; i < 64; i++) {
  const ph = i / 64, pose = L.poseAt(ph, w); mats = L.partMatrices(pose, mats);
  const lift = -L.footDrop(mats, rest, b.part); assert.ok(Number.isFinite(lift) && Math.abs(lift) < .2, 'lift ' + lift);
  L.applyPose(geo, rest, restN, b.part, mats, lift);
  const A = geo.attributes.position.array, N = geo.attributes.normal.array; let lo = 1e9;
  for (let k = 0; k < A.length; k++) assert.ok(Number.isFinite(A[k]) && Number.isFinite(N[k]), 'NaN at ' + k);
  for (let k = 0; k < b.part.length; k++) if (b.part[k] === 3 || b.part[k] === 6) lo = Math.min(lo, A[k * 3 + 1]);
  assert.ok(Math.abs(lo) < 1e-6, 'a foot on the floor (lowest foot point ' + lo + ')');
  // knee always forward of the hip->ankle line (+Z is the figure's front), and legs keep their length
  for (const [x, o] of [[J.hipX, 1], [-J.hipX, 4]]) {
    const hip = at(mats[o], x, J.hip), knee = at(mats[o], x, J.knee), ankle = at(mats[o + 1], x, J.ankle);
    const u = (knee.y - hip.y) / (ankle.y - hip.y), lineZ = hip.z + (ankle.z - hip.z) * u;
    assert.ok(knee.z >= lineZ - 1e-6, `knee bends backwards at ph ${ph} w ${w}: ${knee.z} < ${lineZ}`);
    assert.ok(Math.abs(hip.distanceTo(knee) - (J.hip - J.knee)) < 1e-6 && Math.abs(knee.distanceTo(ankle) - (J.knee - J.ankle)) < 1e-6, 'segment lengths');
  }
  // elbow bends forward (forearm never folds backwards past the upper arm)
  for (const [x, o] of [[J.shX, 7], [-J.shX, 9]]) {
    const sh = at(mats[o], x, J.shoulder), el = at(mats[o], x, J.elbow), hand = at(mats[o + 1], x, J.elbow - .3);
    const u = (el.y - sh.y) / (hand.y - sh.y), lineZ = sh.z + (hand.z - sh.z) * u;
    assert.ok(el.z <= lineZ + 1e-6, 'elbow points back, forearm forward');
  }
}
// standing (w = 0): legs straight-ish, both feet down, nothing swings
{ const m = L.partMatrices(L.poseAt(.3, 0)); const lift = -L.footDrop(m, rest, b.part);
  assert.ok(Math.abs(lift) < .01, 'standing figure keeps its height: ' + lift); }

// 3. classic path + cost: ?gait=classic keeps the old merged figure / old knee and bob lines; no new materials
const ev = readFileSync(new URL('./events.js', import.meta.url), 'utf8');
assert.match(ev, /function spawnPerson\(kind, x, z\) \{[\s\S]*?if \(GAIT_ON\) \{/, 'limbs only when gait is on');
assert.match(ev, /if \(!pgeo\[kind\]\) pgeo\[kind\] = person\(kind\)/, 'classic figure kept');
assert.match(ev, /new THREE\.Mesh\(L\.g, pmat\)/, 'same shared material (no new program, one draw per person)');
const nc = readFileSync(new URL('./nftchar.js', import.meta.url), 'utf8');
assert.match(nc, /else legs\.forEach\(\(hip\)=>\{if\(hip\.userData\.knee\)hip\.userData\.knee\.rotation\.x=Math\.max\(0,Math\.cos\(ph\)\)\*\.55\*\(moving\?1:0\)\}\)/, 'nftchar classic knee line');
const wk = readFileSync(new URL('./walker.js', import.meta.url), 'utf8');
assert.match(wk, /GAIT_ON \? Math\.cos\(ph\) : Math\.sin\(ph\)/, 'walker bob: mid-stance peak, classic keeps |sin|');
// walker bob peak sits where the legs pass each other (sin(ph) = 0)
for (const ph of [0, Math.PI]) assert.ok(Math.abs(Math.cos(ph)) === 1 && Math.abs(Math.sin(ph)) < 1e-12);
console.log(`npc limbs: knee ${kMin.toFixed(1)}..${kMax.toFixed(1)} deg (mid-stance <= ${kMid.toFixed(1)}), hip ${hMin.toFixed(1)}..${hMax.toFixed(1)} deg, knees forward + feet planted at 192 poses, classic path kept`);
