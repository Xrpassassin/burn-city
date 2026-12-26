// Optional Chicken Run companion: ownership gating, preference per account, flock slots that do not overlap
// the Raccoon Companion, multiplayer cc sync, and wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import {
  MAX_FOLLOWERS, chickenFollowConfig, chickenSlot, slotIsLeft, readPreference, writePreference, chickenAllowed,
  cleanFinishes, peerChickenFlock, localCompanionHidden, remoteCompanionHidden, stepFollow, createFollowState, CHICKEN_KEY
} from '../client/js/chicken-companion-core.mjs';
import { followSlot } from '../client/js/raccoon-companion-core.mjs';

const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-chicken-companion-'));
process.env.DATA_DIR = dir;
process.env.XAMAN_API_KEY = process.env.XAMAN_API_KEY || 'test';

const OWNER = 'rNbR4Gw9d9JRLdkb4rAhkWDcJyKRk39FoA';
const OTHER = 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST';
const FLOCK = 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';

let n = 0;
const ok = (name) => { n++; console.log('ok', n, name); };

// ---- gating ----
assert.equal(chickenAllowed({ account: OWNER, token: 't', owner: true, on: true }), true);
assert.equal(chickenAllowed({ account: OTHER, token: 't', owner: false, on: true }), false, 'non-owner blocked');
assert.equal(chickenAllowed({ account: OWNER, token: 't', owner: true, on: false }), false, 'owner may keep it off');
assert.equal(chickenAllowed({ account: '', token: '', owner: true, on: true }), false);
assert.equal(chickenAllowed({ account: OWNER, token: '', owner: true, on: true }), false);
ok('client gating: owner + opt-in only');

// ---- preference bound to account ----
const store = new Map();
const storage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
writePreference(storage, OWNER, true);
assert.equal(readPreference(storage, OWNER), true);
assert.equal(readPreference(storage, OTHER), false, 'wallet switch does not inherit');
writePreference(storage, OWNER, false);
assert.equal(store.has(CHICKEN_KEY), false);
storage.setItem(CHICKEN_KEY, '{bad');
assert.equal(readPreference(storage, OWNER), false);
ok('preference per account');

// ---- flock slots: left side, distinct, never on the raccoon slot ----
{
  const seen = [];
  for (let i = 0; i < MAX_FOLLOWERS; i++) {
    const slot = chickenSlot(0, 0, 0, i);
    assert.ok(slotIsLeft(0, 0, 0, slot), 'chicken slot ' + i + ' is on the player left');
    assert.ok(slot.z > 0.5, 'behind a player facing -Z');
    for (const s of seen) assert.ok(Math.hypot(s.x - slot.x, s.z - slot.z) > 0.6, 'flock slots are separated');
    seen.push(slot);
    const rac = followSlot(0, 0, 0);
    assert.ok(Math.hypot(rac.x - slot.x, rac.z - slot.z) > 1.2, 'does not overlap the Raccoon Companion slot');
  }
  const yaw = 1.1, s = chickenSlot(5, 5, yaw, 0);
  assert.ok(slotIsLeft(5, 5, yaw, s), 'left side holds for a turned player');
}
{
  const cfg = chickenFollowConfig(0), slot = chickenSlot(0, 0, 0, 0);
  const s = createFollowState(slot.x, slot.z, 0);
  for (let i = 0; i < 60; i++) stepFollow(s, { px: 0, pz: 0, yaw: 0 }, 1 / 60, cfg);
  assert.equal(s.moving, false, 'idles at its slot');
  let px = 0, pz = 0;
  for (let i = 0; i < 300; i++) { pz -= 1.4 / 60; stepFollow(s, { px, pz, yaw: 0 }, 1 / 60, cfg); }
  const want = chickenSlot(px, pz, 0, 0);
  assert.ok(Math.hypot(s.x - want.x, s.z - want.z) < 1.0, 'follows a walking player');
  stepFollow(s, { px: 200, pz: 200, yaw: 0 }, 1 / 60, cfg);
  assert.equal(s.snapped, true, 'snaps after a teleport');
}
ok('flock slots, follow / idle / snap');

assert.equal(localCompanionHidden({ mode: 'explore', boat: true }), true);
assert.equal(localCompanionHidden({ mode: 'explore' }), false);
assert.equal(remoteCompanionHidden({ md: 'w', b: 1 }), true);
assert.equal(remoteCompanionHidden({ md: 'w' }), false);
ok('vehicle hide shared with Raccoon Companion');

// ---- multiplayer cc map ----
{
  const cc = JSON.parse(JSON.stringify({ 3: [0, 1], 4: [9, 'x'], 5: [] }));
  assert.deepEqual(peerChickenFlock(cc, 3), [0, 1]);
  assert.deepEqual(peerChickenFlock(cc, '3'), [0, 1]);
  assert.deepEqual(peerChickenFlock(cc, 4), [], 'invalid finishes dropped');
  assert.deepEqual(peerChickenFlock(cc, 6), []);
  assert.deepEqual(peerChickenFlock(undefined, 3), [], 'old servers send no cc');
  assert.deepEqual(peerChickenFlock([1], 0), []);
  assert.deepEqual(cleanFinishes([0, 1, 2, 3, 0, 1]), [0, 1, 2, 3], 'capped at four');
}
ok('multiplayer cc sync round-trip');

