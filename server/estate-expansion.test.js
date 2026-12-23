'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readExpansionState, LEGACY_COUNTS } = require('./estate-expansion');

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE estate_property_ownership (
      property_id TEXT PRIMARY KEY,
      acct TEXT NOT NULL,
      purchase_tx TEXT NOT NULL,
      purchase_amount_drops INTEGER NOT NULL,
      share_units INTEGER NOT NULL,
      purchased_at INTEGER NOT NULL
    );
  `);
  return db;
}

test('empty DB returns legacy counts and zero expansion lots', () => {
  const db = makeDb();
  const state = readExpansionState(db, { nowMs: 1000 });
  assert.equal(state.layoutVersion, 1);
  assert.equal(state.revealMode, 'settled_only');
  assert.deepEqual(state.released, LEGACY_COUNTS);
  assert.deepEqual(state.settledPropertyIds, []);
  assert.deepEqual(state.expansionPropertyIds, []);
  assert.equal(state.activeBlockCount, 0);
  assert.deepEqual(state.devBlocks, []);
  assert.deepEqual(state.reservedSummary, { activeCheckoutCount: 0, reservedLotCount: 0 });
  db.close();
});

test('150 settled expansion trailers expose only public IDs with zero payment leaks', () => {
  const db = makeDb();
  const insertOwn = db.prepare(`
    INSERT INTO estate_property_ownership(property_id, acct, purchase_tx, purchase_amount_drops, share_units, purchased_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertOwn.run('trailer-01', 'rSecretWalletLegacy11111111111111', 'TX_LEGACY_SECRET', 3000000, 1, 100);
  insertOwn.run('starter-04', 'rSecretWalletDad11111111111111111', 'TX_DAD_SECRET', 75000000, 25, 200);
  for (let i = 11; i <= 160; i++) {
    const id = 'trailer-' + String(i).padStart(4, '0');
    insertOwn.run(id, 'rSecretBulkBuyer1111111111111111', 'TX_BULK_SECRET_150', 3000000, 1, 300);
  }
  const state = readExpansionState(db, { nowMs: 5000 });
  assert.equal(state.released.trailer, 160);
  assert.equal(state.released.starter, 10);
  assert.equal(state.settledCount, 152);
  assert.equal(state.expansionCount, 150);
  assert.equal(state.activeBlockCount, 4);

  const raw = JSON.stringify(state);
  assert.ok(!raw.includes('rSecret'), 'must not leak wallet addresses');
  assert.ok(!raw.includes('TX_'), 'must not leak purchase tx hashes');
  assert.ok(!raw.includes('3000000'), 'must not leak payment amounts');
  assert.ok(!raw.includes('75000000'), 'must not leak payment amounts');
  db.close();
});

test('gracefully includes bulk stock, settled DEV blocks, and opaque reserved counts', () => {
  const db = makeDb();
  db.exec(`
    CREATE TABLE estate_bulk_stock (tier TEXT PRIMARY KEY, released_total INTEGER NOT NULL);
    CREATE TABLE estate_bulk_checkouts (
      checkout_id TEXT PRIMARY KEY,
      buyer TEXT NOT NULL,
      tier TEXT NOT NULL,
      status TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      settled_at INTEGER,
      purchase_tx TEXT
    );
    CREATE TABLE estate_bulk_checkout_lots (
      checkout_id TEXT NOT NULL,
      property_id TEXT NOT NULL
    );
  `);
  db.prepare('INSERT INTO estate_bulk_stock VALUES (?, ?)').run('trailer', 170);
  db.prepare('INSERT INTO estate_bulk_checkouts VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'chk-secret-1', 'rDevBuyer11111111111111111111111', 'trailer', 'settled', 9999, 1000, 'TX_SECRET_CHK1'
  );
  db.prepare('INSERT INTO estate_bulk_checkouts VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'chk-reserved-2', 'rOtherBuyer111111111111111111111', 'trailer', 'reserved', 9000, null, null
  );
  db.prepare('INSERT INTO estate_bulk_checkouts VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'chk-expired-3', 'rExpiredBuyer1111111111111111111', 'trailer', 'reserved', 500, null, null
  );
  const insertOwn = db.prepare(`
    INSERT INTO estate_property_ownership VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertLot = db.prepare('INSERT INTO estate_bulk_checkout_lots VALUES (?, ?)');
  for (let i = 11; i <= 35; i++) {
    const pid = 'trailer-' + String(i).padStart(4, '0');
    insertOwn.run(pid, 'rDevBuyer11111111111111111111111', 'TX_SECRET_CHK1', 3000000, 1, 1000);
    insertLot.run('chk-secret-1', pid);
  }
  for (let i = 36; i <= 40; i++) {
    insertLot.run('chk-reserved-2', 'trailer-' + String(i).padStart(4, '0'));
  }
  insertLot.run('chk-expired-3', 'trailer-0041');

  const state = readExpansionState(db, { nowMs: 5000 });
  assert.equal(state.released.trailer, 170);
  assert.equal(state.expansionCount, 25, 'reserved and expired lots must NOT appear as settled');
  assert.equal(state.devBlocks.length, 1);
  assert.equal(state.devBlocks[0].id, 'dev-block-trailer-0001');
  assert.equal(state.devBlocks[0].settledCount, 25);
  assert.equal(state.devBlocks[0].minOrdinal, 11);
  assert.equal(state.devBlocks[0].maxOrdinal, 35);
  assert.deepEqual(state.reservedSummary, { activeCheckoutCount: 1, reservedLotCount: 5 });

  const raw = JSON.stringify(state);
  assert.ok(!raw.includes('chk-secret-1'), 'must not leak internal checkout ID');
  assert.ok(!raw.includes('rDevBuyer'), 'must not leak DEV wallet');
  assert.ok(!raw.includes('rOtherBuyer'), 'must not leak competing buyer wallet');
  assert.ok(!raw.includes('TX_SECRET_CHK1'), 'must not leak tx hash');
  db.close();
});
