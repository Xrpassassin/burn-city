// Phase 2B — BURN City Estates: touch-friendly bulk purchase, DEV holder distribution, portfolio transfer /
// gift return, and DEV neighborhood customization panel.
//
// Mounted on estate-properties.html. Stays completely hidden unless #1012's public
// GET /api/estates/bulk/catalog answers ok (it returns 404 estates_bulk_checkout_disabled while
// ESTATES_BULK_CHECKOUT is off). All prices, snapshots, plans and receipts come from the server.

const PRESETS = [1, 10, 25, 50, 100, 150];
const TOP_COUNTS = [10, 25, 50, 100, 150];
const MAX_LINKS = 6;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)$/i;

const STYLE = `
#estates-bulk-dev{border:1px solid #41556c;border-radius:12px;padding:18px;background:#132334;margin:16px 0;max-width:100%;overflow-wrap:anywhere}
#estates-bulk-dev[hidden]{display:none!important}
#estates-bulk-dev h2{margin-top:0}
#estates-bulk-dev .ebd-tabs{display:flex;gap:8px;overflow-x:auto;padding:4px 0 8px;scrollbar-width:none}
#estates-bulk-dev .ebd-tabs button{flex:0 0 auto;border-radius:22px;padding:8px 16px;min-height:44px}
#estates-bulk-dev .ebd-tabs button[aria-selected=true]{background:#ffb45b;color:#241508;border-color:#ffe0b4;font-weight:700}
#estates-bulk-dev .ebd-card{border:1px solid #41556c;border-radius:12px;padding:14px;background:#192536;margin:12px 0;min-width:0}
#estates-bulk-dev .ebd-card[hidden]{display:none!important}
#estates-bulk-dev .ebd-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}
#estates-bulk-dev .ebd-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
#estates-bulk-dev .ebd-row>*{min-width:0}
#estates-bulk-dev button,#estates-bulk-dev input,#estates-bulk-dev select,#estates-bulk-dev textarea{min-height:44px}
#estates-bulk-dev textarea{font:inherit;font-size:16px;width:100%;padding:10px;border:1px solid #637d98;border-radius:8px;background:#1b2938;color:#fff;resize:vertical}
#estates-bulk-dev .ebd-presets button{min-width:56px}
#estates-bulk-dev .ebd-stepper{display:flex;gap:8px;align-items:stretch}
#estates-bulk-dev .ebd-stepper button{min-width:48px;font-size:1.3rem}
#estates-bulk-dev .ebd-stepper input{text-align:center}
#estates-bulk-dev .ebd-quote{display:block;border:1px solid #ba9257;border-radius:10px;padding:12px;margin-top:10px;font-weight:700}
#estates-bulk-dev .ebd-status{min-height:1.4em;color:#c1cedd}
#estates-bulk-dev .ebd-status[data-kind=error]{color:#ffb3b3}
#estates-bulk-dev .ebd-status[data-kind=ok]{color:#a5e4ba}
#estates-bulk-dev .ebd-scroll{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}
#estates-bulk-dev table{width:100%;border-collapse:collapse;font-size:.92rem}
#estates-bulk-dev th,#estates-bulk-dev td{border-bottom:1px solid #2a3a4f;padding:8px 6px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
#estates-bulk-dev td.ebd-mono,.ebd-mono{font-family:ui-monospace,Menlo,monospace;font-size:.82rem}
#estates-bulk-dev label.ebd-check{display:flex;gap:10px;align-items:center;min-height:44px}
#estates-bulk-dev label.ebd-check input,#estates-bulk-dev input[type=checkbox],#estates-bulk-dev input[type=radio]{width:24px;min-width:24px;height:24px;min-height:24px}
#estates-bulk-dev .ebd-lot{display:flex;gap:10px;align-items:center;min-height:44px;border-bottom:1px solid #2a3a4f;padding:4px 0}
#estates-bulk-dev .ebd-lot.ebd-disabled{opacity:.6}
#estates-bulk-dev .ebd-link-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto;gap:8px;margin:6px 0}
#estates-bulk-dev .ebd-logo{max-width:160px;max-height:120px;border-radius:8px;border:1px solid #41556c;background:#0e1520;display:block;margin-top:8px}
#estates-bulk-dev .ebd-logo[hidden]{display:none!important}
#estates-bulk-dev pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;background:#0e1520;border-radius:8px;padding:10px;font-size:.8rem;max-height:320px;overflow-y:auto}
#estates-bulk-dev .ebd-visitor{border:1px dashed #4a9fff}
#estates-bulk-dev .ebd-visitor a{display:inline-block;min-height:44px;padding:10px 8px 10px 0;margin-right:8px}
#estates-bulk-dev .ebd-muted{font-size:.9rem;color:#b9c6d6}
#estates-bulk-dev ul{padding-left:18px;margin:6px 0}
@media(max-width:500px){#estates-bulk-dev{padding:12px}#estates-bulk-dev .ebd-card{padding:10px}#estates-bulk-dev .ebd-link-row{grid-template-columns:minmax(0,1fr) auto}#estates-bulk-dev .ebd-link-row input[data-link-url]{grid-column:1/-1;grid-row:2}}
`;

function defaultApi() {
  return /localhost|127[.]0[.]0[.]1|fly[.]dev$/.test(location.hostname) ? location.origin : 'https://burn-city-game.fly.dev';
}

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, String(v));
  }
  for (const c of children.flat()) if (c != null) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

