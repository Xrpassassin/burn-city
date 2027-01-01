'use strict';
// Fallout 4 settlement-style builder for Estates yards AND estate interiors (live in-world, real-time synced).
//
// Standalone module: pieces are keyed by (property_id, zone) with zone "yard" | "interior", so builds are preserved
// across upgrades and ownership transfers; every write checks the CURRENT owner in estate_property_ownership.
// Tables are created lazily on the first write; reads never create or modify anything.
// The piece + prefab catalog is the open (MIT) JSON file client/data/estate-settlement-prefabs.json.
//
// Routes (wired additively in server/server.js, before the bearer-only /api/estates/ catch-all):
//   GET  /api/estates/settlement                 public, no wallet. ?propertyId=...&zone=yard|interior (+layout)
//   GET  /api/estates/settlement/world           public: every property's yard pieces with island origins (no wallets)
//   GET  /api/estates/settlement/catalog         public: pieces, prefabs, limits
//   POST /api/estates/settlement/place           owner only { propertyId, zone, pieceId, x, y, z, ry, label?, color? }
//   POST /api/estates/settlement/place-prefab    owner only { propertyId, zone, prefabId | blueprint, x, y, z, ry }
//   POST /api/estates/settlement/move            owner only { propertyId, zone, id, x, y, z, ry, label?, color? }
//   POST /api/estates/settlement/delete          owner only { propertyId, zone, id }
//   POST /api/estates/settlement/clear | undo | redo   owner only
//   POST /api/estates/settlement/graphic         owner only { propertyId, zone, id, mediaId | mediaRef | mediaUrl | null }  (billboard graphic)
//   GET  /api/estates/settlement/graphics        owner only ?propertyId=...  (lot uploads available for billboards)
// Every successful write calls onBroadcast({ type:'estate_settlement_update', propertyId, zone, revision, action, items }).

const crypto = require('crypto');
const zonesData = require('../client/data/estates-yard-zones-v1.json');
const CATALOG = require('../client/data/estate-settlement-prefabs.json');
const { PROPERTY_BY_ID } = require('./estate-economy');
const { dimensions: interiorDimensions } = require('./estate-home-interior');

const ZONES = Object.freeze(['yard', 'interior']);
const PIECES = new Map(CATALOG.pieces.map(p => [p.id, Object.freeze(p)]));
const PREFABS = new Map(CATALOG.prefabs.map(p => [p.id, Object.freeze(p)]));

const LIMITS = Object.freeze({
  maxItemsPerZone: 250,
  maxBlueprintPieces: 40,
  maxJsonBodyBytes: 24000,
  historyDepth: 40,
  yardMaxY: 8,
  rotations: [0, 45, 90, 135, 180, 225, 270, 315],
  interiorEntranceHalfWidth: 1.5,
  interiorEntranceDepth: 1.5,
  maxLabelLength: 40
});

const PROPERTY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ITEM_ID_RE = /^si_[a-f0-9]{16}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// Billboard graphics reuse the Estates YardMedia upload store (estate_yard_media_uploads): the only accepted references are
// an upload id "yu_<20 hex>", the yard-media ref "upload:yu_...", or the same-origin served path
// "/api/estates/yard-media/image?id=yu_...". External URLs, data:, javascript:, traversal and markup are all rejected.
const MEDIA_ID_RE = /^yu_[a-f0-9]{20}$/;
const MEDIA_REF_RE = /^upload:(yu_[a-f0-9]{20})$/;
const MEDIA_PATH_RE = /^\/api\/estates\/yard-media\/image\?id=(yu_[a-f0-9]{20})$/;
const mediaPath = id => '/api/estates/yard-media/image?id=' + id;
const BILLBOARD_PIECES = new Set(CATALOG.pieces.filter(p => p.billboard === true).map(p => p.id));

class SettlementError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || null; }
}
const fail = (status, code, extra) => { throw new SettlementError(status, code, extra); };
const validPropertyId = v => typeof v === 'string' && PROPERTY_ID_RE.test(v);

function parseZone(v) {
  if (v == null || v === '') return 'yard';
  if (typeof v !== 'string' || !ZONES.includes(v)) fail(400, 'invalid_zone');
  return v;
}
function num(v, field, max = 500) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d{1,4}(\.\d{1,4})?$/.test(v.trim()) ? Number(v) : NaN);
  if (!Number.isFinite(n) || Math.abs(n) > max) fail(400, 'invalid_' + field);
  return Math.round(n * 1000) / 1000;
}
function rot(v) {
  if (v == null || v === '') return 0;
  const n = num(v, 'ry', 3600);
  const r = ((n % 360) + 360) % 360;
  if (!LIMITS.rotations.includes(r)) fail(400, 'invalid_ry', { allowed: LIMITS.rotations });
  return r;
}
function cleanLabel(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string') fail(400, 'invalid_label');
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  if (s.length > LIMITS.maxLabelLength) fail(400, 'label_too_long', { maxLabelLength: LIMITS.maxLabelLength });
  return s || null;
}
// Returns the upload id, or null when the caller asked to clear the graphic.
function parseMediaRef(body) {
  const keys = ['mediaId', 'mediaRef', 'mediaUrl', 'graphic'].filter(k => Object.hasOwn(body, k));
  if (!keys.length) fail(400, 'missing_media_ref');
  const vals = keys.map(k => body[k]);
  if (vals.every(v => v === null || v === '')) return null;
  let id = null;
  for (const v of vals) {
    if (typeof v !== 'string') fail(400, 'invalid_media_ref');
    const m = MEDIA_ID_RE.test(v) ? [v] : (MEDIA_REF_RE.exec(v) || MEDIA_PATH_RE.exec(v));
    if (!m) fail(400, 'invalid_media_ref');
    const got = m[0].startsWith('yu_') ? m[0] : m[1];
    if (id && id !== got) fail(400, 'invalid_media_ref');
    id = got;
  }
  return id;
}

