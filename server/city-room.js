'use strict';
// Presence room key for ?mode=city. BURN City is "xrpl". A chain city uses its
// id. Anything else stays on the BURN City room. No payment or estate logic.
function roomKey(url) {
  let id = '';
  try { id = new URL(String(url || ''), 'http://x').searchParams.get('city') || ''; } catch { id = ''; }
  if (!id || id === 'xrpl' || id === 'burn-city') return 'xrpl';
  return /^[a-z0-9-]{1,32}$/.test(id) ? id : 'xrpl';
}
module.exports = { roomKey };
