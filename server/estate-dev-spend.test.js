'use strict';
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { getVerifiedEstateDevSpend, DEV_THRESHOLD_DROPS } = require('./estate-dev-spend');

// Real schema as created by server/estates.js, server/estate-resale-market.js, server/estate-capital-allocation.js
// and server/estate-sale-reservations.js.
const OWNERSHIP = "CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS estate_property_owner_idx ON estate_property_ownership(acct);";
const HISTORY = "CREATE TABLE IF NOT EXISTS estate_ownership_history(id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, from_acct TEXT, to_acct TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('primary','resale')), price_drops INTEGER NOT NULL CHECK(price_drops>=0), tx_hash TEXT NOT NULL UNIQUE, listing_id TEXT, at INTEGER NOT NULL);";
const CAPITAL = 'CREATE TABLE IF NOT EXISTS "estate_capital_allocations"(purchase_tx TEXT PRIMARY KEY,property_id TEXT NOT NULL UNIQUE,buyer TEXT NOT NULL,purchase_drops TEXT NOT NULL,img_plx_drops TEXT NOT NULL,img_xrp_drops TEXT NOT NULL,policy_version INTEGER NOT NULL CHECK(policy_version IN (1,2,3)),state TEXT NOT NULL CHECK(state=\'awaiting_liquidity_execution\'),created_at INTEGER NOT NULL, img_rlusd_drops TEXT NOT NULL DEFAULT \'0\', operating_reserve_drops TEXT NOT NULL DEFAULT \'0\')';
const RESERVATIONS = "CREATE TABLE IF NOT EXISTS estate_sale_reservations (reservation_id TEXT PRIMARY KEY,property_id TEXT NOT NULL, buyer TEXT NOT NULL, price_drops INTEGER NOT NULL CHECK(price_drops>0), status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','expired','settled','cancelled')), created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>created_at), payment_tx TEXT UNIQUE, terms_version TEXT, terms_digest TEXT, terms_accepted_at INTEGER);";
const TYCOON = "CREATE TABLE IF NOT EXISTS estate_tycoon_orders (order_id TEXT PRIMARY KEY,property_id TEXT NOT NULL,buyer TEXT NOT NULL,item_id TEXT NOT NULL,price_drops INTEGER NOT NULL CHECK(price_drops>0),share_delta INTEGER NOT NULL CHECK(share_delta>0),before_upgrade_drops INTEGER NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','settled')),payload_state TEXT NOT NULL DEFAULT 'none',payload_uuid TEXT UNIQUE,payment_tx TEXT UNIQUE,ledger_index INTEGER,settled_at INTEGER);";

const DAD = 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST';
const W1 = 'rMdG3ju8pgyVh29ELPWaDuA74CpWW6Fxns';
const W2 = 'rDtUEMFVDi3K7TUQAQLi6xxa1WCer84dcA';
const W3 = 'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd';
const W4 = 'rGLEgQdktoN4Be5thhk6seg1HifGPBxY5Q';
const tx = n => n.toString(16).toUpperCase().padStart(64, '0');

function fresh({ history = true, capital = true, reservations = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(OWNERSHIP); db.exec(TYCOON);
  if (history) db.exec(HISTORY);
  if (capital) db.exec(CAPITAL);
  if (reservations) db.exec(RESERVATIONS);
  return db;
}
let seq = 0;
function primary(db, { property, buyer, drops, n = ++seq, at = 1794297793803 + n, currentOwner = buyer, hist = true, capital = true, reservation = 'settled' }) {
  db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run(property, currentOwner, tx(n), drops, 1, at);
  const has = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  if (hist && has('estate_ownership_history')) db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)").run(property, buyer, drops, tx(n), at);
  if (capital && has('estate_capital_allocations')) db.prepare('INSERT INTO estate_capital_allocations(purchase_tx,property_id,buyer,purchase_drops,img_plx_drops,img_xrp_drops,policy_version,created_at,state) VALUES(?,?,?,?,?,?,3,?,?)').run(tx(n), property, buyer, String(drops), '0', '0', at, 'awaiting_liquidity_execution');
  if (reservation && has('estate_sale_reservations')) db.prepare('INSERT INTO estate_sale_reservations(reservation_id,property_id,buyer,price_drops,status,created_at,expires_at,payment_tx) VALUES(?,?,?,?,?,?,?,?)').run('estate_' + n, property, buyer, drops, reservation, at - 1000, at + 600000, reservation === 'settled' ? tx(n) : null);
  return tx(n);
}
function resale(db, { property, from, to, drops, n = ++seq }) {
  db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,'resale',?,?,?,?)").run(property, from, to, drops, tx(n), 'rl_' + n, 1794400000000);
  db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(to, property);
}