function cleanColor(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !COLOR_RE.test(v)) fail(400, 'invalid_color');
  return v.toLowerCase();
}

// ---------------------------------------------------------------- layouts

const yardCache = new Map();
function yardLayout(propertyId) {
  if (yardCache.has(propertyId)) return yardCache.get(propertyId);
  const row = zonesData.version === 1 && Object.hasOwn(zonesData.plots || {}, propertyId) ? zonesData.plots[propertyId] : null;
  let lay = null;
  if (row) {
    const cells = new Set();
    const flat = row[2];
    // Integer (x,z) = south-west corner of a 1 m yard square, lot-local. House footprint + setback and the door
    // approach are already excluded, so staying inside these cells keeps the house clear.
    for (let i = 0; i + 2 < flat.length; i += 3) cells.add(flat[i] + ':' + flat[i + 1]);
    lay = { zone: 'yard', origin: [row[0], row[1]], cells, cellList: [...cells].map(k => k.split(':').map(Number)), maxY: LIMITS.yardMaxY };
  }
  yardCache.set(propertyId, lay);
  return lay;
}
function interiorLayout(propertyId) {
  const prop = PROPERTY_BY_ID.get(propertyId);
  if (!prop) return null;
  const { halfX, halfZ, height } = interiorDimensions(prop.tier);
  return {
    zone: 'interior', tier: prop.tier, halfX, halfZ, height, maxY: Math.max(0, height - 0.3),
    doorway: { minX: -LIMITS.interiorEntranceHalfWidth, maxX: LIMITS.interiorEntranceHalfWidth, minZ: halfZ - LIMITS.interiorEntranceDepth, maxZ: halfZ },
    spawn: [0, Math.floor(halfZ - 0.5)]
  };
}
function zoneLayout(propertyId, zone) {
  if (!validPropertyId(propertyId)) fail(400, 'invalid_property_id');
  if (!PROPERTY_BY_ID.has(propertyId)) fail(404, 'unknown_property');
  if (zone === 'yard') {
    const lay = yardLayout(propertyId);
    if (!lay) fail(404, 'unknown_property');
    return lay;
  }
  return interiorLayout(propertyId);
}
function publicLayout(lay) {
  if (lay.zone === 'yard') return { zone: 'yard', origin: lay.origin, cells: lay.cellList, maxY: lay.maxY, cellModel: 'corner' };
  return { zone: 'interior', tier: lay.tier, halfX: lay.halfX, halfZ: lay.halfZ, height: lay.height, maxY: lay.maxY, doorway: lay.doorway, spawn: lay.spawn };
}

