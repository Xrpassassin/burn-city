import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {pocketCourtyardDaylightMix} from './street-prop-art.mjs';
import {buildEstatesIslandScene} from './estates-island-scene.mjs';
import {createEstatesIslandNavigation} from './estates-island-navigation.mjs';
import {estatesOverlookTerraceEnabled,estatesOverlookTerracePlan,makeEstatesOverlookTerrace,ESTATES_OVERLOOK_DAYLIGHT_GRADE} from './estates-island-renderer.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('../data/estate-catalog.json',import.meta.url)));
const manifest=buildEstatesIslandScene({catalog}),item=manifest.landmarks.find(x=>x.id==='lake-overlook'),nav=createEstatesIslandNavigation({manifest});
const within=(v,lo,hi)=>v>=lo-1e-8&&v<=hi+1e-8;
function outside(o){const {x,z,sx,sz}=o;return !within(x-sx/2,-4.5,4.5)||!within(x+sx/2,-4.5,4.5)||!within(z-sz/2,-3,3)||!within(z+sz/2,-3,3);}
test('same actual lake-overlook deck and blocked rail footprints; entrance stays clear',()=>{
 assert.equal(estatesOverlookTerraceEnabled(new URLSearchParams()),true);
 assert.equal(estatesOverlookTerraceEnabled(new URLSearchParams('estateoverlook=0')),false);
 assert.equal(manifest.lots.length,33);
 const {parts,top}=estatesOverlookTerracePlan(item);
 assert.equal(top,.405);assert.equal(parts.length,124);
 assert.deepEqual(parts,estatesOverlookTerracePlan(item).parts);
 assert.ok(parts.every(p=>!outside(p)));
 const upper=parts.filter(p=>!['deck-base','joint-bed','coping','paver'].includes(p.role));
 for(const o of upper){
   const side=Math.abs(Math.abs(o.x)-4.35)<1e-6&&o.sx<=.18+1e-8;
   const front=Math.abs(o.z-2.88)<1e-6&&o.sz<=.18+1e-8;
   // Side long rails stay in the same 0.18m-wide blocker strips; the
   // front rails remain in the existing 0.18m-deep full-width blocker.
   assert.ok(side||front,'outside established collision:'+JSON.stringify(o));
   assert.ok(o.y-o.sy/2>=top-1e-8&&o.y+o.sy/2<=1.455+1e-8);
   assert.equal(nav.isWalkable({x:75+o.x,y:0,z:94+o.z}),false);
 }
 const pavers=parts.filter(p=>p.role==='paver');
 assert.equal(pavers.length,54);
 for(const p of pavers){assert.ok(Math.abs(p.y+p.sy/2-top)<1e-8);assert.ok(p.sx>=.06);}
 for(const [i,a] of pavers.entries())for(const b of pavers.slice(i+1))assert.ok(!(Math.abs(a.x-b.x)<(a.sx+b.sx)/2-1e-8&&Math.abs(a.z-b.z)<(a.sz+b.sz)/2-1e-8));
 // Physically walk existing family property arrival -> terrace rear -> center.
 let pos=nav.propertyApproach('family-06');assert.deepEqual(pos,{x:79,y:0,z:58.3});
 for(const target of [{x:79,z:88.5},{x:75,z:88.5},{x:75,z:94}]){
  for(let i=0;i<1600&&Math.hypot(target.x-pos.x,target.z-pos.z)>.01;i++){
   const dx=target.x-pos.x,dz=target.z-pos.z,d=Math.hypot(dx,dz),step=Math.min(.25,d);
   const next=nav.move(pos,{x:dx/d*step,y:0,z:dz/d*step});pos=next.position;assert.ok(nav.isWalkable(pos));
   assert.ok(Math.hypot(target.x-pos.x,target.z-pos.z)<d+1e-8);
  }
  assert.ok(Math.hypot(target.x-pos.x,target.z-pos.z)<.02);
 }
 for(let x=74;x<=76;x+=.25)for(let z=87.5;z<=95.1;z+=.25)assert.ok(nav.isWalkable({x,y:0,z}),'native overshoot correction stays inside surveyed clear corridor');
 assert.equal(nav.isWalkable({x:75,y:0,z:96.88}),false);
 assert.equal(nav.isWalkable({x:79.35,y:0,z:94}),false);
});
test('one finite original geometry and material, no external maps, exact horizontal bounds',()=>{
 const m=makeEstatesOverlookTerrace(THREE,item),g=m.geometry;
 assert.equal(m.name,'lake-overlook-terrace');
 assert.ok(g.index.count/3<1600);assert.equal(g.index.count/3,1488);
 assert.equal(g.attributes.position.count,g.attributes.color.count);assert.equal(g.attributes.normal.count,g.attributes.color.count);
 for(const a of [g.attributes.position.array,g.attributes.normal.array,g.attributes.color.array])assert.ok(a.every(Number.isFinite));
 assert.ok(m.material.vertexColors&&!m.material.map);assert.equal(m.material.roughness,.86);
 assert.deepEqual(g.boundingBox.min.toArray().map(v=>Math.round(v*1e5)/1e5),[-4.5,-.025,-3]);
 assert.deepEqual(g.boundingBox.max.toArray().map(v=>Math.round(v*1e5)/1e5),[4.5,1.275,3]);
 m.geometry.dispose();m.material.dispose();
});

test('local matte daylight only: actual shared uniforms, bounded storm, exact zero at night; no emissive or extra map',()=>{
 const U={day:{value:.85},storm:{value:0}},mesh=makeEstatesOverlookTerrace(THREE,item,U),m=mesh.material,g=m.userData.pocketCourtGrade;
 assert.equal(g.value,ESTATES_OVERLOOK_DAYLIGHT_GRADE);assert.equal(g.value,.62);
 assert.equal(m.emissive.getHex(),0);assert.equal(m.map,null);assert.equal(m.roughness,.86);assert.equal(m.metalness,.04);assert.equal(m.envMapIntensity,1);
 const conversion=(day,storm)=>g.value*pocketCourtyardDaylightMix(day,storm);
 assert.equal(conversion(0,0),0);assert.equal(conversion(.12,1),0);
 assert.ok(conversion(.85,0)>.55&&conversion(.85,0)<.62);
 assert.ok(Math.abs(conversion(.85,1)/conversion(.85,0)-.35)<1e-8);
 const shader={uniforms:{},fragmentShader:'#include <common>\n#include <opaque_fragment>'};m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcCourtDaylight,U.day);assert.equal(shader.uniforms.bcCourtStorm,U.storm);assert.equal(shader.uniforms.bcCourtGrade,g);
 assert.match(shader.fragmentShader,/outgoingLight=mix\(outgoingLight,bcCourtDiffuse,bcCourtMix\)/);
 mesh.geometry.dispose();m.dispose();
});
