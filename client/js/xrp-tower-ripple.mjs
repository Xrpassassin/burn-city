// XRP Tower: recent @Ripple updates on the XRP tower card.
// No X embed and no API: the official timeline embed renders blank / "Rate limit exceeded" when logged
// out, and the city CSP does not allow platform.twitter.com scripts. Instead the card shows a static,
// periodically refreshed snapshot (data/ripple-updates.json) with links to each post on X.
// Never blank: if the snapshot is missing, unreadable or has no valid posts, a short fallback with a
// link to @Ripple on X is shown instead.
const SRC = new URL('../data/ripple-updates.json', import.meta.url).href;
const PROFILE = 'https://x.com/Ripple';
const MAX = 4;
const PANEL_ID = 'xrpRippleUpdates';

export function validPosts(data) {
  const list = Array.isArray(data?.posts) ? data.posts : [];
  return list
    .filter(p => p && /^\d{15,20}$/.test(String(p.id || '')) && typeof p.text === 'string' && p.text.trim() && Number.isFinite(Date.parse(p.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX);
}

const dateLabel = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Phoenix' });

function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style') n.style.cssText = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const c of children) n.append(c);
  return n;
}

function link(href, text, style) {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', text, style });
}

export function buildPanel(posts, refreshed) {
  const box = el('section', { id: PANEL_ID, 'aria-label': 'Recent @Ripple updates on X', 'data-state': posts.length ? 'posts' : 'fallback',
    style: 'margin:10px 0 4px;padding:9px 10px;border:1px solid #3aa0ff55;border-radius:10px;background:rgba(8,20,40,.72);font-size:12px;line-height:1.4' });
  const head = el('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px' }, [
    el('b', { text: '𝕏 Recent @Ripple updates', style: 'color:#9fd0ff;font-size:12.5px' }),
    link(PROFILE, '@Ripple on X ↗', 'color:#9fd0ff;white-space:nowrap;font-size:11px')
  ]);
  box.append(head);
  if (!posts.length) {
    box.append(el('p', { text: 'No saved @Ripple updates right now. See the latest posts on X.', style: 'margin:0;opacity:.85' }));
    return box;
  }
  const list = el('ul', { style: 'list-style:none;margin:0;padding:0;display:grid;gap:6px' });
  for (const p of posts) {
    const a = link(`https://x.com/Ripple/status/${p.id}`, '', 'display:block;color:inherit;text-decoration:none;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.045)');
    a.append(el('span', { text: dateLabel(p.at), style: 'display:block;font-size:10.5px;opacity:.65;margin-bottom:2px' }));
    a.append(el('span', { text: p.text.trim() }));
    list.append(el('li', {}, [a]));
  }
  box.append(list);
  const foot = refreshed && Number.isFinite(Date.parse(refreshed)) ? `Snapshot from ${dateLabel(refreshed + 'T12:00:00Z')} · tap a post to open it on X` : 'Tap a post to open it on X';
  box.append(el('p', { text: foot, style: 'margin:6px 0 0;font-size:10.5px;opacity:.6' }));
  return box;
}

let cache = null;
function load() {
  if (!cache) cache = fetch(SRC, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return cache;
}

function isXrpCard() {
  const u = window.__infoU;
  return !!(u && u.node && !u.lot && u.node.name === 'XRP' && !new URLSearchParams(location.search).get('city'));
}

async function sync() {
  const info = document.getElementById('info');
  if (!info || info.style.display === 'none' || !isXrpCard()) return;
  if (info.querySelector('#' + PANEL_ID)) return;
  const data = await load();
  if (!isXrpCard() || info.style.display === 'none' || info.querySelector('#' + PANEL_ID)) return;
  const panel = buildPanel(validPosts(data), data && data.refreshed);
  const btns = info.querySelector('.cardBtns');
  if (btns) btns.before(panel); else info.append(panel);
}

function start() {
  const info = document.getElementById('info');
  if (!info) return;
  let queued = false;
  const queue = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; void sync(); }); };
  new MutationObserver(queue).observe(info, { childList: true, attributes: true, attributeFilter: ['style'] });
  queue();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}
