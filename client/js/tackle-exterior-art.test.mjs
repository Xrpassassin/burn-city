import test from 'node:test';
import assert from 'node:assert/strict';
import {TACKLE_EXTERIOR,tackleExteriorEnabled,tackleClapboardCell,tackleRoofSeam,tackleDaylightMix,applyTackleExterior} from './tackle-exterior-art.mjs';
test('exact public XRPL Tackle & Bait only; explicit rollback',()=>{
 const q=s=>new URLSearchParams(s);
 assert.equal(tackleExteriorEnabled(q(''),'xrpl','tackle'),true);
 assert.equal(tackleExteriorEnabled(q('tacklefinish=0'),'xrpl','tackle'),false);
 assert.equal(tackleExteriorEnabled(q(''),'solana','tackle'),false);
 assert.equal(tackleExteriorEnabled(q(''),'xrpl','mart'),false);
});
test('realistic 24cm clapboard courses with staggered butt joints, 65cm roof seams',()=>{
 assert.equal(tackleClapboardCell(0,0).u,0);
 assert.equal(tackleClapboardCell(0,.241).u,.5);
 assert.equal(tackleClapboardCell(0,-.001).u,.5);
 assert.equal(tackleClapboardCell(0,.481).u,0);
 assert.ok(Math.abs(tackleRoofSeam(.325)-.325)<1e-10);
 for(const x of [-1.3,-.65,0,.65,1.3])assert.ok(tackleRoofSeam(x)<1e-10);
 assert.equal(TACKLE_EXTERIOR.boardLength,2.6);
});
test('zero night correction, storm attenuated, only existing intended material shader',()=>{
 assert.equal(tackleDaylightMix(.08,0),0);assert.equal(tackleDaylightMix(.85,0),.68);assert.ok(tackleDaylightMix(.85,1)<.68);
 const m={userData:{},color:0x938467,emissive:0x30281c},U={day:{value:.85},storm:{value:0}};
 assert.equal(applyTackleExterior(m,U,'counter'),false);assert.equal(applyTackleExterior(m,{},'wall'),false);
 for(const role of ['wall','roof']){
  assert.equal(applyTackleExterior(m,U,role),true);
  const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <opaque_fragment>'};
  m.onBeforeCompile(shader);assert.equal(shader.uniforms.bcTackleDay,U.day);assert.equal(shader.uniforms.bcTackleFinish.value,1);
  assert.match(shader.vertexShader,/vBcTackleP=position/);
  assert.match(shader.fragmentShader,/if\(bcTackleFinish>.5\)/);
  assert.match(shader.fragmentShader,role==='wall'?/bcBoard.x\+=.5\*mod/:/bcPanel=vBcTackleP.x\/.65/);
  assert.equal(m.color,0x938467);assert.equal(m.emissive,0x30281c);assert.equal(m.map,undefined);
 }
});
