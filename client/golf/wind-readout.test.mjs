import assert from 'node:assert/strict';
import test from 'node:test';
import {windReadout} from './wind-readout.mjs';
test('exact eight relative wind sectors, moving arrow and accessible direction',()=>{
 const rows=[
  [{x:0,z:3},'Tailwind','tailwind'],[{x:3,z:3},'Tail/right','tailwind and left-to-right crosswind'],
  [{x:3,z:0},'Cross right','left-to-right crosswind'],[{x:3,z:-3},'Head/right','headwind and left-to-right crosswind'],
  [{x:0,z:-3},'Headwind','headwind'],[{x:-3,z:-3},'Head/left','headwind and right-to-left crosswind'],
  [{x:-3,z:0},'Cross left','right-to-left crosswind'],[{x:-3,z:3},'Tail/left','tailwind and right-to-left crosswind']
 ];
 for(const [w,short,long] of rows){
  const snapshot=JSON.stringify(w),r=windReadout(w,0);
  assert.equal(r.short,short);assert.equal(r.long,long);assert.equal(r.speed,Math.hypot(w.x,w.z).toFixed(1));
  assert.equal(r.degrees,Math.atan2(w.x,w.z)*180/Math.PI);assert.equal(JSON.stringify(w),snapshot);
  assert.equal(windReadout(w,360).short,short);
 }
});
test('rotating aim rotates relative cue, not physical vector or shot inputs',()=>{
 const w={x:0,z:3};
 assert.equal(windReadout(w,90).short,'Cross left');
 assert.equal(windReadout(w,180).short,'Headwind');
 assert.equal(windReadout(w,-90).short,'Cross right');
 assert.equal(windReadout(w,45).short,'Tail/left');
 assert.equal(windReadout(w,90).degrees,-90);
 assert.deepEqual(w,{x:0,z:3});
});
test('calm and invalid inputs do not report invented direction',()=>{
 assert.deepEqual(windReadout({x:0,z:0},-135),{short:'Calm',long:'calm',speed:'0.0',degrees:0});
 assert.equal(windReadout(null,0),null);assert.equal(windReadout({x:Infinity,z:2},0),null);
 assert.equal(windReadout({x:3,z:2},NaN),null);
});
