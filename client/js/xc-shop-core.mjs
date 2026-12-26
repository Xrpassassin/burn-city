// Pure helpers for the Sol City / Sui City checkout (xc-shop.mjs). No DOM, no network.
export const CHAIN_OF_CITY = Object.freeze({ solana: 'solana', sui: 'sui' });
export const SYMBOL = Object.freeze({ solana: 'SOL', sui: 'SUI' });
export function chainForCity(cityId) { return CHAIN_OF_CITY[cityId] || null; }
// Base units (lamports / MIST, 9 decimals) -> trimmed decimal string.
export function fmtUnits(base, decimals = 9, maxFrac = 6) {
  let s = String(base ?? ''); if (!/^\d+$/.test(s)) return '—';
  s = s.padStart(decimals + 1, '0');
  const whole = s.slice(0, -decimals), frac = s.slice(-decimals);
  const exact = frac.replace(/0+$/, '');
  if (exact.length <= maxFrac) return exact ? whole + '.' + exact : whole;
  return whole + '.' + frac.slice(0, maxFrac).replace(/0+$/, '') + '…';
}
// Exact amount the buyer must send (never rounded: the last digits identify the quote).
export function exactUnits(base, decimals = 9) { return fmtUnits(base, decimals, decimals); }
export function fmtNative(base, chain, maxFrac = 6) { return fmtUnits(base, 9, maxFrac) + ' ' + (SYMBOL[chain] || ''); }
export function countdown(ms) {
  if (!(ms > 0)) return 'expired';
  const s = Math.ceil(ms / 1000), m = Math.floor(s / 60);
  return m + ':' + String(s % 60).padStart(2, '0');
}
export function payLink(chain, address, base, memo) {
  if (chain !== 'solana' || !address) return null;
  return 'solana:' + address + '?amount=' + exactUnits(base) + (memo ? '&memo=' + encodeURIComponent(memo) : '');
}
export function txidLooksValid(chain, txid) {
  const t = String(txid || '').trim();
  return chain === 'solana' ? /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(t) : chain === 'sui' ? /^[1-9A-HJ-NP-Za-km-z]{32,50}$/.test(t) : false;
}
export function groupProducts(list) {
  const order = ['skin', 'trail', 'flame', 'drone', 'character', 'emote', 'jetpack', 'ember-bar', 'roost-feed'], g = new Map();
  for (const p of list || []) { if (!g.has(p.group)) g.set(p.group, []); g.get(p.group).push(p); }
  return [...g.entries()].sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99);
}
export function burnLabel(burn) { return burn ? (burn.bps / 100).toFixed(2).replace(/\.?0+$/, '') + '% burned as ' + burn.asset : ''; }
