import test from 'node:test';
import assert from 'node:assert/strict';
import { FORECOURT as F, terminalTrip, yieldsAtCrossing } from './airport-forecourt.mjs';

test('every pickup approaches along pavement, circulates east to west and exits in the other lane',()=>{
  for(const stop of F.pickup){
    const {path,stopAt}=terminalTrip(stop);
    assert.deepEqual(path[0],[3,F.entranceZ]);
    assert.deepEqual(path.at(-1),[-3,F.entranceZ]);
    assert.deepEqual(path[stopAt],[stop,F.curbZ-3]);
    assert(path[stopAt-1][0]>stop && path[stopAt+1][0]<stop);
    path.slice(1).forEach(([x,z],i)=>assert(x===path[i][0]||z===path[i][1],'no across-lane diagonals'));
  }
});
test('bollards leave both crossing aisles and the central approach clear',()=>{
  for(const x of [0,...F.crossings]) assert(F.bollards.every(b=>Math.abs(x-b)>4));
});
test('cars yield before the crossing to a nearby walker, not to flying, distant, or passed players',()=>{
  const z=F.curbZ-3, car={x:47,z};
  assert(yieldsAtCrossing(car,-1,{x:42,y:.3,z},z));
  assert(!yieldsAtCrossing(car,-1,{x:42,y:8,z},z));
  assert(!yieldsAtCrossing(car,-1,{x:42,y:.3,z:z+15},z));
  assert(!yieldsAtCrossing({...car,x:40},-1,{x:42,y:.3,z},z));
  assert(!yieldsAtCrossing(car,-1,null,z));
});
