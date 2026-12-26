'use strict';
// Estates ownership receipt migration (draft, standalone, NOT wired into server startup).
//
// Goal: let ONE verified XRPL purchase_tx settle 1..150 distinct property_ids in
// estate_property_ownership and estate_ownership_history, while every existing row
// stays byte-for-byte identical and a purchase_tx can never be reused by a second
// checkout or credit lots twice.
//
// Design:
//  * estate_purchase_receipts: one row per verified purchase_tx (PRIMARY KEY, NOCASE).
//    checkout_id is UNIQUE, so one checkout can never record two receipts.
//  * estate_purchase_receipt_lots: the exact (purchase_tx, property_id) pairs a receipt
//    covers, UNIQUE(property_id) so a lot belongs to at most one receipt.
//  * estate_property_ownership is rebuilt WITHOUT the column-level UNIQUE on purchase_tx
//    (property_id stays PRIMARY KEY). A non-unique index on purchase_tx replaces it.
//  * estate_ownership_history is rebuilt with UNIQUE(tx_hash) -> UNIQUE(tx_hash, property_id).
//  * Triggers enforce, at the database level and regardless of which code writes:
//    - an ownership row's purchase_tx must be a recorded receipt that lists that property;
//    - a receipt lot can only be added while its receipt is 'open' (same transaction);
//    - receipts and receipt lots are immutable (no UPDATE/DELETE), so settled receipts
//      can never be extended, re-pointed or erased;
//    - legacy single-lot writers that insert ownership directly get an automatic
//      'single' receipt, so their behaviour and replay rejection are unchanged.
// Nothing here enables sales, bulk checkout, transfers or payouts.

const MAX_LOTS_PER_RECEIPT = 150;
const HASH = /^[A-Fa-f0-9]{64}$/;
const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const META = 'estate_ownership_receipt_migration';
const RECEIPTS = 'estate_purchase_receipts';
const LOTS = 'estate_purchase_receipt_lots';
const OWNERSHIP = 'estate_property_ownership';
const HISTORY = 'estate_ownership_history';
const TX_INDEX = 'estate_property_ownership_purchase_tx_idx';

const q = name => '"' + String(name).replaceAll('"', '""') + '"';
const tableSql = (db, name) => db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(name)?.sql || null;
const exists = (db, name) => !!db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(name);
const triggersOf = (db, table) => db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name=?").all(table).map(r => r.name);

function purchaseTxIsUnique(db) {
 for (const idx of db.prepare(`PRAGMA index_list(${q(OWNERSHIP)})`).all()) {
  if (!idx.unique) continue;
  const cols = db.prepare(`PRAGMA index_info(${q(idx.name)})`).all().map(c => c.name);
  if (cols.length === 1 && cols[0] === 'purchase_tx') return true;
 }
 return false;
}

function migrationState(db) {
 if (!tableSql(db, OWNERSHIP)) return 'no_ownership_table';
 const meta = exists(db, META);
 const unique = purchaseTxIsUnique(db);
 if (meta && !unique && exists(db, RECEIPTS) && exists(db, LOTS)) return 'migrated';
 if (!meta && unique && !exists(db, RECEIPTS) && !exists(db, LOTS)) return 'legacy';
 return 'inconsistent';
}

// Find the column-level UNIQUE on purchase_tx in a CREATE TABLE statement.
function stripPurchaseTxUnique(sql) {
 const re = /(\bpurchase_tx\s+TEXT\s+NOT\s+NULL)\s+UNIQUE\b/i;
 if (!re.test(sql)) throw Error('ownership_purchase_tx_unique_not_found');
 return sql.replace(re, '$1');
}
function stripHistoryTxUnique(sql) {
 const re = /(\btx_hash\s+TEXT\s+NOT\s+NULL)\s+UNIQUE\b/i;
 if (!re.test(sql)) throw Error('history_tx_hash_unique_not_found');
 return sql.replace(re, '$1');
}

