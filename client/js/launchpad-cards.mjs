import {escapeHtml} from './safe-html.mjs';

// Feed values must be absolute web links. Never resolve them against the game origin.
export function webHref(value) {
  if (typeof value !== 'string' || /[\u0000-\u001F\u007F]/u.test(value)) return null;
  const raw = value.trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function tradeLink(value, label, sponsored = false) {
  const url = webHref(value);
  return url === null ? '' : `<a class="trade" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer${sponsored ? ' sponsored' : ''}">${label}</a>`;
}

function issuerLink(issuer) {
  return typeof issuer === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)
    ? `<a href="https://livenet.xrpl.org/accounts/${issuer}" target="_blank" rel="noopener noreferrer">Issuer ↗</a>`
    : '';
}

const unavailable = '<span class="dim">n/a</span>';
const close = '<button class="x" aria-label="Close">✕</button>';

export function launchpadLotCard(lot, fmt) {
  const ticker = escapeHtml(lot.ticker);
  const pair = typeof lot.base_pair === 'string' && lot.base_pair ? escapeHtml(lot.base_pair) : '—';
  const progress = Number.isFinite(lot.bond_pct) ? lot.bond_pct.toFixed(1) + '%' : unavailable;
  const marketCap = Number.isFinite(lot.mcap) ? escapeHtml(fmt(lot.mcap)) + ' XRP <i class="est" title="bonding-curve price reported by xrpl.fun">est.</i>' : unavailable;
  const liquidity = Number.isFinite(lot.liquidity) ? escapeHtml(fmt(lot.liquidity)) + ' XRP <i class="est">est.</i>' : unavailable;
  return `${close}<h2 style="color:#ffb000">🚧 ${ticker} <small style="opacity:.6">unbonded · Launchpad</small></h2><table><tr><td>Bonding progress</td><td>${progress}</td></tr><tr><td>Market cap</td><td>${marketCap}</td></tr><tr><td>Curve liquidity</td><td>${liquidity}</td></tr><tr><td>Paired with</td><td>${pair}</td></tr></table><div class="dim" style="margin-top:4px">No AMM pool yet. When it bonds it rises into a real tower. Data: xrpl.fun, refreshed nightly.</div><div class="cardBtns">${tradeLink(lot.url, 'View on xrpl.fun')}${issuerLink(lot.issuer)}</div>`;
}

export function sponsoredPlacementCard(ad) {
  const color = typeof ad.color === 'string' && /^#[\da-f]{6}$/i.test(ad.color) ? ad.color : '#ff8a2a';
  const tagline = ad.tagline ? `<div>${escapeHtml(ad.tagline)}</div>` : '';
  const link = tradeLink(ad.url, 'Open sponsored link', true);
  return `${close}<div class="spons">Sponsored · ${escapeHtml(ad.tier || 'xrpburn.com')}</div><h2 style="color:${color}">$${escapeHtml(ad.ticker)} <small style="opacity:.7">${escapeHtml(ad.name)}</small></h2>${tagline}<div class="dim" style="margin-top:4px">Paid placement on xrpburn.com, not an endorsement. DYOR.</div><div class="cardBtns">${link}${issuerLink(ad.issuer)}</div>`;
}
