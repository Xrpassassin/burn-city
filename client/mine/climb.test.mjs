import assert from 'node:assert/strict';
import {Mine,CELL,HUB,CLIMB_SPEED,CLIMB_FRAME_MAX,firstHit,key} from './core.mjs';
const m=new Mine(0),forward=[0,0,1],foot=[0,-Math.SQRT1_2,Math.SQRT1_2],down=[0,-1,0];
function dig(dir){assert.ok(m.begin(dir,m.now+1),m.note);const result=m.finish(dir,m.pending.finish);assert.ok(result);return result;}
assert.equal(m.beginClimb(1),false,'protected safe hub floor never climbable');assert.equal(m.beginClimb(-1),false,'protected ceiling never climbable');assert.equal(m.beginClimb(2),false,'no multi-cell vertical injection');assert.equal(m.depthM,HUB.d*CELL);
dig(forward);assert.ok(m.move(0,0,1));assert.ok(m.move(0,0,1));dig(foot);assert.ok(m.move(0,0,1));assert.deepEqual(m.pos,{x:0,d:2,z:3});
assert.equal(m.beginClimb(1),false,'next floor still solid');assert.ok(m.clearAtDepth(0,3,4.5));assert.equal(m.clearAtDepth(0,3.01,4.5),false,'lower foot enters next solid before snapped center');
dig(down);const before=m.snapshot();assert.ok(m.begin(forward,m.now+1));assert.ok(m.beginClimb(1,m.now+1));assert.equal(m.pending,null,'accepted climb discards pending ore strike');
assert.equal(m.climbStep(NaN,m.now+1),false);assert.ok(m.climbStep(100,m.now+1));assert.ok(m.depthM>3&&m.depthM<3+CLIMB_SPEED*CLIMB_FRAME_MAX+1e-9);assert.deepEqual(m.eye(),[0,-m.depthM+1.05,4.5]);assert.equal(m.target(forward)?.dist,firstHit((...p)=>m.cell(...p),m.eye(),forward)?.dist);
assert.equal(m.walk(0,.2,m.now+1),false);assert.equal(m.move(0,1,0,m.now+1),false);assert.equal(m.begin(down,m.now+1),false);assert.equal(m.finish(down,m.now+2000),null);assert.equal(m.sell(),0);assert.equal(m.upgrade(),false);
const samples=[];while(m.climb){assert.ok(m.climbStep(.05,m.now+50));const s=m.snapshot();samples.push(s.depthM);assert.ok(s.clear&&m.climbHandhold(s.depthM));assert.equal(m.eye()[1],-s.depthM+1.05);}
assert.ok(samples.length>5);assert.equal(m.depthM,4.5);assert.equal(m.pos.d,3);assert.equal(m.bag(),before.bag);assert.equal(m.edits.size,before.edits);assert.equal(m.beginClimb(1),false,'second floor not excavated');
assert.ok(m.beginClimb(-1));while(m.climb)assert.ok(m.climbStep(.05,m.now+50));assert.equal(m.depthM,3);assert.equal(m.pos.d,2);assert.deepEqual(m.world,before.world);
assert.ok(m.beginClimb(1));assert.ok(m.climbStep(.05,m.now+50));m.surface();assert.equal(m.climb,null);assert.equal(m.depthM,HUB.d*CELL);assert.deepEqual(m.pos,HUB);assert.equal(m.bag(),before.bag);
// Re-enter using real earlier excavation and simulate the unchanged 30-min
// epoch crossing while on a rock face. Neither cargo nor tier is modified.
assert.ok(m.move(0,0,1));assert.ok(m.move(0,0,1));assert.ok(m.move(0,0,1));assert.ok(m.beginClimb(1));assert.ok(m.climbStep(.05,m.now+50));const oldEpoch=m.epoch;assert.ok(m.advance(m.deadline));assert.equal(m.climb,null);assert.equal(m.depthM,HUB.d*CELL);assert.equal(m.epoch,oldEpoch+1);assert.equal(m.bag(),before.bag);assert.equal(m.edits.size,0);
// Explicit synthetic CPU geometry guard only: a wide cleared room may have
// open head/feet, but without a nearby solid handhold it cannot be climbed.
const wide=new Mine(0);for(let x=7;x<=9;x++)for(let z=7;z<=9;z++)for(let d=4;d<=7;d++)wide.edits.add(key(x,d,z));wide.setWorld(8*CELL,8*CELL,5);
assert.ok(wide.clearAtDepth(8*CELL,6*CELL,8*CELL));assert.equal(wide.climbHandhold(5*CELL),false);assert.equal(wide.beginClimb(1),false);assert.match(wide.note,/handhold/);assert.equal(wide.depthM,5*CELL);
wide.setWorld(9*CELL+.5,8*CELL,5);assert.ok(wide.climbHandhold(5*CELL));assert.ok(wide.beginClimb(1));while(wide.climb)assert.ok(wide.climbStep(.05,wide.now+50));assert.equal(wide.depthM,6*CELL);assert.ok(wide.snapshot().clear);
console.log('Climb core PASS: real ore shaft, swept vertical volume, handhold/no flight, exact ray/receipt, bounded step, ascent, protected hub, Surface and reset.');
