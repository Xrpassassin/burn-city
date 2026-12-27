// Optional RACC-holder Raccoon Companion: gating, follow/idle/catch-up/vehicle-hide math, multiplayer rc sync.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  FOLLOW, followSlot, createFollowState, stepFollow, runTimeScale, readPreference, writePreference,
  companionAllowed, peerCompanionOn, localCompanionHidden, remoteCompanionHidden, COMPANION_KEY
} from '../client/js/raccoon-companion-core.mjs';

const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-racc-companion-'));
process.env.DATA_DIR = dir;
process.env.XAMAN_API_KEY = process.env.XAMAN_API_KEY || 'test';

const VALID_HOLDER = 'rNbR4Gw9d9JRLdkb4rAhkWDcJyKRk39FoA';
const VALID_OTHER = 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST';

let n = 0;
const ok = (name) => { n++; console.log('ok', n, name); };

// ---- gating (pure client rule) ----
assert.equal(companionAllowed({ account: VALID_HOLDER, token: 't', holder: true, on: true }), true);
assert.equal(companionAllowed({ account: VALID_OTHER, token: 't', holder: false, on: true }), false, 'non-holder blocked');
assert.equal(companionAllowed({ account: VALID_HOLDER, token: 't', holder: true, on: false }), false, 'holder may keep it off');
assert.equal(companionAllowed({ account: '', token: '', holder: true, on: true }), false, 'disconnected');
assert.equal(companionAllowed({ account: VALID_HOLDER, token: '', holder: true, on: true }), false, 'no session token');
ok('client gating: holder+opt-in only');

// ---- preference is bound to the account that saved it ----
const store = new Map();
const storage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
writePreference(storage, VALID_HOLDER, true);
assert.equal(readPreference(storage, VALID_HOLDER), true);
assert.equal(readPreference(storage, VALID_OTHER), false, 'switching to another wallet does not inherit the companion');
assert.equal(readPreference(storage, ''), false, 'disconnect clears');
writePreference(storage, VALID_HOLDER, false);
assert.equal(store.has(COMPANION_KEY), false);
assert.equal(readPreference(storage, VALID_HOLDER), false);
storage.setItem(COMPANION_KEY, '{bad json');
assert.equal(readPreference(storage, VALID_HOLDER), false);
ok('preference per account; disconnect / wallet switch clears');

// ---- follow slot, idle, catch-up, snap ----
{
  const slot = followSlot(0, 0, 0);
  assert.ok(slot.z > 0.5, 'slot is behind a player facing -Z');
  assert.ok(Math.abs(slot.x - FOLLOW.side) < 1e-9, 'slot is to the player right');
}
{
  const slot = followSlot(10, 10, 0.7);
  const s = createFollowState(slot.x, slot.z, 0);
  for (let i = 0; i < 60; i++) stepFollow(s, { px: 10, pz: 10, yaw: 0.7 }, 1 / 60);
  assert.equal(s.moving, false);
  assert.ok(Math.hypot(s.x - slot.x, s.z - slot.z) < FOLLOW.resume);
  assert.equal(runTimeScale(s.speed), 0, 'idle pauses the run clip');
}
{
  const s = createFollowState(0, 2, Math.PI);
  let px = 0, pz = 0;
  for (let i = 0; i < 300; i++) { pz -= 1.4 / 60; stepFollow(s, { px, pz, yaw: 0 }, 1 / 60); }
  const slot = followSlot(px, pz, 0);
  assert.ok(Math.hypot(s.x - slot.x, s.z - slot.z) < 1.0, 'follows a walking player');
  assert.ok(runTimeScale(2) > 0);
}
{
  const s = createFollowState(0, 9, Math.PI);
  s.px = 0; s.pz = 0;
  let maxSpeed = 0;
  for (let i = 0; i < 30; i++) { stepFollow(s, { px: 0, pz: -3, yaw: 0 }, 1 / 60); maxSpeed = Math.max(maxSpeed, s.speed); }
  assert.ok(maxSpeed > FOLLOW.runSpeed, 'sprints to catch up when far behind, got ' + maxSpeed);
  for (let i = 0; i < 240; i++) stepFollow(s, { px: 0, pz: -3, yaw: 0 }, 1 / 60);
  const slot = followSlot(0, -3, 0);
  assert.ok(Math.hypot(s.x - slot.x, s.z - slot.z) < 0.6, 'caught up');
}
{
  const s = createFollowState(0, 1, 0); s.px = 0; s.pz = 0;
  stepFollow(s, { px: 100, pz: 100, yaw: 0 }, 1 / 60);
  assert.equal(s.snapped, true);
  const slot = followSlot(100, 100, 0);
  assert.ok(Math.hypot(s.x - slot.x, s.z - slot.z) < 1e-9);
}
ok('follow / idle / catch-up / snap math');

