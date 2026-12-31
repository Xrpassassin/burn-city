import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {streetHydrantEnabled,buildStreetHydrant,HYDRANT_ENVELOPE} from './street-hydrant-art.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('XRPL default with explicit legacy rollback; other cities untouched',()=>{
 assert.equal(streetHydrantEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(streetHydrantEnabled(new URLSearchParams('streethydrant=0'),'xrpl'),false);
 for(const city of ['solana','sui','ethereum','base'])assert.equal(streetHydrantEnabled(new URLSearchParams('streethydrant=1'),city),false);
});
test('deterministic bounded silhouette and finite outward-wound nondegenerate triangles',()=>{
 const g=buildStreetHydrant(THREE),other=buildStreetHydrant(THREE),b=g.boundingBox,{radius,height}=HYDRANT_ENVELOPE;
 const p=g.attributes.position,n=g.attributes.normal;
 assert.equal(p.count/3,504); near(b.min.y,.025);near(b.max.y,height);
 for(let i=0;i<p.count;i++){
  assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=radius+1e-6,'inside existing collider radius');
 }
 for(const [k,a] of Object.entries(g.attributes)){
  assert.ok(a.array.every(Number.isFinite));assert.deepEqual(a.array,other.attributes[k].array);
 }
 for(let i=0;i<p.count;i+=3){
  const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2),normal=new THREE.Vector3().fromBufferAttribute(n,i);
  const cross=b.sub(a).cross(c.sub(a));assert.ok(cross.length()>1e-7&&cross.dot(normal)>0);near(normal.length(),1);
 }
 g.dispose();other.dispose();
});
test('bonnet, two side caps, front pumper caps are actual visible outward surfaces',()=>{
 const m=new THREE.Mesh(buildStreetHydrant(THREE),new THREE.MeshBasicMaterial({side:THREE.FrontSide}));
 for(const [origin,direction,coordinate,expected] of [
  [[0,2,0],[0,-1,0],'y',.82],[[1,.408,0],[-1,0,0],'x',.216],
  [[-1,.408,0],[1,0,0],'x',-.216],[[0,.347,1],[0,0,-1],'z',.217],
  [[0,.25,-1],[0,0,1],'z',-.1483]
 ]){
  const ray=new THREE.Raycaster(new THREE.Vector3(...origin),new THREE.Vector3(...direction));
  const hit=ray.intersectObject(m)[0];assert.ok(hit);if(expected===-.1483)assert.ok(Math.abs(hit.point[coordinate]-expected)<.004);else near(hit.point[coordinate],expected);
 }
 m.geometry.dispose();m.material.dispose();
});
