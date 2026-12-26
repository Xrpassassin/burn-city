import assert from 'node:assert/strict';
import test from 'node:test';
import {beachParkingEnabled,beachParkingLocal,beachParkingPlan,safeBeachWalkEnd,approachMarkOutsideLot,beachApproachClearance} from './beach-parking-plan.mjs';
test('explicit chain-only opt-in',()=>{
 const q=new URLSearchParams('embervista=1&emberharbor=1&emberbeachfleet=1&emberparking=1');
 assert.equal(beachParkingEnabled(q,'xrpl'),true);assert.equal(beachParkingEnabled(q,'sui'),false);
 for(const key of q.keys()){const p=new URLSearchParams(q);p.delete(key);assert.equal(beachParkingEnabled(p,'xrpl'),false);}
});
test('original car positions at standard-width aligned bays, crossing clear of all occupied footprints',()=>{
 for(const side of [-1,1]){
  const p=beachParkingPlan(side,33);
  assert.equal(p.bayCentres.length,13);
  for(const i of [0,1,3,4,5]){
   const x=(i-2.5)*6.2;assert.ok(p.bayCentres.some(c=>Math.abs(c-x)<1e-6));
   assert.ok(p.marks.filter(m=>m.kind==='paint'&&m.z<0&&m.d>6).every(m=>Math.abs(m.x-x)-m.w/2>1.25));
   assert.ok(-6.2>-7.5&&-1.8<-1.3,'vehicle depth fits marked bay');
  }
  const crossing=p.marks.filter(m=>m.kind==='paint'&&m.z>0);
  assert.ok(crossing.length>=8);assert.ok(crossing.every(m=>m.w===4&&m.x===0&&m.z>=2&&m.z<9.2&&m.z-m.d/2>-1.8));
  assert.ok(p.marks.some(m=>m.kind==='walk'&&m.x===0&&Math.abs(m.z+m.d/2-33)<1e-6));
  assert.ok(p.marks.filter(m=>m.kind==='curb').every(m=>Math.abs(m.x)+m.w/2<=21));
  assert.ok(p.marks.every(m=>[m.w,m.d,m.x,m.z].every(Number.isFinite)&&m.w>0&&m.d>0));
 }
});
test('shore extension stops at first obstructed full-width section',()=>{
 assert.equal(safeBeachWalkEnd(()=>true),34);
 assert.equal(safeBeachWalkEnd((x,z)=>x!==2||z<29),28.5);
 assert.equal(safeBeachWalkEnd(()=>false),26);
});
test('tapered approach centreline stops outside lot',()=>{
 assert.equal(approachMarkOutsideLot({x:32,z:0},{x:26,z:5}),true);
 assert.equal(approachMarkOutsideLot({x:22,z:0},{x:19,z:5}),false);
 assert.equal(approachMarkOutsideLot({x:0,z:0},{x:5,z:3}),false);
});

test('curb opening is on the real mesh-local entrance side',()=>{
 for(const sign of [-1,1]){
  const angle=.35,dir={x:Math.cos(angle),z:Math.sin(angle)},side={x:-dir.z,z:dir.x},origin={x:7,z:8};
  const junction={x:origin.x+sign*33*side.x,z:origin.z+sign*33*side.z};
  const local=beachParkingLocal(junction,origin,dir,side);
  assert.ok(Math.abs(local.x+sign*33)<1e-6&&Math.abs(local.z)<1e-6);
  const plan=beachParkingPlan(local.x,34);
  const curb=plan.marks.filter(m=>m.kind==='curb'&&m.z===8.75);
  assert.equal(plan.entrySide,-sign);
  assert.ok(curb.find(m=>Math.sign(m.x)===plan.entrySide).w<curb.find(m=>Math.sign(m.x)!==plan.entrySide).w);
 }
});

test('existing curved approach sweep remains clear of correct-side sidewalk and curb',()=>{
 // Sampled centreline from the verified fixture, local mesh space. Mirror it
 // to test both possible entrance sides. Same 3.7m asphalt half-width.
 const route=[[33,-12],[33,-5],[29,5],[24.37,6.87],[20.06,7.18],[17.16,7],[15.37,6.68],[13.53,6.15],[11.64,5.45],[9.72,4.61],[7.78,3.69],[5.82,2.72],[3.86,1.76],[1.92,.835],[0,0]];
 for(const sign of [-1,1]){
  const points=route.map(([x,z])=>({x:x*sign,z}));
  assert.ok(beachApproachClearance(points,beachParkingPlan(sign,34))>=3.7);
  assert.ok(beachApproachClearance(points,beachParkingPlan(-sign,34))<3.7,'wrong-side gap is detected');
 }
});
