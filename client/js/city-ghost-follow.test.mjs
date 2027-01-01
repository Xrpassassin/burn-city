import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGhostFollower} from './city-ghost-core.mjs';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const zero={x:0,y:0,z:0};
test('idle companion remains at side and behind, summoned moves forward, reset follows immediately',()=>{
 const f=createGhostFollower();let r=f.step({player:zero,yaw:0,dt:1/60,time:0,reducedMotion:true});
 assert.equal(r.pos.x,1.18);assert.equal(r.pos.z,.55);
 for(let i=0;i<90;i++)r=f.step({player:zero,yaw:0,dt:1/60,time:i/60,open:true,reducedMotion:true});
 assert.ok(r.pos.z<-1.3);assert.ok(Math.abs(r.pos.x-.85)<.01);
 f.reset();r=f.step({player:{x:800,y:0,z:-500},yaw:0,dt:1/60,time:5,reducedMotion:true});
 assert.ok(distance(r.pos,{x:800,z:-500})<1.5);
});
test('real motion direction, turns, stop and speed catch-up preserve visual leash',()=>{
 for(const dt of [1/20,1/30,1/60,1/120]){
  const f=createGhostFollower(),p={x:0,y:0,z:0};let t=0,r;
  for(let k=0;k<Math.round(12/dt);k++){
   t+=dt;let dir=t<3?[0,-1]:t<6?[1,0]:t<9?[0,1]:[0,0];p.x+=dir[0]*8*dt;p.z+=dir[1]*8*dt;
   const prev={...p};r=f.step({player:p,yaw:Math.atan2(-dir[0],-dir[1]),dt,time:t,reducedMotion:false});
   assert.deepEqual(p,prev);assert.ok(distance(r.pos,p)>=.819999&&distance(r.pos,p)<=4.500001);
   assert.ok(r.pos.y>1.7&&r.pos.y<2.2);
   if(t>1&&t<2.8)assert.ok(r.pos.z>p.z+.8);
   if(t>4.4&&t<5.9)assert.ok(r.pos.x<p.x-.5);
  }
  assert.ok(distance(r.pos,p)<1.6);
 }
});
test('reduced motion has no bob, invalid input hides until reset, large jump snaps only local visual',()=>{
 const f=createGhostFollower();
 let r=f.step({player:zero,yaw:0,dt:1/60,time:0,reducedMotion:true});
 const orig={...r.pos};
 for(let i=1;i<240;i++){r=f.step({player:zero,yaw:0,dt:1/60,time:i/60,reducedMotion:true});assert.deepEqual(r.pos,orig);}
 assert.equal(f.step({player:{x:NaN,y:0,z:0}}),null);
 r=f.step({player:{x:50,y:2,z:50},yaw:0,time:5,dt:.03});assert.ok(distance(r.pos,{x:50,z:50})<1.5);
 r=f.step({player:{x:-50,y:0,z:-50},yaw:0,time:6,dt:.03});assert.ok(distance(r.pos,{x:-50,z:-50})<1.5);
});
