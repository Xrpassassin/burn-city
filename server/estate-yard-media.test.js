'use strict';
// Estates Phase 3B yard media: unit + HTTP + security + moderation tests.
const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const YM = require('./estate-yard-media');

const OWNER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const OTHER = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const NEW_OWNER = 'rLNaPoKeeBjZe2qs6x52yVPZpZ8td4dc6w';
const ADMIN = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const ADMIN_TOKEN = 'test-admin-token-not-a-secret';
const LOT = 'starter-04';
const LOT2 = 'trailer-01';
const IMG = 'https://cdn.example.com/art/sunset.png';

let passed = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); passed++; results.push('ok   ' + name); }
  catch (e) { results.push('FAIL ' + name + '\n     ' + (e && e.stack || e)); process.exitCode = 1; }
}

const OWNERSHIP = 'CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL)';

function freshDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(OWNERSHIP);
  const ins = db.prepare('INSERT INTO estate_property_ownership VALUES (?,?,?,?,?,?)');
  ins.run(LOT, OWNER, 'TX1', 75000000, 25, 1);
  ins.run(LOT2, OTHER, 'TX2', 3000000, 1, 1);
  return db;
}

// Minimal HTTP harness replicating server.js wiring: bearer token = the account string itself (test only).
function startServer({ db, adminAccounts = new Set([ADMIN]), adminToken = ADMIN_TOKEN }) {
  const service = YM.createEstateYardMedia({ db, adminAccounts, adminTokenConfigured: () => !!adminToken });
  const gates = new Map();
  const gate = (k, n, ms) => { const t = Date.now(), a = (gates.get(k) || []).filter(x => t - x < ms); a.push(t); gates.set(k, a); return a.length > n; };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const ip = req.socket.remoteAddress;
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!YM.isYardMediaRoute(url.pathname)) {
      if (url.pathname.startsWith('/api/estates/')) return json(401, { error: 'sign_in_with_xaman' });
      return json(404, {});
    }
    const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const account = [OWNER, OTHER, NEW_OWNER, ADMIN].includes(tok) ? tok : null;
    const supplied = Buffer.from(String(req.headers['x-admin-token'] || ''));
    const expected = Buffer.from(adminToken || '');
    const adminTokenValid = !!adminToken && supplied.length === expected.length && supplied.equals(expected);
    const out = await YM.handleYardMediaRequest({ service, req, url, ip, account, adminTokenValid, gate });
    if (out.image) { res.writeHead(200, { 'content-type': out.image.mime }); return res.end(out.image.bytes); }
    return json(out.status, out.body);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

