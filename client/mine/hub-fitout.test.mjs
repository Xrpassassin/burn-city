import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {Mine,HUB,CELL,lookDirection,MATERIALS} from './core.mjs';
import {hubFitParts,installHubFit,HUB_FLOOR,HUB_ROOF} from './hub-fitout.mjs';
const parts=Object.values(hubFitParts()).flat(),boxes=parts.map(({x,y,z,w,h,d})=>({min:[x-w/2,y-h/2,z-d/2],max:[x+w/2,y+h/2,z+d/2]}));
assert.equal(HUB_ROOF,-.75);assert.equal(HUB_FLOOR,-3.75);assert.ok(parts.length*12<=1000);
for(const b of boxes){
 assert.ok(b.min[0]>=-2.1&&b.max[0]<=2.1&&b.min[2]>=-2.1&&b.max[2]<=2.1);
 assert.ok(b.min[1]>=HUB_ROOF-.23&&b.max[1]<=HUB_ROOF+1e-9 || b.min[1]>=HUB_FLOOR-1e-9&&b.max[1]<=HUB_FLOOR+.12,JSON.stringify(b));
}
// Exact AABB intersection: no visual trim in front of any sampled mineable
// wall face from any head/feet-clear hub cell, including oblique views.
function distance(o,d,b){let lo=0,hi=Infinity;for(let k=0;k<3;k++){
 if(Math.abs(d[k])<1e-9){if(o[k]<b.min[k]||o[k]>b.max[k])return Infinity;continue;}
 let a=(b.min[k]-o[k])/d[k],z=(b.max[k]-o[k])/d[k];if(a>z)[a,z]=[z,a];lo=Math.max(lo,a);hi=Math.min(hi,z);if(lo>hi)return Infinity;
 }return lo;}
const mine=new Mine(),before=mine.snapshot();let samples=0,oreRays=0;
for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){
 mine.setWorld(x*CELL,z*CELL,HUB.d);assert.ok(mine.clear(mine.pos));const o=mine.eye();
 for(let a=0;a<144;a++)for(let p=-18;p<=18;p++){
  const d=lookDirection(a*Math.PI/72,p*1.38/18),hit=mine.target(d);samples++;
  if(!hit||MATERIALS[hit.material].tier===99)continue;oreRays++;
  for(const b of boxes)assert.ok(distance(o,d,b)>=hit.dist-1e-7,JSON.stringify({pos:mine.pos,d,hit,b}));
 }
}
mine.setWorld(0,0,HUB.d);assert.deepEqual(mine.snapshot(),before);
const scene=new THREE.Scene(),fit=installHubFit(THREE,scene),root=scene.getObjectByName('mine-safe-hub-fitout');
assert.equal(root.children.length,3);assert.deepEqual(fit.read(),{drawBudget:3,instances:parts.length,triangles:parts.length*12});
assert.equal(root.children.reduce((n,m)=>n+m.count,0),parts.length);
assert.ok(root.children.every(m=>m.isInstancedMesh&&m.geometry===root.children[0].geometry&&!m.material.map&&!m.castShadow&&!m.receiveShadow));
assert.equal(scene.children.length,1);console.log('Hub fitout exact clearance',JSON.stringify({samples,mineable:oreRays,...fit.read()}));
