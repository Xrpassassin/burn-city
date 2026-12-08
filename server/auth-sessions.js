// Wallet sign-in sessions (Dec 7, 2026, hark/progress-sync; Derrik asked).
// Every Xaman sign-in mints a DEVICE SESSION; the bearer token (payments.js sign) carries its id (`sid`) and trust flag (`tr`).
// payments.checkToken() asks check() on every request, so revocation is server-side: a copied browser token stops working
// the moment its session is revoked, idles out or reaches its max lifetime.
//   trusted browser ("Trust this browser?" → yes):  30-day idle timeout, 90-day absolute lifetime
//   not trusted (default until the user says yes):   12 h absolute (+ the client drops it when the browser closes)
//   ≤ 5 live sessions per wallet; a 6th sign-in evicts the least recently used one.
// Tokens WITHOUT a sid (issued before this shipped) are rejected in production (strict mode) = the one-time mass sign-out.
// Only sign-in tokens are affected: purchases, Estates ownership and every save are keyed by the wallet address, not the token.
// Storage: DATA_DIR/account-sync.db (node:sqlite, tiny page cache) + an LRU of ≤ 256 recently checked sessions.
'use strict';
const crypto = require('crypto'), path = require('path'), fs = require('fs');

const HOUR = 3600e3, DAY = 24 * HOUR;
const POLICY = Object.freeze({
  trusted: { idle: +(process.env.SESSION_TRUSTED_IDLE_MS || 30 * DAY), max: +(process.env.SESSION_TRUSTED_MAX_MS || 90 * DAY) },
  untrusted: { idle: +(process.env.SESSION_UNTRUSTED_MAX_MS || 12 * HOUR), max: +(process.env.SESSION_UNTRUSTED_MAX_MS || 12 * HOUR) },
  perWallet: 5,
  trustWindow: 15 * 60e3,     // "Trust this browser?" may upgrade a session only this soon after its sign-in
  touchEvery: 5 * 60e3,       // last_seen is written to disk at most this often per session
});
const LRU_MAX = 256;

let db = null, lru = new Map();
const clock = { now: () => Date.now() };

