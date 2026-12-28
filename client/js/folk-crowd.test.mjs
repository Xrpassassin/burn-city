// Realistic background people outside the City crowd (Dec 28, 2026; Derrik: realistic human proportions everywhere): the
// Chicken Run seated spectators, the penthouse host + fixer, the Blacktide cove patrol, Mara Vale and the Salt Lantern cast.
// Loads the real folk GLBs (+ far LOD twins + the CC0 UAL sit clips) through client/js/folk-crowd.mjs and checks: adult
// height, few draws, culling with a sphere that holds the posed body, the seat math the stands use (buttocks on the seat top,
// feet on the floor in front), far LOD swap with hysteresis, the Blacktide folkCast swap (primitives hide, fallback keeps
// them), and the wiring + kill switches in the callers.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx2d = { createRadialGradient: () => ({ addColorStop() { } }), fillRect() { }, fill() { }, beginPath() { }, arc() { }, drawImage() { }, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() { } };
globalThis.document = { createElement: () => ({ width: 64, height: 64, getContext: () => ctx2d }) };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() { } };
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; if (!url.startsWith('file:')) throw new Error('no network'); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _w = console.warn, _e = console.error; console.warn = console.error = () => { };
const THREE = await import('three');
const FC = await import('./folk-crowd.mjs');
const CR = await import('./chicken-run-waterfront.mjs').catch(() => null);   // seat constants (module imports the City walker; optional)

// 1. flags + seeds
assert.equal(FC.FOLK_CROWD, true); assert.equal(FC.FOLK_CROWD_LOD, true);
assert.deepEqual([...FC.SIT_CLIPS], ['Sitting_Idle_Loop', 'Sitting_Talking_Loop']);
assert.equal(FC.hashSeed('Waterfront spectator3'), FC.hashSeed('Waterfront spectator3'));
assert.notEqual(FC.hashSeed('a'), FC.hashSeed('b'));
assert.equal(FC.folkFigure(null, {}), null, 'no kit -> no figure (callers keep their primitives)');

// 2. the kit: folk bodies, far twins, and the seated clips join the shared clip table
const kit = await FC.loadFolkCrowd({ sit: true });
assert.ok(kit?.F?.folk_anims && kit.dressFolk, 'folk set loaded');
assert.ok(kit.Flo?.folk_m && kit.Flo?.folk_f, 'far LOD parts loaded');
for (const n of FC.SIT_CLIPS) { const c = kit.F.folk_anims.clips[n]; assert.ok(c && c.tracks.length > 20 && c.duration > 1, n + ' joined the folk clips'); }
assert.equal(await FC.loadFolkCrowd(), kit, 'one kit per session');
const sitBytes = readFileSync(new URL('../undercroft/assets/models/folk/folk_sit.glb', import.meta.url)).length;
assert.ok(sitBytes < 120_000, `folk_sit.glb stays small (${sitBytes} B)`);

