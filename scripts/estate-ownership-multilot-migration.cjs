#!/usr/bin/env node
'use strict';
// Operator tool for the Estates ownership receipt migration. Not run by the server.
// Usage:
//   node scripts/estate-ownership-multilot-migration.cjs status   <db-file>
//   node scripts/estate-ownership-multilot-migration.cjs migrate  <db-file>
//   node scripts/estate-ownership-multilot-migration.cjs rollback <db-file>
//   node scripts/estate-ownership-multilot-migration.cjs receipts <db-file>
// Take a backup copy of the database before migrate/rollback. Rollback refuses
// (rollback_blocked_multilot_rows_exist) once any multi-lot receipt exists.
const {DatabaseSync} = require('node:sqlite');
const M = require('../server/estate-ownership-multilot-migration');
const [cmd, file] = process.argv.slice(2);
if (!['status', 'migrate', 'rollback', 'receipts'].includes(cmd) || !file) {
 console.error('usage: status|migrate|rollback|receipts <db-file>'); process.exit(2);
}
const db = new DatabaseSync(file);
try {
 let out;
 if (cmd === 'status') out = {state: M.migrationState(db), ownershipRows: db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n};
 else if (cmd === 'migrate') out = M.migrateEstateOwnershipReceipts(db);
 else if (cmd === 'rollback') out = M.rollbackEstateOwnershipReceipts(db);
 else out = M.readEstatePurchaseReceipts(db);
 console.log(JSON.stringify(out, null, 2));
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { db.close(); }
