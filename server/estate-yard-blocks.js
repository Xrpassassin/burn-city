'use strict';
// Minecraft-style voxel blocks for Estates yards AND estate interiors.
//
// Standalone module: no dependency on estate-shared-yard.js, estate-yard-media.js or any resale module. Blocks are keyed
// by (property_id, zone) with zone "yard" | "interior", so they are preserved across upgrades and ownership transfers;
// every write checks the CURRENT owner in estate_property_ownership.
// Tables are created lazily on the first write; reads never create or modify anything.
//
// Routes (wired additively in server/server.js, before the bearer-only /api/estates/ catch-all):
//   GET  /api/estates/blocks                 public, no wallet. ?propertyId=...&zone=yard|interior (zone defaults to yard)
//   GET  /api/estates/blocks/catalog         public: block catalog + limits
//   POST /api/estates/blocks/put             owner only: single {gx,gy,gz,block} or batch {ops:[{op:'place'|'break',...}]}
//   POST /api/estates/blocks/clear           owner only
//   POST /api/estates/blocks/undo            owner only (history is per lot + zone, so a new owner can undo too)
//   POST /api/estates/blocks/redo            owner only

const zones = require('../client/data/estates-yard-zones-v1.json');
const { PROPERTY_BY_ID } = require('./estate-economy');
const { dimensions: interiorDimensions } = require('./estate-home-interior');

const ZONES = Object.freeze(['yard', 'interior']);

// 19 clean procedural block types. Textures are generated on the client (no downloads).
const BLOCK_CATALOG = Object.freeze([
  { id: 'grass', label: 'Grass', category: 'nature' },
  { id: 'dirt', label: 'Dirt', category: 'nature' },
  { id: 'leaves', label: 'Leaves', category: 'nature' },
  { id: 'water_tile', label: 'Water', category: 'nature' },
  { id: 'stone', label: 'Stone', category: 'stone' },
  { id: 'cobblestone', label: 'Cobblestone', category: 'stone' },
  { id: 'brick', label: 'Brick', category: 'stone' },
  { id: 'sandstone', label: 'Sandstone', category: 'stone' },
  { id: 'oak_planks', label: 'Oak Planks', category: 'wood' },
  { id: 'dark_wood', label: 'Dark Wood', category: 'wood' },
  { id: 'concrete_white', label: 'White Concrete', category: 'modern' },
  { id: 'concrete_dark', label: 'Dark Concrete', category: 'modern' },
  { id: 'glass', label: 'Glass', category: 'modern' },
  { id: 'glow_amber', label: 'Amber Glow', category: 'modern' },
  { id: 'neon_cyan', label: 'Cyan Neon', category: 'modern' },
  { id: 'neon_magenta', label: 'Magenta Neon', category: 'modern' },
  { id: 'metal_plate', label: 'Metal Plate', category: 'modern' },
  { id: 'carpet_red', label: 'Red Carpet', category: 'interior' },
  { id: 'tile_marble', label: 'Marble Tile', category: 'interior' }
].map(b => Object.freeze(b)));
const BLOCK_IDS = new Set(BLOCK_CATALOG.map(b => b.id));

const LIMITS = Object.freeze({
  maxBlocksPerZone: 512,
  maxOpsPerRequest: 64,
  maxJsonBodyBytes: 16000,
  historyDepth: 40,
  yardMaxGy: 7,          // gy 0..7
  interiorMaxGy: 2,      // gy 0..2 (rooms are ~2.65-3.1 m tall)
  interiorEntranceHalfWidth: 1.5,   // |x| < 1.5 m
  interiorEntranceDepth: 1.5        // within 1.5 m of the front (+z) wall
});

const PROPERTY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MEDIA_ID_RE = /^ym_[a-f0-9]{16}$/;   // optional reference to a Phase 3B textured_cube; stored as-is, never joined

class BlocksError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || null; }
}
const fail = (status, code, extra) => { throw new BlocksError(status, code, extra); };

