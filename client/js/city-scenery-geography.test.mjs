import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {districtParkCenters,monorailWaypoints,closedCurveRadialBound,preEstateSceneryEnvelopes,PARK_SCATTER_RADIUS,PARK_TREE_COLLIDER,MONORAIL_PYLON_COLLIDER} from './city-scenery-geography.mjs';
import {CORE,RING} from './city-layout-core.mjs';

test('shared authored geometry exactly preserves prior park and monorail renderer positions',()=>{
 const names=CORE.filter((_,i)=>i!==2),by=new Map(names.map((name,i)=>[name,{ang:i/names.length*Math.PI*2-Math.PI/2}]));
 const old=[];CORE.filter(c=>by.get(c)).forEach((c,i,arr)=>{const a=by.get(c).ang+Math.PI/arr.length;old.push(new THREE.Vector3(Math.cos(a)*RING,0,Math.sin(a)*RING));});
 for(let i=0;i<6;i++){const a=i/6*6.283+.3;old.push(new THREE.Vector3(Math.cos(a)*103,0,Math.sin(a)*103));}
 const oldPts=[];for(let i=0;i<64;i++){const a=i/64*6.283;oldPts.push(new THREE.Vector3(Math.cos(a)*96,26+Math.sin(a*3)*3,Math.sin(a)*96));}
 const plain=({x,y,z})=>({x,y,z});
 assert.deepEqual(districtParkCenters(CORE,name=>by.get(name),RING),old.map(plain));
 assert.deepEqual(monorailWaypoints(),oldPts.map(plain));assert.equal(PARK_SCATTER_RADIUS,20);assert.equal(PARK_TREE_COLLIDER,.4);assert.equal(MONORAIL_PYLON_COLLIDER,.7);
});

test('closed Catmull-Rom control-hull bound covers whole authored loop and pylon retries',()=>{
 const points=monorailWaypoints(),bound=closedCurveRadialBound(points),curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p.x,p.y,p.z)),true);
 assert.ok(bound>96&&bound<97);
 let max=0;for(let k=0;k<=32768;k++){const p=curve.getPoint(k/32768);max=Math.max(max,Math.hypot(p.x,p.z));}
 assert.ok(max<=bound,'full-curve diagnostic sampling corroborates analytic bound');
 for(let i=0;i<32;i++)for(let k=0;k<16;k++){
  const p=curve.getPoint(k===0?i/32:((i+(k%2?1:-1)*Math.ceil(k/2)*.06)/32+1)%1);
  assert.ok(Math.hypot(p.x,p.z)+MONORAIL_PYLON_COLLIDER<=bound+MONORAIL_PYLON_COLLIDER+1e-6);
 }
 assert.equal(closedCurveRadialBound([{x:0,y:0,z:0}]),null);
});

test('random scatter envelopes contain full trunk footprint and carry near-hub clearance safely',()=>{
 const core=['BURN'],by=()=>({ang:0}),hub={pos:{x:175,z:0},distR:40};
 const env=preEstateSceneryEnvelopes({core,by,ring:RING,hub});
 assert.equal(env.length,8);assert.ok(env.find(c=>c.kind==='monorail').searchR>env.find(c=>c.kind==='monorail').r);
 for(const c of env.filter(c=>c.kind==='park')){
  assert.ok(c.r>PARK_SCATTER_RADIUS+PARK_TREE_COLLIDER);for(let i=0;i<128;i++){
   const a=i/128*Math.PI*2,x=c.x+Math.cos(a)*PARK_SCATTER_RADIUS,z=c.z+Math.sin(a)*PARK_SCATTER_RADIUS;
   assert.ok(Math.hypot(x-c.x,z-c.z)+PARK_TREE_COLLIDER<=c.r);
   const actualNear=Math.hypot(x-hub.pos.x,z-hub.pos.z)<hub.distR*2.2,envNear=Math.hypot(c.x-hub.pos.x,c.z-hub.pos.z)<hub.distR*2.2;
   assert.ok(Math.hypot(x-c.x,z-c.z)+PARK_TREE_COLLIDER+(actualNear?22:8)<=c.searchR+(envNear?22:8));
  }
 }
 assert.equal(preEstateSceneryEnvelopes({core,by,ring:RING,hub:null}),null);
});