function safeHttps(url) {
  try { const u = new URL(String(url)); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; }
}
function safeLogo(url) {
  const href = safeHttps(url);
  if (!href) return null;
  try { return IMAGE_EXT.test(decodeURIComponent(new URL(href).pathname)) ? href : null; } catch { return null; }
}
const shortAddr = a => (typeof a === 'string' && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : String(a || ''));
const fmtTime = ms => (Number.isFinite(ms) ? new Date(ms).toLocaleString() : '');
const xrp = n => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' XRP' : '—');
const isAddr = a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(a || '').trim());

function errorText(status, body) {
  const code = body?.error || ('http_' + status);
  const map = {
    sign_in_required: 'Sign in with your wallet first (use the sign-in button under Owned properties).',
    sign_in_with_xaman: 'Sign in with your wallet first (use the sign-in button under Owned properties).',
    dev_eligibility_required: 'DEV eligibility required: at least 75 XRP of verified primary Estate purchases.',
    estates_bulk_checkout_disabled: 'Bulk Estates features are currently disabled.',
    confirmation_required: 'Please confirm explicitly before committing.',
    slow_down: 'Too many requests. Please wait a moment and try again.'
  };
  return map[code] || ('Error: ' + code + (body?.detail ? ' (' + String(body.detail).slice(0, 120) + ')' : ''));
}

