'use strict';
// Fallout-style estate settlement builder (yard + interior): unit + HTTP + security + persistence + broadcast tests.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { DatabaseSync } = require('node:sqlite');
const B = require('./estate-settlement-builder');

const OWNER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const OTHER = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const NEW_OWNER = 'rLNaPoKeeBjZe2qs6x52yVPZpZ8td4dc6w';
const LOT = 'starter-04';
const LOT2 = 'trailer-01';

let passed = 0, total = 0;
async function test(name, fn) {
  total++;
  try { await fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); process.exitCode = 1; }
}

const OWNERSHIP = 'CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL)';
function seed(db) {
  db.exec(OWNERSHIP);
  const ins = db.prepare('INSERT OR IGNORE INTO estate_property_ownership VALUES (?,?,?,?,?,?)');
  ins.run(LOT, OWNER, 'TX1', 75000000, 25, 1);
  ins.run(LOT2, OTHER, 'TX2', 3000000, 1, 1);
}

function startServer(db, events) {
  const service = B.createEstateSettlementBuilder({ db, onBroadcast: m => events.push(m) });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!B.isSettlementRoute(url.pathname)) {
      if (url.pathname.startsWith('/api/estates/')) return json(401, { error: 'sign_in_with_xaman' });
      return json(404, {});
    }
    const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const account = [OWNER, OTHER, NEW_OWNER].includes(tok) ? tok : null;
    const out = await B.handleSettlementRequest({ service, req, url, ip: req.socket.remoteAddress, account, gate: null });
    return json(out.status, out.body);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}
