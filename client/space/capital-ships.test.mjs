// node --test client/space/capital-ships.test.mjs — flagship art rules (capital-ships.mjs). Jan 2 2027 (Derrik: the League
// flagship "may resemble a real one from Star Wars too much"): the League hull is the original Dreadwake-class (forked bow,
// no dagger wedge, no stepped bridge tower, no twin domes), every hardpoint snaps onto real hull, one merged geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
// hull textures draw on a canvas: a no-op 2D context is enough here (pattern from zombie-human-motion.test.mjs)
const ctx2d = new Proxy({}, { get: () => () => {}, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d, style: {} }) };
const THREE = await import('three');
const { buildCapital, PROC_MODELS } = await import('./capital-ships.mjs');
const CB = await import('./capital-core.mjs');

const hit = (mesh, x, z, up = true) => { const r = new THREE.Raycaster(new THREE.Vector3(x, up ? 400 : -400, z), new THREE.Vector3(0, up ? -1 : 1, 0)); return r.intersectObject(mesh, false)[0] || null; };

test('no flagship is named or modelled after a Star Wars ship', () => {
  for (const c of Object.values(CB.CAPITALS)) {
    assert.doesNotMatch(`${c.name} ${c.cls} ${c.model}`, /star ?destroyer|imperial|\bisd\b|wedge|venator|executor/i, c.id);
    if (c.model.startsWith('proc:')) assert.ok(PROC_MODELS.includes(c.model), c.model);
  }
  assert.equal(CB.CAPITALS.league.model, 'proc:dreadwake');
  assert.match(CB.CAPITALS.league.cls, /Dreadwake/);
});

for (const lo of [false, true]) test(`League Dreadwake hull (${lo ? 'lo' : 'desktop'}): forked bow, hardpoints on hull, one geometry`, () => {
  const cap = CB.CAPITALS.league, a = buildCapital(cap, { lo }), g = a.geometry;
  assert.ok(a.proc && !a.fallback && g.isBufferGeometry && !g.groups.length, 'one merged proc geometry = one draw');
  const tris = g.attributes.position.count / 3; assert.ok(tris <= (lo ? 1800 : 3000) && tris >= 400, `${tris} tris`);
  for (const k of ['position', 'normal', 'color', 'uv']) assert.ok(g.attributes[k], k);
  g.computeBoundingBox(); const bb = g.boundingBox;
  assert.ok(bb.max.z - bb.min.z <= cap.len * 1.08 && bb.max.z - bb.min.z >= cap.len * .9, 'length ≈ cap.len');
  const P = g.attributes.position.array; let kMax = 0; for (let i = 0; i < P.length; i += 3) kMax = Math.max(kMax, Math.hypot(P[i] / cap.shield[0], P[i + 1] / cap.shield[1], P[i + 2] / cap.shield[2]));
  assert.ok(kMax < 1.12, `hull (nearly) inside the shield bubble: k ${kMax.toFixed(3)}`);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); mesh.updateMatrixWorld(true);
  for (const t of cap.turrets) assert.ok(hit(mesh, t[0], t[2], t[1] >= 0), `turret ${t} snaps onto the hull`);
  // the bow is forked: hull on both prongs, open space on the centreline ahead of the fork
  for (const z of [-cap.len * .42, -cap.len * .34]) { assert.ok(!hit(mesh, 0, z), `fork gap at z ${z}`); assert.ok(hit(mesh, -70, z) && hit(mesh, 70, z), `prongs at z ${z}`); }
  // not a dagger wedge: the stern is wide but the width does not taper linearly to a single nose point
  const width = z => { let w = 0; for (let x = 0; x <= 300; x += 5) if (hit(mesh, x, z)) w = x; return w; };
  assert.ok(width(cap.len * .35) >= 230 && width(-cap.len * .2) <= 150, 'broad shoulders, narrow waist');
  // the ventral hangar frame meets the keel
  assert.ok(hit(mesh, cap.hangar[0], cap.hangar[2] - cap.hh * .2, false), 'hangar frame on the keel');
  // ember trench lighting: over-bright vertex colours (k > 1) on some triangles
  const c = g.attributes.color.array; let ember = 0; for (let i = 0; i < c.length; i += 3) if (c[i] > 1.5 && c[i + 2] < c[i] * .2) ember++;
  assert.ok(ember > 100, 'ember trench strips present');
});

test('the other procedural flagships still build', () => {
  for (const p of ['corsairs', 'covenant']) { const a = buildCapital(CB.CAPITALS[p], {}); assert.ok(a.proc && a.geometry.attributes.position.count > 300, p); }
});
