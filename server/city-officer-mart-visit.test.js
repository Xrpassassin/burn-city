'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const {makeOfficerMartVisit,checkedMartRoute}=require('./city-officer-mart-visit');
const {MART_CURB,MART_FAR,MART_END,MART_PACE,martPoint,martVisitRow,canFinishMartVisual}=require('../client/js/city-officer-mart-visit-core.mjs');
const {MART_LOCATION}=require('../client/js/city-aion-mart-core.mjs');
const {makeResidents,checkedRoute}=require('./city-residents');
const {ensure}=require('./city-blockers');
const {createNpcEconomyStore}=require('./city-npc-economy-store');
const {applyCompletedDuty,initialEconomy,publicEconomy}=require('../client/js/city-npc-economy-core.mjs');
const receipt={npc:'rowan-hale',seq:1,target:'dex',startedAt:1000,completedAt:9000},earned=publicEconomy(applyCompletedDuty(initialEconomy(),receipt).state);
test('real mapped mart route, actual eligible completed receipt and no replay from merely historic balance',()=>{
 A.ok(checkedMartRoute(ensure().full,route=>checkedRoute({route})));A.equal(checkedMartRoute({...ensure().full,v:0},()=>true),false);
 const f=makeOfficerMartVisit(0,()=>[]);A.equal(f.ready(10000,null,earned),false);
 A.equal(f.ready(10000,receipt,publicEconomy(initialEconomy())),false);
 A.equal(f.ready(10000,{...receipt,target:'calloway'},earned),false);A.ok(f.ready(10000,receipt,earned));A.equal(f.begin(10000),false);
});
test('occupied north zebra waits, real known lease sweep vetoes entry, both counter and return along bounded path',()=>{
 let rows=[['curb-3',1,4.1,62,0,1]],at=10000,r,prev=null;const f=makeOfficerMartVisit(0,()=>rows);A.ok(f.ready(at,receipt,earned));A.ok(f.begin(at,receipt,earned));
 const phases=[];
 for(let i=0;i<600;i++,at+=333){
  r=f.tick(at,true);if(!r)break;
  if(!phases.includes(r.phase))phases.push(r.phase);
  const wire=['rowan-hale',Math.round(r.x*100)/100,0,Math.round(r.z*100)/100,r.yaw,r.moving,i+1,'normal','aion-north-mart',r.phase,r.distance,r.direction];
  A.ok(martVisitRow(wire));if(prev)A.ok(Math.abs(r.distance-prev.distance)<=.5*MART_PACE+.001);
  if(r.phase==='wait'&&r.direction===1&&rows.length){
   A.equal(r.distance,MART_CURB);A.equal(f.reserved(),false);
   A.equal(f.tick(at+100,true).distance,MART_CURB);at+=100;rows=[];
  }
  if(r.phase==='cross'&&r.direction===1){
   A.ok(f.reserved());A.equal(f.clearLeaseMove('curb-3',{x:10,z:62,yaw:0},{x:4.1,z:62,yaw:0}),false);
  }
  if(r.phase==='counter'){A.equal(r.distance,MART_END);A.ok(Math.hypot(r.x-MART_LOCATION.counter.x,r.z-MART_LOCATION.counter.z)<1e-7);A.equal(r.moving,0);}
  if(r.phase==='home')A.equal(r.distance,0);prev=r;
 }
 A.deepEqual(phases,['walk','wait','cross','counter','home']);A.equal(f.active(),false);A.equal(f.reserved(),false);A.equal(f.ready(at,receipt,earned),false);
});
test('invalid map during crossing releases reservation and never reappears while occupied; no catch-up',()=>{
 let rows=[],at=10000;const f=makeOfficerMartVisit(0,()=>rows);A.ok(f.begin(at,receipt,earned));let r;
 for(;at<90000;at+=333){r=f.tick(at,true);if(r.phase==='cross')break;}
 r=f.tick(at+=333,true);const d=r.distance;A.equal(f.tick(at+=333,false),null);A.equal(f.reserved(),false);
 rows=[['curb-3',1,4.1,62,0,1]];A.equal(f.tick(at+=90000,true),null);A.equal(f.reserved(),false);
 rows=[];r=f.tick(at+=333,true);A.ok(d<r.distance&&r.distance-d<.5);A.ok(f.reserved());
});
test('real resident work receipt via existing duty authority can start a trip, no fictional money debited',()=>{
 const econ=createNpcEconomyStore(),room=makeResidents(()=>{},{officer:true,economy:econ,martVisit:true,now:1000});
 room.tick(1200);const row=room.snapshot().find(r=>r[0]==='dex');const pos={x:row[1],y:0,z:row[3]};
 A.ok(room.confront('dex',pos,1200));A.ok(room.dispatchCivicVisit('dex',1,1200));
 let initial=null,at=1200,actual=false,ended=false,prior=null;
 for(let i=1;i<600;i++){at+=200;room.tick(at);const r=room.snapshot().find(r=>r[0]==='rowan-hale');
  if(!initial&&econ.snapshot().state.lastDuty)initial=econ.snapshot();
  if(r?.[8]==='aion-north-mart'){
   A.ok(martVisitRow(r));if(prior?.[8]!=='aion-north-mart'){A.equal(prior[1],-3);A.equal(prior[3],59);}
   if(r[9]==='counter')actual=true;
  }else if(actual){ended=true;break;}
  prior=r;
 }
 A.ok(initial&&actual&&ended);A.deepEqual(econ.snapshot(),initial);A.equal(initial.state.accounts['rowan-hale'].cash,6);A.equal(initial.state.businesses.mart,0);
 econ.close();
});
test('same journey late presentation bounded; invented or wrong route receipt rejected',()=>{
 const q=martPoint(0,-1),r=['rowan-hale',q.x,0,q.z,q.yaw,0,11,'normal','aion-north-mart','home',0,-1],next=['rowan-hale',-3,0,59,0,0,12,'normal'];
 A.ok(martVisitRow(r));A.ok(canFinishMartVisual(r,next,1,1000,1500,1600));A.equal(canFinishMartVisual(r,next,4,1000,1500,1600),false);
 const forged=r.slice();forged[8]='aion-west-crossing';A.equal(martVisitRow(forged),null);A.equal(canFinishMartVisual(forged,next,1,1000,1500,1600),false);
});
