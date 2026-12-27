import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCitySeat,citySeatPose as pose, SEAT_HANDOFF_SECONDS as end,seatBoneKey,seatDriverCabin,seatDriverVisual,seatDriverBends,seatDriverCompactBends,seatDriverCompact,seatDriverScale,seatDriverStepDirection} from './city-seat-handoff.mjs';
test('door opens before the NPC clears the seat; player finishes after both moves',()=>{
 assert.deepEqual(pose(0),{door:0,exit:0,stumble:0,seat:0,done:false});
 assert.ok(pose(.25).door>.8 && pose(.25).exit===0);
 assert.ok(pose(.64).exit>.6 && pose(.64).seat===0);
 assert.ok(pose(.95).door===1 && pose(.95).seat>0);
 assert.ok(pose(end).done && pose(end).seat===1 && pose(end).door===0);
 for(let i=0;i<100;i++) for(const key of ['door','exit','stumble','seat']) assert.ok(pose(i/70)[key]>=0 && pose(i/70)[key]<=1);
});

test('a stalled render still shows at least one door-open step-out frame',()=>{
 let t=0, visible=false;
 for(let i=0;i<10;i++){
  t=advanceCitySeat(t,i===0?1.9:.5);
  const p=pose(t);
  if(p.door>.7&&p.exit>.6&&!p.done)visible=true;
 }
 assert.ok(visible);
 assert.ok(pose(t).done);
});

test('slow render frames preserve the visible handoff beat without discarding elapsed time',()=>{
 let t=0;
 // Two late frames model a blocked render (real observed gap ~3s).
 const elapsed=[2.9,2.95];
 t=advanceCitySeat(t,elapsed[0]-t);
 assert.ok(pose(t).door>.7 && pose(t).exit>.6 && !pose(t).done);
 t=advanceCitySeat(t,elapsed[1]-t);
 assert.equal(t,end);
 assert.ok(pose(t).done);
 // At normal frame rates the original nominal handoff duration is preserved.
 t=0;
 for(let i=1;i<=82;i++)t=advanceCitySeat(t,i/60-t);
 assert.equal(t,end);
});

test('actual sanitized limb names and all six known cabin profiles remain seated and clear the roof before standing',()=>{
 assert.equal(seatBoneKey('thigh.L'),'thighL');
 assert.equal(seatBoneKey('upperarmR'),'upperarmR');
 assert.equal(seatBoneKey('forearm.R'),'forearmR');
 assert.equal(seatDriverScale,.86);
 assert.ok(seatDriverBends.thigh< -2&&seatDriverBends.shin>1.5);
 assert.ok(seatDriverCompactBends.thigh<seatDriverBends.thigh);
 assert.equal(seatDriverCabin(6),null);
 assert.equal(seatDriverVisual(8,2,0),null);
 for(const [type,width] of [[0,1.8],[1,1.72],[2,1.9],[3,1.95],[4,2.02],[5,1.83]]){
  const cabin=seatDriverCabin(type),start=seatDriverVisual(type,width,0);
  assert.deepEqual([start.x,start.y,start.z],cabin.slice(0,3));
  assert.equal(start.fold,1);assert.equal(start.rise,0);assert.equal(start.doorVisible,false);
  const compact=seatDriverCompact(type);
  assert.ok(start.y+(compact?1.477:1.532)<cabin[3], 'head fits under actual cabin roof');
  assert.ok(start.y+(compact?.583:.412)>cabin[5], 'feet clear actual cabin floor');
  for(let i=0;i<=100;i++){
   const p=seatDriverVisual(type,width,end*i/100);
   if(p.rise>0)assert.ok(p.x>width/2+.35,'do not unfold until torso clears side');
   assert.ok(p.fold>=0&&p.fold<=1);
  }
  const beat=seatDriverVisual(type,width,.75),finish=seatDriverVisual(type,width,end);
  assert.ok(beat.doorVisible&&beat.x>width/2+1&&beat.rise>.8);
  assert.equal(finish.doorVisible,false);assert.equal(finish.fold,0);
  assert.ok(Math.abs(finish.y)<1e-8);assert.ok(Math.abs(finish.x-(width/2+1.55))<1e-8);
  for(const along of [cabin[2]-.1,cabin[2]+.1]){
   const direction=seatDriverStepDirection(type,along),step=seatDriverVisual(type,width,.75,direction);
   assert.ok(Math.abs(step.z-along)>.8,'driver step avoids walker longitudinal position');
   assert.equal(direction,along<cabin[2]?1:-1);
  }
 }
});