const look = (sex, i = 0) => ({ look: { race: 'human', sex, skin: i % 3, hair: i % 3, hairCol: (i + 1) % 3, armor: 'ragged_robe' }, outfit: 0x354257, outfitK: .6 });
const tris = root => { let t = 0; root.traverse(o => { if (o.isMesh && o.visible) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return t; };
const v = new THREE.Vector3();
// skinned vertex extremes in the figure's own (root) space
function skinBox(f, pick = () => true) {
  const out = new THREE.Box3(); f.root.updateWorldMatrix(true, true); const inv = f.root.matrixWorld.clone().invert();
  f.root.traverse(o => { if (!o.isSkinnedMesh || !o.visible) return; const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv); if (pick(v)) out.expandByPoint(v); } });
  return out;
}
const rows = [];
for (const sex of ['m', 'f']) {
  // 3. standing: adult height, <= 6 draws, every skinned part culls with a padded sphere
  const H = sex === 'f' ? 1.68 : 1.74, f = FC.folkFigure(kit, look(sex, 1), 7, { height: H });
  let draws = 0; f.root.traverse(o => { if (o.isMesh && o.visible) { draws++; assert.equal(o.frustumCulled, true, 'part culls'); } });
  assert.ok(draws >= 1 && draws <= 6, `${sex}: ${draws} draws`);
  assert.equal(f.hero.blob?.visible ?? false, false, 'no RPG ground blob (extra draw + shadow)');
  f.play('Idle_Loop', { fade: 0 }); f.update(.3);
  const st = skinBox(f), h = (st.max.y - st.min.y) * f.root.scale.y;
  assert.ok(h > 1.5 && h < 1.95, `${sex}: standing height ${h.toFixed(2)} m`);
  assert.ok(Math.abs(st.min.y) < .06, `${sex}: feet on the root (${st.min.y.toFixed(3)})`);

  // 4. seated: buttocks ~SEAT_H above the root and ~SEAT_BACK behind it, feet ahead on the floor, head well below standing
  for (const clip of FC.SIT_CLIPS) {
    f.play(clip, { fade: 0 }); for (let k = 0; k < 4; k++) f.update(.25);
    const all = skinBox(f), seat = skinBox(f, p => p.z < -.2 && p.z > -.45), feet = skinBox(f, p => p.y < .15);
    const s = f.root.scale.y, seatY = seat.min.y * s, seatZ = (seat.min.z + seat.max.z) / 2 * s, feetZ = (feet.min.z + feet.max.z) / 2 * s;
    assert.ok(Math.abs(seatY - .43) < .04, `${sex} ${clip}: seat ${seatY.toFixed(3)} m above the root (stands use .43)`);
    assert.ok(seatZ < -.2 && seatZ > -.42, `${sex} ${clip}: seat behind the root (${seatZ.toFixed(2)}; stands use -.32)`);
    assert.ok(feetZ > 0, `${sex} ${clip}: feet ahead of the root (+Z = facing)`);
    assert.ok(all.min.y * s > -.06 && all.max.y * s < 1.45, `${sex} ${clip}: seated body ${(all.min.y * s).toFixed(2)}..${(all.max.y * s).toFixed(2)} m`);
    // posed body stays inside each part's cull sphere
    f.root.traverse(o => { if (!o.isSkinnedMesh || !o.visible) return; const sp = o.boundingSphere.clone().applyMatrix4(o.matrixWorld), bx = new THREE.Box3().setFromObject(o, true);
      for (const c of [bx.min, bx.max]) assert.ok(sp.distanceToPoint(c) < .25, `${sex} ${clip}: ${o.name} inside its cull sphere`); });
    rows.push(`${sex} ${clip}: seat ${seatY.toFixed(3)} m, ${seatZ.toFixed(2)} back, head ${(all.max.y * s).toFixed(2)} m`);
  }

  // 5. far LOD: geometry swaps beyond `far`, back inside far-1.5 (hysteresis), same draws, far body <= 40% triangles
  assert.ok(f.lod?.pairs.length >= 1, sex + ': far twin paired');
  const scene = new THREE.Scene(); scene.add(f.root); f.root.position.set(0, 0, 0);
  const near = tris(f.root), cam = new THREE.Vector3(0, 1.6, 10);
  assert.equal(FC.updateFolkLod([f], cam, 18), 0); assert.equal(f.lod.far, false);
  cam.set(0, 1.6, 25); assert.equal(FC.updateFolkLod([f], cam, 18), 1); assert.equal(f.lod.far, true);
  const far = tris(f.root); assert.ok(far <= near * .4, `${sex}: far ${far} vs near ${near} triangles`);
  let farDraws = 0; f.root.traverse(o => { if (o.isMesh && o.visible) farDraws++; }); assert.equal(farDraws, draws, 'same draws far');
  cam.set(0, 1.6, 17.2); FC.updateFolkLod([f], cam, 18); assert.equal(f.lod.far, true, 'hysteresis: still far just inside the edge');
  cam.set(0, 1.6, 15); FC.updateFolkLod([f], cam, 18); assert.equal(f.lod.far, false, 'near again inside far-1.5');
  assert.equal(FC.updateFolkLod([{ lod: f.lod, root: new THREE.Object3D() }], cam, 1), 0, 'detached figures are skipped');
  rows.push(`${sex}: ${draws} draws, ${near} -> ${far} tris far`);
  f.dispose(); assert.equal(f.root.parent, null);
}

// 6. Blacktide folkCast: the folk body joins the NPC's own group and its primitive parts hide; walk/idle switch
const BT = await import('../blacktide/folk-cast.mjs');
assert.equal(BT.BLACKTIDE_FOLK, true);
const g = new THREE.Group(), cap = new THREE.Mesh(new THREE.CapsuleGeometry(.3, 1), new THREE.MeshBasicMaterial()); g.add(cap);
const hnd = BT.folkCast(g, { sex: 'm', skin: 1, hair: 0, hairCol: 2, armor: 'ragged_robe', outfit: 0x49535b, outfitK: .6 }, 11, { y: .1, height: 2.05 });
for (let k = 0; k < 50 && !hnd.fig; k++) await new Promise(r => setTimeout(r, 20));
assert.ok(hnd.fig, 'folk body built'); assert.equal(hnd.fig.root.parent, g); assert.equal(cap.visible, false, 'primitive hidden');
assert.equal(hnd.fig.root.position.y, .1);
hnd.update(.1, true); assert.equal(hnd.walking, true); assert.ok(hnd.fig.hero.actions.Walk_Loop, 'walk clip playing');
hnd.update(.1, false); assert.equal(hnd.walking, false);
g.visible = false; const before = hnd.fig.hero.mixer?.time ?? 0; hnd.update(.5); assert.equal(hnd.fig.hero.mixer?.time ?? 0, before, 'hidden groups skip their mixer');
assert.deepEqual(BT.castStats(), { folk: 1, far: 0 });
assert.equal(BT.updateCastLod(new THREE.Vector3(0, 0, 40)), 1); assert.equal(BT.castStats().far, 1);

