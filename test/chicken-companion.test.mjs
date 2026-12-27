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
assert.deepEqual(CC.status(OWNER), { owner: false, enabled: false, count: 0, finishes: [], looks: [] }, 'no store file yet');
assert.equal(fs.existsSync(path.join(dir, 'roost-owned-birds.db')), false, 'status never creates the Roost store');

const roost = new DatabaseSync(path.join(dir, 'roost-owned-birds.db'));
roost.exec('CREATE TABLE roost_birds (id TEXT PRIMARY KEY, owner TEXT NOT NULL, sku TEXT NOT NULL, finish TEXT NOT NULL, acquired_at INTEGER NOT NULL)');
const add = roost.prepare('INSERT INTO roost_birds VALUES(?,?,?,?,?)');
add.run('RC1', OWNER, 'starter', 'midnight', 10);
for (let i = 0; i < 5; i++) add.run('RCF' + i, FLOCK, 'deluxe', ['natural', 'copper', 'ember', 'midnight', 'natural'][i], 20 + i);
roost.close();

assert.deepEqual(CC.status(OWNER), { owner: true, enabled: false, count: 1, finishes: [1], looks: [{ id: 'RC1', finish: 'midnight', face: 'none', neck: 'none', look: { alignment: 0, temperament: 0, fear: 0, intensity: 60 }, laser: false }] }, 'owner, off by default');
assert.deepEqual(CC.status(OTHER), { owner: false, enabled: false, count: 0, finishes: [], looks: [] });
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


// ---- per-bird look saves are independent across owned birdIds ----
{
  const { openOwnership } = require('../server/chicken-arena-ownership.js');
  const file = path.join(dir, 'roost-owned-birds.db');
  const A = 'RC' + 'A'.repeat(24), B = 'RC' + 'B'.repeat(24);
  const own = openOwnership({ file, network: 'mainnet', lookupValidatedTx: async () => null });
  own.close();
  const d = new DatabaseSync(file);
  d.exec('PRAGMA foreign_keys=OFF'); d.prepare('DELETE FROM roost_birds WHERE owner=?').run(FLOCK);
  for (const c of ['face', 'neck']) { try { d.exec(`ALTER TABLE roost_birds ADD COLUMN ${c} TEXT NOT NULL DEFAULT 'none'`); } catch {} }
  const ins = d.prepare('INSERT INTO roost_birds (id, owner, sku, finish, acquired_at) VALUES (?,?,?,?,?)');
  ins.run(A, FLOCK, 'starter', 'ember', 100); ins.run(B, FLOCK, 'deluxe', 'midnight', 101);
  d.close();
  const store = openOwnership({ file, network: 'mainnet', lookupValidatedTx: async () => null });
  const rev = id => store.birdsFor(FLOCK).find(b => b.id === id).wardrobe_revision;
  assert.equal(store.setWardrobe(FLOCK, A, { look_alignment: 90, look_temperament: -70, look_fear: -20, look_intensity: 100, face: 'brass', laser: 1 }, rev(A)).status, 'saved');
  assert.equal(store.setWardrobe(FLOCK, B, { look_alignment: -80, look_temperament: 60, look_fear: 50, look_intensity: 40, neck: 'tide' }, rev(B)).status, 'saved');
  const birds = Object.fromEntries(store.birdsFor(FLOCK).map(b => [b.id, b]));
  assert.equal(birds[A].look_alignment, 90); assert.equal(birds[A].look_temperament, -70); assert.equal(birds[A].laser, 1);
  assert.equal(birds[B].look_alignment, -80); assert.equal(birds[B].look_temperament, 60); assert.equal(birds[B].laser, 0, 'saving bird A does not change bird B');
  assert.equal(birds[B].face, 'none'); assert.equal(birds[A].neck, 'none');
  // change only B again; A stays as saved
  assert.equal(store.setWardrobe(FLOCK, B, { look_fear: 10 }, rev(B)).status, 'saved');
  const again = Object.fromEntries(store.birdsFor(FLOCK).map(b => [b.id, b]));
  assert.equal(again[A].look_alignment, 90); assert.equal(again[A].look_fear, -20); assert.equal(again[B].look_fear, 10); assert.equal(again[B].look_alignment, -80);
  store.close();
  const looks = Object.fromEntries(CC.ownedLooks(FLOCK).map(l => [l.id, l]));
  assert.deepEqual(looks[A].look, { alignment: 90, temperament: -70, fear: -20, intensity: 100 });
  assert.equal(looks[A].laser, true); assert.equal(looks[A].face, 'brass');
  assert.deepEqual(looks[B].look, { alignment: -80, temperament: 60, fear: 10, intensity: 40 });
  assert.equal(looks[B].laser, false); assert.equal(looks[B].neck, 'tide');
}
ok('per-bird look saves stay independent across owned birdIds');

