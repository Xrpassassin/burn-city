'use strict';
// Proves the ownership receipt migration and rollback on a seeded pre-migration DB.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const M = require('./estate-ownership-multilot-migration');
const {createEstateSaleReservations} = require('./estate-sale-reservations');
const {createEstateSaleSettlementStore} = require('./estate-sale-settlement');
const {createEstateResaleMarket, recordPrimaryPurchase} = require('./estate-resale-market');
const {readEstatePortfolio} = require('./estate-portfolio');
const {createEstateCapitalAllocation} = require('./estate-capital-allocation');
const {PROPERTY_BY_ID, TIER_BY_ID} = require('./estate-economy');

const DAD = 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST', DEV = 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb', H1 = 'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd';
const holder = i => 'rH' + 'abcdefghijkmnpqrstuvwxyz'[Math.floor(i / 24)] + 'abcdefghijkmnpqrstuvwxyz'[i % 24] + 'gLdErXXXXXXXXXXXXXXXXXXX'.slice(0, 23);
const tx = n => n.toString(16).toUpperCase().padStart(64, '0');
const NOW = 1795000000000;

function legacyDb(file) {
 const db = new DatabaseSync(file);
 db.exec('PRAGMA foreign_keys=ON');
 // Same DDL as server/estates.js, plus a dependent table that references ownership.
 db.exec("CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS estate_property_owner_idx ON estate_property_ownership(acct);");
 db.exec("CREATE TABLE estate_prestige_marker(property_id TEXT NOT NULL, level INTEGER NOT NULL, FOREIGN KEY(property_id) REFERENCES estate_property_ownership(property_id))");
 createEstateResaleMarket(db);
 createEstateCapitalAllocation(db);
 const ins = db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)');
 const seed = [['starter-04', DAD, tx(4), 75000000, 25], ['apartment-01', DEV, tx(5), 15000000, 5], ['trailer-01', H1, tx(6), 3000000, 1]];
 for (const [i, s] of seed.entries()) { ins.run(...s, NOW - 10000 + i); recordPrimaryPurchase(db, db.prepare('SELECT * FROM estate_property_ownership WHERE property_id=?').get(s[0])); }
 db.prepare('INSERT INTO estate_prestige_marker VALUES(?,?)').run('starter-04', 2);
 return db;
}
const dump = (db, t) => JSON.stringify(db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid').all());
const schema = (db, t) => db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name=? AND sql IS NOT NULL ORDER BY type,name").all(t).map(r => r.sql);
const fkTargets = db => db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND sql LIKE '%REFERENCES%' ORDER BY name").all().map(r => r.name + ': ' + r.sql);
const portfolio = (db, owner) => { const p = readEstatePortfolio({db, owner, now: NOW + 9000}); return (p.properties || p.holdings || []).map(x => x.propertyId).sort(); };
function readers(db) {
 return {
  portfolioDad: portfolio(db, DAD), portfolioDev: portfolio(db, DEV),
  history: db.prepare('SELECT property_id,kind,tx_hash FROM estate_ownership_history ORDER BY property_id,id').all(),
  capital: db.prepare('SELECT purchase_tx,property_id,buyer,purchase_drops FROM estate_capital_allocations ORDER BY purchase_tx').all(),
  state: db.prepare('SELECT property_id,acct,purchase_tx,purchase_amount_drops,share_units FROM estate_property_ownership ORDER BY property_id').all(),
 };
}
const singleVerification = (reservationId, propertyId, buyer, hash, amountDrops) => ({settlementVerified: true, validated: true, ownershipAssigned: false, distributable: false, txHash: hash, reservationId, propertyId, buyer, amountDrops, ledgerIndex: 700000});
function buySingle(db, {reservationId, propertyId, buyer, hash, now}) {
 const price = TIER_BY_ID.get(PROPERTY_BY_ID.get(propertyId).tier).price * 1000000;
 createEstateSaleReservations(db).reserve({reservationId, propertyId, buyer, now});
 return createEstateSaleSettlementStore(db).settle({reservationId, now: now + 1000, verification: singleVerification(reservationId, propertyId, buyer, hash, price)});
}
const verified = (hash, checkoutId, payer, amountDrops) => ({settlementVerified: true, validated: true, ownershipAssigned: false, txHash: hash, checkoutId, payer, amountDrops, ledgerIndex: 719364});

test('ownership receipt migration: upgrade, single-lot parity, 150-lot atomic settlement, replay guard, rollback', async t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estate-receipts-'));
 const file = path.join(dir, 'seed.db');
 let db = legacyDb(file);
 const ownBefore = dump(db, 'estate_property_ownership'), histBefore = dump(db, 'estate_ownership_history');
 const fkBefore = fkTargets(db);
 const readersBefore = readers(db);
 assert.equal(M.migrationState(db), 'legacy');
 assert.ok(fkBefore.some(s => /estate_prestige_marker/.test(s) && /REFERENCES estate_property_ownership/.test(s)));

 await t.test('upgrade preserves every existing row, FKs and reader output', () => {
  const r = M.migrateEstateOwnershipReceipts(db, {now: NOW});
  assert.equal(r.changed, true); assert.equal(r.receipts, 3);
  assert.equal(M.migrationState(db), 'migrated');
  assert.equal(dump(db, 'estate_property_ownership'), ownBefore);
  assert.equal(dump(db, 'estate_ownership_history'), histBefore);
  assert.deepEqual(readers(db), readersBefore);
  assert.deepEqual(readersBefore.portfolioDad, ['starter-04']);
  assert.deepEqual(fkTargets(db).filter(s => !s.startsWith('estate_purchase_receipt')), fkBefore, 'dependent FOREIGN KEY clauses still name estate_property_ownership');
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1, 'foreign_keys restored');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(M.migrateEstateOwnershipReceipts(db).changed, false, 'idempotent');
  const receipts = M.readEstatePurchaseReceipts(db);
  assert.equal(receipts.length, 3); assert.ok(receipts.every(x => x.kind === 'single' && x.lotCount === 1 && x.state === 'settled'));
  console.log('UPGRADE OK: 3 seeded rows (starter-04, apartment-01, trailer-01) unchanged; portfolio/history/capital readers identical; FK clauses intact');
 });

 await t.test('single-lot primary purchase still works and rejects duplicate/replayed purchase_tx', () => {
  const row = buySingle(db, {reservationId: 'reservation-single-0001', propertyId: 'trailer-02', buyer: DEV, hash: tx(7), now: NOW + 100});
  assert.equal(row.property_id, 'trailer-02');
  assert.equal(db.prepare('SELECT kind FROM estate_purchase_receipts WHERE purchase_tx=?').get(tx(7)).kind, 'single');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_ownership_history WHERE property_id='trailer-02' AND kind='primary'").get().n, 1);
  const again = createEstateSaleSettlementStore(db).settle({reservationId: 'reservation-single-0001', now: NOW + 2000, verification: singleVerification('reservation-single-0001', 'trailer-02', DEV, tx(7), 3000000)});
  assert.equal(again.property_id, 'trailer-02');
  assert.throws(() => buySingle(db, {reservationId: 'reservation-single-0002', propertyId: 'trailer-03', buyer: H1, hash: tx(7), now: NOW + 3000}), /payment_already_used/);
  assert.throws(() => buySingle(db, {reservationId: 'reservation-single-0003', propertyId: 'trailer-04', buyer: H1, hash: tx(4), now: NOW + 3000}), /payment_already_used/);
  assert.throws(() => buySingle(db, {reservationId: 'reservation-single-0004', propertyId: 'trailer-05', buyer: H1, hash: tx(7).toLowerCase(), now: NOW + 3000}), /payment_already_used|UNIQUE|receipt/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_property_ownership WHERE property_id='trailer-03'").get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_capital_allocations WHERE purchase_tx=?').get(tx(7)).n, 1, 'capital accounting recorded once');
  console.log('SINGLE-LOT OK: trailer-02 settled; replay idempotent; reuse of new and pre-migration payments rejected');
 });

 const bulkLots = Array.from({length: 150}, (_, i) => ({propertyId: 'cedar-trailer-' + String(i + 1).padStart(3, '0'), owner: i < 100 ? holder(i % 25) : DEV, amountDrops: 3000000, shareUnits: 1}));
 const BULK = tx(150);
 await t.test('atomic 150-lot settlement under one purchase_tx; visible to portfolio/history/accounting', () => {
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: {...verified(BULK, 'bulk-checkout-0001', DEV, 450000000), validated: false}, lots: bulkLots, now: NOW + 5000}), /trusted_payment_verification_required/);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'other-checkout-99', DEV, 450000000), lots: bulkLots, now: NOW + 5000}), /payment_checkout_mismatch/);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'bulk-checkout-0001', DEV, 449000000), lots: bulkLots, now: NOW + 5000}), /lot_amounts_do_not_match_payment/);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'bulk-checkout-0001', DEV, 453000000), lots: [...bulkLots, {propertyId: 'cedar-trailer-151', owner: DEV, amountDrops: 3000000, shareUnits: 1}], now: NOW + 5000}), /invalid_lot_count/);
  const r = M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'bulk-checkout-0001', DEV, 450000000), lots: bulkLots, now: NOW + 5000});
  assert.equal(r.replayed, false);
  assert.equal(new Set(r.propertyIds).size, 150);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership WHERE purchase_tx=?').get(BULK).n, 150);
  assert.equal(db.prepare('SELECT COUNT(DISTINCT property_id) n FROM estate_property_ownership WHERE purchase_tx=?').get(BULK).n, 150);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_ownership_history WHERE tx_hash=? AND kind='primary'").get(BULK).n, 150);
  assert.equal(portfolio(db, DEV).filter(id => id.startsWith('cedar-trailer-')).length, 50);
  assert.equal(portfolio(db, holder(3)).filter(id => id.startsWith('cedar-trailer-')).length, 4);
  const receipt = M.readEstatePurchaseReceipts(db).find(x => x.purchaseTx === BULK);
  assert.equal(receipt.kind, 'bulk'); assert.equal(receipt.lotCount, 150); assert.equal(receipt.lots.length, 150); assert.equal(receipt.amountDrops, 450000000);
  assert.equal(receipt.lots.reduce((n, l) => n + l.amountDrops, 0), 450000000);
  assert.equal(db.prepare("SELECT acct FROM estate_property_ownership WHERE property_id='starter-04'").get().acct, DAD);
  console.log('BULK OK: 150 distinct property IDs under one purchase_tx, 150 history rows, portfolios and receipt accounting show them; unverified/mismatched input rejected');
 });

 await t.test('replay, cross-checkout reuse, double-credit and post-settlement extension are rejected', () => {
  const count = () => db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n;
  const before = count();
  const replay = M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'bulk-checkout-0001', DEV, 450000000), lots: bulkLots, now: NOW + 7000});
  assert.equal(replay.replayed, true); assert.equal(replay.propertyIds.length, 150);
  assert.equal(count(), before, 'idempotent replay credits nothing new');
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0002', verification: verified(BULK, 'bulk-checkout-0002', DEV, 450000000), lots: bulkLots, now: NOW + 7000}), /payment_already_used/);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(tx(151), 'bulk-checkout-0001', DEV, 450000000), lots: bulkLots, now: NOW + 7000}), /payment_already_used/);
  const altered = bulkLots.map((l, i) => i === 0 ? {...l, owner: H1} : l);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'bulk-checkout-0001', DEV, 450000000), lots: altered, now: NOW + 7000}), /payment_already_used/);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0003', verification: verified(BULK.toLowerCase(), 'bulk-checkout-0003', DEV, 3000000), lots: [{propertyId: 'cedar-trailer-900', owner: DEV, amountDrops: 3000000, shareUnits: 1}], now: NOW + 7000}), /payment_already_used/);
  assert.throws(() => buySingle(db, {reservationId: 'reservation-single-0005', propertyId: 'trailer-03', buyer: H1, hash: BULK, now: NOW + 7000}), /payment_already_used|UNIQUE|receipt/);
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0004', verification: verified(tx(4), 'bulk-checkout-0004', DEV, 3000000), lots: [{propertyId: 'cedar-trailer-901', owner: DEV, amountDrops: 1500000, shareUnits: 1}, {propertyId: 'cedar-trailer-902', owner: DEV, amountDrops: 1500000, shareUnits: 1}], now: NOW + 7000}), /payment_already_used/);
  const clash = [{propertyId: 'cedar-trailer-903', owner: DEV, amountDrops: 3000000, shareUnits: 1}, {propertyId: 'starter-04', owner: DEV, amountDrops: 3000000, shareUnits: 1}];
  assert.throws(() => M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0005', verification: verified(tx(152), 'bulk-checkout-0005', DEV, 6000000), lots: clash, now: NOW + 7000}), /property_already_owned/);
  assert.equal(db.prepare('SELECT 1 FROM estate_purchase_receipts WHERE purchase_tx=?').get(tx(152)), undefined);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_property_ownership WHERE property_id='cedar-trailer-903'").get().n, 0);
  assert.throws(() => db.prepare('INSERT INTO estate_purchase_receipt_lots VALUES(?,?)').run(BULK, 'cedar-trailer-904'), /receipt_not_open/);
  assert.throws(() => db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run('cedar-trailer-905', DEV, BULK, 3000000, 1, NOW), /payment_already_used/);
  assert.throws(() => db.prepare("UPDATE estate_purchase_receipts SET lot_count=1 WHERE purchase_tx=?").run(BULK), /receipt_immutable/);
  assert.throws(() => db.prepare("DELETE FROM estate_purchase_receipts WHERE purchase_tx=?").run(BULK), /receipt_immutable/);
  assert.throws(() => db.prepare("UPDATE estate_property_ownership SET purchase_tx=? WHERE property_id='cedar-trailer-001'").run(tx(999)), /ownership_receipt_immutable/);
  assert.equal(count(), before);
  console.log('REPLAY GUARD OK: exact replay idempotent; cross-checkout, altered, case-changed, single<->bulk reuse, owned-lot clash and direct SQL tampering all rejected');
 });

 await t.test('restart keeps receipts; rollback refuses while multi-lot rows exist', () => {
  db.close();
  db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON');
  assert.equal(M.migrationState(db), 'migrated');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership WHERE purchase_tx=?').get(BULK).n, 150);
  const replay = M.settleEstatePurchaseReceipt(db, {checkoutId: 'bulk-checkout-0001', verification: verified(BULK, 'bulk-checkout-0001', DEV, 450000000), lots: bulkLots, now: NOW + 8000});
  assert.equal(replay.replayed, true);
  assert.throws(() => M.rollbackEstateOwnershipReceipts(db), /rollback_blocked_multilot_rows_exist/);
  assert.equal(M.migrationState(db), 'migrated');
  console.log('RESTART OK: 150 lots and replay guard survive reopen; ROLLBACK GUARD OK: refused while multi-lot rows exist');
 });

 await t.test('rollback restores the pre-migration schema without losing pre-existing single-lot properties', () => {
  const file2 = path.join(dir, 'seed-rollback.db');
  const a = legacyDb(file2);
  const o0 = dump(a, 'estate_property_ownership'), h0 = dump(a, 'estate_ownership_history'), r0 = readers(a);
  const os0 = schema(a, 'estate_property_ownership'), hs0 = schema(a, 'estate_ownership_history'), fk0 = fkTargets(a);
  M.migrateEstateOwnershipReceipts(a, {now: NOW});
  buySingle(a, {reservationId: 'reservation-single-1001', propertyId: 'trailer-02', buyer: DEV, hash: tx(7), now: NOW + 100});
  const o1 = dump(a, 'estate_property_ownership'), h1 = dump(a, 'estate_ownership_history');
  const rb = M.rollbackEstateOwnershipReceipts(a);
  assert.equal(rb.changed, true); assert.equal(M.migrationState(a), 'legacy');
  const unquote = xs => xs.map(x => x.replaceAll('"', ''));
  assert.deepEqual(unquote(schema(a, 'estate_property_ownership')), unquote(os0));
  assert.deepEqual(unquote(schema(a, 'estate_ownership_history')), unquote(hs0));
  assert.deepEqual(fkTargets(a).filter(s => s.includes('REFERENCES estate_property_ownership')), fk0.filter(s => s.includes('REFERENCES estate_property_ownership')));
  assert.equal(dump(a, 'estate_property_ownership'), o1);
  assert.equal(dump(a, 'estate_ownership_history'), h1);
  assert.ok(o1.includes(JSON.parse(o0)[0].property_id));
  for (const id of ['starter-04', 'apartment-01', 'trailer-01', 'trailer-02']) assert.ok(a.prepare('SELECT 1 FROM estate_property_ownership WHERE property_id=?').get(id), id);
  assert.deepEqual(readers(a).portfolioDad, r0.portfolioDad);
  assert.equal(a.prepare("SELECT name FROM sqlite_master WHERE name IN ('estate_purchase_receipts','estate_purchase_receipt_lots','estate_ownership_receipt_migration')").all().length, 0);
  assert.throws(() => a.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run('trailer-03', H1, tx(7), 3000000, 1, NOW), /UNIQUE/);
  assert.throws(() => buySingle(a, {reservationId: 'reservation-single-1002', propertyId: 'trailer-03', buyer: H1, hash: tx(4), now: NOW + 3000}), /payment_already_used|UNIQUE/);
  buySingle(a, {reservationId: 'reservation-single-1003', propertyId: 'trailer-06', buyer: H1, hash: tx(8), now: NOW + 3000});
  assert.equal(M.rollbackEstateOwnershipReceipts(a).changed, false, 'rollback is idempotent');
  assert.deepEqual(a.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(M.migrateEstateOwnershipReceipts(a).changed, true);
  console.log('ROLLBACK OK: original schema + UNIQUE(purchase_tx) + UNIQUE(tx_hash) restored; all single-lot rows kept; single purchase and replay rejection work; re-migrate OK');
  a.close();
 });
 db.close();
 fs.rmSync(dir, {recursive: true, force: true});
});
