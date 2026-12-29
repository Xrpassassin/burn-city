import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createFlightTrace} from './flight-trace.mjs';
import {createPractice,bearing,WINDS} from './physics.mjs';
import {SEVEN_HOLES} from './course.mjs';
const camera=new THREE.PerspectiveCamera(58,1,.04,500);
camera.position.set(0,8,-16);camera.lookAt(0,1,0);camera.updateMatrixWorld();
function assertEmpty(trace){
 const s=trace.snapshot();
 assert.equal(s.visible,false);assert.equal(s.points,0);assert.equal(s.vertices,0);
}
test('actual live flight, bounded finite ribbon, no simulation mutation, first landing clears',()=>{
 for(const h of SEVEN_HOLES){
  const trace=createFlightTrace(),game=createPractice({course:h,wind:WINDS[0]});
  assertEmpty(trace);trace.update(game.state,camera);assertEmpty(trace);
  assert.ok(game.start('5i',bearing(h.tee,h.pin),95,{spin:'roll',shape:.4}));
  const copy=createPractice({course:h,wind:WINDS[0]});copy.start('5i',bearing(h.tee,h.pin),95,{spin:'roll',shape:.4});
  let seen=false;
  for(let i=0;i<2500&&['swing','moving'].includes(game.state.phase);i++){
   game.advance(1/120);copy.advance(1/120);
   trace.update(game.state,camera);
   assert.deepEqual(game.state,copy.state);
   const s=trace.snapshot();
   if(s.visible){
    seen=true;assert.ok(s.points<=14&&s.vertices<=84);
    assert.deepEqual(s.last,[game.state.ball.x,game.state.ball.y+.015,game.state.ball.z]);
    assert.ok(trace.mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(trace.mesh.geometry.attributes.color.array.every(Number.isFinite));
    assert.equal(game.state.shot.landings,0);
    assert.ok(Math.hypot(...s.first.map((x,i)=>x-s.last[i]))<=9.000001);
   }else if(game.state.phase!=='moving'||game.state.grounded||game.state.shot?.landings>0)assertEmpty(trace);
  }
  assert.ok(seen);
  assertEmpty(trace);trace.mesh.geometry.dispose();trace.mesh.material.dispose();
 }
});
test('same shot time is idempotent; cancel, new shot, penalty, rolling and stale state clear',()=>{
 const trace=createFlightTrace(), game=createPractice();
 game.start('putter',0,60);game.advance(.25);game.advance(.25);game.advance(.25);trace.update(game.state,camera);assertEmpty(trace);
 const shot={id:'driver',landings:0};
 const s={ball:{x:1,y:2,z:3},shotElapsed:1,shot,phase:'moving',grounded:false};
 trace.update(s,camera);assert.equal(trace.snapshot().points,1);
 s.shotElapsed+=.1;s.ball.z+=2;trace.update(s,camera);
 assert.ok(trace.snapshot().visible);
 const a=trace.snapshot();trace.update(s,camera);assert.deepEqual(a,trace.snapshot());
 s.shotElapsed+=.2;s.ball.z+=2;s.shot={...shot};trace.update(s,camera);
 assert.equal(trace.snapshot().points,1);assert.equal(trace.snapshot().visible,false);
 s.shotElapsed+=.2;s.ball.z+=2;trace.update(s,camera);
 assert.ok(trace.snapshot().visible);
 s.shotElapsed-=1;trace.update(s,camera);assert.equal(trace.snapshot().points,1);
 s.phase='ready';s.shot.outOfBounds=true;s.ball={x:0,y:0,z:0};trace.update(s,camera);assertEmpty(trace);
 s.phase='moving';s.ball.x=NaN;trace.update(s,camera);assertEmpty(trace);
});
