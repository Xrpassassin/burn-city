import test from 'node:test';
import assert from 'node:assert/strict';
import { airportInterception as gate, airportInterceptionFrame as frame } from './cinder-airport-intercept.mjs';

test('only an active BURN City player making a new launch enters the scene', () => {
  const wanted = {city:'xrpl',wanted:true};
  assert.equal(gate(wanted), true);
  assert.equal(gate({...wanted,wanted:false}), false);
  assert.equal(gate({...wanted,city:'solana'}), false);
  assert.equal(gate({...wanted,city:'sui'}), false);
  assert.equal(gate({...wanted,source:'link'}), true);
  assert.equal(gate({...wanted,orbitResume:true}), true);
});
test('warning precedes the scripted interception; return never continues into orbit', () => {
  assert.deepEqual(frame(0),{lift:0,warned:true,hit:false,done:false});
  assert.equal(frame(2.49).hit,false);
  assert.equal(frame(2.5).hit,true);
  assert.equal(frame(3.24).done,false);
  assert.deepEqual(frame(3.25),{lift:35,warned:false,hit:true,done:true});
  assert.equal(frame(100).lift,35);
});
