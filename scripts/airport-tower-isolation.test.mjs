import test from 'node:test';
import assert from 'node:assert/strict';
import {assertTowerSpatialScope,assertTowerRepeats} from './airport-tower-isolation.mjs';
// Exact reported numeric evidence from #1269 hosted job164239469926,
// artifact18361322619 (mobile-daylight-isolation.json). The old run didn't
// record both same-state repeats, so it is only spatial evidence.
const hosted={
  width:331,height:717,totalChanged:34284,insideChanged:33479,outsideChanged:805,
  outsideMax:1,outsideGt1:0,outsideGt2:0,
  raw:{totalChanged:31770,insideChanged:31770,outsideChanged:0,outsideMax:0,outsideGt1:0,outsideGt2:0},
};
test('actual hosted one-LSB composite distribution passes strict spatial gate but not missing repeat evidence',()=>{
  assert.ok(hosted.outsideChanged>hosted.width*hosted.height*.001);
  assert.doesNotThrow(()=>assertTowerSpatialScope(hosted));
  assert.throws(()=>assertTowerRepeats(hosted),/exact same-state/);
});
test('one raw pixel outside fails even when composite one-LSB',()=>{
  const q=structuredClone(hosted);q.raw.outsideChanged=1;q.raw.totalChanged++;q.raw.outsideMax=1;
  assert.throws(()=>assertTowerSpatialScope(q),/strict raw/);
});
test('one meaningful composite channel change fails even at a tiny count',()=>{
  const q=structuredClone(hosted);q.outsideChanged=1;q.totalChanged=q.insideChanged+1;q.outsideMax=2;q.outsideGt1=1;
  assert.throws(()=>assertTowerSpatialScope(q),/one 8-bit LSB/);
});
test('both mask states must repeat byte-exactly in raw and composite',()=>{
  const q={repeats:{compositeGraded:true,compositeUngraded:true,rawGraded:true,rawUngraded:true}};
  assert.doesNotThrow(()=>assertTowerRepeats(q));
  for(const k of Object.keys(q.repeats))assert.throws(()=>assertTowerRepeats({repeats:{...q.repeats,[k]:false}}),/exact same-state/);
});
test('actual local tower change is required, and counts cannot disguise malformed reports',()=>{
  const q=structuredClone(hosted);q.raw.totalChanged=q.raw.insideChanged=0;
  assert.throws(()=>assertTowerSpatialScope(q),/actual local visible/);
  assert.throws(()=>assertTowerSpatialScope({...hosted,totalChanged:hosted.totalChanged-1}));
  assert.throws(()=>assertTowerSpatialScope({...hosted,outsideMax:NaN}));
});
