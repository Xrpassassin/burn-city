// Other players' looks over presence (Homefront Graveyard, Estates Island; server/player-look.js).
// Wire: look = { pm?: '<model wire id>', nft?: { c: '<collection key>', i: '<NFTokenID>' } }, omitted entirely for
// the reaper / Hover Mage base body, so a missing look (old server or old client) renders the default body.
// pm is allow-listed here too (unknown ids -> the default), and the NFT art is fetched once per token from
// GET /api/nft/look/<ID>, which only answers for a token someone is wearing right now (verified on the server).
// Extending it for the future 3D Firekeepers / 589 avatars: add the wire id to WIRE_MODELS (and the model to
// player-model-choice PLAYER_MODELS); the field shape stays the same.
import { DEFAULT_PLAYER_MODEL, modelToWire } from './player-model-choice.mjs';

import { WARDROBE } from './wardrobe-catalog.mjs';
import { getWardrobeModel } from './wardrobe-state.mjs';
export const WIRE_MODELS = Object.freeze({ m: 'hover-mage', g: 'gas-mask-guy', ...Object.fromEntries(WARDROBE.map(({ wire, id }) => [wire, id])) });
const NID = /^[0-9A-F]{64}$/;
const COLLECTIONS = new Set(['fk', '589', 'racc']);

// The local player's look query for a request/socket (always sent, so a switch back to the default is seen).
export const myPmWire = (search, storage) => modelToWire(getWardrobeModel(search, storage));

export function lookModel(look) {
  const w = look && typeof look === 'object' ? look.pm : null;
  return (typeof w === 'string' && Object.prototype.hasOwnProperty.call(WIRE_MODELS, w)) ? WIRE_MODELS[w] : DEFAULT_PLAYER_MODEL;
}
export function lookNftRef(look) {
  const r = look && typeof look === 'object' ? look.nft : null;
  if (!r || typeof r !== 'object') return null;
  const c = String(r.c || ''), i = String(r.i || '').toUpperCase();
  return COLLECTIONS.has(c) && NID.test(i) ? { c, i } : null;
}

// NFT art cache: token id -> { n (char or null), p (in-flight promise), t (fetched at) }
const cache = new Map();
const MISS_RETRY_MS = 60e3;
export function nftLookFor(look, srv = '', fetchImpl) {
  const ref = lookNftRef(look);
  if (!ref) return null;
  const now = Date.now();
  let e = cache.get(ref.i);
  if (e && (e.n || e.p || now - e.t < MISS_RETRY_MS)) return e.n || null;
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!f) return null;
  e = { n: e?.n || null, t: now, p: null };
  e.p = Promise.resolve().then(() => f(String(srv || '') + '/api/nft/look/' + ref.i, { cache: 'no-store', credentials: 'omit' }))
    .then(r => r && r.ok ? r.json() : null)
    .then(d => { const n = d && d.nft && String(d.nft.id || '').toUpperCase() === ref.i ? d.nft : null; e.n = n; e.t = Date.now(); e.p = null; if (n) cache.set(ref.i, e); return n; })
    .catch(() => { e.p = null; e.t = Date.now(); return null; });
  cache.set(ref.i, e);
  return null;
}
// Resolves when the art for this look is known (tests, and callers that want to redraw once it arrives).
export function nftLookReady(look, srv, fetchImpl) {
  const ref = lookNftRef(look); if (!ref) return Promise.resolve(null);
  nftLookFor(look, srv, fetchImpl);
  const e = cache.get(ref.i);
  return e?.p || Promise.resolve(e?.n || null);
}
export function clearNftLookCache() { cache.clear(); }
