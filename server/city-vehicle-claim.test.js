'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const { makeCityVehicles }=require('./city-vehicle-claim');
const { CITY_CURB_FLEET }=require('../client/js/city-curb-fleet.mjs');
const now=100000;
const fleet=(bays=CITY_CURB_FLEET)=>makeCityVehicles({bays,startWanted:c=>!c.block,mark:()=>{}});
const citizen=(id,b,n=now)=>({id,x:b.x+2.15*Math.cos(b.yaw),y:0,z:b.z-2.15*Math.sin(b.yaw),md:'w',seen:true,posAt:n});

test('private IDs, out of reach, roof, stale pose, moving modes and failed Wanted activation cannot take a public car',()=>{
 const park=CITY_CURB_FLEET[0], f=fleet(), p=citizen(1,park);
 for(const [id,o] of [[park.id,{x:p.x+30}],[park.id,{y:4}],['owned-car-1',{}],[park.id,{posAt:1}],[park.id,{sh:[1,2,3]}],[park.id,{j:true}],[park.id,{b:true}],[park.id,{block:true}]]) {
  const q={...p,...o};A.equal(f.claim(q,id,now,q),false);
 }
 A.deepEqual(f.snapshot(),[]);
});

test('same curb car can have only one claimant even in simultaneous requests and one player cannot claim two',()=>{
 const f=fleet(),b=CITY_CURB_FLEET[0],a=citizen(1,b),other=citizen(2,b);
 A.equal(f.claim(a,b.id,now,a),true);
 A.equal(f.claim(other,b.id,now,other),false);
 const b2=CITY_CURB_FLEET[14];
 A.equal(f.claim(a,b2.id,now,citizen(a.id,b2)),false);
 A.equal(f.driver(a.id).bay,b);
 A.equal(f.snapshot()[0][1],a.id);
});

test('driving changes the same public car only after the seat transition, with finite poses and bounded speed',()=>{
 const b=CITY_CURB_FLEET[12],p=citizen(1,b),f=fleet();A.ok(f.claim(p,b.id,now,p));
 A.equal(f.move(p,[b.x,b.z,b.yaw],now+100),null);
 A.equal(f.move(p,[NaN,b.z,b.yaw],now+1310),null);
 A.equal(f.move(p,[b.x+100,b.z,b.yaw],now+1310),null);
 A.equal(f.move(p,[b.x,b.z,b.yaw+Math.PI],now+1310),null);
 A.equal(f.move({id:2},[b.x,b.z,b.yaw],now+1310),null);
 A.equal(f.move(p,[b.x+1,b.z,b.yaw],now+1310,()=>false),null);
 A.equal(f.snapshot()[0][2],b.x);
 const m=f.move(p,[b.x+1,b.z,b.yaw],now+1310);A.ok(m);A.equal(m.bay,b);
 A.deepEqual(f.snapshot()[0].slice(0,4),[b.id,p.id,b.x+1,b.z]);
});

test('disconnect, ordinary exit and inactivity unlock the bay and reset it without duplicating cars',()=>{
 const f=fleet(),b=CITY_CURB_FLEET.at(-1),p=citizen(1,b);
 A.ok(f.claim(p,b.id,now,p));
 A.ok(f.release(p.id,now+1,true));f.tick(now+1);A.equal(f.snapshot().length,0);
 A.ok(f.claim(p,b.id,now+2,p));
 f.tick(now+3503);A.ok(f.driver(p.id),'the slow-render handoff still holds the initial seat safely');
 f.tick(now+7003);A.equal(f.driver(p.id),undefined);
 A.equal(f.snapshot()[0][1],0);
 f.tick(now+53000);A.equal(f.snapshot().length,0);
 const q=citizen(2,b,now+53000);A.ok(f.claim(q,b.id,now+53001,q));
 const moveAt=now+54400;
 A.ok(f.move(q,[b.x,b.z,b.yaw],moveAt));
 f.tick(moveAt+3501);A.equal(f.driver(q.id),undefined,'ordinary driving heartbeat retains the original timeout');
});

test('parked fleet covers the central hub and all outer city sectors with several model families',()=>{
 A.equal(new Set(CITY_CURB_FLEET.map(b=>b.id)).size,CITY_CURB_FLEET.length);
 A.ok(CITY_CURB_FLEET.some(b=>Math.hypot(b.x,b.z)<50));
 const outer=CITY_CURB_FLEET.filter(b=>Math.hypot(b.x,b.z)>195);
 A.equal(outer.length,8);
 A.equal(new Set(outer.map(b=>Math.round((4*Math.atan2(b.z,b.x)/Math.PI+8)%8)%8)).size,8);
 A.ok(new Set(CITY_CURB_FLEET.map(b=>b.type)).size>=6);
});

test('active-only curb claim forwards its guard before creating any lease',()=>{
 const calls=[],b=CITY_CURB_FLEET[0],p=citizen(1,b);
 const f=makeCityVehicles({mark:()=>{},startWanted:(c,n,activeOnly)=>{calls.push([c.id,n,activeOnly]);return !activeOnly;}});
 A.equal(f.claim(p,b.id,now,p,true),false);
 A.deepEqual(f.snapshot(),[]);
 A.equal(f.claim(p,b.id,now,p),true);
 A.deepEqual(calls,[[p.id,now,true],[p.id,now,false]]);
});

test('actual occupied curb grant carries one bounded observer handoff receipt, never on denial or repeat of same vacated car',()=>{
 const f=fleet(),b=CITY_CURB_FLEET[21],a=citizen(1,b),other=citizen(2,b);
 A.equal(f.claim({...a,block:true},b.id,now,a),false);A.deepEqual(f.snapshot(now),[]);
 A.ok(f.claim(a,b.id,now,a));A.equal(f.claim(other,b.id,now,other),false);
 const [r]=f.snapshot(now+333);A.deepEqual(r.slice(0,6),[b.id,1,b.x,b.z,b.yaw,1]);
 A.deepEqual(r[6],[now,333,1,b.x,b.z,b.yaw]);
 A.deepEqual(f.snapshot(now+333),[r]); // both peer packets share exact receipt
 A.ok(f.move(a,[b.x+.5,b.z,b.yaw],now+1500));
 A.deepEqual(f.snapshot(now+1600)[0][6],[now,1600,1,b.x,b.z,b.yaw]);
 f.tick(now+4000);A.equal(f.snapshot(now+4000)[0].length,6);
 A.ok(f.release(a.id,now+4001));A.ok(f.claim({...other,posAt:now+4002},b.id,now+4002,other));
 A.equal(f.snapshot(now+4002)[0].length,6,'vacated vehicle has no second NPC');
 A.ok(f.release(other.id,now+4003,true));f.tick(now+4003);
 A.deepEqual(f.snapshot(now+4003),[]);
 A.ok(f.claim({...a,posAt:now+4004},b.id,now+4004,a));
 A.ok(f.snapshot(now+4004)[0][6]);
 A.ok(f.release(a.id,now+4005,true));A.equal(f.snapshot(now+4005)[0].length,6,'release clears receipt immediately');
 const empty=CITY_CURB_FLEET[1],p=citizen(3,empty);
 A.ok(f.claim(p,empty.id,now,p));A.equal(f.snapshot(now).find(r=>r[0]===empty.id).length,6,'unoccupied bay does not invent driver');
});
