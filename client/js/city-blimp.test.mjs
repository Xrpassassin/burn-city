import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  resolve(id, ctx, next) {
    if (id === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
    if (id.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + id.slice(13), import.meta.url).href, shortCircuit: true };
    return next(id, ctx);
  },
});
const { createCityBlimp, coverCrop, BLIMP_POSTERS } = await import('./city-blimp.mjs');
const { Scene, Vector3, NormalBlending, SRGBColorSpace } = await import('three');

assert.deepEqual(coverCrop(1000, 1000, 4, 1), [0, 375, 1000, 250]);
assert.deepEqual(coverCrop(1000, 1000, 4, 1, .25), [0, 187.5, 1000, 250]);
assert.deepEqual(coverCrop(800, 200, 2, 1), [200, 0, 400, 200]);
for (const { file } of BLIMP_POSTERS) {
  const data = readFileSync(new URL('../assets/blimp/' + file, import.meta.url));
  assert.equal(data.subarray(8, 12).toString(), 'WEBP');
  assert.ok(data.length < 120_000);
}
const lines = [];
const ctx = { save() {}, restore() {}, createLinearGradient() { return { addColorStop() {} }; }, fillRect() {}, strokeText() {}, fillText(value) { lines.push(value); } };
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
globalThis.Image = class {};
globalThis.fetch = () => Promise.reject(Error('offline fixture'));
const scene = new Scene();
const blimp = createCityBlimp({ scene, renderer: { capabilities: { getMaxAnisotropy: () => 4 } } });
assert.equal(await blimp.model, false);
assert.ok(blimp.group.children[0].visible, 'procedural hull survives a blocked asset request');
assert.equal(scene.children[0], blimp.group);
assert.equal(blimp.panels.length, 2);
scene.updateMatrixWorld(true);
for (const panel of blimp.panels) {
  assert.ok(new Vector3(0, 0, 1).transformDirection(panel.matrixWorld).y < -.5, 'display faces the ground');
  assert.equal(panel.material.blending, NormalBlending);
  assert.equal(panel.material.toneMapped, false);
  assert.equal(panel.material.map.colorSpace, SRGBColorSpace);
  assert.equal(panel.material.map.anisotropy, 4);
}
assert.deepEqual(lines.splice(0), ['BURN CITY', 'STREET LEVEL', 'ADVERTISE IN INFINICITY']);
blimp.update(12);
assert.deepEqual(lines.splice(0), ['BURN CITY', 'XRPL CITY', 'ADVERTISE IN INFINICITY']);
blimp.update(19);
assert.equal(lines.length, 0, 'no redraw while the same image is active');
blimp.update(24);
assert.deepEqual(lines.splice(0), ['BURN CITY', 'ORBITAL FRONTIER', 'ADVERTISE IN INFINICITY']);
blimp.setSponsor({ ticker: 'FUSE' });
assert.deepEqual(lines.splice(0), ['SPONSORED', '$FUSE', 'XRPBURN.COM', 'ADVERTISE IN INFINICITY']);
blimp.setSponsor(null);
assert.deepEqual(lines.splice(0), ['BURN CITY', 'ORBITAL FRONTIER', 'ADVERTISE IN INFINICITY']);
const offworld=createCityBlimp({scene,renderer:{capabilities:{getMaxAnisotropy:()=>4}},offXrpl:true});
assert.equal(await offworld.model,false);
assert.deepEqual(lines.splice(0),['INFINICITY  /  AD SPACE','YOUR PROJECT HERE','ADVERTISE IN INFINICITY']);
offworld.setSponsor({ticker:'BURN'});
offworld.update(12);
assert.equal(lines.length,0,'offworld slots ignore XRPL sponsors and rotate no XRPL posters');
console.log('City blimp: 3 local posters, crisp downward panels, sponsor overlay, and offline hull passed');
