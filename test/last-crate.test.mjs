import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_KEY, commitCheckpoint, dockChiefLine, nextCheckpoint, readCheckpoint } from '../client/js/last-crate-core.mjs';

const profile = { type: 'create', callsign: ' Rook ', background: 'clinic', ship: 'cb1' };
const driveToPad = s => {
  s = nextCheckpoint(s, { type: 'arrive-orbit', ship: 'talon' });
  s = nextCheckpoint(s, { type: 'clear' });
  return nextCheckpoint(s, { type: 'enter-outpost' });
};
const setup = () => {
  let raw = null, pending = Promise.resolve();
  const storage = { getItem(key) { assert.equal(key, SAVE_KEY); return raw; }, setItem(key, value) { assert.equal(key, SAVE_KEY); raw = value; } };
  const locks = { request(_, callback) {
    const answer = pending.then(callback);
    pending = answer.catch(() => {});
    return answer;
  } };
  return { storage, locks };
};

test('port, orbit and outpost are ordered; first orbital entry captures the actual ship', () => {
  const port = nextCheckpoint(null, profile);
  assert.deepEqual(port, { version: 1, callsign: 'Rook', background: 'clinic', ship: 'cb1', step: 'port', recipient: null });
  assert.equal(nextCheckpoint(port, { type: 'clear' }), null);
  assert.equal(nextCheckpoint(port, { type: 'deliver', recipient: 'medic' }), null);
  const pad = driveToPad(port);
  assert.equal(pad.ship, 'talon');
  assert.equal(pad.step, 'pad');
  assert.equal(pad.recipient, null);
  assert.equal(nextCheckpoint(pad, { type: 'arrive-orbit', ship: 'cb1' }), null);
});

test('decision and completion are one write; racing stale tabs cannot change the choice', async () => {
  const { storage, locks } = setup();
  storage.setItem(SAVE_KEY, JSON.stringify(driveToPad(nextCheckpoint(null, profile))));
  assert.deepEqual(await Promise.all([
    commitCheckpoint(storage, locks, { type: 'deliver', recipient: 'medic' }),
    commitCheckpoint(storage, locks, { type: 'deliver', recipient: 'runner' }),
  ]), [true, false]);
  const { state } = readCheckpoint(storage);
  assert.deepEqual([state.step, state.recipient, state.ship], ['complete','medic','talon']);
});

test('prototype profiles with opposite choices stay isolated', async () => {
  for (const recipient of ['medic', 'runner']) {
    const { storage, locks } = setup();
    storage.setItem(SAVE_KEY, JSON.stringify(driveToPad(nextCheckpoint(null, profile))));
    assert(await commitCheckpoint(storage, locks, { type: 'deliver', recipient }));
    assert.equal(readCheckpoint(storage).state.recipient, recipient);
  }
});

test('bad saves are explained and only replaced after a valid explicit start', async () => {
  const { storage, locks } = setup();
  for (const raw of ['{broken', JSON.stringify({ ...nextCheckpoint(null, profile), version: 99 }),
    JSON.stringify({ ...nextCheckpoint(null, profile), step: 'complete', recipient: null })]) {
    storage.setItem(SAVE_KEY, raw);
    const state = readCheckpoint(storage);
    assert.equal(state.state, null);
    assert.match(state.reason, /replace/);
    assert.equal(await commitCheckpoint(storage, locks, { ...profile, callsign: '<bad>' }), false);
    assert.equal(storage.getItem(SAVE_KEY), raw);
    assert.equal(await commitCheckpoint(storage, locks, profile), true);
  }
});

test('unsupported locks or unavailable storage never pretend to commit', async () => {
  const { storage, locks } = setup();
  await assert.rejects(commitCheckpoint(storage, null, profile), /cannot safely save/);
  await assert.rejects(commitCheckpoint({ getItem: () => null, setItem: () => { throw Error('full'); } }, locks, profile), /full/);
  assert.equal(readCheckpoint(storage).state, null);
});

test('an interaction queued behind the save lock must still be valid when it runs', async () => {
  const storage = { getItem: () => { throw Error('must not read a stale interaction'); } };
  let run;
  const locks = { request: (_, cb) => new Promise(resolve => { run = () => resolve(cb()); }) };
  let nearby = true;
  const pending = commitCheckpoint(storage, locks, { type: 'deliver', recipient: 'medic' }, () => nearby);
  nearby = false;
  run();
  assert.equal(await pending, false);
});


test('dock chief replies are branch-specific, read-only, and absent for invalid or unfinished saves', () => {
  const pad = driveToPad(nextCheckpoint(null, profile));
  const view = state => ({ getItem: () => JSON.stringify(state), setItem: () => assert.fail('dialogue must not write') });
  assert.match(dockChiefLine(view(nextCheckpoint(pad, { type: 'deliver', recipient: 'medic' }))), /Three patients went home/);
  assert.match(dockChiefLine(view(nextCheckpoint(pad, { type: 'deliver', recipient: 'runner' }))), /Cold shuttle made all three relays/);
  assert.equal(dockChiefLine(view(pad)), null);
  assert.equal(dockChiefLine(view({ ...pad, step: 'complete', recipient: 'unknown' })), null);
  assert.equal(dockChiefLine({ getItem: () => '{broken' }), null);
});
