// Actual app declarations: verify default-on gate, default/legacy isolation and
// matching bridge/spiral coefficients without a renderer. Native WebGL and
// click-to-inspect tests separately verify the material and real pixels.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const src=readFileSync(new URL('../client/js/app.js',import.meta.url),'utf8');
// Comments can separate declarations; still require exactly one concrete
// declaration of every name in the actual app, and evaluate those definitions.
function actualDeclaration(name) {
 const matches=[...src.matchAll(new RegExp('^const '+name+'=[^;\\r\\n]+;','gm'))];
 assert.equal(matches.length,1,'actual app definition found exactly once: '+name);
 return matches[0][0];
}
const gate=actualDeclaration('GLASS_TUBES');
const coefficients=['RAIL_GLOW','RAIL_CORE_WHITE','RAIL_CORE_GRADIENT'].map(actualDeclaration).join('\n');
const glassMatches=[...src.matchAll(/^const GLASS_GLSL=[\s\S]*?\n\}`;/gm)];
assert.equal(glassMatches.length,1,'actual app shader definition found exactly once');
const glass=glassMatches[0][0];
assert.ok(gate&&coefficients&&glass,'actual app definitions found');
function config(search,planet=false,EMBER_RAIL=false){
 const Q=new URLSearchParams(search);
 return vm.runInNewContext(gate+'\n'+coefficients+'\n'+glass+'\n({GLASS_TUBES,RAIL_GLOW,RAIL_CORE_WHITE,RAIL_CORE_GRADIENT,GLASS_GLSL})',{Q,planet,EMBER_RAIL,EMBER_RAIL_CORE_WHITE:.35});
}
const base=config('?railglow=0'),preview=config('');assert.equal(config('?railglow=1').GLASS_GLSL,preview.GLASS_GLSL);
assert.equal(base.GLASS_TUBES,true);assert.equal(base.RAIL_GLOW,false);assert.equal(base.RAIL_CORE_WHITE,.22);assert.equal(base.RAIL_CORE_GRADIENT,.10);
assert.equal(preview.RAIL_GLOW,true);assert.equal(preview.RAIL_CORE_WHITE,.17);assert.equal(preview.RAIL_CORE_GRADIENT,.04);
assert.ok(preview.GLASS_GLSL.includes('vec3(.78,.93,1.),.10'));
assert.notEqual(preview.GLASS_GLSL,base.GLASS_GLSL);
for(const search of ['?railglow=0','?railglow=0&tubes=1']){
 const other=config(search);assert.equal(other.GLASS_TUBES,true);assert.equal(other.RAIL_GLOW,false);assert.equal(other.GLASS_GLSL,base.GLASS_GLSL);assert.equal(other.RAIL_CORE_WHITE,.22);assert.equal(other.RAIL_CORE_GRADIENT,.10);
}
// The core tint correction is limited to XRPL standard glass tubes. Explicit
// legacy tubes and non-XRPL planets retain their prior .55/.10 coefficients.
for(const search of ['?tubes=0','?railglow=1&tubes=0','?railglow=0&tubes=0']){
 const legacy=config(search);assert.equal(legacy.GLASS_TUBES,false);assert.equal(legacy.RAIL_GLOW,false);assert.equal(legacy.GLASS_GLSL,base.GLASS_GLSL);assert.equal(legacy.RAIL_CORE_WHITE,.55);assert.equal(legacy.RAIL_CORE_GRADIENT,.10);
}
for(const search of ['','?railglow=1','?railglow=0','?tubes=1']){
 const planet=config(search,true);assert.equal(planet.GLASS_TUBES,false);assert.equal(planet.RAIL_GLOW,false);assert.equal(planet.GLASS_GLSL,base.GLASS_GLSL);assert.equal(planet.RAIL_CORE_WHITE,.55);assert.equal(planet.RAIL_CORE_GRADIENT,.10);
}
for(const search of ['?railglow=0','?railglow=1&tubes=0']){
 const ember=config(search,false,true);assert.equal(ember.RAIL_GLOW,false);assert.equal(ember.GLASS_GLSL,base.GLASS_GLSL);assert.equal(ember.RAIL_CORE_WHITE,.35);assert.equal(ember.RAIL_CORE_GRADIENT,.04);
}
const emberGlow=config('?railglow=1',false,true);
assert.equal(emberGlow.RAIL_GLOW,true);assert.equal(emberGlow.RAIL_CORE_WHITE,.17);assert.equal(emberGlow.RAIL_CORE_GRADIENT,.04);assert.equal(emberGlow.GLASS_GLSL,preview.GLASS_GLSL);
assert.ok(src.includes('tc.copy(ac).lerp(WHITE_C,R.core?RAIL_CORE_WHITE-RAIL_CORE_GRADIENT*gradient:.06*gradient)'));
assert.ok(src.includes('b.core.material.color.copy(b.actCol).lerp(WHITE_C,RAIL_CORE_WHITE)'));
assert.ok(src.includes("if(GLASS_TUBES&&!RAIL_GLOW)u.searchParams.set('railglow','0')"));
console.log('Rail glow: default-on XRPL glass only, rollback and legacy isolated, bridge/spiral hue continuity passed');
