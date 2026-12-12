import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCityChallenge } from './cinder-batteries-challenge-core.mjs';

test('patrol warning follows an actual scene contact, never a friendly flyover', () => {
  const pilot=createCityChallenge(), other=createCityChallenge();
  assert.equal(pilot.advance(true, 0), 'idle');
  assert.equal(pilot.contact(false, 0), false);
  assert.equal(pilot.contact(true, 100), true);
  assert.equal(pilot.advance(true, 100), 'warning');
  assert.equal(pilot.seconds(100), 5);
  assert.equal(pilot.advance(true, 5099), 'warning');
  assert.equal(pilot.advance(true, 5100), 'idle', 'ceasing fire is enough');
  pilot.contact(true, 7000);
  pilot.contact(true, 11700);
  assert.equal(other.advance(true, 12000), 'idle');
  assert.equal(pilot.advance(true, 12000), 'intercepted');
  assert.equal(pilot.advance(true, 12001), 'idle', 'only one checkpoint reset');
});

test('departure clears continued activity, and resuming after a long pause never intercepts', () => {
  const pilot=createCityChallenge();
  pilot.contact(true, 0);
  pilot.contact(true, 4900);
  assert.equal(pilot.advance(false, 5000), 'idle');
  assert.equal(pilot.advance(true, 6000), 'idle');
  pilot.contact(true, 7000);
  pilot.contact(true, 11900);
  assert.equal(pilot.advance(true, 100000), 'idle');
});
