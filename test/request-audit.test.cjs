'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { EventEmitter } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { createRequestAudit } = require('../server/request-audit');

function fixture(t, enabled = true) {
  const dataDir = fs.mkdtempSync(path.join(tmpdir(), 'burn-request-audit-'));
  const dbPath = path.join(dataDir, 'private-request-audit', 'events.sqlite');
  let clock = 100_000_000;
  let audit;
  const opts = { dataDir, enabled, autoFlush: false, now: () => clock };
  audit = createRequestAudit(opts);
  t.after(() => { audit.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const f = {
    dbPath,
    http(statusCode, pathname, headers = {}) {
      const res = Object.assign(new EventEmitter(), { statusCode });
      audit.observeHttp({ headers, url: pathname + '?token=DO_NOT_SAVE' }, res, pathname);
      res.emit('finish');
    },
    ws(headers) { audit.socketRejected({ headers, url: '/?token=DO_NOT_SAVE' }); },
    advance(ms) { clock += ms; },
    restart() { audit.close(); audit = createRequestAudit(opts); },
    read() {
      audit.flush();
      const db = new DatabaseSync(dbPath, { readOnly: true });
      try { return db.prepare('SELECT utc_ms,route,status,reason,request_id,edge_ip FROM signals ORDER BY id').all().map(r => ({...r})); }
      finally { db.close(); }
    }
  };
  return f;
}

test('captures only selected signals, never query strings, arbitrary paths, or credentials', t => {
  const f = fixture(t);
  const good = { 'fly-client-ip': '203.0.113.7', cookie: 'DO_NOT_SAVE', authorization: 'DO_NOT_SAVE' };
  f.http(200, '/api/roost-flock/DO_NOT_SAVE', good);
  f.http(401, '/api/roost-flock/DO_NOT_SAVE', good);
  f.http(404, '/normal-missing-image', good);
  f.http(503, '/api/session', good);
  f.http(429, '/api/roost-flock/DO_NOT_SAVE', good);
  f.http(403, '/admin/DO_NOT_SAVE', good);
  f.http(404, '/.env', good);
  f.http(413, '/api/unspecified/DO_NOT_SAVE', good);
  f.ws(good);
  const rows = f.read();
  assert.deepEqual(rows.map(r => [r.route, r.status, r.reason]), [
    ['roost', 429, 'rate-limited'], ['admin', 403, 'admin-denied'],
    ['scanner-probe', 404, 'scanner-probe'], ['other-api', 413, 'oversize-request'],
    ['game-websocket', 1008, 'websocket-rejected'],
  ]);
  assert.ok(rows.every(r => r.edge_ip === '203.0.113.7' && /^[\da-f-]{36}$/.test(r.request_id)));
  assert.ok(!JSON.stringify(rows).includes('DO_NOT_SAVE'));
  assert.equal(fs.statSync(path.dirname(f.dbPath)).mode & 0o777, 0o700);
  assert.equal(fs.statSync(f.dbPath).mode & 0o777, 0o600);
});

test('accepts one valid Fly IP; never derives one from caller forwarding, a list, or a scoped address', t => {
  const f = fixture(t);
  const proxyClaim = { 'x-forwarded-for': '203.0.113.41' };
  f.http(429, '/api/test', proxyClaim);
  f.http(413, '/api/test', { ...proxyClaim, 'fly-client-ip': '203.0.113.42, 203.0.113.43' });
  f.http(429, '/api/roost-feed', { 'fly-client-ip': 'fe80::1%eth0' });
  f.http(429, '/api/roost-flock', { 'fly-client-ip': '2001:DB8::42' });
  assert.deepEqual(f.read().map(r => r.edge_ip), [null, null, null, '2001:db8::42']);
});

test('deduplicates signals, bounds bursts and storage, and expires data after a restart', t => {
  const f = fixture(t);
  for (let minute = 0; minute < 85; minute++) {
    for (let n = 1; n <= 122; n++) {
      const h = { 'fly-client-ip': '203.0.113.' + n };
      f.http(429, '/api/test', h);
      f.http(429, '/api/test', h);
    }
    const rows = f.read();
    if (!minute) assert.equal(rows.length, 120);
    if (minute === 84) assert.equal(rows.length, 10_000);
    f.advance(60_000);
  }
  f.advance(24 * 3_600_000);
  f.restart();
  assert.equal(f.read().length, 0);
});

test('disabled instances do not create an audit database', t => {
  const f = fixture(t, false);
  f.http(429, '/api/test', { 'fly-client-ip': '203.0.113.7' });
  assert.equal(fs.existsSync(f.dbPath), false);
});

test('misconfigured storage cannot throw into HTTP service or print request data', t => {
  const dataDir = fs.mkdtempSync(path.join(tmpdir(), 'burn-request-audit-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dataDir, 'private-request-audit'), 'not a directory');
  const warnings = [];
  const audit = createRequestAudit({ enabled: true, dataDir, warn: msg => warnings.push(msg) });
  assert.doesNotThrow(() => audit.socketRejected({ headers: { 'fly-client-ip': '203.0.113.7' } }));
  assert.doesNotThrow(() => audit.close());
  assert.deepEqual(warnings, ['[request-audit] private logging unavailable']);
});
