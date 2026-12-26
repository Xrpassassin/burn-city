'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {footprintsOverlap,leaseFootprints,advanceClear,clearLeaseSweep}=require('./city-traffic-occupancy');
const {sharedTrafficPolicy,makeSharedTraffic}=require('./city-shared-traffic');
const {makeCityVehicles}=require('./city-vehicle-claim');
const {SHARED_TRAFFIC,SHARED_COURIER_DRIVER,sharedTrafficWire,sharedTrafficRow}=require('../client/js/city-shared-traffic-core.mjs');
const {CITY_CURB_FLEET}=require('../client/js/city-curb-fleet.mjs');
const base={CITY_SHARED_TRAFFIC_BASE:'1'},prod={FLY_APP_NAME:'burn-city-game'};
const row=[...sharedTrafficWire(0,1),'rolling-passive',SHARED_COURIER_DRIVER.id];
const blocker=['curb-0',1,0,SHARED_TRAFFIC.radius,Math.PI/2,1];
test('base city passive traffic stays opt-in, independent of Wanted, with explicit legacy behavior and rollback',()=>{
 assert.equal(sharedTrafficPolicy('xrpl',true,prod),null);
 assert.equal(sharedTrafficPolicy('xrpl',true,{}),null);
 for(const citywide of [true,false])assert.deepEqual(sharedTrafficPolicy('xrpl',citywide,base),{baseDriver:true});
 for(const chain of ['solana','sui','base','ethereum'])assert.equal(sharedTrafficPolicy(chain,true,base),null);
 assert.equal(sharedTrafficPolicy('xrpl',false,{...base,CITY_SHARED_TRAFFIC:'1'}),null);
 assert.equal(sharedTrafficPolicy('xrpl',true,{...base,CITY_SHARED_TRAFFIC:'0'}),null);
 assert.equal(sharedTrafficPolicy('xrpl',true,{...base,CITY_SHARED_TRAFFIC_DRIVER:'0'}),null);
 assert.deepEqual(sharedTrafficPolicy('xrpl',true,{...base,CITY_SHARED_TRAFFIC_CONTACT:'1'}),{baseDriver:true},'base does not implicitly enable the old contact flag');
 assert.deepEqual(sharedTrafficPolicy('xrpl',true,{CITY_SHARED_TRAFFIC:'1',CITY_SHARED_TRAFFIC_CONTACT:'1',CITY_SHARED_TRAFFIC_DRIVER:'1'}),{interaction:true,driver:true,schedule:false});
});
test('actual known lease footprints only: no unknown garage, ambient, shared ID or duplicate entries',()=>{
 assert.deepEqual(leaseFootprints([]),[]);assert.equal(leaseFootprints([blocker])[0].len,4.3);
 for(const id of ['garage-0','loaner-0','traffic-0','xrp-courier-1','owned-0'])assert.equal(leaseFootprints([[id,...blocker.slice(1)]]),null);
 assert.equal(leaseFootprints([blocker,blocker]),null);assert.equal(leaseFootprints([[...blocker.slice(0,2),NaN,...blocker.slice(3)]]),null);
 assert.ok(footprintsOverlap({x:0,z:0,yaw:0,len:4,width:2},{x:0,z:1,yaw:1.5,len:4,width:2}));
 assert.equal(footprintsOverlap({x:0,z:0,yaw:0,len:4,width:2},{x:4,z:0,yaw:1.5,len:4,width:2}),false);
 assert.equal(advanceClear(0,20,[['other',...blocker.slice(1)]]),0,'unknown occupancy holds');
 const all=CITY_CURB_FLEET.map(b=>[b.id,0,b.x,b.z,b.yaw,1]);
 assert.equal(leaseFootprints(all).length,29);
 assert.equal(leaseFootprints([...all,blocker]),null,'bounded by fixed public registry');
 const far=all.filter(r=>Math.hypot(r[2],r[3])>55);
 assert.equal(advanceClear(0,1e12,far),1e12,'one checked lap bounds long clock gaps even with all outer leases');
 const huge=advanceClear(0,1e12,[blocker]),normal=advanceClear(0,70,[blocker]);
 assert.ok(huge>0&&huge<2*Math.PI*SHARED_TRAFFIC.radius);assert.ok(Math.abs(huge-normal)<.2,'huge gap stops before the same obstacle on its first lap');
 assert.equal(advanceClear(0,Infinity,[blocker]),0,'invalid clock step fails closed');
});
test('one real passive seated route holds before a known occupied or released curb lease, then resumes without teleport or debt',()=>{
 let leases=[];const a=makeSharedTraffic(()=>{},{now:1000,baseDriver:true,leaseRows:()=>leases});
 const at=()=>a.snapshot()[0];assert.deepEqual(at(),row);
 assert.equal(a.contact(SHARED_TRAFFIC.id,{x:38.75,y:0,z:0},1000),'unavailable');
 leases=[blocker];a.tick(14000);
 const stop=at();assert.equal(sharedTrafficRow([stop]),stop);assert.equal(stop[5],'holding-passive');assert.equal(stop[6],SHARED_COURIER_DRIVER.id);
 assert.ok(stop[1]>2&&stop[2]>36,'last clear pose just before the known road obstacle');
 assert.equal(footprintsOverlap({...leaseFootprints(leases)[0]},{x:stop[1],z:stop[2],yaw:stop[3],len:SHARED_TRAFFIC.len,width:SHARED_TRAFFIC.width}),false);
 a.tick(14000);assert.deepEqual(at(),stop,'same-clock lease check does not flicker');
 leases=[[...blocker.slice(0,1),0,...blocker.slice(2)]];a.tick(14500);assert.equal(at()[5],'holding-passive');
 const held=at();assert.ok(Math.hypot(held[1]-stop[1],held[2]-stop[2])<=.2);
 a.tick(15000);assert.equal(at()[5],'holding-passive');
 leases=[];a.tick(15333);const resume=at();assert.equal(resume[5],'rolling-passive');assert.ok(Math.hypot(resume[1]-held[1],resume[2]-held[2])<2);
 assert.equal(a.interaction,false);assert.equal(a.baseDriver,true);
});
test('existing exclusive lease cannot drive through the same shared car; known clear moves accepted, private identities fail closed',()=>{
 const b=CITY_CURB_FLEET[0],p={id:1,x:b.x+2.15*Math.cos(b.yaw),y:0,z:b.z-2.15*Math.sin(b.yaw),md:'w',seen:true,posAt:1000};
 const f=makeCityVehicles({mark:()=>{},startWanted:()=>true});
 for(const id of ['xrp-courier-1','loaner-0','owned-0','traffic-0'])assert.equal(f.claim(p,id,1000,p),false);
 assert.ok(f.claim(p,b.id,1000,p));assert.equal(f.claim({...p,id:2},b.id,1000,p),false);
 // Check actual public lease swept pose against the known exact courier wire.
 const v=f.driver(p.id),courier=[...sharedTrafficWire(Math.PI*SHARED_TRAFFIC.radius/2,9),'rolling-passive',SHARED_COURIER_DRIVER.id];
 const target={x:0,z:SHARED_TRAFFIC.radius,yaw:0};
 assert.equal(clearLeaseSweep(b.id,v,target,[courier]),false);
 assert.equal(f.move(p,[target.x,target.z,target.yaw],2400,q=>clearLeaseSweep(b.id,v,q,[courier])),null);
 assert.equal(f.driver(p.id),v);assert.equal(v.z,b.z);
 const clear={x:b.x-1,z:b.z,yaw:b.yaw};
 assert.ok(f.move(p,[clear.x,clear.z,clear.yaw],2400,q=>clearLeaseSweep(b.id,v,q,[courier])));
 assert.equal(clearLeaseSweep('garage-0',v,clear,[courier]),false);
 assert.equal(clearLeaseSweep(b.id,v,clear,[['other']]),false);
});

