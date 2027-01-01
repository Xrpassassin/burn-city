'use strict';
// Minecraft-style estate voxel blocks (yard + interior): unit + HTTP + security + persistence tests.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { DatabaseSync } = require('node:sqlite');
const B = require('./estate-yard-blocks');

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

function freshDb(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(OWNERSHIP);
  const ins = db.prepare('INSERT INTO estate_property_ownership VALUES (?,?,?,?,?,?)');
  ins.run(LOT, OWNER, 'TX1', 75000000, 25, 1);
  ins.run(LOT2, OTHER, 'TX2', 3000000, 1, 1);
  return db;
}

function startServer(db) {
  const service = B.createEstateYardBlocks({ db });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!B.isBlocksRoute(url.pathname)) {
      if (url.pathname.startsWith('/api/estates/')) return json(401, { error: 'sign_in_with_xaman' });
      return json(404, {});
    }
    const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const account = [OWNER, OTHER, NEW_OWNER].includes(tok) ? tok : null;
    const out = await B.handleBlocksRequest({ service, req, url, ip: req.socket.remoteAddress, account, gate: null });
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

const zones = require('../client/data/estates-yard-zones-v1.json');
function yardCellList(id) { const f = zones.plots[id][2]; const out = []; for (let i = 0; i < f.length; i += 3) out.push([f[i], f[i + 1]]); return out; }

