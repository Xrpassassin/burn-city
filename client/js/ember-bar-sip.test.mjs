// Blackbeard's sip (Derrik, Nov 29, 2026: "the pirate NPC's cup glitches into/through his mouth"). Loads the real
// blackbeard.gltf, seats him the way ember-bar.mjs does, solves the sip and checks the whole sip (k = 0..1):
// the mug never goes behind his lips plane or into the face mesh, it is never upside down, its top tips toward him,
// and at the top of the sip the rim's near edge rests on his lips. Also: the old path stays behind ?gait=classic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.fetch = async u => new Response(readFileSync(fileURLToPath((typeof u === 'string' ? u : u.url).split('?')[0])));
const _w = console.warn, _e = console.error; console.warn = console.error = () => {};
const T = await import('three'); const { GLTFLoader } = await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const S = await import('./ember-bar-sip.mjs');
const g = await new GLTFLoader().loadAsync(new URL('../assets/bar/blackbeard.gltf', import.meta.url).href); console.warn = _w; console.error = _e;
const root = g.scene; root.rotation.y = -Math.PI / 2;   // as seated at the bar
const bones = {}; let sk = null; root.traverse(o => { if (o.isBone) bones[o.name.replace(/[.:\/\[\]]/g, '')] = o; if (o.isSkinnedMesh && !sk) sk = o; });
const rest = Object.values(bones).map(b => [b, b.quaternion.clone()]);
const mixer = new T.AnimationMixer(root); mixer.clipAction(g.animations.find(a => a.name === 'Idle')).play();
const r = { root, bones };
// same bend() as ember-bar.mjs
const _q = new T.Quaternion(), _q2 = new T.Quaternion(), _q3 = new T.Quaternion(), _ax = new T.Vector3();
const bend = (r, name, axis, ang) => { const b = r.bones[name.replace(/[.:\/\[\]]/g, '')]; if (!b || !ang) return; r.root.updateMatrixWorld(true); b.parent.getWorldQuaternion(_q2); r.root.getWorldQuaternion(_q3); _q2.premultiply(_q3.invert()); _ax.copy(axis); _q.setFromAxisAngle(_ax, ang); _q.premultiply(_q2.clone().invert()).multiply(_q2); b.quaternion.premultiply(_q); };
const AX = new T.Vector3(1, 0, 0), AZ = new T.Vector3(0, 0, 1);
const mug = new T.Group(); bones.handR.add(mug); mug.scale.setScalar(1 / (bones.handR.getWorldScale(new T.Vector3()).x || 1)); mug.position.set(0, .06, .04);
const base = mug.position.clone();
const fwd = new T.Vector3(0, 0, 1).applyQuaternion(root.quaternion), side = new T.Vector3(1, 0, 0).applyQuaternion(root.quaternion);
const seat = (sway = 0) => { for (const [b, q] of rest) b.quaternion.copy(q); mixer.setTime(0); bend(r, 'thigh.L', AX, -1.45); bend(r, 'thigh.R', AX, -1.45); bend(r, 'shin.L', AX, 1.35); bend(r, 'shin.R', AX, 1.35); bend(r, 'spine', AZ, sway * .5); bend(r, 'chest', AX, .12 + Math.abs(sway) * .3); mug.position.copy(base); root.updateMatrixWorld(true); };
const arm = (s, k) => { bend(r, 'upperarm.R', AX, s.ux * k); bend(r, 'upperarm.R', AZ, s.uz * k); bend(r, 'forearm.R', AX, -.7 + (s.fx + .7) * k); bend(r, 'head', AX, -.25 * k); };
seat(); const lips = S.lipsLocal(T, sk, bones.head, fwd, side);
const t0 = performance.now(); const sol = S.solveSip(T, { mug, head: bones.head, lips, fwd, apply: q => { seat(); arm(q, 1); root.updateMatrixWorld(true); S.orientMug(T, mug, fwd, side, S.TIP); } });
assert.ok(sol.err < .015, 'the solved sip brings the rim to the lips (' + sol.err.toFixed(3) + ' m)');
{ // the game refines from the stored pose (no hitch): it must land on the full search's answer, cheaply
  const quick = S.solveSip(T, { start: S.BLACKBEARD_SIP, mug, head: bones.head, lips, fwd, apply: q => { seat(); arm(q, 1); root.updateMatrixWorld(true); S.orientMug(T, mug, fwd, side, S.TIP); } });
  assert.ok(quick.err < .01 && quick.evals < 250, 'stored pose + refine: err ' + quick.err.toFixed(4) + ' in ' + quick.evals + ' evaluations');
  for (const k of ['ux', 'uz', 'fx']) assert.ok(Math.abs(S.BLACKBEARD_SIP[k] - sol[k]) < .08, 'BLACKBEARD_SIP.' + k + ' matches the full search (' + sol[k].toFixed(3) + ')'); }
