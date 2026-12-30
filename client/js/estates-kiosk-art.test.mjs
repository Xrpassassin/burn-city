import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {makeEstatesWelcomePavilion,makeEstatesOverlookTerrace,estatesKioskPavilionEnabled} from './estates-island-renderer.mjs';
const item={id:'welcome-kiosk',kind:'landmark',style:'kiosk',position:{x:0,y:.15,z:101},dimensions:{width:4.2,depth:2.8,height:2.8},material:'timber'};
test('deterministic merged original classical kiosk, same authored roof/sign and footprint envelope, low triangle count',()=>{
 const a=makeEstatesWelcomePavilion(THREE,item),b=makeEstatesWelcomePavilion(THREE,item);
 assert.equal(a.name,'welcome-kiosk-pavilion');assert.deepEqual(a.position.toArray(),[0,.15,101]);assert.equal(a.geometry.index.count/3,1172);assert.ok(a.geometry.index.count/3<1200);
 for(const k of ['position','normal','color'])assert.deepEqual(a.geometry.attributes[k].array,b.geometry.attributes[k].array);
 assert.deepEqual(a.geometry.index.array,b.geometry.index.array);
 const p=a.geometry.attributes.position;for(let i=0;i<p.count;i++)assert.ok(Math.abs(p.getX(i))<=2.425001&&Math.abs(p.getZ(i))<=1.725001&&p.getY(i)>=-.000001&&p.getY(i)<=3.395001);
 const bounds=a.geometry.boundingBox;assert.ok(Math.abs(bounds.min.x+2.425)<1e-6&&Math.abs(bounds.max.x-2.425)<1e-6&&Math.abs(bounds.min.y)<1e-6&&Math.abs(bounds.max.y-3.395)<1e-6);
 assert.ok(a.material.isMeshStandardMaterial&&a.material.vertexColors&&!a.material.transparent&&!a.material.map);assert.equal(a.material.emissive.getHex(),0);
 for(const o of [a,b]){o.geometry.dispose();o.material.dispose();}
 assert.throws(()=>makeEstatesWelcomePavilion(THREE,{...item,id:'public-market'}));
});
test('explicit local rollback, ordinary neutral Standard material with no grade hook or emission',()=>{
 assert.equal(estatesKioskPavilionEnabled(new URLSearchParams()),true);assert.equal(estatesKioskPavilionEnabled(new URLSearchParams('estatekiosk=0')),false);
 const m=makeEstatesWelcomePavilion(THREE,item).material,reference=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.04,envMapIntensity:1});
 assert.deepEqual(m.userData,{});assert.equal(m.emissive.getHex(),0);assert.equal(m.onBeforeCompile,reference.onBeforeCompile);assert.equal(m.customProgramCacheKey(),reference.customProgramCacheKey());assert.equal(m.envMapIntensity,1);
 const shader={fragmentShader:THREE.ShaderLib.physical.fragmentShader,uniforms:{}};m.onBeforeCompile(shader);assert.equal(shader.fragmentShader,THREE.ShaderLib.physical.fragmentShader);assert.deepEqual(shader.uniforms,{});m.dispose();reference.dispose();
});
test('already merged kiosk opts out of actual startup batch that otherwise combines equal-key overlook and local grade',()=>{
 const U={day:{value:.85},storm:{value:0}},a=makeEstatesWelcomePavilion(THREE,item,U),b=makeEstatesOverlookTerrace(THREE,{id:'lake-overlook',style:'overlook',position:{x:75,y:.18,z:94},dimensions:{width:9,depth:6,height:.25}},U);
 const key=m=>[m.type,m.color?.getHex(),m.emissive?.getHex(),m.emissiveIntensity,m.metalness,m.roughness,m.opacity,m.transparent,m.blending,m.side,m.depthWrite,m.vertexColors,m.map?.uuid,m.wireframe,m.fog].join('|');
 assert.equal(key(a.material),key(b.material));assert.deepEqual(Object.keys(a.geometry.attributes),Object.keys(b.geometry.attributes));assert.equal(a.userData.noBatch,1);assert.ok(!b.userData.noBatch);assert.equal(a.material.userData.pocketCourtGrade,undefined);assert.ok(b.material.userData.pocketCourtGrade);
 for(const o of [a,b]){o.geometry.dispose();o.material.dispose();}
});
