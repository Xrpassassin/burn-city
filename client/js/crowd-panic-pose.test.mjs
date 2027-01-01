import test from 'node:test';
import assert from 'node:assert/strict';
import {initMotion,stepMotion} from './citizens-motion.mjs';
import {stepCrowdPanicPose,clearCrowdPanicPose,namedCivilianEligible,namedCivilianCue,threat as incidentThreat} from './infamous-crowd-core.mjs';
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


test('named local civilians respond to finite nearby incident cue with gesture only and never mutate route',()=>{
 for(const id of ['maya','skye']){
  const a={named:{id},x:4,z:0,n:{x:6,z:0,yaw:1},entry:{place:'shop:coffee'},tgt:{x:10,z:0},arrived:false};
  const previous=structuredClone(a),event=incidentThreat('shot',0,0,1000);
  const cue=namedCivilianCue(a,[event],1000);assert.ok(cue&&cue.panic>0&&cue.gestureOnly);
  assert.deepEqual(a,previous);assert.equal(namedCivilianCue(a,[event],event.until),null);
  const b={...a,v:3};const poses=advance(b,cue,60);assert.ok(Math.max(...poses.map(p=>p.flinch))>.3);
  assert.ok(poses.every(p=>p.hurry===0),'named gesture never adds hurry posture');
 }
});
test('named cue restricted to local civilians, valid nearby transient events, no chat or old receipt',()=>{
 const event=incidentThreat('shot',0,0,100),a={named:{id:'maya'},x:2,z:0};
 for(const other of [{...a,named:{id:'dex'}},{...a,named:{id:'rowan-hale'}},{...a,named:{id:'maya',faction:'Precinct 1'}},{...a,authorityBound:true},{...a,sharedResidentMissing:true},{...a,hidden:true},{...a,ko:{}},{...a,scuffling:true},{...a,beach:{}}]){
  assert.equal(namedCivilianEligible(other),false);assert.equal(namedCivilianCue(other,[event],100),null);
 }
 for(const e of [incidentThreat('wanted',0,0,100),incidentThreat('cruiser',0,0,100),incidentThreat('shot',200,0,100),{...event,until:Infinity},{...event,r:Infinity},{...event,r:100},{...event,x:NaN},{...event,until:99}]){
  assert.equal(namedCivilianCue(a,[e],100),null);
 }
 assert.ok(namedCivilianCue(a,[event],100));assert.equal(namedCivilianCue(a,[event],110,true),null);
});
test('actual existing checked walk integrator has bit-identical route/feet with or without named gesture',()=>{
 const create=()=>initMotion({named:{id:'skye'},x:0,z:0,y:0,yaw:Math.PI/2,n:{x:2,z:0,yaw:Math.PI/2},hidden:false},.5,.5,.5);
 const a=create(),b=create(),dt=1/60,event=incidentThreat('shot',0,0,1000);
 for(let i=0;i<220;i++){
  for(const actor of [a,b]){actor.n.x+=dt*1.2;stepMotion(actor,actor.n.x,actor.n.z,actor.n.yaw,dt);}
  stepCrowdPanicPose(a,namedCivilianCue(a,[event],1000+i*1000*dt),dt);
  for(const key of ['x','z','yaw','v','walkWeight','lean','n','ptx','ptz','tv'])assert.deepEqual(a[key],b[key]);
 }
 assert.ok(a.x>1);
});
