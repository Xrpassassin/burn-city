// Dawnmere 2 realistic Redcaps and guards (Dec 3, 2026, Derrik: "More realistic ones please"): the brigands, cutthroats,
// Grimjaw and the town guards are the heroes' realistic folk bodies dressed by vale-gear.js, not chibi KayKit bodies.
// Covers: roster/guard specs point at real outfits, arsenal weapons, weapon kinds and headgear; every clip the enemy
// state machine plays resolves to a UAL clip in folk_anims.glb; the part merge keeps every skinned vertex exactly where
// it was (posed mid-attack) while cutting the draw calls; headgear is one vertex-coloured mesh; the KayKit character
// files are gone, credits and the download budget are updated; no lights.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
// minimal DOM (blob shadow canvas); GLBs load from disk through a fetch shim, textures are skipped in node
const ctx2d = { createRadialGradient: () => ({ addColorStop() { } }), fillRect() { }, drawImage() { }, getImageData: () => ({ data: [] }), putImageData() { } };
globalThis.document = { createElement: () => ({ width: 64, height: 64, getContext: () => ctx2d }) };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() { } };
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; if (!url.startsWith('file:')) throw new Error('no network'); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _w = console.warn, _e = console.error; console.warn = console.error = () => { };
const THREE = await import('three');
const MM = await import('./vale-mmo.mjs');
const { loadFolk } = await import('./hero.js');
const { loadArsenal, MODELS, KINDS } = await import('./arsenal.js');
const { dressFolk, mergeFolkParts, HEADGEAR, headGeo, lookKey } = await import('./vale-gear.js');
const F = await loadFolk(['m']), lib = await loadArsenal();
console.warn = _w; console.error = _e;

// ---------- specs: realistic folk, real outfits / weapons / kinds / headgear
const heroSrc = read('./hero.js'), outfits = [...heroSrc.matchAll(/(\w+): \{ o: '/g)].map(m => m[1]);
const specs = { ...Object.fromEntries(MM.FOLK_KINDS.map(k => [k, MM.ROSTER[k]])), guard: MM.GUARD_KIT };
assert.deepEqual(MM.FOLK_KINDS, ['brigand', 'cutthroat', 'chief'], 'every Redcap is a folk body');
for (const [k, S] of Object.entries(specs)) {
  assert.equal(S.model, 'folk', k); assert.ok(outfits.includes(S.look.armor), k + ' outfit ' + S.look.armor);
  assert.ok(MODELS[S.weapon], k + ' weapon ' + S.weapon); assert.ok(KINDS[S.kind], k + ' kind ' + S.kind); if (S.shield) assert.ok(MODELS[S.shield], k + ' shield');
  assert.ok(HEADGEAR[S.head], k + ' headgear ' + S.head);
}
assert.equal(MM.ROSTER.cutthroat.kind, 'crossbow', 'cutthroats shoot crossbows'); assert.ok(MM.ROSTER.brigand.shield, 'brigands block with a shield');
assert.equal(MM.ROSTER.chief.kind, 'two', 'Grimjaw swings a two-hander'); assert.ok(MM.ROSTER.chief.size * (MM.ROSTER.chief.w || 1) > 1.2, 'Grimjaw has the bigger frame');
assert.ok(!Object.values(MM.ROSTER).some(r => ['barbarian', 'rogue', 'knight'].includes(r.model)), 'no KayKit bodies left');

// ---------- every clip the enemy state machine plays exists for the folk rig
const actors = read('./actors.js'), atk = k => [...actors.match(new RegExp('\\n  ' + k + ': (\\[.*\\]),'))[1].matchAll(/clip: '([^']+)'/g)].map(m => m[1]);
const common = ['Idle', 'Idle_Combat', 'Walking_A', 'Running_A', 'Hit_A', 'Hit_B', 'Death_A', 'Death_B', 'Blocking', 'Block_Hit', 'Cheer', '2H_Melee_Idle'];
for (const k of MM.FOLK_KINDS) { const a = dressFolk(F, lib, specs[k], 3); for (const c of [...common, ...atk(k), ...(k === 'cutthroat' ? ['1H_Ranged_Aiming', '1H_Ranged_Shoot'] : [])]) assert.ok(a.action(c), k + ' clip ' + c); assert.ok(a.rig, k + ' holds its weapon'); a.dispose(); }

// ---------- the part merge: same skinned vertices (posed mid-swing), fewer draws
const draws = h => { let n = 0; h.root.traverse(o => { if ((o.isMesh || o.isLine) && (() => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; })()) n++; }); return n; };
// world-space skinned vertices, grouped by look (the merge concatenates each look's parts in traversal order)
function skinned(h) { h.root.updateMatrixWorld(true); const out = new Map(), v = new THREE.Vector3();
  h.model.traverse(o => { if (!o.isSkinnedMesh) return; for (let q = o; q; q = q.parent) if (!q.visible) return; o.skeleton.update(); const k = o === h.eyes ? 'eyes' : lookKey(o.material), l = out.get(k) || []; out.set(k, l); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); l.push(v.x, v.y, v.z); } });
  return out; }
