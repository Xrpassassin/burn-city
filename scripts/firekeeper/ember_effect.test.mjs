import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../client/vendor/three/build/three.module.min.js';
import {emberBudget,emberFlicker,emberSeed,emberParticle,createFirekeeperEmbers} from '../../client/js/firekeeper-ember-effect.mjs';
test('sparse deterministic near budget and genuine far zero-draw rollback',()=>{
 assert.deepEqual(emberBudget(false,'near'),{sparks:18,wisps:4,vertices:90,triangles:24,draws:2});
 assert.deepEqual(emberBudget(true,'near'),{sparks:10,wisps:2,vertices:46,triangles:12,draws:2});
 assert.equal(emberBudget(true,'far').draws,0);
 for(let i=0;i<18;i++)for(let t=0;t<5;t+=.07){
  const a=emberParticle(i,t);assert.deepEqual(a,emberParticle(i,t));assert.ok(a.alpha>=0&&a.alpha<=.61&&a.dy>=0&&a.dy<=.215);assert.ok(Math.abs(a.angle)>=.68);
  assert.ok(emberFlicker(t)>.8&&emberFlicker(t)<1.2);
 }
});
test('actual bone-space emitter follows moving rig, old spark remains world born, cleanup restores exact material',()=>{
 const scene=new THREE.Scene(),root=new THREE.Group(),neck=new THREE.Bone();neck.name='neck';root.add(neck);scene.add(root);
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute([0,0,0,0,0,0,0,0,0,0,0,0],4));geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
 const base=new THREE.MeshStandardMaterial({emissiveMap:new THREE.Texture()});const mesh=new THREE.SkinnedMesh(geo,base);root.add(mesh);mesh.bind(new THREE.Skeleton([neck]));root.updateMatrixWorld(true);
 const far=createFirekeeperEmbers({THREE,scene,model:root,lod:'far'});assert.equal(far.measure().draws,0);assert.equal(mesh.material,base);
 const effect=createFirekeeperEmbers({THREE,scene,model:root,phone:true});effect.update(.05);
 const first=effect.measure();assert.equal(first.draws,2);assert.equal(first.vertices,46);assert.equal(scene.children.length,3);
 neck.position.x=.6;root.updateMatrixWorld(true);effect.update(.06);const second=effect.measure();assert.ok(second.neck[0]>.59&&second.firstWisp[0]-first.firstWisp[0]>.55);
 assert.ok(Math.abs(second.firstSpark[0]-first.firstSpark[0])<.05,'same existing spark remained in its birth world');
 effect.update(2.5);assert.ok(effect.measure().firstSpark[0]-first.firstSpark[0]>.55,'new spark emitted from actual moved neck');
 const fake={uniforms:{},fragmentShader:'#include <common>\n#include <emissivemap_fragment>'};mesh.material.onBeforeCompile(fake);assert.ok(fake.fragmentShader.includes('vEmissiveMapUv')&&fake.fragmentShader.includes('mix(1.0,uBurnedCollarFlicker,collar)'));
 effect.dispose();effect.dispose();assert.equal(scene.children.length,1);assert.equal(mesh.material,base);assert.equal(effect.measure().draws,0);
});
