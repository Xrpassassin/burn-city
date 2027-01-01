import test from 'node:test';
import assert from 'node:assert/strict';
import {STARLINE_FLOOR_PROFILE,starlineFloorEnabled,markStarlineFloor,starlineFloorCell,starlineFloorMix,starlineFloorMaterial} from './starline-floor-art.mjs';
test('existing platform improvement default on and rollback preserved',()=>{
 assert.equal(starlineFloorEnabled(new URLSearchParams()),true);
 assert.equal(starlineFloorEnabled(new URLSearchParams('starlinefloor=0')),false);
});
test('only floor vertices are marked, position attributes untouched',()=>{
 const T={BufferAttribute:class{constructor(array,itemSize){Object.assign(this,{array,itemSize});}}};
 const make=()=>({attributes:{position:{count:24}},setAttribute(k,v){this.attributes[k]=v;}});
 const floor=make(),pillar=make(),before=floor.attributes.position;
 assert.equal(markStarlineFloor(T,floor,true),floor);markStarlineFloor(T,pillar,false);
 assert.equal(floor.attributes.position,before);assert.deepEqual([...floor.attributes.bcStationFloor.array],Array(24).fill(1));
 assert.deepEqual([...pillar.attributes.bcStationFloor.array],Array(24).fill(0));
});
test('staggered 1.25 by .80m slabs, including negative local coordinates',()=>{
 assert.deepEqual(starlineFloorCell(.125,.08),{col:0,row:0,u:.1,v:.09999999999999999});
 const a=starlineFloorCell(0,.801),b=starlineFloorCell(0,-.001);
 assert.equal(a.u,.5);assert.equal(b.u,.5);assert.equal(b.row,-1);
 assert.equal(starlineFloorCell(0,1.601).u,0);
 assert.equal(STARLINE_FLOOR_PROFILE.mortar,.018);
});
test('weather correction bounded and no mutation of moving pod metal',()=>{
 const original={color:0x24384a,clone(){return {};}},U={day:{value:.85},storm:{value:0}};
 const candidate=starlineFloorMaterial(original,U);assert.notEqual(candidate,original);assert.equal(original.onBeforeCompile,undefined);
 assert.equal(starlineFloorMix(.10,0),0);assert.equal(starlineFloorMix(.85,0),.71);assert.ok(starlineFloorMix(.85,1)<.71);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <opaque_fragment>'};
 candidate.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcStationDay,U.day);assert.equal(shader.uniforms.bcStationStorm,U.storm);
 assert.match(shader.vertexShader,/vBcStationFloor=bcStationFloor/);
 assert.match(shader.fragmentShader,/metalnessFactor=mix\(metalnessFactor,.04,bcStoneFloor\)/);
 assert.match(shader.fragmentShader,/bcStoneDaylight=.*bcStoneFloor/);
 assert.equal(candidate.customProgramCacheKey(),'bc-starline-floor-granite-v1');
});
