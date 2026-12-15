'use strict';
// Money state in SQLite (storage change only - amounts, recipients, payout policy and burn percentages are untouched).
// Replaces the whole-file JSON stores ranked_tickets.json, ranked_matches.json, ranked_used_tx.json and burn_owed.json with
// tables in the existing DATA_DIR/shop.db, so every change is one atomic transaction and the replay guard is a UNIQUE key.
//   ranked_tickets / ranked_matches  id -> JSON record (same shape as before; load() returns the same {id: record} object)
//   ranked_used_tx                   hash PRIMARY KEY  (add() === false means "already used": replay)
//   burn_owed                        single row; add()/sub() are atomic increments (no read-modify-write races)
// One-time, idempotent startup migration: each JSON file is imported inside one transaction, the counts are verified, a
// marker row is written, and only then is the file renamed to <name>.migrated (kept as the backup). Re-running is a no-op.
// Rollback: node scripts/money-rollback.js  (writes the JSON files back from the tables and clears the tables/markers).
const fs = require('fs'), path = require('path');

const FILES = { tickets: 'ranked_tickets.json', matches: 'ranked_matches.json', usedTx: 'ranked_used_tx.json', burnOwed: 'burn_owed.json' };
const SCHEMA = `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS ranked_tickets(id TEXT PRIMARY KEY, body TEXT NOT NULL, updated INTEGER);
CREATE TABLE IF NOT EXISTS ranked_matches(id TEXT PRIMARY KEY, body TEXT NOT NULL, updated INTEGER);
CREATE TABLE IF NOT EXISTS ranked_used_tx(hash TEXT PRIMARY KEY, t INTEGER);
CREATE TABLE IF NOT EXISTS burn_owed(id INTEGER PRIMARY KEY CHECK(id = 1), drops NUMERIC NOT NULL);
CREATE TABLE IF NOT EXISTS money_migrations(name TEXT PRIMARY KEY, records INTEGER, at INTEGER);`;