// ---- vehicle / aircraft hide ----
assert.equal(localCompanionHidden({ mode: 'explore' }), false, 'on foot');
assert.equal(localCompanionHidden({}), false);
for (const st of [{ boat: true }, { driving: true }, { fleetShip: true }, { jet: true }, { avatarHidden: true }, { mode: 'fly' }, { fp: true }])
  assert.equal(localCompanionHidden({ mode: 'explore', ...st }), true, JSON.stringify(st));
assert.equal(localCompanionHidden({ mode: 'explore', boat: false, driving: false }), false, 'reappears on foot');
assert.equal(remoteCompanionHidden({ md: 'w' }), false);
for (const p of [{ md: 'f' }, { md: 'b' }, { md: 'w', cv: true }, { md: 'w', b: 1 }, { md: 'w', j: 1 }, { md: 'w', sh: [1, 2, 3] }, null])
  assert.equal(remoteCompanionHidden(p), true, JSON.stringify(p));
ok('vehicle / aircraft hide and reappear on foot');

// ---- multiplayer rc map round-trip ----
{
  const rc = JSON.parse(JSON.stringify({ 7: 1, 9: 1 }));
  assert.equal(peerCompanionOn(rc, 7), true);
  assert.equal(peerCompanionOn(rc, '7'), true);
  assert.equal(peerCompanionOn(rc, 8), false);
  assert.equal(peerCompanionOn(undefined, 7), false, 'old servers send no rc');
  assert.equal(peerCompanionOn([1], 0), false);
  assert.equal(peerCompanionOn({ 7: 0 }, 7), false);
}
ok('multiplayer rc sync round-trip');

// ---- server gating ----
const Nft = require('../server/nft.js');
const holdings = new Map();
Nft.holdings = async (acct) => holdings.get(acct) || [];
Nft.cachedHoldings = (acct) => holdings.has(acct) ? { t: Date.now(), list: holdings.get(acct) } : null;
const RC = require('../server/raccoon-companion.js');
holdings.set(VALID_HOLDER, [{ id: 'A', key: 'racc' }]);
holdings.set(VALID_OTHER, [{ id: 'B', key: 'firekeeper' }]);

assert.deepEqual(await RC.status(VALID_HOLDER), { holder: true, enabled: false, count: 1 }, 'holder, off by default (optional)');
assert.deepEqual(await RC.status(VALID_OTHER), { holder: false, enabled: false, count: 0 });
assert.deepEqual(await RC.status(null), { holder: false, enabled: false, count: 0 });

const denied = await RC.setEnabled(VALID_OTHER, true);
assert.equal(denied.ok, false, 'non-holder cannot enable');
assert.equal(RC.showsCompanion(VALID_OTHER), false);

