// Seated clips for the folk bodies (Dec 28, 2026; Chicken Run spectators). The folk set (client/undercroft/assets/models/folk/
// folk_anims.glb) has no sit clip, so this copies Sitting_Idle_Loop + Sitting_Talking_Loop from the Quaternius Universal Animation
// Library (CC0; same skeleton as the folk bodies; UAL1.glb taken from the CC0 copy in kirbycope/godot-3d-player-controller-v2, as
// for the Incursion soldiers) into a tiny animation-only GLB: rotation tracks for every folk bone + the pelvis translation.
// usage: node scripts/folk-sit/bake-folk-sit.mjs <UAL1.glb>   (needs @gltf-transform/core next to it, e.g. a node_modules symlink)
// Output: client/undercroft/assets/models/folk/folk_sit.glb
import { registerHooks } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = new URL('../../', import.meta.url);
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('client/vendor/three/build/three.module.min.js', ROOT).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('client/vendor/three/examples/jsm/' + s.slice(13), ROOT).href, shortCircuit: true };
  return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'load') this.onload = f; } removeEventListener() { } };
globalThis.document ??= { createElementNS: () => ({ style: {} }), createElement: () => ({ style: {}, getContext: () => null }) };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { Document, NodeIO } = await import('@gltf-transform/core');
const { resample, dedup, prune } = await import('@gltf-transform/functions');
const UAL = process.argv[2]; if (!UAL) throw Error('usage: bake-folk-sit.mjs <UAL1.glb>');
const FOLK = new URL('client/undercroft/assets/models/folk/', ROOT);
const quiet = async f => { const w = console.warn; console.warn = () => { }; try { return await f(); } finally { console.warn = w; } };
const folk = await quiet(() => new GLTFLoader().loadAsync(new URL('folk_m.glb', FOLK).href)), ual = await quiet(() => new GLTFLoader().loadAsync('file://' + UAL));
const bones = new Set(); folk.scene.traverse(o => { if (o.isBone) bones.add(o.name); });
const CLIPS = ['Sitting_Idle_Loop', 'Sitting_Talking_Loop'];
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('sit'), nodes = new Map();
const node = b => { if (!nodes.has(b)) { const n = doc.createNode(b); scene.addChild(n); nodes.set(b, n); } return nodes.get(b); };
for (const id of CLIPS) {
  const c = ual.animations.find(a => a.name === id); if (!c) throw Error('UAL clip ' + id);
  const an = doc.createAnimation(id);
  for (const t of c.tracks) {
    const [b, prop] = t.name.split('.'); if (!bones.has(b)) continue;
    if (prop === 'position' ? b !== 'pelvis' : prop !== 'quaternion') continue;
    const s = doc.createAnimationSampler().setInterpolation('LINEAR')
      .setInput(doc.createAccessor().setType('SCALAR').setArray(new Float32Array(t.times)).setBuffer(buf))
      .setOutput(doc.createAccessor().setType(prop === 'quaternion' ? 'VEC4' : 'VEC3').setArray(new Float32Array(t.values)).setBuffer(buf));
    an.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node(b)).setTargetPath(prop === 'quaternion' ? 'rotation' : 'translation').setSampler(s));
  }
}
doc.getRoot().getAsset().extras = { source: 'bake-folk-sit.mjs (Quaternius Universal Animation Library, CC0)' };
const out = fileURLToPath(new URL('folk_sit.glb', FOLK));
await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune());
await new NodeIO().write(out, doc);
console.log('folk_sit.glb', statSync(out).size, 'bytes', nodes.size, 'bones');
