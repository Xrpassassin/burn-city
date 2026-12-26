import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildFightLayout} from './city-layout-core.mjs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import { beachCurveSamples, beachLakeFrame, buildBeachLayout, beachLayoutIdentity, beachLayoutAgreement, clearBeachPedestrianSegment } from './beach-layout-core.mjs';
import { buildBeachAccessRoute } from './beach-traffic-route.mjs';
const nodes=[{name:'XRP',pos:{x:0,y:0,z:0},distR:62,w:20},{name:'east',pos:{x:175,y:0,z:0},distR:36,w:17},{name:'west',pos:{x:-175,y:0,z:0},distR:36,w:17}];
// Real committed district fixture for algorithm tests only, NOT full actual city collider authority.
const raw=readFileSync(new URL('../data.js',import.meta.url),'utf8'),eco=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
const reference=buildFightLayout(eco).nodes.filter(n=>!n.promoted),angle=(6.5/8)*Math.PI*2-Math.PI/2;
const input={nodes:reference,avoid:[{x:Math.cos(angle)*124,z:Math.sin(angle)*124}],colliders:reference.map(n=>({x:n.pos.x,z:n.pos.z,r:n.w*1.05})),lakePref:.35};
const local=(l,x,z)=>({x:l.origin.x+l.side.x*x+l.dir.x*z,z:l.origin.z+l.side.z*x+l.dir.z*z});
test('centripetal road samples are bit-identical to bundled Three.js including endpoint extrapolation',()=>{
 for(let i=0;i<40;i++){
   const dir={x:Math.cos(i/7),z:Math.sin(i/7)},side={x:-dir.z,z:dir.x},junction={x:i*7,z:-i*11};
   const parking={x:junction.x+side.x*(i%2?-33:57)+dir.x*(i-20),z:junction.z+side.z*(i%2?-33:57)+dir.z*(i-20)};
   const p=buildBeachAccessRoute({dir,side,junction,parking});
   const expect=new THREE.CatmullRomCurve3(p.map(p=>new THREE.Vector3(p.x,.12,p.z)),false,'centripetal').getPoints(36).map(p=>({x:p.x,z:p.z}));
   assert.deepEqual(beachCurveSamples(p),expect);
 }
 assert.deepEqual(beachCurveSamples([],36),[]);assert.deepEqual(beachCurveSamples([{x:0,z:0},{x:1,z:1}],1e9),[]);
});
test('exact input identity rejects preference, real collision radius, avoid, geography and omitted source',()=>{
 assert.ok(beachLayoutIdentity(input));const clone=structuredClone(input);assert.equal(beachLayoutIdentity(clone),beachLayoutIdentity(input));assert.ok(beachLayoutAgreement(input,clone));
 for(const mutate of [v=>v.lakePref+=.001,v=>v.avoid[0].x+=.001,v=>v.nodes[0].pos.x+=.001,v=>v.colliders[0].r+=.001,v=>delete v.colliders,v=>v.colliders.push({x:0,z:0,r:NaN})]){
  const other=structuredClone(input);mutate(other);assert.equal(beachLayoutAgreement(input,other),null);
 }
 const reverse=structuredClone(input);reverse.colliders.reverse();assert.equal(beachLayoutIdentity(reverse),beachLayoutIdentity(input));
 const disconnected={...input,nodes,colliders:nodes.map(n=>({x:n.pos.x,z:n.pos.z,r:n.w*1.05}))};assert.equal(buildBeachLayout(disconnected).hwJoin,null);assert.equal(beachLayoutAgreement(disconnected,structuredClone(disconnected)),null,'legacy fallback is not a verified connection');
});
test('pedestrian side lanes reject water, road, unknown occupancy, occupied crossing and extreme coordinates',()=>{
 const l=buildBeachLayout(input);assert.ok(l.placementFound);assert.equal(l.route.length,37);
 for(const lane of [-1.15,0,1.15])assert.ok(clearBeachPedestrianSegment(l,input.colliders,[],local(l,lane,2.8),local(l,lane,24)));
 const from=local(l,0,2.8),to=local(l,0,24),at=local(l,0,12);
 assert.equal(clearBeachPedestrianSegment(l,input.colliders,undefined,from,to),false);
 assert.equal(clearBeachPedestrianSegment(l,input.colliders,[{...at,r:2}],from,to),false);
 assert.equal(clearBeachPedestrianSegment(l,input.colliders,[],from,l.lakeC),false);
 assert.equal(clearBeachPedestrianSegment(l,input.colliders,[],from,l.route[0]),false);
 assert.equal(clearBeachPedestrianSegment(l,input.colliders,[],from,{x:1e308,z:1e308}),false);
 assert.equal(clearBeachPedestrianSegment(l,input.colliders.concat({...at,r:3}),[],from,to),false);
});
test('renderer-free lake frame maintains exact preference and fallback center math',()=>{
 const f=beachLakeFrame(nodes,input.avoid,.35);assert.equal(f.best,.35);assert.equal(f.D,130);assert.equal(f.Wd,330);assert.equal(f.hub.name,'east');assert.ok(f.inside(f.lakeC.x,f.lakeC.z,f.lakeC));assert.equal(f.inside(f.cityEdge.x,f.cityEdge.z,f.lakeC),false);
});
