import test from 'node:test';
import assert from 'node:assert/strict';
import {FINISH,laneX} from './chicken-run-core.mjs';
import {ovalPose,findChickenWaterfront,cargoElevation,approachLength,approachY,DECK_WORLD_Y} from './chicken-run-oval-layout.mjs';

test('the 140 m centerline is a closed stadium lap with continuous position and tangent',()=>{
 const first=ovalPose(0),last=ovalPose(FINISH);
 assert.deepEqual(first,last);
 assert(first.x<0,'start is beside the landward stands');
 let length=0,p=first;
 for(let m=.1;m<=FINISH+.0001;m+=.1){
  const q=ovalPose(m),delta=Math.hypot(q.x-p.x,q.z-p.z);
  assert(delta>.09&&delta<.11);
  assert(Math.abs(Math.hypot(q.dx,q.dz)-1)<.0001);
  assert(p.dx*q.dx+p.dz*q.dz>.99,'no 90-degree heading jumps');
  length+=delta;p=q;
 }
 assert(Math.abs(length-140)<.02);
});
test('parallel racing lanes remain spaced through bend and finish',()=>{
 for(let d=0;d<=FINISH;d+=.5)for(let i=0;i<3;i++){
  const a=ovalPose(d,laneX(i)),b=ovalPose(d,laneX(i+1));
  assert(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-1.65)<1e-8);
 }
});
const fixture={shoreAt:z=>({x:0,z}),inLake:x=>x>-.01,dir:{x:1,z:0},side:{x:0,z:1}};
test('dock, ship and footprint tests skip occupied sites and keep a dry entry',()=>{
 const preferred=findChickenWaterfront(fixture);
 assert.equal(preferred.offset,24);
 assert(preferred.toWorld(-preferred.offset-3,0).x<0);
 assert(preferred.toWorld(0,0).x>0);
 const diverted=findChickenWaterfront({...fixture,blocked:(x,z)=>x>0&&Math.abs(z-preferred.z)<25});
 assert(diverted);assert(Math.abs(diverted.z-preferred.z)>25);
 const deck={base:{x:0,z:preferred.z},dir:fixture.dir,side:fixture.side,v0:-6,v1:80,hw:8};
 assert.notEqual(findChickenWaterfront({...fixture,decks:[deck]}).z,preferred.z);
 assert.equal(findChickenWaterfront({...fixture,inLake:x=>x>0&&x<14}),null);
});
test('reversed shore axes still put the platform landward and the lap offshore',()=>{
 const site=findChickenWaterfront({...fixture,side:{x:0,z:-1}});
 assert(site);assert.equal(site.cross.x,1);
 assert(site.toWorld(-18,0).x<site.x);
});

test('the spectator ramp starts on dry ground and lands exactly on the deck',()=>{
 for(const offset of [24,27,31]){
  const span=approachLength(offset);
  assert(approachY(0,offset)<.1);
  assert.equal(approachY(span,offset),DECK_WORLD_Y);
  assert((approachY(span,offset)-approachY(0,offset))/span<.18);
 }
});

test('climbing has a real ascent and returns to the original lap elevation',()=>{
 assert.equal(cargoElevation(109),0);assert(cargoElevation(118)>1.5);assert(cargoElevation(125)>3);assert(cargoElevation(130)<2);assert.equal(cargoElevation(140),0);
});
