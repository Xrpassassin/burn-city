import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {createCityJetpackVisual,createJetSmokeMaterial} from './city-jetpack-visual.mjs';
test('physical jetpack and stable independent two-layer plumes remain separate',()=>{
 const {pack,jetFlames,update}=createCityJetpackVisual(THREE);
 assert.equal(pack.visible,false);assert.equal(jetFlames.length,2);
 const shell=pack.getObjectByName('city-jetpack-shell');const parts=shell.children.slice();
 const meshes=jetFlames.flatMap(g=>g.children);
 assert.equal(new Set(meshes.map(m=>m.geometry)).size,2);
 assert.equal(new Set(meshes.map(m=>m.material)).size,2);
 let tri=0;pack.traverse(o=>{assert.ok(!o.isLight);if(o.isMesh)tri+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});
 assert.ok(tri<2400);
 assert.ok(jetFlames.every(f=>!f.visible&&f.children.length===2));
 assert.ok(meshes.every(m=>m.material.transparent&&!m.material.depthWrite&&m.material.forceSinglePass&&m.material.isShaderMaterial));
 update(true,true,.03);assert.ok(jetFlames.every(f=>f.visible&&f.scale.y>1));assert.deepEqual(shell.children,parts);
 update(true,false,.03);assert.ok(jetFlames.every(f=>f.visible&&f.scale.y<1));
 update(false,false,.03);assert.ok(jetFlames.every(f=>!f.visible&&f.scale.y===1));
});

test('existing smoke point sprites have a soft transparent edge',()=>{
 const mat=createJetSmokeMaterial(THREE),{data,width,height}=mat.map.image;
 assert.equal(width,16);assert.equal(height,16);assert.equal(data[3],0);
 assert.ok(data[(8*16+8)*4+3]>200);assert.ok(mat.opacity<.55&&mat.size<.45);
 assert.equal(mat.depthWrite,false);
});

test('fitted angular casing retains existing nozzle and plume anchors and four shell batches',()=>{
 const {pack,jetFlames}=createCityJetpackVisual(THREE);
 const shell=pack.getObjectByName('city-jetpack-shell');
 assert.equal(new Set(shell.children.map(m=>m.material)).size,4);
 assert.ok(shell.children.every(m=>Object.keys(m.geometry.attributes).join(',')==='position,normal,uv'));
 assert.ok(shell.children.filter(m=>m.geometry.type==='ExtrudeGeometry').length>=9);
 const bounds=new THREE.Box3().setFromObject(shell);
 assert.ok(bounds.min.x>=-.21&&bounds.max.x<=.21&&bounds.min.y>=1&&bounds.max.y<=1.53&&bounds.min.z>=.19&&bounds.max.z<=.405);
 assert.deepEqual(jetFlames.map(f=>f.position.toArray()),[[-.125,.999,.31],[.125,.999,.31]]);
 for(const f of jetFlames){
  const nozzle=shell.children.find(m=>m.position.x===f.position.x&&m.position.y===1.01&&m.position.z===f.position.z);
  assert.ok(nozzle,'dark nozzle exit stays aligned with plume');
 }
 const triangles=shell.children.reduce((n,m)=>n+(m.geometry.index?.count||m.geometry.attributes.position.count)/3,0);
 assert.ok(triangles<=650,'casing geometry is bounded separately from the existing plume geometry');
});
