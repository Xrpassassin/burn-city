import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleGear, gearSlotAt, gearSlotPosition, gearSectorPath, gearKitSlotPosition, visiblePreviewVehicles } from './city-gear-wheel.mjs';
const gear = Array.from({length:10},(_,i)=>({id:'gear-'+i,label:'Gear '+i}));

test('the wheel cannot display unowned gear, inherited keys, duplicates or malformed data',()=>{
  assert.deepEqual(visibleGear([...gear, gear[2], {id:'bad',label:12},null],['gear-2','bad','constructor']),[gear[2]]);
  assert.deepEqual(visibleGear(gear,null),[]);
});

test('slot order remains deterministic, and excess slots do not crowd the wheel',()=>{
  assert.deepEqual(visibleGear(gear,[...gear].reverse().map(item=>item.id)),gear.slice(0,8));
});

test('drag sorts clockwise from up and ignores short or malformed swipes',()=>{
  assert.equal(gearSlotAt(0,0,8),-1);
  assert.equal(gearSlotAt(12,-12,8),-1);
  assert.equal(gearSlotAt(0,-42,8),0);
  assert.equal(gearSlotAt(42,-42,8),1);
  assert.equal(gearSlotAt(42,0,8),2);
  assert.equal(gearSlotAt(0,42,2),1);
  assert.equal(gearSlotAt(-42,-42,8),7);
  assert.equal(gearSlotAt(Infinity,0,4),-1);
  assert.equal(gearSlotAt(0,-151,4,150),-1);
  assert.equal(gearSlotAt(0,-150,4,150),0);
});


test('sector geometry and button position share the actual clockwise drag mapping',()=>{
  for(const n of [2,3,4,9])for(let i=0;i<n;i++){
    const p=gearSlotPosition(i,n);
    assert.equal(gearSlotAt(p.x-50,p.y-50,n),i);
    assert.match(gearSectorPath(i,n),/^M .* A 48 48 .* L .* A 24 24 .* Z$/);
  }
  assert.deepEqual(gearSlotPosition(0,4),{x:50,y:15});
  assert.ok(Math.abs(gearSlotPosition(1,4).x-85)<1e-9);
  assert.equal(new Set(Array.from({length:4},(_,i)=>gearSectorPath(i,4))).size,4);
});
test('interstitial tap-only kit actions do not replace clockwise weapon targets',()=>{
  const main=Array.from({length:4},(_,i)=>gearSlotPosition(i,4));
  const extras=Array.from({length:4},(_,i)=>gearSlotPosition(i,4,40,.5));
  assert.ok(extras.every(p=>main.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>25)));
  assert.ok(extras.every(p=>Math.hypot(p.x-50,p.y-50)>39));
});


test('two secondary weapon kit actions balance opposite interstitial arcs',()=>{
  const a=gearKitSlotPosition(0,4,2),b=gearKitSlotPosition(1,4,2);
  assert.ok(Math.abs(a.x+b.x-100)<1e-9&&Math.abs(a.y+b.y-100)<1e-9);
});
test('vehicle preview choices are only the caller catalog, stable and nonduplicated',()=>{
  const a={id:'vesper',label:'Vesper'},b={id:'vigil',label:'Vigil'};
  assert.deepEqual(visiblePreviewVehicles([a,b,a,{id:'bad',label:3},null]),[a,b]);
  assert.deepEqual(visiblePreviewVehicles(null),[]);
});