for (const k of ['brigand', 'chief', 'guard']) {
  const raw = dressFolk(F, lib, { ...specs[k], merge: false }, 2), merged = dressFolk(F, lib, specs[k], 2);
  for (const h of [raw, merged]) { h.root.position.set(4, 1, -3); h.root.rotation.y = .7; h.play(atk(k === 'guard' ? 'brigand' : k)[0], { once: true }); h.mixer.update(.37); }
  const A = skinned(raw), B = skinned(merged); assert.deepEqual([...A.keys()].sort(), [...B.keys()].sort(), k + ' looks');
  let worst = 0; for (const [key, a] of A) { const b = B.get(key); assert.equal(a.length, b.length, k + ' vertex count'); for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i])); } assert.ok(worst < 1e-4, k + ' merged vertices moved ' + worst);
  const d0 = draws(raw), d1 = draws(merged); assert.ok(d1 <= 11 && d1 < d0 - 5, `${k} draws ${d0} -> ${d1}`);
  let skins = 0; merged.model.traverse(o => { if (o.isSkinnedMesh) skins++; }); assert.ok(skins <= 5, k + ' skinned meshes ' + skins);
  console.log(k, 'draws', d0, '->', d1, 'max vertex drift', worst.toExponential(1)); raw.dispose(); merged.dispose();
}
// town folk merge too (non-human features are plain meshes and stay)
{ const { Hero } = await import('./hero.js'); const N = MM.NPCS.find(n => n.look.race === 'stonefolk') || MM.NPCS[0], a = new Hero(F, N.look), d0 = draws(a); mergeFolkParts(a); assert.ok(draws(a) < d0, 'town folk merged'); a.dispose(); }

// ---------- headgear: one vertex-coloured mesh per kind, modest size, shared geometry
for (const id of Object.keys(HEADGEAR)) { const g = headGeo(id); assert.ok(g && g.attributes.color && g.attributes.normal, id); assert.ok(g.attributes.position.count < 4000, id + ' verts ' + g.attributes.position.count); assert.equal(headGeo(id), g, id + ' shared'); }
{ const a = dressFolk(F, lib, specs.brigand, 1), b = dressFolk(F, lib, specs.brigand, 2); assert.equal(a.headgear.geometry, b.headgear.geometry); assert.notEqual(a.headgear.material, b.headgear.material, 'own material: hit flash stays per foe'); assert.ok(a.mats.includes(a.headgear.material)); a.dispose(); b.dispose(); }

// ---------- files, credits, wiring
const gear = read('./vale-gear.js'), rt = read('./vale-mmo.js'), credits = read('./assets/CREDITS.md');
assert.ok(!/new THREE\.(Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light/.test(gear), 'no lights');
assert.ok(!/side: THREE\.DoubleSide|flatShading/.test(gear), 'headgear stays on existing program shapes');
for (const f of ['kk_barbarian.glb', 'kk_rogue.glb', 'kk_knight.glb', 'LICENSE-kaykit-adventurers.txt']) { assert.ok(!existsSync(new URL('./assets/models/dawnmere/' + f, import.meta.url)), f + ' removed'); assert.ok(!rt.includes(f.replace('.glb', ''))); }
assert.ok(!/KKActor|loadKayKit/.test(rt + read('./actors.js')), 'KayKit body code removed');
assert.match(rt, /if \(Site\.kinds\.some\(k => MM\.FOLK_KINDS\.includes\(k\)\) && !S\.warm\) continue;/, 'folk foes spawn only after the warmup');
assert.match(rt, /MM\.FOLK_KINDS\.map\(k => G\.mmActor\(k\)\)/, 'warmup builds every folk foe');
assert.match(credits, /vale-gear\.js/); assert.ok(!/kk_barbarian/.test(credits));
assert.match(read('./game.js'), /G\.arsenal\.make\(rig && rig\.kindId === 'crossbow' \? 'bolt' : 'arrow'\)/, 'cutthroats loose bolts');
console.log('vale-gear ok');
