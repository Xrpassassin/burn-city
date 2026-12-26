'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {makeResidents,OFFICER_ROUTE,checkedRoute}=require('./city-residents');
const {createOfficerRoutine,stepOfficerRoutine,recordOfficerReport,REPORT_MS}=require('./city-officer-routine');
const {createCivicRoomBridge}=require('./city-civic-bridge');
const {validOfficerRoutine,sharedOfficerActivity,sharedResidentRow}=require('../client/js/citizens-core.mjs');
const off=r=>r.snapshot().find(x=>x[0]==='rowan-hale');
const advance=(a,from,to)=>{for(let t=from;t<=to;t+=250)a.tick(t);};
test('actual municipal beat coverage and fatigue differ from the legacy clock, bounded independent memory',()=>{
 const a=makeResidents(()=>{},{now:1000,officer:true,officerDecisions:true});
 const b=makeResidents(()=>{},{now:1000,officer:true,officerDecisions:true});
 const legacy=makeResidents(()=>{},{now:1000,officer:true,officerDecisions:false});
 const reasons=new Set(),goals=new Set();
 const expectedX=t=>{const phase=(t-1000)%14000,forward=phase<7000,leg=forward?phase:phase-7000;return Math.round((-3+4*(forward?Math.min(1,leg/5000):1-Math.min(1,leg/5000)))*10)/10;};
 for(let t=1000;t<=70000;t+=250){a.tick(t);b.tick(t);legacy.tick(t);const r=off(a);
  assert.deepEqual(r,off(b));assert.ok(validOfficerRoutine(r));assert.equal(off(legacy).length,8);assert.equal(off(legacy)[1],expectedX(t),'explicit rollback is the existing clock-only beat');
  reasons.add(r[10]);goals.add(r[9]);assert.ok(['civic-watch','rest-need'].includes(r[10]));
 }
 assert.deepEqual([...goals].sort(),[0,1]);assert.deepEqual([...reasons].sort(),['civic-watch','rest-need']);
 assert.equal(sharedOfficerActivity(off(a)).length>0,true);
});
test('same bounded duty state changes later physical choice because of an earlier accepted report, not merely its label',()=>{
 const a=createOfficerRoutine(OFFICER_ROUTE,1000),b=createOfficerRoutine(OFFICER_ROUTE,1000);
 for(let t=1000;t<=23500;t+=250){stepOfficerRoutine(a,t);stepOfficerRoutine(b,t);}
 assert.equal(a.progress,0);assert.equal(a.reason,'rest-need');assert.ok(a.fatigue>.48);
 assert.equal(recordOfficerReport(a,1,'dex',23499),false);assert.equal(recordOfficerReport(a,1,'unknown',23500),false);
 assert.equal(recordOfficerReport(a,1,'dex',23500),true);assert.equal(recordOfficerReport(a,1,'calloway',23500),false);
 for(let t=23750;t<=37750;t+=250){stepOfficerRoutine(a,t,true);stepOfficerRoutine(b,t,true);}
 let different=false;for(let t=38000;t<=50000;t+=250){const ra=stepOfficerRoutine(a,t),rb=stepOfficerRoutine(b,t);if(ra.reason==='civic-followup'&&ra.x>rb.x+.5){different=true;assert.equal(ra.causeSeq,1);assert.equal(ra.goal,1);}}
 assert.equal(different,true);assert.equal(a.report.completed,true);assert.equal(a.report.seq,1);
 assert.ok(a.visited.length===2&&a.fatigue<=1);
 stepOfficerRoutine(a,23500+REPORT_MS+1000,false,false);const p=a.progress;assert.equal(stepOfficerRoutine(a,23500+REPORT_MS+1250,false,false).x,OFFICER_ROUTE.x0+(OFFICER_ROUTE.x1-OFFICER_ROUTE.x0)*p);
 const r=stepOfficerRoutine(a,23500+REPORT_MS+1500);assert.notEqual(r.reason,'civic-followup');assert.equal(a.report,null);
});
test('actual accepted civic incident preserves duty approach/check/return, then role-specific new goal versus civilian retreat',()=>{
 const m=makeResidents(()=>{},{now:1000,officer:true,officerDecisions:true,routine:true});
 const room={key:'xrpl',wanted:{citywide:true},residents:m};const bridge=createCivicRoomBridge({enabled:true});
 advance(m,1250,3750);const dex=m.snapshot().find(r=>r[0]==='dex');assert.equal(off(m)[1],-3);
 assert.equal(bridge.confront(room,'dex',{x:80,y:0,z:55},3750),false);assert.equal(bridge.welcome(room,3750).lastSeq,0);
 assert.equal(bridge.confront(room,'dex',{x:3,y:0,z:dex[3]},3750),true);
 assert.equal(bridge.welcome(room,3750).lastSeq,1);
 const phases=new Set();let follow=null,moved=false,retreat=false;
 for(let t=4000;t<=34000;t+=250){m.tick(t);const r=off(m),d=m.snapshot().find(r=>r[0]==='dex');
  if(r[7]==='responding')phases.add(r[9]);
  if(d[10]==='recent-disturbance'&&d[9]===0&&d[11]===1)retreat=true;
  if(r[10]==='civic-followup'){assert.ok(validOfficerRoutine(r));assert.equal(r[11],1);assert.equal(r[9],1);
    if(!follow)follow=r;if(r[1]>follow[1]+.5)moved=true;}
 }
 assert.deepEqual([...phases],['approach','check','return']);assert.ok(follow&&moved&&retreat);
 assert.equal(bridge.welcome(room,34000).lastSeq,1);assert.ok(m.snapshot().filter(r=>r[0]==='rowan-hale').length===1);
 // No arbitrary reason, wrong goal, geometry, forged cause or length.
 for(const r of [[...follow.slice(0,10),'fiction',1],[...follow.slice(0,11),0],[...follow.slice(0,3),60,...follow.slice(4)],follow.slice(0,11)]){assert.equal(validOfficerRoutine(r),false);assert.equal(sharedResidentRow([r],'rowan-hale'),null);}
});
test('flag disabled, no officer flag, blocked lane or unaccepted observation never adds decisions',()=>{
 const no=makeResidents(()=>{},{now:1000,officer:false,officerDecisions:true});assert.equal(off(no),undefined);
 const legacy=makeResidents(()=>{},{now:1000,officer:true,officerDecisions:false});assert.equal(off(legacy).length,8);
 let v=1,allowed=true;
 const m=makeResidents(()=>{},{now:1000,officer:true,officerDecisions:true,view:()=>({v}),map:()=>allowed,blocked:()=>false});
 assert.ok(validOfficerRoutine(off(m)));assert.equal(m.dispatchCivicVisit('dex',1,1000),false);
 allowed=false;v++;m.tick(1250);assert.equal(off(m),undefined);
 m.tick(50000);allowed=true;v++;m.tick(50250);assert.ok(validOfficerRoutine(off(m)));assert.notEqual(off(m)[10],'civic-followup');
});

