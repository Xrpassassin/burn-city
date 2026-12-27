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

test('step follow-through is asymmetrical only after doorway clearance and ends at exact rest',async()=>{
 const {seatDriverStride}=await import('./city-seat-handoff.mjs');
 const zero={thigh:0,shin:0,foot:0,upperarm:0,forearm:0};
 for(const bad of [NaN,-1,0,.56,1,2])for(const dir of [-1,1])for(const side of ['L','R'])assert.deepEqual(seatDriverStride(bad,dir,side),zero);
 for(const dir of [-1,1]){
  assert.deepEqual(seatDriverStride(.8,0,'L'),zero);
  assert.deepEqual(seatDriverStride(.8,dir,'invalid'),zero);
  const lead=seatDriverStride(.78,dir,dir===1?'R':'L'),trailing=seatDriverStride(.78,dir,dir===1?'L':'R');
  assert.ok(lead.thigh*dir<-.3&&trailing.thigh*dir>.1&&lead.shin>trailing.shin&&lead.upperarm*trailing.upperarm<0);
  for(let i=0;i<=1000;i++){
   const exit=i/1000;
   for(const side of ['L','R']){
    const angle=seatDriverStride(exit,dir,side);
    assert.ok(Object.values(angle).every(a=>Number.isFinite(a)&&Math.abs(a)<=.38));
    if(exit<=.56||exit>=1)assert.deepEqual(angle,zero);
   }
  }
 }
 // Same actual body position, rise, door, receipt and player progress;
 // only the renderer's limb angles differ during the step.
 for(const [type,w] of [[0,1.8],[1,1.72],[2,1.9],[3,1.95],[4,2.02],[5,1.83]]){
  for(let i=0;i<=100;i++){const p=seatDriverVisual(type,w,end*i/100);if(seatDriverStride(p.exit,1,'R').thigh)assert.ok(p.x>w/2+.35&&p.rise>0);}
 }
});

test('actual skinned lead/trailing feet move distinctly and clear road and door for all six cabins and both directions',async()=>{
 const {seatDriverStride,seatDriverSpine}=await import('./city-seat-handoff.mjs');
 const {loadCitizen,restWorld,THREE}=await import('../../scripts/city-citizens/citizen-gltf.mjs');
 const {Vector3,Quaternion,Matrix4,Euler,Box3}=THREE,c=loadCitizen('casual-m-b'),nodes=c.json.nodes,skin=c.json.skins[0],rest=nodes.map(n=>n.rotation?.slice()),bind=c.view(skin.inverseBindMatrices).arr;
 const prim=c.json.meshes[0].primitives[0],P=c.view(prim.attributes.POSITION),JO=c.view(prim.attributes.JOINTS_0).arr,WE=c.view(prim.attributes.WEIGHTS_0).arr;
 const indices=[...new Set(c.view(prim.indices).arr)],feetIds=['L','R'].map(s=>skin.joints.indexOf(c.node('foot.'+s)));
 const axis=new Vector3(1,0,0),spin=new Quaternion(),pos=new Vector3(),q=new Vector3(),tmp=new Vector3();
 function measure(type,w,t,dir,animated){
  const p=seatDriverVisual(type,w,t,dir),compact=seatDriverCompact(type),bends=compact?seatDriverCompactBends:seatDriverBends;
  for(let i=0;i<nodes.length;i++){
   const n=nodes[i];if(rest[i])n.rotation=rest[i].slice();
   const match=n.name?.match(/^(thigh|shin|foot|upperarm|forearm)\.([LR])$/);
   let angle;
   if(match){const [,part,side]=match;angle=bends[part]*p.fold-(part==='upperarm'?.18*p.stumble*p.rise:0)+(animated?seatDriverStride(p.exit,dir,side)[part]:0);}
   else if(n.name==='spine'||n.name==='chest')angle=compact?seatDriverSpine[n.name]*p.fold:0;
   if(angle!==undefined)n.rotation=new Quaternion(...(rest[i]??[0,0,0,1])).multiply(spin.setFromAxisAngle(axis,angle)).toArray();
  }
  const W=restWorld(c),matrices=skin.joints.map((idx,j)=>W[idx].clone().multiply(new Matrix4().fromArray(bind,j*16)));
  const rot=new Quaternion().setFromEuler(new Euler(p.pitch,p.yaw,p.roll)),tr=new Vector3(p.x,p.y,p.z),bounds=new Box3(),feetZ=[0,0],counts=[0,0];
  for(const i of indices){
   pos.fromArray(P.arr,i*3);q.set(0,0,0);
   for(let j=0;j<4;j++)if(WE[i*4+j])q.addScaledVector(tmp.copy(pos).applyMatrix4(matrices[JO[i*4+j]]),WE[i*4+j]);
   q.multiplyScalar(seatDriverScale).applyQuaternion(rot).add(tr);bounds.expandByPoint(q);
   for(let f=0;f<2;f++){let weight=0;for(let j=0;j<4;j++)if(JO[i*4+j]===feetIds[f])weight+=WE[i*4+j];if(weight>.5){feetZ[f]+=q.z;counts[f]++;}}
  }
  assert.ok(counts.every(n=>n>0),'actual authored shoe skin vertices');
  return {p,bounds:[bounds.min.toArray(),bounds.max.toArray()],feet:feetZ.map((z,f)=>z/counts[f])};
 }
 const reports=[];
 for(const [type,w] of [[0,1.8],[1,1.72],[2,1.9],[3,1.95],[4,2.02],[5,1.83]])for(const dir of [-1,1]){
  let ground=Infinity,side=Infinity,footDelta=0;
  for(let i=0;i<=50;i++){
   const t=i*end/50,p=seatDriverVisual(type,w,t,dir);if(p.exit<=.56||p.exit>=1)continue;
   const base=measure(type,w,t,dir,false),step=measure(type,w,t,dir,true);
   assert.deepEqual(step.p,base.p,'root/door/timing unchanged');
   ground=Math.min(ground,step.bounds[0][1]);side=Math.min(side,step.bounds[0][0]-w/2);
   footDelta=Math.max(footDelta,Math.abs((step.feet[0]-step.feet[1])-(base.feet[0]-base.feet[1])));
  }
  assert.ok(ground>=-.015,'actual shoe never sinks through road '+[type,dir,ground]);
  assert.ok(side>.30,'all actual actor vertices stay out of door side '+[type,dir,side]);
  assert.ok(footDelta>.15&&footDelta<.40,'visible bounded staggered shoe travel '+[type,dir,footDelta]);
  for(const t of [0,end])assert.deepEqual(measure(type,w,t,dir,true),measure(type,w,t,dir,false),'exact old seated and planted terminal geometry');
  reports.push({type,dir,ground,side,footDelta});
 }
 console.log('Actual all-cabin curb-step geometry',JSON.stringify(reports));
});
