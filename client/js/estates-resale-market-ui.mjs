// Estates Phase 4B: standalone P2P (owner-to-buyer) property market panel.
// Read-only contracts on main (server/estate-resale-market.js, server/server.js):
//   GET  /api/estates/market   public  -> { asOfMs, resaleEnabled, marketplaceFeeDrops, feeDisclosure, settlement,
//                                          owners:[{propertyId, owner}], listings:[{ listingId, propertyId, seller, askDrops,
//                                          version, status:'active'|'reserved', createdAt, updatedAt, propertyFacts }] }
//        propertyFacts (#988) = { asOfMs, address, tier, installedUpgrades:[{id,name}], appearance:{label,features},
//                                 baseUnits, eligibleUpgradeUnits, currentRewardUnits } or null
//   GET  /api/estates/history?propertyId=  public -> { propertyId, history:[{ propertyId, fromAcct, toAcct, kind, priceDrops, txHash, at }] }
//   POST /api/estates/resale/list     { propertyId, askDrops, approveTransfer:true }   (Bearer session)
//   POST /api/estates/resale/reprice  { listingId, askDrops, approveTransfer:true }
//   POST /api/estates/resale/cancel   { listingId }
//   POST /api/estates/resale/reserve  { listingId } -> { reservation:{ reservationId, listingId, propertyId, destination,
//                                                        amountDrops, memoType, memoData, expiresAt } }
//   POST /api/estates/resale/payment/start   { reservationId } -> { uuid, qr, deeplink, reservationId }
//   POST /api/estates/resale/payment/confirm { reservationId } -> 200 settled | 202 pending | 400 error
//   Errors: 401 sign_in_with_xaman, 409 estate_resale_disabled, 429 slow_down, 400 { ok:false, error }.
// Phase 4A (title-versioned market) is built in parallel on the server. This panel reads title versions from
// titleVersion / title_version when present and falls back to the listing version, sends the version the buyer saw
// as expectedTitleVersion/titleVersion on reserve, and maps the 4A-style error codes (title_version_mismatch,
// already_sold, not_listed, listing_canceled) to clear messages.
// Gating: the panel stays hidden and inactive unless GET /api/estates/market reports resaleEnabled === true.
// Safe DOM only: every dynamic string goes through textContent / attributes, never innerHTML.

export const ROOT_ID = 'estates-resale-market';
const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const XAMAN_LINK = /^https:\/\/(xumm\.app|xaman\.app)\//i;
const POLL_MS = 5000, POLL_LIMIT = 60;