function create({ db, dir, store, log = (...a) => console.log('[money-store]', ...a) }) {
  db.exec(SCHEMA);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };

  // id -> record object table with diff-based save: the in-memory object is the working copy (as before); save() writes only what changed
  // (and deletes what disappeared) in ONE transaction.
  function recordTable(name) {
    const sel = db.prepare('SELECT id, body FROM ' + name), up = db.prepare('INSERT INTO ' + name + '(id, body, updated) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body, updated=excluded.updated'),
      del = db.prepare('DELETE FROM ' + name + ' WHERE id=?'), cnt = db.prepare('SELECT COUNT(*) n FROM ' + name);
    let seen = new Map();
    return {
      load() { const o = {}; seen = new Map(); for (const r of sel.all()) { o[r.id] = JSON.parse(r.body); seen.set(r.id, r.body); } return o; },
      save(obj) {
        const next = new Map(); for (const [id, rec] of Object.entries(obj || {})) next.set(id, JSON.stringify(rec));
        const changed = [...next].filter(([id, b]) => seen.get(id) !== b), gone = [...seen.keys()].filter(id => !next.has(id));
        if (!changed.length && !gone.length) return;
        tx(() => { const now = Date.now(); for (const [id, b] of changed) up.run(id, b, now); for (const id of gone) del.run(id); });
        seen = next;
      },
      count: () => cnt.get().n,
    };
  }
  const tickets = recordTable('ranked_tickets'), matches = recordTable('ranked_matches');
  const usedSel = db.prepare('SELECT 1 FROM ranked_used_tx WHERE hash=?'), usedIns = db.prepare('INSERT OR IGNORE INTO ranked_used_tx(hash, t) VALUES(?,?)'), usedCnt = db.prepare('SELECT COUNT(*) n FROM ranked_used_tx');
  const usedTx = {
    has: h => !!usedSel.get(String(h)),
    add: h => usedIns.run(String(h), Date.now()).changes === 1,   // false = already present (UNIQUE key) -> replay
    all: () => db.prepare('SELECT hash FROM ranked_used_tx ORDER BY rowid').all().map(r => r.hash),
    count: () => usedCnt.get().n,
  };
  const owedGet = db.prepare('SELECT drops FROM burn_owed WHERE id=1'), owedInit = db.prepare('INSERT OR IGNORE INTO burn_owed(id, drops) VALUES(1, 0)');
  const burnOwed = {
    get: () => { const r = owedGet.get(); return r ? +r.drops : 0; },
    add: n => { if (!Number.isFinite(+n)) return false; owedInit.run(); db.prepare('UPDATE burn_owed SET drops = drops + ? WHERE id=1').run(+n); return true; },
    sub: n => { if (!Number.isFinite(+n)) return false; owedInit.run(); db.prepare('UPDATE burn_owed SET drops = drops - ? WHERE id=1').run(+n); return true; },
  };
  const counts = () => ({ tickets: tickets.count(), matches: matches.count(), usedTx: usedTx.count(), burnOwedDrops: burnOwed.get() });

  // ---- one-time JSON -> SQLite import ----
  const markerGet = db.prepare('SELECT records FROM money_migrations WHERE name=?'), markerIns = db.prepare('INSERT OR IGNORE INTO money_migrations(name, records, at) VALUES(?,?,?)');
  function retire(p) { let dest = p + '.migrated'; if (fs.existsSync(dest)) dest = p + '.migrated-' + Date.now(); fs.renameSync(p, dest); return dest; }
  function migrate() {
    const out = {};
    const specs = [
      ['tickets', 'ranked_tickets', {}, o => Object.entries(o || {}), rows => { const st = db.prepare('INSERT OR IGNORE INTO ranked_tickets(id, body, updated) VALUES(?,?,?)'); for (const [id, r] of rows) st.run(id, JSON.stringify(r), Date.now()); return rows.length; }],
      ['matches', 'ranked_matches', {}, o => Object.entries(o || {}), rows => { const st = db.prepare('INSERT OR IGNORE INTO ranked_matches(id, body, updated) VALUES(?,?,?)'); for (const [id, r] of rows) st.run(id, JSON.stringify(r), Date.now()); return rows.length; }],
      ['usedTx', 'ranked_used_tx', [], a => [...new Set((Array.isArray(a) ? a : []).map(String))], rows => { for (const h of rows) usedIns.run(h, Date.now()); return rows.length; }],
      ['burnOwed', 'burn_owed', { drops: 0 }, o => [Number(o && o.drops) || 0], rows => { db.prepare('INSERT OR IGNORE INTO burn_owed(id, drops) VALUES(1, ?)').run(rows[0]); return 1; }],
    ];
    for (const [key, table, dflt, toRows, put] of specs) {
      const p = store.file(FILES[key]);
      if (!fs.existsSync(p)) { out[key] = 'no_json'; continue; }
      if (markerGet.get(FILES[key])) { out[key] = 'retired:' + path.basename(retire(p)); log('leftover', FILES[key], 'already imported - renamed'); continue; }
      const rows = toRows(store.load(FILES[key], dflt));   // store.load keeps the .bak recovery / corruption handling the old code had
      tx(() => {
        const n = put(rows);
        const have = key === 'burnOwed' ? 1 : db.prepare('SELECT COUNT(*) n FROM ' + table).get().n;
        if (have < rows.length) throw new Error('money_migration_count_mismatch:' + key + ' json=' + rows.length + ' db=' + have);
        markerIns.run(FILES[key], rows.length, Date.now());
      });
      out[key] = rows.length + ' imported -> ' + path.basename(retire(p));
      log('migrated', FILES[key], rows.length, 'records');
    }
    return out;
  }
  return { tickets, matches, usedTx, burnOwed, counts, migrate, db, FILES };
}

let instance = null;
// Default instance on DATA_DIR/shop.db (the same file payments.js keeps ownership in), migrated on first use.
function get() {
  if (instance) return instance;
  const C = require('./config'), store = require('./store'), { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(C.DATA_DIR, 'shop.db'));
  instance = create({ db, dir: C.DATA_DIR, store }); instance.migrate();
  return instance;
}
module.exports = { create, get, FILES, SCHEMA };