async function call(port, method, path, { body, token, adminToken, raw, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  if (adminToken !== undefined) h['x-admin-token'] = adminToken;
  let payload;
  if (raw) { payload = raw; h['content-type'] = h['content-type'] || 'application/octet-stream'; }
  else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const res = await fetch('http://127.0.0.1:' + port + path, { method, headers: h, body: payload });
  const ct = res.headers.get('content-type') || '';
  if (ct.startsWith('image/')) return { status: res.status, bytes: Buffer.from(await res.arrayBuffer()), ct };
  return { status: res.status, body: await res.json() };
}

// ---- image fixtures
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6;
  return b;
}
function jpeg(w, h) {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9]);
}
function webpVp8x(w, h) {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(22, 4); b.write('WEBP', 8, 'latin1'); b.write('VP8X', 12, 'latin1'); b.writeUInt32LE(10, 16);
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
}
function webpVp8l(w, h) {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(22, 4); b.write('WEBP', 8, 'latin1'); b.write('VP8L', 12, 'latin1'); b.writeUInt32LE(10, 16);
  b[20] = 0x2f; b.writeUInt32LE(((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14), 21);
  return b;
}
function webpVp8(w, h) {
  const b = Buffer.alloc(32);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(24, 4); b.write('WEBP', 8, 'latin1'); b.write('VP8 ', 12, 'latin1'); b.writeUInt32LE(12, 16);
  b[23] = 0x9d; b[24] = 0x01; b[25] = 0x2a; b.writeUInt16LE(w, 26); b.writeUInt16LE(h, 28);
  return b;
}

(async () => {
  // ---------------- pure validators
  await test('URL validator accepts safe https raster images (query strings allowed)', () => {
    for (const u of [IMG, 'https://cdn.example.com/a/B.JPEG?w=200&sig=abc', 'https://images.example.org:443/x.webp', 'https://example.com/p.gif', 'https://example.com/q.avif']) assert.equal(typeof YM.validateImageUrl(u), 'string', u);
  });
  await test('URL validator rejects unsafe schemes, SVG/HTML/JS, IPs, creds, ports, control chars', () => {
    const bad = [
      'javascript:alert(1)//.png', 'data:image/png;base64,AAAA', 'http://cdn.example.com/a.png', 'file:///etc/passwd.png', 'blob:https://x/y.png',
      'https://cdn.example.com/a.svg', 'https://cdn.example.com/a.svgz', 'https://cdn.example.com/a.html', 'https://cdn.example.com/a.js', 'https://cdn.example.com/a.PNG.svg',
      'https://cdn.example.com/a.png/../x.svg', 'https://cdn.example.com/noext', 'https://cdn.example.com/a.png%00.svg',
      'https://localhost/a.png', 'https://foo.localhost/a.png', 'https://printer.local/a.png', 'https://db.internal/a.png', 'https://intranet/a.png',
      'https://127.0.0.1/a.png', 'https://10.1.2.3/a.png', 'https://192.168.1.1/a.png', 'https://172.16.0.1/a.png', 'https://169.254.169.254/latest/meta.png',
      'https://0.0.0.0/a.png', 'https://100.64.0.1/a.png', 'https://[::1]/a.png', 'https://[fd00::1]/a.png', 'https://[fe80::1]/a.png', 'https://2130706433/a.png', 'https://0x7f000001/a.png',
      'https://user:pass@cdn.example.com/a.png', 'https://user@cdn.example.com/a.png',
      'https://cdn.example.com:8443/a.png', 'https://cdn.example.com:80/a.png',
      'https://cdn.example.com/a\u0000.png', 'https://cdn.example.com/\u202egnp.png', 'https://cdn.example.com/a b.png', 'https://cdn.example.com\\a.png',
      'https://cdn.example.com/' + 'a'.repeat(600) + '.png', '', null, 42
    ];
    for (const u of bad) assert.throws(() => YM.validateImageUrl(u), e => e.status === 400, 'should reject ' + JSON.stringify(u));
  });
  await test('binary inspector reads PNG IHDR, JPEG SOF, WebP VP8/VP8L/VP8X dimensions', () => {
    assert.deepEqual(YM.inspectImage(png(640, 480)), { mime: 'image/png', width: 640, height: 480 });
    assert.deepEqual(YM.inspectImage(jpeg(300, 200)), { mime: 'image/jpeg', width: 300, height: 200 });
    assert.deepEqual(YM.inspectImage(webpVp8x(1024, 512)), { mime: 'image/webp', width: 1024, height: 512 });
    assert.deepEqual(YM.inspectImage(webpVp8l(77, 55)), { mime: 'image/webp', width: 77, height: 55 });
    assert.deepEqual(YM.inspectImage(webpVp8(321, 123)), { mime: 'image/webp', width: 321, height: 123 });
    assert.equal(YM.inspectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  });

  // ---------------- reads never write
  await test('public GET on a fresh DB works without a wallet and creates no tables (reads never write)', async () => {
    const db = freshDb();
    const { server, port } = await startServer({ db });
    try {
      const r = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      assert.equal(r.status, 200); assert.deepEqual(r.body.items, []); assert.equal(r.body.owner, OWNER);
      const list = await call(port, 'GET', '/api/estates/yard-media');
      assert.equal(list.status, 200); assert.deepEqual(list.body.lots, []);
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'estate_yard_media%'").all();
      assert.equal(tables.length, 0);
      assert.equal((await call(port, 'GET', '/api/estates/yard-media?propertyId=..%2Fetc')).status, 400);
    } finally { server.close(); }
  });

  // ---------------- owner writes
  const db = freshDb();
  const { server, port } = await startServer({ db });
  let canvasId, tvId, cubeId;
  try {
    await test('unauthenticated writes -> 401', async () => {
      for (const p of ['upsert', 'delete', 'clear', 'undo', 'upload']) {
        const r = await call(port, 'POST', '/api/estates/yard-media/' + p + '?propertyId=' + LOT, { body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG } });
        assert.equal(r.status, 401, p);
      }
    });
    await test('non-owner writes -> 403 (including a different lot owner)', async () => {
      const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OTHER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG } });
      assert.equal(r.status, 403);
      const r2 = await call(port, 'POST', '/api/estates/yard-media/clear', { token: NEW_OWNER, body: { propertyId: LOT } });
      assert.equal(r2.status, 403);
      const r3 = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: 'starter-99', kind: 'canvas', imageUrl: IMG } });
      assert.equal(r3.status, 404);
    });
    await test('owner creates canvas, tv_display and 6-face textured_cube -> 200; public GET lists them', async () => {
      const a = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', title: 'Sunset', imageUrl: IMG, x: 2, y: 1.5, z: -3, rotY: 0.5, scale: 1.2, frameStyle: 'wood' } });
      assert.equal(a.status, 200, JSON.stringify(a.body)); canvasId = a.body.itemId;
      const b = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'tv_display', imageUrl: 'https://cdn.example.com/tv.webp?x=1', x: -4, z: 2 } });
      assert.equal(b.status, 200); tvId = b.body.itemId;
      const faces = { front: IMG, back: 'https://cdn.example.com/b.jpg', left: 'https://cdn.example.com/l.jpeg', right: 'https://cdn.example.com/r.gif', top: 'https://cdn.example.com/t.avif', bottom: 'https://cdn.example.com/bo.webp' };
      const c = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'textured_cube', faces, y: 1 } });
      assert.equal(c.status, 200, JSON.stringify(c.body)); cubeId = c.body.itemId;
      const g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      assert.equal(g.body.items.length, 3);
      const cube = g.body.items.find(i => i.id === cubeId);
      assert.equal(Object.keys(cube.faces).length, 6); assert.equal(cube.faces.bottom, faces.bottom);
      const canvas = g.body.items.find(i => i.id === canvasId);
      assert.equal(canvas.title, 'Sunset'); assert.equal(canvas.frameStyle, 'wood'); assert.equal(canvas.rotY, 0.5); assert.equal(canvas.moderated, false);
      const list = await call(port, 'GET', '/api/estates/yard-media');
      assert.equal(list.body.lots.length, 1); assert.equal(list.body.lots[0].propertyId, LOT);
    });
    await test('owner edits an item (move/rotate/scale)', async () => {
      const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, id: canvasId, x: 5, z: 5, rotY: 1.2, scale: 2 } });
      assert.equal(r.status, 200); assert.equal(r.body.action, 'updated');
      const it = r.body.items.find(i => i.id === canvasId);
      assert.equal(it.x, 5); assert.equal(it.rotY, 1.2); assert.equal(it.scale, 2); assert.equal(it.imageUrl, IMG); assert.equal(it.kind, 'canvas');
    });
    await test('safety: rejects unsafe image URLs on create/update and cube faces', async () => {
      const bad = ['javascript:alert(1)//.png', 'data:image/png;base64,AAAA', 'http://cdn.example.com/a.png', 'https://cdn.example.com/a.svg', 'https://127.0.0.1/a.png', 'https://169.254.169.254/a.png', 'https://u:p@cdn.example.com/a.png', 'https://cdn.example.com:444/a.png', 'https://localhost/a.png'];
      for (const imageUrl of bad) {
        const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl } });
        assert.equal(r.status, 400, imageUrl);
      }
      const f = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'textured_cube', faces: { front: IMG, back: 'javascript:alert(1).png' } } });
      assert.equal(f.status, 400);
      const f2 = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'textured_cube', faces: { diagonal: IMG } } });
      assert.equal(f2.status, 400);
      const f3 = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'textured_cube', faces: {} } });
      assert.equal(f3.status, 400);
      const k = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'iframe', imageUrl: IMG } });
      assert.equal(k.status, 400);
    });
    await test('safety: rejects XSS / control / overlong titles, bad frame styles', async () => {
      for (const title of ['<script>alert(1)<\/script>', 'a>b', 'bad\u0007title', 'bidi\u202etitle', 'x'.repeat(81)]) {
        const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG, title } });
        assert.equal(r.status, 400, JSON.stringify(title));
      }
      const f = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG, frameStyle: '"><img src=x>' } });
      assert.equal(f.status, 400);
    });
    await test('bounds: rejects out-of-bounds / non-finite placement, rotation and scale', async () => {
      const cases = [{ x: 16.5 }, { x: -17 }, { z: 15.5 }, { z: -15.01 }, { y: -0.1 }, { y: 12.5 }, { scale: 0.2 }, { scale: 4.5 }, { rotY: 7 }, { rotX: -6.5 }, { x: 'NaN' }, { y: 'Infinity' }, { z: {} }, { scale: '1e999' }];
      for (const c of cases) {
        const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG, ...c } });
        assert.equal(r.status, 400, JSON.stringify(c));
      }
      const ok = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG, x: 16, z: -15, y: 12, scale: 0.25 } });
      assert.equal(ok.status, 200);
      await call(port, 'POST', '/api/estates/yard-media/delete', { token: OWNER, body: { propertyId: LOT, id: ok.body.itemId } });
    });
    await test('per-lot item cap (12) enforced with 409', async () => {
      let g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      while (g.body.items.length < 12) {
        const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG } });
        assert.equal(r.status, 200);
        g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      }
      const over = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: IMG } });
      assert.equal(over.status, 409); assert.equal(over.body.error, 'lot_item_limit_reached');
      // other lot unaffected
      const other = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OTHER, body: { propertyId: LOT2, kind: 'tv_display', imageUrl: IMG } });
      assert.equal(other.status, 200);
    });
    await test('undo restores edits; delete + undo restores the item; clear + undo restores the lot', async () => {
      await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, id: canvasId, title: 'Changed' } });
      let u = await call(port, 'POST', '/api/estates/yard-media/undo', { token: OWNER, body: { propertyId: LOT } });
      assert.equal(u.status, 200); assert.equal(u.body.items.find(i => i.id === canvasId).title, 'Sunset');
      const d = await call(port, 'POST', '/api/estates/yard-media/delete', { token: OWNER, body: { propertyId: LOT, id: tvId } });
      assert.equal(d.status, 200); assert.ok(!d.body.items.some(i => i.id === tvId));
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/delete', { token: OWNER, body: { propertyId: LOT, id: tvId } })).status, 404);
      u = await call(port, 'POST', '/api/estates/yard-media/undo', { token: OWNER, body: { propertyId: LOT } });
      assert.ok(u.body.items.some(i => i.id === tvId));
      const c = await call(port, 'POST', '/api/estates/yard-media/clear', { token: OWNER, body: { propertyId: LOT } });
      assert.equal(c.status, 200); assert.equal(c.body.items.length, 0);
      u = await call(port, 'POST', '/api/estates/yard-media/undo', { token: OWNER, body: { propertyId: LOT } });
      assert.equal(u.body.items.length, 12);
    });

    // ---------------- uploads
    let uploadRef;
    await test('binary upload: valid PNG/JPEG/WebP accepted, served publicly with image content-type', async () => {
      for (const [buf, mime] of [[png(64, 64), 'image/png'], [jpeg(100, 50), 'image/jpeg'], [webpVp8x(200, 200), 'image/webp']]) {
        const r = await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: buf });
        assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.mime, mime);
        const img = await call(port, 'GET', r.body.url);
        assert.equal(img.status, 200); assert.equal(img.ct, mime); assert.ok(img.bytes.equals(buf));
        uploadRef = r.body.ref;
      }
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OTHER, raw: png(8, 8) })).status, 403);
      assert.equal((await call(port, 'GET', '/api/estates/yard-media/image?id=yu_00000000000000000000')).status, 404);
    });
    await test('binary upload: spoofed magic, SVG-as-PNG, oversize bytes, oversize dimensions rejected', async () => {
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)<\/script></svg>');
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: svg })).status, 415);
      const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), svg]);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: fakePng })).status, 415);
      const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00');
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: gif })).status, 415);
      const big = Buffer.concat([png(10, 10), Buffer.alloc(512 * 1024)]);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: big })).status, 413);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: png(1025, 10) })).status, 400);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: jpeg(10, 4096) })).status, 400);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: OWNER, raw: webpVp8l(2048, 2048) })).status, 400);
    });
    await test('uploaded image can be used as an item image on its own lot only', async () => {
      await call(port, 'POST', '/api/estates/yard-media/delete', { token: OWNER, body: { propertyId: LOT, id: tvId } });
      const r = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, kind: 'canvas', imageUrl: uploadRef } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.items.find(i => i.id === r.body.itemId).imageUrl, '/api/estates/yard-media/image?id=' + uploadRef.slice(7));
      const steal = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OTHER, body: { propertyId: LOT2, kind: 'canvas', imageUrl: uploadRef } });
      assert.equal(steal.status, 400);
    });

    // ---------------- moderation
    await test('visitor report (no wallet) succeeds; duplicate deduplicated; invalid reason rejected', async () => {
      const r = await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: canvasId, reason: 'offensive', note: 'not ok' } });
      assert.equal(r.status, 200); assert.equal(r.body.duplicate, false);
      const d = await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: canvasId, reason: 'spam' } });
      assert.equal(d.status, 200); assert.equal(d.body.duplicate, true);
      const d2 = await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: canvasId, reason: 'spam', reporter: 'abcdefgh12345' } });
      assert.equal(d2.body.duplicate, true, 'same IP cannot dodge dedupe with a new reporter id');
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: cubeId, reason: 'nonsense' } })).status, 400);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: cubeId, reason: 'spam', note: '<b>x</b>' } })).status, 400);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: 'ym_ffffffffffffffff', reason: 'spam' } })).status, 404);
    });
    await test('visitor report rate limit enforced', async () => {
      const codes = [];
      for (let i = 0; i < 12; i++) {
        const c = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OTHER, body: { propertyId: LOT2, kind: 'canvas', imageUrl: IMG } });
        if (c.status !== 200) break;
        codes.push((await call(port, 'POST', '/api/estates/yard-media/report', { body: { itemId: c.body.itemId, reason: 'spam' } })).status);
      }
      assert.ok(codes.includes(429), 'expected a 429 among ' + codes.join(','));
    });
    await test('admin moderation rejects missing/wrong token, non-allowlisted wallet, unauthenticated', async () => {
      assert.equal((await call(port, 'GET', '/api/estates/yard-media/moderation')).status, 401);
      assert.equal((await call(port, 'GET', '/api/estates/yard-media/moderation', { token: ADMIN })).status, 403);
      assert.equal((await call(port, 'GET', '/api/estates/yard-media/moderation', { token: ADMIN, adminToken: 'wrong' })).status, 403);
      assert.equal((await call(port, 'GET', '/api/estates/yard-media/moderation', { token: OWNER, adminToken: ADMIN_TOKEN })).status, 403);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/moderate', { token: OWNER, adminToken: ADMIN_TOKEN, body: { itemId: canvasId, action: 'hide' } })).status, 403);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/moderate', { token: ADMIN, body: { itemId: canvasId, action: 'hide' } })).status, 403);
      const q = await call(port, 'GET', '/api/estates/yard-media/moderation', { token: ADMIN, adminToken: ADMIN_TOKEN });
      assert.equal(q.status, 200); assert.ok(q.body.items.some(i => i.id === canvasId && i.reportCount >= 1));
    });
    await test('admin hide -> public GET shows placeholder without URL; owner undo cannot un-hide; unhide restores', async () => {
      const h = await call(port, 'POST', '/api/estates/yard-media/moderate', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { itemId: canvasId, action: 'hide', reason: 'reported' } });
      assert.equal(h.status, 200); assert.equal(h.body.status, 'hidden');
      let g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      let it = g.body.items.find(i => i.id === canvasId);
      assert.equal(it.moderated, true); assert.equal(it.imageUrl, null); assert.deepEqual(it.faces, {}); assert.equal(it.title, '');
      assert.ok(!JSON.stringify(it).includes('sunset.png'));
      // owner edits something else then undoes
      await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, id: cubeId, scale: 1.5 } });
      await call(port, 'POST', '/api/estates/yard-media/undo', { token: OWNER, body: { propertyId: LOT } });
      g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      assert.equal(g.body.items.find(i => i.id === canvasId).moderated, true);
      const un = await call(port, 'POST', '/api/estates/yard-media/moderate', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { itemId: canvasId, action: 'unhide' } });
      assert.equal(un.status, 200);
      g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      it = g.body.items.find(i => i.id === canvasId);
      assert.equal(it.moderated, false); assert.equal(it.imageUrl, IMG);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/moderate', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { itemId: canvasId, action: 'explode' } })).status, 400);
    });
    await test('admin remove hides item from public without breaking other lot items', async () => {
      const before = (await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT)).body.items.length;
      const r = await call(port, 'POST', '/api/estates/yard-media/moderate', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { itemId: cubeId, action: 'remove', reason: 'copyright' } });
      assert.equal(r.status, 200);
      const g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      assert.equal(g.body.items.length, before - 1); assert.ok(!g.body.items.some(i => i.id === cubeId));
      assert.ok(g.body.items.some(i => i.id === canvasId));
      const l2 = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT2);
      assert.ok(l2.body.items.length >= 1);
    });
    await test('defense in depth: tampered stored URL is not served', async () => {
      db.prepare('UPDATE estate_yard_media SET image_url=? WHERE id=?').run('javascript:alert(1)//.png', canvasId);
      const g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      assert.equal(g.body.items.find(i => i.id === canvasId).imageUrl, null);
      db.prepare('UPDATE estate_yard_media SET image_url=? WHERE id=?').run(IMG, canvasId);
    });

    // ---------------- transfer / sale preservation
    await test('transfer/sale: items persist; old owner 403; new owner can edit, clear and undo', async () => {
      db.prepare('UPDATE estate_property_ownership SET acct=?, purchase_tx=? WHERE property_id=?').run(NEW_OWNER, 'TX-SALE', LOT);
      const g = await call(port, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
      assert.ok(g.body.items.length > 0); assert.equal(g.body.owner, NEW_OWNER);
      const count = g.body.items.length;
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/upsert', { token: OWNER, body: { propertyId: LOT, id: canvasId, title: 'old owner' } })).status, 403);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/clear', { token: OWNER, body: { propertyId: LOT } })).status, 403);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media/undo', { token: OWNER, body: { propertyId: LOT } })).status, 403);
      const e = await call(port, 'POST', '/api/estates/yard-media/upsert', { token: NEW_OWNER, body: { propertyId: LOT, id: canvasId, title: 'New owner art', x: 1 } });
      assert.equal(e.status, 200); assert.equal(e.body.items.find(i => i.id === canvasId).title, 'New owner art');
      const c = await call(port, 'POST', '/api/estates/yard-media/clear', { token: NEW_OWNER, body: { propertyId: LOT } });
      assert.equal(c.status, 200); assert.equal(c.body.items.length, 0);
      const u = await call(port, 'POST', '/api/estates/yard-media/undo', { token: NEW_OWNER, body: { propertyId: LOT } });
      assert.equal(u.status, 200); assert.equal(u.body.items.length, count);
      assert.equal(u.body.items.find(i => i.id === canvasId).title, 'New owner art');
    });
    await test('undo with empty history -> 409; GET/POST method mismatches -> 405', async () => {
      let last;
      for (let i = 0; i < 40; i++) { last = await call(port, 'POST', '/api/estates/yard-media/undo', { token: NEW_OWNER, body: { propertyId: LOT } }); if (last.status !== 200) break; }
      assert.equal(last.status, 409);
      assert.equal((await call(port, 'POST', '/api/estates/yard-media', { body: {} })).status, 405);
      assert.equal((await call(port, 'GET', '/api/estates/yard-media/upsert')).status, 405);
    });
  } finally { server.close(); }

  await test('admin moderation fails closed when admin token or allowlist is not configured', async () => {
    for (const cfg of [{ adminAccounts: new Set([ADMIN]), adminToken: '' }, { adminAccounts: new Set(), adminToken: ADMIN_TOKEN }]) {
      const s = await startServer({ db: freshDb(), ...cfg });
      try {
        const r = await call(s.port, 'GET', '/api/estates/yard-media/moderation', { token: ADMIN, adminToken: cfg.adminToken || '' });
        assert.equal(r.status, 403);
      } finally { s.server.close(); }
    }
  });

  console.log(results.join('\n'));
  console.log(passed + '/' + results.length + ' yard media tests passed');
})();
