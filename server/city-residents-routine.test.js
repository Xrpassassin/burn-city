'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {ROUTES,makeResidents}=require('./city-residents');
const {createRoutine,stepRoutine,recordRoutineDisturbance}=require('./city-residents-routine');
const {createCivicRoomBridge}=require('./city-civic-bridge');
const {validSharedRoutine,sharedResidentRow,sharedRoutineActivity}=require('../client/js/citizens-core.mjs');
const at=(m,id)=>m.snapshot().find(r=>r[0]===id);
const advance=(m,from,to)=>{for(let t=from;t<=to;t+=250)m.tick(t);};
test('stable roles choose different endpoints and real fatigue changes their ordinary goals',()=>{
  const m=makeResidents(()=>{},{now:1000,routine:true});
  const cold=makeResidents(()=>{},{now:1000,routine:true});
  assert.equal(at(m,'calloway')[9],0);assert.equal(at(m,'dex')[9],1);
  assert.equal(sharedRoutineActivity(at(m,'calloway')),'Quiet moment downtown');
  assert.equal(sharedRoutineActivity(at(m,'dex')),'Mapping the plaza');
  let seenRest=false,seenWalk=false,changed=new Set();
  for(let t=1250;t<=31000;t+=250){
    m.tick(t);cold.tick(t);assert.deepEqual(m.snapshot(),cold.snapshot(),'same server timeline produces exactly same choices and motion');
    assert.ok(m.snapshot().every(r=>validSharedRoutine(r)));
    const row=at(m,'dex');if(row[5])seenWalk=true;if(row[10]==='rest-need')seenRest=true;
    if(at(m,'calloway')[9]===1)changed.add('calloway');if(row[9]===0)changed.add('dex');
  }
  assert.ok(seenWalk&&seenRest);assert.equal(changed.size,2);
});
test('only existing accepted civic encounter changes independent choices and actual positions; both recover',()=>{
  const m=makeResidents(()=>{},{now:1000,routine:true}),bridge=createCivicRoomBridge({enabled:true}),
    room={key:'xrpl',wanted:{citywide:true},residents:m};
  advance(m,1250,4000);
  const dex=at(m,'dex'),cal=at(m,'calloway');
  assert.equal(dex[9],1);assert.equal(cal[9],0);
  assert.equal(bridge.confront(room,'dex',{x:100,y:0,z:55},4000),false);
  assert.deepEqual(at(m,'dex'),dex,'rejected encounter cannot create learned choice');
  assert.equal(bridge.confront(room,'dex',{x:3,y:0,z:dex[3]},4000),true);
  const incident=bridge.welcome(room,4000);
  assert.equal(incident.lastSeq,1);assert.equal(at(m,'dex')[7],'startled');assert.equal(at(m,'calloway')[7],'observing');
  const startled=at(m,'dex'),witness=at(m,'calloway');
  advance(m,4250,7250);assert.deepEqual(at(m,'dex'),startled);assert.deepEqual(at(m,'calloway'),witness);
  m.tick(7500);const recovered=at(m,'dex');assert.deepEqual(recovered.slice(1,4),startled.slice(1,4));
  assert.equal(recovered[9],0);assert.equal(recovered[10],'recent-disturbance');assert.equal(recovered[11],1);assert.equal(sharedResidentRow([recovered.slice(0,11)],'dex'),null);
  advance(m,7750,11000);const shifted=at(m,'dex'),other=at(m,'calloway');
  assert.ok(shifted[3]<startled[3]-1);assert.equal(other[9],1);assert.equal(other[10],'recent-disturbance');assert.equal(other[11],1);
  assert.deepEqual(other.slice(1,4),witness.slice(1,4));
  advance(m,11250,14000);assert.ok(at(m,'calloway')[1]>witness[1]+1);
  assert.equal(bridge.welcome(room,14000).lastSeq,1,'ordinary NPC choices create no extra fabricated civic incident');
  advance(m,14250,80000);assert.ok(m.snapshot().every(r=>r[7]==='normal'&&validSharedRoutine(r)));
  assert.notEqual(at(m,'dex')[10],'recent-disturbance','ordinary choices after hazard expires');
  assert.notEqual(at(m,'calloway')[10],'recent-disturbance');
});
test('decision memory is independent, finite and replay-safe, no movement across blocked or paused route',()=>{
  const a=createRoutine(ROUTES[1],1000),b=createRoutine(ROUTES[1],1000);
  for(let t=1000;t<=4000;t+=250){stepRoutine(a,t);stepRoutine(b,t);}
  assert.equal(a.goal,1);assert.equal(b.goal,1);
  assert.equal(recordRoutineDisturbance(a,1,3999),false);assert.equal(recordRoutineDisturbance(a,1,4000),true);
  assert.equal(recordRoutineDisturbance(a,1,4000),false);
  assert.equal(a.mind.episodes.at(-1).kind,'danger');assert.notEqual(b.mind.episodes.at(-1).kind,'danger');
  stepRoutine(a,4250,true);stepRoutine(b,4250,true);
  const before=a.progress;stepRoutine(a,4500,false,false);assert.equal(a.progress,before);
  stepRoutine(a,4750);stepRoutine(b,4750);
  assert.equal(a.goal,0);assert.equal(b.goal,1);assert.equal(a.reason,'recent-disturbance');assert.ok(a.progress<before);
  for(let i=2;i<100;i++){stepRoutine(a,5000+i*200000,true);recordRoutineDisturbance(a,i,5000+i*200000);}
  assert.ok(a.mind.episodes.length<=16&&a.mind.places.size<=2&&a.mind.last.size<=64);
});
test('flag-off legacy receipts and existing unrelated social actors are unchanged; invalid routine receipts fail closed',()=>{
  let valid=true,v=1;const m=makeResidents(()=>{},{now:1000,routine:true,view:()=>({v}),map:()=>valid,blocked:()=>false});
  const legacy=makeResidents(()=>{},{now:1000,routine:false});
  assert.ok(legacy.snapshot().every(r=>r.length===8));
  const row=at(m,'dex');assert.equal(sharedResidentRow([row],'dex'),row);
  for(const bad of [row.slice(0,10),[...row.slice(0,9),2,row[10]],[...row.slice(0,10),'unknown'],[...row.slice(0,3),60,...row.slice(4)]]){
    assert.equal(sharedResidentRow([bad],'dex'),null);assert.equal(sharedRoutineActivity(bad),'');
  }
  advance(m,1250,2000);const p=at(m,'dex')[3];
  valid=false;v++;m.tick(2250);assert.deepEqual(m.snapshot(),[]);m.tick(5000);
  valid=true;v++;m.tick(5250);assert.ok(Math.abs(at(m,'dex')[3]-p)<.5,'same lane and actual prior position restored, not teleported');
});

