import test from 'node:test';
import assert from 'node:assert/strict';
import {createMoveHold,MOVE_HOLD_DELAY,MOVE_HOLD_REPEAT} from './move-hold.mjs';
import {Mine,HUB} from './core.mjs';
test('real safe-hub hold moves one cell immediately then bounded repeat, stops on the unmined wall',()=>{
 const mine=new Mine(0),hold=createMoveHold(),step=t=>mine.move(0,0,1,t);
 assert.ok(hold.begin(1,10,step));assert.deepEqual(mine.pos,{...HUB,z:1});
 assert.equal(hold.advance(10+MOVE_HOLD_DELAY-1),false);
 assert.ok(hold.advance(10+MOVE_HOLD_DELAY));assert.deepEqual(mine.pos,{...HUB,z:2});
 assert.ok(hold.advance(10+MOVE_HOLD_DELAY+MOVE_HOLD_REPEAT));assert.deepEqual(mine.pos,{...HUB,z:2});
 assert.match(mine.note,/Blocked/);assert.equal(hold.active,false);assert.equal(hold.advance(99999),false);
 assert.deepEqual([mine.edits.size,mine.bag(),mine.credits,mine.tier,mine.pending],[0,0,0,0,null]);
});
test('one pointer owns movement; release/cancel prevents delayed step and a stale pointer cannot cancel a new hold',()=>{
 const mine=new Mine(0),hold=createMoveHold(),step=t=>mine.move(1,0,0,t);
 assert.ok(hold.begin(1,1,step));assert.equal(hold.begin(2,10,step),false);
 assert.equal(hold.stop(2),false);assert.equal(hold.stop(1),true);assert.equal(hold.advance(1000),false);
 assert.deepEqual(mine.pos,{...HUB,x:1});
 mine.surface(1000);
 assert.ok(hold.begin(2,1001,step));assert.equal(hold.stop(1),false);assert.equal(hold.active,true);
 assert.ok(hold.stop());assert.equal(hold.advance(4000),false);assert.deepEqual(mine.pos,{...HUB,x:1});
});
test('delayed display frames cannot execute a burst or make up movement',()=>{
 let steps=0;const hold=createMoveHold(),step=()=>{steps++;return true;};
 assert.ok(hold.begin(9,0,step));assert.equal(steps,1);
 assert.ok(hold.advance(1500));assert.equal(steps,2);assert.equal(hold.advance(1500),false);
 assert.equal(hold.advance(1500+MOVE_HOLD_REPEAT-1),false);
 assert.ok(hold.advance(1500+MOVE_HOLD_REPEAT));assert.equal(steps,3);
});
