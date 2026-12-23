'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {makeResidents,checkedRoute}=require('./city-residents');
test('actual preview corridor and footprint are clear',()=>assert.equal(checkedRoute(),true));
test('room shared revisions, bounded route, idle and no duplicate dirty snapshots',()=>{
  let marked=0,v=1,valid=true;
  const a=makeResidents(()=>marked++,{now:1000,view:()=>({v}),map:()=>valid,blocked:()=>false});
  const start=a.snapshot()[0];assert.deepEqual(start.slice(0,4),['calloway',-9,0,54]);
  a.tick(1000);assert.equal(marked,1);
  a.tick(2875);assert.equal(a.snapshot()[0][1],-7.5);assert.ok(a.snapshot()[0][6]>start[6]);
  a.tick(4750);assert.equal(a.snapshot()[0][1],-6);assert.equal(a.snapshot()[0][5],0);
  const n=marked;a.tick(5000);assert.equal(marked,n);
  a.tick(8000);assert.ok(a.snapshot()[0][1]<-6);assert.equal(a.snapshot()[0][5],1);
  const copy=a.snapshot();copy[0][1]=999;assert.notEqual(a.snapshot()[0][1],999);
  valid=false;v++;a.tick(8100);assert.deepEqual(a.snapshot(),[]);
  const bad=marked;a.tick(8101);assert.equal(marked,bad);
  valid=true;v++;a.tick(8200);assert.equal(a.snapshot()[0][0],'calloway');
});
test('blocked or unmapped corridor fails closed',()=>{
  assert.equal(checkedRoute({map:()=>false,blocked:()=>false}),false);
  assert.equal(checkedRoute({map:()=>true,blocked:()=>true}),false);
});
test('shared confrontation validates the actual current resident, freezes only its route, then recovers continuously',()=>{
  let v=1,valid=true,wall=false;
  const a=makeResidents(()=>{}, {now:1000,view:()=>({v}),map:()=>valid,blocked:()=>wall});
  a.tick(2875);const before=a.snapshot()[0];assert.equal(before[1],-7.5);
  const near={x:-7.5,y:0,z:55.2};
  assert.equal(a.confront('fake',near,2875),false);
  assert.equal(a.confront('calloway',{x:90,y:0,z:55.2},2875),false);
  assert.equal(a.confront('calloway',{...near,y:2},2875),false);
  wall=true;assert.equal(a.confront('calloway',near,2875),false);wall=false;
  assert.equal(a.confront('calloway',near,2875),true);
  const hit=a.snapshot()[0];assert.equal(hit[7],'startled');assert.equal(hit[1],before[1]);assert.equal(hit[5],0);assert.equal(hit[4],0);assert.ok(hit[6]>before[6]);
  assert.equal(a.confront('calloway',near,3200),false);
  a.tick(6374);assert.deepEqual(a.snapshot()[0],hit);
  a.tick(6375);const recovery=a.snapshot()[0];assert.equal(recovery[7],'normal');assert.equal(recovery[1],before[1]);assert.equal(recovery[5],1);
  a.tick(6875);assert.ok(a.snapshot()[0][1]>recovery[1]);assert.ok(a.snapshot()[0][1]-recovery[1]<.5);
  valid=false;v++;assert.equal(a.confront('calloway',near,7000),false);assert.deepEqual(a.snapshot(),[]);
});
