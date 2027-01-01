import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SHARED_TRAFFIC,sharedTrafficRing,sharedTrafficLane,sharedTrafficWire,sharedTrafficRow,sharedTrafficReceipt,sharedTrafficVisual,sharedTrafficFootprint,sharedCourierNearbyPhase} from './city-shared-traffic-core.mjs';
import {createSim,findJunctions} from './traffic-core.mjs';
const streets=[{type:'ring',c:{x:0,z:0},r:40}];
test('shared traffic accepts only one fixed identity, compact finite ring pose and sequence',()=>{
 const a=sharedTrafficWire(0,1),b=sharedTrafficWire(1.665,2);assert.equal(sharedTrafficRow([a]),a);assert.equal(sharedTrafficRow([b]),b);
 for(const r of [[],[a,b],[['other',...a.slice(1)]],[[...a.slice(0,1),0,0,...a.slice(3)]],[[...a.slice(0,3),1,...a.slice(4)]],[[...a.slice(0,4),0]]])assert.equal(sharedTrafficRow(r),null);
 assert.equal(sharedTrafficRing(streets),0);
 const fresh=sharedTrafficReceipt(false,null,[a],true,true);assert.deepEqual(fresh,{enabled:true,row:a});
 assert.deepEqual(sharedTrafficReceipt(true,a,[b],false,true),{enabled:true,row:b});
 assert.deepEqual(sharedTrafficReceipt(true,b,[a],false,true),{enabled:true,row:null});
 assert.deepEqual(sharedTrafficReceipt(true,b,[b],false,false),{enabled:true,row:null});
 assert.deepEqual(sharedTrafficReceipt(true,b,[],false,true),{enabled:true,row:null});
 assert.deepEqual(sharedTrafficReceipt(true,b,undefined,true,true),{enabled:false,row:null});
 assert.deepEqual(sharedTrafficReceipt(true,b,[a],true,true),{enabled:true,row:a},'new welcome can start a new room sequence');
 const v=sharedTrafficVisual(null,a,.1),next=sharedTrafficVisual(v,b,.1);
 assert.ok(next.z>v.z&&next.z<b[2]);assert.ok(Math.abs(Math.hypot(next.x,next.z)-SHARED_TRAFFIC.radius)<.001);
 const stalled=sharedTrafficWire(35,21),caught=sharedTrafficVisual(next,stalled,6);
 assert.ok(Math.hypot(caught.x-stalled[1],caught.z-stalled[2])<.08,'wall-time frame stall catches current server pose, not capped game physics time');
 assert.equal(caught.revision,21);
 assert.equal(next.revision,2);assert.equal(sharedTrafficVisual(next,null,.1),null);assert.equal(sharedTrafficVisual(null,a,.1).revision,1);
 for(let i=0;i<64;i++)for(const p of sharedTrafficFootprint(i*Math.PI/32))assert.ok(Math.abs(Math.hypot(p.x,p.z)-40)<2.4);
});
test('only isolated same-direction loop reserved, local ambient cars are removed rather than invisible colliders',()=>{
 const sim=createSim({streets,junctions:[],cap:36,seed:7}),lane=sharedTrafficLane(sim.G);assert.ok(lane);
 for(let i=0;i<36;i++)sim.spawn(true);
 assert.ok(lane.cars.length>0);
 sim.reservePreviewLoop(lane);assert.equal(lane.cars.length,0);
 assert.ok(!sim.cars.some(c=>c.on&&c.lane===lane));assert.equal(sim.st.active,sim.cars.filter(c=>c.on).length);
 for(let i=0;i<60;i++)sim.spawn(true);assert.equal(lane.cars.length,0);
 sim.reservePreviewLoop(null);
 for(let i=0;i<36;i++)sim.spawn(true);assert.ok(lane.cars.length>0,'flag-off restores ambient lane');
 const linked=[...streets,{type:'line',a:{x:0,z:0},b:{x:0,z:70}}];
 const changed=createSim({streets:linked,junctions:findJunctions(linked),cap:4});assert.equal(sharedTrafficLane(changed.G),null,'connected road variant is not the isolated route');
});
test('only bounded known courier phases accepted, stationary phase preserved on rendered receipt',()=>{
 const a=sharedTrafficWire(0,1),b=[...sharedTrafficWire(1.75,2),'stopped'];
 assert.equal(sharedTrafficRow([b]),b);assert.equal(sharedTrafficRow([[...a,'owned']]),null);
 assert.equal(sharedTrafficRow([[...a,'stopped',7]]),null);
 assert.equal(sharedTrafficVisual(null,b,.1).phase,'stopped');
 assert.equal(sharedTrafficVisual(null,a,.1).phase,null,'original flag-only visual traffic unchanged');
});