// Footprint of a piece: oriented rectangle (center x,z; size w x d; rotation ry).
function footprint(piece, x, z, ry) {
  return { x, z, hw: piece.size[0] / 2, hd: piece.size[2] / 2, a: ry * Math.PI / 180 };
}
function corners(fp) {
  const c = Math.cos(fp.a), s = Math.sin(fp.a), out = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const lx = sx * fp.hw, lz = sz * fp.hd;
    out.push([fp.x + lx * c + lz * s, fp.z - lx * s + lz * c]);
  }
  return out;
}
// point inside oriented rect (with small tolerance so shared edges are fine)
function pointInFp(px, pz, fp, grow = 0) {
  const c = Math.cos(fp.a), s = Math.sin(fp.a);
  const dx = px - fp.x, dz = pz - fp.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= fp.hw + grow + 1e-6 && Math.abs(lz) <= fp.hd + grow + 1e-6;
}
function satOverlap(a, b) {
  // Separating axis test on the two rectangles, shrunk slightly so touching edges do not count as overlap.
  const shrink = 0.03;
  const axes = [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2];
  for (const t of axes) {
    const nx = Math.cos(t), nz = Math.sin(t);
    const proj = fp => {
      const c = Math.cos(fp.a), s = Math.sin(fp.a);
      const ex = Math.abs(nx * c - nz * s) * Math.max(0, fp.hw - shrink) + Math.abs(nx * s + nz * c) * Math.max(0, fp.hd - shrink);
      return [fp.x * nx + fp.z * nz - ex, fp.x * nx + fp.z * nz + ex];
    };
    const [a0, a1] = proj(a), [b0, b1] = proj(b);
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}

// Returns null if placement is valid, else an error code.
function placementProblem(lay, piece, x, y, z, ry) {
  if (!piece.zones.includes(lay.zone)) return 'piece_not_allowed_in_zone';
  if (y < 0 || y + piece.size[1] > lay.maxY + (lay.zone === 'yard' ? 4 : 0.05)) return 'height_out_of_bounds';
  const fp = footprint(piece, x, z, ry);
  if (lay.zone === 'yard') {
    // Sample the footprint (corners pulled in 5 cm + a grid of interior points); every sample must be in a yard cell.
    const cs = corners(fp);
    const samples = [[x, z]];
    for (const [cx, cz] of cs) samples.push([x + (cx - x) * 0.95, z + (cz - z) * 0.95]);
    const steps = 4;
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
      const u = -1 + 2 * i / steps, v = -1 + 2 * j / steps;
      const lx = u * fp.hw * 0.95, lz = v * fp.hd * 0.95;
      const c = Math.cos(fp.a), s = Math.sin(fp.a);
      samples.push([x + lx * c + lz * s, z - lx * s + lz * c]);
    }
    for (const [sx, sz] of samples) if (!lay.cells.has(Math.floor(sx + 1e-6) + ':' + Math.floor(sz + 1e-6))) return 'outside_yard';
    return null;
  }
  for (const [cx, cz] of corners(fp)) {
    if (Math.abs(cx) > lay.halfX + 1e-6 || Math.abs(cz) > lay.halfZ + 1e-6) return 'outside_interior';
  }
  const d = lay.doorway;
  const door = { x: 0, z: (d.minZ + d.maxZ) / 2, hw: (d.maxX - d.minX) / 2, hd: (d.maxZ - d.minZ) / 2, a: 0 };
  // Rugs are flat and never block the doorway.
  if (piece.id !== 'rug' && satOverlap(fp, door)) return 'blocks_doorway';
  return null;
}

// ---------------------------------------------------------------- store

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS estate_settlement_items (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, zone TEXT NOT NULL CHECK(zone IN ('yard','interior')), piece_id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL, ry REAL NOT NULL DEFAULT 0, label TEXT, color TEXT, prefab_id TEXT, created_at INTEGER NOT NULL, updated_by TEXT NOT NULL)",
  'CREATE INDEX IF NOT EXISTS estate_settlement_items_lot ON estate_settlement_items(property_id, zone)',
  "CREATE TABLE IF NOT EXISTS estate_settlement_history (seq INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, zone TEXT NOT NULL, stack TEXT NOT NULL CHECK(stack IN ('undo','redo')), action TEXT NOT NULL, snapshot_json TEXT NOT NULL, created_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS estate_settlement_history_idx ON estate_settlement_history(property_id, zone, stack, seq)',
  // Billboard graphics live in their own table so the item table and its history stay untouched; keyed by item id.
  'CREATE TABLE IF NOT EXISTS estate_settlement_billboards (item_id TEXT PRIMARY KEY, property_id TEXT NOT NULL, zone TEXT NOT NULL, media_id TEXT NOT NULL, updated_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS estate_settlement_billboards_lot ON estate_settlement_billboards(property_id, zone)',
  'CREATE TABLE IF NOT EXISTS estate_settlement_meta (property_id TEXT NOT NULL, zone TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (property_id, zone)) WITHOUT ROWID'
];