// ---- server ownership from the real Roost store schema ----
const CC = require('../server/chicken-companion.js');
assert.deepEqual(CC.status(OWNER), { owner: false, enabled: false, count: 0, finishes: [] }, 'no store file yet');
assert.equal(fs.existsSync(path.join(dir, 'roost-owned-birds.db')), false, 'status never creates the Roost store');

const roost = new DatabaseSync(path.join(dir, 'roost-owned-birds.db'));
roost.exec('CREATE TABLE roost_birds (id TEXT PRIMARY KEY, owner TEXT NOT NULL, sku TEXT NOT NULL, finish TEXT NOT NULL, acquired_at INTEGER NOT NULL)');
const add = roost.prepare('INSERT INTO roost_birds VALUES(?,?,?,?,?)');
add.run('RC1', OWNER, 'starter', 'midnight', 10);
for (let i = 0; i < 5; i++) add.run('RCF' + i, FLOCK, 'deluxe', ['natural', 'copper', 'ember', 'midnight', 'natural'][i], 20 + i);
roost.close();

assert.deepEqual(CC.status(OWNER), { owner: true, enabled: false, count: 1, finishes: [1] }, 'owner, off by default');
assert.deepEqual(CC.status(OTHER), { owner: false, enabled: false, count: 0, finishes: [] });
assert.equal(CC.status(FLOCK).count, 4, 'flock capped at four');
assert.deepEqual(CC.status(FLOCK).finishes, [0, 2, 3, 1]);
assert.equal(CC.status(null).owner, false);

assert.equal(CC.setEnabled(OTHER, true).ok, false, 'non-owner cannot enable');
assert.equal(CC.showsFlock(OTHER), null);
const on = CC.setEnabled(OWNER, true);
assert.equal(on.ok, true); assert.equal(on.enabled, true);
assert.deepEqual(CC.showsFlock(OWNER), [1]);
assert.equal(CC.setEnabled(OWNER, false).enabled, false);
assert.equal(CC.showsFlock(OWNER), null, 'owner can turn it off');
assert.equal(CC.setEnabled(OWNER, true).ok, true);
assert.equal(CC.setEnabled(FLOCK, true).ok, true);
assert.equal(CC.setEnabled('bad', true).ok, false);

// raccoon preference table is untouched
{
  const prefs = new DatabaseSync(path.join(dir, 'shop.db'));
  assert.equal(prefs.prepare("SELECT name FROM sqlite_master WHERE name='chicken_companion'").get()?.name, 'chicken_companion', 'preference stored in shop.db');
  prefs.close();
}
ok('server gating: Roost owner allowed, non-owner blocked, optional toggle');

{
  const clients = [
    { id: 1, acct: OWNER, cc: 1, seen: true }, { id: 2, acct: OTHER, cc: 1, seen: true },
    { id: 3, acct: OWNER, cc: 0, seen: true }, { id: 4, acct: null, cc: 1, seen: true }, { id: 5, acct: FLOCK, cc: 1, seen: true }
  ];
  const cc = {};
  for (const c of clients) if (c.cc && c.seen) { const flock = CC.showsFlock(c.acct); if (flock) cc[c.id] = flock; }
  const wire = JSON.parse(JSON.stringify({ t: 's', cc }));
  assert.deepEqual(wire.cc, { 1: [1], 5: [0, 2, 3, 1] });
  assert.ok(!JSON.stringify(wire.cc).includes(OWNER), 'no wallet ids broadcast');
}
// selling / losing the bird hides it
{
  const d = new DatabaseSync(path.join(dir, 'roost-owned-birds.db'));
  d.prepare('DELETE FROM roost_birds WHERE owner=?').run(OWNER);
  d.close();
  assert.equal(CC.showsFlock(OWNER), null, 'no longer owns a chicken');
  assert.equal(CC.status(OWNER).enabled, false);
}
ok('server broadcasts cc only for verified opted-in owners');

const city = fs.readFileSync(new URL('../server/city.js', import.meta.url), 'utf8');
assert.match(city, /c\.cc = m\.cc \? 1 : 0/);
assert.match(city, /ChickenCompanion\.showsFlock\(c\.acct\)/);
assert.match(city, /RaccoonCompanion\.showsCompanion\(c\.acct\)/, 'raccoon sync kept');
const clientCity = fs.readFileSync(new URL('../client/js/city.js', import.meta.url), 'utf8');
assert.match(clientCity, /q\.cc=peerChickenFlock\(m\.cc,id\)/);
assert.match(clientCity, /chickenWire\(\)\?\{cc:1\}/);
assert.match(clientCity, /companionWire\(\)\?\{rc:1\}/);
const wardrobe = fs.readFileSync(new URL('../client/js/wardrobe-dialog.mjs', import.meta.url), 'utf8');
assert.match(wardrobe, /Chicken Companion/);
assert.match(wardrobe, /Own a chicken from Chicken Run/);
assert.match(wardrobe, /Raccoon Companion/);
const server = fs.readFileSync(new URL('../server/server.js', import.meta.url), 'utf8');
assert.match(server, /\/api\/wardrobe\/chicken-companion/);
assert.match(server, /url\.pathname === '\/api\/wardrobe\/companion'/);
const pkg = fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8');
assert.match(pkg, /node test\/chicken-companion\.test\.mjs/);
ok('wiring present alongside Raccoon Companion');

fs.rmSync(dir, { recursive: true, force: true });
console.log('chicken-companion: ' + n + ' checks passed');