export function mountEstatesBulkDevUi({ api = defaultApi(), fetcher = fetch, storage = localStorage } = {}) {
  if (document.getElementById('estates-bulk-dev')) return null;
  const token = () => { try { return storage.getItem('bcToken') || ''; } catch { return ''; } };

  async function call(path, { method = 'GET', body, auth = true } = {}) {
    const headers = {};
    const t = token();
    if (auth && t) headers.authorization = 'Bearer ' + t;
    if (body !== undefined) headers['content-type'] = 'application/json';
    let r;
    try {
      r = await fetcher(api + path, { method, headers, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000), ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    } catch (e) {
      return { ok: false, status: 0, body: { error: 'network_error', detail: e?.message } };
    }
    let data = null;
    try { data = await r.json(); } catch { data = null; }
    return { ok: r.ok && data?.ok !== false, status: r.status, body: data || {} };
  }

  const state = { catalog: null, snapshot: null, preview: null, portfolio: null, mine: null, links: [] };

  // ---- shell ---------------------------------------------------------------------------------------------
  const root = el('section', { id: 'estates-bulk-dev', hidden: true, 'aria-label': 'Estates bulk purchase, distribution and DEV neighborhoods' });
  const tabs = el('div', { class: 'ebd-tabs', role: 'tablist', 'aria-label': 'Bulk and DEV tools' });
  const panels = {};
  const status = (id) => el('p', { class: 'ebd-status', id, role: 'status', 'aria-live': 'polite' });
  const setStatus = (node, text, kind = '') => { node.textContent = text || ''; if (kind) node.dataset.kind = kind; else delete node.dataset.kind; };

  function build() {
    if (!document.getElementById('estates-bulk-dev-style')) document.head.append(el('style', { id: 'estates-bulk-dev-style', text: STYLE }));
    root.append(el('h2', { text: 'Bulk trailers, DEV distribution & neighborhoods' }),
      el('p', { class: 'ebd-muted', text: 'Server-quoted prices only. Ownership and distributions change only after the server verifies them.' }), tabs);
    const defs = [['buy', 'Buy trailers'], ['distribute', 'DEV distribution'], ['portfolio', 'Transfer & gifts'], ['neighborhood', 'DEV neighborhood']];
    for (const [id, label] of defs) {
      const tab = el('button', { type: 'button', role: 'tab', id: 'ebd-tab-' + id, 'aria-controls': 'ebd-panel-' + id, 'aria-selected': id === 'buy' ? 'true' : 'false', text: label,
        onclick: () => selectTab(id) });
      tabs.append(tab);
      const p = el('div', { class: 'ebd-card', role: 'tabpanel', id: 'ebd-panel-' + id, 'aria-labelledby': 'ebd-tab-' + id, hidden: id !== 'buy' });
      panels[id] = p;
      root.append(p);
    }
    buildBuy(panels.buy);
    buildDistribute(panels.distribute);
    buildPortfolio(panels.portfolio);
    buildNeighborhood(panels.neighborhood);
    const anchor = document.getElementById('owned');
    if (anchor) anchor.after(root); else document.body.append(root);
  }

  function selectTab(id) {
    for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-selected', b.id === 'ebd-tab-' + id ? 'true' : 'false');
    for (const [k, p] of Object.entries(panels)) p.hidden = k !== id;
    if (id === 'portfolio') void loadPortfolio();
    if (id === 'neighborhood') void loadMine();
  }

  // ---- 1. single & bulk trailer purchase -----------------------------------------------------------------
  let qtyInput, quoteOut, buyStatus, checkoutBox;
  function buildBuy(p) {
    qtyInput = el('input', { type: 'number', id: 'ebd-qty', min: 1, max: 150, step: 1, value: 1, inputmode: 'numeric', 'aria-label': 'Quantity of trailers' });
    const minus = el('button', { type: 'button', 'aria-label': 'Decrease quantity', text: '−', onclick: () => setQty(readQty() - 1) });
    const plus = el('button', { type: 'button', 'aria-label': 'Increase quantity', text: '+', onclick: () => setQty(readQty() + 1) });
    const presets = el('div', { class: 'ebd-row ebd-presets', role: 'group', 'aria-label': 'Quantity presets' },
      PRESETS.map(n => el('button', { type: 'button', 'data-preset': n, text: String(n), onclick: () => setQty(n) })));
    quoteOut = el('output', { class: 'ebd-quote', id: 'ebd-quote', 'aria-live': 'polite' });
    buyStatus = status('ebd-buy-status');
    checkoutBox = el('div', { id: 'ebd-checkout' });
    const reserve = el('button', { type: 'button', id: 'ebd-reserve', text: 'Start checkout', onclick: () => startCheckout() });
    qtyInput.addEventListener('input', updateQuote);
    p.append(el('h3', { text: 'Buy trailers (1–150)' }),
      el('label', { for: 'ebd-qty', text: 'Quantity' }), el('div', { class: 'ebd-stepper' }, minus, qtyInput, plus), presets, quoteOut,
      el('div', { class: 'ebd-row' }, reserve), buyStatus, checkoutBox);
    updateQuote();
  }
  function readQty() { const n = Math.floor(Number(qtyInput.value)); return Number.isFinite(n) ? n : 1; }
  function setQty(n) { qtyInput.value = String(Math.min(150, Math.max(1, n))); updateQuote(); }
  function updateQuote() {
    const c = state.catalog;
    const q = readQty();
    if (!c) { quoteOut.textContent = 'Catalog unavailable.'; return; }
    if (q < 1 || q > 150 || String(qtyInput.value).trim() === '') { quoteOut.textContent = 'Choose a quantity from 1 to 150.'; return; }
    const drops = Number(c.unitPriceDrops) * q;
    quoteOut.textContent = q + ' × ' + xrp(Number(c.unitPriceDrops) / 1e6) + ' = ' + xrp(drops / 1e6) + ' (server catalog price)';
    quoteOut.dataset.totalDrops = String(drops);
  }
  async function startCheckout() {
    const q = readQty();
    if (q < 1 || q > 150) { setStatus(buyStatus, 'Choose a quantity from 1 to 150.', 'error'); return; }
    if (!token()) { setStatus(buyStatus, errorText(401, { error: 'sign_in_required' }), 'error'); return; }
    setStatus(buyStatus, 'Reserving lots…');
    const idem = 'ui-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    const r = await call('/api/estates/bulk/reserve', { method: 'POST', body: { tier: 'trailer', quantity: q, idempotencyKey: idem } });
    if (!r.ok) { setStatus(buyStatus, errorText(r.status, r.body), 'error'); return; }
    const c = r.body.checkout;
    setStatus(buyStatus, 'Checkout reserved. Pay the exact server total, then confirm with the transaction hash.', 'ok');
    renderCheckout(c);
  }
  function renderCheckout(c) {
    checkoutBox.replaceChildren();
    const tx = el('input', { type: 'text', id: 'ebd-tx-hash', placeholder: 'Validated XRPL transaction hash', autocomplete: 'off', spellcheck: 'false' });
    const out = status('ebd-confirm-status');
    const confirm = el('button', { type: 'button', id: 'ebd-confirm-payment', text: 'Confirm payment', onclick: async () => {
      const r = await call('/api/estates/bulk/confirm', { method: 'POST', body: { checkoutId: c.checkoutId, txHash: tx.value.trim() } });
      if (r.ok) setStatus(out, 'Settled: ' + (r.body.checkout?.propertyIds || r.body.propertyIds || []).length + ' lot(s) assigned.', 'ok');
      else if (r.status === 202) setStatus(out, 'Payment not validated yet. Try again shortly.');
      else setStatus(out, errorText(r.status, r.body), 'error');
    } });
    const cancel = el('button', { type: 'button', id: 'ebd-cancel-checkout', text: 'Cancel checkout', onclick: async () => {
      const r = await call('/api/estates/bulk/cancel', { method: 'POST', body: { checkoutId: c.checkoutId } });
      setStatus(out, r.ok ? 'Checkout cancelled.' : errorText(r.status, r.body), r.ok ? 'ok' : 'error');
    } });
    checkoutBox.append(el('div', { class: 'ebd-card', id: 'ebd-checkout-card' },
      el('h3', { text: 'Checkout ' + c.checkoutId }),
      el('p', {}, 'Quantity: ', el('strong', { text: String(c.quantity) })),
      el('p', { id: 'ebd-checkout-total' }, 'Server total: ', el('strong', { text: xrp(Number(c.totalDrops) / 1e6) })),
      el('p', { class: 'ebd-mono' }, 'Send to treasury: ', c.treasury || '—'),
      el('p', { class: 'ebd-mono' }, 'Memo type: ', c.memoType || '—', ' · Memo data: ', c.memoData || c.checkoutId),
      el('p', { class: 'ebd-muted' }, 'Reserved lots: ', (c.propertyIds || []).join(', ')),
      el('p', { class: 'ebd-muted' }, 'Expires: ', fmtTime(c.expiresAt)),
      el('label', { for: 'ebd-tx-hash', text: 'Transaction hash' }), tx,
      el('div', { class: 'ebd-row' }, confirm, cancel), out,
      el('p', { class: 'ebd-muted' }, 'DEV distribution uses this checkout ID after settlement.')));
    const distId = document.getElementById('ebd-dist-checkout');
    if (distId && !distId.value) distId.value = c.checkoutId;
  }

  // ---- 2. DEV holder snapshot + distribution planner -----------------------------------------------------
  let snapBox, planBox, receiptBox, distStatus;
  function buildDistribute(p) {
    const issuer = el('input', { type: 'text', id: 'ebd-issuer', placeholder: 'r… issuer address', autocomplete: 'off', spellcheck: 'false' });
    const currency = el('input', { type: 'text', id: 'ebd-currency', placeholder: 'Exact code, e.g. BURN or 40-hex', autocomplete: 'off', spellcheck: 'false' });
    const snapBtn = el('button', { type: 'button', id: 'ebd-snapshot', text: 'Load holder snapshot', onclick: () => loadSnapshot(issuer.value.trim(), currency.value) });
    snapBox = el('div', { id: 'ebd-snapshot-result' });

    const checkoutId = el('input', { type: 'text', id: 'ebd-dist-checkout', placeholder: 'blk_… settled checkout ID', autocomplete: 'off', spellcheck: 'false' });
    const modeTop = el('input', { type: 'radio', name: 'ebd-mode', id: 'ebd-mode-top', value: 'top', checked: true });
    const modeManual = el('input', { type: 'radio', name: 'ebd-mode', id: 'ebd-mode-manual', value: 'manual' });
    const topSel = el('select', { id: 'ebd-top', 'aria-label': 'Top holders count' }, TOP_COUNTS.map(n => el('option', { value: n, text: 'Top ' + n })));
    const manual = el('textarea', { id: 'ebd-manual', rows: 4, placeholder: 'One recipient wallet per line', spellcheck: 'false' });
    const allocOne = el('input', { type: 'radio', name: 'ebd-alloc', id: 'ebd-alloc-one', value: 'one', checked: true });
    const allocExplicit = el('input', { type: 'radio', name: 'ebd-alloc', id: 'ebd-alloc-explicit', value: 'explicit' });
    const perHolder = el('input', { type: 'number', id: 'ebd-per-holder', min: 1, max: 150, value: 1, inputmode: 'numeric' });
    const explicit = el('textarea', { id: 'ebd-explicit', rows: 3, placeholder: 'Explicit allocation, one per line: rWallet quantity', spellcheck: 'false' });
    const previewBtn = el('button', { type: 'button', id: 'ebd-preview', text: 'Preview distribution', onclick: () => previewDistribution({
      checkoutId: checkoutId.value.trim(), mode: modeManual.checked ? 'manual' : 'top', top: Number(topSel.value), manual: manual.value,
      explicitMode: allocExplicit.checked, perHolder: Number(perHolder.value), explicit: explicit.value, issuer: issuer.value.trim(), currency: currency.value }) });
    planBox = el('div', { id: 'ebd-preview-result' });
    receiptBox = el('div', { id: 'ebd-receipt' });
    distStatus = status('ebd-dist-status');

    p.append(el('h3', { text: 'DEV holder snapshot' }),
      el('div', { class: 'ebd-fields' }, el('label', { for: 'ebd-issuer', text: 'Token issuer' }, issuer), el('label', { for: 'ebd-currency', text: 'Exact currency code' }, currency)),
      el('div', { class: 'ebd-row' }, snapBtn), snapBox,
      el('h3', { text: 'Distribution planner' }),
      el('label', { for: 'ebd-dist-checkout', text: 'Settled bulk checkout ID' }, checkoutId),
      el('div', { class: 'ebd-row', role: 'radiogroup', 'aria-label': 'Recipient mode' },
        el('label', { class: 'ebd-check', for: 'ebd-mode-top' }, modeTop, 'Top holders from snapshot'),
        el('label', { class: 'ebd-check', for: 'ebd-mode-manual' }, modeManual, 'Manual wallet list')),
      el('label', { for: 'ebd-top', text: 'Top holders' }, topSel),
      el('label', { for: 'ebd-manual', text: 'Manual recipients' }, manual),
      el('div', { class: 'ebd-row', role: 'radiogroup', 'aria-label': 'Allocation mode' },
        el('label', { class: 'ebd-check', for: 'ebd-alloc-one' }, allocOne, 'Same number per wallet'),
        el('label', { class: 'ebd-check', for: 'ebd-alloc-explicit' }, allocExplicit, 'Explicit multi-lot allocation')),
      el('label', { for: 'ebd-per-holder', text: 'Lots per wallet' }, perHolder),
      el('label', { for: 'ebd-explicit', text: 'Explicit allocations' }, explicit),
      el('div', { class: 'ebd-row' }, previewBtn), distStatus, planBox, receiptBox);
  }
  async function loadSnapshot(issuer, currency) {
    snapBox.replaceChildren();
    if (!token()) { snapBox.append(el('p', { class: 'ebd-status', 'data-kind': 'error', text: errorText(401, { error: 'sign_in_required' }) })); return; }
    snapBox.append(el('p', { class: 'ebd-status', text: 'Reading validated ledger…' }));
    const r = await call('/api/estates/bulk/holders/snapshot', { method: 'POST', body: { issuer, currency } });
    snapBox.replaceChildren();
    if (!r.ok) { snapBox.append(el('p', { class: 'ebd-status', 'data-kind': 'error', text: errorText(r.status, r.body) })); return; }
    const s = r.body.snapshot;
    state.snapshot = s;
    const holders = el('tbody', {}, (s.holders || []).slice(0, 150).map((h, i) => el('tr', {}, el('td', { text: String(i + 1) }), el('td', { class: 'ebd-mono', text: h.account }), el('td', { text: String(h.balance) }))));
    const excl = el('tbody', {}, (s.exclusions || []).map(e => el('tr', {}, el('td', { class: 'ebd-mono', text: e.account }), el('td', { text: e.reason }), el('td', { text: e.description || e.detail || '' }))));
    snapBox.append(el('div', { class: 'ebd-card', id: 'ebd-snapshot-card' },
      el('p', { id: 'ebd-snapshot-ledger' }, 'Validated ledger ', el('strong', { text: String(s.ledgerIndex) }), ' · hash ', el('span', { class: 'ebd-mono', text: String(s.ledgerHash) })),
      el('p', {}, 'Issuer ', el('span', { class: 'ebd-mono', text: s.issuer }), ' · currency ', el('strong', { text: s.currency })),
      el('p', { id: 'ebd-snapshot-counts' }, el('strong', { text: String((s.holders || []).length) }), ' holders · ', el('strong', { text: String((s.exclusions || []).length) }), ' excluded'),
      el('details', {}, el('summary', { text: 'Holders (ranked by balance)' }), el('div', { class: 'ebd-scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', { text: '#' }), el('th', { text: 'Wallet' }), el('th', { text: 'Balance' }))), holders))),
      el('details', { open: true }, el('summary', { text: 'Exclusions' }), el('div', { class: 'ebd-scroll' }, el('table', { id: 'ebd-exclusions' }, el('thead', {}, el('tr', {}, el('th', { text: 'Account' }), el('th', { text: 'Reason' }), el('th', { text: 'Detail' }))), excl)))));
  }
  async function previewDistribution(f) {
    planBox.replaceChildren(); receiptBox.replaceChildren(); state.preview = null;
    if (!token()) { setStatus(distStatus, errorText(401, { error: 'sign_in_required' }), 'error'); return; }
    if (!f.checkoutId) { setStatus(distStatus, 'Enter the settled bulk checkout ID.', 'error'); return; }
    const body = { checkoutId: f.checkoutId, mode: f.mode };
    if (f.mode === 'top') body.top = f.top;
    if (f.mode === 'manual') body.selected = f.manual.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
    if (f.explicitMode) {
      const allocations = [];
      for (const line of f.explicit.split(/\n+/).map(s => s.trim()).filter(Boolean)) {
        const [wallet, qty] = line.split(/[\s,:;=]+/);
        allocations.push({ wallet, quantity: Number(qty) });
      }
      body.allocations = allocations;
      if (f.mode === 'manual' && !body.selected.length) body.selected = allocations.map(a => a.wallet);
    } else {
      body.perHolder = Number.isFinite(f.perHolder) && f.perHolder >= 1 ? Math.floor(f.perHolder) : 1;
    }
    if (f.issuer && f.currency.trim()) { body.issuer = f.issuer; body.currency = f.currency; }
    setStatus(distStatus, 'Building preview…');
    const r = await call('/api/estates/bulk/distribution/preview', { method: 'POST', body });
    if (!r.ok) { setStatus(distStatus, errorText(r.status, r.body), 'error'); return; }
    state.preview = r.body.preview;
    setStatus(distStatus, 'Preview ready. Review every row, then confirm.', 'ok');
    renderPreview(r.body.preview);
  }
  function renderPreview(pv) {
    const rows = [];
    for (const a of pv.assignments || []) for (const pid of a.propertyIds || []) rows.push(el('tr', {}, el('td', { class: 'ebd-mono', text: pid }), el('td', { class: 'ebd-mono', text: a.wallet }), el('td', { text: String(a.quantity) })));
    const agree = el('input', { type: 'checkbox', id: 'ebd-confirm-check' });
    const commit = el('button', { type: 'button', id: 'ebd-commit', text: 'Confirm & distribute', disabled: true });
    agree.addEventListener('change', () => { commit.disabled = !agree.checked; });
    commit.addEventListener('click', async () => {
      if (!agree.checked) return;
      commit.disabled = true;
      const r = await call('/api/estates/bulk/distribution/commit', { method: 'POST', body: { distributionId: pv.distributionId, confirm: true } });
      if (!r.ok) { setStatus(distStatus, errorText(r.status, r.body), 'error'); commit.disabled = false; return; }
      setStatus(distStatus, 'Distribution committed.', 'ok');
      renderReceipt(r.body.receipt);
    });
    planBox.append(el('div', { class: 'ebd-card', id: 'ebd-preview-card' },
      el('h3', { text: 'Preview ' + pv.distributionId }),
      el('p', {}, 'Mode: ', pv.mode, ' · assigned ', String(pv.totalAssigned), ' of ', String(pv.totalAvailable), ' lots · retained by DEV: ', (pv.retainedByDev || []).length ? pv.retainedByDev.join(', ') : 'none'),
      pv.snapshot ? el('p', { class: 'ebd-muted' }, 'Snapshot ledger ', String(pv.snapshot.ledgerIndex), ' · ', String(pv.snapshot.holderCount), ' holders · ', String(pv.snapshot.excludedCount), ' excluded') : null,
      el('div', { class: 'ebd-scroll' }, el('table', { id: 'ebd-preview-table' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Property ID' }), el('th', { text: 'Recipient' }), el('th', { text: 'Recipient qty' }))), el('tbody', {}, rows))),
      el('label', { class: 'ebd-check', for: 'ebd-confirm-check' }, agree, 'I reviewed this plan and confirm distributing these exact lots.'),
      el('div', { class: 'ebd-row' }, commit)));
  }
  function renderReceipt(rc) {
    receiptBox.replaceChildren();
    if (!rc) return;
    const rows = [];
    for (const a of rc.assignments || []) for (const pid of a.propertyIds || []) rows.push(el('tr', {}, el('td', { class: 'ebd-mono', text: pid }), el('td', { class: 'ebd-mono', text: a.wallet }), el('td', { text: String(a.quantity) })));
    const download = el('button', { type: 'button', id: 'ebd-receipt-download', text: 'Download receipt (JSON)', onclick: () => {
      const blob = new Blob([JSON.stringify(rc, null, 2)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: 'estate-distribution-' + (rc.distributionId || 'receipt') + '.json' });
      document.body.append(a); a.click(); a.remove();
    } });
    receiptBox.append(el('div', { class: 'ebd-card', id: 'ebd-receipt-card' },
      el('h3', { text: 'Distribution receipt' }),
      el('p', { id: 'ebd-receipt-meta' }, 'Distribution ', el('span', { class: 'ebd-mono', text: rc.distributionId || '' }), ' · checkout ', el('span', { class: 'ebd-mono', text: rc.checkoutId || '' }),
        ' · committed ', fmtTime(rc.committedAt), ' · status: committed'),
      rc.ledgerIndex ? el('p', { class: 'ebd-muted' }, 'Snapshot ledger ', String(rc.ledgerIndex), ' · ', el('span', { class: 'ebd-mono', text: rc.ledgerHash || '' })) : null,
      el('div', { class: 'ebd-scroll' }, el('table', { id: 'ebd-receipt-table' }, el('thead', {}, el('tr', {}, el('th', { text: 'Property ID' }), el('th', { text: 'Recipient' }), el('th', { text: 'Recipient qty' }))), el('tbody', {}, rows))),
      el('div', { class: 'ebd-row' }, download),
      el('details', {}, el('summary', { text: 'Raw receipt JSON' }), el('pre', { id: 'ebd-receipt-json', text: JSON.stringify(rc, null, 2) }))));
  }

  // ---- 3. portfolio multi-select transfer + gift return ---------------------------------------------------
  let portList, giftList, portStatus;
  const selected = new Set();
  function buildPortfolio(p) {
    const refresh = el('button', { type: 'button', id: 'ebd-portfolio-refresh', text: 'Refresh portfolio', onclick: () => loadPortfolio() });
    portList = el('div', { id: 'ebd-portfolio-list' });
    const to = el('input', { type: 'text', id: 'ebd-transfer-to', placeholder: 'Recipient wallet r…', autocomplete: 'off', spellcheck: 'false' });
    const send = el('button', { type: 'button', id: 'ebd-transfer', text: 'Transfer selected', onclick: () => transferSelected(to.value.trim()) });
    giftList = el('div', { id: 'ebd-gift-list' });
    portStatus = status('ebd-portfolio-status');
    p.append(el('h3', { text: 'Your properties' }), el('div', { class: 'ebd-row' }, refresh), portList,
      el('label', { for: 'ebd-transfer-to', text: 'Transfer selected properties to' }, to), el('div', { class: 'ebd-row' }, send),
      el('h3', { text: 'Gifts you received' }), el('p', { class: 'ebd-muted', text: 'Declining a gift returns it to the wallet that sent it.' }), giftList, portStatus);
  }
  async function loadPortfolio() {
    portList.replaceChildren(); giftList.replaceChildren(); selected.clear();
    if (!token()) { portList.append(el('p', { class: 'ebd-status', text: errorText(401, { error: 'sign_in_required' }) })); return; }
    const r = await call('/api/estates/bulk/portfolio');
    if (!r.ok) { portList.append(el('p', { class: 'ebd-status', 'data-kind': 'error', text: errorText(r.status, r.body) })); return; }
    state.portfolio = r.body;
    const props = r.body.properties || [];
    portList.append(el('p', { class: 'ebd-muted', id: 'ebd-portfolio-count', text: props.length + ' owned propert' + (props.length === 1 ? 'y' : 'ies') + (r.body.devEligibility?.eligible ? ' · verified DEV' : '') }));
    for (const pr of props) {
      const cb = el('input', { type: 'checkbox', 'data-property': pr.propertyId, 'aria-label': 'Select ' + pr.propertyId, disabled: pr.canTransfer === false });
      cb.addEventListener('change', () => { if (cb.checked) selected.add(pr.propertyId); else selected.delete(pr.propertyId); });
      portList.append(el('label', { class: 'ebd-lot' + (pr.canTransfer === false ? ' ebd-disabled' : '') }, cb,
        el('span', {}, el('strong', { text: pr.propertyId }), ' · ', pr.address || '', pr.listed ? ' · listed for resale' : '', pr.receivedAsGift ? ' · gift from ' + shortAddr(pr.receivedAsGift.fromAcct) : '')));
    }
    const gifts = props.filter(pr => pr.receivedAsGift);
    if (!gifts.length) giftList.append(el('p', { class: 'ebd-muted', text: 'No gifts received.' }));
    for (const pr of gifts) {
      const g = pr.receivedAsGift;
      const btn = el('button', { type: 'button', 'data-return': pr.propertyId, text: 'Decline / return', disabled: g.canReturn === false, onclick: () => returnGift(pr.propertyId) });
      giftList.append(el('div', { class: 'ebd-lot' }, el('span', {}, el('strong', { text: pr.propertyId }), ' from ', el('span', { class: 'ebd-mono', text: shortAddr(g.fromAcct) }), ' · ', fmtTime(g.receivedAt)), btn));
    }
  }
  async function transferSelected(toAcct) {
    if (!selected.size) { setStatus(portStatus, 'Select at least one property.', 'error'); return; }
    if (!isAddr(toAcct)) { setStatus(portStatus, 'Enter a valid recipient wallet.', 'error'); return; }
    const ids = [...selected].sort();
    const r = await call('/api/estates/portfolio/transfer', { method: 'POST', body: { toAcct, propertyIds: ids } });
    if (!r.ok) { setStatus(portStatus, errorText(r.status, r.body), 'error'); return; }
    await loadPortfolio();
    setStatus(portStatus, 'Transferred ' + (r.body.count ?? ids.length) + ' propert' + (ids.length === 1 ? 'y' : 'ies') + ' to ' + shortAddr(toAcct) + ' (transfer ' + (r.body.transferId || '') + ').', 'ok');
  }
  async function returnGift(propertyId) {
    const r = await call('/api/estates/gifts/return', { method: 'POST', body: { propertyId } });
    if (!r.ok) { setStatus(portStatus, errorText(r.status, r.body), 'error'); return; }
    await loadPortfolio();
    setStatus(portStatus, 'Returned ' + propertyId + ' to ' + shortAddr(r.body.returnedTo) + '.', 'ok');
  }

  // ---- 4. DEV neighborhood customization -----------------------------------------------------------------
  let nbForm, nbStatus, summaryBox, visitorBox, linksBox, logoPreview, nbFields;
  function buildNeighborhood(p) {
    nbFields = {
      name: el('input', { type: 'text', id: 'ebd-nb-name', maxlength: 60, autocomplete: 'off' }),
      desc: el('textarea', { id: 'ebd-nb-desc', rows: 3, maxlength: 400 }),
      logo: el('input', { type: 'url', id: 'ebd-nb-logo', maxlength: 300, placeholder: 'https://example.com/logo.png', autocomplete: 'off', spellcheck: 'false' }),
      note: el('input', { type: 'text', id: 'ebd-nb-note', maxlength: 160, autocomplete: 'off' })
    };
    logoPreview = el('img', { class: 'ebd-logo', id: 'ebd-nb-logo-preview', alt: 'Logo preview', hidden: true, referrerpolicy: 'no-referrer' });
    logoPreview.addEventListener('error', () => { logoPreview.hidden = true; });
    nbFields.logo.addEventListener('input', updateLogoPreview);
    linksBox = el('div', { id: 'ebd-nb-links' });
    const addLink = el('button', { type: 'button', id: 'ebd-nb-add-link', text: 'Add link', onclick: () => { if (state.links.length < MAX_LINKS) { state.links.push({ label: '', url: '' }); renderLinks(); } } });
    summaryBox = el('div', { id: 'ebd-nb-summary' });
    visitorBox = el('div', { id: 'ebd-nb-visitor' });
    nbStatus = status('ebd-nb-status');
    const save = el('button', { type: 'button', id: 'ebd-nb-save', text: 'Save neighborhood', onclick: () => saveNeighborhood() });
    const loadVisitor = el('button', { type: 'button', id: 'ebd-nb-visitor-load', text: 'Show visitor view', onclick: () => loadVisitorView() });
    nbForm = el('div', { id: 'ebd-nb-form' },
      el('label', { for: 'ebd-nb-name', text: 'Project name' }, nbFields.name),
      el('label', { for: 'ebd-nb-desc', text: 'Short description' }, nbFields.desc),
      el('label', { for: 'ebd-nb-logo', text: 'Logo URL (https:// image: png, jpg, webp, gif, avif)' }, nbFields.logo), logoPreview,
      el('p', { text: 'Official links (up to ' + MAX_LINKS + ')' }), linksBox, el('div', { class: 'ebd-row' }, addLink),
      el('label', { for: 'ebd-nb-note', text: 'Display note (optional)' }, nbFields.note),
      el('div', { class: 'ebd-row' }, save));
    p.append(el('h3', { text: 'DEV neighborhood customization' }),
      el('p', { class: 'ebd-muted', text: 'Only verified DEVs (≥ 75 XRP verified primary Estate purchases) can save. Visitors see the public profile.' }),
      summaryBox, nbForm, nbStatus, el('h3', { text: 'Visitor view' }), el('div', { class: 'ebd-row' }, loadVisitor), visitorBox);
    renderLinks();
  }
  function updateLogoPreview() {
    const href = safeLogo(nbFields.logo.value.trim());
    if (href) { logoPreview.src = href; logoPreview.hidden = false; } else { logoPreview.hidden = true; logoPreview.removeAttribute('src'); }
  }
  function renderLinks() {
    linksBox.replaceChildren();
    state.links.forEach((l, i) => {
      const label = el('input', { type: 'text', maxlength: 40, value: l.label, placeholder: 'Label', 'aria-label': 'Link ' + (i + 1) + ' label', 'data-link-label': i });
      const url = el('input', { type: 'url', maxlength: 300, value: l.url, placeholder: 'https://…', 'aria-label': 'Link ' + (i + 1) + ' URL', 'data-link-url': i, spellcheck: 'false' });
      label.addEventListener('input', () => { l.label = label.value; });
      url.addEventListener('input', () => { l.url = url.value; });
      const rm = el('button', { type: 'button', 'aria-label': 'Remove link ' + (i + 1), text: 'Remove', onclick: () => { state.links.splice(i, 1); renderLinks(); } });
      linksBox.append(el('div', { class: 'ebd-link-row' }, label, url, rm));
    });
  }
  function renderSummary(s) {
    summaryBox.replaceChildren();
    if (!s) return;
    const tiers = Object.entries(s.ownedByTier || {}).filter(([, n]) => n > 0).map(([t, n]) => n + ' ' + t).join(', ') || 'none';
    const ex = s.trailerExpansion || {};
    summaryBox.append(el('div', { class: 'ebd-card', id: 'ebd-nb-summary-card' },
      el('h3', { text: 'Area lot & expansion summary' }),
      el('ul', {},
        el('li', { text: 'Owned lots: ' + s.ownedLots + ' (' + tiers + ')' }),
        el('li', { text: 'Verified primary purchases: ' + s.verifiedPrimaryLots + ' · ' + xrp(s.verifiedPrimarySpendXrp) }),
        el('li', { text: 'Gifts received (active): ' + s.giftsReceivedActive + ' · given (active): ' + s.giftsGivenActive }),
        el('li', { text: 'Cedar trailer expansion: ' + ex.releasedLots + ' lots released (' + ex.expandedLots + ' expanded beyond ' + ex.legacyLots + ' legacy, max ' + ex.maxLots + ')' }))));
  }
  async function loadMine() {
    if (!token()) { setStatus(nbStatus, errorText(401, { error: 'sign_in_required' }), 'error'); return; }
    const r = await call('/api/estates/dev/neighborhood/me');
    if (!r.ok) { setStatus(nbStatus, errorText(r.status, r.body), 'error'); return; }
    state.mine = r.body;
    renderSummary(r.body.areaSummary);
    const pr = r.body.profile;
    if (pr) {
      nbFields.name.value = pr.projectName || '';
      nbFields.desc.value = pr.description || '';
      nbFields.logo.value = pr.logoUrl || '';
      nbFields.note.value = pr.displayNote || '';
      state.links = (pr.officialLinks || []).map(l => ({ ...l }));
      renderLinks(); updateLogoPreview();
    }
    if (!r.body.eligibility?.eligible) setStatus(nbStatus, 'DEV eligibility required: at least 75 XRP of verified primary Estate purchases. Your verified total: ' + xrp(r.body.eligibility?.totalXrp || 0) + '.', 'error');
  }
  async function saveNeighborhood() {
    const body = {
      projectName: nbFields.name.value, description: nbFields.desc.value, logoUrl: nbFields.logo.value.trim(),
      displayNote: nbFields.note.value, officialLinks: state.links.map(l => ({ label: l.label, url: l.url.trim() })).filter(l => l.label.trim() || l.url)
    };
    const r = await call('/api/estates/dev/neighborhood', { method: 'POST', body });
    if (!r.ok) { setStatus(nbStatus, errorText(r.status, r.body) + (Number.isInteger(r.body.index) ? ' (link ' + (r.body.index + 1) + ')' : ''), 'error'); return; }
    renderSummary(r.body.areaSummary);
    setStatus(nbStatus, 'Neighborhood saved.', 'ok');
    state.mine = { ...(state.mine || {}), wallet: r.body.profile.wallet, profile: r.body.profile };
    await loadVisitorView();
  }
  function renderVisitor(n) {
    const card = el('article', { class: 'ebd-card ebd-visitor', 'data-visitor-wallet': n.wallet });
    const logo = safeLogo(n.logoUrl);
    if (logo) { const img = el('img', { class: 'ebd-logo', alt: (n.projectName || 'Neighborhood') + ' logo', referrerpolicy: 'no-referrer', loading: 'lazy' }); img.addEventListener('error', () => img.remove()); img.src = logo; card.append(img); }
    card.append(el('h3', { text: n.projectName || 'Neighborhood' }));
    if (n.description) card.append(el('p', { text: n.description }));
    if (n.displayNote) card.append(el('p', { class: 'ebd-muted', text: n.displayNote }));
    const links = (n.officialLinks || []).map(l => safeHttps(l.url)).map((href, i) => href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow', text: n.officialLinks[i].label || href }) : null).filter(Boolean);
    if (links.length) card.append(el('p', {}, links));
    const s = n.areaSummary;
    if (s) card.append(el('p', { class: 'ebd-muted' }, 'Lots owned: ', String(s.ownedLots), ' · trailer lots: ', String(s.ownedTrailerLots), ' · Cedar expansion released: ', String(s.trailerExpansion?.releasedLots ?? '')));
    card.append(el('p', { class: 'ebd-mono ebd-muted' }, 'DEV ', shortAddr(n.wallet), ' · updated ', fmtTime(n.updatedAt)));
    return card;
  }
  async function loadVisitorView() {
    visitorBox.replaceChildren();
    const wallet = state.mine?.wallet;
    const r = wallet
      ? await call('/api/estates/dev/neighborhood/' + encodeURIComponent(wallet), { auth: false })
      : await call('/api/estates/dev/neighborhoods', { auth: false });
    if (!r.ok) { visitorBox.append(el('p', { class: 'ebd-status', text: r.body?.error === 'neighborhood_not_found' ? 'No neighborhood profile saved yet.' : errorText(r.status, r.body) })); return; }
    const list = r.body.neighborhood ? [r.body.neighborhood] : (r.body.neighborhoods || []);
    if (!list.length) visitorBox.append(el('p', { class: 'ebd-muted', text: 'No neighborhood profiles yet.' }));
    for (const n of list) visitorBox.append(renderVisitor(n));
  }

  // ---- boot: only show when #1012 bulk checkout is enabled ------------------------------------------------
  async function boot() {
    const r = await call('/api/estates/bulk/catalog', { auth: false });
    if (!r.ok || !r.body || r.body.ok !== true) return false;
    state.catalog = r.body;
    build();
    root.hidden = false;
    root.dataset.enabled = 'true';
    return true;
  }

  return { boot, root, selectTab };
}

if (typeof document !== 'undefined' && document.getElementById && !globalThis.__ESTATES_BULK_DEV_NO_AUTOMOUNT__) {
  const start = () => { const ui = mountEstatesBulkDevUi(); if (ui) void ui.boot(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}