// Rebuild a table from newSql, copying every row and restoring its own indexes/triggers.
// legacy_alter_table keeps other tables' FOREIGN KEY clauses pointing at the table name.
function rebuild(db, table, newSql, transform = sql => sql) {
 const objects = db.prepare("SELECT type,name,sql FROM sqlite_master WHERE tbl_name=? AND type IN ('index','trigger') AND sql IS NOT NULL").all(table);
 const cols = db.prepare(`PRAGMA table_info(${q(table)})`).all().map(c => q(c.name)).join(',');
 const seq = db.prepare("SELECT seq FROM sqlite_sequence WHERE name=?").get(table);
 const tmp = table + '__receipt_migration';
 if (exists(db, tmp)) throw Error('stale_migration_temp_table');
 const tmpSql = newSql.replace(new RegExp('^(\\s*CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?)("' + table + '"|' + table + '\\b)', 'i'), '$1' + q(tmp));
 if (tmpSql === newSql) throw Error('unrecognised_create_table_statement');
 db.exec(tmpSql);
 db.exec(`INSERT INTO ${q(tmp)}(${cols}) SELECT ${cols} FROM ${q(table)}`);
 const before = db.prepare(`SELECT COUNT(*) n FROM ${q(table)}`).get().n;
 db.exec(`DROP TABLE ${q(table)}`);
 db.exec(`ALTER TABLE ${q(tmp)} RENAME TO ${q(table)}`);
 for (const o of objects) db.exec(transform(o.sql, o));
 if (seq && db.prepare("SELECT 1 FROM sqlite_sequence WHERE name=?").get(table)) db.prepare('UPDATE sqlite_sequence SET seq=MAX(seq,?) WHERE name=?').run(seq.seq, table);
 const after = db.prepare(`SELECT COUNT(*) n FROM ${q(table)}`).get().n;
 if (before !== after) throw Error('migration_row_count_mismatch');
}

function fingerprint(db, table) {
 const rows = db.prepare(`SELECT * FROM ${q(table)} ORDER BY rowid`).all();
 return JSON.stringify(rows, (k, v) => typeof v === 'bigint' ? v.toString() : v);
}

function inTransaction(db, fn) {
 const fk = db.prepare('PRAGMA foreign_keys').get().foreign_keys;
 const legacy = db.prepare('PRAGMA legacy_alter_table').get().legacy_alter_table;
 if (db.isTransaction) throw Error('migration_requires_no_open_transaction');
 db.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; BEGIN IMMEDIATE');
 try { const r = fn(); db.exec('COMMIT'); return r; }
 catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
 finally { db.exec(`PRAGMA legacy_alter_table=${legacy ? 'ON' : 'OFF'}; PRAGMA foreign_keys=${fk ? 'ON' : 'OFF'}`); }
}

function checkIntegrity(db) {
 const fk = db.prepare('PRAGMA foreign_key_check').all();
 if (fk.length) throw Error('foreign_key_check_failed');
 const ok = db.prepare('PRAGMA integrity_check').get();
 if (Object.values(ok)[0] !== 'ok') throw Error('integrity_check_failed');
}

const HISTORY_DDL = `CREATE TABLE IF NOT EXISTS estate_ownership_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, from_acct TEXT, to_acct TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('primary','resale')), price_drops INTEGER NOT NULL CHECK(price_drops>=0),
  tx_hash TEXT NOT NULL UNIQUE, listing_id TEXT, at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS estate_ownership_history_property ON estate_ownership_history(property_id, at);`;