export function formatDrops(d) {
  try {
    const v = BigInt(String(d)); if (v < 0n) return '\u2014';
    const w = v / 1000000n, f = (v % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
    return w.toString() + (f ? '.' + f : '') + ' XRP';
  } catch { return '\u2014'; }
}
export function xrpToDrops(x) {
  const m = /^\s*(\d{1,9})(?:\.(\d{1,6}))?\s*$/.exec(String(x ?? ''));
  if (!m) return null;
  const drops = BigInt(m[1]) * 1000000n + BigInt((m[2] || '').padEnd(6, '0') || '0');
  if (drops < 1000000n || drops > 100000000n * 1000000n) return null;   // server MIN/MAX ask
  return drops.toString();
}
export function shortWallet(a) { return typeof a === 'string' && a.length > 12 ? a.slice(0, 6) + '\u2026' + a.slice(-4) : String(a || ''); }
const intOrNull = v => { const n = typeof v === 'string' && /^\d{1,12}$/.test(v) ? Number(v) : v; return Number.isSafeInteger(n) && n >= 0 ? n : null; };
export function titleVersionOf(o) {
  if (!o || typeof o !== 'object') return null;
  for (const k of ['titleVersion', 'title_version', 'listingVersion', 'listing_version', 'version']) { const n = intOrNull(o[k]); if (n !== null) return n; }
  return null;
}
export function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

const ERRORS = {
  title_version_mismatch: 'The title for this property changed since you opened it (stale title version). Refresh the listings and review the property again before buying.',
  stale_title_version: 'The title for this property changed since you opened it (stale title version). Refresh the listings and review the property again before buying.',
  listing_changed: 'This listing changed since you opened it (price or title version). Refresh the listings and review it again.',
  already_sold: 'This property has already been sold.',
  listing_sold: 'This property has already been sold.',
  not_listed: 'This property is no longer listed for sale.',
  listing_not_found: 'This listing no longer exists. Refresh the listings.',
  listing_closed: 'This listing is closed. It may have been sold or canceled.',
  listing_canceled: 'The owner canceled this listing.',
  listing_cancelled: 'The owner canceled this listing.',
  reservation_cancelled: 'The owner canceled this listing, so your reservation ended.',
  reservation_canceled: 'The owner canceled this listing, so your reservation ended.',
  listing_void_owner_changed: 'Ownership changed, so this listing was closed.',
  seller_no_longer_owner: 'The seller no longer owns this property, so the sale cannot complete.',
  listing_reserved: 'Another buyer is completing this purchase right now. Try again shortly.',
  reservation_expired: 'Your reservation expired. Reserve the property again to continue.',
  reservation_not_active: 'This reservation is no longer active (it may have expired or been canceled). Reserve again to continue.',
  reservation_not_found: 'This reservation was not found. Reserve the property again.',
  estate_resale_disabled: 'Owner resales are not activated yet.',
  sign_in_with_xaman: 'Sign in with Xaman or Joey Wallet first.',
  sign_in_required: 'Sign in with Xaman or Joey Wallet first.',
  cannot_buy_own_listing: 'You already own this property.',
  not_property_owner: 'Only the current owner can list or cancel this property.',
  already_listed: 'This property is already listed.',
  invalid_ask: 'Enter an asking price of at least 1 XRP (up to 6 decimals).',
  seller_transfer_authorization_required: 'Tick the box to approve the transfer at this price.',
  seller_transfer_authorization_invalid: 'The owner\u2019s transfer approval no longer matches this listing.',
  payment_already_started: 'A Xaman payment request was already created for this reservation.',
  xaman_unavailable: 'Xaman payment requests are unavailable right now. Try again shortly.',
  xaman_payload_incomplete: 'Xaman did not return a complete payment request. Try again shortly.',
  payment_not_started: 'Start the Xaman payment first.',
  payment_already_used: 'That payment was already used for another purchase.',
  payment_reservation_mismatch: 'The payment did not match this reservation.',
  slow_down: 'Too many requests. Please wait a moment and try again.'
};
export function resaleErrorMessage(code, status) {
  if (code && ERRORS[code]) return ERRORS[code];
  if (status === 401) return ERRORS.sign_in_with_xaman;
  if (status === 429) return ERRORS.slow_down;
  if (status === 409 && !code) return 'This listing changed. Refresh the listings and try again.';
  return 'That did not go through' + (code ? ' (' + String(code).slice(0, 60) + ')' : '') + '. Please refresh and try again.';
}

const CSS = [
  '#' + ROOT_ID + '{border:1px solid #41556c;border-radius:12px;padding:18px;background:#132334;margin:16px 0;color:#edf3fa;box-sizing:border-box;max-width:100%;overflow-wrap:anywhere}',
  '#' + ROOT_ID + '[hidden]{display:none!important}',
  '#' + ROOT_ID + ' *{box-sizing:border-box;max-width:100%}',
  '#' + ROOT_ID + ' h2{color:#ffd49a;margin-top:0}',
  '#' + ROOT_ID + ' h3{margin:0 0 6px}',
  '#' + ROOT_ID + ' p{color:#c1cedd;margin:6px 0}',
  '#' + ROOT_ID + ' .erm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px}',
  '#' + ROOT_ID + ' .erm-card{border:1px solid #41556c;border-radius:12px;padding:14px;background:#192536;min-width:0}',
  '#' + ROOT_ID + ' .erm-muted{font-size:.9rem;color:#b9c6d6}',
  '#' + ROOT_ID + ' .erm-price{font-weight:700;color:#a5e4ba}',
  '#' + ROOT_ID + ' dl{display:grid;grid-template-columns:minmax(0,auto) minmax(0,1fr);gap:4px 10px;margin:8px 0}',
  '#' + ROOT_ID + ' dt{color:#b9c6d6}#' + ROOT_ID + ' dd{margin:0;overflow-wrap:anywhere}',
  '#' + ROOT_ID + ' ol{padding-left:20px;font-size:.9rem}',
  '#' + ROOT_ID + ' button,#' + ROOT_ID + ' input:not([type=checkbox]),#' + ROOT_ID + ' a.erm-link,#' + ROOT_ID + ' .erm-check{min-height:44px}',
  '#' + ROOT_ID + ' button{font:inherit;font-size:16px;padding:10px 14px;border:1px solid #637d98;border-radius:8px;background:#1b2938;color:#fff;cursor:pointer;margin:4px 6px 4px 0}',
  '#' + ROOT_ID + ' button.erm-primary{background:#ffb45b;color:#241508;border-color:#ffe0b4;font-weight:700}',
  '#' + ROOT_ID + ' button:disabled{opacity:.6;cursor:not-allowed}',
  '#' + ROOT_ID + ' input:not([type=checkbox]){font:inherit;font-size:16px;width:100%;min-width:0;padding:10px;border:1px solid #637d98;border-radius:8px;background:#1b2938;color:#fff}',
  '#' + ROOT_ID + ' label{display:grid;gap:6px;margin:6px 0}',
  '#' + ROOT_ID + ' .erm-check{display:flex;align-items:center;gap:10px}',
  '#' + ROOT_ID + ' .erm-check input{width:24px;height:24px;flex:0 0 24px}',
  '#' + ROOT_ID + ' .erm-error{border:1px solid #ff7b7b;background:#3a1a1f;color:#ffd6d6;border-radius:8px;padding:10px;font-weight:600}',
  '#' + ROOT_ID + ' .erm-ok{color:#a5e4ba;font-weight:700}',
  '#' + ROOT_ID + ' .erm-preview{border:1px dashed #4a9fff;border-radius:10px;padding:12px;margin-top:8px}',
  '#' + ROOT_ID + ' .erm-owner{border-top:1px solid #2a3a4f;margin-top:16px;padding-top:10px}',
  '#' + ROOT_ID + ' .erm-actions{display:flex;flex-wrap:wrap}',
  '#' + ROOT_ID + ' a.erm-link{display:inline-flex;align-items:center;padding:10px 0;color:#a7d3ff}',
  '#' + ROOT_ID + ' img.erm-qr{display:block;width:min(220px,100%);height:auto;background:#fff;padding:8px;border-radius:10px}',
  '.erm-modal-backdrop{position:fixed;inset:0;z-index:1700;display:grid;place-items:center;background:rgba(3,7,13,.85);padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));box-sizing:border-box}',
  '.erm-modal{box-sizing:border-box;width:min(480px,100%);max-height:100%;overflow-y:auto;overflow-x:hidden;background:#132334;color:#edf3fa;border:1px solid #637d98;border-radius:16px;padding:18px}',
  '.erm-modal *{box-sizing:border-box;max-width:100%}',
  '.erm-modal h2{margin-top:0;color:#ffd49a}',
  '.erm-modal dl{display:grid;grid-template-columns:minmax(0,auto) minmax(0,1fr);gap:4px 10px}',
  '.erm-modal dt{color:#b9c6d6}.erm-modal dd{margin:0;overflow-wrap:anywhere}',
  '.erm-modal button,.erm-modal a.erm-link{min-height:44px}',
  '.erm-modal button{font:inherit;font-size:16px;padding:10px 14px;border:1px solid #637d98;border-radius:8px;background:#1b2938;color:#fff;cursor:pointer;margin:4px 6px 4px 0}',
  '.erm-modal button.erm-primary{background:#ffb45b;color:#241508;border-color:#ffe0b4;font-weight:700}',
  '.erm-modal button:disabled{opacity:.6;cursor:not-allowed}',
  '.erm-modal .erm-actions{display:flex;flex-wrap:wrap}',
  '.erm-modal .erm-error{border:1px solid #ff7b7b;background:#3a1a1f;color:#ffd6d6;border-radius:8px;padding:10px;font-weight:600}',
  '.erm-modal .erm-ok{color:#a5e4ba;font-weight:700}',
  '.erm-modal .erm-countdown{font:700 22px ui-monospace,Menlo,monospace;color:#ffe0b1}',
  '.erm-modal a.erm-link{display:inline-flex;align-items:center;color:#a7d3ff}',
  '.erm-modal img.erm-qr{display:block;width:min(220px,100%);height:auto;background:#fff;padding:8px;border-radius:10px}',
  '@media(max-width:500px){#' + ROOT_ID + '{padding:14px}#' + ROOT_ID + ' dl,.erm-modal dl{grid-template-columns:1fr}}'
].join('\n');

function defaultApi(win) {
  const h = win?.location?.hostname || '';
  return /localhost|127\.0\.0\.1|fly\.dev$/.test(h) ? win.location.origin : 'https://burn-city-game.fly.dev';
}

export function mountEstatesResaleMarketUi({ doc = document, fetcher = fetch, storage = localStorage, api, win = doc.defaultView || globalThis,
  joey = null, now = () => Date.now(), pollMs = POLL_MS, tickMs = 1000, mountPoint = null } = {}) {
  if (doc.getElementById(ROOT_ID)) return null;
  api = (api || defaultApi(win)).replace(/\/$/, '');
  const el = (tag, text, cls) => { const e = doc.createElement(tag); if (text !== undefined && text !== null) e.textContent = String(text); if (cls) e.className = cls; return e; };
  const btn = (label, fn, { primary = false, testid } = {}) => { const b = el('button', label, primary ? 'erm-primary' : null); b.type = 'button'; if (testid) b.dataset.testid = testid; if (fn) b.addEventListener('click', fn); return b; };
  const read = k => { try { return storage.getItem(k) || ''; } catch { return ''; } };
  const token = () => read('bcToken');
  const me = () => { const a = read('bcAcct'); return token() && ACCOUNT.test(a) ? a : ''; };

  if (!doc.getElementById('estatesResaleMarketStyle')) { const s = el('style'); s.id = 'estatesResaleMarketStyle'; s.textContent = CSS; doc.head.append(s); }
  const root = el('section'); root.id = ROOT_ID; root.hidden = true; root.dataset.enabled = 'false';
  root.setAttribute('aria-label', 'P2P property market');
  (mountPoint || doc.body).append(root);

  const state = { enabled: false, market: null, listings: [], owners: [], history: new Map(), modal: null };
  const timers = new Set();
  const later = (fn, ms) => { const id = win.setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const every = (fn, ms) => { const id = win.setInterval(fn, ms); timers.add(id); return id; };
  const clear = id => { win.clearTimeout(id); win.clearInterval(id); timers.delete(id); };

  async function call(path, body) {
    const auth = token();
    try {
      const r = await fetcher(api + '/api/estates' + path, { method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store',
        headers: { ...(auth ? { authorization: 'Bearer ' + auth } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      let data = {}; try { data = await r.json(); } catch {}
      return { status: r.status, data: data && typeof data === 'object' ? data : {} };
    } catch { return { status: 0, data: { error: 'network_error' } }; }
  }

  async function loadHistory(propertyId) {
    const { data } = await call('/history?propertyId=' + encodeURIComponent(propertyId));
    const h = Array.isArray(data.history) ? data.history : [];
    state.history.set(propertyId, h);
    return h;
  }

  function factBlock(listing) {
    const f = listing.propertyFacts && typeof listing.propertyFacts === 'object' ? listing.propertyFacts : null;
    const box = el('section'); box.setAttribute('aria-label', 'Property fact sheet'); box.dataset.testid = 'fact-sheet';
    box.append(el('h4', 'Verified property fact sheet'));
    const dl = el('dl');
    const row = (k, v, key) => { const dd = el('dd', v); if (key) dd.dataset.fact = key; dl.append(el('dt', k), dd); };
    row('Property ID', listing.propertyId, 'propertyId');
    if (f?.address) row('Address', f.address, 'address');
    row('Tier', f?.tier ? String(f.tier) : 'Unavailable', 'tier');
    row('Asking price', formatDrops(listing.askDrops), 'ask');
    const tv = titleVersionOf(listing);
    row('Title version', tv === null ? 'Unavailable' : String(tv), 'titleVersion');
    const ups = Array.isArray(f?.installedUpgrades) ? f.installedUpgrades.map(u => typeof u?.name === 'string' ? u.name : '').filter(Boolean) : null;
    row('Installed upgrades', ups ? (ups.length ? ups.join(', ') : 'None recorded') : 'Unavailable', 'upgrades');
    const feats = Array.isArray(f?.appearance?.features) ? f.appearance.features.filter(x => typeof x === 'string') : [];
    const yard = typeof listing.yardSummary === 'string' ? listing.yardSummary : typeof f?.yardSummary === 'string' ? f.yardSummary
      : f?.appearance?.label ? 'Exterior: ' + f.appearance.label + (feats.length ? ' (' + feats.join(', ') + ')' : '') : 'Unavailable';
    row('Yard summary', yard, 'yard');
    if (f && Number.isSafeInteger(f.currentRewardUnits)) row('Current reward weight', f.currentRewardUnits + ' units (' + f.baseUnits + ' base + ' + f.eligibleUpgradeUnits + ' eligible upgrade)', 'reward');
    box.append(dl);
    const hist = el('div'); hist.dataset.fact = 'history';
    hist.append(el('h4', 'Verified ownership history'));
    const list = state.history.get(listing.propertyId);
    if (!list) hist.append(el('p', 'Loading history\u2026', 'erm-muted'));
    else if (!list.length) hist.append(el('p', 'No recorded transfers yet.', 'erm-muted'));
    else {
      const ol = el('ol');
      for (const h of list) {
        const when = Number.isFinite(h?.at) ? new Date(h.at).toLocaleDateString() : '';
        const kind = h?.kind === 'primary' ? 'Primary purchase' : h?.kind === 'resale' ? 'Resale' : String(h?.kind || 'Transfer');
        const li = el('li', [when, kind + ' to ' + shortWallet(h?.toAcct), formatDrops(h?.priceDrops)].filter(Boolean).join(' \u00b7 '));
        if (typeof h?.txHash === 'string') li.title = 'tx ' + h.txHash;
        ol.append(li);
      }
      hist.append(ol);
    }
    box.append(hist);
    return box;
  }

  function render() {
    root.replaceChildren();
    if (!state.enabled) { root.hidden = true; root.dataset.enabled = 'false'; return; }
    root.hidden = false; root.dataset.enabled = 'true';
    const who = me();
    root.append(el('h2', 'P2P property market'));
    const status = el('p', state.listings.length + ' propert' + (state.listings.length === 1 ? 'y' : 'ies') + ' listed by owners. ' +
      (state.market?.feeDisclosure || 'No marketplace fee. XRPL network fees apply.'), 'erm-muted');
    status.dataset.testid = 'market-status'; status.setAttribute('role', 'status');
    const refresh = btn('Refresh listings', () => load(), { testid: 'refresh' });
    root.append(status, refresh);
    const grid = el('div', null, 'erm-grid'); grid.dataset.testid = 'listings';
    for (const l of state.listings) {
      const card = el('article', null, 'erm-card'); card.dataset.listingId = l.listingId; card.dataset.propertyId = l.propertyId;
      card.append(el('h3', l.propertyFacts?.address || l.propertyId), el('p', 'Asking ' + formatDrops(l.askDrops), 'erm-price'),
        el('p', 'Seller ' + shortWallet(l.seller), 'erm-muted'),
        el('p', l.status === 'reserved' ? 'A buyer is completing payment' : 'Listed', 'erm-muted'));
      card.append(factBlock(l));
      const out = el('div'); out.setAttribute('role', 'status'); out.setAttribute('aria-live', 'polite');
      if (who && l.seller === who) {
        card.append(el('p', 'Your listing', 'erm-ok'));
        card.append(btn('Cancel listing', () => cancelListing(l, out), { testid: 'cancel-listing' }));
      } else {
        const b = btn('Buy for ' + formatDrops(l.askDrops), () => openBuyer(l, b), { primary: true, testid: 'buy' });
        b.disabled = l.status !== 'active';
        if (!who) card.append(el('p', 'Sign in with Xaman or Joey Wallet to buy.', 'erm-muted'));
        card.append(b);
      }
      card.append(out);
      grid.append(card);
    }
    if (!state.listings.length) grid.append(el('p', 'No properties are listed by owners right now.', 'erm-muted'));
    root.append(grid);
    if (who && state.owners.some(o => o && o.owner === who)) root.append(ownerSection(who));
  }

  // ---- owner controls ----
  function ownerSection(who) {
    const sec = el('section', null, 'erm-owner'); sec.dataset.testid = 'owner-controls';
    sec.append(el('h3', 'Your properties'));
    const owned = state.owners.filter(o => o && o.owner === who);
    if (!owned.length) { sec.append(el('p', 'This wallet does not own any Estates properties.', 'erm-muted')); return sec; }
    for (const o of owned) {
      const row = el('div', null, 'erm-card'); row.dataset.ownedProperty = o.propertyId;
      const listing = state.listings.find(l => l.propertyId === o.propertyId && l.seller === who);
      row.append(el('strong', o.propertyId));
      const slot = el('div'); const msg = el('p', '', 'erm-muted'); msg.setAttribute('role', 'status');
      if (listing) {
        row.append(el('p', 'Listed at ' + formatDrops(listing.askDrops) + ' \u00b7 title version ' + (titleVersionOf(listing) ?? '\u2014'), 'erm-muted'));
        row.append(btn('Cancel listing', () => cancelListing(listing, msg), { testid: 'owner-cancel' }));
      } else {
        row.append(btn('List for sale', () => { slot.childElementCount ? slot.replaceChildren() : slot.replaceChildren(listForm(o.propertyId, slot)); }, { testid: 'list-for-sale' }));
      }
      row.append(slot, msg);
      sec.append(row);
    }
    return sec;
  }

  function listForm(propertyId, slot) {
    const f = el('form', null, 'erm-preview'); f.dataset.testid = 'list-form';
    const price = el('input'); price.inputMode = 'decimal'; price.autocomplete = 'off'; price.dataset.testid = 'ask-input';
    const lab = el('label', 'Asking price (XRP)'); lab.append(price);
    const ok = el('input'); ok.type = 'checkbox'; ok.dataset.testid = 'approve-transfer';
    const chk = el('label', null, 'erm-check'); chk.append(ok, el('span', 'I approve transferring this property to the buyer who pays this exact price to my wallet.'));
    const review = btn('Review listing', null, { primary: true, testid: 'review-listing' }); review.type = 'submit';
    const msg = el('p', '', 'erm-error'); msg.hidden = true; msg.setAttribute('role', 'alert');
    f.append(lab, chk, review, msg);
    f.addEventListener('submit', e => {
      e.preventDefault();
      const askDrops = xrpToDrops(price.value);
      if (!askDrops) { msg.hidden = false; msg.textContent = ERRORS.invalid_ask; return; }
      if (!ok.checked) { msg.hidden = false; msg.textContent = ERRORS.seller_transfer_authorization_required; return; }
      slot.replaceChildren(listPreview(propertyId, askDrops, slot));
    });
    return f;
  }

  function listPreview(propertyId, askDrops, slot) {
    const p = el('div', null, 'erm-preview'); p.dataset.testid = 'list-preview';
    p.append(el('h4', 'Confirm listing'));
    const dl = el('dl');
    const row = (k, v, key) => { const dd = el('dd', v); dd.dataset.preview = key; dl.append(el('dt', k), dd); };
    const fee = state.market?.marketplaceFeeDrops ?? '0';
    let net = askDrops; try { net = (BigInt(askDrops) - BigInt(String(fee))).toString(); } catch {}
    row('Property ID', propertyId, 'propertyId');
    row('Asking price', formatDrops(askDrops), 'ask');
    row('Marketplace fee', formatDrops(fee), 'fee');
    row('You receive', formatDrops(net) + ' (before XRPL network fees)', 'net');
    row('Title version', '1 (new listing)', 'titleVersion');
    p.append(dl, el('p', state.market?.feeDisclosure || 'No marketplace fee. XRPL network fees apply.', 'erm-muted'));
    const msg = el('p', '', 'erm-error'); msg.hidden = true; msg.setAttribute('role', 'alert');
    const confirm = btn('Confirm listing', async () => {
      confirm.disabled = true;
      const r = await call('/resale/list', { propertyId, askDrops, approveTransfer: true });
      if (r.data.ok) { slot.replaceChildren(); await load(); return; }
      confirm.disabled = false; msg.hidden = false; msg.textContent = resaleErrorMessage(r.data.error, r.status);
    }, { primary: true, testid: 'confirm-listing' });
    const back = btn('Back', () => slot.replaceChildren(listForm(propertyId, slot)), { testid: 'preview-back' });
    const actions = el('div', null, 'erm-actions'); actions.append(confirm, back);
    p.append(actions, msg);
    return p;
  }

  async function cancelListing(listing, out) {
    out.hidden = false; out.className = 'erm-muted'; out.textContent = 'Canceling listing\u2026';
    const r = await call('/resale/cancel', { listingId: listing.listingId });
    if (r.data.ok) { await load(); const s = [...root.querySelectorAll('[data-owned-property]')].find(e => e.dataset.ownedProperty === listing.propertyId)?.querySelector('[role=status]'); if (s) { s.className = 'erm-ok'; s.textContent = 'Listing canceled.'; } return; }
    out.className = 'erm-error'; out.textContent = resaleErrorMessage(r.data.error, r.status);
  }

  // ---- buyer flow ----
  function closeModal() {
    const m = state.modal; if (!m) return;
    state.modal = null; m.closed = true;
    for (const id of m.timers) clear(id);
    m.backdrop.remove(); doc.removeEventListener('keydown', m.onKey, true);
    if (m.opener?.isConnected) m.opener.focus?.({ preventScroll: true });
  }

  function showError(m, code, status) {
    m.error.hidden = false; m.error.dataset.error = String(code || status || 'unknown');
    m.error.textContent = resaleErrorMessage(code, status);
  }

  async function openBuyer(listing, opener) {
    closeModal();
    const backdrop = el('div', null, 'erm-modal-backdrop'); backdrop.dataset.testid = 'buyer-modal';
    const card = el('div', null, 'erm-modal'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'ermBuyerTitle');
    const title = el('h2', 'Buy ' + (listing.propertyFacts?.address || listing.propertyId)); title.id = 'ermBuyerTitle';
    card.append(title);
    const m = { backdrop, card, listing, opener, timers: [], closed: false, reservation: null, seenVersion: titleVersionOf(listing) };
    m.onKey = e => { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } };
    backdrop.addEventListener('pointerdown', e => { if (e.target === backdrop) closeModal(); });
    doc.addEventListener('keydown', m.onKey, true);
    m.error = el('p', '', 'erm-error'); m.error.hidden = true; m.error.setAttribute('role', 'alert'); m.error.dataset.testid = 'buyer-error';
    m.status = el('p', '', 'erm-muted'); m.status.setAttribute('role', 'status'); m.status.setAttribute('aria-live', 'polite');
    backdrop.append(card); doc.body.append(backdrop); state.modal = m;

    const dl = el('dl');
    const row = (k, v, key) => { const dd = el('dd', v); dd.dataset.buy = key; dl.append(el('dt', k), dd); };
    row('Property ID', listing.propertyId, 'propertyId');
    row('Price', formatDrops(listing.askDrops), 'amount');
    row('Title version', m.seenVersion === null ? 'Unavailable' : String(m.seenVersion), 'titleVersion');
    row('Seller', shortWallet(listing.seller), 'seller');
    card.append(dl);

    if (!me()) {
      m.error.hidden = false; m.error.dataset.error = 'sign_in_required'; m.error.textContent = ERRORS.sign_in_required;
      card.append(m.error, btn('Close', closeModal, { testid: 'buyer-close' }));
      return;
    }
    m.status.textContent = 'Reserving this property for you\u2026';
    card.append(m.status, m.error);
    const body = { listingId: listing.listingId };
    if (m.seenVersion !== null) { body.expectedTitleVersion = m.seenVersion; body.titleVersion = m.seenVersion; }
    const r = await call('/resale/reserve', body);
    if (m.closed) return;
    if (!r.data.ok || !r.data.reservation) {
      m.status.textContent = '';
      showError(m, r.data.error, r.status);
      const refresh = btn('Refresh listings', async () => { closeModal(); await load(); }, { testid: 'buyer-refresh' });
      card.append(refresh, btn('Close', closeModal, { testid: 'buyer-close' }));
      return;
    }
    const res = r.data.reservation; m.reservation = res;
    const amount = res.amountDrops ?? listing.askDrops;
    card.querySelector('[data-buy=amount]').textContent = formatDrops(amount);
    const rv = titleVersionOf(res); if (rv !== null) { m.seenVersion = rv; card.querySelector('[data-buy=titleVersion]').textContent = String(rv); }
    if (res.destination) card.querySelector('[data-buy=seller]').textContent = shortWallet(res.destination);
    const cd = el('p', '', 'erm-countdown'); cd.dataset.testid = 'expiry-countdown'; cd.setAttribute('aria-label', 'Reservation time left');
    card.append(el('span', 'Reservation expires in ', 'erm-muted'), cd);
    const expiresAt = Number(res.expiresAt);
    const tick = () => {
      if (m.closed) return;
      const left = Number.isFinite(expiresAt) ? expiresAt - now() : 0;
      cd.textContent = formatCountdown(left);
      if (left <= 0) {
        clear(m.tick); m.expired = true;
        for (const b of card.querySelectorAll('[data-pay]')) b.disabled = true;
        showError(m, 'reservation_expired');
      }
    };
    tick(); m.tick = every(tick, tickMs);
    m.status.textContent = 'Reserved. Pay the seller directly from your signed-in wallet. Ownership moves only after the payment is validated on the XRPL.';
    const pay = el('div', null, 'erm-actions'); pay.dataset.testid = 'pay-options';
    const xaman = btn('Pay with Xaman', () => payWithXaman(m, pay), { primary: true, testid: 'pay-xaman' }); xaman.dataset.pay = 'xaman';
    const joeyBtn = btn('Pay with Joey Wallet', () => payWithJoey(m), { testid: 'pay-joey' }); joeyBtn.dataset.pay = 'joey';
    pay.append(xaman, joeyBtn);
    m.payBox = el('div'); m.payBox.dataset.testid = 'pay-box';
    card.append(pay, m.payBox, btn('Close', closeModal, { testid: 'buyer-close' }));
    xaman.focus?.({ preventScroll: true });
  }

  async function payWithXaman(m, pay) {
    if (m.expired || m.closed) return;
    for (const b of pay.querySelectorAll('button')) b.disabled = true;
    m.error.hidden = true; m.payBox.replaceChildren(); m.status.textContent = 'Creating your Xaman payment request\u2026';
    const p = await call('/resale/payment/start', { reservationId: m.reservation.reservationId });
    if (m.closed) return;
    if (!p.data.ok) { for (const b of pay.querySelectorAll('button')) b.disabled = !!m.expired; showError(m, p.data.error, p.status); return; }
    const amount = formatDrops(m.reservation.amountDrops ?? m.listing.askDrops);
    m.payBox.append(el('p', 'Approve exactly ' + amount + ' to ' + shortWallet(m.reservation.destination || m.listing.seller) + ' in Xaman.'));
    if (typeof p.data.qr === 'string' && /^https:\/\//i.test(p.data.qr)) { const img = el('img', null, 'erm-qr'); img.src = p.data.qr; img.alt = 'Xaman QR code for this payment'; img.referrerPolicy = 'no-referrer'; m.payBox.append(img); }
    if (typeof p.data.deeplink === 'string' && XAMAN_LINK.test(p.data.deeplink)) { const a = el('a', 'Open Xaman', 'erm-link'); a.href = p.data.deeplink; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.testid = 'xaman-link'; m.payBox.append(a); }
    m.status.textContent = 'Waiting for your Xaman signature and ledger validation\u2026';
    const poll = async n => {
      if (m.closed) return;
      const c = await call('/resale/payment/confirm', { reservationId: m.reservation.reservationId });
      if (m.closed) return;
      if (c.data.ok) { m.status.className = 'erm-ok'; m.status.textContent = 'Purchase confirmed on the XRPL. The property is now yours.'; m.payBox.replaceChildren(); await load(); return; }
      if (c.data.pending || c.status === 202) {
        if (n + 1 >= POLL_LIMIT) { m.status.textContent = 'Still waiting for the ledger. Refresh later; your reservation is tracked.'; return; }
        m.timers.push(later(() => poll(n + 1), pollMs)); return;
      }
      m.status.textContent = ''; showError(m, c.data.error, c.status);
    };
    m.timers.push(later(() => poll(0), pollMs));
  }

  async function payWithJoey(m) {
    if (m.expired || m.closed) return;
    m.error.hidden = true;
    let helper = joey;
    if (!helper) { try { helper = await import('./estates-joey-wallet.mjs'); } catch { helper = null; } }
    if (m.closed) return;
    if (!helper || typeof helper.openEstateJoeyPayment !== 'function') { showError(m, 'joey_unavailable'); m.error.textContent = 'Joey Wallet is unavailable in this build. Use Xaman instead.'; return; }
    m.status.textContent = 'Opening Joey Wallet\u2026';
    try {
      await helper.openEstateJoeyPayment({ api, reservationId: m.reservation.reservationId, doc, fetcher, storage, win });
      if (!m.closed) m.status.textContent = 'Joey checks a payment as evidence only. Ownership moves after the Estates settlement confirms it; refresh to see the result.';
    } catch (e) { if (!m.closed) { m.status.textContent = ''; m.error.hidden = false; m.error.textContent = 'Joey Wallet could not be opened. Use Xaman instead.'; } }
  }

  async function load() {
    const r = await call('/market');
    const data = r.data;
    const enabled = r.status === 200 && data.resaleEnabled === true && data.enabled !== false;
    state.enabled = enabled;
    if (!enabled) { state.listings = []; state.market = null; closeModal(); render(); return false; }
    state.market = data;
    state.listings = (Array.isArray(data.listings) ? data.listings : []).filter(l => l && typeof l.listingId === 'string' && typeof l.propertyId === 'string');
    state.owners = Array.isArray(data.owners) ? data.owners : [];
    await Promise.all(state.listings.map(l => loadHistory(l.propertyId)));
    render();
    return true;
  }

  const onWallet = () => { if (state.enabled) void load(); };
  win.addEventListener?.('bc:wallet-changed', onWallet);
  win.addEventListener?.('storage', onWallet);

  return { root, load, closeModal, state: () => ({ enabled: state.enabled, listings: state.listings.length, signedIn: me() }) };
}

if (typeof document !== 'undefined' && document.getElementById && !globalThis.__ESTATES_RESALE_MARKET_NO_AUTOMOUNT__) {
  const start = () => { const ui = mountEstatesResaleMarketUi(); if (ui) void ui.load(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}