test('mixed room ticks and ordinary lease heartbeats preserve brake phase without changing clearance travel',()=>{
 const bay=CITY_CURB_FLEET[0],occupied=[bay.id,1,-1.28,38.75,-1.6,1];
 let rows=[occupied],travel=0,last=0,reads=0;
 const a=makeSharedTraffic(()=>{},{now:0,baseDriver:true,leaseRows:()=>{reads++;return rows;}});
 const tick=at=>{
  if(at>last)travel=advanceClear(travel,travel+(at-last)*SHARED_TRAFFIC.speed/1000,rows);
  const before=reads;a.tick(at);const row=a.snapshot()[0];
  assert.equal(reads-before,at>last?1:0,'one actual occupancy snapshot per positive tick');
  assert.deepEqual(row.slice(0,4),sharedTrafficWire(travel,row[4]).slice(0,4),'classification adds no motion or position correction');
  last=Math.max(last,at);return row;
 };
 let t=0,held;for(;t<20000;t+=333){const row=tick(t);if(row[5]==='holding-passive'){held=row;break;}}
 assert.ok(held,'real canonical route blocked by known occupied lease');assert.equal(t,11655);
 for(const dt of [333,1,1,10,5,30,1,100,1,2,333,3,4]){
  t+=dt;const row=tick(t);assert.equal(row[5],'holding-passive','no brake flicker on short permitted settle');
  assert.equal(footprintsOverlap(leaseFootprints(rows)[0],{x:row[1],z:row[2],yaw:row[3],len:SHARED_TRAFFIC.len,width:SHARED_TRAFFIC.width}),false);
 }
 rows=[[...occupied.slice(0,1),0,...occupied.slice(2)]];assert.equal(tick(t+=1)[5],'holding-passive','parked released car still occupies road');
 // A real cleared/moved away lease resumes even on a tiny next positive tick,
 // while actual travel remains the same as the unchanged clearance algorithm.
 rows=[[bay.id,1,bay.x,bay.z,bay.yaw,1]];assert.equal(tick(t+=1)[5],'rolling-passive');
 rows=[];assert.equal(tick(t+=1000)[5],'rolling-passive');
 assert.equal(tick(1e12)[5],'rolling-passive','long empty clock gap advances analytically without stale held phase');
 // Recreate the same actual obstruction, then clear it across an enormous
 // elapsed interval directly from held. No stale brake, bounded catch-up.
 let otherRows=[occupied];const b=makeSharedTraffic(()=>{},{now:0,baseDriver:true,leaseRows:()=>otherRows});b.tick(14000);const stopped=b.snapshot()[0];assert.equal(stopped[5],'holding-passive');
 const travelAtStop=advanceClear(0,14*SHARED_TRAFFIC.speed,otherRows);
 otherRows=[];b.tick(1e12);const later=b.snapshot()[0];assert.equal(later[5],'rolling-passive');assert.deepEqual(later.slice(0,4),sharedTrafficWire(travelAtStop+(1e12-14000)*SHARED_TRAFFIC.speed/1000,later[4]).slice(0,4),'large cleared interval retains exact original analytical motion');
 otherRows=[['unrecognized',...occupied.slice(1)]];b.tick(1e12+1);assert.equal(b.snapshot()[0][5],'holding-passive','unknown occupancy still fails closed');
});
