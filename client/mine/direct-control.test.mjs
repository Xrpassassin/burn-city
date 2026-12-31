import assert from 'node:assert/strict';
import {BODY_RADIUS,CELL,Mine,HUB,RESET_MS,firstHit} from './core.mjs';
import {stickVector,walkDelta,lanternIntensity,mineBeamProfile,lockedLook,WALK_SPEED,WALK_FRAME_MAX} from './direct-control.mjs';
const m=new Mine(0),dir=[0,0,1],step=(x,z)=>m.walk(x,z,m.now+20);
assert.deepEqual(lockedLook(900,450,true),[0,0]);assert.ok(Math.hypot(...lockedLook(900,450))<=.20000000001);assert.deepEqual(lockedLook(20,10),[-.08,-.04]);
assert.equal(lanternIntensity(15,undefined),15);assert.equal(lanternIntensity(15,4),15);assert.ok(lanternIntensity(15,.8)<2&&lanternIntensity(15,.1)>0);
// Lamp budget is finite, fade follows continuous position, and close ore
// remains lit without the former near-wall glare. Classic uses old helper.
assert.deepEqual(mineBeamProfile(0,0,3,undefined),{ambient:.65,intensity:19});
assert.equal(mineBeamProfile(0,0,3,.8).intensity,lanternIntensity(19,.8));
assert.ok(mineBeamProfile(0,0,3,.1).intensity>0);
const hubEdge=mineBeamProfile(0,3.7,3,3),shaftStart=mineBeamProfile(0,3.8,3,3),deep=mineBeamProfile(0,4.5,5.25,3);
assert.ok(hubEdge.ambient>shaftStart.ambient&&hubEdge.ambient-shaftStart.ambient<.02);
assert.ok(deep.ambient===.38&&deep.ambient<shaftStart.ambient);
assert.equal(mineBeamProfile(3.8,0,3,3).ambient,shaftStart.ambient);
for(let d=3;d<10;d+=.01){const a=mineBeamProfile(0,4.5,d,2);assert.ok(a.ambient>=.38&&a.ambient<=.65&&a.intensity>0&&a.intensity<=19);}
assert.deepEqual(stickVector(0,0,50),[0,0]);assert.deepEqual(stickVector(0,-80,50),[0,1]);assert.ok(Math.hypot(...stickVector(80,80,50))<=1+1e-8);
assert.deepEqual(walkDelta(0,0,1,.05),[0,WALK_SPEED*.05]);assert.ok(Math.hypot(...walkDelta(0,1,1,20))<=WALK_SPEED*WALK_FRAME_MAX+1e-9);
assert.deepEqual(m.eye(),[0,-1.95,0]);assert.ok(step(.17,.2));assert.deepEqual(m.pos,HUB);assert.deepEqual(m.eye(),[.17,-1.95,.2]);assert.equal(m.target(dir).dist,firstHit((...p)=>m.cell(...p),m.eye(),dir).dist);
assert.ok(m.begin(dir,m.now));assert.ok(step(.1,0));assert.equal(m.pending,null,'moving invalidates exact extraction origin even within same cell');assert.equal(m.finish(dir,m.now+1000),null);
assert.equal(m.walk(100,0,m.now+1),false);assert.equal(m.walk(NaN,0,m.now+1),false);
m.surface();for(let i=0;i<40;i++)step(0,.24);assert.ok(m.world.z<=2.5*CELL-BODY_RADIUS+1e-8);assert.ok(m.world.z>3.2);assert.deepEqual(m.pos,{x:0,d:2,z:2});assert.ok(m.clearAt(m.world.x,m.pos.d,m.world.z));
while(step(0,.12)){}assert.ok(m.begin(dir,m.now));assert.equal(step(0,.12),false,'wall prevents movement');assert.ok(m.pending,'blocked motion does not cancel stationary strike');assert.ok(m.finish(dir,m.pending.finish));assert.equal(m.bag(),3);
// One cell head cleared is not an opening for the person. No diagonal corner tunnelling either.
for(let i=0;i<20;i++)step(0,.24);assert.equal(m.pos.z,2);for(let i=0;i<40;i++)step(.23,.23);assert.ok(m.world.x<=2.5*CELL-BODY_RADIUS+1e-8&&m.world.z<=2.5*CELL-BODY_RADIUS+1e-8);assert.ok(m.clearAt(m.world.x,2,m.world.z));
m.surface();for(let i=0;i<9;i++)step(0,.24);const foot=m.target([0,-.72,1]);assert.deepEqual([foot.x,foot.d,foot.z,foot.material],[0,2,3,'iron']);assert.ok(m.begin([0,-.72,1],m.now));assert.ok(m.finish([0,-.72,1],m.pending.finish));assert.equal(m.bag(),6);
for(let i=0;i<10;i++)step(0,.24);assert.equal(m.pos.z,3);assert.ok(m.world.z>3.75);assert.equal(m.sell(),0);
const before=m.snapshot();m.surface();assert.deepEqual(m.world,{x:0,z:0});assert.equal(m.bag(),before.bag);assert.equal(m.sell(),24);assert.ok(m.upgrade());assert.ok(step(.23,.19));assert.ok(m.advance(m.deadline));assert.deepEqual(m.world,{x:0,z:0});assert.equal(m.tier,1);
console.log('Direct movement/ray/collision, real dig, gate, safe return and upgrade pass.');