const TRIGGERS = [
 // Receipt lots may only be added while the receipt is open (inside its settlement transaction).
 `CREATE TRIGGER estate_receipt_lots_require_open BEFORE INSERT ON ${LOTS} BEGIN
   SELECT RAISE(ABORT,'receipt_not_open') WHERE COALESCE((SELECT state FROM ${RECEIPTS} WHERE purchase_tx=NEW.purchase_tx),'missing')<>'open';
   SELECT RAISE(ABORT,'receipt_lot_limit') WHERE (SELECT COUNT(*) FROM ${LOTS} WHERE purchase_tx=NEW.purchase_tx) >= (SELECT lot_count FROM ${RECEIPTS} WHERE purchase_tx=NEW.purchase_tx);
  END`,
 `CREATE TRIGGER estate_receipt_lots_immutable_update BEFORE UPDATE ON ${LOTS} BEGIN SELECT RAISE(ABORT,'receipt_lot_immutable'); END`,
 `CREATE TRIGGER estate_receipt_lots_immutable_delete BEFORE DELETE ON ${LOTS} BEGIN SELECT RAISE(ABORT,'receipt_lot_immutable'); END`,
 // Receipts: identity fields are immutable; the only allowed change is open -> settled.
 `CREATE TRIGGER estate_receipts_immutable_update BEFORE UPDATE ON ${RECEIPTS} BEGIN
   SELECT RAISE(ABORT,'receipt_immutable') WHERE NOT (OLD.state='open' AND NEW.state='settled'
     AND NEW.purchase_tx=OLD.purchase_tx AND NEW.checkout_id=OLD.checkout_id AND NEW.kind=OLD.kind
     AND NEW.buyer=OLD.buyer AND NEW.lot_count=OLD.lot_count AND NEW.amount_drops=OLD.amount_drops AND NEW.settled_at=OLD.settled_at);
  END`,
 `CREATE TRIGGER estate_receipts_immutable_delete BEFORE DELETE ON ${RECEIPTS} BEGIN SELECT RAISE(ABORT,'receipt_immutable'); END`,
 // Legacy single-lot writers insert ownership directly. Give them a 'single' receipt so the
 // receipt-lot guard below applies to them too. A reused tx fails on the receipt PRIMARY KEY.
 `CREATE TRIGGER estate_ownership_legacy_receipt AFTER INSERT ON ${OWNERSHIP}
  WHEN NOT EXISTS (SELECT 1 FROM ${RECEIPTS} WHERE purchase_tx=NEW.purchase_tx) BEGIN
   INSERT INTO ${RECEIPTS}(purchase_tx,checkout_id,kind,buyer,lot_count,amount_drops,state,settled_at)
    VALUES(NEW.purchase_tx,'legacy-single:'||NEW.property_id,'single',NEW.acct,1,NEW.purchase_amount_drops,'open',NEW.purchased_at);
   INSERT INTO ${LOTS}(purchase_tx,property_id) VALUES(NEW.purchase_tx,NEW.property_id);
   UPDATE ${RECEIPTS} SET state='settled' WHERE purchase_tx=NEW.purchase_tx;
  END`,
 // Every ownership row must be covered by a receipt lot of the SAME purchase_tx.
 `CREATE TRIGGER estate_ownership_requires_receipt_lot BEFORE INSERT ON ${OWNERSHIP}
  WHEN EXISTS (SELECT 1 FROM ${RECEIPTS} WHERE purchase_tx=NEW.purchase_tx)
   AND NOT EXISTS (SELECT 1 FROM ${LOTS} WHERE purchase_tx=NEW.purchase_tx AND property_id=NEW.property_id) BEGIN
   SELECT RAISE(ABORT,'payment_already_used');
  END`,
 `CREATE TRIGGER estate_ownership_receipt_tx_immutable BEFORE UPDATE OF purchase_tx, property_id ON ${OWNERSHIP}
  WHEN NEW.purchase_tx<>OLD.purchase_tx OR NEW.property_id<>OLD.property_id BEGIN
   SELECT RAISE(ABORT,'ownership_receipt_immutable');
  END`,
 // History: a primary record must carry the property's recorded purchase_tx.
 `CREATE TRIGGER estate_history_primary_matches_receipt BEFORE INSERT ON ${HISTORY}
  WHEN NEW.kind='primary' AND EXISTS (SELECT 1 FROM ${OWNERSHIP} WHERE property_id=NEW.property_id)
   AND NOT EXISTS (SELECT 1 FROM ${OWNERSHIP} WHERE property_id=NEW.property_id AND purchase_tx=NEW.tx_hash) BEGIN
   SELECT RAISE(ABORT,'history_receipt_mismatch');
  END`,
];