const validPropertyId = v => typeof v === 'string' && PROPERTY_ID_RE.test(v);

function parseZone(v) {
  if (v == null || v === '') return 'yard';
  if (typeof v !== 'string' || !ZONES.includes(v)) fail(400, 'invalid_zone');
  return v;
}

function intCoord(v, field) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d{1,4}$/.test(v.trim()) ? Number(v) : NaN);
  if (!Number.isSafeInteger(n) || Math.abs(n) > 1000) fail(400, 'invalid_' + field);
  return n;
}

// ---------------------------------------------------------------- zone layouts

const yardCellsCache = new Map();
function yardCells(propertyId) {
  if (yardCellsCache.has(propertyId)) return yardCellsCache.get(propertyId);
  const row = zones.version === 1 && Object.hasOwn(zones.plots || {}, propertyId) ? zones.plots[propertyId] : null;
  let cells = null;
  if (row) {
    cells = new Set();
    const flat = row[2];
    // Integer (x,z) = south-west corner of a 1 m yard square, lot-local (client/js/estates-yard-grid.mjs). The house
    // footprint + 1 m setback and the front-door approach are already excluded from these cells.
    for (let i = 0; i + 2 < flat.length; i += 3) cells.add(flat[i] + ':' + flat[i + 1]);
  }
  yardCellsCache.set(propertyId, cells);
  return cells;
}

function interiorLayout(propertyId) {
  const prop = PROPERTY_BY_ID.get(propertyId);
  if (!prop) return null;
  const { halfX, halfZ, height } = interiorDimensions(prop.tier);
  // 1 m cells centred on integer coordinates, fully inside the walkable room box.
  const nx = Math.floor(halfX - 0.5), nz = Math.floor(halfZ - 0.5);
  const cells = [];
  const reserved = [];
  for (let gx = -nx; gx <= nx; gx++) for (let gz = -nz; gz <= nz; gz++) {
    cells.push([gx, gz]);
    // Doorway / entry spawn pad: front (+z) side, centred on x=0. Never buildable, so players can't wall themselves in.
    if (Math.abs(gx) < LIMITS.interiorEntranceHalfWidth + 0.5 - 1e-9 && gz + 0.5 > halfZ - LIMITS.interiorEntranceDepth) reserved.push([gx, gz]);
  }
  return { tier: prop.tier, halfX, halfZ, height, cells, reserved, spawn: [0, nz] };
}

function zoneLayout(propertyId, zone) {
  if (!validPropertyId(propertyId)) fail(400, 'invalid_property_id');
  if (!PROPERTY_BY_ID.has(propertyId)) fail(404, 'unknown_property');
  if (zone === 'yard') {
    const cells = yardCells(propertyId);
    if (!cells) fail(404, 'unknown_property');
    const list = [...cells].map(k => k.split(':').map(Number));
    return { zone, maxGy: LIMITS.yardMaxGy, cells: list, cellSet: cells, reserved: [], cellModel: 'corner', spawn: null };
  }
  const lay = interiorLayout(propertyId);
  const cellSet = new Set(lay.cells.map(([x, z]) => x + ':' + z));
  const reservedSet = new Set(lay.reserved.map(([x, z]) => x + ':' + z));
  return { zone, maxGy: LIMITS.interiorMaxGy, cells: lay.cells, cellSet, reserved: lay.reserved, reservedSet, cellModel: 'center', spawn: lay.spawn, tier: lay.tier, room: { halfX: lay.halfX, halfZ: lay.halfZ, height: lay.height } };
}

// Returns null when valid, otherwise an error code.
function cellProblem(layout, gx, gy, gz) {
  if (gy < 0 || gy > layout.maxGy) return 'height_out_of_bounds';
  const k = gx + ':' + gz;
  if (layout.zone === 'interior' && layout.reservedSet.has(k)) return 'blocks_entrance';
  if (!layout.cellSet.has(k)) return layout.zone === 'yard' ? 'outside_yard' : 'outside_interior';
  return null;
}