function open() {
  if (db) return db;
  const { DatabaseSync } = require('node:sqlite');
  const dir = require('./config').DATA_DIR; try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  db = new DatabaseSync(path.join(dir, 'account-sync.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA cache_size=-256; PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, acct TEXT NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL,
      trusted INTEGER NOT NULL DEFAULT 0, label TEXT NOT NULL DEFAULT '', revoked INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS sessions_acct ON sessions(acct);`);
  return db;
}
const hashId = sid => crypto.createHash('sha256').update(String(sid)).digest('hex');
const pubId = h => h.slice(0, 12);

// "iPhone · Safari", "Windows · Chrome" … from the User-Agent; never stores the raw UA.
function deviceLabel(ua) {
  ua = String(ua || '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Xaman|xumm/i.test(ua) ? 'Xaman' : 'Browser';
  return `${os} · ${br}`;
}
const policyOf = trusted => trusted ? POLICY.trusted : POLICY.untrusted;
// a session row is alive at `t` when not revoked, inside its max lifetime and not idle too long
function alive(r, t = clock.now()) {
  if (!r || r.revoked) return false;
  const p = policyOf(r.trusted);
  return t - r.created < p.max && t - r.last_seen < p.idle;
}
const expOf = r => r.created + policyOf(r.trusted).max;

function remember(h, r) { lru.delete(h); lru.set(h, r); if (lru.size > LRU_MAX) lru.delete(lru.keys().next().value); }
function row(h) {
  let r = lru.get(h);
  if (r) { lru.delete(h); lru.set(h, r); return r; }
  r = open().prepare('SELECT h, acct, created, last_seen, trusted, label, revoked FROM sessions WHERE h=?').get(h);
  if (!r) return null;
  r = { ...r, saved: r.last_seen }; remember(h, r); return r;
}

// mint a session for a fresh Xaman sign-in → { sid, exp, trusted }
function create(acct, { ua = '', trusted = false } = {}) {
  const t = clock.now(), sid = crypto.randomBytes(18).toString('base64url'), h = hashId(sid), d = open();
  const live = d.prepare('SELECT h, created, last_seen, trusted, revoked FROM sessions WHERE acct=? AND revoked=0 ORDER BY last_seen ASC').all(acct).filter(r => alive(r, t));
  for (const r of live.slice(0, Math.max(0, live.length - (POLICY.perWallet - 1)))) revokeRow(r.h);   // keep the newest 4, this is the 5th
  d.prepare('DELETE FROM sessions WHERE acct=? AND (revoked=1 OR last_seen < ?)').run(acct, t - POLICY.trusted.max);   // tidy dead rows
  const r = { h, acct, created: t, last_seen: t, saved: t, trusted: trusted ? 1 : 0, label: deviceLabel(ua), revoked: 0 };
  d.prepare('INSERT INTO sessions (h, acct, created, last_seen, trusted, label, revoked) VALUES (?,?,?,?,?,?,0)').run(h, acct, t, t, r.trusted, r.label);
  remember(h, r);
  return { sid, exp: expOf(r), trusted: !!r.trusted };
}

// called by payments.checkToken for every token with a sid; touches last_seen (coalesced writes)
function check(sid, acct) {
  if (typeof sid !== 'string' || sid.length < 16 || sid.length > 64) return false;
  const h = hashId(sid), r = row(h), t = clock.now();
  if (!r || r.acct !== acct || !alive(r, t)) return false;
  r.last_seen = t;
  if (t - r.saved > POLICY.touchEvery) { r.saved = t; try { open().prepare('UPDATE sessions SET last_seen=? WHERE h=?').run(t, h); } catch {} }
  return true;
}
function info(sid) { const r = typeof sid === 'string' ? row(hashId(sid)) : null; return r ? { id: pubId(r.h), acct: r.acct, created: r.created, trusted: !!r.trusted, label: r.label } : null; }

// "Trust this browser?" answer for the CURRENT session → { exp, trusted } or { error }
function setTrusted(sid, acct, trusted) {
  const h = hashId(sid), r = row(h), t = clock.now();
  if (!r || r.acct !== acct || !alive(r, t)) return { error: 'session_gone' };
  if (trusted && !r.trusted && t - r.created > POLICY.trustWindow) return { error: 'sign_in_again_to_trust' };
  r.trusted = trusted ? 1 : 0; r.last_seen = t; r.saved = t;
  open().prepare('UPDATE sessions SET trusted=?, last_seen=? WHERE h=?').run(r.trusted, t, h);
  if (!alive(r, t)) { revokeRow(h); return { error: 'session_gone' }; }   // untrusting a session older than 12 h ends it
  return { exp: expOf(r), trusted: !!r.trusted };
}

function revokeRow(h) {
  open().prepare('UPDATE sessions SET revoked=1 WHERE h=?').run(h);
  const r = lru.get(h); if (r) r.revoked = 1;
}
// list the wallet's live sessions (newest activity first); `current` marks the caller's own
function list(acct, currentSid) {
  const t = clock.now(), cur = currentSid ? hashId(currentSid) : '';
  return open().prepare('SELECT h, acct, created, last_seen, trusted, label, revoked FROM sessions WHERE acct=? AND revoked=0').all(acct)
    .map(r => { const c = lru.get(r.h); return c ? { ...r, last_seen: Math.max(r.last_seen, c.last_seen), revoked: c.revoked } : r; })
    .filter(r => alive(r, t))
    .sort((a, b) => b.last_seen - a.last_seen)
    .map(r => ({ id: pubId(r.h), label: r.label, trusted: !!r.trusted, created: r.created, lastSeen: r.last_seen, expires: Math.min(expOf(r), r.last_seen + policyOf(r.trusted).idle), current: r.h === cur }));
}
// revoke one of the wallet's sessions by its public id ('this' = the caller's own)
function revoke(acct, id, currentSid) {
  const rows = open().prepare('SELECT h FROM sessions WHERE acct=? AND revoked=0').all(acct);
  const want = id === 'this' && currentSid ? hashId(currentSid) : null;
  const hit = rows.find(r => want ? r.h === want : pubId(r.h) === String(id || ''));
  if (!hit) return { error: 'not_found' };
  revokeRow(hit.h); return { ok: true, current: currentSid ? hit.h === hashId(currentSid) : false };
}
function revokeOthers(acct, currentSid) {
  const keep = currentSid ? hashId(currentSid) : '';
  let n = 0; for (const r of open().prepare('SELECT h FROM sessions WHERE acct=? AND revoked=0').all(acct)) if (r.h !== keep) { revokeRow(r.h); n++; }
  return { ok: true, revoked: n };
}

// Legacy tokens (no sid): rejected in production (Fly) or with SESSIONS_STRICT=1; accepted in local dev/CI suites that
// sign {acct,exp} tokens directly (SESSIONS_STRICT=0 forces that anywhere).
function legacyAllowed() {
  const s = process.env.SESSIONS_STRICT;
  if (s === '1') return false; if (s === '0') return true;
  return !process.env.FLY_APP_NAME;
}

function close() { try { db?.close(); } catch {} db = null; lru = new Map(); }

module.exports = { POLICY, create, check, info, setTrusted, list, revoke, revokeOthers, legacyAllowed, deviceLabel, alive, close, _clock: clock, _db: open, _lru: () => lru };