test('checked live fixture supports interpolation from either existing civic return corridor into the ordinary beat',()=>{
 // The renderer may be a few receipts behind after a slow frame. Sample
 // the entire convex transition envelope on the actual public ecosystem
 // layout, not a fake map; keep checkedRoute's original footprint margins.
 const full=require('./city-blockers').ensure().full;
 const {isMapped,segmentBlocked}=require('../client/js/city-layout-core.mjs');
 const {makeWalkInShop,shopOccludes}=require('../client/js/walk-in-shop-core.mjs');
 const shops=(full.shops||[]).map(s=>makeWalkInShop({x:s.x,y:s.y||0,z:s.z},s.yaw||0));
 const map=p=>isMapped(full,p),blocked=(a,b)=>segmentBlocked(full.index,a,b)||shops.some(s=>shopOccludes(s,{...a,y:1},{...b,y:1}));
 const stands=[...Array.from({length:8},(_,i)=>({x:2.2,z:54+i*.5})),...Array.from({length:7},(_,i)=>({x:-9+i*.5,z:55.8}))];
 let n=0;
 for(let start=-3;start<=1;start+=.5)for(const end of stands)for(let k=0;k<=10;k++)for(let x=-3;x<=1;x+=.5){
  const from={x:start+(end.x-start)*k/10,z:59+(end.z-59)*k/10};
  if(Math.hypot(from.x-x,from.z-59)<.05)continue;
  assert.ok(checkedRoute({route:{x0:from.x,z0:from.z,x1:x,z1:59},map,blocked}));
  n++;
 }
 assert.ok(n>12000,'thousands of checked transition segments from both actual incident corridors');
});
