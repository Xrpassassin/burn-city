// node client/space/polish2.test.mjs — space visual polish pass 2 (polish2.mjs): kill switches, program/light rules, wiring.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { polish2Config, P2_ITEMS, labelSide, WEAR_FS_MAP, WEAR_FS_DECL } from './polish2.mjs';

const here = dirname(fileURLToPath(import.meta.url)), client = join(here, '..');
const src = f => readFileSync(join(client, f), 'utf8');
const p2 = src('space/polish2.mjs'), roam = src('js/space-roam.mjs'), globe = src('js/memes-planet-globe.mjs'), ships = src('space/space-ship-models.mjs'),
  gof = src('space/gof.mjs'), ui = src('space/gof-ui.mjs'), hangar = src('space/gof-hangar.mjs'), sw = src('sw.js'), cs = src('js/city-space.mjs');

// kill switches: all on by default, ?polish2=0 = all off, ?p2<item>=0 = that item only
const all = polish2Config('');
for (const k of P2_ITEMS) assert.equal(all[k], true, k);
const off = polish2Config('?polish2=0');
for (const k of P2_ITEMS) assert.equal(off[k], false, k);
for (const k of P2_ITEMS) { const c = polish2Config('?p2' + k + '=0'); for (const j of P2_ITEMS) assert.equal(c[j], j !== k, k + '→' + j); }

// every consumer keeps its old path behind its flag
assert.match(roam, /if \(P2\.sun\) \{/);
assert.match(roam, /sunHalo = add\(new THREE\.Sprite/, 'old two-sprite sun kept for ?p2sun=0');
assert.match(roam, /buildMemesGlobe\(planetB\.radius, low, P2\.planet \? \{ detail: true, sun: SUN \} : \{\}\)/);
assert.match(globe, /if \(opts\.detail\) return buildDetailGlobe/);
assert.match(globe, /customProgramCacheKey = \(\) => 'memes-globe-detail'/);
assert.match(cs, /buildMemesGlobe\(PLANET\.radius, true\)/, 'City globe keeps the original shader');
assert.match(ships, /customProgramCacheKey = \(\) => wear \? key \+ '-w' : key/);
assert.match(ships, /const wear = P2\.wear/);
assert.match(gof, /if \(P2\.cq && em\.on\)/);
assert.match(roam, /if \(P2\.cq && e\.on\)/);
assert.match(hangar, /if \(P2\.hangar\) bay = hangarBay\(lo\)/);
assert.match(ui, /polish2Css\(\)/);

// program rules: no lights / passes / render targets in the City-scene modules touched; shader text fixed per variant
for (const [n, s] of [['polish2', p2], ['globe', globe]]) {
  assert.doesNotMatch(s, /new THREE\.(Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light/, n + ': no lights');
  assert.doesNotMatch(s, /WebGLRenderTarget|ShaderPass|EffectComposer/, n + ': no passes');
}
assert.doesNotMatch(WEAR_FS_MAP + WEAR_FS_DECL, /\$\{/, 'wear shader text has no per-model values');
assert.match(WEAR_FS_DECL, /uniform float uShipWear;/);
// the hangar bay only touches its own preview renderer (lights were already there; the bay adds none)
const bay = hangar.slice(hangar.indexOf('function hangarBay'), hangar.indexOf('function down('));
assert.ok(bay.length > 200);
assert.doesNotMatch(bay, /Light\(/, 'bay adds no lights');
assert.match(bay, /pm\?\.dispose\(\)/, 'PMREM freed on close');
// #include lines on their own line inside the new globe shader
for (const m of globe.matchAll(/#include <[a-z_]+>/g)) { const line = globe.slice(globe.lastIndexOf('\n', m.index) + 1, m.index); assert.match(line, /^\s*$/, 'include on its own line'); }

// label placement: right when free, flips left when the right side hits the picker, hides text when boxed in
const pick = [{ l: 250, t: 80, r: 390, b: 130 }];
assert.equal(labelSide(100, 100, 120, 16, 390, 664, pick), 'r');
assert.equal(labelSide(200, 100, 120, 16, 390, 664, pick), 'l');
assert.equal(labelSide(300, 100, 120, 16, 390, 664, [{ l: 0, t: 80, r: 390, b: 130 }]), 'hide');
assert.equal(labelSide(360, 300, 120, 16, 390, 664, []), 'l', 'right screen edge flips');

// precache
assert.match(sw, /'space\/polish2\.mjs'/);
console.log('polish2 tests ok');
