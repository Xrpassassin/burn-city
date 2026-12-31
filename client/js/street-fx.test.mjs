// node client/js/street-fx.test.mjs: street FX flags, kill switch, one shader string per tier, app.js wiring
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { streetFxConfig, streetFxChunks } from './street-fx.mjs';

const all = (o) => [o.road.vpars, o.road.vmain, o.road.fpars, o.road.fmain, o.base.fpars, o.base.fmain, o.water.fpars, o.water.fmain].join('');

// kill switch: every chunk empty, so the host shaders are byte-identical to before
for (const tier of ['low', 'medium', 'high']) assert.equal(all(streetFxChunks(tier, '?streetfx=0')), '', 'streetfx=0 leaves every host shader untouched (' + tier + ')');
assert.equal(streetFxConfig('?streetfx=0', 'high').shafts, false);

// defaults: every cue on; shafts only on desktop high tier
const hi = streetFxConfig('', 'high'), lo = streetFxConfig('', 'low'), md = streetFxConfig('', 'medium');
for (const k of ['wet', 'wear', 'fade', 'water']) { assert.ok(hi[k] && lo[k] && md[k], k + ' on by default'); }
assert.ok(hi.shafts && !md.shafts && !lo.shafts, 'light shafts are high tier only');

// per-cue flags
assert.equal(streetFxConfig('?sfxwet=0', 'high').wet, false);
assert.equal(streetFxConfig('?sfxshafts=0', 'high').shafts, false);
assert.equal(streetFxChunks('high', '?sfxwater=0').water.fmain, '', 'sfxwater=0 drops the river chunk');
assert.ok(!streetFxChunks('high', '?sfxwet=0').road.fpars.includes('pud='), 'sfxwet=0 drops the puddles');
assert.ok(!streetFxChunks('high', '?sfxwear=0').road.fpars.includes('oil'), 'sfxwear=0 drops the grime');

// one deterministic string per tier (no per-model constants), low tier is the cheap variant
const a = streetFxChunks('medium', ''), b = streetFxChunks('medium', '');
assert.equal(all(a), all(b));
const l = streetFxChunks('low', '');
assert.ok(all(l).length < all(a).length, 'low tier gets a shorter (cheaper) variant');
assert.ok(!l.road.fpars.includes('sunD)') && !l.water.fpars.includes('foam'), 'low tier skips sun glint and foam');
for (const t of ['low', 'medium', 'high']) {
  const s = all(streetFxChunks(t, ''));
  assert.ok(!s.includes('#include'), 'chunks carry no #include (those stay on their own lines in app.js)');
  assert.ok(!/gl_InstanceID/.test(s), 'no gl_InstanceID');
  assert.ok(!/\bU\.(wet|storm|day)\b|S\.fog/.test(s), 'chunks never touch weather state');
  // balanced braces/parens
  for (const [o, c] of [['{', '}'], ['(', ')']]) assert.equal(s.split(o).length, s.split(c).length, `balanced ${o}${c} (${t})`);
}

// app.js wiring: reads the market weather uniforms, never writes them; chunks spliced into roads, building bases, river
const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
assert.ok(app.includes("import {streetFxChunks,installStreetShafts} from './street-fx.mjs';"));
assert.ok(app.includes('const SFX=streetFxChunks(TIER,location.search);'));
for (const k of ['${SFX.road.vpars}', '${SFX.road.vmain}', '${SFX.road.fpars}', '${SFX.road.fmain}', '${SFX.base.fpars}', '${SFX.base.fmain}', '${SFX.water.fpars}', '${SFX.water.fmain}']) assert.equal(app.split(k).length, 2, k + ' spliced once');
assert.ok(app.includes('wet:U.wet,storm:U.storm,flash:U.flash,sunD:U.sunD}'), 'roads share the live weather uniform objects');
const fx = fs.readFileSync(new URL('./street-fx.mjs', import.meta.url), 'utf8');
assert.ok(!/U\.(wet|storm|day|flash)\.value\s*=[^=]/.test(fx) && !/S\.fog/.test(fx), 'street-fx never writes the weather');
assert.ok(/new ShaderPass\(new THREE\.ShaderMaterial/.test(fx), 'shaft pass uses a real ShaderMaterial');
assert.ok(/compileAsync/.test(fx), 'shaft program warmed at boot');
assert.ok(!/new THREE\.(Point|Spot|Directional)Light/.test(fx), 'no new lights');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
assert.ok(sw.includes("'js/street-fx.mjs'"), 'street-fx.mjs is in the offline shell');
console.log('street-fx ok');