function migrateEstateOwnershipReceipts(db, {now = Date.now()} = {}) {
 if (!db || typeof db.prepare !== 'function' || typeof db.exec !== 'function') throw new TypeError('sqlite_db_required');
 const state = migrationState(db);
 if (state === 'migrated') return {changed: false, state};
 if (state !== 'legacy') throw Error('ownership_schema_' + state);
 return inTransaction(db, () => {
  const ownershipSql = tableSql(db, OWNERSHIP);
  // History may not exist yet on a fresh DB; create it exactly as the resale module would.
  // (loading the module has no side effects; the DDL below is copied from it)
  if (!tableSql(db, HISTORY)) db.exec(HISTORY_DDL);
  const historySql = tableSql(db, HISTORY);
  const ownBefore = fingerprint(db, OWNERSHIP);
  const histBefore = historySql ? fingerprint(db, HISTORY) : null;
  db.exec(`CREATE TABLE ${META}(id INTEGER PRIMARY KEY CHECK(id=1), ownership_sql TEXT NOT NULL, history_sql TEXT, applied_at INTEGER NOT NULL)`);
  db.prepare(`INSERT INTO ${META}(id,ownership_sql,history_sql,applied_at) VALUES(1,?,?,?)`).run(ownershipSql, historySql, now);

  db.exec(`CREATE TABLE ${RECEIPTS}(
   purchase_tx TEXT PRIMARY KEY COLLATE NOCASE,
   checkout_id TEXT NOT NULL UNIQUE,
   kind TEXT NOT NULL CHECK(kind IN ('single','bulk')),
   buyer TEXT NOT NULL,
   lot_count INTEGER NOT NULL CHECK(lot_count BETWEEN 1 AND ${MAX_LOTS_PER_RECEIPT}),
   amount_drops INTEGER NOT NULL CHECK(amount_drops>=0),
   state TEXT NOT NULL CHECK(state IN ('open','settled')),
   settled_at INTEGER NOT NULL)`);
  db.exec(`CREATE TABLE ${LOTS}(
   purchase_tx TEXT NOT NULL COLLATE NOCASE REFERENCES ${RECEIPTS}(purchase_tx),
   property_id TEXT NOT NULL UNIQUE,
   PRIMARY KEY(purchase_tx, property_id))`);

  rebuild(db, OWNERSHIP, stripPurchaseTxUnique(ownershipSql), sql =>
   // The old UNIQUE auto-index is implicit; explicit indexes/triggers are restored as-is.
   sql);
  if (!db.prepare(`PRAGMA index_list(${q(OWNERSHIP)})`).all().some(i => db.prepare(`PRAGMA index_info(${q(i.name)})`).all().map(c => c.name).join() === 'purchase_tx'))
   db.exec(`CREATE INDEX ${TX_INDEX} ON ${OWNERSHIP}(purchase_tx)`);
  if (purchaseTxIsUnique(db)) throw Error('ownership_unique_not_removed');

  if (historySql) {
   rebuild(db, HISTORY, stripHistoryTxUnique(historySql));
   db.exec(`CREATE UNIQUE INDEX estate_ownership_history_tx_property ON ${HISTORY}(tx_hash, property_id)`);
  }

  // Backfill one settled 'single' receipt per existing property, unchanged rows.
  db.exec(`INSERT INTO ${RECEIPTS}(purchase_tx,checkout_id,kind,buyer,lot_count,amount_drops,state,settled_at)
   SELECT purchase_tx,'legacy-single:'||property_id,'single',acct,1,purchase_amount_drops,'settled',purchased_at FROM ${OWNERSHIP}`);
  db.exec(`INSERT INTO ${LOTS}(purchase_tx,property_id) SELECT purchase_tx,property_id FROM ${OWNERSHIP}`);
  for (const sql of TRIGGERS) {
   if (!historySql && sql.includes(`ON ${HISTORY}`)) continue;
   db.exec(sql);
  }
  if (fingerprint(db, OWNERSHIP) !== ownBefore) throw Error('migration_changed_existing_ownership');
  if (historySql && fingerprint(db, HISTORY) !== histBefore) throw Error('migration_changed_existing_history');
  checkIntegrity(db);
  return {changed: true, state: 'migrated', receipts: db.prepare(`SELECT COUNT(*) n FROM ${RECEIPTS}`).get().n};
 });
}