// ---------------------------------------------------------------- store

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS estate_yard_blocks (property_id TEXT NOT NULL, zone TEXT NOT NULL CHECK(zone IN ('yard','interior')), gx INTEGER NOT NULL, gy INTEGER NOT NULL, gz INTEGER NOT NULL, block TEXT NOT NULL, media_id TEXT, updated_by TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (property_id, zone, gx, gy, gz)) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS estate_yard_blocks_history (seq INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, zone TEXT NOT NULL, stack TEXT NOT NULL CHECK(stack IN ('undo','redo')), action TEXT NOT NULL, snapshot_json TEXT NOT NULL, created_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS estate_yard_blocks_history_idx ON estate_yard_blocks_history(property_id, zone, stack, seq)',
  'CREATE TABLE IF NOT EXISTS estate_yard_blocks_meta (property_id TEXT NOT NULL, zone TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (property_id, zone)) WITHOUT ROWID'
];

function createEstateYardBlocks({ db, now = () => Date.now() } = {}) {
  if (!db) throw new TypeError('db is required');
  let schemaReady = false;
  const hasTable = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  function ensureSchema() {
    if (schemaReady) return;
    for (const sql of SCHEMA) db.exec(sql);
    schemaReady = true;
  }
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  }
  const ownerOf = propertyId => {
    if (!hasTable('estate_property_ownership')) return null;
    const row = db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(propertyId);
    return row ? row.acct : null;
  };
  function requireOwner(propertyId, account) {
    if (!account) fail(401, 'sign_in_required');
    if (!validPropertyId(propertyId)) fail(400, 'invalid_property_id');
    if (!PROPERTY_BY_ID.has(propertyId)) fail(404, 'unknown_property');
    const owner = ownerOf(propertyId);
    if (!owner) fail(404, 'property_not_owned');
    if (owner !== account) fail(403, 'not_owner');
    return owner;
  }

  const key3 = (x, y, z) => x + ',' + y + ',' + z;
  function loadCells(propertyId, zone) {
    const map = new Map();
    if (!hasTable('estate_yard_blocks')) return map;
    for (const r of db.prepare('SELECT gx, gy, gz, block, media_id FROM estate_yard_blocks WHERE property_id=? AND zone=?').all(propertyId, zone)) {
      if (!BLOCK_IDS.has(r.block)) continue;
      map.set(key3(r.gx, r.gy, r.gz), { gx: r.gx, gy: r.gy, gz: r.gz, block: r.block, mediaId: r.media_id && MEDIA_ID_RE.test(r.media_id) ? r.media_id : null });
    }
    return map;
  }
  const revisionOf = (propertyId, zone) => hasTable('estate_yard_blocks_meta')
    ? (db.prepare('SELECT revision FROM estate_yard_blocks_meta WHERE property_id=? AND zone=?').get(propertyId, zone)?.revision || 0) : 0;
  const bumpRevision = (propertyId, zone) => db.prepare('INSERT INTO estate_yard_blocks_meta (property_id, zone, revision) VALUES (?,?,1) ON CONFLICT(property_id, zone) DO UPDATE SET revision=revision+1').run(propertyId, zone);
  const stackDepth = (propertyId, zone, stack) => hasTable('estate_yard_blocks_history')
    ? db.prepare('SELECT COUNT(*) AS n FROM estate_yard_blocks_history WHERE property_id=? AND zone=? AND stack=?').get(propertyId, zone, stack).n : 0;

  const snapshotOf = map => JSON.stringify([...map.values()].sort((a, b) => a.gy - b.gy || a.gx - b.gx || a.gz - b.gz).map(c => [c.gx, c.gy, c.gz, c.block, c.mediaId]));
  function parseSnapshot(json) {
    const map = new Map();
    let arr = [];
    try { arr = JSON.parse(json); } catch { arr = []; }
    for (const c of Array.isArray(arr) ? arr : []) {
      if (!Array.isArray(c) || c.length < 4) continue;
      const [gx, gy, gz, block, mediaId] = c;
      if (![gx, gy, gz].every(Number.isSafeInteger) || !BLOCK_IDS.has(block)) continue;
      map.set(key3(gx, gy, gz), { gx, gy, gz, block, mediaId: typeof mediaId === 'string' && MEDIA_ID_RE.test(mediaId) ? mediaId : null });
    }
    return map;
  }

  function pushHistory(propertyId, zone, stack, action, map) {
    db.prepare('INSERT INTO estate_yard_blocks_history (property_id, zone, stack, action, snapshot_json, created_at) VALUES (?,?,?,?,?,?)')
      .run(propertyId, zone, stack, action, snapshotOf(map), now());
    db.prepare('DELETE FROM estate_yard_blocks_history WHERE property_id=? AND zone=? AND stack=? AND seq NOT IN (SELECT seq FROM estate_yard_blocks_history WHERE property_id=? AND zone=? AND stack=? ORDER BY seq DESC LIMIT ?)')
      .run(propertyId, zone, stack, propertyId, zone, stack, LIMITS.historyDepth);
  }
  const clearRedo = (propertyId, zone) => db.prepare("DELETE FROM estate_yard_blocks_history WHERE property_id=? AND zone=? AND stack='redo'").run(propertyId, zone);

  function writeCells(propertyId, zone, map, account) {
    db.prepare('DELETE FROM estate_yard_blocks WHERE property_id=? AND zone=?').run(propertyId, zone);
    const ins = db.prepare('INSERT INTO estate_yard_blocks (property_id, zone, gx, gy, gz, block, media_id, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?)');
    const t = now();
    for (const c of map.values()) ins.run(propertyId, zone, c.gx, c.gy, c.gz, c.block, c.mediaId, account, t);
    bumpRevision(propertyId, zone);
  }

  function view(propertyId, zone, { layout = false } = {}) {
    const map = loadCells(propertyId, zone);
    const lay = zoneLayout(propertyId, zone);
    const blocks = [...map.values()].sort((a, b) => a.gy - b.gy || a.gx - b.gx || a.gz - b.gz)
      .map(c => c.mediaId ? { gx: c.gx, gy: c.gy, gz: c.gz, block: c.block, mediaId: c.mediaId } : { gx: c.gx, gy: c.gy, gz: c.gz, block: c.block });
    const out = {
      ok: true, propertyId, zone, blocks, count: blocks.length, revision: revisionOf(propertyId, zone),
      limits: { maxBlocksPerZone: LIMITS.maxBlocksPerZone, maxOpsPerRequest: LIMITS.maxOpsPerRequest, gy: [0, lay.maxGy] },
      undoDepth: stackDepth(propertyId, zone, 'undo'), redoDepth: stackDepth(propertyId, zone, 'redo')
    };
    if (layout) {
      out.layout = { cellModel: lay.cellModel, cells: lay.cells, reserved: lay.reserved, spawn: lay.spawn, maxGy: lay.maxGy };
      if (lay.room) { out.layout.tier = lay.tier; out.layout.room = lay.room; }
    }
    return out;
  }

  function publicGet(query) {
    const propertyId = query.get('propertyId');
    const zone = parseZone(query.get('zone'));
    if (!validPropertyId(propertyId)) fail(400, 'invalid_property_id');
    zoneLayout(propertyId, zone);   // 404 unknown_property
    return { ...view(propertyId, zone, { layout: true }), catalog: BLOCK_CATALOG };
  }

  function normalizeOps(body) {
    let ops;
    if (body.ops !== undefined) {
      if (!Array.isArray(body.ops) || !body.ops.length) fail(400, 'invalid_ops');
      if (body.ops.length > LIMITS.maxOpsPerRequest) fail(400, 'too_many_ops', { maxOpsPerRequest: LIMITS.maxOpsPerRequest });
      ops = body.ops;
    } else {
      ops = [{ op: body.op ?? (body.block == null ? 'break' : 'place'), gx: body.gx, gy: body.gy, gz: body.gz, block: body.block, mediaId: body.mediaId ?? body.media_id }];
    }
    return ops.map((o, i) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) fail(400, 'invalid_op', { index: i });
      const op = o.op ?? (o.block == null ? 'break' : 'place');
      if (op !== 'place' && op !== 'break') fail(400, 'invalid_op', { index: i });
      const gx = intCoord(o.gx, 'gx'), gy = intCoord(o.gy, 'gy'), gz = intCoord(o.gz, 'gz');
      if (op === 'break') return { op, gx, gy, gz };
      if (typeof o.block !== 'string' || !BLOCK_IDS.has(o.block)) fail(400, 'invalid_block', { index: i });
      const media = o.mediaId ?? o.media_id;
      let mediaId = null;
      if (media != null && media !== '') {
        if (typeof media !== 'string' || !MEDIA_ID_RE.test(media)) fail(400, 'invalid_media_id', { index: i });
        mediaId = media;
      }
      return { op, gx, gy, gz, block: o.block, mediaId };
    });
  }

  function checkRevision(body, propertyId, zone) {
    if (body.revision === undefined || body.revision === null) return;
    if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail(400, 'invalid_revision');
    if (body.revision !== revisionOf(propertyId, zone)) fail(409, 'blocks_revision_conflict', { revision: revisionOf(propertyId, zone) });
  }

  function put(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    const zone = parseZone(body.zone);
    const layout = zoneLayout(propertyId, zone);
    const ops = normalizeOps(body);
    ensureSchema();
    return tx(() => {
      checkRevision(body, propertyId, zone);
      const map = loadCells(propertyId, zone);
      const before = snapshotOf(map);
      let placed = 0, broken = 0, replaced = 0;
      ops.forEach((o, i) => {
        const problem = cellProblem(layout, o.gx, o.gy, o.gz);
        if (problem) fail(400, problem, { index: i, gx: o.gx, gy: o.gy, gz: o.gz });
        const k = key3(o.gx, o.gy, o.gz);
        if (o.op === 'break') {
          if (map.delete(k)) broken++;
          return;
        }
        const prev = map.get(k);
        map.set(k, { gx: o.gx, gy: o.gy, gz: o.gz, block: o.block, mediaId: o.mediaId });
        if (!prev) placed++; else if (prev.block !== o.block || prev.mediaId !== o.mediaId) replaced++;
      });
      if (map.size > LIMITS.maxBlocksPerZone) fail(409, 'block_limit_reached', { maxBlocksPerZone: LIMITS.maxBlocksPerZone, count: map.size });
      if (snapshotOf(map) === before) return { ...view(propertyId, zone), action: 'no_change', placed: 0, broken: 0, replaced: 0 };
      pushHistory(propertyId, zone, 'undo', broken && !placed && !replaced ? 'break' : 'place', parseSnapshot(before));
      clearRedo(propertyId, zone);
      writeCells(propertyId, zone, map, account);
      return { ...view(propertyId, zone), action: 'saved', placed, broken, replaced };
    });
  }

  function clear(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    const zone = parseZone(body.zone);
    zoneLayout(propertyId, zone);
    ensureSchema();
    return tx(() => {
      checkRevision(body, propertyId, zone);
      const map = loadCells(propertyId, zone);
      if (!map.size) return { ...view(propertyId, zone), action: 'nothing_to_clear', cleared: 0 };
      pushHistory(propertyId, zone, 'undo', 'clear', map);
      clearRedo(propertyId, zone);
      writeCells(propertyId, zone, new Map(), account);
      return { ...view(propertyId, zone), action: 'cleared', cleared: map.size };
    });
  }

  function step(account, body, dir) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    const zone = parseZone(body.zone);
    zoneLayout(propertyId, zone);
    ensureSchema();
    return tx(() => {
      const from = dir === 'undo' ? 'undo' : 'redo', to = dir === 'undo' ? 'redo' : 'undo';
      const h = db.prepare('SELECT * FROM estate_yard_blocks_history WHERE property_id=? AND zone=? AND stack=? ORDER BY seq DESC LIMIT 1').get(propertyId, zone, from);
      if (!h) fail(409, dir === 'undo' ? 'nothing_to_undo' : 'nothing_to_redo');
      const current = loadCells(propertyId, zone);
      pushHistory(propertyId, zone, to, h.action, current);
      db.prepare('DELETE FROM estate_yard_blocks_history WHERE seq=?').run(h.seq);
      writeCells(propertyId, zone, parseSnapshot(h.snapshot_json), account);
      return { ...view(propertyId, zone), action: dir === 'undo' ? 'undone' : 'redone', revertedAction: h.action };
    });
  }

  return {
    publicGet, put, clear,
    undo: (a, b) => step(a, b, 'undo'),
    redo: (a, b) => step(a, b, 'redo'),
    catalog: () => ({ ok: true, catalog: BLOCK_CATALOG, zones: ZONES, limits: { maxBlocksPerZone: LIMITS.maxBlocksPerZone, maxOpsPerRequest: LIMITS.maxOpsPerRequest, yardGy: [0, LIMITS.yardMaxGy], interiorGy: [0, LIMITS.interiorMaxGy] } }),
    _zoneLayout: zoneLayout
  };
}

