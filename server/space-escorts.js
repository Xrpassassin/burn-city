'use strict';
// Space escorts (Dec 27 2026): what a signed-in pilot may show in space, verified server-side and never taken from the
// client. Read by space-mmo.js (attach escortsOf) every ~30 s with the faction tag.
// - racc: raccoon wingmen = RACC NFTs held (ledger scan, server/nft.js; issuer rXYdhW4ZHdzt27VuHJgNwbD1aJjcKZJ9M taxon 0),
//   max 5, only while the Wardrobe Raccoon Companion is on (server/raccoon-companion.js). RACC_ESCORTS=0 → 0.
// - eggs: one egg per Chicken Run follower out on foot (opted-in Roost owner, server/chicken-companion.js), max 4.
//   SPACE_EGGS=0 → 0.
// Both companion modules load lazily (isolated tests run without node_modules).
const { RACC_MAX, EGG_MAX } = require('../client/space/space-escorts-core.mjs');
let RC = null, CC = null;
const rc = () => (RC ||= require('./raccoon-companion'));
const cc = () => (CC ||= require('./chicken-companion'));

function raccOf(acct) {
  if (!acct || process.env.RACC_ESCORTS === '0') return 0;
  try { return Math.max(0, Math.min(RACC_MAX, rc().companionCount(acct) | 0)); } catch { return 0; }
}
function eggsOf(acct) {
  if (!acct || process.env.SPACE_EGGS === '0') return 0;
  try { const f = cc().showsFlock(acct); return Array.isArray(f) ? Math.min(EGG_MAX, f.length) : 0; } catch { return 0; }
}
function of(acct) { return { racc: raccOf(acct), eggs: eggsOf(acct) }; }
module.exports = { of, raccOf, eggsOf };