test('observer receipt validates only real occupied bay and distinct driver, maintains actual timing and cannot replay an expired packet',async()=>{
 const {sharedSeatReceipt,sharedSeatFrame}=await import('./city-seat-handoff.mjs');
 const bay={id:'curb-21',occupied:true,x:12,z:34,yaw:.5};
 const row=[bay.id,7,13,35,.6,1,[12345,333,1,bay.x,bay.z,bay.yaw]];
 const receipt=sharedSeatReceipt(row,bay,8);
 assert.ok(receipt);
 assert.equal(sharedSeatReceipt(row,bay,7),null);
 assert.equal(sharedSeatReceipt(row,{...bay,occupied:false},8),null);
 for(const h of [[12345,4000,1,12,34,.5],[12345,333,0,12,34,.5],[12345,333,1,99,34,.5],[12345,333,1,12,34,99],[12345,333,1,12,34,NaN]])assert.equal(sharedSeatReceipt([...row.slice(0,6),h],bay,8),null);
 let frame=sharedSeatFrame(null,receipt,2000);
 assert.equal(frame.time,.333);
 frame=sharedSeatFrame(frame,receipt,3200);
 assert.equal(frame.time,.75,'slow renderer preserves actual step-out once');
 frame=sharedSeatFrame(frame,receipt,3250);
 assert.equal(frame.time,end);
 frame=sharedSeatFrame(frame,receipt,6000);
 assert.equal(frame.expired,true);
 assert.equal(sharedSeatFrame(frame,receipt,6100).expired,true,'no stale packet replay');
 assert.equal(sharedSeatFrame(frame,null,6200),null,'release or disconnect removes visual');
 const late=sharedSeatFrame(null,{...receipt,age:2000},2000);
 assert.equal(late.time,end,'late join only sees completed beat, not invented action');
});

test('logged slow observer exit beat gets exactly one closed-door settlement after authority drops receipt, never after release/reset/reconnect or stale grace',async()=>{
 const {sharedSeatReceipt,sharedSeatFrame}=await import('./city-seat-handoff.mjs');
 const bay={id:'curb-21',occupied:true,x:217.48,z:10.85,yaw:-.25},lease=[bay.id,1,bay.x,bay.z,bay.yaw,1];
 const r=sharedSeatReceipt([...lease,[1798222740268,226,1,bay.x,bay.z,bay.yaw]],bay,2);
 const first=sharedSeatFrame(null,r,48534.5);
 assert.equal(first.arrived,48308.5);assert.equal(first.time,.226);
 const exit=sharedSeatFrame(first,r,50000,lease);
 assert.equal(exit.time,.75);assert.equal(pose(exit.time).door,1);
 // Hosted observer showed the actual drawn open-door rig at .6945 seconds.
 // The mandatory .75 catch-up beat is not the start of the visible exit.
 const early={...exit,time:.6945,arrived:49139.9};
 assert.ok(pose(early.time).exit>.75&&pose(early.time).door>.7);
 assert.equal(sharedSeatFrame(early,null,53600,lease)?.settling,true,'naturally rendered early exit completes');
 assert.equal(sharedSeatFrame({...early,time:.5},null,53600,lease),null,'half-seated driver cannot complete');
 const finish=sharedSeatFrame(exit,null,52650,lease);
 assert.equal(finish.time,end);assert.equal(finish.settling,true);assert.equal(pose(finish.time).door,0);
 assert.equal(sharedSeatFrame(finish,null,52660,lease),null,'one final visual frame only');
 assert.equal(sharedSeatFrame(exit,null,52650,[...lease.slice(0,1),0,...lease.slice(2)]),null,'released lease cannot settle');
 assert.equal(sharedSeatFrame(exit,null,52650,[...lease.slice(0,1),9,...lease.slice(2)]),null,'different driver cannot settle');
 assert.equal(sharedSeatFrame(exit,null,52650,[...lease.slice(0,5),0]),null,'reset has no previous driver');
 assert.equal(sharedSeatFrame(exit,null,52650,[...lease,[r.at+1,226,1,bay.x,bay.z,bay.yaw]]),null,'new cinematic receipt cannot complete old event');
 assert.equal(sharedSeatFrame(null,null,52650,lease),null,'reconnect has no prior visible beat');
 assert.equal(sharedSeatFrame(first,null,52650,lease),null,'do not invent exit after expiry when no exit beat shown');
 assert.equal(sharedSeatFrame(exit,null,56309,lease),null,'bounded grace cannot resurrect stale scene');
 const stale=sharedSeatFrame(exit,r,52650,lease);
 assert.equal(stale.settling,true);
 assert.equal(sharedSeatFrame(stale,r,52660,lease).expired,true,'stale retained packet also completes at most once');
});
