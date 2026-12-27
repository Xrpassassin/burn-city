'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const {ensure,mapped,cityBlocked}=require('./city-blockers'),{makeResidents,checkedRoute}=require('./city-residents');
const {checkedNWRoute,nwCoverage,makeOfficerNWCrossing}=require('./city-officer-nw-crossing');
const {NW_LAYOUT_V,NW_OFFICER_PATH,NW_CURB,NW_FAR,NW_CROSS_ZONE,nwPoint,nwCrossingRow,nwCrosswalk}=require('../client/js/city-officer-nw-crossing-core.mjs');
const {sharedTrafficWire}=require('../client/js/city-shared-traffic-core.mjs');
const full=ensure().full,check=route=>checkedRoute({route,map:mapped,blocked:cityBlocked});
const absent={enabled:false,rows:[]},courier={enabled:true,rows:[sharedTrafficWire(0,1)],at:1000};
const moving=['curb-5',42,111,3.85,-1.571,1],occupy=['curb-5',42,-40.13,45.65,-2.27,1],clear=['curb-5',42,-42.8,43.23,-2.35,1],from={x:clear[2],z:clear[3],yaw:clear[4]},to={x:occupy[2],z:occupy[3],yaw:occupy[4]};
test('exact certified current canonical route only, all original segments checked',()=>{
 A.equal(full.v,NW_LAYOUT_V);A.ok(checkedNWRoute(full,check));A.equal(checkedNWRoute({...full,v:full.v+1},check),false);
 A.equal(checkedNWRoute({...full,streets:full.streets.slice(1)},check),false);
 A.equal(checkedNWRoute({...full,boxes:[...full.boxes,{x:0,z:0}]},check),false);
 A.equal(checkedNWRoute(full,()=>false),false);A.equal(nwCrosswalk({streets:full.streets,juncs:[]}),null);
 A.equal(NW_OFFICER_PATH.length,5);A.ok(Math.abs(NW_CURB-39.013211409565386)<1e-8&&Math.abs(NW_FAR-NW_CURB-8.4)<1e-8);
});
test('known actual curb identities and canonical disjoint courier only; unknown coverage fails closed',()=>{
 A.deepEqual(nwCoverage([moving],absent),{occupied:false,driver:true});
 A.deepEqual(nwCoverage([occupy],courier,1000),{occupied:true,driver:true});
 A.deepEqual(nwCoverage([clear],absent),{occupied:false,driver:true});
 A.deepEqual(nwCoverage([[...occupy.slice(0,1),0,...occupy.slice(2)]],absent),{occupied:true,driver:false});
 for(const r of [null,[['ambient-x',1,0,0,0,1]],[occupy,occupy],[[...occupy.slice(0,5),0]]])A.equal(nwCoverage(r,absent),null);
 for(const m of [null,{enabled:true,rows:[]},{enabled:false,rows:courier.rows},{enabled:true,rows:[['unknown',1,1,0,1]],at:1000}])A.equal(nwCoverage([],m,1000),null);A.equal(nwCoverage([],courier,2501),null);A.equal(nwCoverage([],courier,999),null);
});
test('real prefix reaches curb, occupancy denies admission, retained reservation through conflicting/invalid snapshots and only actual exit releases',()=>{
 let rows=[moving],coverage=absent,t=0,valid=true;
 const q=makeOfficerNWCrossing(t,()=>rows,()=>coverage);A.equal(q.begin(7999),false);t=8000;A.ok(q.begin(t));
 const tick=()=>q.tick(t+=500,valid),until=phase=>{let r;for(let i=0;i<200;i++){r=tick();if(r?.phase===phase)return r;}A.fail(phase);};
 let r=until('wait');A.equal(r.distance,NW_CURB);rows=[occupy];r=tick();A.equal(r.phase,'wait');A.equal(q.reserved(),false);
 coverage=null;rows=[clear];A.equal(tick().phase,'wait');coverage=absent;r=tick();A.equal(r.phase,'cross');A.ok(q.reserved());A.equal(q.clearLeaseMove('curb-5',from,to),false);A.equal(q.clearLeaseMove('ambient-x',from,to),false);
 r=tick();const d=r.distance;A.ok(d>NW_CURB);rows=[occupy];A.equal(tick().distance,d);A.ok(q.reserved());
 rows=[clear];valid=false;A.equal(tick(),null);A.ok(q.reserved());A.equal(q.clearLeaseMove('curb-5',from,to),false);
 valid=true;r=tick();A.ok(r.distance>d);r=until('far-rest');A.equal(r.distance,NW_FAR);A.equal(q.reserved(),false);
 rows=[occupy];r=until('wait');A.equal(r.direction,-1);A.equal(tick().phase,'wait');rows=[clear];A.equal(tick().phase,'cross');A.ok(q.reserved());
 r=until('walk');A.equal(r.distance,NW_CURB);A.equal(q.reserved(),false);r=until('home');A.equal(r.distance,0);for(let i=0;i<5;i++)tick();A.equal(q.active(),false);A.equal(q.ready(t+100000),false);
});
test('actual resident preview defaults off, exclusive, starts on genuine ordinary endpoint; row validator refuses changed metadata',()=>{
 let rows=[moving];
 const options={now:0,officer:true,leaseRows:()=>rows,movingRows:()=>absent,fullLayout:()=>full};
 const off=makeResidents(()=>{},options);for(let t=0;t<30000;t+=500)off.tick(t);A.ok(!off.snapshot().some(nwCrossingRow));
 const exclusive=makeResidents(()=>{},{...options,nwCrossing:true,westCrossing:true});for(let t=0;t<30000;t+=500)exclusive.tick(t);A.ok(!exclusive.snapshot().some(nwCrossingRow));
 const on=makeResidents(()=>{},{...options,nwCrossing:true});let first=null,t=0;
 for(;t<30000;t+=250){on.tick(t);const r=on.snapshot().find(nwCrossingRow);if(r){first=r;break;}}
 A.ok(first);A.equal(first[10],0);A.equal(first[1],-3);A.equal(first[3],59);A.equal(first[12],NW_LAYOUT_V);
 const bad=first.slice();bad[12]++;A.equal(nwCrossingRow(bad),null);bad[12]=NW_LAYOUT_V;bad[1]++;A.equal(nwCrossingRow(bad),null);
});