// ---- companion reload auto-restore on init, bc:wallet-changed, and late session ----
for (const [file, refresh] of [['chicken-companion.mjs', 'refreshChicken'], ['raccoon-companion.mjs', 'refreshCompanion']]) {
  const src = fs.readFileSync(new URL('../client/js/' + file, import.meta.url), 'utf8');
  const start = src.slice(src.indexOf("addEventListener('bc:wallet-changed'"));
  assert.match(start, /addEventListener\('bc:wallet-changed', walletChanged\)/, file + ' restores on wallet change');
  assert.match(start, /walletChanged\(\);/, file + ' restores on init');
  assert.match(src, /function walletChanged\(\)[\s\S]*?if \(acct\) void refresh/, file + ' wallet change re-fetches saved state');
  assert.match(start, /setTimeout\(lateRestore, 1500\)/, file + ' re-checks shortly after init');
  assert.match(start, /visibilitychange/, file + ' re-checks when the tab is shown again');
  assert.ok(start.includes(refresh), file + ' late re-check asks the server');
  assert.match(src, /^start(Chicken|Raccoon)Companions\(\);/m, file + ' starts itself on load');
}
ok('companion reload auto-restore on init, bc:wallet-changed and late session');

fs.rmSync(dir, { recursive: true, force: true });

// ---- upgrade growth, layered feathers and open-source apparel on companions ----
{
  const src = fs.readFileSync(new URL('../client/js/chicken-companion.mjs', import.meta.url), 'utf8');
  assert.match(src, /b\.upgradeScale = b\.visual\.upgradeScale \? b\.visual\.upgradeScale\(\) : 1;/, 'companion reads upgrade scale from the shared visual');
  assert.match(src, /f\.model\.scale\.setScalar\(MODEL_SCALE \* \(0\.6 \+ 0\.4 \* f\.fade\)\);/, 'fade scale does not multiply upgrade growth a second time');
  const visual = fs.readFileSync(new URL('../client/js/roost-bird-visual.mjs', import.meta.url), 'utf8');
  assert.match(visual, /bind\.scale\.setScalar\(currentScale\);/, 'shared visual applies upgrade growth on the bind group');
  for (const name of ['roost-plumage-tail', 'roost-plumage-wings', 'roost-plumage-ruff', 'roost-plumage-crest']) assert.ok(visual.includes("'" + name + "'"), name);
  const { register } = await import('node:module');
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { if (s === 'three') return { url: new URL('./client/vendor/three/build/three.module.min.js', '${new URL('../', import.meta.url).href}').href, shortCircuit: true }; return next(s, c); }`));
  const { upgradeScale, CHICKEN_APPAREL_ASSETS } = await import('../client/js/roost-bird-visual.mjs');
  assert.equal(upgradeScale({}), 1);
  assert.ok(Math.abs(upgradeScale({ speed: 3, flying: 3, swimming: 3, climbing: 3 }) - 1.4) < 1e-9);
  const sources = fs.readFileSync(new URL('../client/assets/chicken-apparel/SOURCES.txt', import.meta.url), 'utf8');
  for (const asset of Object.values(CHICKEN_APPAREL_ASSETS)) {
    assert.ok(fs.existsSync(new URL('../client/assets/chicken-apparel/' + asset.file, import.meta.url)), asset.file + ' exists');
    assert.ok(sources.includes(asset.file) && sources.includes(asset.author), asset.file + ' attributed');
  }
  ok('companion upgrade growth, layered feathers and attributed open-source apparel');
}

console.log('chicken-companion: ' + n + ' checks passed');