test('optional cautious executive chooses a real moving retreat only when accepted incident utility changes his destination',()=>{
 const {validSharedWithdrawal,sharedResidentChatAvailable}=require('../client/js/citizens-core.mjs');
 const actor=(withdrawal=true)=>makeResidents(()=>{},{now:1000,routine:true,withdrawal});
 const bridge=createCivicRoomBridge({enabled:true}),m=actor(),room={key:'xrpl',wanted:{citywide:true},residents:m};
 advance(m,1250,4000);
 const pre=at(m,'calloway');
 assert.deepEqual(pre.slice(1,4),[-9,0,54]);assert.equal(pre[9],0);
 assert.equal(bridge.confront(room,'calloway',{x:90,y:0,z:54},4000),false);
 assert.deepEqual(at(m,'calloway'),pre);
 assert.equal(bridge.confront(room,'calloway',{x:-9,y:0,z:55.2},4000),true);
 const first=at(m,'calloway');
 assert.deepEqual(first.slice(7),['withdrawing',1,1,'recent-disturbance']);
 assert.deepEqual(first.slice(1,4),pre.slice(1,4));assert.ok(validSharedWithdrawal(first));
 assert.equal(sharedResidentRow([first],'calloway'),first);
 assert.equal(sharedResidentChatAvailable('calloway',{authorityBound:true},[first],true),false);
 assert.equal(bridge.confront(room,'calloway',{x:-9,y:0,z:55.2},4000),false);
 assert.equal(bridge.welcome(room,4000).lastSeq,1);
 let prev=first;let walked=false;
 for(let t=4250;t<=7500;t+=250){
  m.tick(t);const row=at(m,'calloway');
  assert.ok(row[1]>=prev[1]&&row[1]-prev[1]<=.42);assert.equal(row[3],54);
  if(row[7]==='withdrawing'){assert.ok(validSharedWithdrawal(row));if(row[1]>pre[1]+.5&&row[5])walked=true;}
  if(row[7]==='normal')assert.deepEqual(row.slice(1,4),prev.slice(1,4));
  prev=row;
 }
 assert.ok(walked);assert.deepEqual(prev.slice(1,4),[-6,0,54]);assert.deepEqual(prev.slice(7),['normal','aion-routine',1,'recent-disturbance',1]);
 // Same real resident, opposite endpoint and recovered needs: ordinary
 // utility already wants the quieter end. Accepted conflict does not change
 // the goal, so the second reaction is an ordinary stationary startled one.
 advance(m,7750,9000);const pre2=at(m,'calloway');
 assert.equal(bridge.confront(room,'calloway',{x:-6,y:0,z:55.2},9000),true);
 const second=at(m,'calloway');assert.equal(second[7],'startled');assert.equal(second[5],0);
 assert.deepEqual(second.slice(1,4),pre2.slice(1,4));
 advance(m,9250,12250);assert.deepEqual(at(m,'calloway'),second);
 m.tick(12500);assert.deepEqual(at(m,'calloway').slice(1,4),second.slice(1,4));assert.equal(at(m,'calloway')[7],'normal');
 advance(m,12750,15000);assert.ok(at(m,'calloway')[1]<-7);
 assert.equal(bridge.welcome(room,15000).lastSeq,2,'choices never fabricate another event');
 // Independent role still uses the existing stationary reaction.
 const dexRoom={key:'xrpl',wanted:{citywide:true},residents:actor()},db=createCivicRoomBridge({enabled:true});
 advance(dexRoom.residents,1250,4000);const d=at(dexRoom.residents,'dex');
 assert.equal(db.confront(dexRoom,'dex',{x:3,y:0,z:d[3]},4000),true);
 assert.equal(at(dexRoom.residents,'dex')[7],'startled');
});
test('withdrawal preview gates, invalid wire, route failure and ordinary fallback are closed',()=>{
 const {validSharedWithdrawal}=require('../client/js/citizens-core.mjs');
 const start=4000,make=(withdrawal,routine=true)=>makeResidents(()=>{},{now:1000,routine,withdrawal});
 for(const [withdrawal,routine,civic] of [[false,true,true],[true,false,true],[true,true,false]]){
  const m=make(withdrawal,routine),bridge=createCivicRoomBridge({enabled:civic}),room={key:'xrpl',wanted:{citywide:true},residents:m};
  advance(m,1250,start);const r=at(m,'calloway');
  assert.equal(bridge.confront(room,'calloway',{x:r[1],y:0,z:55.2},start),true);
  assert.equal(at(m,'calloway')[7],'startled');assert.deepEqual(at(m,'calloway').slice(1,4),r.slice(1,4));
 }
 let v=1,valid=true;const m=makeResidents(()=>{},{now:1000,routine:true,withdrawal:true,view:()=>({v}),map:()=>valid,blocked:()=>false});
 const bridge=createCivicRoomBridge({enabled:true}),room={key:'xrpl',wanted:{citywide:true},residents:m};
 advance(m,1250,start);assert.equal(bridge.confront(room,'calloway',{x:-9,y:0,z:55.2},start),true);
 m.tick(4250);const real=at(m,'calloway');assert.ok(validSharedWithdrawal(real));
 for(const bad of [[...real.slice(0,8),0,...real.slice(9)],[...real.slice(0,9),2,real[10]],[...real.slice(0,10),'fake'],[...real.slice(0,1),-5,...real.slice(2)],['dex',...real.slice(1)],real.slice(0,10)]){
  assert.equal(validSharedWithdrawal(bad),false);assert.equal(sharedResidentRow([bad],bad[0]),null);
 }
 valid=false;v++;m.tick(4500);assert.equal(at(m,'calloway'),undefined);
 m.tick(6000);valid=true;v++;m.tick(6250);
 assert.ok(Math.abs(at(m,'calloway')[1]-real[1])<=.42,'hidden invalid route returns from exact prior progress');
});