function createEstateSettlementBuilder({ db, now = () => Date.now(), onBroadcast = null } = {}) {
  if (!db) throw new TypeError('db is required');
  let schemaReady = false;
  const hasTable = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  function ensureSchema() {
    if (schemaReady) return;
    for (const sql of SCHEMA) db.exec(sql);
    // Per-upload takedown flag (admin moderation of billboard graphics). Additive column on the existing YardMedia upload table.
    if (hasTable('estate_yard_media_uploads')) {
      const cols = db.prepare('PRAGMA table_info(estate_yard_media_uploads)').all().map(c => c.name);
      if (!cols.includes('settlement_moderated')) db.exec('ALTER TABLE estate_yard_media_uploads ADD COLUMN settlement_moderated INTEGER NOT NULL DEFAULT 0');
    }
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

  // ---- billboard graphics
  function billboardMap(propertyId, zone) {
    if (!hasTable('estate_settlement_billboards')) return new Map();
    return new Map(db.prepare('SELECT item_id, media_id FROM estate_settlement_billboards WHERE property_id=? AND zone=?').all(propertyId, zone).map(r => [r.item_id, r.media_id]));
  }
  function uploadState(propertyId, mediaId) {
    // 'ok' | 'missing' | 'moderated' (upload taken down, or every yard-media item showing it is hidden / removed by moderation)
    if (!MEDIA_ID_RE.test(mediaId) || !hasTable('estate_yard_media_uploads')) return 'missing';
    const cols = db.prepare('PRAGMA table_info(estate_yard_media_uploads)').all().map(c => c.name);
    const up = db.prepare('SELECT property_id' + (cols.includes('settlement_moderated') ? ', settlement_moderated' : '') + ' FROM estate_yard_media_uploads WHERE id=?').get(mediaId);
    if (!up || up.property_id !== propertyId) return 'missing';
    if (up.settlement_moderated) return 'moderated';
    if (hasTable('estate_yard_media')) {
      const ref = 'upload:' + mediaId;
      const rows = db.prepare('SELECT image_url, faces_json, status, moderation_state FROM estate_yard_media WHERE property_id=?').all(propertyId)
        .filter(r => r.image_url === ref || (typeof r.faces_json === 'string' && r.faces_json.includes('"' + ref + '"')));
      if (rows.length && rows.every(r => r.status === 'hidden' || r.moderation_state === 'hidden' || r.moderation_state === 'removed')) return 'moderated';
    }
    return 'ok';
  }

  function loadItems(propertyId, zone) {
    if (!hasTable('estate_settlement_items')) return [];
    const boards = billboardMap(propertyId, zone);
    return db.prepare('SELECT id, piece_id, x, y, z, ry, label, color, prefab_id, created_at FROM estate_settlement_items WHERE property_id=? AND zone=? ORDER BY created_at, rowid').all(propertyId, zone)
      .filter(r => PIECES.has(r.piece_id))
      .map(r => {
        const o = { id: r.id, pieceId: r.piece_id, x: r.x, y: r.y, z: r.z, ry: r.ry };
        if (r.label) o.label = r.label;
        if (r.color && COLOR_RE.test(r.color)) o.color = r.color;
        if (r.prefab_id) o.prefabId = r.prefab_id;
        o.createdAt = r.created_at;
        const mid = BILLBOARD_PIECES.has(r.piece_id) ? boards.get(r.id) : null;
        if (mid && MEDIA_ID_RE.test(mid)) {
          o.mediaId = mid;
          const st = uploadState(propertyId, mid);
          if (st === 'ok') o.mediaUrl = mediaPath(mid);
          else { o.mediaUrl = null; o.mediaHidden = true; o.mediaState = st; }
        }
        return o;
      });
  }
  const revisionOf = (propertyId, zone) => hasTable('estate_settlement_meta')
    ? (db.prepare('SELECT revision FROM estate_settlement_meta WHERE property_id=? AND zone=?').get(propertyId, zone)?.revision || 0) : 0;
  const bumpRevision = (propertyId, zone) => db.prepare('INSERT INTO estate_settlement_meta (property_id, zone, revision) VALUES (?,?,1) ON CONFLICT(property_id, zone) DO UPDATE SET revision=revision+1').run(propertyId, zone);
  const stackDepth = (propertyId, zone, stack) => hasTable('estate_settlement_history')
    ? db.prepare('SELECT COUNT(*) AS n FROM estate_settlement_history WHERE property_id=? AND zone=? AND stack=?').get(propertyId, zone, stack).n : 0;

  const snapshotOf = items => JSON.stringify(items.map(i => [i.id, i.pieceId, i.x, i.y, i.z, i.ry, i.label || null, i.color || null, i.prefabId || null, i.createdAt, i.mediaId || null]));
  function parseSnapshot(json) {
    let arr = []; try { arr = JSON.parse(json); } catch { arr = []; }
    const out = [];
    for (const c of Array.isArray(arr) ? arr : []) {
      if (!Array.isArray(c) || !ITEM_ID_RE.test(c[0]) || !PIECES.has(c[1])) continue;
      const o = { id: c[0], pieceId: c[1], x: c[2], y: c[3], z: c[4], ry: c[5] };
      if (c[6]) o.label = c[6];
      if (c[7]) o.color = c[7];
      if (c[8]) o.prefabId = c[8];
      if (typeof c[10] === 'string' && MEDIA_ID_RE.test(c[10]) && BILLBOARD_PIECES.has(c[1])) o.mediaId = c[10];
      o.createdAt = Number.isFinite(c[9]) ? c[9] : now();
      out.push(o);
    }
    return out;
  }
  function pushHistory(propertyId, zone, stack, action, items) {
    db.prepare('INSERT INTO estate_settlement_history (property_id, zone, stack, action, snapshot_json, created_at) VALUES (?,?,?,?,?,?)')
      .run(propertyId, zone, stack, action, snapshotOf(items), now());
    db.prepare('DELETE FROM estate_settlement_history WHERE property_id=? AND zone=? AND stack=? AND seq NOT IN (SELECT seq FROM estate_settlement_history WHERE property_id=? AND zone=? AND stack=? ORDER BY seq DESC LIMIT ?)')
      .run(propertyId, zone, stack, propertyId, zone, stack, LIMITS.historyDepth);
  }
  const clearRedo = (propertyId, zone) => db.prepare("DELETE FROM estate_settlement_history WHERE property_id=? AND zone=? AND stack='redo'").run(propertyId, zone);

  function writeItems(propertyId, zone, items, account) {
    db.prepare('DELETE FROM estate_settlement_items WHERE property_id=? AND zone=?').run(propertyId, zone);
    const ins = db.prepare('INSERT INTO estate_settlement_items (id, property_id, zone, piece_id, x, y, z, ry, label, color, prefab_id, created_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const i of items) ins.run(i.id, propertyId, zone, i.pieceId, i.x, i.y, i.z, i.ry, i.label || null, i.color || null, i.prefabId || null, i.createdAt, account);
    if (hasTable('estate_settlement_billboards')) {
      db.prepare('DELETE FROM estate_settlement_billboards WHERE property_id=? AND zone=?').run(propertyId, zone);
      const insB = db.prepare('INSERT INTO estate_settlement_billboards (item_id, property_id, zone, media_id, updated_at) VALUES (?,?,?,?,?)');
      const t = now();
      for (const i of items) if (i.mediaId && BILLBOARD_PIECES.has(i.pieceId)) insB.run(i.id, propertyId, zone, i.mediaId, t);
    }
    bumpRevision(propertyId, zone);
  }

  function view(propertyId, zone, { layout = false } = {}) {
    const items = loadItems(propertyId, zone);
    const out = {
      ok: true, propertyId, zone, items, count: items.length, revision: revisionOf(propertyId, zone),
      limits: { maxItemsPerZone: LIMITS.maxItemsPerZone, maxY: zoneLayout(propertyId, zone).maxY, rotations: LIMITS.rotations },
      undoDepth: stackDepth(propertyId, zone, 'undo'), redoDepth: stackDepth(propertyId, zone, 'redo')
    };
    if (layout) out.layout = publicLayout(zoneLayout(propertyId, zone));
    return out;
  }

  function emit(propertyId, zone, action) {
    if (typeof onBroadcast !== 'function') return;
    try { onBroadcast({ type: 'estate_settlement_update', propertyId, zone, revision: revisionOf(propertyId, zone), action, items: loadItems(propertyId, zone) }); }
    catch (e) { console.error('[estate-settlement] broadcast failed', e && e.message); }
  }

  function publicGet(query) {
    const propertyId = query.get('propertyId');
    const zone = parseZone(query.get('zone'));
    zoneLayout(propertyId, zone);
    return view(propertyId, zone, { layout: true });
  }

  function world() {
    const lots = [];
    if (hasTable('estate_settlement_items')) {
      const ids = db.prepare("SELECT DISTINCT property_id FROM estate_settlement_items WHERE zone='yard' ORDER BY property_id").all().map(r => r.property_id);
      for (const id of ids) {
        const lay = validPropertyId(id) && PROPERTY_BY_ID.has(id) ? yardLayout(id) : null;
        if (!lay) continue;
        const items = loadItems(id, 'yard');
        if (items.length) lots.push({ propertyId: id, origin: lay.origin, revision: revisionOf(id, 'yard'), items });
      }
    }
    return { ok: true, lots, count: lots.reduce((n, l) => n + l.items.length, 0) };
  }

  const catalog = () => ({ ok: true, format: CATALOG.format, version: CATALOG.version, license: CATALOG.license, categories: CATALOG.categories, pieces: CATALOG.pieces, prefabs: CATALOG.prefabs, zones: ZONES, limits: LIMITS });

  function checkRevision(body, propertyId, zone) {
    if (body.revision === undefined || body.revision === null) return;
    if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail(400, 'invalid_revision');
    if (body.revision !== revisionOf(propertyId, zone)) fail(409, 'settlement_revision_conflict', { revision: revisionOf(propertyId, zone) });
  }

  function pieceFor(id, zone) {
    if (typeof id !== 'string' || !PIECES.has(id)) fail(400, 'invalid_piece', { pieceId: typeof id === 'string' ? id.slice(0, 40) : null });
    const p = PIECES.get(id);
    if (!p.zones.includes(zone)) fail(400, 'piece_not_allowed_in_zone', { pieceId: id, zone });
    return p;
  }

  function prepare(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    const zone = parseZone(body.zone);
    const lay = zoneLayout(propertyId, zone);
    return { propertyId, zone, lay };
  }

  function commit(propertyId, zone, before, after, account, action, extra) {
    if (after.length > LIMITS.maxItemsPerZone) fail(409, 'settlement_limit_reached', { maxItemsPerZone: LIMITS.maxItemsPerZone, count: after.length });
    pushHistory(propertyId, zone, 'undo', action, before);
    clearRedo(propertyId, zone);
    writeItems(propertyId, zone, after, account);
    const out = { ...view(propertyId, zone), action, ...(extra || {}) };
    return out;
  }

  function place(account, body) {
    const { propertyId, zone, lay } = prepare(account, body);
    const piece = pieceFor(body.pieceId ?? body.piece_id, zone);
    const x = num(body.x, 'x'), y = body.y == null ? 0 : num(body.y, 'y'), z = num(body.z, 'z'), ry = rot(body.ry);
    const label = cleanLabel(body.label), color = cleanColor(body.color);
    const problem = placementProblem(lay, piece, x, y, z, ry);
    if (problem) fail(400, problem, { pieceId: piece.id, x, y, z, ry });
    ensureSchema();
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const before = loadItems(propertyId, zone);
      const item = { id: 'si_' + crypto.randomBytes(8).toString('hex'), pieceId: piece.id, x, y, z, ry };
      if (label) item.label = label;
      if (color) item.color = color;
      item.createdAt = now();
      const out = commit(propertyId, zone, before, [...before, item], account, 'placed', { placed: [item] });
      return out;
    });
    emit(propertyId, zone, 'placed');
    return res;
  }

  function blueprintPieces(body, zone) {
    if (body.blueprint !== undefined && body.blueprint !== null) {
      let bp = body.blueprint;
      if (typeof bp === 'string') { try { bp = JSON.parse(bp); } catch { fail(400, 'invalid_blueprint'); } }
      const list = Array.isArray(bp) ? bp : (bp && Array.isArray(bp.pieces) ? bp.pieces : null);
      if (!list || !list.length) fail(400, 'invalid_blueprint');
      if (list.length > LIMITS.maxBlueprintPieces) fail(400, 'blueprint_too_large', { maxBlueprintPieces: LIMITS.maxBlueprintPieces });
      return { prefabId: bp && typeof bp.id === 'string' && /^[a-z0-9_-]{1,48}$/.test(bp.id) ? bp.id : 'blueprint', list };
    }
    const id = body.prefabId ?? body.prefab_id;
    if (typeof id !== 'string' || !PREFABS.has(id)) fail(400, 'invalid_prefab');
    const pf = PREFABS.get(id);
    if (!pf.zones.includes(zone)) fail(400, 'prefab_not_allowed_in_zone', { prefabId: id, zone });
    return { prefabId: id, list: pf.pieces };
  }

  function placePrefab(account, body) {
    const { propertyId, zone, lay } = prepare(account, body);
    const { prefabId, list } = blueprintPieces(body, zone);
    const ax = body.x == null ? 0 : num(body.x, 'x'), ay = body.y == null ? 0 : num(body.y, 'y'), az = body.z == null ? 0 : num(body.z, 'z'), ary = rot(body.ry);
    const a = ary * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const stamped = list.map((p, i) => {
      if (!p || typeof p !== 'object') fail(400, 'invalid_blueprint_piece', { index: i });
      const piece = pieceFor(p.pieceId ?? p.piece_id, zone);
      const lx = p.x == null ? 0 : num(p.x, 'x'), ly = p.y == null ? 0 : num(p.y, 'y', 50), lz = p.z == null ? 0 : num(p.z, 'z');
      const x = Math.round((ax + lx * c + lz * s) * 1000) / 1000;
      const z = Math.round((az - lx * s + lz * c) * 1000) / 1000;
      const y = Math.round((ay + ly) * 1000) / 1000;
      const ry = rot(((p.ry == null ? 0 : num(p.ry, 'ry', 3600)) + ary) % 360);
      const problem = placementProblem(lay, piece, x, y, z, ry);
      if (problem) fail(400, problem, { index: i, pieceId: piece.id, x, y, z, ry });
      const item = { id: 'si_' + crypto.randomBytes(8).toString('hex'), pieceId: piece.id, x, y, z, ry, prefabId };
      const label = cleanLabel(p.label), color = cleanColor(p.color);
      if (label) item.label = label;
      if (color) item.color = color;
      return item;
    });
    ensureSchema();
    const t = now();
    stamped.forEach((it, i) => { it.createdAt = t + i * 0; });
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const before = loadItems(propertyId, zone);
      return commit(propertyId, zone, before, [...before, ...stamped], account, 'prefab_placed', { placed: stamped, prefabId });
    });
    emit(propertyId, zone, 'prefab_placed');
    return res;
  }

  function findItem(items, body) {
    const id = body.id ?? body.itemId;
    if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) fail(400, 'invalid_item_id');
    const idx = items.findIndex(i => i.id === id);
    if (idx < 0) fail(404, 'item_not_found');
    return idx;
  }

  function move(account, body) {
    const { propertyId, zone, lay } = prepare(account, body);
    ensureSchema();
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const before = loadItems(propertyId, zone);
      const idx = findItem(before, body);
      const cur = before[idx];
      const next = { ...cur };
      if (body.x != null) next.x = num(body.x, 'x');
      if (body.y != null) next.y = num(body.y, 'y');
      if (body.z != null) next.z = num(body.z, 'z');
      if (body.ry != null) next.ry = rot(body.ry);
      if (Object.hasOwn(body, 'label')) { const l = cleanLabel(body.label); if (l) next.label = l; else delete next.label; }
      if (Object.hasOwn(body, 'color')) { const c = cleanColor(body.color); if (c) next.color = c; else delete next.color; }
      const problem = placementProblem(lay, PIECES.get(cur.pieceId), next.x, next.y, next.z, next.ry);
      if (problem) fail(400, problem, { pieceId: cur.pieceId });
      if (JSON.stringify(next) === JSON.stringify(cur)) return { ...view(propertyId, zone), action: 'no_change', changed: false };
      const after = before.slice(); after[idx] = next;
      return { ...commit(propertyId, zone, before, after, account, 'moved', { moved: next }), changed: true };
    });
    if (res.changed) emit(propertyId, zone, 'moved');
    return res;
  }

  function remove(account, body) {
    const { propertyId, zone } = prepare(account, body);
    ensureSchema();
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const before = loadItems(propertyId, zone);
      const idx = findItem(before, body);
      const after = before.filter((_, i) => i !== idx);
      return commit(propertyId, zone, before, after, account, 'scrapped', { scrapped: before[idx].id });
    });
    emit(propertyId, zone, 'scrapped');
    return res;
  }

  function clear(account, body) {
    const { propertyId, zone } = prepare(account, body);
    ensureSchema();
    let changed = false;
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const before = loadItems(propertyId, zone);
      if (!before.length) return { ...view(propertyId, zone), action: 'nothing_to_clear', cleared: 0 };
      changed = true;
      return commit(propertyId, zone, before, [], account, 'cleared', { cleared: before.length });
    });
    if (changed) emit(propertyId, zone, 'cleared');
    return res;
  }

  function step(account, body, dir) {
    const { propertyId, zone } = prepare(account, body);
    ensureSchema();
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const from = dir, to = dir === 'undo' ? 'redo' : 'undo';
      const h = db.prepare('SELECT * FROM estate_settlement_history WHERE property_id=? AND zone=? AND stack=? ORDER BY seq DESC LIMIT 1').get(propertyId, zone, from);
      if (!h) fail(409, dir === 'undo' ? 'nothing_to_undo' : 'nothing_to_redo');
      pushHistory(propertyId, zone, to, h.action, loadItems(propertyId, zone));
      db.prepare('DELETE FROM estate_settlement_history WHERE seq=?').run(h.seq);
      writeItems(propertyId, zone, parseSnapshot(h.snapshot_json), account);
      return { ...view(propertyId, zone), action: dir === 'undo' ? 'undone' : 'redone', revertedAction: h.action };
    });
    emit(propertyId, zone, res.action);
    return res;
  }

  function setGraphic(account, body) {
    const { propertyId, zone } = prepare(account, body);
    const mediaId = parseMediaRef(body);
    ensureSchema();
    let changed = false;
    const res = tx(() => {
      checkRevision(body, propertyId, zone);
      const before = loadItems(propertyId, zone);
      const idx = findItem(before, body);
      const cur = before[idx];
      if (!BILLBOARD_PIECES.has(cur.pieceId)) fail(400, 'not_a_billboard', { pieceId: cur.pieceId });
      if (mediaId) {
        const st = uploadState(propertyId, mediaId);
        if (st === 'missing') fail(400, 'unknown_upload');
        if (st === 'moderated') fail(409, 'graphic_moderated');
      }
      if ((cur.mediaId || null) === mediaId) return { ...view(propertyId, zone), action: 'no_change', changed: false };
      const next = { ...cur };
      if (mediaId) next.mediaId = mediaId; else delete next.mediaId;
      const after = before.slice(); after[idx] = next;
      changed = true;
      return { ...commit(propertyId, zone, before, after, account, mediaId ? 'graphic_set' : 'graphic_cleared', { graphic: { id: cur.id, mediaId } }), changed: true };
    });
    if (changed) emit(propertyId, zone, mediaId ? 'graphic_set' : 'graphic_cleared');
    return res;
  }

  function listGraphics(account, query) {
    const propertyId = query.get('propertyId');
    requireOwner(propertyId, account);
    const graphics = [];
    if (hasTable('estate_yard_media_uploads')) {
      for (const u of db.prepare('SELECT id, mime, width, height, size, created_at FROM estate_yard_media_uploads WHERE property_id=? ORDER BY created_at, id').all(propertyId)) {
        const st = uploadState(propertyId, u.id);
        graphics.push({ mediaId: u.id, url: st === 'ok' ? mediaPath(u.id) : null, mime: u.mime, width: u.width, height: u.height, moderated: st !== 'ok' });
      }
    }
    return { ok: true, propertyId, graphics, billboardPieces: [...BILLBOARD_PIECES] };
  }

  // Called after YardMedia admin moderation: re-broadcast every zone of the lot that has billboard graphics, without bumping
  // the revision (clients accept equal revisions and re-render).
  function refreshMedia(propertyId) {
    if (!propertyId || !validPropertyId(propertyId) || !hasTable('estate_settlement_billboards')) return 0;
    let n = 0;
    for (const zone of ZONES) {
      if (db.prepare('SELECT 1 FROM estate_settlement_billboards WHERE property_id=? AND zone=? LIMIT 1').get(propertyId, zone)) { emit(propertyId, zone, 'media_moderated'); n++; }
    }
    return n;
  }
  function moderateUpload(mediaId, hidden) {
    if (typeof mediaId !== 'string' || !MEDIA_ID_RE.test(mediaId)) fail(400, 'invalid_media_ref');
    ensureSchema();
    if (!hasTable('estate_yard_media_uploads')) fail(404, 'upload_not_found');
    const cols = db.prepare('PRAGMA table_info(estate_yard_media_uploads)').all().map(c => c.name);
    if (!cols.includes('settlement_moderated')) db.exec('ALTER TABLE estate_yard_media_uploads ADD COLUMN settlement_moderated INTEGER NOT NULL DEFAULT 0');
    const up = db.prepare('SELECT property_id FROM estate_yard_media_uploads WHERE id=?').get(mediaId);
    if (!up) fail(404, 'upload_not_found');
    db.prepare('UPDATE estate_yard_media_uploads SET settlement_moderated=? WHERE id=?').run(hidden ? 1 : 0, mediaId);
    refreshMedia(up.property_id);
    return { ok: true, mediaId, propertyId: up.property_id, moderated: !!hidden };
  }
  function propertyOfYardMediaItem(itemId) {
    if (typeof itemId !== 'string' || !hasTable('estate_yard_media')) return null;
    return db.prepare('SELECT property_id FROM estate_yard_media WHERE id=?').get(itemId)?.property_id || null;
  }

  return {
    setGraphic, listGraphics, refreshMedia, moderateUpload, propertyOfYardMediaItem,
    publicGet, world, catalog, place, placePrefab, move, delete: remove, clear,
    undo: (a, b) => step(a, b, 'undo'), redo: (a, b) => step(a, b, 'redo'),
    _zoneLayout: zoneLayout, _placementProblem: placementProblem
  };
}

