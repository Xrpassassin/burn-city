// node client/space/space-fx.test.mjs — space visual polish pass (space-fx.mjs): kill switch, program rules, wiring.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spaceFxConfig, embers, engineGlowScale, PLANET_FX, ATMO_SHELL } from './space-fx.mjs';

const here = dirname(fileURLToPath(import.meta.url)), client = join(here, '..');
const src = f => readFileSync(join(client, f), 'utf8');
const fx = src('space/space-fx.mjs'), combat = src('space/space-combat.mjs'), roam = src('js/space-roam.mjs'), cs = src('js/city-space.mjs'), bst = src('js/burn-station.mjs'), sw = src('sw.js');

// kill switch + tier
assert.equal(spaceFxConfig('').on, true);
assert.equal(spaceFxConfig('?spacefx=0').on, false);
assert.equal(spaceFxConfig('?a=1&spacefx=1').on, true);
assert.equal(spaceFxConfig('', 'low').low, true);
assert.match(fx, /get\('spacefx'\) !== '0'/);

// every consumer keeps its old path behind the flag
assert.match(combat, /SPACE_FX_ON \? flashMaterial\(THREE\) : glow/);
assert.match(combat, /SPACE_FX_ON \? boltGeometry\(THREE, fxLow\) : new THREE\.BoxGeometry\(\.9, \.9, 22\)/);
assert.match(combat, /SPACE_FX_ON \? flashGeometry\(THREE, fxLow\) : new THREE\.IcosahedronGeometry\(1, 1\)/);
assert.match(roam, /FX \? new THREE\.InstancedMesh\(rockGeometry\(THREE, low\)/);
assert.match(roam, /: new THREE\.Mesh\(new THREE\.SphereGeometry\(EARTH\.radius \* 1\.012, 96, 64\), atmosphereMaterial\(\)\)\)/);
assert.match(roam, /\$\{FX \? PLANET_FX\.earth : ''\}/);
assert.match(roam, /\$\{FX \? PLANET_FX\.moon : ''\}/);
assert.match(cs, /SPACE_FX_ON \? engineGlowScale\(streakAmount\(fs\.space\.speed\)\) : 5 \+ 7 \* streakAmount\(fs\.space\.speed\)/);
assert.match(bst, /SPACE_FX_ON \? 'bstfill-fx' : 'bstfill'/);

// program rules: no lights, no render targets/passes, fixed program keys (never built from per-object values)
for (const bad of [/PointLight|SpotLight|DirectionalLight|new THREE\.\w*Light/, /WebGLRenderTarget|ShaderPass|EffectComposer/]) assert.doesNotMatch(fx, bad);
for (const m of fx.matchAll(/customProgramCacheKey = \(\) => ([^;]+);/g)) assert.match(m[1], /^'spacefx-[a-z]+-?'( \+ \(low \? 'lo' : 'hi'\))?$/, m[1]);
assert.equal([...fx.matchAll(/customProgramCacheKey/g)].length, 4);
// shader text only depends on tier (low) and the constant shell height, never on colours/sizes (uniforms)
assert.doesNotMatch(fx, /\$\{(?!low|ATMO_SHELL)[^}]*\}/);
// instanced shaders read instanceColor only under three's own define
assert.match(fx, /#ifdef USE_INSTANCING_COLOR\n vC=instanceColor;\n#endif/);
// #include lines start their own line (tip 23)
for (const line of fx.split('\n')) if (line.includes('#include')) assert.match(line, /^\s*#include <\w+>$/, line);
assert.ok(ATMO_SHELL > 1.02 && ATMO_SHELL < 1.08);
assert.ok(PLANET_FX.fpars.includes('pfxCell') && PLANET_FX.moon.includes('pfxCell'));

// space-combat warms the new materials with the group's compileAsync at load (not mid-fight)
assert.ok(combat.indexOf('flashMaterial(THREE)') < combat.indexOf('R.compileAsync(group, C, S)'));
assert.match(combat, /allies\.count = foes\.count = bolts\.count = flashes\.count = 1;/);

// embers: deterministic, bounded, outward unit directions
const a = embers(26, 7), b = embers(26, 7);
assert.deepEqual(a, b);
assert.equal(embers(26, 3, 3).length, 3);
for (const e of a) { assert.ok(Math.abs(Math.hypot(e.dx, e.dy, e.dz) - 1) < 1e-9); assert.ok(e.life > .8 && e.life < 1.7); assert.ok(e.size < 26 * .2 && e.speed > 0); }
assert.notDeepEqual(embers(26, 1), embers(26, 2));
assert.match(combat, /fxLow \? 3 : 5/);   // ≤ 5 embers per blast (3 on phones/low), shared 40-slot flash pool

// engine glow: smaller than the old 5 + 7·streak at every speed, grows with speed
for (const k of [0, .5, 1]) assert.ok(engineGlowScale(k) < 5 + 7 * k);
assert.ok(engineGlowScale(1) > engineGlowScale(0));

// precached (imported by city-space.mjs, which the City shell precaches)
assert.match(sw, /'space\/space-fx\.mjs'/);
console.log('space-fx ok');
