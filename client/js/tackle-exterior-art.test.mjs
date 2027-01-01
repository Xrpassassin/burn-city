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

import {tackleVillageEnabled,TACKLE_VILLAGE,villageStoneCell,villageExteriorFace,paintTackleSign} from './tackle-exterior-art.mjs';
test('village default, legacy rollback, only true outside faces; no fictitious aperture',()=>{
 const q=s=>new URLSearchParams(s);assert.ok(tackleVillageEnabled(q(''),'xrpl','tackle'));for(const s of ['tacklevillage=0','tacklefinish=0'])assert.equal(tackleVillageEnabled(q(s),'xrpl','tackle'),false);assert.equal(tackleVillageEnabled(q(''),'xrpl','coffee'),false);assert.equal(tackleVillageEnabled(q(''),'solana','tackle'),false);
 assert.ok(villageExteriorFace(4.5,2,0,1,0,0));assert.ok(villageExteriorFace(0,2,3.5,0,0,1));assert.ok(villageExteriorFace(0,2,-3.5,0,0,-1));assert.equal(villageExteriorFace(4.18,2,0,-1,0,0),false);assert.equal(villageExteriorFace(0,2,3.18,0,0,-1),false);assert.equal(villageExteriorFace(0,4.5,0,0,1,0),false);assert.equal(villageExteriorFace(1.21,2,3.3,-1,0,0),false);
 assert.equal(villageStoneCell(0,0).u,0);assert.equal(villageStoneCell(0,.301).u,.5);assert.equal(villageStoneCell(0,.601).u,0);assert.equal(TACKLE_VILLAGE.plinth,1.12);
});
test('art shader has independent rollback, original day/weather shader and no extra material map',()=>{
 const m={userData:{}},U={day:{value:.85},storm:{value:0}};assert.ok(applyTackleExterior(m,U,'wall',{village:true}));const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <opaque_fragment>'};m.onBeforeCompile(shader);assert.equal(shader.uniforms.bcTackleFinish.value,1);assert.equal(shader.uniforms.bcTackleVillage.value,1);assert.match(shader.fragmentShader,/bcTackleVillage>.5&&bcOutside/);assert.match(shader.fragmentShader,/stone.x\+=.5\*mod/);m.userData.tackleVillage.value=0;assert.equal(shader.uniforms.bcTackleVillage.value,0);assert.equal(shader.uniforms.bcTackleFinish.value,1);assert.equal(m.map,undefined);
});
test('one original sign canvas uses the same wording with English serif or exact original rollback',()=>{for(const village of [false,true]){const got=[],ctx={fillRect(){},strokeRect(){},fillText(text,x,y,w){got.push([text,this.font,x,y,w]);}};paintTackleSign(ctx,'TACKLE & BAIT',village);assert.deepEqual(got.map(g=>g[0]),['LAKESIDE OUTFITTERS','TACKLE & BAIT']);assert.equal(got.every(g=>g[1].includes(village?'Georgia':'system-ui')),true);}});

import {applyTackleVillagePanels} from './tackle-exterior-art.mjs';
test('solid front siding recolor only, original interior colors and daylight grade; independent rollback',()=>{const m={userData:{},vertexColors:true};const U={day:{value:.85},storm:{value:0}};assert.ok(applyTackleVillagePanels(m,U,true));const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <opaque_fragment>'};m.onBeforeCompile(shader);assert.match(shader.fragmentShader,/vVillagePanelP.z>3.50&&abs\(vVillagePanelP.x\)>1.25/);assert.match(shader.fragmentShader,/weight=villagePanel\?\.84:\.68/);assert.equal(shader.uniforms.bcVillagePanels.value,1);m.userData.tackleVillagePanels.value=0;assert.equal(shader.uniforms.bcVillagePanels.value,0);assert.equal(m.vertexColors,true);assert.equal(m.map,undefined);});

import {applyTackleVillageLanterns} from './tackle-exterior-art.mjs';
test('bounded two exterior existing lamp face settings, independent rollback and no new light',()=>{const m={userData:{},emissive:0xaa6317},U={day:{value:.85}};assert.ok(applyTackleVillageLanterns(m,U,true));const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <opaque_fragment>'};m.onBeforeCompile(shader);assert.match(shader.fragmentShader,/vVillageLampP.z>3.45&&abs\(vVillageLampP.x\)>1.25/);assert.match(shader.fragmentShader,/outgoingLight=mix\(iron,amber,glass\)/);assert.equal(shader.uniforms.bcVillageLanterns.value,1);m.userData.tackleVillageLanterns.value=0;assert.equal(shader.uniforms.bcVillageLanterns.value,0);assert.equal(m.emissive,0xaa6317);});
