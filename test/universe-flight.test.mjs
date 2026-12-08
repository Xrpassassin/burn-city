import assert from 'node:assert/strict';
import {test} from 'node:test';
import { landingBodies, loadLandingBodies, departureFrom } from '../client/js/universe-flight.mjs';
import { BODIES, boundsPull, nearestPrompt, surfaceDistance, approachPoint, spaceState, advanceSpaceFlight } from '../client/js/space-roam-core.mjs';
test('routes fail closed and only known pilot planets can be enabled', async()=>{
 assert.deepEqual(await loadLandingBodies(async()=>({ok:false})),[]);
 assert.deepEqual(await loadLandingBodies(async()=>{throw Error('offline')}),[]);
 assert.deepEqual(await loadLandingBodies(async()=>({ok:true,json:async()=>({landingCities:['sui','base','__proto__']})})),[landingBodies[1]]);
});
test('pilot worlds are separate, selectable, and safe to approach and depart',()=>{
 assert.equal(landingBodies.length,2);
 for(const b of landingBodies){
  const departure=departureFrom(b);
  assert.equal(boundsPull(departure),0);
  assert.equal(nearestPrompt(departure,0,[...BODIES,...landingBodies])?.id,b.id);
  assert.ok(surfaceDistance(b,departure)>b.margin);
  assert.ok(Math.abs(surfaceDistance(b,approachPoint(departure,b,b.radius,70,1))-70)<1e-8);
  const f=advanceSpaceFlight(spaceState({x:b.x,y:b.y,z:b.z+10},0,0,0),.03,{},0,[...BODIES,...landingBodies]);
  assert.equal(f.bumped,true); assert.ok(surfaceDistance(b,f)>=b.margin-1e-8);
 }
});