function multiLotRows(db) {
 const dupOwn = db.prepare(`SELECT COUNT(*) n FROM (SELECT purchase_tx FROM ${OWNERSHIP} GROUP BY UPPER(purchase_tx) HAVING COUNT(*)>1)`).get().n;
 const bulk = exists(db, RECEIPTS) ? db.prepare(`SELECT COUNT(*) n FROM ${RECEIPTS} WHERE kind='bulk' OR lot_count>1`).get().n : 0;
 const dupHist = tableSql(db, HISTORY) ? db.prepare(`SELECT COUNT(*) n FROM (SELECT tx_hash FROM ${HISTORY} GROUP BY tx_hash HAVING COUNT(*)>1)`).get().n : 0;
 return {dupOwn, bulk, dupHist};
}

function rollbackEstateOwnershipReceipts(db) {
 if (!db || typeof db.prepare !== 'function' || typeof db.exec !== 'function') throw new TypeError('sqlite_db_required');
 const state = migrationState(db);
 if (state === 'legacy') return {changed: false, state};
 if (state !== 'migrated') throw Error('ownership_schema_' + state);
 return inTransaction(db, () => {
  const m = multiLotRows(db);
  if (m.dupOwn || m.bulk || m.dupHist) throw Error('rollback_blocked_multilot_rows_exist');
  const meta = db.prepare(`SELECT ownership_sql,history_sql FROM ${META} WHERE id=1`).get();
  for (const name of triggersOf(db, OWNERSHIP)) if (name.startsWith('estate_ownership_legacy_receipt') || name.startsWith('estate_ownership_requires_receipt_lot') || name.startsWith('estate_ownership_receipt_tx_immutable')) db.exec(`DROP TRIGGER ${q(name)}`);
  for (const name of triggersOf(db, HISTORY)) if (name === 'estate_history_primary_matches_receipt') db.exec(`DROP TRIGGER ${q(name)}`);
  const ownBefore = fingerprint(db, OWNERSHIP);
  rebuild(db, OWNERSHIP, meta.ownership_sql, (sql, o) => { if (o.name === TX_INDEX) return 'SELECT 1'; return sql; });
  if (!purchaseTxIsUnique(db)) throw Error('rollback_unique_not_restored');
  if (meta.history_sql && tableSql(db, HISTORY)) {
   db.exec('DROP INDEX IF EXISTS estate_ownership_history_tx_property');
   const histBefore = fingerprint(db, HISTORY);
   rebuild(db, HISTORY, meta.history_sql);
   if (fingerprint(db, HISTORY) !== histBefore) throw Error('rollback_changed_history');
  }
  if (fingerprint(db, OWNERSHIP) !== ownBefore) throw Error('rollback_changed_ownership');
  db.exec(`DROP TABLE ${LOTS}; DROP TABLE ${RECEIPTS}; DROP TABLE ${META};`);
  checkIntegrity(db);
  return {changed: true, state: 'legacy'};
 });
}