test('nearby roadside status describes only visible matching authoritative phase',()=>{
 const p={x:SHARED_TRAFFIC.radius,y:0,z:3},r=[...sharedTrafficWire(0,5),'stopped'],v=sharedTrafficVisual(null,r,.1);
 assert.equal(sharedCourierNearbyPhase(p,r,v,true),'stopped');
 assert.equal(sharedCourierNearbyPhase(p,null,v,true),null,'disconnect clears cue');
 assert.equal(sharedCourierNearbyPhase(p,r,v,false),null,'off-camera clears cue');
 assert.equal(sharedCourierNearbyPhase({...p,z:20},r,v,true),null,'remote actors do not crowd HUD');
 assert.equal(sharedCourierNearbyPhase({...p,y:2},r,v,true),null,'other floor excluded');
 assert.equal(sharedCourierNearbyPhase(p,[...r.slice(0,4),4,'stopped'],v,true),null,'old receipt excluded');
 assert.equal(sharedCourierNearbyPhase(p,[...r.slice(0,4),6,'departing'],v,true),null,'wait for render of new phase');
 assert.equal(sharedCourierNearbyPhase(p,r.slice(0,5),v,true),null,'visual-only flag never shows contact cue');
 assert.equal(sharedCourierNearbyPhase(p,[...r.slice(0,4),NaN,'stopped'],v,true),null,'invalid sequence cannot display');
 for(const phase of ['braking','departing','rolling']){
  const row=[...r.slice(0,4),6,phase];const next=sharedTrafficVisual(v,row,.1);
  assert.equal(sharedCourierNearbyPhase(p,row,next,true),phase==='rolling'?null:phase);
 }
});

test('named courier identity is accepted only with its canonical actual route and phase, never invented in legacy or malformed rows',async()=>{
 const {SHARED_COURIER_DRIVER}=await import('./city-shared-traffic-core.mjs');
 const base=[...sharedTrafficWire(0,1),'rolling'],row=[...base,SHARED_COURIER_DRIVER.id];
 assert.equal(sharedTrafficRow([row]),row);
 assert.equal(sharedTrafficVisual(null,row,.1).driver,SHARED_COURIER_DRIVER.id);
 assert.equal(sharedTrafficVisual(null,base,.1).driver,null);
 assert.equal(sharedTrafficRow([[...base,'other-driver']]),null);
 assert.equal(sharedTrafficRow([[...base.slice(0,5),SHARED_COURIER_DRIVER.id]]),null);
 assert.equal(sharedTrafficReceipt(true,row,[[...base, 'other-driver']],false,true).row,null);
 assert.equal(sharedTrafficReceipt(true,row,[row],false,false).row,null);
 const stopped=[...sharedTrafficWire(0,2),'stopped',SHARED_COURIER_DRIVER.id],v=sharedTrafficVisual(null,stopped,.1);
 assert.equal(sharedCourierNearbyPhase({x:38.75,y:0,z:3},stopped,v,true),'stopped');
 assert.equal(sharedTrafficVisual(v,null,.1),null);
});

