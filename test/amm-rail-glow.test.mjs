// Actual app declarations: verify opt-in gate, default/legacy isolation and
// matching bridge/spiral coefficients without a renderer. Native WebGL and
// click-to-inspect tests separately verify the material and real pixels.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const src=readFileSync(new URL('../client/js/app.js',import.meta.url),'utf8');
const gate=src.match(/const GLASS_TUBES=.*?;/)?.[0];
const coefficients=src.match(/const RAIL_GLOW=.*?;\nconst RAIL_CORE_WHITE=.*?;\nconst RAIL_CORE_GRADIENT=.*?;/)?.[0];
const glass=src.match(/const GLASS_GLSL=[\s\S]*?\n\}`;/)?.[0];
assert.ok(gate&&coefficients&&glass,'actual app definitions found');
function config(search,planet=false,EMBER_RAIL=false){
 const Q=new URLSearchParams(search);
 return vm.runInNewContext(gate+'\n'+coefficients+'\n'+glass+'\n({GLASS_TUBES,RAIL_GLOW,RAIL_CORE_WHITE,RAIL_CORE_GRADIENT,GLASS_GLSL})',{Q,planet,EMBER_RAIL,EMBER_RAIL_CORE_WHITE:.35});
}
const base=config(''),preview=config('?railglow=1');
assert.equal(base.RAIL_GLOW,false);assert.equal(base.RAIL_CORE_WHITE,.55);assert.equal(base.RAIL_CORE_GRADIENT,.10);
assert.equal(preview.RAIL_GLOW,true);assert.equal(preview.RAIL_CORE_WHITE,.17);assert.equal(preview.RAIL_CORE_GRADIENT,.04);
assert.ok(preview.GLASS_GLSL.includes('vec3(.78,.93,1.),.10'));
assert.notEqual(preview.GLASS_GLSL,base.GLASS_GLSL);
for(const search of ['?railglow=0','?railglow=true','?railglow=1&tubes=0']){
 const other=config(search);assert.equal(other.RAIL_GLOW,false);assert.equal(other.GLASS_GLSL,base.GLASS_GLSL);assert.equal(other.RAIL_CORE_WHITE,.55);
}
const planet=config('?railglow=1',true);
assert.equal(planet.RAIL_GLOW,false);assert.equal(planet.GLASS_GLSL,base.GLASS_GLSL);
const ember=config('?railglow=1&tubes=0',false,true);
assert.equal(ember.RAIL_GLOW,false);assert.equal(ember.RAIL_CORE_WHITE,.35);assert.equal(ember.RAIL_CORE_GRADIENT,.04);
assert.ok(src.includes('tc.copy(ac).lerp(WHITE_C,R.core?RAIL_CORE_WHITE-RAIL_CORE_GRADIENT*gradient:.06*gradient)'));
assert.ok(src.includes('b.core.material.color.copy(b.actCol).lerp(WHITE_C,RAIL_CORE_WHITE)'));
assert.ok(src.includes("if(RAIL_GLOW)u.searchParams.set('railglow','1')"));
console.log('Rail glow: opt-in XRPL glass only, rollback and legacy isolated, bridge/spiral hue continuity passed');
