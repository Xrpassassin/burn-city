'use strict';
// Optional Chicken Companion for players who own at least one Chicken Run / Roost chicken.
// Ownership lives in the Roost store (data/roost-owned-birds.db, table roost_birds, written by
// server/chicken-arena-ownership.js after a verified BLACK checkout). This module only READS that file
// (query_only sqlite, never creates it), so it cannot disturb checkout. The toggle preference is stored per
// signed XRPL account in shop.db, next to the Raccoon Companion preference. City presence re-broadcasts the
// follower finishes only for accounts that opted in AND still own a Roost chicken.
// Uses only node built-ins, so isolated city.js tests that run without node_modules keep working.
const fs = require('node:fs');
const path = require('node:path');

// Preference table lives in the same shop.db file payments.sdb uses, opened directly with node:sqlite so this
// module never needs payments (or xrpl) at all.
let read = null, save = null, sdb = null;
function db() {
  if (read) return;
  const { DatabaseSync } = require('node:sqlite');
  sdb = new DatabaseSync(path.join(dataDir(), 'shop.db'));
  sdb.exec('PRAGMA busy_timeout=3000');
  sdb.exec('CREATE TABLE IF NOT EXISTS chicken_companion(acct TEXT PRIMARY KEY, enabled INTEGER NOT NULL, updated INTEGER NOT NULL)');
  read = sdb.prepare('SELECT enabled FROM chicken_companion WHERE acct=?');
  save = sdb.prepare('INSERT INTO chicken_companion VALUES(?,?,?) ON CONFLICT(acct) DO UPDATE SET enabled=excluded.enabled, updated=excluded.updated');
}

const MAX_FOLLOWERS = 4;                                   // same cap as the Roost multiplayer flock design (PR #840)
const FINISHES = Object.freeze(['natural', 'midnight', 'copper', 'ember']);
const valid = acct => typeof acct === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(acct);
const dataDir = () => process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const storeFile = () => path.join(dataDir(), 'roost-owned-birds.db');

// Finish indices of up to MAX_FOLLOWERS chickens this account owns, oldest first. [] = owns none.
function ownedFinishes(acct) {
  if (!valid(acct)) return [];
  const file = storeFile();
  if (!fs.existsSync(file)) return [];
  let d = null;
  try {
    const { DatabaseSync } = require('node:sqlite');
    d = new DatabaseSync(file);   // read-write handle only so WAL stores open reliably; query_only blocks writes
    d.exec('PRAGMA query_only=ON'); d.exec('PRAGMA busy_timeout=2000');
    return ownedRows(d, acct).map(r => Math.max(0, FINISHES.indexOf(r.finish)));
  } catch { return []; }   // store missing / locked / older schema: treat as no owned chicken
  finally { try { d?.close(); } catch {} }
}


// Rows for up to MAX_FOLLOWERS owned chickens, oldest first, including each bird's own saved look.
function ownedRows(d, acct) {
  const cols = new Set(d.prepare('PRAGMA table_info(roost_birds)').all().map(c => c.name));
  const extra = ['id', 'face', 'neck', 'look_alignment', 'look_temperament', 'look_fear', 'look_intensity', 'laser'].filter(c => cols.has(c));
  return d.prepare(`SELECT finish${extra.length ? ', ' + extra.join(', ') : ''} FROM roost_birds WHERE owner=? ORDER BY acquired_at, id LIMIT ?`).all(acct, MAX_FOLLOWERS);
}
const int = (v, lo, hi, fb) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb; };
function lookOf(r) {
  return {
    id: typeof r.id === 'string' ? r.id : '',
    finish: FINISHES.includes(r.finish) ? r.finish : 'natural',
    face: typeof r.face === 'string' ? r.face : 'none',
    neck: typeof r.neck === 'string' ? r.neck : 'none',
    look: { alignment: int(r.look_alignment, -100, 100, 0), temperament: int(r.look_temperament, -100, 100, 0), fear: int(r.look_fear, -100, 100, 0), intensity: int(r.look_intensity, 0, 100, 60) },
    laser: r.laser === 1,
  };
}
// Per-bird saved looks (finish, eyewear, neckwear, character sliders, laser) for this owner.
function ownedLooks(acct) {
  if (!valid(acct)) return [];
  const file = storeFile();
  if (!fs.existsSync(file)) return [];
  let d = null;
  try {
    const { DatabaseSync } = require('node:sqlite');
    d = new DatabaseSync(file);
    d.exec('PRAGMA query_only=ON'); d.exec('PRAGMA busy_timeout=2000');
    return ownedRows(d, acct).map(lookOf);
  } catch { return []; }
  finally { try { d?.close(); } catch {} }
}

function enabled(acct) { if (!valid(acct)) return false; db(); return read.get(acct)?.enabled === 1; }

function status(acct) {
  const finishes = ownedFinishes(acct);
  const owner = finishes.length > 0;
  return { owner, enabled: owner && enabled(acct), count: finishes.length, finishes, looks: owner ? ownedLooks(acct) : [] };
}

function setEnabled(acct, on) {
  if (!valid(acct)) return { ok: false, owner: false, enabled: false, count: 0, finishes: [] };
  db();
  if (!on) { save.run(acct, 0, Date.now()); return { ok: true, ...status(acct), enabled: false }; }
  const s = status(acct);
  if (!s.owner) { save.run(acct, 0, Date.now()); return { ok: false, ...s, enabled: false }; }
  save.run(acct, 1, Date.now());
  return { ok: true, ...s, enabled: true };
}

// Synchronous presence check (city snapshot, 3 Hz): finish list when opted in and still an owner, else null.
function showsFlock(acct) {
  if (!enabled(acct)) return null;
  const finishes = ownedFinishes(acct);
  return finishes.length ? finishes : null;
}

module.exports = { status, setEnabled, showsFlock, enabled, ownedFinishes, ownedLooks, MAX_FOLLOWERS, FINISHES };
