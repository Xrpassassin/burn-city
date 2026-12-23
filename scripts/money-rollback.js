#!/usr/bin/env node
// Roll the money state back from SQLite to the whole-file JSON stores the pre-SQLite code reads.
//   node scripts/money-rollback.js [--dry-run]        (DATA_DIR defaults to /data)
// 1) writes ranked_tickets.json, ranked_matches.json, ranked_used_tx.json, burn_owed.json (atomic, fsynced) from the tables,
// 2) verifies them, 3) clears the four tables and their migration markers (so a later upgrade re-imports cleanly).
// The *.migrated backups are never touched. Run it right before restarting onto the old code (see docs/money-state-sqlite.md).
const path = require('path'), fs = require('fs');
process.env.DATA_DIR = process.env.DATA_DIR || '/data';
const dry = process.argv.includes('--dry-run');
const C = require('../server/config'), S = require('../server/store'), { DatabaseSync } = require('node:sqlite');
const { create } = require('../server/money-store');
const db = new DatabaseSync(path.join(C.DATA_DIR, 'shop.db'));
const M = create({ db, dir: C.DATA_DIR, store: S });   // does NOT migrate
const before = M.counts();
const data = { tickets: M.tickets.load(), matches: M.matches.load(), used: M.usedTx.all(), owed: M.burnOwed.get() };
console.log('tables:', JSON.stringify(before));
if (dry) { console.log('dry run - nothing written'); process.exit(0); }
for (const f of Object.values(M.FILES)) if (fs.existsSync(S.file(f))) { console.error('refusing: ' + f + ' already exists in ' + C.DATA_DIR + ' (move it away first)'); process.exit(2); }
S.save(M.FILES.tickets, data.tickets); S.save(M.FILES.matches, data.matches); S.save(M.FILES.usedTx, data.used); S.save(M.FILES.burnOwed, { drops: data.owed });
const chk = { tickets: Object.keys(S.load(M.FILES.tickets, {})).length, matches: Object.keys(S.load(M.FILES.matches, {})).length, usedTx: S.load(M.FILES.usedTx, []).length, burnOwedDrops: S.load(M.FILES.burnOwed, { drops: -1 }).drops };
if (JSON.stringify(chk) !== JSON.stringify(before)) { console.error('verification failed', JSON.stringify(chk), 'vs', JSON.stringify(before)); process.exit(3); }
db.exec('BEGIN IMMEDIATE'); try { for (const t of ['ranked_tickets', 'ranked_matches', 'ranked_used_tx', 'burn_owed']) db.exec('DELETE FROM ' + t); db.exec("DELETE FROM money_migrations WHERE name IN ('ranked_tickets.json','ranked_matches.json','ranked_used_tx.json','burn_owed.json')"); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
console.log('rolled back to JSON:', JSON.stringify(chk));
