import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCitySeat,citySeatPose as pose, SEAT_HANDOFF_SECONDS as end} from './city-seat-handoff.mjs';
test('door opens before the NPC clears the seat; player finishes after both moves',()=>{
 assert.deepEqual(pose(0),{door:0,exit:0,stumble:0,seat:0,done:false});
 assert.ok(pose(.25).door>.8 && pose(.25).exit===0);
 assert.ok(pose(.64).exit>.6 && pose(.64).seat===0);
 assert.ok(pose(.95).door===1 && pose(.95).seat>0);
 assert.ok(pose(end).done && pose(end).seat===1 && pose(end).door===0);
 for(let i=0;i<100;i++) for(const key of ['door','exit','stumble','seat']) assert.ok(pose(i/70)[key]>=0 && pose(i/70)[key]<=1);
});

test('a stalled render still shows at least one door-open step-out frame',()=>{
 let t=0, visible=false;
 for(let i=0;i<10;i++){
  t=advanceCitySeat(t,i===0?1.9:.5);
  const p=pose(t);
  if(p.door>.7&&p.exit>.6&&!p.done)visible=true;
 }
 assert.ok(visible);
 assert.ok(pose(t).done);
});

test('slow render frames preserve the visible handoff beat without discarding elapsed time',()=>{
 let t=0;
 // Two late frames model a blocked render (real observed gap ~3s).
 const elapsed=[2.9,2.95];
 t=advanceCitySeat(t,elapsed[0]-t);
 assert.ok(pose(t).door>.7 && pose(t).exit>.6 && !pose(t).done);
 t=advanceCitySeat(t,elapsed[1]-t);
 assert.equal(t,end);
 assert.ok(pose(t).done);
 // At normal frame rates the original nominal handoff duration is preserved.
 t=0;
 for(let i=1;i<=82;i++)t=advanceCitySeat(t,i/60-t);
 assert.equal(t,end);
});
