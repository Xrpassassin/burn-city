'use strict';
// Custom graphics on Estates settlement billboards: validation, persistence, live WebSocket sync, moderation fallback.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const OWNER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const OTHER = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const ADMIN = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const ADMIN_TOKEN = 'test-admin-token-not-a-secret';
const LOT = 'starter-04';
const LOT2 = 'trailer-01';

let passed = 0, total = 0;
async function test(name, fn) {
  total++;
  try { await fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); process.exitCode = 1; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6;
  return b;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billboard-gfx-'));
  const port = await freePort();
  const secret = 'billboard-test-secret-' + Date.now();
  const tok = acct => { const b = Buffer.from(JSON.stringify({ acct, exp: Date.now() + 3600e3 })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', secret).update(b).digest('base64url'); };
  const base = 'http://127.0.0.1:' + port;
  let child = null;
  async function start() {
    child = spawn(process.execPath, ['server/server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATA_DIR: dir, PORT: String(port), TOKEN_SECRET: secret, DRY_RUN: '1', ADMIN_TOKEN, ESTATE_REVIEW_ADMIN_ACCOUNTS: ADMIN }, stdio: 'ignore' });
    for (let i = 0; i < 120; i++) { try { if ((await fetch(base + '/health')).ok) return; } catch {} await sleep(500); }
    throw new Error('server did not start');
  }
  async function stop() { if (child) { child.kill('SIGTERM'); await sleep(700); child = null; } }
  // The real game server applies a shared per-IP API limiter (30 requests / minute) in front of the settlement routes.
  // Stay under it by restarting the server (fresh in-memory limiter) before the budget runs out; persisted data lives in DATA_DIR.
  let reqCount = 0;
  const listeners = [];
  async function connectListener() {
    const { WebSocket } = require('ws');
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/?mode=estates-settlement');
    ws.on('message', d => { try { msgs.push(JSON.parse(String(d))); } catch {} });
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    listeners.push(ws);
    return ws;
  }
  let listener = null;
  async function budget(n = 1) {
    if (reqCount + n > 26) { await stop(); await start(); reqCount = 0; listener = await connectListener(); }
    reqCount += n;
  }
  const api = async (method, p, { body, token, raw, admin, type } = {}) => {
    await budget();
    const h = {};
    if (token) h.authorization = 'Bearer ' + token;
    if (admin) h['x-admin-token'] = admin;
    let payload;
    if (raw !== undefined) { payload = raw; h['content-type'] = type || 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const res = await fetch(base + p, { method, headers: h, body: payload });
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : null, headers: res.headers };
  };
  const getZone = async (lot, zone) => (await api('GET', '/api/estates/settlement?propertyId=' + lot + '&zone=' + zone)).body;
  const item = (view, id) => view.items.find(i => i.id === id);

  await start();
  { const db = new DatabaseSync(path.join(dir, 'shop.db'));
    db.exec('CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL)');
    const ins = db.prepare('INSERT OR REPLACE INTO estate_property_ownership VALUES (?,?,?,?,?,?)');
    ins.run(LOT, OWNER, 'TX1', 75000000, 25, 1); ins.run(LOT2, OTHER, 'TX2', 3000000, 1, 1); db.close(); }

  const msgs = [];
  listener = await connectListener();
  async function waitMsg(from, pred, ms = 5000) { const end = Date.now() + ms; while (Date.now() < end) { const m = msgs.slice(from).find(x => x.type === 'estate_settlement_update' && pred(x)); if (m) return m; await sleep(50); } return null; }

  let up1, up2, upOther, board, board2, bench, canvasId;
  const Z = 'yard';

  await test('catalog marks billboard pieces; owner uploads graphics through the YardMedia upload route', async () => {
    const cat = (await api('GET', '/api/estates/settlement/catalog')).body;
    const boards = cat.pieces.filter(p => p.billboard).map(p => p.id).sort();
    assert.deepEqual(boards, ['neon_billboard_frame', 'roadside_sign_frame']);
    const a = await api('POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: tok(OWNER), raw: png(64, 32) });
    assert.equal(a.status, 200, JSON.stringify(a.body)); up1 = a.body.uploadId;
    const b = await api('POST', '/api/estates/yard-media/upload?propertyId=' + LOT, { token: tok(OWNER), raw: png(32, 32) });
    assert.equal(b.status, 200); up2 = b.body.uploadId;
    const c = await api('POST', '/api/estates/yard-media/upload?propertyId=' + LOT2, { token: tok(OTHER), raw: png(16, 16) });
    assert.equal(c.status, 200); upOther = c.body.uploadId;
    assert.match(up1, /^yu_[a-f0-9]{20}$/);
  });

  await test('owner places billboards + a bench in the interior', async () => {
    const place = async (pieceId, x, z) => { const r = await api('POST', '/api/estates/settlement/place', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, pieceId, x, z } }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.placed[0].id; };
    board = await place('neon_billboard_frame', 0.5, -11.5);
    board2 = await place('neon_billboard_frame', 5.5, -12.5);
    bench = await place('bench', 8.5, -14.5);
  });

  await test('owner lists lot graphics (uploads) for picking; non-owner and signed-out are refused', async () => {
    const r = await api('GET', '/api/estates/settlement/graphics?propertyId=' + LOT, { token: tok(OWNER) });
    assert.equal(r.status, 200); assert.deepEqual(r.body.graphics.map(g => g.mediaId).sort(), [up1, up2].sort());
    assert.ok(r.body.graphics.every(g => g.url === '/api/estates/yard-media/image?id=' + g.mediaId && g.moderated === false));
    assert.equal((await api('GET', '/api/estates/settlement/graphics?propertyId=' + LOT, { token: tok(OTHER) })).status, 403);
    assert.equal((await api('GET', '/api/estates/settlement/graphics?propertyId=' + LOT)).status, 401);
  });

  await test('rejects external URLs, data:/javascript:, traversal, XSS, bad ids, and other lots\' uploads', async () => {
    const bad = [
      'https://evil.example/a.png', 'http://evil.example/a.png', '//evil.example/a.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)',
      '/api/estates/yard-media/image?id=../../etc/passwd', '/api/estates/yard-media/image?id=' + up1 + '&x=<script>',
      'https://x/api/estates/yard-media/image?id=' + up1, '/api/estates/yard-media/image?id=' + up1 + '#"onload=',
      '<img src=x onerror=alert(1)>', 'yu_<script>', 'yu_123', 'upload:yu_ZZZZ', 'ym_0123456789abcdef', 42, { id: up1 }, ['upload:' + up1]
    ];
    for (const v of bad) {
      const r = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: v } });
      assert.equal(r.status, 400, 'should reject ' + JSON.stringify(v) + ' got ' + r.status + ' ' + JSON.stringify(r.body));
      assert.equal(r.body.error, 'invalid_media_ref');
    }
    const missing = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board } });
    assert.equal(missing.status, 400); assert.equal(missing.body.error, 'missing_media_ref');
    const foreign = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: upOther } });
    assert.equal(foreign.status, 400); assert.equal(foreign.body.error, 'unknown_upload');
    const unknown = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: 'yu_' + 'a'.repeat(20) } });
    assert.equal(unknown.status, 400); assert.equal(unknown.body.error, 'unknown_upload');
    const conflict = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: up1, mediaRef: 'upload:' + up2 } });
    assert.equal(conflict.status, 400);
    const v = await getZone(LOT, Z);
    assert.equal(item(v, board).mediaId, undefined, 'nothing was stored');
  });

  await test('owner-only: non-owner and signed-out cannot set a graphic; non-billboard pieces are refused', async () => {
    assert.equal((await api('POST', '/api/estates/settlement/graphic', { token: tok(OTHER), body: { propertyId: LOT, zone: Z, id: board, mediaId: up1 } })).status, 403);
    assert.equal((await api('POST', '/api/estates/settlement/graphic', { body: { propertyId: LOT, zone: Z, id: board, mediaId: up1 } })).status, 401);
    const nb = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: bench, mediaId: up1 } });
    assert.equal(nb.status, 400); assert.equal(nb.body.error, 'not_a_billboard');
  });

  await test('attach by upload id / upload ref / served path persists and broadcasts live over estate_settlement_update', async () => {
    let from = msgs.length;
    const r = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: up1 } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(item(r.body, board).mediaId, up1);
    assert.equal(item(r.body, board).mediaUrl, '/api/estates/yard-media/image?id=' + up1);
    const live = await waitMsg(from, m => m.propertyId === LOT && m.zone === Z && m.action === 'graphic_set');
    assert.ok(live, 'live graphic_set broadcast'); assert.equal(live.items.find(i => i.id === board).mediaUrl, '/api/estates/yard-media/image?id=' + up1);

    from = msgs.length;
    const r2 = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board2, mediaRef: 'upload:' + up2 } });
    assert.equal(r2.status, 200); assert.equal(item(r2.body, board2).mediaId, up2);
    assert.ok(await waitMsg(from, m => m.action === 'graphic_set' && m.items.find(i => i.id === board2)?.mediaId === up2));

    const r3 = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board2, mediaUrl: '/api/estates/yard-media/image?id=' + up1 } });
    assert.equal(r3.status, 200); assert.equal(item(r3.body, board2).mediaId, up1);

    const img = await fetch(base + '/api/estates/yard-media/image?id=' + up1);
    assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
    assert.match(img.headers.get('content-security-policy') || '', /sandbox/);
  });

  await test('moving a billboard keeps its graphic; undo/redo restore graphic changes', async () => {
    const mv = await api('POST', '/api/estates/settlement/move', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, x: 0.5, z: -12.5 } });
    assert.equal(mv.status, 200, JSON.stringify(mv.body)); assert.equal(item(mv.body, board).mediaId, up1);
    const from = msgs.length;
    const cl = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: null } });
    assert.equal(cl.status, 200); assert.equal(item(cl.body, board).mediaId, undefined);
    const liveClear = await waitMsg(from, m => m.action === 'graphic_cleared');
    assert.ok(liveClear, 'live clear broadcast'); assert.equal(liveClear.items.find(i => i.id === board).mediaId, undefined);
    const un = await api('POST', '/api/estates/settlement/undo', { token: tok(OWNER), body: { propertyId: LOT, zone: Z } });
    assert.equal(item(un.body, board).mediaId, up1, 'undo restores the graphic');
    const re = await api('POST', '/api/estates/settlement/redo', { token: tok(OWNER), body: { propertyId: LOT, zone: Z } });
    assert.equal(item(re.body, board).mediaId, undefined, 'redo clears again');
    const un2 = await api('POST', '/api/estates/settlement/undo', { token: tok(OWNER), body: { propertyId: LOT, zone: Z } });
    assert.equal(item(un2.body, board).mediaId, up1);
  });

  await test('graphics survive a server restart', async () => {
    const before = await getZone(LOT, Z);
    await stop(); await start(); listener = await connectListener();
    const after = await getZone(LOT, Z);
    assert.deepEqual(after.items, before.items); assert.equal(item(after, board).mediaId, up1);
  });

  await test('admin takedown of an upload hides it on read + live, and restore brings it back', async () => {
    assert.equal((await api('POST', '/api/estates/settlement/moderate-upload', { token: tok(OWNER), admin: ADMIN_TOKEN, body: { mediaId: up1, action: 'hide' } })).status, 403);
    assert.equal((await api('POST', '/api/estates/settlement/moderate-upload', { token: tok(ADMIN), body: { mediaId: up1, action: 'hide' } })).status, 403);
    const rev0 = (await getZone(LOT, Z)).revision;
    let from = msgs.length;
    const h = await api('POST', '/api/estates/settlement/moderate-upload', { token: tok(ADMIN), admin: ADMIN_TOKEN, body: { mediaId: up1, action: 'hide' } });
    assert.equal(h.status, 200, JSON.stringify(h.body));
    const v = await getZone(LOT, Z);
    for (const id of [board, board2]) { const it = item(v, id); assert.equal(it.mediaUrl, null); assert.equal(it.mediaHidden, true); }
    assert.ok(!JSON.stringify(v).includes('image?id=' + up1), 'hidden upload path is not exposed');
    assert.equal(v.revision, rev0, 'moderation does not bump the build revision');
    const live = await waitMsg(from, m => m.action === 'media_moderated');
    assert.ok(live, 'live moderation broadcast'); assert.equal(live.items.find(i => i.id === board).mediaHidden, true);
    const att = await api('POST', '/api/estates/settlement/graphic', { token: tok(OWNER), body: { propertyId: LOT, zone: Z, id: board, mediaId: up1 } });
    assert.ok(att.status === 409 || att.body.action === 'no_change', 'moderated upload cannot be newly attached: ' + att.status);
    const list = await api('GET', '/api/estates/settlement/graphics?propertyId=' + LOT, { token: tok(OWNER) });
    assert.equal(list.body.graphics.find(g => g.mediaId === up1).moderated, true);
    from = msgs.length;
    const u = await api('POST', '/api/estates/settlement/moderate-upload', { token: tok(ADMIN), admin: ADMIN_TOKEN, body: { mediaId: up1, action: 'unhide' } });
    assert.equal(u.status, 200);
    assert.equal(item(await getZone(LOT, Z), board).mediaUrl, '/api/estates/yard-media/image?id=' + up1);
    assert.ok(await waitMsg(from, m => m.action === 'media_moderated' && m.items.find(i => i.id === board)?.mediaUrl));
  });

  await test('YardMedia admin hide/remove of the lot graphic showing the upload falls the billboard back; unhide restores', async () => {
    const c = await api('POST', '/api/estates/yard-media/upsert', { token: tok(OWNER), body: { propertyId: LOT, kind: 'canvas', imageUrl: 'upload:' + up1, x: 2, z: 2 } });
    assert.equal(c.status, 200, JSON.stringify(c.body)); canvasId = c.body.itemId;
    let from = msgs.length;
    const h = await api('POST', '/api/estates/yard-media/moderate', { token: tok(ADMIN), admin: ADMIN_TOKEN, body: { itemId: canvasId, action: 'hide' } });
    assert.equal(h.status, 200, JSON.stringify(h.body));
    let it = item(await getZone(LOT, Z), board);
    assert.equal(it.mediaUrl, null); assert.equal(it.mediaHidden, true); assert.equal(it.mediaState, 'moderated');
    assert.ok(await waitMsg(from, m => m.action === 'media_moderated' && m.items.find(i => i.id === board)?.mediaHidden === true), 'live fallback broadcast after YardMedia moderation');
    from = msgs.length;
    assert.equal((await api('POST', '/api/estates/yard-media/moderate', { token: tok(ADMIN), admin: ADMIN_TOKEN, body: { itemId: canvasId, action: 'unhide' } })).status, 200);
    it = item(await getZone(LOT, Z), board);
    assert.equal(it.mediaUrl, '/api/estates/yard-media/image?id=' + up1); assert.equal(it.mediaHidden, undefined);
    assert.ok(await waitMsg(from, m => m.action === 'media_moderated' && !!m.items.find(i => i.id === board)?.mediaUrl));
    assert.equal((await api('POST', '/api/estates/yard-media/moderate', { token: tok(ADMIN), admin: ADMIN_TOKEN, body: { itemId: canvasId, action: 'remove' } })).status, 200);
    it = item(await getZone(LOT, Z), board);
    assert.equal(it.mediaUrl, null); assert.equal(it.mediaHidden, true);
    const world = (await api('GET', '/api/estates/settlement/world')).body;
    assert.ok(world.ok);
  });

  for (const l of listeners) { try { l.close(); } catch {} }
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(passed + '/' + total + ' passed');
})();