const on = await RC.setEnabled(VALID_HOLDER, true);
assert.deepEqual(on, { ok: true, holder: true, enabled: true, count: 1 });
assert.equal(RC.showsCompanion(VALID_HOLDER), true);
const off = await RC.setEnabled(VALID_HOLDER, false);
assert.equal(off.enabled, false);
assert.equal(RC.showsCompanion(VALID_HOLDER), false, 'holder can turn it off');
await RC.setEnabled(VALID_HOLDER, true);
assert.equal(RC.showsCompanion(VALID_HOLDER), true, 'and back on, free');

holdings.set(VALID_HOLDER, []);
assert.equal(RC.showsCompanion(VALID_HOLDER), false, 'no longer a holder');
assert.equal((await RC.setEnabled(VALID_HOLDER, true)).ok, false);
holdings.set(VALID_HOLDER, [{ id: 'A', key: 'racc' }]);
assert.equal((await RC.setEnabled('not-an-address', true)).ok, false);
ok('server gating: holder allowed, non-holder blocked, optional toggle');

// Dec 27 2026: one raccoon per RACC NFT held, max 5 (0/1/5/7 → 0/1/5/5), only while opted in; RACC_ESCORTS=0 → the single classic raccoon
{
  await RC.setEnabled(VALID_HOLDER, true);
  const counts = [];
  for (const n of [0, 1, 5, 7]) { holdings.set(VALID_HOLDER, Array.from({ length: n }, (_, i) => ({ id: 'R' + i, key: 'racc' })).concat([{ id: 'F', key: 'fk' }])); counts.push(RC.companionCount(VALID_HOLDER)); }
  assert.deepEqual(counts, [0, 1, 5, 5]);
  assert.equal((await RC.status(VALID_HOLDER)).count, 5);
  process.env.RACC_ESCORTS = '0'; assert.equal(RC.companionCount(VALID_HOLDER), 1); delete process.env.RACC_ESCORTS;
  await RC.setEnabled(VALID_HOLDER, false); assert.equal(RC.companionCount(VALID_HOLDER), 0, 'toggle off → none');
  holdings.set(VALID_HOLDER, [{ id: 'A', key: 'racc' }]); await RC.setEnabled(VALID_HOLDER, true);
}
ok('raccoon count: one per RACC NFT, max 5, opted-in only');

{
  const clients = [{ id: 1, acct: VALID_HOLDER, rc: 1, seen: true }, { id: 2, acct: VALID_OTHER, rc: 1, seen: true }, { id: 3, acct: VALID_HOLDER, rc: 0, seen: true }, { id: 4, acct: null, rc: 1, seen: true }];
  await RC.setEnabled(VALID_HOLDER, true);
  const rc = {};
  for (const c of clients) if (c.rc && c.seen && RC.showsCompanion(c.acct)) rc[c.id] = 1;
  const wire = JSON.parse(JSON.stringify({ t: 's', rc }));
  assert.deepEqual(wire.rc, { 1: 1 });
  assert.equal(peerCompanionOn(wire.rc, 1), true);
  assert.equal(peerCompanionOn(wire.rc, 2), false);
}
ok('server broadcasts rc only for verified opted-in holders');

const city = fs.readFileSync(new URL('../server/city.js', import.meta.url), 'utf8');
assert.match(city, /c\.rc = m\.rc \? 1 : 0/);
assert.match(city, /RaccoonCompanion\.showsCompanion\(c\.acct\)/);
const clientCity = fs.readFileSync(new URL('../client/js/city.js', import.meta.url), 'utf8');
assert.match(clientCity, /q\.rc=peerCompanionOn\(m\.rc,id\)/);
assert.match(clientCity, /companionWire\(\)\?\{rc:1\}/);
const credits = fs.readFileSync(new URL('../client/city-credits.html', import.meta.url), 'utf8');
assert.match(credits, /low-poly-racoon-run-animation-ee040f4719fa4b449176f860921a7655/);
assert.match(credits, /avatrass/);
ok('wiring and CC BY attribution present');

fs.rmSync(dir, { recursive: true, force: true });
console.log('raccoon-companion: ' + n + ' checks passed');
