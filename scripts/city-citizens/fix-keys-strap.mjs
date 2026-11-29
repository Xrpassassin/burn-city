// Targeted skin fix for the City citizen "keys-portrait" (Nov 29, 2026, Derrik: "the NPC with keys sometimes glitches").
// Cause: the scan's key lanyard hangs from the LEFT hand down to the knee, and its lower loop (75 vertices) was
// auto-weighted to thigh.L / shin.L. Every walk step dragged the loop's bottom with the leg while its top stayed in
// the hand, so the strap stretched into a long black sheet across the thigh (worst at mid-stride).
// Fix (nothing else touched): those vertices are weighted 100 % to hand.L, so the whole lanyard swings rigidly with the
// hand. The near glTF only gets new JOINTS_0 / WEIGHTS_0 values for them (positions, normals, UVs, indices, other
// vertices, skeleton, inverse binds, clips and textures stay byte-identical), and the far LOD's baked walk frames
// (keys-portrait.far.bin) are re-posed for the same strap vertices with the hand's own transform per frame.
// Idempotent: a second run finds no leg-weighted strap vertex and changes nothing.
//   node scripts/city-citizens/fix-keys-strap.mjs [--check]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../../client/vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
const DIR = new URL('../../client/assets/citizens/', import.meta.url), CHECK = process.argv.includes('--check');
// The selected vertex indices are saved on the first run, so later runs and the regression test use the same set
// (the selection reads leg weights, which the fix removes).
export const LIST = new URL('./keys-strap-vertices.json', import.meta.url);
const f = p => fileURLToPath(new URL(p, DIR));

export const STRAP = { y: [.4, .86], legGap: .1, outward: .07, cluster: [.03, 5], grow: .015, growGap: .095, maxFromCentre: .1 };

// Pure selection on the bind-pose arrays (also used by the regression test).
export function strapVertices({ P, J, W, names, jointPos }) {
  const A = jointPos[names.indexOf('thigh.L')], B = jointPos[names.indexOf('shin.L')];
  const legs = new Set(['thigh.L', 'shin.L', 'hips'].map(n => names.indexOf(n)));
  const n = P.length / 3, p = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a);
  const ab = sub(B, A), abl = dot(ab, ab);
  const onAxis = (q, lo, hi) => { const t = Math.min(hi, Math.max(lo, dot(sub(q, A), ab) / abl)); return [A[0] + ab[0] * t, A[1] + ab[1] * t, A[2] + ab[2] * t]; };
  const legDist = q => len(sub(q, onAxis(q, -.5, 1.5)));
  const legW = i => { for (let k = 0; k < 4; k++) if (legs.has(J[i * 4 + k]) && W[i * 4 + k] > .01) return true; return false; };
  let sel = [];
  for (let i = 0; i < n; i++) { const q = p(i); if (q[1] > STRAP.y[0] && q[1] < STRAP.y[1] && legDist(q) >= STRAP.legGap && q[0] - onAxis(q, 0, 1)[0] > STRAP.outward && legW(i)) sel.push(i); }
  sel = sel.filter(i => sel.filter(j => len(sub(p(i), p(j))) < STRAP.cluster[0]).length >= STRAP.cluster[1]);
  const keep = new Set(sel);
  for (let i = 0; i < n; i++) { if (keep.has(i)) continue; const q = p(i); if (q[1] > STRAP.y[0] && q[1] < STRAP.y[1] && legDist(q) >= STRAP.growGap && legW(i) && sel.some(j => len(sub(q, p(j))) < STRAP.grow)) keep.add(i); }
  const all = [...keep], med = [0, 1, 2].map(c => { const v = all.map(i => P[i * 3 + c]).sort((a, b) => a - b); return v[v.length >> 1]; });
  return all.filter(i => len(sub(p(i), med)) < STRAP.maxFromCentre).sort((a, b) => a - b);
}

export function readNear(gltf, bin) {
  const prim = gltf.meshes[0].primitives[0].attributes, view = (k, T, w) => { const a = gltf.accessors[prim[k]], bv = gltf.bufferViews[a.bufferView]; return new T(bin.buffer, bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * w); };
  const skin = gltf.skins[0], names = skin.joints.map(j => gltf.nodes[j].name);
  const ib = gltf.accessors[skin.inverseBindMatrices], ibv = gltf.bufferViews[ib.bufferView];
  const IB = new Float32Array(bin.buffer, bin.byteOffset + (ibv.byteOffset || 0) + (ib.byteOffset || 0), ib.count * 16);
  return { P: view('POSITION', Float32Array, 3), J: view('JOINTS_0', Uint8Array, 4), W: view('WEIGHTS_0', Float32Array, 4), names, IB };
}

