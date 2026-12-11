import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roverPilotEnabled, positionClear, stepRover, nearbySpot } from './rover-pilot.mjs';

test('range is an explicit unrecorded Ash Field route, never a funded/co-op/visit/gear session', () => {
  const base = 'vehicle=rover&sector=ash-field&coop=0&practice=0';
  const enabled = v=>roverPilotEnabled(new URLSearchParams(v));
  assert.equal(enabled(base),true);
  for (const part of ['token=abcdef','visit=abc','loadout=lab']) assert.equal(enabled(base+'&'+part),false);
  for (const [old,x] of [['ash-field','burn-drift'],['coop=0','coop=1'],['practice=0','practice=1'],['vehicle=rover','vehicle=tank']]) assert.equal(enabled(base.replace(old,x)),false);
});
test('driving input is bounded; hard avoidance for cover and map edge, and only clear exit locations',()=>{
  const map = { rocks:[{x:0,z:-4,r:1}] }, field=18, car={x:0,z:0,yaw:0};
  stepRover(car,map,field,100,0,99);
  assert.ok(car.z < 0 && car.z >= -.40,'speed and frame time are bounded');
  for(let i=0;i<30;i++) stepRover(car,map,field,1,0,.05);
  assert.ok(car.z >= -1.35,'nose stops before rock');
  const stopped=car.z;
  stepRover(car,map,field,-1,1,.05);
  assert.ok(car.z > stopped && car.yaw>0,'reverse and steering work');
  Object.assign(car,{x:0,z:16.3,yaw:Math.PI});
  stepRover(car,map,field,1,0,.05);
  assert.equal(car.z,16.3,'field edge is a hard limit');
  const exit = nearbySpot(car,map,field,2.35,.55,Math.PI/2);
  assert.ok(exit && positionClear(map,field,exit.x,exit.z,.55));
  assert.equal(nearbySpot(car,{rocks:[{x:0,z:16.3,r:8}]},field,2.35,.55,Math.PI/2),null);
});