// eligible: dad's starter-04 at exactly 75 XRP
{
  const db = fresh();
  primary(db, { property: 'starter-04', buyer: DAD, drops: 75_000_000 });
  const r = getVerifiedEstateDevSpend(db, DAD);
  assert.equal(r.eligible, true); assert.equal(r.totalXrp, 75); assert.equal(r.totalDrops, 75_000_000);
  assert.equal(r.thresholdXrp, 75); assert.equal(r.thresholdDrops, DEV_THRESHOLD_DROPS);
  assert.equal(r.purchaseCount, 1); assert.equal(r.purchases[0].propertyId, 'starter-04');
  assert.equal(r.purchases[0].verifiedBy, 'settled_reservation'); assert.equal(r.purchases[0].attributedBy, 'ownership_history_primary');
  assert.equal(r.wallet, DAD);
}
// eligible: above 75
{
  const db = fresh();
  primary(db, { property: 'family-03', buyer: W1, drops: 150_000_000 });
  assert.equal(getVerifiedEstateDevSpend(db, W1).eligible, true);
}
// ineligible: 3 XRP trailer, and 74.999999 XRP
{
  const db = fresh();
  primary(db, { property: 'trailer-01', buyer: W1, drops: 3_000_000 });
  primary(db, { property: 'starter-09', buyer: W2, drops: 74_999_999 });
  const a = getVerifiedEstateDevSpend(db, W1);
  assert.equal(a.eligible, false); assert.equal(a.totalXrp, 3); assert.equal(a.purchaseCount, 1);
  assert.equal(getVerifiedEstateDevSpend(db, W2).eligible, false);
  const none = getVerifiedEstateDevSpend(db, W3);
  assert.equal(none.eligible, false); assert.equal(none.totalDrops, 0); assert.deepEqual(none.purchases, []);
}
// multiple purchases summing to >= 75 (3 + 3 + 75? use smaller: 30 + 45 = 75, plus 3)
{
  const db = fresh();
  primary(db, { property: 'a-01', buyer: W1, drops: 30_000_000 });
  primary(db, { property: 'a-02', buyer: W1, drops: 45_000_000 });
  primary(db, { property: 'a-03', buyer: W2, drops: 40_000_000 });
  primary(db, { property: 'a-04', buyer: W2, drops: 34_000_000 });
  const a = getVerifiedEstateDevSpend(db, W1);
  assert.equal(a.purchaseCount, 2); assert.equal(a.totalXrp, 75); assert.equal(a.eligible, true);
  const b = getVerifiedEstateDevSpend(db, W2);
  assert.equal(b.totalXrp, 74); assert.equal(b.eligible, false);
}
// resale: credited to the original primary buyer, not the new owner
{
  const db = fresh();
  primary(db, { property: 'starter-04', buyer: DAD, drops: 75_000_000 });
  resale(db, { property: 'starter-04', from: DAD, to: W4, drops: 200_000_000 });
  const seller = getVerifiedEstateDevSpend(db, DAD);
  assert.equal(seller.eligible, true); assert.equal(seller.purchases[0].currentOwner, false);
  const buyer = getVerifiedEstateDevSpend(db, W4);
  assert.equal(buyer.eligible, false); assert.equal(buyer.purchaseCount, 0);
}
// resale without history primary row: capital allocation identifies the original buyer
{
  const db = fresh();
  primary(db, { property: 'starter-05', buyer: W1, drops: 75_000_000, hist: false });
  resale(db, { property: 'starter-05', from: W1, to: W4, drops: 90_000_000 });
  assert.equal(getVerifiedEstateDevSpend(db, W1).eligible, true);
  assert.equal(getVerifiedEstateDevSpend(db, W1).purchases[0].attributedBy, 'capital_allocation');
  assert.equal(getVerifiedEstateDevSpend(db, W4).purchaseCount, 0);
}
// legacy DB: only estate_property_ownership exists
{
  const db = fresh({ history: false, capital: false, reservations: false });
  primary(db, { property: 'starter-04', buyer: DAD, drops: 75_000_000 });
  const r = getVerifiedEstateDevSpend(db, DAD);
  assert.equal(r.eligible, true); assert.equal(r.purchases[0].attributedBy, 'ownership_row'); assert.equal(r.purchases[0].verifiedBy, 'ownership_row_settlement');
}
// ignore unsettled / pending / failed / non-primary rows
{
  const db = fresh();
  // pending and expired and cancelled reservations: never became ownership rows
  const ins = db.prepare('INSERT INTO estate_sale_reservations(reservation_id,property_id,buyer,price_drops,status,created_at,expires_at,payment_tx) VALUES(?,?,?,?,?,?,?,?)');
  ins.run('estate_p', 'family-01', W1, 150_000_000, 'reserved', 1, 600001, null);
  ins.run('estate_e', 'family-02', W1, 150_000_000, 'expired', 1, 600001, null);
  ins.run('estate_c', 'family-03', W1, 150_000_000, 'cancelled', 1, 600001, null);
  // settled tycoon upgrade (secondary spend, not a primary Estate purchase)
  primary(db, { property: 'trailer-02', buyer: W1, drops: 3_000_000 });
  db.prepare("INSERT INTO estate_tycoon_orders(order_id,property_id,buyer,item_id,price_drops,share_delta,before_upgrade_drops,created_at,expires_at,status,payment_tx,settled_at) VALUES('o1','trailer-02',?,'pool',100_000_000,1,0,1,2,'settled',?,3)").run(W1, tx(900));
  // ownership row whose reservation exists but is not settled (inconsistent / failed state) is not counted
  db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run('starter-07', W1, tx(901), 75_000_000, 1, 5);
  ins.run('estate_x', 'starter-07', W1, 75_000_000, 'expired', 1, 600001, tx(901));
  // free / zero-amount row and malformed tx are not spend
  db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run('gift-01', W2, tx(902), 0, 1, 6);
  db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run('bad-01', W2, 'not-a-hash', 80_000_000, 1, 7);
  // resale purchase by W3 of a 75 XRP property is secondary
  primary(db, { property: 'starter-08', buyer: W4, drops: 75_000_000 });
  resale(db, { property: 'starter-08', from: W4, to: W3, drops: 120_000_000 });
  const a = getVerifiedEstateDevSpend(db, W1);
  assert.equal(a.totalXrp, 3); assert.equal(a.purchaseCount, 1); assert.equal(a.eligible, false);
  assert.equal(getVerifiedEstateDevSpend(db, W2).purchaseCount, 0);
  assert.equal(getVerifiedEstateDevSpend(db, W3).eligible, false);
  assert.equal(getVerifiedEstateDevSpend(db, W4).eligible, true);
}
// missing tables / empty DB
{
  const empty = new DatabaseSync(':memory:');
  const r = getVerifiedEstateDevSpend(empty, DAD);
  assert.equal(r.eligible, false); assert.equal(r.note, 'estate_property_ownership_missing'); assert.equal(r.totalXrp, 0);
  const onlyOwnership = fresh({ history: false, capital: false, reservations: false });
  assert.equal(getVerifiedEstateDevSpend(onlyOwnership, DAD).purchaseCount, 0);
}
// read-only: lookup does not change rows or schema
{
  const db = fresh();
  primary(db, { property: 'starter-04', buyer: DAD, drops: 75_000_000 });
  const before = db.prepare("SELECT type,name,sql FROM sqlite_master ORDER BY name").all();
  const rows = db.prepare('SELECT * FROM estate_property_ownership').all();
  getVerifiedEstateDevSpend(db, DAD);
  assert.deepEqual(db.prepare("SELECT type,name,sql FROM sqlite_master ORDER BY name").all(), before);
  assert.deepEqual(db.prepare('SELECT * FROM estate_property_ownership').all(), rows);
}
// invalid / empty wallet input
{
  const db = fresh();
  for (const bad of ['', '   ', null, undefined, 42, 'rNotAnAddress', DAD + 'x', DAD.toLowerCase(), {}]) assert.throws(() => getVerifiedEstateDevSpend(db, bad), /invalid_wallet/);
  assert.throws(() => getVerifiedEstateDevSpend(null, DAD), /sqlite_db_required/);
}
console.log('estate dev spend tests passed');
