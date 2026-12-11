import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCityChallenge } from './cinder-batteries-challenge-core.mjs';

test('ordinary flight and a second pilot are never affected by a local dare', () => {
  const pilot=createCityChallenge(), other=createCityChallenge();
  assert.equal(pilot.advance(true, 0), 'idle');
  assert.equal(pilot.act(false, 0), false);
  assert.equal(pilot.act(true, 100), true);
  assert.equal(pilot.advance(true, 100), 'warning');
  assert.equal(pilot.seconds(100), 5);
  assert.equal(pilot.advance(true, 5099), 'warning');
  assert.equal(other.advance(true, 5100), 'idle');
  assert.equal(pilot.advance(true, 5100), 'repelled');
  assert.equal(pilot.act(true, 5500), false);
  assert.equal(pilot.advance(true, 8099), 'repelled');
  assert.equal(pilot.advance(true, 8100), 'idle');
  assert.equal(pilot.act(true, 8101), true);
  assert.equal(pilot.seconds(8101), 5);
});

test('breakoff, crossing the boundary and a long pause have no aftermath', () => {
  const pilot=createCityChallenge();
  pilot.act(true, 0);
  assert.equal(pilot.act(true, 4999), true);
  assert.equal(pilot.advance(true, 5100), 'idle');
  pilot.act(true, 7000);
  assert.equal(pilot.advance(false, 12000), 'idle');
  assert.equal(pilot.advance(true, 12200), 'idle');
  pilot.act(true, 13000);
  assert.equal(pilot.advance(true, 100000), 'idle');
  pilot.act(true, 101000);
  assert.equal(pilot.advance(true, 106000), 'repelled');
  assert.equal(pilot.advance(false, 106001), 'idle');
});