async function main() {
  const THREE = await import('three');
  const gltf = JSON.parse(readFileSync(f('keys-portrait.gltf'), 'utf8')), bin = readFileSync(f('keys-portrait.bin'));
  const near = readNear(gltf, bin);
  const jointPos = near.names.map((_, j) => { const m = new THREE.Matrix4().fromArray(near.IB, j * 16).invert(); return [m.elements[12], m.elements[13], m.elements[14]]; });
  const strap = existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')).near : strapVertices({ ...near, jointPos }), hand = near.names.indexOf('hand.L');
  const changed = strap.filter(i => !(near.J[i * 4] === hand && near.W[i * 4] === 1 && near.W[i * 4 + 1] === 0 && near.W[i * 4 + 2] === 0 && near.W[i * 4 + 3] === 0));
  console.log(`strap vertices ${strap.length}, still leg-weighted ${changed.length}`);
  if (CHECK) { process.exitCode = changed.length ? 1 : 0; return; }
  if (!changed.length) return;
  // ---- far LOD: re-pose the strap with the hand. Hand world matrices per baked frame come from the rig + clips.
  globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class extends Event {};
  globalThis.Image ??= class { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, fn) { if (t === 'error') this.onerror = fn; } removeEventListener() {} };
  globalThis.fetch = async u => new Response(readFileSync(fileURLToPath((typeof u === 'string' ? u : u.url).split('?')[0])));
  const { GLTFLoader } = await import('../../client/vendor/three/examples/jsm/loaders/GLTFLoader.js');
  const _w = console.warn, _e = console.error; console.warn = console.error = () => {};
  const g = await new GLTFLoader().loadAsync(new URL('keys-portrait.gltf', DIR).href); console.warn = _w; console.error = _e;
  let handB = null; g.scene.traverse(o => { if (o.isBone && o.name.replace('.', '') === 'handL') handB = o; });
  const mixer = new THREE.AnimationMixer(g.scene), handAt = (clip, t) => { mixer.stopAllAction(); const a = mixer.clipAction(g.animations.find(c => c.name === clip)); a.reset().play(); a.time = t; mixer.update(0); g.scene.updateMatrixWorld(true); return handB.matrixWorld.clone(); };
  const meta = JSON.parse(readFileSync(f('keys-portrait.far.json'), 'utf8')), fb = readFileSync(f('keys-portrait.far.bin'));
  const V = meta.verts, Fr = meta.frames, qp = new Int16Array(fb.buffer, fb.byteOffset + meta.posOffset, V * Fr * 3);
  const dq = (fr, v) => [0, 1, 2].map(c => meta.min[c] + (qp[(fr * V + v) * 3 + c] + 32768) / 65535 * meta.size[c]);
  const enq = (fr, v, p) => { for (let c = 0; c < 3; c++) qp[(fr * V + v) * 3 + c] = Math.max(-32768, Math.min(32767, Math.round((p[c] - meta.min[c]) / meta.size[c] * 65535 - 32768))); };
  const walk = g.animations.find(c => c.name === 'Walk'), frameHand = fr => fr < meta.walkFrames ? handAt('Walk', fr / meta.walkFrames * walk.duration) : handAt('Idle', 0);
  // The baked idle frame is the Idle clip at t=0: check it on the far vertices nearest the near-LOD fist (hand.L only)
  const fist = []; for (let i = 0; i < near.P.length / 3; i++) if (near.J[i * 4] === hand && near.W[i * 4] > .99) fist.push(i);
  // strap vertices of the far mesh: far idle positions within 1.5 cm of a near strap vertex posed at Idle t=0
  let skinned = null; g.scene.traverse(o => { if (o.isSkinnedMesh) skinned = o; });
  handAt('Idle', 0); const v3 = new THREE.Vector3(), posed = i => { skinned.getVertexPosition(i, v3); return v3.clone().applyMatrix4(skinned.matrixWorld); };
  const strapIdle = strap.map(posed), fistIdle = fist.map(posed), restIdle = []; for (let i = 0; i < near.P.length / 3; i++) if (!strap.includes(i)) restIdle.push(posed(i));
  const nearest = (q, list) => list.reduce((m, p) => Math.min(m, p.distanceTo(q)), 9);
  const farStrap = [], farFist = [];
  for (let v = 0; v < V; v++) { const q = new THREE.Vector3(...dq(meta.idleFrame, v)), ds = nearest(q, strapIdle); if (ds < .015 && ds < nearest(q, restIdle)) farStrap.push(v); else if (nearest(q, fistIdle) < .006) farFist.push(v); }
  const Mi = frameHand(meta.idleFrame), MiInv = Mi.clone().invert(); let err = 0;
  for (let fr = 0; fr < meta.walkFrames; fr++) { const M = frameHand(fr).multiply(MiInv); for (const v of farFist) err = Math.max(err, new THREE.Vector3(...dq(meta.idleFrame, v)).applyMatrix4(M).distanceTo(new THREE.Vector3(...dq(fr, v)))); }
  console.log(`far strap vertices ${farStrap.length}; frame mapping check on ${farFist.length} fist vertices: max error ${(err * 1000).toFixed(1)} mm`);
  if (!farFist.length || err > .02) throw new Error('far frame mapping does not match the rig; refusing to write');
  for (let fr = 0; fr < meta.walkFrames; fr++) { const M = frameHand(fr).multiply(MiInv); for (const v of farStrap) enq(fr, v, new THREE.Vector3(...dq(meta.idleFrame, v)).applyMatrix4(M).toArray()); }
  // ---- near LOD weights
  for (const i of strap) { near.J.set([hand, 0, 0, 0], i * 4); near.W.set([1, 0, 0, 0], i * 4); }
  writeFileSync(f('keys-portrait.bin'), bin); writeFileSync(f('keys-portrait.far.bin'), fb);
  writeFileSync(LIST, JSON.stringify({ note: 'keys-portrait lanyard vertices re-weighted to hand.L by fix-keys-strap.mjs (near glTF indices; far = VAT vertex indices)', near: strap, far: farStrap }) + '\n');
  console.log(`wrote: ${changed.length} near vertices re-weighted to hand.L, ${farStrap.length} far vertices re-posed in ${meta.walkFrames} walk frames`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