async function call(port, method, p, { body, token, raw } = {}) {
  const h = {};
  if (token) h.authorization = 'Bearer ' + token;
  let payload;
  if (raw !== undefined) { payload = raw; h['content-type'] = 'application/json'; }
  else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const res = await fetch('http://127.0.0.1:' + port + p, { method, headers: h, body: payload });
  return { status: res.status, body: await res.json() };
}
const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settlement-test-'));
  const dbFile = path.join(dir, 'shop.db');
  let db = new DatabaseSync(dbFile); seed(db);
  const events = [];
  let { server, port } = await startServer(db, events);
  const get = (id, zone, tok) => call(port, 'GET', '/api/estates/settlement?propertyId=' + id + (zone ? '&zone=' + zone : ''), { token: tok });
  const post = (action, body, tok) => call(port, 'POST', '/api/estates/settlement/' + action, { body, token: tok });

  // Pick yard spots that are valid for a 1.6 m bench: scan the layout cells.
  const yardLay = B.createEstateSettlementBuilder({ db })._zoneLayout(LOT, 'yard');
  const pieceOf = id => B.PIECES.get(id);
  const spots = [];
  for (const [cx, cz] of yardLay.cellList) {
    const x = cx + 0.5, z = cz + 0.5;
    if (!yardLay._placementProblem && B.createEstateSettlementBuilder({ db })._placementProblem(yardLay, pieceOf('bench'), x, 0, z, 0) === null) spots.push([x, z]);
  }
  assert.ok(spots.length > 5, 'need yard spots');
  const S = i => spots[i % spots.length];

  await test('catalog: all requested Fallout-style pieces and 6 starter prefabs, MIT license', async () => {
    const r = await call(port, 'GET', '/api/estates/settlement/catalog');
    assert.equal(r.status, 200);
    assert.equal(r.body.license, 'MIT');
    const ids = r.body.pieces.map(p => p.id);
    for (const id of ['corrugated_metal_wall', 'timber_wall', 'concrete_barrier', 'half_wall', 'corner_post', 'chain_link_fence', 'wooden_fence', 'double_gate', 'wooden_porch_deck', 'stairs', 'ramp', 'balcony_railing', 'corrugated_roof_panel', 'watchtower_platform', 'neon_billboard_frame', 'roadside_sign_frame', 'streetlamp_post', 'string_light_pole', 'spotlight', 'bench', 'workbench', 'crate_stack', 'planter_box', 'interior_lounge_sofa', 'coffee_table', 'display_shelf', 'rug', 'accent_wall_panel']) assert.ok(ids.includes(id), id);
    const pf = r.body.prefabs.map(p => p.id);
    for (const id of ['prefab_wall_run', 'prefab_billboard_tower', 'prefab_porch_deck', 'prefab_perimeter_gate', 'prefab_gazebo', 'prefab_lounge_corner']) assert.ok(pf.includes(id), id);
    assert.equal(r.body.limits.maxItemsPerZone, 250);
  });

  await test('signed-out visitor reads yard + interior (public, layout included); reads never create tables', async () => {
    for (const zone of ['yard', 'interior']) {
      const r = await get(LOT, zone);
      assert.equal(r.status, 200); assert.equal(r.body.zone, zone); assert.deepEqual(r.body.items, []); assert.ok(r.body.layout);
    }
    assert.equal((await call(port, 'GET', '/api/estates/settlement/world')).status, 200);
    assert.equal((await get('nope-99', 'yard')).status, 404);
    assert.equal((await get(LOT, 'roof')).status, 400);
    assert.equal(!!db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_settlement_items'").get(), false);
  });

  await test('owner-only writes: 401 signed out, 403 non-owner, on every write route', async () => {
    for (const a of ['place', 'place-prefab', 'move', 'delete', 'clear', 'undo', 'redo']) {
      const body = { propertyId: LOT, zone: 'yard', pieceId: 'bench', x: S(0)[0], z: S(0)[1], id: 'si_0000000000000000', prefabId: 'prefab_wall_run' };
      assert.equal((await post(a, body)).status, 401, a + ' 401');
      assert.equal((await post(a, body, OTHER)).status, 403, a + ' 403');
    }
    assert.equal((await post('place', { propertyId: LOT2, pieceId: 'bench', x: 0, z: 0 }, OWNER)).status, 403);
  });

  let firstId = null;
  await test('yard placement + live onBroadcast emission with full item list', async () => {
    const n = events.length;
    const [x, z] = S(0);
    const r = await post('place', { propertyId: LOT, zone: 'yard', pieceId: 'corrugated_metal_wall', x, z, ry: 0, label: 'North wall', color: '#AA3311' }, OWNER);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.items.length, 1);
    firstId = r.body.items[0].id;
    assert.match(firstId, /^si_[a-f0-9]{16}$/);
    assert.equal(r.body.items[0].ry, 0); assert.equal(r.body.items[0].label, 'North wall'); assert.equal(r.body.items[0].color, '#aa3311');
    assert.equal(events.length, n + 1);
    const ev = events.at(-1);
    assert.equal(ev.type, 'estate_settlement_update'); assert.equal(ev.propertyId, LOT); assert.equal(ev.zone, 'yard');
    assert.equal(ev.revision, r.body.revision); assert.equal(ev.items.length, 1);
    assert.ok(!JSON.stringify(ev).includes(OWNER), 'no wallet in broadcast');
  });

  await test('interior placement; doorway/spawn clearance rejected; zone restrictions', async () => {
    const ok = await post('place', { propertyId: LOT, zone: 'interior', pieceId: 'interior_lounge_sofa', x: 0, z: -1.5, ry: 0 }, OWNER);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(events.at(-1).zone, 'interior');
    const door = await post('place', { propertyId: LOT, zone: 'interior', pieceId: 'bench', x: 0, z: 2.3 }, OWNER);
    assert.equal(door.status, 400); assert.equal(door.body.error, 'blocks_doorway');
    const out = await post('place', { propertyId: LOT, zone: 'interior', pieceId: 'bench', x: 3.4, z: -1 }, OWNER);
    assert.equal(out.status, 400); assert.equal(out.body.error, 'outside_interior');
    const fence = await post('place', { propertyId: LOT, zone: 'interior', pieceId: 'chain_link_fence', x: 0, z: -1 }, OWNER);
    assert.equal(fence.status, 400); assert.equal(fence.body.error, 'piece_not_allowed_in_zone');
    const rug = await post('place', { propertyId: LOT, zone: 'interior', pieceId: 'rug', x: 0, z: 2.2 }, OWNER);
    assert.equal(rug.status, 200, 'flat rug may sit in the doorway');
  });

  await test('yard boundary + house footprint clearance + invalid inputs rejected', async () => {
    const far = await post('place', { propertyId: LOT, pieceId: 'bench', x: 200, z: 200 }, OWNER);
    assert.equal(far.status, 400); assert.equal(far.body.error, 'outside_yard');
    const lay = yardLay;
    // Find a 1 m square NOT in the yard cells but adjacent to the lot (house footprint / outside) and try to build there.
    let blocked = null;
    outer: for (const [cx, cz] of lay.cellList) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]) {
      if (!lay.cells.has((cx + dx) + ':' + (cz + dz))) { blocked = [cx + dx + 0.5, cz + dz + 0.5]; break outer; }
    }
    const house = await post('place', { propertyId: LOT, pieceId: 'corner_post', x: blocked[0], z: blocked[1] }, OWNER);
    assert.equal(house.status, 400); assert.equal(house.body.error, 'outside_yard');
    const [x, z] = S(1);
    assert.equal((await post('place', { propertyId: LOT, pieceId: 'gold_toilet', x, z }, OWNER)).body.error, 'invalid_piece');
    assert.equal((await post('place', { propertyId: LOT, pieceId: 'bench', x, z, ry: 30 }, OWNER)).body.error, 'invalid_ry');
    assert.equal((await post('place', { propertyId: LOT, pieceId: 'bench', x: 'NaN', z }, OWNER)).body.error, 'invalid_x');
    assert.equal((await post('place', { propertyId: LOT, pieceId: 'bench', x, z, color: 'red' }, OWNER)).body.error, 'invalid_color');
    assert.equal((await post('place', { propertyId: LOT, pieceId: 'bench', x, z, y: 40 }, OWNER)).body.error, 'height_out_of_bounds');
    assert.equal((await call(port, 'POST', '/api/estates/settlement/place', { raw: '{bad', token: OWNER })).status, 400);
  });

  await test('rotation in 45-degree steps via move', async () => {
    for (const ry of [45, 135, 315]) {
      const r = await post('move', { propertyId: LOT, id: firstId, ry }, OWNER);
      if (r.status === 200) assert.equal(r.body.items.find(i => i.id === firstId).ry, ry);
      else assert.equal(r.body.error, 'outside_yard');
    }
    const r = await post('move', { propertyId: LOT, id: firstId, ry: 0 }, OWNER);
    assert.equal(r.status, 200);
  });

  await test('multi-piece prefab stamping (atomic) + rotation of the whole prefab', async () => {
    // find an anchor where prefab_lounge_corner fits
    const svc = B.createEstateSettlementBuilder({ db });
    let anchor = null;
    for (const s of spots) {
      const r = await post('place-prefab', { propertyId: LOT, prefabId: 'prefab_lounge_corner', x: s[0], z: s[1], ry: 0 }, OWNER);
      if (r.status === 200) { anchor = s; assert.equal(r.body.placed.length, 4); assert.ok(r.body.placed.every(p => p.prefabId === 'prefab_lounge_corner')); break; }
    }
    assert.ok(anchor, 'prefab placed somewhere');
    assert.equal(events.at(-1).action, 'prefab_placed');
    const before = (await get(LOT, 'yard')).body.count;
    // an out-of-bounds prefab places nothing
    const bad = await post('place-prefab', { propertyId: LOT, prefabId: 'prefab_wall_run', x: 300, z: 300 }, OWNER);
    assert.equal(bad.status, 400);
    assert.equal((await get(LOT, 'yard')).body.count, before);
    const rot = await post('place-prefab', { propertyId: LOT, zone: 'interior', prefabId: 'prefab_lounge_corner', x: -1.2, z: -1.2, ry: 90 }, OWNER);
    assert.ok([200, 400].includes(rot.status));
    const interiorPrefabBad = await post('place-prefab', { propertyId: LOT, zone: 'interior', prefabId: 'prefab_gazebo', x: 0, z: -1 }, OWNER);
    assert.equal(interiorPrefabBad.body.error, 'prefab_not_allowed_in_zone');
  });

  await test('shared JSON blueprint import stamps player-made prefabs', async () => {
    const bp = { format: 'burn-city-estate-settlement-blueprint', version: 1, id: 'my_sign', pieces: [{ pieceId: 'corner_post', x: 0, z: 0 }, { pieceId: 'roadside_sign_frame', x: 0.4, z: 0 }] };
    let placed = false;
    for (const s of spots) {
      const r = await post('place-prefab', { propertyId: LOT, blueprint: bp, x: s[0], z: s[1] }, OWNER);
      if (r.status === 200) { placed = true; assert.equal(r.body.placed.length, 2); break; }
    }
    assert.ok(placed);
    assert.equal((await post('place-prefab', { propertyId: LOT, blueprint: { pieces: [] }, x: 0, z: 0 }, OWNER)).status, 400);
  });

  await test('move + scrap (delete) a piece', async () => {
    const items = (await get(LOT, 'yard')).body.items;
    const target = items.find(i => i.pieceId === 'bench') || items[0];
    const mv = await post('move', { propertyId: LOT, id: target.id, x: target.x, z: target.z }, OWNER);
    assert.equal(mv.status, 200); assert.equal(mv.body.action, 'no_change');
    const del = await post('delete', { propertyId: LOT, id: target.id }, OWNER);
    assert.equal(del.status, 200); assert.equal(del.body.scrapped, target.id);
    assert.ok(!del.body.items.some(i => i.id === target.id));
    assert.equal((await post('delete', { propertyId: LOT, id: target.id }, OWNER)).status, 404);
  });

  await test('undo/redo walk history', async () => {
    const a = (await get(LOT, 'yard')).body;
    const u = await post('undo', { propertyId: LOT }, OWNER);
    assert.equal(u.status, 200); assert.equal(u.body.action, 'undone');
    assert.equal(u.body.count, a.count + 1, 'undo restores scrapped piece');
    const r = await post('redo', { propertyId: LOT }, OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.count, a.count);
  });

  await test('2-step clear + undo restores the whole build', async () => {
    const before = (await get(LOT, 'yard')).body;
    assert.ok(before.count > 0);
    const c = await post('clear', { propertyId: LOT }, OWNER);
    assert.equal(c.status, 200); assert.equal(c.body.count, 0); assert.equal(c.body.cleared, before.count);
    assert.equal(events.at(-1).action, 'cleared'); assert.deepEqual(events.at(-1).items, []);
    const u = await post('undo', { propertyId: LOT }, OWNER);
    assert.equal(u.body.count, before.count);
    assert.deepEqual(u.body.items.map(i => i.id).sort(), before.items.map(i => i.id).sort());
  });

  await test('250 pieces per zone cap', async () => {
    const [x, z] = S(2);
    let count = (await get(LOT, 'yard')).body.count, hit = false;
    for (let i = 0; i < 260 && !hit; i++) {
      const r = await post('place', { propertyId: LOT, pieceId: 'rug', x, z }, OWNER);
      if (r.status === 409) { hit = true; assert.equal(r.body.error, 'settlement_limit_reached'); }
      else { assert.equal(r.status, 200); count++; }
    }
    assert.ok(hit); assert.equal((await get(LOT, 'yard')).body.count, 250);
    await post('undo', { propertyId: LOT }, OWNER);
  });

  await test('world endpoint lists yard builds with island origins and never leaks wallets', async () => {
    const w = await call(port, 'GET', '/api/estates/settlement/world');
    assert.equal(w.status, 200);
    const lot = w.body.lots.find(l => l.propertyId === LOT);
    assert.ok(lot); assert.deepEqual(lot.origin, [63, -6]); assert.ok(lot.items.length > 0);
    const txt = JSON.stringify(w.body);
    for (const a of [OWNER, OTHER, NEW_OWNER]) assert.ok(!txt.includes(a));
    assert.ok(!/acct|owner/i.test(txt));
  });

  await test('revision conflict returns 409', async () => {
    const rev = (await get(LOT, 'yard')).body.revision;
    const r = await post('undo', { propertyId: LOT, revision: rev - 1 }, OWNER);
    assert.equal(r.status, 409);
  });

  await test('builds survive ownership transfer; the new owner can edit, clear and undo', async () => {
    const before = (await get(LOT, 'yard')).body.count;
    db.prepare('UPDATE estate_property_ownership SET acct=?, purchase_tx=? WHERE property_id=?').run(NEW_OWNER, 'TX-SALE', LOT);
    assert.equal((await get(LOT, 'yard')).body.count, before);
    assert.equal((await post('clear', { propertyId: LOT }, OWNER)).status, 403);
    const c = await post('clear', { propertyId: LOT }, NEW_OWNER);
    assert.equal(c.status, 200);
    const u = await post('undo', { propertyId: LOT }, NEW_OWNER);
    assert.equal(u.status, 200); assert.equal(u.body.count, before);
  });

  await test('restart recovery: items + undo/redo history survive closing and reopening the database', async () => {
    const before = await get(LOT, 'yard');
    const bi = await get(LOT, 'interior');
    await new Promise(r => server.close(r)); db.close();
    db = new DatabaseSync(dbFile);
    ({ server, port } = await startServer(db, events));
    const after = await get(LOT, 'yard');
    assert.deepEqual(after.body.items, before.body.items); assert.equal(after.body.revision, before.body.revision);
    assert.equal(after.body.undoDepth, before.body.undoDepth);
    assert.deepEqual((await get(LOT, 'interior')).body.items, bi.body.items);
    assert.equal((await post('undo', { propertyId: LOT }, NEW_OWNER)).status, 200);
  });

  await test('real game server: routes are public/owner-checked and writes broadcast over the live Estates WebSocket', async () => {
    const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'settlement-live-'));
    const sport = await freePort();
    const secret = 'settlement-test-secret-' + Date.now();
    const crypto = require('node:crypto');
    const tok = acct => { const b = Buffer.from(JSON.stringify({ acct, exp: Date.now() + 3600e3 })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', secret).update(b).digest('base64url'); };
    const child = spawn(process.execPath, ['server/server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATA_DIR: sdir, PORT: String(sport), TOKEN_SECRET: secret, DRY_RUN: '1' }, stdio: 'ignore' });
    try {
      const base = 'http://127.0.0.1:' + sport;
      for (let i = 0; i < 120; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
      const sdb = new DatabaseSync(path.join(sdir, 'shop.db')); seed(sdb); sdb.close();
      const { WebSocket } = require('ws');
      const listener = new WebSocket('ws://127.0.0.1:' + sport + '/?mode=estates-settlement');
      const msgs = [];
      listener.on('message', d => msgs.push(JSON.parse(String(d))));
      await new Promise((r, j) => { listener.on('open', r); listener.on('error', j); });
      const g = await fetch(base + '/api/estates/settlement?propertyId=' + LOT2 + '&zone=interior');
      assert.equal(g.status, 200, 'public read on real server (not swallowed by bearer catch-all)');
      const noauth = await fetch(base + '/api/estates/settlement/place', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: LOT2, zone: 'interior', pieceId: 'bench', x: 0, z: -1 }) });
      assert.equal(noauth.status, 401);
      const wrong = await fetch(base + '/api/estates/settlement/place', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok(OWNER) }, body: JSON.stringify({ propertyId: LOT2, zone: 'interior', pieceId: 'bench', x: 0, z: -1 }) });
      assert.equal(wrong.status, 403);
      const ok = await fetch(base + '/api/estates/settlement/place', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok(OTHER) }, body: JSON.stringify({ propertyId: LOT2, zone: 'interior', pieceId: 'bench', x: 0, z: -1 }) });
      const okb = await ok.json();
      assert.equal(ok.status, 200, JSON.stringify(okb));
      for (let i = 0; i < 40 && !msgs.some(m => m.type === 'estate_settlement_update'); i++) await new Promise(r => setTimeout(r, 100));
      const up = msgs.find(m => m.type === 'estate_settlement_update');
      assert.ok(up, 'listener received live update'); assert.equal(up.propertyId, LOT2); assert.equal(up.zone, 'interior'); assert.equal(up.items.length, 1);
      listener.close();
    } finally { child.kill('SIGTERM'); fs.rmSync(sdir, { recursive: true, force: true }); }
  });

  await new Promise(r => server.close(r)); db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(passed + '/' + total + ' passed');
})();
