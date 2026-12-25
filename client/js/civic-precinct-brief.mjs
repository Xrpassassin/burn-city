// Original BURN City civic information sign. Presentation only: accepts the
// *server-authoritative* civic snapshot from the room adapter.
// Never derives activity from token prices, AMM data, local NPCs, a player pose,
// the current camera, a timer-based simulation or a client's reported incidents.
// The one existing Precinct 1 sign is a bulletin about the civic plaza, not a
// claim about a precinct's staff, any shop's opening hours, or a token district.
export const CIVIC_BRIEF_SCOPE = Object.freeze({ room: 'xrpl', district: 'civic-plaza' });
export const CIVIC_BRIEF_TTL = 15_000;
const unknown = Object.freeze({
  known: false, line: 'PLAZA · STATUS UNAVAILABLE', colour: '#d0d7dc',
});
const table = Object.freeze({
  calm: Object.freeze({ known: true, line: 'PLAZA · CALM', colour: '#a9ddc5' }),
  stirred: Object.freeze({ known: true, line: 'PLAZA · UNEASY', colour: '#ffd690' }),
  busy: Object.freeze({ known: true, line: 'PLAZA · TENSE', colour: '#b7dbfc' }),
});
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const safeClock = n => Number.isSafeInteger(n) && n >= 0;
// Public projection from the real server reducer. The room is not a claim
// inside the JSON: it comes from the current socket lifecycle. Require exactly
// one scoped row to avoid treating malformed duplicate districts as reliable.
export function civicBriefRow(room, snapshot) {
  if (room !== CIVIC_BRIEF_SCOPE.room || snapshot?.version !== 1 ||
      !safeClock(snapshot.lastSeq) || !safeClock(snapshot.revision) ||
      !safeClock(snapshot.updatedAt) || !Array.isArray(snapshot.districts) ||
      snapshot.districts.length > 8) return null;
  const rows = snapshot.districts.filter(r => r?.id === CIVIC_BRIEF_SCOPE.district);
  if (rows.length !== 1) return null;
  const row = rows[0];
  if (!safeClock(row.strain) || row.strain > 100 ||
      typeof row.condition !== 'string' || !own(table, row.condition)) return null;
  return { revision: snapshot.revision, condition: row.condition };
}

// Deliberately conservative. A lower revision or same revision with different
// content cannot rewind the sign or renew the stale value. A heartbeat may
// renew an identical revision and condition. Disconnect clears authority
// immediately. The receipt clock is injected (e.g. performance.now rounded)
// so browser/server wall-clock skew cannot present dubious state.
export function makeCivicBrief({ onVisualChange = () => {} } = {}) {
  let accepted = null, receivedAt = -1, observedAt = -1, visible = unknown;
  function refresh(now) {
    if (!safeClock(now) || now < observedAt) return visible;
    observedAt = now;
    const next = accepted && now - receivedAt < CIVIC_BRIEF_TTL
      ? table[accepted.condition] : unknown;
    if (next !== visible) { visible = next; onVisualChange(visible); }
    return visible;
  }
  function ingest(room, snapshot, now) {
    if (!safeClock(now) || now < observedAt) return false;
    const row = civicBriefRow(room, snapshot);
    if (!row || (accepted && (row.revision < accepted.revision ||
        (row.revision === accepted.revision && row.condition !== accepted.condition)))) {
      refresh(now); return false;
    }
    accepted = { revision: row.revision, condition: row.condition };
    receivedAt = now; refresh(now); return true;
  }
  function invalidate() {
    receivedAt = -Infinity;
    if (visible !== unknown) { visible = unknown; onVisualChange(visible); }
  }
  function clear() {
    accepted = null; receivedAt = -1; observedAt = -1;
    if (visible !== unknown) { visible = unknown; onVisualChange(visible); }
  }
  return Object.freeze({ ingest, read: refresh, invalidate, clear });
}

// Paint just the subline of the actual 512x128 precinct sign slot, not the
// title (BURN CITY POLICE), border, neighboring atlas slots or any other sign.
// Reuse the current shared CanvasTexture and existing mesh. The integration
// calls this only from onVisualChange; no extra per-frame draw or texture.
export const CIVIC_SIGN_ORIGIN = Object.freeze({ x: 512, y: 1428 });
// Closing the preview restores the original subline, not an invented calm state.
export const CIVIC_SIGN_DEFAULT = Object.freeze({
  known: false, line: 'PRECINCT 1', colour: '#ffffffcc',
});
// Cache the small opaque bulletin tiles, not the 2048² atlas. Canvas2D can
// migrate between accelerated and software backing after repeated reads
// (including accessibility or tooling reads). Rasterize each state once in a
// dedicated software canvas, then copy exact bytes to ensure calm→uneasy→calm
// restores the same pixels without rerasterizing font edges or neighboring signs.
const TILE_W = 488, TILE_H = 35;
const tileCache = new WeakMap();
function bulletinTile(ctx, view) {
  let tiles = tileCache.get(ctx);
  if (!tiles) { tiles = new Map(); tileCache.set(ctx, tiles); }
  if (tiles.has(view)) return tiles.get(view);
  const canvas = ctx.canvas.ownerDocument.createElement('canvas');
  canvas.width = TILE_W; canvas.height = TILE_H;
  const g = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = '#0a1020'; g.fillRect(0, 0, TILE_W, TILE_H);
  g.fillStyle = view.colour;
  g.font = view === CIVIC_SIGN_DEFAULT ? '600 22px system-ui,sans-serif' : '600 20px system-ui,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowBlur = 0;
  if (view === CIVIC_SIGN_DEFAULT) g.fillText(view.line, 244, 19.4);
  else g.fillText(view.line, 244, 19, 478);
  const pixels = g.getImageData(0, 0, TILE_W, TILE_H);
  tiles.set(view, pixels);
  return pixels;
}
export function paintCivicPrecinctSubline(ctx, view, slot = CIVIC_SIGN_ORIGIN) {
  const {x, y} = slot || {};
  if (!ctx?.canvas?.ownerDocument || typeof ctx.putImageData !== 'function' ||
      x !== CIVIC_SIGN_ORIGIN.x || y !== CIVIC_SIGN_ORIGIN.y ||
      (view !== unknown && view !== CIVIC_SIGN_DEFAULT && !Object.values(table).includes(view))) return false;
  const pixels = bulletinTile(ctx, view);
  if (!pixels) return false;
  // putImageData deliberately ignores the destination's antialiasing, transform,
  // global alpha and blend state; the entire tile is opaque and integer aligned.
  ctx.putImageData(pixels, x + 12, y + 83);
  return true;
}
