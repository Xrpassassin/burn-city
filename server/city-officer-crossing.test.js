'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const {WEST_CURB,WEST_FAR,WEST_PACE,WEST_CROSS_ZONE,westCrossingRow,westPoint,stepWestVisual}=require('../client/js/city-officer-crossing-core.mjs');
const {makeResidents,checkedRoute}=require('./city-residents');
const {ensure}=require('./city-blockers');
const {checkedWestRoute,makeOfficerCrossing}=require('./city-officer-crossing');
const {CITY_CURB_FLEET}=require('../client/js/city-curb-fleet.mjs');
const {makeCityVehicles}=require('./city-vehicle-claim');
const {leaseFootprints,footprintsOverlap}=require('./city-traffic-occupancy');
const route=()=>checkedWestRoute(ensure().full,r=>checkedRoute({route:r}));
test('actual existing west road and all seven bounded plaza approach segments, no wrong graph',()=>{
 A.ok(route());A.ok(CITY_CURB_FLEET.every(b=>!footprintsOverlap(leaseFootprints([[b.id,0,b.x,b.z,b.yaw,1]])[0],WEST_CROSS_ZONE,.35)),'ordinary reset cannot place a known bay into the reserved zone');A.equal(checkedWestRoute({...ensure().full,streets:[]},()=>true),false);
 A.equal(checkedWestRoute(ensure().full,()=>false),false);
});
test('real existing exclusive curb lease blocks a crossing; denied sweep preserves lease, real clearance resumes bounded walk',()=>{
 const fleet=makeCityVehicles({mark:()=>{},startWanted:()=>true}),b=CITY_CURB_FLEET[3],c={id:7,md:'w',seen:true,posAt:1000},origin={x:b.x+Math.cos(b.yaw)*2.15,y:0,z:b.z-Math.sin(b.yaw)*2.15};
 A.ok(fleet.claim(c,b.id,1000,origin,true));
 const f=makeOfficerCrossing(0,n=>fleet.snapshot(n));A.ok(f.begin(8000));let at=8000,r,prior=0;
 // Explicit ordinary known lease motion, not a fabricated occupancy row.
 const dir={x:-62,z:4,yaw:b.yaw};
 A.ok(fleet.move(c,[dir.x,dir.z,dir.yaw],2500));
 for(;at<100000;at+=333){r=f.tick(at,true);A.ok(r.distance-prior<=.5*WEST_PACE+.001);prior=r.distance;if(r.phase==='wait')break;}
 A.equal(r.distance,WEST_CURB);
 for(let i=0;i<10;i++){at+=333;A.equal(f.tick(at,true).phase,'wait');}
 const away={x:-62,z:12,yaw:b.yaw};A.ok(fleet.move(c,[away.x,away.z,away.yaw],3500));
 r=f.tick(at+=333,true);A.equal(r.phase,'cross');A.equal(r.distance,WEST_CURB);A.ok(f.reserved());
 const current=fleet.driver(7);
 A.equal(fleet.move(c,[dir.x,dir.z,dir.yaw],4500,to=>f.clearLeaseMove(b.id,current,to)),null);
 A.equal(current.z,away.z);
 prior=r.distance;for(let i=0;i<30&&r.phase==='cross';i++){r=f.tick(at+=333,true);A.ok(r.distance-prior<=.5*WEST_PACE+.001);prior=r.distance;}
 A.equal(r.phase,'far-rest');A.ok(Math.abs(r.distance-WEST_FAR)<.001);A.equal(f.reserved(),false);
 A.ok(fleet.move(c,[dir.x,dir.z,dir.yaw],5500,to=>f.clearLeaseMove(b.id,current,to)));
});
test('default-off ordinary rows exactly preserved; enabled existing officer departs once only from real prior endpoint',()=>{
 const opt={now:0,officer:true};const plain=makeResidents(()=>{},opt),disabled=makeResidents(()=>{},{...opt,westCrossing:false});
 for(let t=0;t<2000;t+=333){plain.tick(t);disabled.tick(t);A.deepEqual(plain.snapshot(),disabled.snapshot());}
 const a=makeResidents(()=>{},{...opt,westCrossing:true}),b=makeResidents(()=>{},{...opt,westCrossing:true});
 let prev=null,phases=new Set();
 for(let t=0;t<200000;t+=333){a.tick(t);b.tick(t);const rows=a.snapshot();A.deepEqual(rows,b.snapshot());
  const r=rows.find(x=>x[0]==='rowan-hale');
  if(r[8]==='aion-west-crossing'){
    A.ok(westCrossingRow(r));phases.add(r[9]);
    if(prev&&prev[8]!=='aion-west-crossing'){A.equal(prev[1],-3);A.equal(prev[3],59);A.ok(Math.hypot(r[1]-prev[1],r[3]-prev[3])<.05);}
    if(prev?.[8]==='aion-west-crossing')A.ok(Math.hypot(r[1]-prev[1],r[3]-prev[3])<=.5*WEST_PACE+.02);
  }
  prev=r;
 }
 A.deepEqual([...phases],['walk','wait','cross','far-rest','home']);
});
test('client rejects unbound invented receipt, wrong path/phase; actual presentation follows fixed path distance',()=>{
 const q=westPoint(WEST_CURB,1),row=['rowan-hale',q.x,0,q.z,q.yaw,0,1,'normal','aion-west-crossing','wait',WEST_CURB,1];
 A.ok(westCrossingRow(row));
 for(const [i,v] of [[1,-59],[2,4],[5,1],[8,'fake'],[9,'walk'],[10,12],[11,0]]){const wrong=row.slice();wrong[i]=v;A.equal(westCrossingRow(wrong),null);}
 A.equal(stepWestVisual(4,80,1e6),5.28);A.equal(stepWestVisual(80,4,1e6),78.72);
});
test('invalid route releases a hidden reservation and restoration waits for actual occupancy without travel debt',()=>{
 let rows=[],at=8000;const f=makeOfficerCrossing(0,()=>rows);A.ok(f.begin(at));
 let r;for(;at<100000;at+=333){r=f.tick(at,true);if(r.phase==='cross')break;}
 A.ok(f.reserved());r=f.tick(at+=333,true);const d=r.distance;
 A.equal(f.tick(at+=333,false),null);A.equal(f.reserved(),false);
 rows=[['curb-3',1,-62,4,3.07,1]];
 r=f.tick(at+=100000,true);A.equal(r.distance,d);A.equal(f.reserved(),false,'clearing the actual lease must not deadlock after invalid map');
 rows=[];r=f.tick(at+=333,true);A.ok(f.reserved());A.ok(r.distance>d&&r.distance-d<.5);
});
test('ordinary released curb remains actual occupancy until reset; disconnect reset clears without orphan reservation',()=>{
 const fleet=makeCityVehicles({mark:()=>{},startWanted:()=>true}),b=CITY_CURB_FLEET[3],c={id:7,md:'w',seen:true,posAt:1000},origin={x:b.x+Math.cos(b.yaw)*2.15,y:0,z:b.z-Math.sin(b.yaw)*2.15};
 A.ok(fleet.claim(c,b.id,1000,origin,true));A.ok(fleet.move(c,[-62,4,b.yaw],2500));
 const f=makeOfficerCrossing(0,n=>fleet.snapshot(n));let at=8000,r;A.ok(f.begin(at));
 for(;at<100000;at+=333){r=f.tick(at,true);if(r.phase==='wait')break;}
 A.equal(r.distance,WEST_CURB);A.equal(f.reserved(),false);
 fleet.release(c.id,at);
 A.equal(fleet.snapshot(at)[0][1],0,'released public pickup is parked in actual occupied zone');
 A.equal(f.tick(at+=100,true).phase,'wait');
 fleet.tick(at+44000);A.equal(f.tick(at+=44000,true).phase,'wait');
 fleet.tick(at+1000);A.equal(f.tick(at+=1000,true).phase,'cross');
 A.ok(f.reserved());A.equal(f.tick(at+=333,true).distance>WEST_CURB,true);
 // A fresh room has no inherited reservation or lease registry; existing
 // room lifetime is retained rather than silently adding persistence.
 const fresh=makeOfficerCrossing(at,()=>[]);A.equal(fresh.reserved(),false);A.equal(fresh.active(),false);
});
test('late ordinary presentation only completes a bounded genuine same-journey final return, never stale/reconnected/outbound',()=>{
 const {canFinishWestVisual}=require('../client/js/city-officer-crossing-core.mjs'),q=westPoint(0,-1);
 const last=['rowan-hale',q.x,0,q.z,q.yaw,0,11,'normal','aion-west-crossing','home',0,-1];
 const current=['rowan-hale',-3,0,59,0,0,12,'normal'];
 A.ok(canFinishWestVisual(last,current,1.2,1000,1500,1600));
 for(const args of [[null,current,1.2,1000,1500,1600],[last,current,3,1000,1500,1600],[last,current,1.2,1000,1500,4100],[last,current,1.2,1000,1500,3400],[last,current.slice().map((v,i)=>i===6?10:v),1.2,1000,1500,1600],[last,current.slice().map((v,i)=>i===7?'responding':v),1.2,1000,1500,1600],[last.slice().map((v,i)=>i===11?1:v),current,1.2,1000,1500,1600]])A.equal(canFinishWestVisual(...args),false);
});
