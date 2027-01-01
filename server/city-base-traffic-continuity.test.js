'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createBaseTrafficContinuity,makeSharedTraffic,sharedTrafficPolicy}=require('./city-shared-traffic');
const {SHARED_TRAFFIC,SHARED_COURIER_DRIVER,sharedTrafficWire,sharedTrafficRow}=require('../client/js/city-shared-traffic-core.mjs');
const L=2*Math.PI*SHARED_TRAFFIC.radius,angle=r=>Math.atan2(r[2],r[1]);
const arc=(a,b)=>((angle(b)-angle(a)+Math.PI*4)%(2*Math.PI))*SHARED_TRAFFIC.radius;
const blocker=['curb-0',1,0,SHARED_TRAFFIC.radius,Math.PI/2,1];
const room=rows=>({key:'xrpl',dirty:false,vehicles:{snapshot:()=>rows}});
test('one process-local base actor persists across empty room without any timer, duplicate or retained lease reference',()=>{
 const w=createBaseTrafficContinuity(),old=room([blocker]),other=room([]);
 assert.equal(w.attach({key:'solana'},1000),null);assert.equal(w.attach(old,NaN),null);
 const a=w.attach(old,1000),initial=a.snapshot()[0];assert.deepEqual(initial,[...sharedTrafficWire(0,1),'rolling-passive',SHARED_COURIER_DRIVER.id]);
 assert.equal(w.attach(old,1000),a);assert.equal(w.attach(other,1000),null,'no second room owns same actor');
 a.tick(14000);const held=a.snapshot()[0];assert.equal(held[5],'holding-passive');assert.ok(old.dirty);
 assert.equal(w.detach(other,14000),false,'unrelated room cannot detach');
 old.clients=new Map([[1,{}]]);assert.equal(w.detach(old,14000),false,'occupied room cannot discard its authority');old.clients.clear();
 // Last old room lease still occupies the approach at the instant it closes.
 assert.ok(w.detach(old,14000));assert.equal(w.detach(old,14000),false);old.dirty=false;
 const b=w.attach(other,17000),resumed=b.snapshot()[0];assert.equal(b,a);assert.equal(resumed[0],initial[0]);assert.equal(resumed[6],initial[6]);assert.equal(resumed[5],'rolling-passive');assert.ok(resumed[4]>held[4]);
 assert.ok(Math.abs(arc(held,resumed)-15)<.2,'only real empty interval movement; no accumulated blocked time or teleport');
 assert.equal(old.dirty,false,'detached old room no longer receives dirty events');assert.equal(other.dirty,true);
 assert.equal(b.contact(SHARED_TRAFFIC.id,{x:resumed[1],y:0,z:resumed[2]},17000),'unavailable');
});
test('long empty interval catch-up is analytical, finite and restarts reset process-local state only',()=>{
 const w=createBaseTrafficContinuity(),a=room([]),first=w.attach(a,1000);first.tick(1700);const before=first.snapshot()[0];w.detach(a,1700);a.dirty=false;
 const at=1e12,b=room([]),same=w.attach(b,at),current=same.snapshot()[0];assert.equal(same,first);assert.ok(sharedTrafficRow([current]));assert.equal(current[6],SHARED_COURIER_DRIVER.id);
 const expected=sharedTrafficWire((at-1000)*SHARED_TRAFFIC.speed/1000,current[4]);assert.deepEqual(current.slice(0,5),expected,'one bounded analytical long gap, no stepping loops');assert.equal(a.dirty,false);assert.ok(b.dirty);
 const copy=same.snapshot();copy[0][2]=1e12;assert.deepEqual(same.snapshot()[0],current,'wire snapshot detached');
 assert.equal(w.attach(b,at-10000),same);assert.deepEqual(same.snapshot()[0],current,'backwards clock never moves actor');
 const restart=createBaseTrafficContinuity().attach(room([]),at).snapshot()[0];assert.deepEqual(restart.slice(0,5),sharedTrafficWire(0,1),'process restart is explicitly not durable');
 assert.equal(restart[6],current[6]);assert.notDeepEqual(restart,before);
});
test('explicit legacy mode remains independent per room; rollback never selects continuity',()=>{
 const base={CITY_SHARED_TRAFFIC_BASE:'1'};
 assert.deepEqual(sharedTrafficPolicy('xrpl',false,base),{baseDriver:true});
 assert.equal(sharedTrafficPolicy('xrpl',true,{...base,CITY_SHARED_TRAFFIC:'0'}),null);
 assert.equal(sharedTrafficPolicy('solana',true,base),null);
 const opts=sharedTrafficPolicy('xrpl',true,{...base,CITY_SHARED_TRAFFIC:'1',CITY_SHARED_TRAFFIC_CONTACT:'1',CITY_SHARED_TRAFFIC_DRIVER:'1'});
 assert.equal(opts.baseDriver,undefined);
 const first=makeSharedTraffic(()=>{},{...opts,now:1000});first.tick(5000);const next=makeSharedTraffic(()=>{},{...opts,now:5000});assert.notEqual(first,next);assert.equal(next.snapshot()[0][4],1);assert.equal(next.snapshot()[0][5],'rolling');assert.equal(next.snapshot()[0][6],SHARED_COURIER_DRIVER.id);
});

test('base packet generation clock is the exact immutable row revision, not send time or later unchanged/held tick',()=>{
 const w=createBaseTrafficContinuity(),old=room([blocker]),next=room([]);
 const a=w.attach(old,1000),p=a.packet();
 assert.deepEqual(p,{movingTraffic:a.snapshot(),movingTrafficAt:1000});assert.equal(p.movingTraffic[0].length,7);
 a.tick(1000);assert.deepEqual(a.packet(),p);
 a.tick(14000);const held=a.packet();assert.equal(held.movingTrafficAt,14000);assert.equal(held.movingTraffic[0][5],'holding-passive');assert.ok(held.movingTraffic[0][4]>p.movingTraffic[0][4]);
 a.tick(14500);assert.deepEqual(a.packet(),held,'unchanged held revision keeps original generation clock');
 const copy=a.packet();copy.movingTraffic[0][1]=500;copy.movingTrafficAt=0;assert.deepEqual(a.packet(),held);
 w.detach(old,15000);assert.deepEqual(a.packet(),held);const b=w.attach(next,18000),fresh=b.packet();
 assert.equal(fresh.movingTrafficAt,18000);assert.equal(fresh.movingTraffic[0][5],'rolling-passive');assert.ok(fresh.movingTraffic[0][4]>held.movingTraffic[0][4]);assert.ok(Math.abs(arc(held.movingTraffic[0],fresh.movingTraffic[0])-15)<.2);
 b.tick(17000);assert.deepEqual(b.packet(),fresh,'backwards tick leaves identical revision and generation clock');
 const legacy=makeSharedTraffic(()=>{},{now:1000,interaction:true,driver:true});assert.deepEqual(legacy.packet(),{movingTraffic:legacy.snapshot()});
 let layout={},valid=true;const invalid=makeSharedTraffic(()=>{},{baseDriver:true,now:1000,view:()=>layout,validate:()=>valid});
 assert.equal(invalid.packet().movingTrafficAt,1000);valid=false;layout={};invalid.tick(2000);assert.deepEqual(invalid.packet(),{movingTraffic:[]},'no timestamp for absent row');
 valid=true;layout={};invalid.tick(3000);assert.equal(invalid.packet().movingTrafficAt,3000);
});