// 6b. Chicken Run stands: seat tops / foot rests from chicken-run-oval.mjs match the boxes it builds (raycast), and the
// seated bodies fit them (buttocks on the seat, soles within a few cm of the row in front)
{ const docWas = globalThis.document; const any = new Proxy(() => any, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : any, apply: () => any });
  globalThis.document = { createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => any }) };
  const OV = await import('./chicken-run-oval.mjs'), LY = await import('./chicken-run-oval-layout.mjs');
  const g = new THREE.Group(); OV.buildChickenOval(g, {}); g.updateMatrixWorld(true); globalThis.document = docWas;
  const ray = new THREE.Raycaster(), top = (x, z) => { ray.set(new THREE.Vector3(x, 3.4, z), new THREE.Vector3(0, -1, 0)); return ray.intersectObject(g, true)[0]?.point.y; };
  for (const row of [0, 1, 2]) { const sx = LY.STANDS.x - 1.08 - row * .61;
    assert.ok(Math.abs(top(sx, 5) - OV.standsSeatTop(row)) < .005, `row ${row}: seat top ${OV.standsSeatTop(row).toFixed(3)} vs built ${top(sx, 5)?.toFixed(3)}`);
    assert.ok(Math.abs(top(sx + .45, 5) - OV.standsFootTop(row)) < .005, `row ${row}: foot rest ${OV.standsFootTop(row).toFixed(3)} vs built ${top(sx + .45, 5)?.toFixed(3)}`);
    const gap = OV.standsSeatTop(row) - OV.standsFootTop(row);
    for (const [sex, h] of [['m', .445], ['f', .424]]) assert.ok(gap - h > -.08 && gap - h < .06, `row ${row} ${sex}: soles ${((gap - h) * 100).toFixed(1)} cm off the foot rest`);
    rows.push(`stands row ${row}: seat ${OV.standsSeatTop(row).toFixed(3)} m, feet ${OV.standsFootTop(row).toFixed(3)} m`); } }

// 7. wiring + kill switches
const wf = read('./chicken-run-waterfront.mjs');
assert.match(wf, /loadFolkCrowd\(\{sit:true\}\)/); assert.match(wf, /standsSeatTop\(S\.row\)-sh/, 'folk seats on the built seat top'); assert.match(wf, /npc\.position\.set\(x,standsSeatTop\(row\)-\.03,z\)/, 'classic walkers on the same seat'); assert.match(wf, /Sitting_Idle_Loop/); assert.match(wf, /Sitting_Talking_Loop/);
assert.match(wf, /compileAsync\(warm/, 'spectator programs link before the bodies show');
assert.match(wf, /npc\.visible=false/, 'primitive spectator hides once its folk body is in');
assert.match(wf, /userData\.folkSeat\)\{stands\.add\(posedCopy/, 'race copy clones the posed bodies');
assert.match(wf, /if\(npc\.userData\.folk\)continue/, 'race copy skips the hidden primitives');
if (CR) assert.ok(CR.createChickenWaterfront, 'waterfront module still loads');
const pc = read('./penthouse-core.mjs'), ph = read('./penthouse.mjs');
for (const id of ['vip-host', 'vip-fixer']) assert.match(pc, new RegExp(`id: '${id}'[^\\n]*\\n\\s*folk: \\{`), id + ' has a folk body');
assert.match(ph, /spec\.folk \? buildFolkNpc\(/); assert.match(ph, /api\.warm\(\)/, 'penthouse folk programs warm on load');
const bt = read('../blacktide/blacktide.js');
assert.match(bt, /folkCast\(a\.actor/); assert.match(bt, /folkCast\(maraInteraction\.npc/); assert.match(bt, /tavernVisit\.cast\.map/); assert.match(bt, /updateCastLod\(/);
assert.match(read('../blacktide/index.html'), /"three\/addons\/":"\.\.\/vendor\/three\/examples\/jsm\/"/, 'Blacktide import map maps three/addons/');
const sw = read('../sw.js'); assert.match(sw, /'js\/folk-crowd\.mjs'/); assert.match(sw, /'arena\/homefront-folk-survivors\.mjs'/);
assert.match(read('./folk-crowd.mjs'), /get\('npcs'\) !== 'classic'/, '?npcs=classic kill switch');
assert.match(read('./folk-npc.mjs'), /get\('npcs'\) === 'classic'/);
assert.ok(JSON.parse(read('../../test/npc-model-hashes.json')).hashes?.['client/undercroft/assets/models/folk/folk_sit.glb'] || read('../../test/npc-model-hashes.json').includes('folk_sit.glb'), 'folk_sit.glb hashed');

console.warn = _w; console.error = _e;
for (const r of rows) console.log('  ' + r);
console.log('folk-crowd: ok');
