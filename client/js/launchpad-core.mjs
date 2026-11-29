// Launchpad district rules (pure, no three.js): which lots to draw, which graduated since the page loaded, which BONDED banners are due.
// Data: window.LAUNCHPAD from /launchpad.js (server/launchpad.js serves xrpl.fun's crucible list live; client/launchpad.js is the committed
// fallback). Nov 29, 2026: KYC3 bonded on xrpl.fun while the committed snapshot still listed it as a lot, so the Launchpad showed a
// construction pit next to KYC3's real district. A lot is never drawn once it graduated or once its token is already a city district.
export const BOND_BANNER_MS = 48 * 3600e3;
export const SEEN_KEY = 'bcBonded';

// XRPL currency code as the ledger stores it: 3-char codes as-is, longer tickers as 40-hex (KYC3 -> 4B594333000…)
export function curHex(t) {
  t = String(t || ''); if (t.length === 3) return t;
  let h = ''; for (const ch of t) h += ch.charCodeAt(0).toString(16).padStart(2, '0'); return h.toUpperCase().padEnd(40, '0');
}
export const lotKey = L => L && (L.key || (L.issuer ? L.issuer + '-' + curHex(L.ticker) : null));

// lots still on their bonding curve that are not a city token yet, capped
export function openLots(lp, ecoNodes, cap = 8) {
  const grad = new Set((lp && lp.graduated) || []), keys = new Set((ecoNodes || []).map(n => n && n.key).filter(Boolean));
  return ((lp && lp.lots) || []).filter(L => L && L.ticker && !grad.has(L.ticker) && !keys.has(lotKey(L))).slice(0, cap);
}
// tickers of drawn lots that a refreshed list now reports graduated (or no longer lists as a lot while listing it graduated)
export function newlyGraduated(drawn, fresh) {
  const grad = new Set((fresh && fresh.graduated) || []);
  return (drawn || []).filter(t => grad.has(t));
}
// BONDED banners to fire on page load: graduations the server saw in the last 48 h that this browser has not announced yet
export function bannersDue(lp, seen, now = Date.now()) {
  const s = new Set(seen || []);
  return Object.entries((lp && lp.bonded) || {}).filter(([t, at]) => !s.has(t) && (lp.graduated || []).includes(t) && now - Date.parse(at) >= 0 && now - Date.parse(at) < BOND_BANNER_MS).map(([t]) => t);
}
export function readSeen(store) { try { const a = JSON.parse(store.getItem(SEEN_KEY) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(-64) : []; } catch { return []; } }
export function markSeen(store, t) { try { const a = readSeen(store); if (!a.includes(t)) a.push(t); store.setItem(SEEN_KEY, JSON.stringify(a.slice(-64))); } catch { } }
// parse a fetched `window.LAUNCHPAD={…};` script
export function parseLaunchpad(text) { const t = String(text || ''); const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); return { lots: [], graduated: [], ...j }; }