// ---------------------------------------------------------------- HTTP

const ROUTES = new Set([
  '/api/estates/blocks', '/api/estates/blocks/catalog', '/api/estates/blocks/put',
  '/api/estates/blocks/clear', '/api/estates/blocks/undo', '/api/estates/blocks/redo'
]);
const isBlocksRoute = pathname => ROUTES.has(pathname);

async function readBody(req, max) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) fail(413, 'body_too_large'); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  const buf = await readBody(req, LIMITS.maxJsonBodyBytes);
  let o; try { o = JSON.parse(buf.toString('utf8') || '{}'); } catch { fail(400, 'invalid_json'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) fail(400, 'invalid_json');
  return o;
}

async function handleBlocksRequest({ service, req, url, ip, account, gate }) {
  const p = url.pathname, m = req.method;
  try {
    if (p === '/api/estates/blocks' || p === '/api/estates/blocks/catalog') {
      if (m !== 'GET') fail(405, 'method_not_allowed');
      if (gate && gate('estate-blocks-read:' + ip, 240, 60e3)) fail(429, 'slow_down');
      return { status: 200, body: p.endsWith('/catalog') ? service.catalog() : service.publicGet(url.searchParams) };
    }
    if (m !== 'POST') fail(405, 'method_not_allowed');
    if (!account) fail(401, 'sign_in_required');
    if (gate && gate('estate-blocks-write:' + account, 240, 60e3)) fail(429, 'slow_down');
    const body = await readJson(req);
    if (p === '/api/estates/blocks/put') return { status: 200, body: service.put(account, body) };
    if (p === '/api/estates/blocks/clear') return { status: 200, body: service.clear(account, body) };
    if (p === '/api/estates/blocks/undo') return { status: 200, body: service.undo(account, body) };
    if (p === '/api/estates/blocks/redo') return { status: 200, body: service.redo(account, body) };
    fail(404, 'not_found');
  } catch (e) {
    if (e instanceof BlocksError) return { status: e.status, body: { ok: false, error: e.code, ...(e.extra || {}) } };
    console.error('[estate-blocks]', e && e.message);
    return { status: 500, body: { ok: false, error: 'estate_blocks_unavailable' } };
  }
}

module.exports = { createEstateYardBlocks, handleBlocksRequest, isBlocksRoute, BLOCK_CATALOG, LIMITS, ZONES, BlocksError };