(async () => {
  const db = freshDb();
  const { server, port } = await startServer(db);
  const get = (id, zone, tok) => call(port, 'GET', '/api/estates/blocks?propertyId=' + id + (zone ? '&zone=' + zone : ''), { token: tok });
  const put = (body, tok) => call(port, 'POST', '/api/estates/blocks/put', { body, token: tok });
  const post = (action, body, tok) => call(port, 'POST', '/api/estates/blocks/' + action, { body, token: tok });

  await test('catalog has 19 block types incl. all requested ids', async () => {
    const r = await call(port, 'GET', '/api/estates/blocks/catalog');
    assert.equal(r.status, 200);
    const ids = r.body.catalog.map(b => b.id);
    for (const id of ['grass', 'dirt', 'stone', 'cobblestone', 'oak_planks', 'dark_wood', 'brick', 'sandstone', 'concrete_white', 'concrete_dark', 'glass', 'glow_amber', 'neon_cyan', 'neon_magenta', 'metal_plate', 'carpet_red', 'tile_marble', 'leaves', 'water_tile']) assert.ok(ids.includes(id), id);
    assert.ok(ids.length >= 16);
    assert.equal(r.body.limits.maxBlocksPerZone, 512);
  });

  await test('reads are lazy: GET creates no tables', async () => {
    const r = await get(LOT, 'yard');
    assert.equal(r.status, 200);
    assert.equal(r.body.count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'estate_yard_blocks%'").get().n, 0);
  });

  await test('signed-out visitor can read yard layout; no owner wallet leaked', async () => {
    const r = await get(LOT, 'yard');
    assert.equal(r.status, 200);
    assert.equal(r.body.zone, 'yard');
    assert.equal(r.body.layout.cells.length, yardCellList(LOT).length);
    assert.deepEqual(r.body.limits.gy, [0, 7]);
    const text = JSON.stringify(r.body);
    for (const w of [OWNER, OTHER, NEW_OWNER]) assert.ok(!text.includes(w));
    assert.ok(!/"owner"/.test(text));
  });

  await test('signed-out visitor can read interior layout with reserved entrance pad', async () => {
    const r = await get(LOT, 'interior');
    assert.equal(r.status, 200);
    assert.equal(r.body.layout.cellModel, 'center');
    assert.equal(r.body.layout.tier, 'starter');
    assert.deepEqual(r.body.limits.gy, [0, 2]);
    assert.ok(r.body.layout.reserved.length >= 3);
    assert.ok(r.body.layout.reserved.some(([x, z]) => x === 0 && z === r.body.layout.spawn[1]));
  });

  await test('GET validation: bad property / zone / unknown property', async () => {
    assert.equal((await call(port, 'GET', '/api/estates/blocks?propertyId=<x>')).status, 400);
    assert.equal((await call(port, 'GET', '/api/estates/blocks')).status, 400);
    assert.equal((await get(LOT, 'roof')).status, 400);
    assert.equal((await get('nope-99', 'yard')).status, 404);
    assert.equal((await call(port, 'POST', '/api/estates/blocks', { body: {} })).status, 405);
    assert.equal((await call(port, 'GET', '/api/estates/blocks/put')).status, 405);
  });

  const yardCells = yardCellList(LOT);
  const [yx, yz] = yardCells[0];

  await test('owner-only writes: 401 signed out, 403 non-owner, 404 unowned', async () => {
    const body = { propertyId: LOT, zone: 'yard', gx: yx, gy: 0, gz: yz, block: 'grass' };
    assert.equal((await put(body)).status, 401);
    assert.equal((await put(body, OTHER)).status, 403);
    assert.equal((await post('clear', { propertyId: LOT }, OTHER)).status, 403);
    assert.equal((await post('undo', { propertyId: LOT })).status, 401);
    assert.equal((await post('redo', { propertyId: LOT }, OTHER)).status, 403);
    assert.equal((await put({ ...body, propertyId: 'starter-05' }, OWNER)).status, 404);
  });

  await test('yard: place a block on the ground', async () => {
    const r = await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: 0, gz: yz, block: 'grass' }, OWNER);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.count, 1);
    assert.equal(r.body.placed, 1);
    assert.deepEqual(r.body.blocks, [{ gx: yx, gy: 0, gz: yz, block: 'grass' }]);
    assert.equal(r.body.undoDepth, 1);
  });

  await test('yard: vertical stacking + batch ops', async () => {
    const r = await put({ propertyId: LOT, zone: 'yard', ops: [
      { op: 'place', gx: yx, gy: 1, gz: yz, block: 'dirt' },
      { op: 'place', gx: yx, gy: 2, gz: yz, block: 'stone' },
      { op: 'place', gx: yx, gy: 7, gz: yz, block: 'neon_cyan' }
    ] }, OWNER);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.count, 4);
    assert.equal(r.body.placed, 3);
  });

  await test('yard: optional Phase 3B media reference stored, invalid rejected', async () => {
    const [x2, z2] = yardCells[1];
    const r = await put({ propertyId: LOT, zone: 'yard', gx: x2, gy: 0, gz: z2, block: 'oak_planks', mediaId: 'ym_0123456789abcdef' }, OWNER);
    assert.equal(r.status, 200);
    assert.ok(r.body.blocks.some(b => b.mediaId === 'ym_0123456789abcdef'));
    assert.equal((await put({ propertyId: LOT, zone: 'yard', gx: x2, gy: 0, gz: z2, block: 'oak_planks', mediaId: 'https://x/y.png' }, OWNER)).status, 400);
    assert.equal((await put({ propertyId: LOT, zone: 'yard', op: 'break', gx: x2, gy: 0, gz: z2 }, OWNER)).status, 200);
  });

  await test('yard: rejects out-of-bounds cells, bad height, non-integer coords, unknown block', async () => {
    const set = new Set(yardCells.map(c => c.join(':')));
    let outside = null;
    for (let x = -20; x <= 20 && !outside; x++) for (let z = -20; z <= 20 && !outside; z++) if (!set.has(x + ':' + z)) outside = [x, z];
    let r = await put({ propertyId: LOT, zone: 'yard', gx: outside[0], gy: 0, gz: outside[1], block: 'grass' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'outside_yard');
    r = await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: 8, gz: yz, block: 'grass' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'height_out_of_bounds');
    r = await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: -1, gz: yz, block: 'grass' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'height_out_of_bounds');
    r = await put({ propertyId: LOT, zone: 'yard', gx: yx + 0.5, gy: 0, gz: yz, block: 'grass' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'invalid_gx');
    r = await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: 0, gz: yz, block: 'bedrock' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'invalid_block');
    r = await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: 0, gz: yz, block: '<script>' }, OWNER);
    assert.equal(r.status, 400);
    // house footprint cells are not yard cells (structure setback), so building inside the house is rejected
    r = await put({ propertyId: LOT, zone: 'yard', gx: 0, gy: 0, gz: 0, block: 'grass' }, OWNER);
    if (!set.has('0:0')) { assert.equal(r.status, 400); assert.equal(r.body.error, 'outside_yard'); }
    // batch is atomic: one bad op rejects the whole batch
    const before = (await get(LOT, 'yard')).body.count;
    r = await put({ propertyId: LOT, zone: 'yard', ops: [{ op: 'place', gx: yardCells[3][0], gy: 0, gz: yardCells[3][1], block: 'brick' }, { op: 'place', gx: outside[0], gy: 0, gz: outside[1], block: 'brick' }] }, OWNER);
    assert.equal(r.status, 400);
    assert.equal((await get(LOT, 'yard')).body.count, before);
    r = await put({ propertyId: LOT, zone: 'yard', ops: Array.from({ length: 65 }, () => ({ gx: yx, gy: 0, gz: yz, block: 'brick' })) }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'too_many_ops');
    r = await call(port, 'POST', '/api/estates/blocks/put', { raw: '{bad json', token: OWNER });
    assert.equal(r.status, 400);
    r = await call(port, 'POST', '/api/estates/blocks/put', { raw: JSON.stringify({ propertyId: LOT, pad: 'x'.repeat(20000) }), token: OWNER });
    assert.equal(r.status, 413);
  });

  await test('yard: break a block and undo restores it', async () => {
    let r = await put({ propertyId: LOT, zone: 'yard', op: 'break', gx: yx, gy: 2, gz: yz }, OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.broken, 1); assert.equal(r.body.count, 3);
    r = await post('undo', { propertyId: LOT, zone: 'yard' }, OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.action, 'undone'); assert.equal(r.body.count, 4);
    assert.ok(r.body.blocks.some(b => b.gx === yx && b.gy === 2 && b.gz === yz && b.block === 'stone'));
  });

  await test('yard: undo then redo', async () => {
    const start = (await get(LOT, 'yard')).body;
    let r = await put({ propertyId: LOT, zone: 'yard', gx: yardCells[5][0], gy: 0, gz: yardCells[5][1], block: 'brick' }, OWNER);
    assert.equal(r.body.count, start.count + 1);
    r = await post('undo', { propertyId: LOT, zone: 'yard' }, OWNER);
    assert.equal(r.body.count, start.count); assert.equal(r.body.redoDepth, 1);
    r = await post('redo', { propertyId: LOT, zone: 'yard' }, OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.action, 'redone'); assert.equal(r.body.count, start.count + 1); assert.equal(r.body.redoDepth, 0);
    // a new edit clears redo
    await post('undo', { propertyId: LOT, zone: 'yard' }, OWNER);
    await put({ propertyId: LOT, zone: 'yard', gx: yardCells[6][0], gy: 0, gz: yardCells[6][1], block: 'leaves' }, OWNER);
    r = await post('redo', { propertyId: LOT, zone: 'yard' }, OWNER);
    assert.equal(r.status, 409); assert.equal(r.body.error, 'nothing_to_redo');
  });

  await test('revision conflict is detected when revision supplied', async () => {
    const cur = (await get(LOT, 'yard')).body.revision;
    const r = await put({ propertyId: LOT, zone: 'yard', revision: cur - 1, gx: yx, gy: 3, gz: yz, block: 'glass' }, OWNER);
    assert.equal(r.status, 409); assert.equal(r.body.error, 'blocks_revision_conflict');
  });

  let interiorSpawn;
  await test('interior: place + stack blocks', async () => {
    const lay = (await get(LOT, 'interior')).body.layout;
    interiorSpawn = lay.spawn;
    const r = await put({ propertyId: LOT, zone: 'interior', ops: [
      { gx: -2, gy: 0, gz: -1, block: 'carpet_red' }, { gx: -2, gy: 1, gz: -1, block: 'tile_marble' }, { gx: 2, gy: 0, gz: -2, block: 'oak_planks' }
    ] }, OWNER);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.count, 3);
    assert.equal((await get(LOT, 'yard')).body.zone, 'yard');
  });

  await test('interior: doorway/spawn pad and room bounds and height rejected', async () => {
    let r = await put({ propertyId: LOT, zone: 'interior', gx: interiorSpawn[0], gy: 0, gz: interiorSpawn[1], block: 'stone' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'blocks_entrance');
    r = await put({ propertyId: LOT, zone: 'interior', gx: 1, gy: 2, gz: interiorSpawn[1], block: 'stone' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'blocks_entrance');
    r = await put({ propertyId: LOT, zone: 'interior', gx: 4, gy: 0, gz: 0, block: 'stone' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'outside_interior');
    r = await put({ propertyId: LOT, zone: 'interior', gx: 0, gy: 0, gz: -3, block: 'stone' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'outside_interior');
    r = await put({ propertyId: LOT, zone: 'interior', gx: 0, gy: 3, gz: 0, block: 'stone' }, OWNER);
    assert.equal(r.status, 400); assert.equal(r.body.error, 'height_out_of_bounds');
    // yard coordinates outside the interior are fine in the yard zone
    r = await put({ propertyId: LOT2, zone: 'interior', gx: 0, gy: 0, gz: 0, block: 'stone' }, OWNER);
    assert.equal(r.status, 403);
  });

  await test('interior entrance pad respected for every tier', async () => {
    const svc = B.createEstateYardBlocks({ db });
    for (const id of ['trailer-01', 'apartment-01', 'starter-01', 'family-01', 'mansion-01', 'cabin-02']) {
      const lay = svc._zoneLayout(id, 'interior');
      assert.ok(lay.reserved.length >= 3, id);
      assert.ok(lay.reservedSet.has(lay.spawn.join(':')), id + ' spawn reserved');
      for (const [x, z] of lay.reserved) assert.ok(Math.abs(x) <= 1, id);
    }
  });

  await test('512-block cap per zone', async () => {
    const cells = yardCellList(LOT2);
    const ops = [];
    outer: for (let gy = 0; gy <= 7; gy++) for (const [x, z] of cells) { ops.push({ gx: x, gy, gz: z, block: 'stone' }); if (ops.length === 513) break outer; }
    for (let i = 0; i < 512; i += 64) {
      const r = await put({ propertyId: LOT2, zone: 'yard', ops: ops.slice(i, Math.min(i + 64, 512)) }, OTHER);
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
    let r = await get(LOT2, 'yard');
    assert.equal(r.body.count, 512);
    r = await put({ propertyId: LOT2, zone: 'yard', ...ops[512] , block: 'stone' }, OTHER);
    assert.equal(r.status, 409); assert.equal(r.body.error, 'block_limit_reached');
    // replacing an existing block at the cap is fine
    r = await put({ propertyId: LOT2, zone: 'yard', gx: ops[0].gx, gy: 0, gz: ops[0].gz, block: 'brick' }, OTHER);
    assert.equal(r.status, 200); assert.equal(r.body.count, 512);
    // interior zone has its own cap
    assert.equal((await get(LOT2, 'interior')).body.count, 0);
  });

  await test('clear + undo (per zone)', async () => {
    const yardBefore = (await get(LOT, 'yard')).body.count;
    let r = await post('clear', { propertyId: LOT, zone: 'interior' }, OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.action, 'cleared'); assert.equal(r.body.cleared, 3); assert.equal(r.body.count, 0);
    assert.equal((await get(LOT, 'yard')).body.count, yardBefore, 'clearing interior leaves yard untouched');
    r = await post('clear', { propertyId: LOT, zone: 'interior' }, OWNER);
    assert.equal(r.body.action, 'nothing_to_clear');
    r = await post('undo', { propertyId: LOT, zone: 'interior' }, OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.count, 3);
    r = await post('undo', { propertyId: LOT, zone: 'interior' }, OWNER);
    assert.equal(r.body.count, 0);
    r = await post('undo', { propertyId: LOT, zone: 'interior' }, OWNER);
    assert.equal(r.status, 409); assert.equal(r.body.error, 'nothing_to_undo');
    // redo back
    r = await post('redo', { propertyId: LOT, zone: 'interior' }, OWNER);
    assert.equal(r.body.count, 3);
  });

  await test('signed-out visitor sees placed blocks in both zones, still no wallets', async () => {
    const y = await get(LOT, 'yard');
    const i = await get(LOT, 'interior');
    assert.ok(y.body.count > 0 && i.body.count === 3);
    const text = JSON.stringify(y.body) + JSON.stringify(i.body);
    for (const w of [OWNER, OTHER, NEW_OWNER]) assert.ok(!text.includes(w));
  });

  await test('blocks persist across ownership transfer; new owner can edit, clear and undo', async () => {
    const before = (await get(LOT, 'yard')).body;
    db.prepare('UPDATE estate_property_ownership SET acct=?, purchase_tx=? WHERE property_id=?').run(NEW_OWNER, 'TX-SALE', LOT);
    const after = (await get(LOT, 'yard')).body;
    assert.deepEqual(after.blocks, before.blocks);
    assert.equal((await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: 4, gz: yz, block: 'glass' }, OWNER)).status, 403);
    let r = await put({ propertyId: LOT, zone: 'yard', gx: yx, gy: 4, gz: yz, block: 'glass' }, NEW_OWNER);
    assert.equal(r.status, 200); assert.equal(r.body.count, before.count + 1);
    r = await post('clear', { propertyId: LOT, zone: 'yard' }, NEW_OWNER);
    assert.equal(r.body.count, 0);
    r = await post('undo', { propertyId: LOT, zone: 'yard' }, NEW_OWNER);
    assert.equal(r.body.count, before.count + 1);
  });

  server.close();

  await test('restart recovery: blocks, undo and redo history survive a server restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estate-blocks-'));
    const file = path.join(dir, 'shop.db');
    const d1 = freshDb(file);
    const s1 = await startServer(d1);
    let r = await call(s1.port, 'POST', '/api/estates/blocks/put', { token: OWNER, body: { propertyId: LOT, zone: 'interior', ops: [{ gx: 0, gy: 0, gz: -1, block: 'tile_marble' }, { gx: 1, gy: 0, gz: -1, block: 'carpet_red' }] } });
    assert.equal(r.status, 200);
    r = await call(s1.port, 'POST', '/api/estates/blocks/put', { token: OWNER, body: { propertyId: LOT, zone: 'yard', gx: yx, gy: 0, gz: yz, block: 'grass' } });
    assert.equal(r.status, 200);
    r = await call(s1.port, 'POST', '/api/estates/blocks/undo', { token: OWNER, body: { propertyId: LOT, zone: 'yard' } });
    assert.equal(r.body.count, 0);
    await new Promise(res => s1.server.close(res)); d1.close();
    const d2 = new DatabaseSync(file);
    const s2 = await startServer(d2);
    r = await call(s2.port, 'GET', '/api/estates/blocks?propertyId=' + LOT + '&zone=interior');
    assert.equal(r.body.count, 2);
    r = await call(s2.port, 'GET', '/api/estates/blocks?propertyId=' + LOT + '&zone=yard');
    assert.equal(r.body.count, 0); assert.equal(r.body.redoDepth, 1);
    r = await call(s2.port, 'POST', '/api/estates/blocks/redo', { token: OWNER, body: { propertyId: LOT, zone: 'yard' } });
    assert.equal(r.status, 200); assert.equal(r.body.count, 1);
    await new Promise(res => s2.server.close(res)); d2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await test('real server.js serves public block reads without sign-in and rejects signed-out writes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estate-blocks-real-'));
    const port2 = await new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
    const child = spawn(process.execPath, ['server/server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATA_DIR: dir, PORT: String(port2), TOKEN_SECRET: 'blocks-test-secret-0123456789', DRY_RUN: '1' }, stdio: 'ignore' });
    try {
      const base = 'http://127.0.0.1:' + port2;
      let up = false;
      for (let i = 0; i < 120 && !up; i++) { try { up = (await fetch(base + '/health')).ok; } catch {} if (!up) await new Promise(r => setTimeout(r, 500)); }
      assert.ok(up, 'server started');
      let r = await fetch(base + '/api/estates/blocks?propertyId=' + LOT + '&zone=interior');
      assert.equal(r.status, 200);
      const j = await r.json(); assert.equal(j.ok, true); assert.equal(j.zone, 'interior');
      r = await fetch(base + '/api/estates/blocks/put', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: LOT, gx: 0, gy: 0, gz: 0, block: 'stone' }) });
      assert.equal(r.status, 401);
      r = await fetch(base + '/api/estates/blocks/catalog');
      assert.equal(r.status, 200);
    } finally {
      child.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 800));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  console.log('\n' + passed + '/' + total + ' estate-yard-blocks tests passed');
})();
