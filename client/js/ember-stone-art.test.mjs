import test from 'node:test';
import assert from 'node:assert/strict';
import {emberStoneEnabled,emberStoneBytes,emberStonePixel,paintEmberStoneLegacy,EMBER_STONE_SIZE,emberStoneDaylightMix,applyEmberStoneDaylight} from './ember-stone-art.mjs';
test('default masonry with explicit rollback',()=>{
 assert.equal(emberStoneEnabled(new URLSearchParams()),true);
 assert.equal(emberStoneEnabled(new URLSearchParams('emberstone=0')),false);
});
test('opaque deterministic 256px repeatable original mineral tile',()=>{
 const b=emberStoneBytes();assert.equal(EMBER_STONE_SIZE,256);assert.equal(b.length,256*256*4);
 assert.deepEqual(b,emberStoneBytes());assert.ok(b.every((v,i)=>i%4!==3||v===255));
 for(const y of [0,15,63,64,125,191,255])for(const x of [0,34,63,64,127,128,255]){
  assert.deepEqual(emberStonePixel(x,y),emberStonePixel(x+256,y-256));
 }
});
test('real staggered coursing: mortar every 64px, alternate half bond, restrained mineral range',()=>{
 const p=(x,y)=>emberStonePixel(x,y)[0];
 assert.ok(p(0,30)<90&&p(128,30)<90&&p(64,30)>110);
 assert.ok(p(64,94)<90&&p(192,94)<90&&p(128,94)>110);
 for(let y=0;y<256;y+=64)assert.ok(p(32,y)<90);
 for(const x of [16,32,84,115,160,216])assert.ok(p(x,18)>=105&&p(x,18)<=170);
});
test('legacy painter exact fill sequence and RNG consumption',()=>{
 const calls=[],g={fillStyle:'',fillRect(x,y,w,h){calls.push([this.fillStyle,x,y,w,h]);}};let reads=0;
 paintEmberStoneLegacy(g,256,256,()=>{reads++;return .5;});
 assert.equal(reads,16);assert.equal(calls.length,17);
 assert.deepEqual(calls[0],['#17130f',0,0,256,256]);
 assert.deepEqual(calls[1],['rgb(67,61,56)',3,3,58,58]);
 assert.deepEqual(calls[5],['rgb(67,61,56)',35,67,58,58]);
});

test('local correction is zero at night, bounded and rain-attenuated',()=>{
 assert.equal(emberStoneDaylightMix(.08,0),0);
 assert.equal(emberStoneDaylightMix(.8,0),.72);
 assert.ok(emberStoneDaylightMix(.8,.6)<.72);
 assert.equal(applyEmberStoneDaylight({},{}),false);
 const m={userData:{}},U={day:{value:.8},storm:{value:0}};
 assert.equal(applyEmberStoneDaylight(m,U),true);
 const shader={uniforms:{},fragmentShader:'#include <common>\n#include <opaque_fragment>'};
 m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcEmberStoneDay,U.day);
 assert.equal(shader.uniforms.bcEmberStoneStorm,U.storm);
 assert.match(shader.fragmentShader,/outgoingLight=mix/);
 assert.equal(shader.uniforms.bcEmberStoneGrade.value,1);
});
