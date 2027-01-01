import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {streetTorchEnabled,buildStreetTorch,TORCH_PROFILE} from './street-torch-art.mjs';
test('original XRPL city adopts the torch, explicit rollback and other chains retain prior lamps',()=>{
 assert.equal(streetTorchEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(streetTorchEnabled(new URLSearchParams('embertorch=0'),'xrpl'),false);
 for(const city of ['solana','sui','ethereum',undefined])assert.equal(streetTorchEnabled(new URLSearchParams('embertorch=1'),city),false);
});
test('architectural shaft and recessed bronze bowl preserve flame seat, footprint, bounded tiers and finite winding',()=>{
 for(const low of [true,false]){
  const a=buildStreetTorch(THREE,low),b=buildStreetTorch(THREE,low);
  a.computeBoundingBox();
  assert.equal(a.index.count/3,low?272:340);
  assert.equal(a.attributes.position.count,low?162:198);
  assert.ok(a.index.count>0&&a.index.array.every(i=>i<a.attributes.position.count));
  assert.deepEqual(Object.keys(a.attributes).sort(),['color','normal','position']);
  assert.ok(a.boundingBox.max.x<=.340001&&a.boundingBox.min.x>=-.340001);
  assert.ok(a.boundingBox.max.z<=.340001&&a.boundingBox.min.z>=-.340001);
  assert.ok(Math.abs(a.boundingBox.min.y)<1e-6&&Math.abs(a.boundingBox.max.y-4.43)<1e-6);
  for(const k of Object.keys(a.attributes)){
   const x=a.attributes[k];
   assert.equal(x.count,a.attributes.position.count);
   assert.ok(x.array.every(Number.isFinite));
   assert.deepEqual(x.array,b.attributes[k].array);
  }
  const p=a.attributes.position,n=a.attributes.normal,v=new THREE.Vector3(),w=new THREE.Vector3(),u=new THREE.Vector3(),face=new THREE.Vector3(),norm=new THREE.Vector3();
  let nondegenerate=0;
  for(let i=0;i<a.index.count;i+=3){
   const j=a.index.getX(i),k=a.index.getX(i+1),l=a.index.getX(i+2);
   v.fromBufferAttribute(p,j);w.fromBufferAttribute(p,k).sub(v);u.fromBufferAttribute(p,l).sub(v);
   face.copy(w).cross(u);
   if(face.lengthSq()<1e-13)continue; // lathe poles collapse to a closed center
   norm.fromBufferAttribute(n,j);
   assert.ok(face.dot(norm)>=-1e-7,'outward-facing geometry');
   nondegenerate++;
  }
  assert.ok(nondegenerate>=a.index.count/3-2*(low?8:10));
  assert.deepEqual(a.index.array,b.index.array);
  const bytes=Object.values(a.attributes).reduce((n,v)=>n+v.array.byteLength,0)+a.index.array.byteLength;
  assert.ok(bytes<468*3*3*4,'less geometry memory than original 156 nonindexed triangles');
  a.dispose();b.dispose();
 }
 assert.deepEqual(TORCH_PROFILE.slice(-3).map(([r,y])=>[r,y]),[[.29,4.43],[.19,4.28],[0,4.24]],'recessed bowl below flame seat, not a flat orange lid');
});

test('existing civic palette remains visually distinct without changing geometry',()=>{
 const base=buildStreetTorch(THREE,true,false),art=buildStreetTorch(THREE,true,true);
 for(const k of ['position','normal'])assert.deepEqual(base.attributes[k].array,art.attributes[k].array);
 assert.deepEqual(base.index.array,art.index.array);
 assert.notDeepEqual(base.attributes.color.array,art.attributes.color.array);
 base.dispose();art.dispose();
});
