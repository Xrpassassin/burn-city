// Player look over presence (Derrik, Nov 28, 2026: every mode shows each player's chosen body and NFT look).
// One small, extensible field shared by every multiplayer mode that has no older look channel of its own:
//   look = { pm: '<model wire id>', nft: { c: '<collection key>', i: '<NFTokenID>' } }
// Both keys are optional and the whole field is omitted for the default, so old clients and old servers
// keep working: a missing look (or missing pm) is the reaper / Hover Mage base body.
//  * pm comes from the client but only survives this allow-list (anything else -> the default).
//  * nft never comes from the client: it is derived from the authenticated account's selected NFT character
//    (server/nft.js charFor, ownership re-verified on the ledger). Clients fetch the art once per token from
//    GET /api/nft/look/<ID> (Nft.publicChar) and render it on the wearer's body (mage by default).
// Future 3D avatars (Firekeepers / 589, not built yet) add a wire id to MODELS and a collection key to
// NFT_COLLECTIONS; nothing else on the wire changes. City (`p.pm` + `t:'n'`) and Zombies (`look.pm` +
// `look.nft`) keep their existing fields and use cleanPm for the same allow-list.
'use strict';

// wire id -> client model id. 'm' (the Hover Mage / reaper) is the default and is never sent.
const { WARDROBE } = require('../client/js/wardrobe-catalog.mjs');
const MODELS = Object.freeze({ m: 'hover-mage', g: 'gas-mask-guy', ...Object.fromEntries(WARDROBE.map(({ id, wire }) => [wire, id])) });
const DEFAULT_PM = 'm';
const NFT_COLLECTIONS = Object.freeze(['fk', '589', 'racc']);
const NID = /^[0-9A-F]{64}$/;

const cleanPm = v => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(MODELS, v)) ? v : DEFAULT_PM;

function authorizedPm(pm, acct) {
  const wire = cleanPm(pm);
  if (wire === 'g' || wire === 'm' || wire === 'h') return wire;
  return require('./avatar-wardrobe').verifyWire(acct, wire);
}

function nftRef(n) {
  if (!n || typeof n !== 'object') return null;
  const c = String(n.key || ''), i = String(n.id || '').toUpperCase();
  return NFT_COLLECTIONS.includes(c) && NID.test(i) ? { c, i } : null;
}
// A client-sent ref (only used to read presence back in tests / clients): same allow-list.
function cleanNftRef(v) { return v && typeof v === 'object' ? nftRef({ key: v.c, id: v.i }) : null; }

let NftMod = null;
function nftOf(acct) {
  if (!acct || typeof acct !== 'string' || acct.startsWith('guest_')) return null;
  try { NftMod = NftMod || require('./nft'); return nftRef(NftMod.charFor(acct)); } catch { return null; }
}

// The public look for a player: null when it is the plain default body (omit the field on the wire).
function publicLook({ pm, acct, nft } = {}) {
  const out = {}; const w = authorizedPm(pm, acct);
  if (w !== DEFAULT_PM) out.pm = w;
  const ref = nft === undefined ? nftOf(acct) : nftRef(nft);
  if (ref) out.nft = ref;
  return Object.keys(out).length ? out : null;
}
const sameLook = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

// Request-scoped looks for HTTP-polled worlds (Homefront Graveyard): every world request carries an x-bc-pm header, the
// server remembers the latest per account in memory (no save-file change) and snapshots read it back.
const LIVE_MS = 10 * 60e3;
const live = new Map();   // acct -> { look, at }
function remember(acct, pm, now = Date.now()) {
  if (!acct) return null;
  const look = publicLook({ pm, acct });
  live.set(acct, { look, at: now });
  if (live.size > 5000) for (const [k, v] of live) if (now - v.at > LIVE_MS) live.delete(k);
  return look;
}
function lookOf(acct, now = Date.now()) {
  const e = live.get(acct);
  if (!e || now - e.at > LIVE_MS) return null;
  return e.look;
}
function forget(acct) { live.delete(acct); }

module.exports = { MODELS, DEFAULT_PM, NFT_COLLECTIONS, cleanPm, authorizedPm, nftRef, cleanNftRef, publicLook, sameLook, remember, lookOf, forget };
