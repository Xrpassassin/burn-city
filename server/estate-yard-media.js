'use strict';
// Estates Phase 3B: owner-placed yard media (art canvases, TV-like displays, 6-face textured cubes).
//
// Standalone module (no dependency on server/estate-shared-yard.js). Items are keyed by property_id, so they are
// preserved across transfers/sales; every write checks the CURRENT owner in estate_property_ownership.
// Tables are created lazily on the first write; reads never create or modify anything.
//
// Routes (wired additively in server/server.js, all before the bearer-only /api/estates/ catch-all):
//   GET  /api/estates/yard-media                 public, no wallet. ?propertyId=... or bounded list.
//   GET  /api/estates/yard-media/image?id=...    public; serves an owner-uploaded, magic-byte verified image.
//   POST /api/estates/yard-media/upsert          owner only
//   POST /api/estates/yard-media/delete          owner only
//   POST /api/estates/yard-media/clear           owner only
//   POST /api/estates/yard-media/undo            owner only (undo stack is per lot, so a new owner can undo too)
//   POST /api/estates/yard-media/upload          owner only; raw PNG/JPEG/WebP body (max 512 KB, max 1024x1024)
//   POST /api/estates/yard-media/report          public visitors; rate-limited + deduplicated
//   GET  /api/estates/yard-media/moderation      admin: signed-in allowlisted wallet + x-admin-token
//   POST /api/estates/yard-media/moderate        admin: hide | unhide | remove

const crypto = require('crypto');

const KINDS = new Set(['canvas', 'tv_display', 'textured_cube']);
const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
const FRAME_STYLES = new Set(['plain', 'wood', 'metal', 'gold', 'neon', 'black', 'white']);
const REPORT_REASONS = new Set(['offensive', 'sexual', 'violence', 'hate', 'spam', 'copyright', 'other']);
const MODERATION_ACTIONS = new Set(['hide', 'unhide', 'remove']);

const LIMITS = Object.freeze({
  maxItemsPerLot: 12,
  maxUrlLength: 512,
  maxTitleLength: 80,
  maxNoteLength: 300,
  maxReasonLength: 200,
  // Lot-local metres. Island lots are 20 x 18 m (LOT_SIZE in client/js/estates-island-scene.mjs); yards reach up to 6 m past
  // the lot footprint (REACH in client/js/estates-yard-grid.mjs), so the allowed envelope is the lot plus that reach.
  x: [-16, 16],
  z: [-15, 15],
  y: [0, 12],
  rotation: [-Math.PI * 2, Math.PI * 2],
  scale: [0.25, 4],
  maxUploadBytes: 512 * 1024,
  maxUploadDimension: 1024,
  maxUploadsPerLot: 24,
  maxJsonBodyBytes: 8000,
  historyDepth: 25,
  listLots: 200,
  reportsPerWindow: 5,
  reportWindowMs: 10 * 60e3,
  });

const PROPERTY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ITEM_ID_RE = /^ym_[a-f0-9]{16}$/;
const UPLOAD_ID_RE = /^yu_[a-f0-9]{20}$/;
const UPLOAD_REF_RE = /^upload:(yu_[a-f0-9]{20})$/;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif)$/i;
const CLASSIC_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
// Control chars, DEL/C1, bidi overrides/isolates, zero-width and BOM.
const UNSAFE_TEXT_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

class YardMediaError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || null; }
}
const fail = (status, code, extra) => { throw new YardMediaError(status, code, extra); };

// ---------------------------------------------------------------- text / URL validation

function plainText(value, { max, field, required = false, allowEmpty = true }) {
  if (value == null) { if (required) fail(400, 'invalid_' + field); return ''; }
  if (typeof value !== 'string') fail(400, 'invalid_' + field);
  const s = value.trim();
  if (!allowEmpty && !s) fail(400, 'invalid_' + field);
  if (s.length > max) fail(400, field + '_too_long');
  if (/[<>]/.test(s) || UNSAFE_TEXT_RE.test(s)) fail(400, 'invalid_' + field);
  return s;
}

function isPrivateIpv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

function isUnsafeHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/\.(local|internal|lan|home|intranet|corp)$/.test(h)) return true;
  if (!h.includes('.') && !h.startsWith('[')) return true;           // bare hostnames are not public
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true;      // decimal/hex IP forms
  if (isPrivateIpv4(h)) return true;
  if (h.startsWith('[')) {                                            // IPv6 literal
    const v6 = h.slice(1, -1);
    if (v6 === '::1' || v6 === '::' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6)) return true;
    const mapped = /(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
    if (mapped && isPrivateIpv4(mapped[1])) return true;
    if (/^::ffff:[0-9a-f]+:[0-9a-f]+$/.test(v6)) return true;         // hex-form mapped IPv4: reject conservatively
    return false;
  }
  return false;
}

