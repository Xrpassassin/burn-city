import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {streetBinEnabled,buildStreetBin,STREET_BIN_ENVELOPE} from './street-bin-art.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('only XRPL default art; explicit prior rollback and other chains unchanged',()=>{
 assert.equal(streetBinEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(streetBinEnabled(new URLSearchParams('streetbin=0'),'xrpl'),false);
 for(const city of ['solana','sui','ethereum','base'])assert.equal(streetBinEnabled(new URLSearchParams('streetbin=1'),city),false);
});
test('original radius and height, finite outward triangles and exact deterministic colors',()=>{
 const g=buildStreetBin(THREE),other=buildStreetBin(THREE),b=g.boundingBox,{radius,height}=STREET_BIN_ENVELOPE;
 for(const k of ['x','z']){near(b.min[k],-radius);near(b.max[k],radius);}
 near(b.min.y,0);near(b.max.y,height);
 const p=g.attributes.position,n=g.attributes.normal;
 assert.equal(p.count/3,312);
 for(const [k,a] of Object.entries(g.attributes)){assert.ok(a.array.every(Number.isFinite));assert.deepEqual(a.array,other.attributes[k].array);}
 for(let i=0;i<p.count;i+=3){
  const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2),normal=new THREE.Vector3().fromBufferAttribute(n,i);
  const winding=b.sub(a).cross(c.sub(a));assert.ok(winding.length()>1e-7&&winding.dot(normal)>0);near(normal.length(),1);
 }
 g.dispose();other.dispose();
});
test('mouth is actually open, liner faces inward and bottom is visible below the lip',()=>{
 const g=buildStreetBin(THREE),m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.FrontSide}));
 const ray=new THREE.Raycaster(new THREE.Vector3(0,2,0),new THREE.Vector3(0,-1,0));
 near(ray.intersectObject(m)[0].point.y,.72);
 ray.ray.origin.set(.275,2,0);near(ray.intersectObject(m)[0].point.y,.97);
 ray.ray.origin.set(0,.82,0);ray.ray.direction.set(1,0,0);
 assert.ok(ray.intersectObject(m)[0].point.x<.245,'inside liner faces inward');
 ray.ray.origin.set(1,.5,0);ray.ray.direction.set(-1,0,0);
 assert.ok(ray.intersectObject(m)[0].point.x>.26,'outer wall faces street');
 g.dispose();m.material.dispose();
});
