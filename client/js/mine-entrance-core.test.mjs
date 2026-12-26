import assert from 'node:assert/strict';
import {pickMineSite,connectedRoads,roadDistance,entranceDistance,mountainColliders,ROAD_HALF,canonicalMineSite,reserveMineSite,releaseMineReservations,validateMineSite} from './mine-entrance-core.mjs';
const ring=(x,z,r)=>({type:'ring',c:{x,z},r}),line=(ax,az,bx,bz)=>({type:'line',a:{x:ax,z:az},b:{x:bx,z:bz}});
const roads=[ring(0,0,62),line(62,0,170,0),ring(210,0,40),line(210,40,210,130),ring(210,170,40),ring(-210,170,40)];
assert.deepEqual([...connectedRoads(roads)],[0,1,2,3,4]);
const options={streets:roads,colliders:[{x:210,z:170,r:20,h:30}],props:{items:[[210,220,4]],lights:[]},isWet:(x,z)=>z>260};
const a=pickMineSite(options);assert.ok(a);assert.deepEqual(a,pickMineSite(options));
assert.ok(connectedRoads(roads).has(a.roadIndex));
assert.ok(Math.abs(roadDistance(a.walkStart,roads[a.roadIndex])-ROAD_HALF)<1e-8);
const solids=mountainColliders(a);assert.equal(solids.length,1);
for(const c of solids){assert.ok(roads.every(s=>roadDistance(c,s)>=c.r+ROAD_HALF));assert.ok(Number.isFinite(c.h)&&c.h>0);
 assert.equal(c.mineRock.heightAt(a.center.x,a.center.z),c.h);assert.equal(c.mineRock.heightAt(a.approach.x,a.approach.z),null);}
for(const c of a.path){assert.equal(c.h,0);assert.ok(roads.every(s=>roadDistance(c,s)>=ROAD_HALF+c.r));}
assert.ok(entranceDistance(a,{...a.approach,y:0})===0);
assert.equal(entranceDistance(a,{...a.approach,y:3}),Infinity);
assert.equal(entranceDistance(a,{...a.center,y:0}),Infinity);
assert.equal(entranceDistance(a,{...a.road,y:0}),Infinity);
assert.equal(pickMineSite({...options,isWet:()=>true}),null);
assert.equal(pickMineSite({...options,streets:[roads[5]]}),null);
assert.equal(pickMineSite({...options,colliders:[{x:0,z:0,r:600,h:3}]}),null);
console.log('mine entrance: deterministic connected road, blocked/wet fallback, approach reach, road-safe terrain footprint/reservations passed',JSON.stringify(a));

const west=roads.map(s=>s.type==='ring'?ring(-s.c.x,s.c.z,s.r):line(-s.a.x,s.a.z,-s.b.x,s.b.z));
const common={streets:west,colliders:[{x:-210,z:170,r:20,h:30,node:true}],launchpad:{x:124,z:0},lakeAngle:0,inLake:(x,z,r=0)=>x+r>100};
const canon=canonicalMineSite(common);assert.ok(canon);
const other={x:canon.center.x,z:canon.center.z,r:9,h:20};
assert.deepEqual(canon,canonicalMineSite({...common,colliders:[...common.colliders,other]}),'quality-dependent props are not eligible canonical inputs');
const cols=[...common.colliders],reservations=reserveMineSite(canon,cols);assert.ok(reservations.length>1&&reservations.every(o=>o.h===0));
assert.ok(canon.center.x+canon.radius<-20);
assert.ok(validateMineSite(canon,{streets:west,colliders:cols,reservations,isWet:common.inLake}));
cols.push(other);
assert.equal(validateMineSite(canon,{streets:west,colliders:cols,reservations,isWet:common.inLake}),false,'late physical conflict fails closed');
releaseMineReservations(cols,reservations);assert.deepEqual(cols,[...common.colliders,other]);
console.log('canonical cross-tier placement, nonphysical reservations and fail-closed late conflict passed');
