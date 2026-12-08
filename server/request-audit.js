'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { isIP } = require('node:net');
const { randomUUID } = require('node:crypto');

const HOUR = 3_600_000;
const MINUTE = 60_000;
const TTL = 24 * HOUR;
const MAX_ROWS = 10_000;
const MAX_PER_MINUTE = 120;

function auditRoute(pathname) {
  // Never persist an arbitrary path, even after removing its query string.
  const p = pathname.toLowerCase();
  if (/(?:^|\/)(?:\.env(?:[./]|$)|\.git(?:\/|$)|wp-admin(?:\/|$)|wp-login\.php(?:\/|$))/.test(p)) return 'scanner-probe';
  if (/^\/(?:admin(?:\/|$)|api\/estates\/admin(?:\/|$))/.test(p)) return 'admin';
  if (/^\/api\/roost-(?:flock|feed)(?:\/|$)/.test(p)) return 'roost';
  if (/^\/api\/wallet-city(?:\/|$)/.test(p)) return 'wallet-city';
  if (/^\/api\/estates(?:\/|$)/.test(p)) return 'estates';
  if (/^\/api\/(?:login|auth|session)(?:\/|$)/.test(p)) return 'auth';
  return p.startsWith('/api/') ? 'other-api' : 'other-http';
}

function httpSignal(route, status) {
  if (status === 429) return 'rate-limited';
  if (status === 413) return 'oversize-request';
  if (route === 'admin' && (status === 401 || status === 403)) return 'admin-denied';
  if (route === 'scanner-probe' && (status === 400 || status === 403 || status === 404)) return 'scanner-probe';
  return null;
}

function createRequestAudit({ dataDir, enabled, now = Date.now, warn = console.warn, autoFlush = true } = {}) {
  const noop = { observeHttp() {}, socketRejected() {}, close() {} };
  if (!enabled) return noop;
  let db, timer, insert, purgeOld, purgeExtra, warnAt = -Infinity;
  const reportStorageFailure = () => {
    if (now() - warnAt < MINUTE) return;
    warnAt = now();
    warn('[request-audit] private logging unavailable');
  };
  try {
    const dir = path.join(dataDir, 'private-request-audit');
    fs.mkdirSync(dir, { mode: 0o700, recursive: true });
    fs.chmodSync(dir, 0o700);
    const file = path.join(dir, 'events.sqlite');
    const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600);
    try { fs.fchmodSync(fd, 0o600); } finally { fs.closeSync(fd); }
    db = new (require('node:sqlite').DatabaseSync)(file);
    db.exec(`
      PRAGMA journal_mode = DELETE;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS signals (
        id INTEGER PRIMARY KEY,
        utc_ms INTEGER NOT NULL,
        route TEXT NOT NULL,
        status INTEGER NOT NULL,
        reason TEXT NOT NULL,
        request_id TEXT NOT NULL,
        edge_ip TEXT
      );
      CREATE INDEX IF NOT EXISTS signals_by_time ON signals (utc_ms);
    `);
    insert = db.prepare('INSERT INTO signals (utc_ms,route,status,reason,request_id,edge_ip) VALUES (?,?,?,?,?,?)');
    purgeOld = db.prepare('DELETE FROM signals WHERE utc_ms <= ?');
    purgeExtra = db.prepare('DELETE FROM signals WHERE id <= (SELECT MAX(id) - ? FROM signals)');
  } catch {
    try { db?.close(); } catch {}
    reportStorageFailure();
    return noop;
  }

  let queue = [], bucket = -1, seen = new Set(), nextPurge = 0, closed = false;
  function flush() {
    const t = now(), batch = queue;
    queue = [];
    if (!batch.length && t < nextPurge) return;
    try {
      db.exec('BEGIN IMMEDIATE');
      for (const row of batch) if (row[0] > t - TTL) insert.run(...row);
      purgeOld.run(t - TTL);
      if (batch.length) purgeExtra.run(MAX_ROWS);
      db.exec('COMMIT');
      nextPurge = t + MINUTE;
    } catch {
      try { db.exec('ROLLBACK'); } catch {}
      reportStorageFailure();
    }
  }

  function record(req, route, status, reason) {
    if (closed || !reason) return;
    const t = now(), minute = Math.floor(t / MINUTE);
    if (minute !== bucket) { bucket = minute; seen = new Set(); }
    if (seen.size >= MAX_PER_MINUTE || queue.length >= MAX_PER_MINUTE) return;
    // Fly-Client-IP identifies the peer observed by Fly, not a person. Do not
    // trust X-Forwarded-For or fall back to the private proxy socket address.
    const header = req.headers['fly-client-ip'];
    const ip = typeof header === 'string' && header.length <= 45 && !header.includes('%') && isIP(header) ? header.toLowerCase() : null;
    const key = `${ip || '?'}|${route}|${status}|${reason}`;
    if (seen.has(key)) return;
    seen.add(key);
    // Generate an internal ID; don't allow attacker-supplied IDs into storage.
    queue.push([t, route, status, reason, randomUUID(), ip]);
  }

  flush();
  if (autoFlush) {
    timer = setInterval(flush, 2_000);
    timer.unref();
  }
  return {
    observeHttp(req, res, pathname) {
      if (!closed) res.once('finish', () => {
        const route = auditRoute(pathname);
        record(req, route, res.statusCode, httpSignal(route, res.statusCode));
      });
    },
    socketRejected(req) { record(req, 'game-websocket', 1008, 'websocket-rejected'); },
    flush,
    close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      flush();
      try { db.close(); } catch { reportStorageFailure(); }
    }
  };
}

module.exports = { createRequestAudit };