// Strict https image URL check. Returns the normalized URL string or throws a 400.
function validateImageUrl(value, field = 'image_url') {
  if (typeof value !== 'string') fail(400, 'invalid_' + field);
  const raw = value.trim();
  if (!raw || raw.length > LIMITS.maxUrlLength) fail(400, 'invalid_' + field);
  if (UNSAFE_TEXT_RE.test(raw) || /\s/.test(raw) || raw.includes('\\')) fail(400, 'invalid_' + field);
  if (!/^https:\/\//i.test(raw)) fail(400, 'invalid_' + field);
  let u;
  try { u = new URL(raw); } catch { fail(400, 'invalid_' + field); }
  if (u.protocol !== 'https:') fail(400, 'invalid_' + field);
  if (u.username || u.password || raw.slice(8).split(/[/?#]/)[0].includes('@')) fail(400, 'invalid_' + field);
  if (u.port && u.port !== '443') fail(400, 'invalid_' + field);
  if (isUnsafeHost(u.hostname)) fail(400, 'invalid_' + field);
  let pathname;
  try { pathname = decodeURIComponent(u.pathname); } catch { fail(400, 'invalid_' + field); }
  if (UNSAFE_TEXT_RE.test(pathname) || pathname.includes('\\')) fail(400, 'invalid_' + field);
  if (!IMAGE_EXT_RE.test(pathname)) fail(400, 'invalid_' + field);
  return u.href;
}

function isUploadRef(v) { return typeof v === 'string' && UPLOAD_REF_RE.test(v); }

function validPropertyId(v) { return typeof v === 'string' && PROPERTY_ID_RE.test(v); }

// ---------------------------------------------------------------- binary image inspection

function inspectImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;
  // PNG
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) {
    if (buf.readUInt32BE(8) !== 13 || buf.toString('latin1', 12, 16) !== 'IHDR') return null;
    return { mime: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      let marker = buf[i + 1];
      while (marker === 0xff && i + 2 < buf.length) { i++; marker = buf[i + 1]; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (marker === 0xd9 || marker === 0xda) return null;          // no SOF before scan data
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) return null;
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        if (i + 9 >= buf.length) return null;
        return { mime: 'image/jpeg', width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
    return null;
  }
  // WebP
  if (buf.length >= 30 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const chunk = buf.toString('latin1', 12, 16);
    if (chunk === 'VP8X') return { mime: 'image/webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (chunk === 'VP8L') {
      if (buf[20] !== 0x2f) return null;
      const bits = buf.readUInt32LE(21);
      return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ') {
      if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
      return { mime: 'image/webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    return null;
  }
  return null;
}

function verifyUpload(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) fail(400, 'empty_upload');
  if (buf.length > LIMITS.maxUploadBytes) fail(413, 'upload_too_large');
  const info = inspectImage(buf);
  if (!info) fail(415, 'unsupported_image');
  if (!(info.width > 0 && info.height > 0)) fail(415, 'unsupported_image');
  if (info.width > LIMITS.maxUploadDimension || info.height > LIMITS.maxUploadDimension) fail(400, 'image_dimensions_too_large', { width: info.width, height: info.height });
  return info;
}

// ---------------------------------------------------------------- numbers

function num(value, fallback, range, field) {
  if (value == null || value === '') return fallback;
  const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
  if (!Number.isFinite(n)) fail(400, 'invalid_' + field);
  if (n < range[0] || n > range[1]) fail(400, field + '_out_of_bounds', { min: range[0], max: range[1] });
  return Math.round(n * 1000) / 1000;
}

// ---------------------------------------------------------------- store

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS estate_yard_media (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('canvas','tv_display','textured_cube')), title TEXT NOT NULL DEFAULT '', image_url TEXT, faces_json TEXT, x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0, z REAL NOT NULL DEFAULT 0, rot_x REAL NOT NULL DEFAULT 0, rot_y REAL NOT NULL DEFAULT 0, rot_z REAL NOT NULL DEFAULT 0, scale REAL NOT NULL DEFAULT 1, frame_style TEXT NOT NULL DEFAULT 'plain', status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','hidden','removed')), moderation_reason TEXT, moderated_by TEXT, moderated_at INTEGER, moderation_state TEXT, created_by TEXT NOT NULL, updated_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS estate_yard_media_property_idx ON estate_yard_media(property_id, status)',
  'CREATE TABLE IF NOT EXISTS estate_yard_media_history (seq INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, action TEXT NOT NULL, actor TEXT NOT NULL, snapshot_json TEXT NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS estate_yard_media_history_property_idx ON estate_yard_media_history(property_id, seq)',
  'CREATE TABLE IF NOT EXISTS estate_yard_media_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL, property_id TEXT NOT NULL, reporter_key TEXT NOT NULL, reason TEXT NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT \'open\', created_at INTEGER NOT NULL, UNIQUE(item_id, reporter_key))',
  'CREATE INDEX IF NOT EXISTS estate_yard_media_reports_reporter_idx ON estate_yard_media_reports(reporter_key, created_at)',
  'CREATE TABLE IF NOT EXISTS estate_yard_media_uploads (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, uploaded_by TEXT NOT NULL, mime TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, size INTEGER NOT NULL, bytes BLOB NOT NULL, created_at INTEGER NOT NULL)'
];

function createEstateYardMedia({ db, now = () => Date.now(), adminAccounts = new Set(), adminTokenConfigured = () => false } = {}) {
  if (!db) throw new TypeError('db is required');
  let schemaReady = false;

  const hasTable = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const hasOwnership = () => hasTable('estate_property_ownership');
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
    if (!hasOwnership()) return null;
    const row = db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(propertyId);
    return row ? row.acct : null;
  };
  function requireOwner(propertyId, account) {
    if (!account) fail(401, 'sign_in_required');
    if (!validPropertyId(propertyId)) fail(400, 'invalid_property_id');
    const owner = ownerOf(propertyId);
    if (!owner) fail(404, 'property_not_owned');
    if (owner !== account) fail(403, 'not_owner');
    return owner;
  }

  const rowsFor = propertyId => hasTable('estate_yard_media')
    ? db.prepare('SELECT * FROM estate_yard_media WHERE property_id=? ORDER BY created_at, id').all(propertyId) : [];

  function publicImage(ref) {
    if (ref == null) return null;
    if (isUploadRef(ref)) {
      const id = UPLOAD_REF_RE.exec(ref)[1];
      if (!hasTable('estate_yard_media_uploads') || !db.prepare('SELECT 1 FROM estate_yard_media_uploads WHERE id=?').get(id)) return null;
      return '/api/estates/yard-media/image?id=' + id;
    }
    try { return validateImageUrl(ref); } catch { return null; }   // defense in depth: never serve a stored URL that no longer validates
  }

  function publicItem(row) {
    const base = {
      id: row.id, propertyId: row.property_id, kind: KINDS.has(row.kind) ? row.kind : 'canvas',
      x: row.x, y: row.y, z: row.z, rotX: row.rot_x, rotY: row.rot_y, rotZ: row.rot_z,
      scale: row.scale >= LIMITS.scale[0] && row.scale <= LIMITS.scale[1] ? row.scale : 1,
      frameStyle: FRAME_STYLES.has(row.frame_style) ? row.frame_style : 'plain',
      updatedAt: row.updated_at
    };
    if (row.status === 'hidden') return { ...base, title: '', imageUrl: null, faces: {}, moderated: true, status: 'hidden' };
    let faces = {};
    if (row.kind === 'textured_cube' && row.faces_json) {
      try {
        const parsed = JSON.parse(row.faces_json);
        for (const f of FACES) if (parsed && typeof parsed[f] === 'string') { const img = publicImage(parsed[f]); if (img) faces[f] = img; }
      } catch {}
    }
    const title = typeof row.title === 'string' && !/[<>]/.test(row.title) && !UNSAFE_TEXT_RE.test(row.title) ? row.title.slice(0, LIMITS.maxTitleLength) : '';
    return { ...base, title, imageUrl: row.kind === 'textured_cube' ? null : publicImage(row.image_url), faces, moderated: false, status: 'active' };
  }

  function lotView(propertyId) {
    const rows = rowsFor(propertyId).filter(r => r.status !== 'removed');
    const items = rows.map(publicItem);
    let undoDepth = 0;
    if (hasTable('estate_yard_media_history')) undoDepth = db.prepare('SELECT COUNT(*) AS n FROM estate_yard_media_history WHERE property_id=?').get(propertyId).n;
    return {
      ok: true, propertyId, owner: ownerOf(propertyId), items,
      limits: { maxItemsPerLot: LIMITS.maxItemsPerLot, bounds: { x: LIMITS.x, y: LIMITS.y, z: LIMITS.z, rotation: LIMITS.rotation, scale: LIMITS.scale }, kinds: [...KINDS], faces: FACES, frameStyles: [...FRAME_STYLES] },
      undoDepth
    };
  }

  function publicGet(query) {
    const propertyId = query.get('propertyId');
    if (propertyId != null && propertyId !== '') {
      if (!validPropertyId(propertyId)) fail(400, 'invalid_property_id');
      return lotView(propertyId);
    }
    if (!hasTable('estate_yard_media')) return { ok: true, lots: [] };
    const ids = db.prepare("SELECT DISTINCT property_id FROM estate_yard_media WHERE status<>'removed' ORDER BY property_id LIMIT ?").all(LIMITS.listLots).map(r => r.property_id);
    return { ok: true, lots: ids.map(id => { const v = lotView(id); return { propertyId: id, items: v.items }; }) };
  }

  function getImage(query) {
    const id = String(query.get('id') || '');
    if (!UPLOAD_ID_RE.test(id) || !hasTable('estate_yard_media_uploads')) fail(404, 'not_found');
    const row = db.prepare('SELECT mime, bytes FROM estate_yard_media_uploads WHERE id=?').get(id);
    if (!row) fail(404, 'not_found');
    return { mime: row.mime, bytes: Buffer.from(row.bytes) };
  }

  // Validate an image reference for storage: https URL or upload:<id> belonging to this lot.
  function storedImage(value, propertyId, field) {
    if (isUploadRef(value)) {
      const id = UPLOAD_REF_RE.exec(value)[1];
      const up = hasTable('estate_yard_media_uploads') && db.prepare('SELECT property_id FROM estate_yard_media_uploads WHERE id=?').get(id);
      if (!up || up.property_id !== propertyId) fail(400, 'unknown_upload');
      return value;
    }
    return validateImageUrl(value, field);
  }

  function snapshot(propertyId, action, actor) {
    const rows = hasTable('estate_yard_media') ? db.prepare('SELECT * FROM estate_yard_media WHERE property_id=?').all(propertyId) : [];
    db.prepare('INSERT INTO estate_yard_media_history (property_id, action, actor, snapshot_json, created_at) VALUES (?,?,?,?,?)')
      .run(propertyId, action, actor, JSON.stringify(rows), now());
    db.prepare('DELETE FROM estate_yard_media_history WHERE property_id=? AND seq NOT IN (SELECT seq FROM estate_yard_media_history WHERE property_id=? ORDER BY seq DESC LIMIT ?)')
      .run(propertyId, propertyId, LIMITS.historyDepth);
  }

  function normalizeItemInput(body, propertyId, existing) {
    const kind = body.kind != null ? body.kind : existing?.kind;
    if (!KINDS.has(kind)) fail(400, 'invalid_kind');
    const pick = (k, snake) => (body[k] !== undefined ? body[k] : (body[snake] !== undefined ? body[snake] : undefined));
    const prev = existing || {};
    const out = { kind };
    out.title = body.title !== undefined ? plainText(body.title, { max: LIMITS.maxTitleLength, field: 'title' }) : (prev.title || '');
    const frame = body.frameStyle !== undefined ? body.frameStyle : (body.frame_style !== undefined ? body.frame_style : prev.frame_style);
    out.frame_style = frame == null ? 'plain' : frame;
    if (!FRAME_STYLES.has(out.frame_style)) fail(400, 'invalid_frame_style');
    for (const [k, range, dflt] of [['x', LIMITS.x, 0], ['y', LIMITS.y, 0], ['z', LIMITS.z, 0], ['rot_x', LIMITS.rotation, 0], ['rot_y', LIMITS.rotation, 0], ['rot_z', LIMITS.rotation, 0], ['scale', LIMITS.scale, 1]]) {
      const camel = k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
      const v = pick(camel, k);
      out[k] = v !== undefined ? num(v, dflt, range, k) : (prev[k] != null ? prev[k] : dflt);
    }
    if (kind === 'textured_cube') {
      let faces = {};
      if (body.faces !== undefined) {
        if (!body.faces || typeof body.faces !== 'object' || Array.isArray(body.faces)) fail(400, 'invalid_faces');
        for (const key of Object.keys(body.faces)) if (!FACES.includes(key)) fail(400, 'invalid_face_name');
        for (const f of FACES) {
          const v = body.faces[f];
          if (v == null || v === '') continue;
          faces[f] = storedImage(v, propertyId, 'face_' + f);
        }
      } else if (prev.kind === 'textured_cube' && prev.faces_json) {
        try { faces = JSON.parse(prev.faces_json) || {}; } catch { faces = {}; }
      }
      if (!Object.keys(faces).length) fail(400, 'faces_required');
      out.faces_json = JSON.stringify(faces);
      out.image_url = null;
    } else {
      const img = body.imageUrl !== undefined ? body.imageUrl : (body.image_url !== undefined ? body.image_url : (prev.kind !== 'textured_cube' ? prev.image_url : undefined));
      if (img == null || img === '') fail(400, 'image_url_required');
      out.image_url = storedImage(img, propertyId, 'image_url');
      out.faces_json = null;
    }
    return out;
  }

  function upsert(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    ensureSchema();
    return tx(() => {
      const id = body.id;
      let existing = null;
      if (id != null && id !== '') {
        if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) fail(400, 'invalid_item_id');
        existing = db.prepare('SELECT * FROM estate_yard_media WHERE id=? AND property_id=?').get(id, propertyId);
        if (!existing || existing.status === 'removed') fail(404, 'item_not_found');
      } else {
        const n = db.prepare("SELECT COUNT(*) AS n FROM estate_yard_media WHERE property_id=? AND status<>'removed'").get(propertyId).n;
        if (n >= LIMITS.maxItemsPerLot) fail(409, 'lot_item_limit_reached', { maxItemsPerLot: LIMITS.maxItemsPerLot });
      }
      const item = normalizeItemInput(body, propertyId, existing);
      snapshot(propertyId, existing ? 'update' : 'create', account);
      const t = now();
      let itemId = id;
      if (existing) {
        db.prepare('UPDATE estate_yard_media SET kind=?, title=?, image_url=?, faces_json=?, x=?, y=?, z=?, rot_x=?, rot_y=?, rot_z=?, scale=?, frame_style=?, updated_by=?, updated_at=? WHERE id=?')
          .run(item.kind, item.title, item.image_url, item.faces_json, item.x, item.y, item.z, item.rot_x, item.rot_y, item.rot_z, item.scale, item.frame_style, account, t, id);
      } else {
        itemId = 'ym_' + crypto.randomBytes(8).toString('hex');
        db.prepare('INSERT INTO estate_yard_media (id, property_id, kind, title, image_url, faces_json, x, y, z, rot_x, rot_y, rot_z, scale, frame_style, status, created_by, updated_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,\'active\',?,?,?,?)')
          .run(itemId, propertyId, item.kind, item.title, item.image_url, item.faces_json, item.x, item.y, item.z, item.rot_x, item.rot_y, item.rot_z, item.scale, item.frame_style, account, account, t, t);
      }
      return { ...lotView(propertyId), itemId, action: existing ? 'updated' : 'created' };
    });
  }

  function remove(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    const id = body.id ?? body.itemId;
    if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) fail(400, 'invalid_item_id');
    ensureSchema();
    return tx(() => {
      const row = db.prepare("SELECT * FROM estate_yard_media WHERE id=? AND property_id=? AND status<>'removed'").get(id, propertyId);
      if (!row) fail(404, 'item_not_found');
      snapshot(propertyId, 'delete', account);
      db.prepare("UPDATE estate_yard_media SET status='removed', updated_by=?, updated_at=? WHERE id=?").run(account, now(), id);
      return { ...lotView(propertyId), itemId: id, action: 'deleted' };
    });
  }

  function clear(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    ensureSchema();
    return tx(() => {
      const n = db.prepare("SELECT COUNT(*) AS n FROM estate_yard_media WHERE property_id=? AND status<>'removed'").get(propertyId).n;
      if (!n) return { ...lotView(propertyId), action: 'nothing_to_clear' };
      snapshot(propertyId, 'clear', account);
      db.prepare("UPDATE estate_yard_media SET status='removed', updated_by=?, updated_at=? WHERE property_id=? AND status<>'removed'").run(account, now(), propertyId);
      return { ...lotView(propertyId), action: 'cleared', cleared: n };
    });
  }

  function undo(account, body) {
    const propertyId = body.propertyId ?? body.property_id;
    requireOwner(propertyId, account);
    ensureSchema();
    return tx(() => {
      const h = db.prepare('SELECT * FROM estate_yard_media_history WHERE property_id=? ORDER BY seq DESC LIMIT 1').get(propertyId);
      if (!h) fail(409, 'nothing_to_undo');
      let rows = [];
      try { rows = JSON.parse(h.snapshot_json); } catch { rows = []; }
      // Moderation is sticky across owner undo: an item an admin hid/removed stays hidden/removed.
      // moderation_state is the admin's decision ('hidden' | 'removed' | NULL); owner clears/deletes never change it.
      const moderated = new Map(db.prepare('SELECT * FROM estate_yard_media WHERE property_id=? AND moderation_state IS NOT NULL').all(propertyId).map(r => [r.id, r]));
      db.prepare('DELETE FROM estate_yard_media WHERE property_id=?').run(propertyId);
      const ins = db.prepare('INSERT INTO estate_yard_media (id, property_id, kind, title, image_url, faces_json, x, y, z, rot_x, rot_y, rot_z, scale, frame_style, status, moderation_reason, moderated_by, moderated_at, created_by, updated_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
      const setState = db.prepare('UPDATE estate_yard_media SET moderation_state=? WHERE id=?');
      const restored = new Set();
      for (const r of rows) {
        const mod = moderated.get(r.id);
        const state = mod ? mod.moderation_state : (r.moderation_state || null);
        const status = state === 'hidden' || state === 'removed' ? state : (r.status === 'hidden' ? 'active' : r.status);
        ins.run(r.id, r.property_id, r.kind, r.title, r.image_url, r.faces_json, r.x, r.y, r.z, r.rot_x, r.rot_y, r.rot_z, r.scale, r.frame_style, status, state ? (mod ? mod.moderation_reason : r.moderation_reason) : null, state ? (mod ? mod.moderated_by : r.moderated_by) : null, state ? (mod ? mod.moderated_at : r.moderated_at) : null, r.created_by, r.updated_by, r.created_at, r.updated_at);
        setState.run(state, r.id);
        restored.add(r.id);
      }
      // Admin-moderated items created after the snapshot are kept in their moderated state.
      for (const [id, mod] of moderated) {
        if (restored.has(id)) continue;
        ins.run(mod.id, mod.property_id, mod.kind, mod.title, mod.image_url, mod.faces_json, mod.x, mod.y, mod.z, mod.rot_x, mod.rot_y, mod.rot_z, mod.scale, mod.frame_style, mod.moderation_state === 'removed' ? 'removed' : mod.status, mod.moderation_reason, mod.moderated_by, mod.moderated_at, mod.created_by, mod.updated_by, mod.created_at, mod.updated_at);
        setState.run(mod.moderation_state, id);
      }
      db.prepare('DELETE FROM estate_yard_media_history WHERE seq=?').run(h.seq);
      return { ...lotView(propertyId), action: 'undone', undoneAction: h.action };
    });
  }

  function upload(account, propertyId, buf) {
    requireOwner(propertyId, account);
    const info = verifyUpload(buf);
    ensureSchema();
    return tx(() => {
      const n = db.prepare('SELECT COUNT(*) AS n FROM estate_yard_media_uploads WHERE property_id=?').get(propertyId).n;
      if (n >= LIMITS.maxUploadsPerLot) fail(409, 'lot_upload_limit_reached');
      const id = 'yu_' + crypto.randomBytes(10).toString('hex');
      db.prepare('INSERT INTO estate_yard_media_uploads (id, property_id, uploaded_by, mime, width, height, size, bytes, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, propertyId, account, info.mime, info.width, info.height, buf.length, buf, now());
      return { ok: true, uploadId: id, ref: 'upload:' + id, url: '/api/estates/yard-media/image?id=' + id, mime: info.mime, width: info.width, height: info.height, size: buf.length };
    });
  }

  function reporterKey(ip, reporter) {
    return crypto.createHash('sha256').update('yard-media-report|' + String(ip || '') + '|' + String(reporter || '')).digest('hex').slice(0, 32);
  }

  function report(body, { ip, account } = {}) {
    const id = body.itemId ?? body.id;
    if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) fail(400, 'invalid_item_id');
    const reason = body.reason;
    if (typeof reason !== 'string' || !REPORT_REASONS.has(reason)) fail(400, 'invalid_reason', { reasons: [...REPORT_REASONS] });
    const note = plainText(body.note, { max: LIMITS.maxNoteLength, field: 'note' });
    const reporter = typeof body.reporter === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.reporter) ? body.reporter : '';
    if (!hasTable('estate_yard_media')) fail(404, 'item_not_found');
    const item = db.prepare("SELECT id, property_id, status FROM estate_yard_media WHERE id=?").get(id);
    if (!item || item.status === 'removed') fail(404, 'item_not_found');
    ensureSchema();
    const key = reporterKey(ip, account || reporter);
    const ipKey = reporterKey(ip, '');
    return tx(() => {
      const since = now() - LIMITS.reportWindowMs;
      const recent = db.prepare('SELECT COUNT(*) AS n FROM estate_yard_media_reports WHERE (reporter_key=? OR reporter_key=?) AND created_at>?').get(key, ipKey, since).n;
      const ipRecent = db.prepare('SELECT COUNT(*) AS n FROM estate_yard_media_reports r WHERE r.created_at>? AND r.reporter_key=?').get(since, ipKey).n;
      if (recent >= LIMITS.reportsPerWindow || ipRecent >= LIMITS.reportsPerWindow * 2) fail(429, 'slow_down');
      const dup = db.prepare('SELECT 1 FROM estate_yard_media_reports WHERE item_id=? AND (reporter_key=? OR reporter_key=?)').get(id, key, ipKey);
      if (dup) return { ok: true, duplicate: true, reported: true };
      db.prepare('INSERT INTO estate_yard_media_reports (item_id, property_id, reporter_key, reason, note, created_at) VALUES (?,?,?,?,?,?)').run(id, item.property_id, reporter ? key : ipKey, reason, note || null, now());
      if (reporter) db.prepare('INSERT OR IGNORE INTO estate_yard_media_reports (item_id, property_id, reporter_key, reason, note, created_at) VALUES (?,?,?,?,?,?)').run(id, item.property_id, ipKey, reason, null, now());
      return { ok: true, duplicate: false, reported: true };
    });
  }

  function requireAdmin({ account, adminTokenValid }) {
    if (!account) fail(401, 'sign_in_required');
    const configured = adminTokenConfigured() && adminAccounts instanceof Set && adminAccounts.size > 0;
    if (!configured || !adminTokenValid || !adminAccounts.has(account)) fail(403, 'forbidden');
  }

  function moderationQueue({ account, adminTokenValid }) {
    requireAdmin({ account, adminTokenValid });
    if (!hasTable('estate_yard_media_reports')) return { ok: true, items: [] };
    const rows = db.prepare("SELECT m.*, (SELECT COUNT(DISTINCT reporter_key) FROM estate_yard_media_reports r WHERE r.item_id=m.id) AS report_count, (SELECT GROUP_CONCAT(reason) FROM estate_yard_media_reports r WHERE r.item_id=m.id) AS reasons FROM estate_yard_media m WHERE EXISTS (SELECT 1 FROM estate_yard_media_reports r WHERE r.item_id=m.id) ORDER BY m.updated_at DESC LIMIT 500").all();
    return {
      ok: true,
      items: rows.map(r => ({
        id: r.id, propertyId: r.property_id, kind: r.kind, title: r.title, status: r.status,
        imageUrl: r.kind === 'textured_cube' ? null : publicImage(r.image_url),
        faces: (() => { try { return r.faces_json ? JSON.parse(r.faces_json) : {}; } catch { return {}; } })(),
        reportCount: r.report_count, reasons: String(r.reasons || '').split(',').filter(Boolean),
        moderationReason: r.moderation_reason, moderatedBy: r.moderated_by, moderatedAt: r.moderated_at
      }))
    };
  }

  function moderate({ account, adminTokenValid }, body) {
    requireAdmin({ account, adminTokenValid });
    const id = body.itemId ?? body.id;
    if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) fail(400, 'invalid_item_id');
    const action = body.action;
    if (!MODERATION_ACTIONS.has(action)) fail(400, 'invalid_action');
    const reason = plainText(body.reason, { max: LIMITS.maxReasonLength, field: 'reason' });
    if (!hasTable('estate_yard_media')) fail(404, 'item_not_found');
    ensureSchema();
    return tx(() => {
      const row = db.prepare('SELECT * FROM estate_yard_media WHERE id=?').get(id);
      if (!row) fail(404, 'item_not_found');
      if (row.status === 'removed' && action !== 'remove') fail(409, 'item_removed');
      const status = action === 'hide' ? 'hidden' : action === 'unhide' ? 'active' : 'removed';
      // Admin actions are deliberately NOT pushed to the owner undo stack, so an owner undo can never undo moderation.
      db.prepare('UPDATE estate_yard_media SET status=?, moderation_reason=?, moderated_by=?, moderated_at=?, moderation_state=? WHERE id=?').run(status, reason || null, account, now(), action === 'unhide' ? null : status, id);
      if (hasTable('estate_yard_media_reports')) db.prepare("UPDATE estate_yard_media_reports SET status=? WHERE item_id=?").run(action === 'unhide' ? 'dismissed' : 'actioned', id);
      return { ok: true, itemId: id, propertyId: row.property_id, action, status };
    });
  }

  return { publicGet, getImage, upsert, remove, clear, undo, upload, report, moderationQueue, moderate, lotView, ownerOf };
}

