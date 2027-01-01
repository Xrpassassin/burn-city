import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCinderAssist } from './cinder-batteries-assist.mjs';
import { CINDER_CYCLE, cinderSample } from './cinder-batteries-core.mjs';

const at = 1_600_000_000_000;
const scene = { id:'test', at, until:at + 2*CINDER_CYCLE, lanes:[{name:'BURN', rate:0}] };

test('one voluntary sweep per wave, no change to the shared cue or other players', () => {
  const a=createCinderAssist(), b=createCinderAssist(), t=at+1700;
  const before=cinderSample(scene,t);
  assert.equal(before.cleared,false);
  assert.equal(a.canAssist(scene,t),true);
  assert.equal(a.engage(scene,t),true);
  assert.equal(a.engage(scene,t),false);
  assert.equal(a.active(scene,t,0),true);
  assert.equal(b.active(scene,t,0),false);
  assert.equal(a.active(null,t,0),false);
  assert.deepEqual(cinderSample(scene,t), before);
  assert.equal(a.canAssist(scene,t+CINDER_CYCLE),true);
});

test('late clicks queue the next debris, not a barrage, and invalid cues offer nothing', () => {
  const a=createCinderAssist();
  assert.equal(a.canAssist({...scene, lanes:[]}, at+1900),false);
  assert.equal(a.engage(scene, at+2400),true);
  assert.equal(a.active(scene,at+4300,1),false);
  assert.equal(a.active(scene,at+7300,2),true);
  assert.equal(a.canAssist({...scene,id:'next',until:at+5000},at+4500),false);
  assert.equal(a.canAssist(scene,scene.until),false);
});
