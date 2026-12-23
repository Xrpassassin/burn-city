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
