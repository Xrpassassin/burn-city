import test from 'node:test';
import assert from 'node:assert/strict';
import {stepCrowdPanicPose,clearCrowdPanicPose} from './infamous-crowd-core.mjs';
const threat=(kind='shot',panic=.8)=>({kind,panic});
const actor=(crowdSlot=0)=>({crowdSlot,v:3.7,x:2,y:0,z:4,yaw:.5,ph:.3,walkWeight:1});
const advance=(a,f,steps=60,dt=1/60)=>Array.from({length:steps},()=>({...stepCrowdPanicPose(a,f,dt)}));
test('ordinary proximity hurries visibly but does not fake a burst flinch',()=>{
 const a=actor(),p=advance(a,threat('wanted')).at(-1);assert.ok(p.root>.035&&p.root<=.075);assert.equal(p.flinch,0);assert.equal(a.x,2);assert.equal(a.z,4);assert.equal(a.yaw,.5);assert.equal(a.ph,.3);assert.equal(a.walkWeight,1);
 const b=actor();assert.equal(advance(b,threat('cruiser')).at(-1).flinch,0);
});
test('actual burst kind triggers one bounded flinch, then settles while running',()=>{
 for(const kind of ['shot','blast','carjack','assault']){
  const a=actor(),frames=advance(a,threat(kind),240);const peak=Math.max(...frames.map(p=>p.flinch));assert.ok(peak>.35&&peak<=1,kind+' flinch');
  assert.ok(frames.every(p=>p.root>=-.05&&p.root<=.075));assert.ok(frames.at(-1).flinch<.001);assert.ok(frames.at(-1).root>.035);
 }
});
test('personality and distance vary onset/recovery/amplitude, repeated burst does not restart',()=>{
 const a=actor(0),b=actor(13),c=actor(0),x=advance(a,threat('shot',.9),90),y=advance(b,threat('shot',.9),90),z=advance(c,threat('shot',.1),90);
 assert.notEqual(x.findIndex(p=>p.flinch>.15),y.findIndex(p=>p.flinch>.15));assert.ok(Math.max(...x.map(p=>p.flinch))>Math.max(...z.map(p=>p.flinch)));
 assert.ok(x.at(-1).flinch<.01);assert.ok(advance(a,threat('shot',1),90).every(p=>p.flinch<.01));
});
test('stopped/blocked feet never acquire hurried lean; actual speed controls posture',()=>{
 const a=actor();a.v=0;const p=advance(a,threat('wanted')).at(-1);assert.equal(p.hurry,0);assert.equal(p.root,0);
});
test('calm / chat fade, KO detach clears; no pose on an ordinary passive actor',()=>{
 const a=actor();assert.equal(stepCrowdPanicPose(a,null,1/60),null);advance(a,threat(),30);const old=a.crowdPanicPose.root;
 const first=stepCrowdPanicPose(a,null,1/60);assert.ok(Math.abs(first.root-old)<.03);advance(a,null,240);assert.equal(a.crowdPanicPose,undefined);
 advance(a,threat(),30);clearCrowdPanicPose(a);assert.equal(a.crowdPanicPose,undefined);
});
test('bounded despite irregular frame delta or untrusted presentation scalars',()=>{
 const a=actor();for(const dt of [-1,NaN,100,0,.05,.4]){const p=stepCrowdPanicPose(a,{kind:'shot',panic:Infinity},dt);assert.ok(Number.isFinite(p.root)&&p.root>=-.05&&p.root<=.075);}
});
