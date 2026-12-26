'use strict';
// Optional Raccoon Companion for verified RACC NFT holders.
// The preference is stored per signed XRPL account; enabling it requires a ledger-verified RACC NFT
// (server/nft.js holdings, the same ownership scan the NFT character picker uses). City presence only
// re-broadcasts the companion for accounts that opted in AND still hold a RACC NFT in the last verified scan.
// payments/nft (and xrpl) load lazily: isolated city.js tests stub city.js's own requires and run without
// node_modules, so merely loading city.js must not pull them in.
let Pay = null, Nft = null, read = null, save = null;
const pay = () => (Pay ||= require('./payments'));
const nft = () => (Nft ||= require('./nft'));
function db() {
  if (read) return;
  const sdb = pay().sdb;
  sdb.exec('CREATE TABLE IF NOT EXISTS raccoon_companion(acct TEXT PRIMARY KEY, enabled INTEGER NOT NULL, updated INTEGER NOT NULL)');
  read = sdb.prepare('SELECT enabled FROM raccoon_companion WHERE acct=?');
  save = sdb.prepare('INSERT INTO raccoon_companion VALUES(?,?,?) ON CONFLICT(acct) DO UPDATE SET enabled=excluded.enabled, updated=excluded.updated');
}

const FRESH_MS = 30 * 60e3;       // a verified scan this recent counts for presence
const RECHECK_MS = 5 * 60e3;
const pending = new Map();

const valid = acct => typeof acct === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(acct);
const hasRacc = list => Array.isArray(list) && list.some(n => n && n.key === 'racc');

function enabled(acct) { if (!valid(acct)) return false; db(); return read.get(acct)?.enabled === 1; }

async function holder(acct, fresh = false) {
  if (!valid(acct)) return false;
  try { const N = nft(); return hasRacc(await N.holdings(acct, N.mainLedger, fresh)); } catch { 
    const c = nft().cachedHoldings(acct); return !!(c && hasRacc(c.list));
  }
}

async function status(acct, fresh = false) {
  if (!valid(acct)) return { holder: false, enabled: false };
  const h = await holder(acct, fresh);
  return { holder: h, enabled: h && enabled(acct) };
}

async function setEnabled(acct, on) {
  if (!valid(acct)) return { ok: false, holder: false, enabled: false };
  if (!on) { db(); save.run(acct, 0, Date.now()); return { ok: true, ...(await status(acct)) , enabled: false }; }
  const h = await holder(acct, true);
  db(); if (!h) { save.run(acct, 0, Date.now()); return { ok: false, holder: false, enabled: false }; }
  save.run(acct, 1, Date.now());
  return { ok: true, holder: true, enabled: true };
}

function refresh(acct) {
  if (pending.has(acct)) return;
  pending.set(acct, Date.now());
  Promise.resolve().then(() => nft().holdings(acct, nft().mainLedger, true)).catch(() => {}).finally(() => pending.delete(acct));
}

// Synchronous presence check (city snapshot, 3 Hz): opted in + verified RACC holder.
function showsCompanion(acct, now = Date.now()) {
  if (!enabled(acct)) return false;
  const c = nft().cachedHoldings(acct);
  if (!c || now - c.t > RECHECK_MS) refresh(acct);
  return !!(c && now - c.t <= FRESH_MS && hasRacc(c.list));
}

module.exports = { status, setEnabled, showsCompanion, enabled, holder };