const posBefore = sk.geometry.attributes.position.array.slice(), wBefore = sk.geometry.attributes.skinWeight.array.slice();
const mugPts = () => { const o = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; for (const y of [0, .035, .07, .105, .14]) for (const rr of [.06, .03]) o.push(mug.localToWorld(new T.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr))); } return o; };
const v = new T.Vector3();
// face/beard/hat vertices only: skip the right arm and hand (the fist that grips the mug)
const armIdx = new Set(['upperarmR', 'forearmR', 'handR'].map(n => sk.skeleton.bones.indexOf(bones[n])));
const si = sk.geometry.attributes.skinIndex.array, sw = sk.geometry.attributes.skinWeight.array;
const onArm = i => { let w = 0; for (let c = 0; c < 4; c++) if (armIdx.has(si[i * 4 + c])) w += sw[i * 4 + c]; return w > .2; };
const perK = {};
const faceL = S.faceLocal(T, sk, bones.head, lips, onArm);
let worstBehind = 0, minFace = 9, minUp = 1, inside = 0; const inv = new T.Matrix4();
for (const sway of [0, .14, -.14]) for (let k = 0; k <= 1.0001; k += .05) {
  seat(sway); arm(sol, k); root.updateMatrixWorld(true);
  const axis = S.orientMug(T, mug, fwd, side, S.TIP * k * k);
  const L = bones.head.localToWorld(lips.clone()); const push = S.fitMug(T, mug, L, fwd, k, faceL.map(p => bones.head.localToWorld(p.clone())));
  minUp = Math.min(minUp, axis.y);
  if (k > .5) assert.ok(axis.dot(fwd) <= 1e-6, 'the mug tips toward his face, not away');
  const hp = bones.head.getWorldPosition(new T.Vector3()), face = [];
  for (let i = 0; i < sk.geometry.attributes.position.count; i++) { if (onArm(i)) continue; sk.getVertexPosition(i, v); v.applyMatrix4(sk.matrixWorld); if (v.distanceTo(hp) < .3 && v.y < hp.y + .02 && v.y > hp.y - .2) face.push(v.clone()); }
  inv.copy(mug.matrixWorld).invert(); for (const f of face) { const l = f.clone().applyMatrix4(inv); if (l.y > .002 && l.y < S.MUG.h - .002 && Math.hypot(l.x, l.z) < S.MUG.r - .002) { inside++; perK[sway + ':' + k.toFixed(2)] = (perK[sway + ':' + k.toFixed(2)] || 0) + 1; } }   // face vertex inside the mug body
  for (const p of mugPts()) { const d = p.clone().sub(L), along = d.dot(fwd), across = d.clone().addScaledVector(fwd, -along).length(); if (across < .12) worstBehind = Math.max(worstBehind, -along); if (k < .75) for (const f of face) minFace = Math.min(minFace, p.distanceTo(f)); }
  if (k > .999) assert.ok(S.rimEdge(T, mug, fwd).distanceTo(L) < .03, 'top of the sip: the rim meets the lips (sway ' + sway + ')');
}
assert.ok(worstBehind <= 1e-4, 'no part of the mug goes behind his lips plane (' + worstBehind.toFixed(4) + ' m)');
if (inside) console.log(perK);
assert.equal(inside, 0, 'no face/beard vertex is ever inside the mug (the mug never goes through his mouth)');
assert.ok(minFace > .01, 'on the way up the mug stays clear of his face/beard (closest ' + minFace.toFixed(4) + ' m)');
assert.ok(minUp > Math.cos(S.TIP) - .01, 'the mug is never upside down');
// the mesh is never touched by the sip
assert.deepEqual(sk.geometry.attributes.position.array, posBefore); assert.deepEqual(sk.geometry.attributes.skinWeight.array, wBefore);
// wiring
const bar = readFileSync(new URL('./ember-bar.mjs', import.meta.url), 'utf8');
assert.match(bar, /SIP_FIX = Q\.get\('gait'\) !== 'classic'/); assert.match(bar, /if \(SIP_FIX\) sipPose\(beard,/);
assert.match(bar, /else \{ bend\(beard, 'upperarm\.R', AX, -1\.0 \* k\); bend\(beard, 'forearm\.R', AX, -1\.5 \* k\);/, 'the old sip stays behind ?gait=classic');
console.log(`ember-bar sip: solved err ${(sol.err * 1000).toFixed(1)} mm; nothing behind the lips; closest to face before the rim arrives ${(minFace * 1000).toFixed(1)} mm, face vertices inside the mug 0; mesh untouched`);