// ---------------------------------------------------------------- HTTP adapter

const ROUTES = new Set([
  '/api/estates/yard-media', '/api/estates/yard-media/image', '/api/estates/yard-media/upsert', '/api/estates/yard-media/delete',
  '/api/estates/yard-media/clear', '/api/estates/yard-media/undo', '/api/estates/yard-media/upload', '/api/estates/yard-media/report',
  '/api/estates/yard-media/moderation', '/api/estates/yard-media/moderate'
]);
const isYardMediaRoute = pathname => ROUTES.has(pathname);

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

// Returns { status, body } or { status, image: { mime, bytes } }.
async function handleYardMediaRequest({ service, req, url, ip, account, adminTokenValid, gate }) {
  const p = url.pathname, m = req.method;
  try {
    if (p === '/api/estates/yard-media') {
      if (m !== 'GET') fail(405, 'method_not_allowed');
      if (gate && gate('yard-media-read:' + ip, 120, 60e3)) fail(429, 'slow_down');
      return { status: 200, body: service.publicGet(url.searchParams) };
    }
    if (p === '/api/estates/yard-media/image') {
      if (m !== 'GET') fail(405, 'method_not_allowed');
      if (gate && gate('yard-media-image:' + ip, 240, 60e3)) fail(429, 'slow_down');
      return { status: 200, image: service.getImage(url.searchParams) };
    }
    if (p === '/api/estates/yard-media/report') {
      if (m !== 'POST') fail(405, 'method_not_allowed');
      if (gate && gate('yard-media-report-ip:' + ip, 10, LIMITS.reportWindowMs)) fail(429, 'slow_down');
      return { status: 200, body: service.report(await readJson(req), { ip, account }) };
    }
    if (p === '/api/estates/yard-media/moderation' || p === '/api/estates/yard-media/moderate') {
      const want = p.endsWith('/moderation') ? 'GET' : 'POST';
      if (m !== want) fail(405, 'method_not_allowed');
      const auth = { account, adminTokenValid: !!adminTokenValid };
      if (want === 'GET') return { status: 200, body: service.moderationQueue(auth) };
      return { status: 200, body: service.moderate(auth, await readJson(req)) };
    }
    // Owner writes.
    if (m !== 'POST') fail(405, 'method_not_allowed');
    if (!account) fail(401, 'sign_in_required');
    if (gate && gate('yard-media-write:' + account, 120, 60e3)) fail(429, 'slow_down');
    if (p === '/api/estates/yard-media/upload') {
      const buf = await readBody(req, LIMITS.maxUploadBytes);
      return { status: 200, body: service.upload(account, String(url.searchParams.get('propertyId') || ''), buf) };
    }
    const body = await readJson(req);
    if (p === '/api/estates/yard-media/upsert') return { status: 200, body: service.upsert(account, body) };
    if (p === '/api/estates/yard-media/delete') return { status: 200, body: service.remove(account, body) };
    if (p === '/api/estates/yard-media/clear') return { status: 200, body: service.clear(account, body) };
    if (p === '/api/estates/yard-media/undo') return { status: 200, body: service.undo(account, body) };
    fail(404, 'not_found');
  } catch (e) {
    if (e instanceof YardMediaError) return { status: e.status, body: { ok: false, error: e.code, ...(e.extra || {}) } };
    console.error('[yard-media]', e && e.message);
    return { status: 500, body: { ok: false, error: 'yard_media_unavailable' } };
  }
}

module.exports = {
  createEstateYardMedia, handleYardMediaRequest, isYardMediaRoute, validateImageUrl, inspectImage, verifyUpload,
  LIMITS, FACES, YardMediaError
};
