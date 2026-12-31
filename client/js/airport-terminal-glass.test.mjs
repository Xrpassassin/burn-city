import test from 'node:test';
import assert from 'node:assert/strict';
import {TERMINAL_GLASS_PROFILE,airportTerminalGlassEnabled,airportTerminalGlassMask,terminalPaneCell,terminalFrameDaylight,terminalPaneDaylight,airportTerminalGlassMaterial} from './airport-terminal-glass.mjs';
import {airportTowerMaterial} from './airport-tower-art.mjs';
test('curtain wall XRPL-only default and independent rollback',()=>{
 assert.equal(airportTerminalGlassEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(airportTerminalGlassEnabled(new URLSearchParams('terminalglass=0'),'xrpl'),false);
 assert.equal(airportTerminalGlassEnabled(new URLSearchParams(),'solana'),false);
});
test('mask only the two actual facade boxes, not tower glass or jetways',()=>{
 const T={BufferAttribute:class{constructor(array,itemSize){Object.assign(this,{array,itemSize});}}};
 const make=n=>({attributes:{position:{count:n}},setAttribute(k,v){this.attributes[k]=v;}});
 const parts=[make(36),make(36),make(102),make(36),make(36)],positions=parts.map(p=>p.attributes.position);
 assert.equal(airportTerminalGlassMask(T,parts,parts.slice(0,2)),parts);
 for(let i=0;i<parts.length;i++){assert.equal(parts[i].attributes.position,positions[i]);assert.ok(parts[i].attributes.bcTerminalGlass.array.every(v=>v===Number(i<2)));}
});
test('real-size panels cover both faces with 80 bays and four 2m courses',()=>{
 assert.equal(terminalPaneCell(-112,2.5).col,0);assert.equal(terminalPaneCell(-112,2.5).row,0);
 assert.equal(terminalPaneCell(111.999,10.499).col,79);assert.equal(terminalPaneCell(111.999,10.499).row,3);
 assert.ok(Math.abs(terminalPaneCell(-110.6,3.5).u-.5)<1e-10);assert.equal(terminalPaneCell(-110.6,3.5).v,.5);
 assert.ok(TERMINAL_GLASS_PROFILE.mullionHalfWidth<.1);
 assert.equal(terminalPaneDaylight(.10,0),0);assert.equal(terminalPaneDaylight(.85,0),.62);assert.ok(terminalPaneDaylight(.85,1)<.62);
 assert.equal(terminalFrameDaylight(.10,0),0);assert.equal(terminalFrameDaylight(.85,0),.68);assert.ok(terminalFrameDaylight(.85,1)<.68);
});
test('composes existing tower grade and leaves fallback material unchanged',()=>{
 const base={clone(){return {userData:{},clone:this.clone,customProgramCacheKey:this.customProgramCacheKey};},customProgramCacheKey(){return 'legacy';}};
 const U={day:{value:.85},storm:{value:0}};
 const tower=airportTowerMaterial(base,U),terminal=airportTerminalGlassMaterial(tower,U);
 assert.notEqual(terminal,tower);assert.equal(base.onBeforeCompile,undefined);
 assert.match(terminal.customProgramCacheKey(),/bc-airport-tower-daylight-v1/);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>\n#include <opaque_fragment>'};
 terminal.onBeforeCompile(shader);assert.equal(shader.uniforms.bcAtcDay,U.day);assert.equal(shader.uniforms.bcTerminalDay,U.day);assert.equal(shader.uniforms.bcTerminalPaneGrade.value,1);
 assert.match(shader.vertexShader,/vBcAtcGrade=bcAtcGrade/);assert.match(shader.vertexShader,/vBcTerminalGlass=bcTerminalGlass/);
 assert.match(shader.fragmentShader,/if\(vBcAtcGrade>.5\)/);assert.match(shader.fragmentShader,/if\(vBcTerminalGlass>.5\)/);
 assert.match(shader.fragmentShader,/bcPaneTone=bcPaneLum/);
 assert.match(shader.fragmentShader,/diffuseColor.a=mix\(diffuseColor.a,.96,bcTerminalFrame\)/);
});