// ---------------------------------------------------------------- HTTP

const ROUTES = new Set([
  '/api/estates/settlement', '/api/estates/settlement/world', '/api/estates/settlement/catalog',
  '/api/estates/settlement/place', '/api/estates/settlement/place-prefab', '/api/estates/settlement/move',
  '/api/estates/settlement/delete', '/api/estates/settlement/clear', '/api/estates/settlement/undo', '/api/estates/settlement/redo',
  '/api/estates/settlement/graphic', '/api/estates/settlement/graphics', '/api/estates/settlement/moderate-upload'
]);
const isSettlementRoute = pathname => ROUTES.has(pathname);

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

async function handleSettlementRequest({ service, req, url, ip, account, gate, adminOk = false }) {
  const p = url.pathname, m = req.method;
  try {
    if (p === '/api/estates/settlement' || p === '/api/estates/settlement/world' || p === '/api/estates/settlement/catalog') {
      if (m !== 'GET') fail(405, 'method_not_allowed');
      if (gate && gate('estate-settlement-read:' + ip, 240, 60e3)) fail(429, 'slow_down');
      if (p.endsWith('/world')) return { status: 200, body: service.world() };
      if (p.endsWith('/catalog')) return { status: 200, body: service.catalog() };
      return { status: 200, body: service.publicGet(url.searchParams) };
    }
    if (p === '/api/estates/settlement/graphics') {
      if (m !== 'GET') fail(405, 'method_not_allowed');
      if (!account) fail(401, 'sign_in_required');
      if (gate && gate('estate-settlement-read:' + ip, 240, 60e3)) fail(429, 'slow_down');
      return { status: 200, body: service.listGraphics(account, url.searchParams) };
    }
    if (p === '/api/estates/settlement/moderate-upload') {
      // admin: signed-in allowlisted wallet + x-admin-token (verified by the caller), same gate as YardMedia moderation
      if (m !== 'POST') fail(405, 'method_not_allowed');
      if (!adminOk) fail(403, 'admin_required');
      const body = await readJson(req);
      if (body.action !== 'hide' && body.action !== 'unhide') fail(400, 'invalid_action');
      return { status: 200, body: service.moderateUpload(body.mediaId ?? body.id, body.action === 'hide') };
    }
    if (m !== 'POST') fail(405, 'method_not_allowed');
    if (!account) fail(401, 'sign_in_required');
    if (gate && gate('estate-settlement-write:' + account, 240, 60e3)) fail(429, 'slow_down');
    const body = await readJson(req);
    if (p.endsWith('/place')) return { status: 200, body: service.place(account, body) };
    if (p.endsWith('/place-prefab')) return { status: 200, body: service.placePrefab(account, body) };
    if (p.endsWith('/move')) return { status: 200, body: service.move(account, body) };
    if (p.endsWith('/delete')) return { status: 200, body: service.delete(account, body) };
    if (p.endsWith('/clear')) return { status: 200, body: service.clear(account, body) };
    if (p.endsWith('/graphic')) return { status: 200, body: service.setGraphic(account, body) };
    if (p.endsWith('/undo')) return { status: 200, body: service.undo(account, body) };
    if (p.endsWith('/redo')) return { status: 200, body: service.redo(account, body) };
    fail(404, 'not_found');
  } catch (e) {
    if (e instanceof SettlementError) return { status: e.status, body: { ok: false, error: e.code, ...(e.extra || {}) } };
    console.error('[estate-settlement]', e && e.message);
    return { status: 500, body: { ok: false, error: 'estate_settlement_unavailable' } };
  }
}

module.exports = { createEstateSettlementBuilder, handleSettlementRequest, isSettlementRoute, LIMITS, ZONES, SettlementError, PIECES, PREFABS, BILLBOARD_PIECES };