// Atomic settlement of 1..150 distinct lots under ONE verified purchase_tx.
// verification must be produced by trusted server-side ledger validation; this
// function never accepts client claims (same contract as estate-sale-settlement).
// lots: [{propertyId, owner, amountDrops, shareUnits}] ; owner may differ from the
// payer when a DEV distribution assigns lots to holders.
function settleEstatePurchaseReceipt(db, {checkoutId, verification, lots, now = Date.now()} = {}) {
 if (migrationState(db) !== 'migrated') throw Error('ownership_receipt_migration_required');
 if (typeof checkoutId !== 'string' || !/^[A-Za-z0-9:_-]{8,120}$/.test(checkoutId)) throw new TypeError('invalid_checkout_id');
 if (!verification || verification.settlementVerified !== true || verification.validated !== true || verification.ownershipAssigned !== false)
  throw Error('trusted_payment_verification_required');
 const hash = verification.txHash;
 if (typeof hash !== 'string' || !HASH.test(hash)) throw Error('invalid_verified_payment_hash');
 if (verification.checkoutId !== checkoutId) throw Error('payment_checkout_mismatch');
 if (!ACCOUNT.test(verification.payer || '')) throw Error('invalid_verified_payer');
 if (!Number.isSafeInteger(verification.ledgerIndex) || verification.ledgerIndex < 1) throw Error('verified_ledger_required');
 if (!Number.isSafeInteger(verification.amountDrops) || verification.amountDrops <= 0) throw Error('invalid_verified_amount');
 if (!Number.isSafeInteger(now) || now < 1) throw new TypeError('invalid_settlement_timestamp');
 if (!Array.isArray(lots) || lots.length < 1 || lots.length > MAX_LOTS_PER_RECEIPT) throw Error('invalid_lot_count');
 const ids = new Set();
 let sum = 0;
 for (const l of lots) {
  if (!l || typeof l.propertyId !== 'string' || !l.propertyId || ids.has(l.propertyId)) throw Error('duplicate_or_invalid_property_id');
  if (!ACCOUNT.test(l.owner || '')) throw Error('invalid_lot_owner');
  if (!Number.isSafeInteger(l.amountDrops) || l.amountDrops < 0) throw Error('invalid_lot_amount');
  if (!Number.isSafeInteger(l.shareUnits) || l.shareUnits < 1) throw Error('invalid_share_units');
  ids.add(l.propertyId); sum += l.amountDrops;
 }
 if (sum !== verification.amountDrops) throw Error('lot_amounts_do_not_match_payment');
 const hasHistory = !!tableSql(db, HISTORY);
 db.exec('BEGIN IMMEDIATE');
 try {
  const prior = db.prepare(`SELECT * FROM ${RECEIPTS} WHERE purchase_tx=?`).get(hash);
  const priorCheckout = db.prepare(`SELECT * FROM ${RECEIPTS} WHERE checkout_id=?`).get(checkoutId);
  if (prior || priorCheckout) {
   // Idempotent replay of the SAME settlement returns the stored result; anything
   // else (same tx, other checkout; same checkout, other tx; different lots) is rejected.
   if (!prior || prior.checkout_id !== checkoutId || prior.state !== 'settled') throw Error('payment_already_used');
   const stored = db.prepare(`SELECT l.property_id, o.acct, o.purchase_amount_drops, o.share_units FROM ${LOTS} l JOIN ${OWNERSHIP} o ON o.property_id=l.property_id AND o.purchase_tx=l.purchase_tx WHERE l.purchase_tx=? ORDER BY l.property_id`).all(hash);
   const want = [...lots].sort((a, b) => a.propertyId < b.propertyId ? -1 : 1);
   const same = stored.length === want.length && stored.every((r, i) => r.property_id === want[i].propertyId && r.acct === want[i].owner && r.purchase_amount_drops === want[i].amountDrops && r.share_units === want[i].shareUnits);
   if (!same || prior.amount_drops !== verification.amountDrops || prior.buyer !== verification.payer) throw Error('payment_already_used');
   db.exec('COMMIT');
   return {replayed: true, purchaseTx: prior.purchase_tx, checkoutId, propertyIds: stored.map(r => r.property_id)};
  }
  // A tx recorded anywhere else (legacy ownership without receipt cannot exist after
  // migration, but resale payments and history hashes are also checked) is spent.
  if (db.prepare(`SELECT 1 FROM ${OWNERSHIP} WHERE UPPER(purchase_tx)=UPPER(?)`).get(hash)) throw Error('payment_already_used');
  if (hasHistory && db.prepare(`SELECT 1 FROM ${HISTORY} WHERE UPPER(tx_hash)=UPPER(?)`).get(hash)) throw Error('payment_already_used');
  if (exists(db, 'estate_resale_reservations') && db.prepare(`SELECT 1 FROM estate_resale_reservations WHERE UPPER(payment_tx)=UPPER(?)`).get(hash)) throw Error('payment_already_used');
  const kind = lots.length === 1 ? 'single' : 'bulk';
  db.prepare(`INSERT INTO ${RECEIPTS}(purchase_tx,checkout_id,kind,buyer,lot_count,amount_drops,state,settled_at) VALUES(?,?,?,?,?,?,'open',?)`)
   .run(hash, checkoutId, kind, verification.payer, lots.length, verification.amountDrops, now);
  const addLot = db.prepare(`INSERT INTO ${LOTS}(purchase_tx,property_id) VALUES(?,?)`);
  const owned = db.prepare(`SELECT 1 FROM ${OWNERSHIP} WHERE property_id=?`);
  const ins = db.prepare(`INSERT INTO ${OWNERSHIP}(property_id,acct,purchase_tx,purchase_amount_drops,share_units,purchased_at) VALUES(?,?,?,?,?,?)`);
  const hist = hasHistory ? db.prepare(`INSERT INTO ${HISTORY}(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)`) : null;
  for (const l of lots) {
   if (owned.get(l.propertyId)) throw Error('property_already_owned');
   addLot.run(hash, l.propertyId);
   ins.run(l.propertyId, l.owner, hash, l.amountDrops, l.shareUnits, now);
   if (hist && !db.prepare(`SELECT 1 FROM ${HISTORY} WHERE tx_hash=? AND property_id=?`).get(hash, l.propertyId)) hist.run(l.propertyId, l.owner, l.amountDrops, hash, now);
  }
  db.prepare(`UPDATE ${RECEIPTS} SET state='settled' WHERE purchase_tx=?`).run(hash);
  db.exec('COMMIT');
  return {replayed: false, purchaseTx: hash, checkoutId, propertyIds: lots.map(l => l.propertyId)};
 } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

// Read-only accounting view: one entry per verified receipt with its exact lots.
function readEstatePurchaseReceipts(db) {
 if (migrationState(db) !== 'migrated') throw Error('ownership_receipt_migration_required');
 return db.prepare(`SELECT * FROM ${RECEIPTS} ORDER BY settled_at, purchase_tx`).all().map(r => ({
  purchaseTx: r.purchase_tx, checkoutId: r.checkout_id, kind: r.kind, payer: r.buyer, lotCount: r.lot_count,
  amountDrops: r.amount_drops, state: r.state, settledAt: r.settled_at,
  lots: db.prepare(`SELECT l.property_id AS propertyId, o.acct AS owner, o.purchase_amount_drops AS amountDrops, o.share_units AS shareUnits
    FROM ${LOTS} l LEFT JOIN ${OWNERSHIP} o ON o.property_id=l.property_id WHERE l.purchase_tx=? ORDER BY l.property_id`).all(r.purchase_tx)
 }));
}

module.exports = {MAX_LOTS_PER_RECEIPT, migrationState, migrateEstateOwnershipReceipts, rollbackEstateOwnershipReceipts, settleEstatePurchaseReceipt, readEstatePurchaseReceipts};