test('actual baked sedan side-window mask selects exactly 24 complete authored glass triangles; no other vehicle or painted panel',async()=>{
 const {readFileSync}=await import('node:fs'),{decodeStreetFleet,courierWindowMask}=await import('./traffic-art.mjs');
 const bytes=readFileSync(new URL('../assets/traffic/street-fleet.bin',import.meta.url));
 const fleet=decodeStreetFleet(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 const sedan=fleet[0],mask=courierWindowMask(sedan);assert.ok(mask);
 assert.equal(mask.filter(Boolean).length,47);
 let triangles=0;for(let i=0;i<sedan.indices.length;i+=3){
  const ids=sedan.indices.slice(i,i+3),masked=ids.filter(k=>mask[k]);
  assert.ok(masked.length===0||masked.length===3);
  if(masked.length){triangles++;for(const k of masked){assert.equal(sedan.paint[k],0);assert.deepEqual(sedan.color.slice(k*3,k*3+3),[3,5,9]);assert.ok(sedan.positions[k*3]>.48&&sedan.positions[k*3+2]>=.12);}}
 }
 assert.equal(triangles,24);
 assert.equal(courierWindowMask({...sedan,color:[...sedan.color].map(()=>0)}),null,'future missing pane fails closed');
 for(const other of fleet.slice(1))assert.equal(courierWindowMask(other),null);
});

test('scheduled stop requires a named driver, uses same validated pose and cannot become another car',async()=>{
 const {SHARED_COURIER_DRIVER}=await import('./city-shared-traffic-core.mjs');
 const stop=[...sharedTrafficWire(Math.PI*SHARED_TRAFFIC.radius/2,4),'service-stop',SHARED_COURIER_DRIVER.id];
 assert.equal(sharedTrafficRow([stop]),stop);
 assert.equal(sharedTrafficRow([stop.slice(0,6)]),null);
 const v=sharedTrafficVisual(null,stop,.1);assert.equal(v.phase,'service-stop');assert.equal(v.driver,SHARED_COURIER_DRIVER.id);
 assert.equal(sharedCourierNearbyPhase({x:0,y:0,z:42},stop,v,true),'service-stop');
 assert.equal(sharedCourierNearbyPhase({x:0,y:0,z:42},stop,v,false),null);
 assert.equal(sharedTrafficReceipt(true,stop,[[...stop.slice(0,5),'service-stop','fake']],false,true).row,null);
});

test('base traffic requires actual named driver and never offers legacy roadside phase cues',async()=>{
 const {SHARED_COURIER_DRIVER}=await import('./city-shared-traffic-core.mjs');
 for(const phase of ['rolling-passive','holding-passive']){
  const row=[...sharedTrafficWire(0,6),phase,SHARED_COURIER_DRIVER.id];
  assert.equal(sharedTrafficRow([row]),row);assert.equal(sharedTrafficRow([row.slice(0,6)]),null);
  const visual=sharedTrafficVisual(null,row,.1);assert.equal(visual.phase,phase);assert.equal(visual.driver,SHARED_COURIER_DRIVER.id);
  assert.equal(sharedCourierNearbyPhase({x:38.75,y:0,z:2},row,visual,true),null);
 }
});

test('named courier plate explains actual passive hold, not parking or interaction; legacy role text unchanged',async()=>{
 const {SHARED_COURIER_DRIVER,sharedCourierNameplate,sharedCourierNameplateAnchor}=await import('./city-shared-traffic-core.mjs');
 const real=phase=>sharedTrafficVisual(null,[...sharedTrafficWire(0,7),phase,SHARED_COURIER_DRIVER.id],.1);
 assert.equal(sharedCourierNameplate(real('holding-passive')),'Waiting for lane');
 const held=real('holding-passive');assert.deepEqual(sharedCourierNameplateAnchor(held),{x:held.x,y:1.9,z:held.z+.35});
 for(const phase of ['stopped','service-stop']){const v=real(phase);assert.deepEqual(sharedCourierNameplateAnchor(v),{x:v.x,y:1.9,z:v.z});}
 assert.equal(sharedCourierNameplateAnchor(real('rolling-passive')),null);assert.equal(sharedCourierNameplateAnchor({...held,x:NaN}),null);
 for(const phase of ['rolling-passive','rolling','braking','departing'])assert.equal(sharedCourierNameplate(real(phase)),null);
 for(const phase of ['stopped','service-stop'])assert.equal(sharedCourierNameplate(real(phase)),SHARED_COURIER_DRIVER.role);
 assert.equal(sharedCourierNameplate(null),null);assert.equal(sharedCourierNameplate({...real('holding-passive'),driver:'other'}),null);assert.equal(sharedCourierNameplate({...real('holding-passive'),revision:0}),null);
 assert.equal(sharedCourierNameplate(sharedTrafficVisual(null,sharedTrafficWire(0,7),.1)),null);
});
