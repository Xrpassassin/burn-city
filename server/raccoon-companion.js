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
// RACC NFTs held (issuer rXYdhW4ZHdzt27VuHJgNwbD1aJjcKZJ9M taxon 0, server/nft-collections.js) → raccoons, max 5 (Dec 27 2026:
// one raccoon per RACC NFT on foot and one raccoon wingman per RACC NFT in space; space-escorts-core.mjs raccoonCount)
const RACC_MAX = 5;
const heldIn = list => Array.isArray(list) ? list.filter(n => n && n.key === 'racc').length : 0;

function enabled(acct) { if (!valid(acct)) return false; db(); return read.get(acct)?.enabled === 1; }

async function held(acct, fresh = false) {
  if (!valid(acct)) return 0;
  try { const N = nft(); return heldIn(await N.holdings(acct, N.mainLedger, fresh)); } catch {
    const c = nft().cachedHoldings(acct); return c ? heldIn(c.list) : 0;
  }
}
async function holder(acct, fresh = false) { return (await held(acct, fresh)) > 0; }

async function status(acct, fresh = false) {
  if (!valid(acct)) return { holder: false, enabled: false, count: 0 };
  const n = await held(acct, fresh), h = n > 0;
  return { holder: h, enabled: h && enabled(acct), count: Math.min(RACC_MAX, n) };
}

async function setEnabled(acct, on) {
  if (!valid(acct)) return { ok: false, holder: false, enabled: false };
  if (!on) { db(); save.run(acct, 0, Date.now()); return { ok: true, ...(await status(acct)) , enabled: false }; }
  const n = await held(acct, true);
  db(); if (!n) { save.run(acct, 0, Date.now()); return { ok: false, holder: false, enabled: false, count: 0 }; }
  save.run(acct, 1, Date.now());
  return { ok: true, holder: true, enabled: true, count: Math.min(RACC_MAX, n) };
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

// How many raccoons this account shows (0..5): opted in + verified RACC holder, one per RACC NFT in the last verified scan.
// RACC_ESCORTS=0 keeps the single classic raccoon (on-foot) and no raccoon wingmen in space.
function companionCount(acct, now = Date.now()) {
  if (!showsCompanion(acct, now)) return 0;
  if (process.env.RACC_ESCORTS === '0') return 1;
  const c = nft().cachedHoldings(acct);
  return Math.max(1, Math.min(RACC_MAX, c ? heldIn(c.list) : 1));
}

module.exports = { status, setEnabled, showsCompanion, companionCount, enabled, holder, held, RACC_MAX };
