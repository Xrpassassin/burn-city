// Estates Phase 5B: standalone 2-slot payout preferences + pool funding breakdown + DEV pool proposal panel.
// Routes this panel calls (Phase 5A server modules are built in parallel, so every response is read defensively):
//   GET  /api/estates/payout-preferences          -> feature flags, signed-in owner's slots, approved project tokens, pools
//   POST /api/estates/payout-preferences          { slot1:'IMG'|'XRP', slot2:'XRP'|'DEV', slot2TokenId?, slot2Issuer?, slot2Currency? }
//   GET  /api/estates/dev-pools                   -> approved PLX/project-token 50/50 pools, own proposals, DEV eligibility, checks
//   POST /api/estates/dev-pools/propose           { issuer, currency, note? }
// Requests carry the Estates session as Authorization: Bearer <localStorage bcToken>, like the other Estates panels.
// Gating: hidden and inactive unless at least one probe answers 200 (visitor-safe) or 401 (feature exists, sign-in needed),
// and neither answer says enabled/featureEnabled === false (or *Disabled === true).
// Whenever payoutsEnabled !== true the badge "Payouts & live pool routing disabled until separately approved" is shown and
// saved choices are labeled as preferences/preview only.
// Safe DOM only: dynamic strings go through textContent / form values, never innerHTML.

export const ROOT_ID = 'estates-payout-prefs';
export const DISABLED_BADGE = 'Payouts & live pool routing disabled until separately approved';
export const BASE_POOLS = ['IMG/RLUSD', 'IMG/XRP', 'IMG/PLX'];
export const DEV_MIN_SPEND_XRP = 75;
export const NOTE_MAX = 280;
const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const CUR3 = /^[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}$/;
const CURHEX = /^[0-9A-Fa-f]{40}$/;
const SIGNIN = 'Sign in with Xaman or Joey Wallet to edit payout preferences or propose a DEV pool.';

export function isClassicAddress(a) { return typeof a === 'string' && ACCOUNT.test(a.trim()); }
export function normalizeCurrency(c) {
  if (typeof c !== 'string') return null;
  const s = c.trim();
  if (CURHEX.test(s)) { const h = s.toUpperCase(); return /^0{40}$/.test(h) ? null : h; }
  if (CUR3.test(s) && s.toUpperCase() !== 'XRP') return s;
  return null;
}
export function displayCurrency(c) {
  if (typeof c !== 'string') return '';
  if (CURHEX.test(c)) {
    const bytes = c.match(/../g).map(h => parseInt(h, 16));
    const txt = String.fromCharCode(...bytes).replace(/\0+$/, '');
    if (/^[\x21-\x7e]{1,20}$/.test(txt)) return txt;
    return c.slice(0, 6) + '\u2026' + c.slice(-4);
  }
  return c;
}
export function shortWallet(a) { return typeof a === 'string' && a.length > 12 ? a.slice(0, 6) + '\u2026' + a.slice(-4) : String(a || ''); }

const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : null;
const firstOf = (o, keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
const arrOf = (o, keys) => { const v = firstOf(o, keys); return Array.isArray(v) ? v : null; };
const boolOf = (o, keys) => { const v = firstOf(o, keys); return typeof v === 'boolean' ? v : undefined; };
const str = v => typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';

export function featureOff(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.enabled === false || data.featureEnabled === false) return true;
  if (data.preferencesEnabled === false || data.devPoolsEnabled === false) return true;
  if (data.disabled === true) return true;
  return false;
}

function tokenEntry(t) {
  if (typeof t === 'string') return t ? { id: t, currency: t, issuer: '', label: '' } : null;
  const o = obj(t); if (!o) return null;
  const currency = str(firstOf(o, ['currency', 'currencyCode', 'code', 'asset', 'symbol']));
  const issuer = str(firstOf(o, ['issuer', 'issuerAddress', 'issuer_address']));
  const id = str(firstOf(o, ['id', 'tokenId', 'token_id', 'projectId'])) || (issuer && currency ? issuer + ':' + currency : currency);
  if (!id && !currency) return null;
  return { id, currency, issuer, label: str(firstOf(o, ['label', 'name', 'projectName', 'project'])) };
}

function normalizeSlotToken(v) {
  if (!v) return null;
  if (typeof v === 'string') return v.toUpperCase() === 'XRP' ? null : { id: v, currency: '', issuer: '', label: '' };
  return tokenEntry(v);
}

export function readSlots(data) {
  const d = obj(data) || {};
  const p = obj(firstOf(d, ['preferences', 'payoutPreferences', 'slots', 'payoutSlots'])) || d;
  const s1raw = firstOf(p, ['slot1', 'slot1Asset', 'slot1Currency', 'base', 'basePool', 'combinedPools', 'basePools']);
  const s1 = typeof s1raw === 'object' ? str(firstOf(s1raw || {}, ['asset', 'currency', 'choice'])) : str(s1raw);
  const s2raw = firstOf(p, ['slot2', 'slot2Asset', 'slot2Currency', 'project', 'projectPool', 'connectedProject']);
  let slot2 = '', tok = null;
  if (typeof s2raw === 'object' && s2raw) {
    const choice = str(firstOf(s2raw, ['choice', 'asset', 'kind', 'type'])).toUpperCase();
    tok = normalizeSlotToken(firstOf(s2raw, ['token', 'projectToken'])) || (s2raw.issuer || s2raw.tokenId ? tokenEntry(s2raw) : null);
    slot2 = choice === 'XRP' ? 'XRP' : (tok || choice === 'DEV' || choice === 'PROJECT' || choice === 'TOKEN') ? 'DEV' : '';
  } else {
    const s2 = str(s2raw);
    slot2 = s2.toUpperCase() === 'XRP' ? 'XRP' : s2 ? 'DEV' : '';
    if (slot2 === 'DEV' && s2.toUpperCase() !== 'DEV' && s2.toUpperCase() !== 'PROJECT') tok = { id: s2, currency: s2, issuer: '', label: '' };
  }
  const tid = str(firstOf(p, ['slot2TokenId', 'slot2_token_id', 'projectTokenId']));
  const iss = str(firstOf(p, ['slot2Issuer', 'slot2_issuer', 'projectIssuer']));
  const cur = str(firstOf(p, ['slot2Currency', 'slot2_currency', 'projectCurrency']));
  if (!tok && (tid || iss || cur)) tok = { id: tid || (iss && cur ? iss + ':' + cur : cur), currency: cur, issuer: iss, label: '' };
  if (!slot2 && tok) slot2 = 'DEV';
  const updatedAt = firstOf(p, ['updatedAt', 'updated_at', 'savedAt']) ?? firstOf(d, ['updatedAt', 'savedAt']) ?? null;
  return { slot1: s1.toUpperCase() === 'XRP' ? 'XRP' : s1.toUpperCase() === 'IMG' ? 'IMG' : '', slot2, token: slot2 === 'DEV' ? tok : null, updatedAt };
}

function poolLabel(p) {
  if (typeof p === 'string') return p;
  const o = obj(p); if (!o) return '';
  const pair = str(firstOf(o, ['pair', 'pool', 'name', 'label']));
  if (pair) return pair;
  const a = str(firstOf(o, ['asset1', 'currencyA', 'base'])), b = str(firstOf(o, ['asset2', 'currencyB', 'quote']));
  return a && b ? displayCurrency(a) + '/' + displayCurrency(b) : '';
}
function poolInfo(p) {
  const o = obj(p) || {};
  const share = firstOf(o, ['shareBps', 'weightBps', 'splitBps', 'share', 'weight', 'allocationBps', 'percent']);
  let shareText = '';
  if (share !== undefined) {
    const n = Number(share);
    if (Number.isFinite(n)) shareText = /bps/i.test(Object.keys(o).find(k => o[k] === share) || '') || n > 100 ? (n / 100) + '%' : n + '%';
  }
  return { label: poolLabel(p), share: shareText, status: str(firstOf(o, ['status', 'state'])) };
}

export function normalizeChecks(src) {
  const out = {};
  let c = src;
  if (Array.isArray(c)) c = Object.fromEntries(c.filter(x => obj(x)).map(x => [str(firstOf(x, ['name', 'check', 'id', 'key'])).toLowerCase(), x]));
  c = obj(c); if (!c) return out;
  const inner = obj(firstOf(c, ['checks', 'checkResults', 'results']));
  if (inner) c = inner;
  for (const name of ['eligibility', 'liquidity', 'reserve', 'treasury']) {
    let v = firstOf(c, [name, name + 'Check', name + '_check']);
    if (v === undefined) continue;
    let status = 'pending', detail = '';
    if (typeof v === 'boolean') status = v ? 'pass' : 'fail';
    else if (typeof v === 'string') status = v;
    else if (obj(v)) {
      const ok = boolOf(v, ['ok', 'pass', 'passed', 'eligible']);
      status = ok !== undefined ? (ok ? 'pass' : 'fail') : str(firstOf(v, ['status', 'state', 'result'])) || 'pending';
      detail = str(firstOf(v, ['detail', 'reason', 'message', 'note']));
    }
    status = String(status).toLowerCase();
    status = /^(pass|passed|ok|approved|true|eligible|met)$/.test(status) ? 'pass'
      : /^(fail|failed|rejected|false|ineligible|not_met|denied)$/.test(status) ? 'fail'
      : /^(pending|checking|unknown|review|in_review|submitted)?$/.test(status) ? 'pending' : status;
    out[name] = { status, detail };
  }
  return out;
}

function poolRecord(p) {
  const o = obj(p) || {};
  const tok = tokenEntry(firstOf(o, ['token', 'projectToken', 'project'])) || tokenEntry({ currency: firstOf(o, ['currency', 'projectCurrency']),
    issuer: firstOf(o, ['issuer', 'projectIssuer']), label: firstOf(o, ['label', 'name', 'projectName']) }) || { id: '', currency: '', issuer: '', label: '' };
  return { id: str(firstOf(o, ['id', 'poolId', 'proposalId'])), currency: tok.currency, issuer: tok.issuer, label: tok.label,
    status: str(firstOf(o, ['status', 'state'])), split: str(firstOf(o, ['split', 'ratio'])) || '50/50',
    checks: normalizeChecks(o), createdAt: firstOf(o, ['createdAt', 'submittedAt', 'proposedAt']) ?? null };
}

const CSS = [
  '#' + ROOT_ID + '{border:1px solid #41556c;border-radius:12px;padding:18px;background:#132334;margin:16px 0;color:#edf3fa;box-sizing:border-box;max-width:100%;overflow-wrap:anywhere}',
  '#' + ROOT_ID + '[hidden]{display:none!important}',
  '#' + ROOT_ID + ' *{box-sizing:border-box;max-width:100%}',
  '#' + ROOT_ID + ' h2{color:#ffd49a;margin-top:0}',
  '#' + ROOT_ID + ' h3{margin:14px 0 6px}',
  '#' + ROOT_ID + ' h4{margin:10px 0 4px}',
  '#' + ROOT_ID + ' p{color:#c1cedd;margin:6px 0}',
  '#' + ROOT_ID + ' .epp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}',
  '#' + ROOT_ID + ' .epp-card{border:1px solid #41556c;border-radius:12px;padding:14px;background:#192536;min-width:0}',
  '#' + ROOT_ID + ' .epp-muted{font-size:.9rem;color:#b9c6d6}',
  '#' + ROOT_ID + ' .epp-badge{border:1px solid #ffcf70;background:#3a2c12;color:#ffe3a8;border-radius:8px;padding:10px;font-weight:700;margin:8px 0}',
  '#' + ROOT_ID + ' button,#' + ROOT_ID + ' select,#' + ROOT_ID + ' input,#' + ROOT_ID + ' textarea{min-height:44px}',
  '#' + ROOT_ID + ' button{font:inherit;font-size:16px;padding:10px 14px;border:1px solid #637d98;border-radius:8px;background:#1b2938;color:#fff;cursor:pointer;margin:4px 6px 4px 0}',
  '#' + ROOT_ID + ' button.epp-primary{background:#ffb45b;color:#241508;border-color:#ffe0b4;font-weight:700}',
  '#' + ROOT_ID + ' button:disabled,#' + ROOT_ID + ' select:disabled,#' + ROOT_ID + ' input:disabled,#' + ROOT_ID + ' textarea:disabled{opacity:.6;cursor:not-allowed}',
  '#' + ROOT_ID + ' select,#' + ROOT_ID + ' input,#' + ROOT_ID + ' textarea{font:inherit;font-size:16px;width:100%;min-width:0;padding:10px;border:1px solid #637d98;border-radius:8px;background:#1b2938;color:#fff}',
  '#' + ROOT_ID + ' label{display:grid;gap:6px;margin:8px 0;font-weight:600}',
  '#' + ROOT_ID + ' ul{list-style:none;padding:0;margin:6px 0}',
  '#' + ROOT_ID + ' li.epp-pool{border-top:1px solid #2a3a4f;padding:8px 0}',
  '#' + ROOT_ID + ' .epp-checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:6px;margin-top:6px}',
  '#' + ROOT_ID + ' .epp-check{border:1px solid #41556c;border-radius:8px;padding:6px 8px;font-size:.9rem}',
  '#' + ROOT_ID + ' .epp-pass{color:#a5e4ba}#' + ROOT_ID + ' .epp-fail{color:#ffb3b3}#' + ROOT_ID + ' .epp-pending{color:#ffe3a8}',
  '#' + ROOT_ID + ' .epp-error{border:1px solid #ff7b7b;background:#3a1a1f;color:#ffd6d6;border-radius:8px;padding:10px;font-weight:600}',
  '#' + ROOT_ID + ' .epp-ok{color:#a5e4ba;font-weight:700}',
  '@media(max-width:500px){#' + ROOT_ID + '{padding:14px}}'
].join('\n');

function defaultApi(win) {
  const h = win?.location?.hostname || '';
  return /localhost|127\.0\.0\.1|fly\.dev$/.test(h) ? win.location.origin : 'https://burn-city-game.fly.dev';
}

const SAVE_ERRORS = {
  sign_in_with_xaman: 'Your session ended. ' + SIGNIN,
  sign_in_required: 'Your session ended. ' + SIGNIN,
  not_estate_owner: 'Only current estate owners can save payout preferences.',
  invalid_slot1: 'Slot 1 must be IMG or XRP.',
  invalid_slot2: 'Slot 2 must be an approved DEV project token or XRP.',
  slot2_token_not_approved: 'That DEV project token is not approved for Slot 2.',
  unsupported_payout_currency: 'That payout choice is not supported.',
  slow_down: 'Too many requests. Please wait a moment and try again.',
  payout_preferences_disabled: 'Payout preferences are not available right now.'
};
const PROPOSE_ERRORS = {
  sign_in_with_xaman: 'Your session ended. ' + SIGNIN,
  not_dev_eligible: 'DEV pool proposals need at least ' + DEV_MIN_SPEND_XRP + ' XRP of verified primary Estate purchases.',
  dev_eligibility_required: 'DEV pool proposals need at least ' + DEV_MIN_SPEND_XRP + ' XRP of verified primary Estate purchases.',
  invalid_issuer: 'Enter a valid XRPL issuer address (starts with r).',
  invalid_currency: 'Enter a 3-character currency code or a 40-character hex currency code.',
  note_too_long: 'Keep the note under ' + NOTE_MAX + ' characters.',
  duplicate_proposal: 'This PLX/project-token pool was already proposed.',
  already_proposed: 'This PLX/project-token pool was already proposed.',
  slow_down: 'Too many requests. Please wait a moment and try again.'
};
function errText(map, code, status) {
  if (code && map[code]) return map[code];
  if (status === 401) return 'Your session ended. ' + SIGNIN;
  if (status === 403) return map.not_dev_eligible || 'You are not allowed to do that.';
  if (status === 429) return map.slow_down;
  if (status === 0) return 'Network error. Check your connection and try again.';
  return 'That did not go through' + (code ? ' (' + String(code).slice(0, 60) + ')' : '') + '. Please try again.';
}

export function mountEstatesPayoutPrefsUi({ doc = document, fetcher = fetch, storage = localStorage, api, win = doc.defaultView || globalThis,
  mountPoint = null } = {}) {
  if (doc.getElementById(ROOT_ID)) return null;
  api = (api || defaultApi(win)).replace(/\/$/, '');
  const el = (tag, text, cls) => { const e = doc.createElement(tag); if (text !== undefined && text !== null) e.textContent = String(text); if (cls) e.className = cls; return e; };
  const btn = (label, fn, { primary = false, testid } = {}) => { const b = el('button', label, primary ? 'epp-primary' : null); b.type = 'button'; if (testid) b.dataset.testid = testid; if (fn) b.addEventListener('click', fn); return b; };
  const read = k => { try { return storage.getItem(k) || ''; } catch { return ''; } };
  const token = () => read('bcToken');

  if (!doc.getElementById('estatesPayoutPrefsStyle')) { const s = el('style'); s.id = 'estatesPayoutPrefsStyle'; s.textContent = CSS; doc.head.append(s); }
  const root = el('section'); root.id = ROOT_ID; root.hidden = true; root.dataset.enabled = 'false';
  root.setAttribute('aria-label', 'Payout preferences and DEV pools');
  (mountPoint || doc.body).append(root);

  const state = { enabled: false, signedIn: false, prefs: null, pools: null, payoutsEnabled: undefined,
    saved: readSlots(null), draft: null, saveMsg: null, savedAt: null, proposalMsg: null, proposalResult: null, proposalDraft: null };
  let generation = 0;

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

  const probeOk = r => (r.status === 200 || r.status === 401) && !featureOff(r.data);

  function approvedTokens() {
    const list = arrOf(state.prefs, ['approvedProjectTokens', 'approvedTokens', 'projectTokens', 'approvedDevTokens', 'slot2Options'])
      || arrOf(state.pools, ['approvedProjectTokens', 'approvedTokens', 'projectTokens']) || [];
    const out = [], seen = new Set();
    for (const t of list) { const e = tokenEntry(t); if (e && !seen.has(e.id)) { seen.add(e.id); out.push(e); } }
    return out;
  }

  function devEligibility() {
    const src = [state.pools, state.prefs].map(obj).filter(Boolean);
    for (const s of src) {
      const e = obj(firstOf(s, ['devEligibility', 'eligibility', 'dev']));
      let eligible = e ? boolOf(e, ['eligible', 'devEligible', 'isDev']) : undefined;
      if (eligible === undefined) eligible = boolOf(s, ['devEligible', 'isDevEligible']);
      const spend = e ? firstOf(e, ['verifiedSpendXrp', 'verifiedDevSpendXrp', 'spendXrp', 'verifiedSpend']) : firstOf(s, ['verifiedDevSpendXrp', 'verifiedSpendXrp']);
      const drops = e ? firstOf(e, ['verifiedSpendDrops', 'verifiedDevSpendDrops']) : firstOf(s, ['verifiedDevSpendDrops']);
      let spendXrp = spend !== undefined && Number.isFinite(Number(spend)) ? Number(spend) : null;
      if (spendXrp === null && drops !== undefined && /^\d+$/.test(String(drops))) spendXrp = Number(BigInt(String(drops)) / 1000n) / 1000;
      if (eligible === undefined && spendXrp !== null) eligible = spendXrp >= DEV_MIN_SPEND_XRP;
      if (eligible !== undefined) return { eligible: eligible === true, spendXrp, reason: e ? str(firstOf(e, ['reason', 'detail', 'message'])) : '' };
    }
    return { eligible: false, spendXrp: null, reason: '' };
  }

  function tokenLabel(t) {
    if (!t) return '';
    const cur = displayCurrency(t.currency) || t.id;
    return [t.label, cur].filter((x, i, a) => x && a.indexOf(x) === i).join(' \u00b7 ') + (t.issuer ? ' \u00b7 ' + shortWallet(t.issuer) : '');
  }

  function checksBlock(checks) {
    const box = el('div', null, 'epp-checks'); box.dataset.testid = 'checks';
    for (const name of ['eligibility', 'liquidity', 'reserve', 'treasury']) {
      const c = checks[name] || { status: 'pending', detail: '' };
      const item = el('div', null, 'epp-check'); item.dataset.check = name; item.dataset.status = c.status;
      const st = el('strong', name[0].toUpperCase() + name.slice(1) + ': ' + (c.status === 'pass' ? 'Pass' : c.status === 'fail' ? 'Fail' : c.status === 'pending' ? 'Pending' : c.status));
      st.className = 'epp-' + (['pass', 'fail', 'pending'].includes(c.status) ? c.status : 'pending');
      item.append(st);
      if (c.detail) item.append(el('div', c.detail, 'epp-muted'));
      box.append(item);
    }
    return box;
  }

  function poolItem(rec, kind) {
    const li = el('li', null, 'epp-pool'); li.dataset.poolKind = kind; if (rec.id) li.dataset.poolId = rec.id;
    const cur = displayCurrency(rec.currency) || rec.label || 'project token';
    li.append(el('div', 'PLX/' + cur + ' ' + rec.split + (rec.label && displayCurrency(rec.currency) ? ' \u00b7 ' + rec.label : '')));
    const meta = [rec.issuer ? 'Issuer ' + shortWallet(rec.issuer) : '', rec.status ? 'Status: ' + rec.status : ''].filter(Boolean).join(' \u00b7 ');
    if (meta) li.append(el('div', meta, 'epp-muted'));
    if (Object.keys(rec.checks).length || kind === 'proposal') li.append(checksBlock(rec.checks));
    return li;
  }

  function poolsSection() {
    const sec = el('section', null, 'epp-card'); sec.dataset.testid = 'pools';
    sec.append(el('h3', 'Pool funding breakdown'));
    if (state.payoutsEnabled !== true) {
      const b = el('p', DISABLED_BADGE, 'epp-badge'); b.dataset.testid = 'payouts-disabled-badge'; b.setAttribute('role', 'status');
      sec.append(b);
    } else {
      const b = el('p', 'Payouts and live pool routing are enabled by the server.', 'epp-muted'); b.dataset.testid = 'payouts-enabled'; sec.append(b);
    }
    sec.append(el('h4', 'Base pools (combined allocation \u00b7 Slot 1)'));
    const baseA = arrOf(state.pools, ['basePools', 'base']) || [], baseB = arrOf(state.prefs, ['basePools']) || [];
    const base = baseA.concat(baseB).sort((a, b) => (poolInfo(b).share ? 1 : 0) - (poolInfo(a).share ? 1 : 0));
    const ul = el('ul'); ul.dataset.testid = 'base-pools';
    for (const name of BASE_POOLS) {
      const found = base.find(p => poolLabel(p).toUpperCase().replace(/\s+/g, '') === name);
      const info = found ? poolInfo(found) : { share: '', status: '' };
      const li = el('li', null, 'epp-pool'); li.dataset.basePool = name;
      li.append(el('div', name + (info.share ? ' \u00b7 share ' + info.share : '') + (info.status ? ' \u00b7 ' + info.status : '')));
      ul.append(li);
    }
    sec.append(ul);
    sec.append(el('h4', 'Approved DEV PLX/project-token 50/50 pools (Slot 2)'));
    const dev = arrOf(state.pools, ['approvedPools', 'approved', 'devPools', 'approvedDevPools'])
      || arrOf(state.prefs, ['approvedDevPools', 'devPools']) || [];
    const dul = el('ul'); dul.dataset.testid = 'dev-pools';
    const recs = dev.map(poolRecord).filter(r => !r.status || !/reject|declin|pending|proposed/i.test(r.status));
    if (!recs.length) dul.append(el('li', 'No approved DEV PLX/project-token pools yet.', 'epp-muted'));
    for (const r of recs) dul.append(poolItem(r, 'approved'));
    sec.append(dul, el('p', 'Read-only status. Pool shares are set by the Estates policy, not by this panel.', 'epp-muted'));
    return sec;
  }

  function slotsSection() {
    const sec = el('section', null, 'epp-card'); sec.dataset.testid = 'slots';
    sec.append(el('h3', 'Payout preferences'));
    sec.append(el('p', 'Two independent choices. Slot 1 covers the combined allocation from IMG/RLUSD, IMG/XRP and IMG/PLX. Slot 2 covers the separate DEV project allocation.', 'epp-muted'));
    if (!state.signedIn) {
      const p = el('p', SIGNIN); p.dataset.testid = 'signin-prompt'; sec.append(p);
      return sec;
    }
    const tokens = approvedTokens();
    const cur = state.draft || { slot1: state.saved.slot1, slot2: state.saved.slot2, tokenId: state.saved.token?.id || '' };
    const form = el('form'); form.noValidate = true; form.dataset.testid = 'slots-form';
    const mkSel = (id, label, testid) => { const s = el('select'); s.id = id; s.dataset.testid = testid; const l = el('label', label); l.htmlFor = id; l.append(s); return [l, s]; };
    const [l1, s1] = mkSel('epp-slot1', 'Slot 1 \u00b7 combined pools', 'slot1');
    for (const [v, t] of [['', 'Choose IMG or XRP'], ['IMG', 'IMG'], ['XRP', 'XRP']]) { const o = el('option', t); o.value = v; s1.append(o); }
    s1.value = cur.slot1;
    const [l2, s2] = mkSel('epp-slot2', 'Slot 2 \u00b7 connected DEV project', 'slot2');
    const blank = el('option', 'Choose a DEV project token or XRP'); blank.value = ''; s2.append(blank);
    for (const t of tokens) { const o = el('option', tokenLabel(t)); o.value = 'token:' + t.id; s2.append(o); }
    const xo = el('option', 'XRP'); xo.value = 'XRP'; s2.append(xo);
    if (cur.slot2 === 'XRP') s2.value = 'XRP';
    else if (cur.slot2 === 'DEV' && cur.tokenId) {
      if (![...s2.options].some(o => o.value === 'token:' + cur.tokenId)) { const o = el('option', 'Saved token (no longer approved): ' + cur.tokenId); o.value = 'token:' + cur.tokenId; s2.append(o); }
      s2.value = 'token:' + cur.tokenId;
    }
    const hint = tokens.length ? null : el('p', 'No approved DEV project tokens are available yet, so Slot 2 can only be XRP for now.', 'epp-muted');
    if (hint) hint.dataset.testid = 'no-tokens';
    const save = btn('Save payout preferences', null, { primary: true, testid: 'save-slots' }); save.type = 'submit';
    const msg = el('p', '', state.saveMsg?.kind === 'error' ? 'epp-error' : 'epp-ok'); msg.dataset.testid = 'save-status'; msg.setAttribute('role', state.saveMsg?.kind === 'error' ? 'alert' : 'status');
    msg.hidden = !state.saveMsg; if (state.saveMsg) msg.textContent = state.saveMsg.text;
    const sync = () => { state.draft = { slot1: s1.value, slot2: s2.value === 'XRP' ? 'XRP' : s2.value ? 'DEV' : '', tokenId: s2.value.startsWith('token:') ? s2.value.slice(6) : '' }; };
    s1.addEventListener('change', sync); s2.addEventListener('change', sync);
    form.append(l1, l2); if (hint) form.append(hint);
    form.append(save, msg);
    const current = el('p', '', 'epp-muted'); current.dataset.testid = 'saved-slots';
    const describe = s => !s.slot1 && !s.slot2 ? 'No payout preferences saved yet.'
      : 'Saved: Slot 1 \u00b7 ' + (s.slot1 || 'not set') + ', Slot 2 \u00b7 ' + (s.slot2 === 'XRP' ? 'XRP' : s.slot2 === 'DEV' ? (tokenLabel(s.token) || 'DEV project token') : 'not set')
        + (s.updatedAt ? ' (updated ' + new Date(Number(s.updatedAt) || s.updatedAt).toLocaleString() + ')' : '');
    current.textContent = describe(state.saved);
    form.addEventListener('submit', async e => {
      e.preventDefault(); sync();
      const d = state.draft;
      const fail = text => { state.saveMsg = { kind: 'error', text }; render(); };
      if (d.slot1 !== 'IMG' && d.slot1 !== 'XRP') return fail('Choose IMG or XRP for Slot 1.');
      if (d.slot2 !== 'XRP' && !(d.slot2 === 'DEV' && d.tokenId)) return fail('Choose an approved DEV project token or XRP for Slot 2.');
      const body = { slot1: d.slot1, slot2: d.slot2 };
      if (d.slot2 === 'DEV') {
        const t = tokens.find(x => x.id === d.tokenId) || (state.saved.token?.id === d.tokenId ? state.saved.token : null);
        body.slot2TokenId = d.tokenId;
        if (t?.issuer) body.slot2Issuer = t.issuer;
        if (t?.currency) body.slot2Currency = t.currency;
      }
      save.disabled = true;
      const r = await call('/payout-preferences', body);
      save.disabled = false;
      if (r.status >= 200 && r.status < 300 && r.data.ok !== false) {
        const got = readSlots(r.data);
        state.saved = { slot1: got.slot1 || d.slot1, slot2: got.slot2 || d.slot2,
          token: (got.slot2 || d.slot2) === 'DEV' ? (() => { const known = tokens.find(x => x.id === d.tokenId) || null;
            if (got.token && (got.token.issuer || got.token.currency)) return { ...got.token, label: got.token.label || known?.label || '' };
            return known || got.token || null; })() : null,
          updatedAt: got.updatedAt || Date.now() };
        state.draft = null;
        const s = state.saved;
        state.saveMsg = { kind: 'ok', text: 'Saved at ' + new Date(Number(s.updatedAt) || Date.now()).toLocaleString() + ': Slot 1 \u00b7 ' + s.slot1 + ', Slot 2 \u00b7 '
          + (s.slot2 === 'XRP' ? 'XRP' : tokenLabel(s.token) || 'DEV project token') + '.'
          + (state.payoutsEnabled !== true ? ' Saved as a preference only; payouts stay disabled until separately approved.' : '') };
      } else {
        state.saveMsg = { kind: 'error', text: errText(SAVE_ERRORS, r.data.error, r.status) };
        if (r.status === 401) { state.signedIn = false; }
      }
      render();
    });
    sec.append(form, current);
    return sec;
  }

  function proposalSection() {
    const sec = el('section', null, 'epp-card'); sec.dataset.testid = 'proposal';
    sec.append(el('h3', 'Propose a DEV PLX/project-token pool'));
    sec.append(el('p', 'DEV-eligible owners (at least ' + DEV_MIN_SPEND_XRP + ' XRP of verified primary Estate purchases) can propose a PLX/project-token 50/50 pool. The server checks eligibility, liquidity, reserve and treasury.', 'epp-muted'));
    if (!state.signedIn) {
      const p = el('p', 'Sign in with Xaman or Joey Wallet to see your DEV eligibility and propose a pool.'); p.dataset.testid = 'proposal-signin'; sec.append(p);
    } else {
      const dev = devEligibility();
      const st = el('p'); st.dataset.testid = 'dev-status'; st.dataset.eligible = String(dev.eligible);
      st.textContent = (dev.eligible ? 'DEV eligible' : 'Not DEV eligible') + (dev.spendXrp !== null ? ' \u00b7 verified primary spend ' + dev.spendXrp + ' XRP' : '')
        + ' (requires at least ' + DEV_MIN_SPEND_XRP + ' XRP).' + (dev.reason ? ' ' + dev.reason : '');
      sec.append(st);
      if (!dev.eligible) {
        const g = el('p', 'DEV pool proposals unlock at ' + DEV_MIN_SPEND_XRP + ' XRP or more of verified primary Estate purchases, so existing eligible owners qualify automatically.', 'epp-muted');
        g.dataset.testid = 'dev-gate'; sec.append(g);
      }
      const d = state.proposalDraft || { issuer: '', currency: '', note: '' };
      const form = el('form'); form.noValidate = true; form.dataset.testid = 'proposal-form';
      const field = (id, label, tag, testid, val) => { const i = el(tag); i.id = id; i.dataset.testid = testid; i.value = val; i.autocomplete = 'off'; i.disabled = !dev.eligible;
        const l = el('label', label); l.htmlFor = id; l.append(i); return [l, i]; };
      const [li, issuer] = field('epp-issuer', 'Project token issuer (XRPL address)', 'input', 'proposal-issuer', d.issuer);
      const [lc, currency] = field('epp-currency', 'Project token currency (3 characters or 40 hex)', 'input', 'proposal-currency', d.currency);
      const [ln, note] = field('epp-note', 'Note (optional, up to ' + NOTE_MAX + ' characters)', 'textarea', 'proposal-note', d.note);
      note.maxLength = NOTE_MAX; note.rows = 2;
      const keep = () => { state.proposalDraft = { issuer: issuer.value, currency: currency.value, note: note.value }; };
      for (const i of [issuer, currency, note]) i.addEventListener('input', keep);
      const submit = btn('Submit pool proposal', null, { primary: true, testid: 'proposal-submit' }); submit.type = 'submit'; submit.disabled = !dev.eligible;
      const msg = el('p', '', state.proposalMsg?.kind === 'error' ? 'epp-error' : 'epp-ok'); msg.dataset.testid = 'proposal-status';
      msg.setAttribute('role', state.proposalMsg?.kind === 'error' ? 'alert' : 'status'); msg.hidden = !state.proposalMsg;
      if (state.proposalMsg) msg.textContent = state.proposalMsg.text;
      form.append(li, lc, ln, submit, msg);
      form.addEventListener('submit', async e => {
        e.preventDefault(); keep();
        if (!dev.eligible) return;
        const fail = text => { state.proposalMsg = { kind: 'error', text }; render(); };
        const iss = issuer.value.trim();
        if (!isClassicAddress(iss)) return fail('Enter a valid XRPL issuer address (starts with r).');
        const cur = normalizeCurrency(currency.value);
        if (!cur) return fail('Enter a 3-character currency code (not XRP) or a 40-character hex currency code.');
        const n = note.value.trim();
        if (n.length > NOTE_MAX) return fail('Keep the note under ' + NOTE_MAX + ' characters.');
        submit.disabled = true;
        const r = await call('/dev-pools/propose', { issuer: iss, currency: cur, ...(n ? { note: n } : {}) });
        if (r.status >= 200 && r.status < 300 && r.data.ok !== false) {
          const pr = obj(firstOf(r.data, ['proposal', 'pool'])) || r.data;
          state.proposalResult = { ...poolRecord({ issuer: iss, currency: cur, ...pr }), checks: normalizeChecks(r.data.checks ? r.data : pr) };
          state.proposalDraft = null;
          state.proposalMsg = { kind: 'ok', text: 'Proposal submitted for PLX/' + displayCurrency(cur) + '. Server check results are shown below.' };
          await load({ keepMessages: true });
          return;
        }
        submit.disabled = false;
        state.proposalMsg = { kind: 'error', text: errText(PROPOSE_ERRORS, r.data.error, r.status) };
        if (r.status === 401) state.signedIn = false;
        render();
      });
      sec.append(form);
    }
    if (state.signedIn && state.proposalResult) {
      const box = el('div'); box.dataset.testid = 'proposal-result';
      box.append(el('h4', 'Latest proposal check results'), poolItem(state.proposalResult, 'result'));
      sec.append(box);
    }
    const mine = state.signedIn ? (arrOf(state.pools, ['proposals', 'myProposals', 'ownProposals']) || []) : [];
    if (mine.length) {
      const box = el('div'); box.dataset.testid = 'my-proposals';
      box.append(el('h4', 'Your proposals'));
      const ul = el('ul');
      for (const p of mine) ul.append(poolItem(poolRecord(p), 'proposal'));
      box.append(ul); sec.append(box);
    }
    return sec;
  }

  function render() {
    root.replaceChildren();
    if (!state.enabled) { root.hidden = true; root.dataset.enabled = 'false'; return; }
    root.hidden = false; root.dataset.enabled = 'true';
    root.dataset.signedIn = String(state.signedIn);
    root.append(el('h2', 'Payout preferences & DEV pools'));
    if (state.payoutsEnabled !== true) {
      const b = el('p', DISABLED_BADGE, 'epp-badge'); b.dataset.testid = 'top-disabled-badge'; b.setAttribute('role', 'status'); root.append(b);
    }
    const grid = el('div', null, 'epp-grid');
    grid.append(slotsSection(), poolsSection(), proposalSection());
    root.append(grid);
    const refresh = btn('Refresh', () => load(), { testid: 'refresh' });
    root.append(refresh);
  }

  async function load({ keepMessages = false } = {}) {
    const seq = ++generation, auth = token();
    const [p, d] = await Promise.all([call('/payout-preferences'), call('/dev-pools')]);
    if (seq !== generation) return state.enabled;
    const pOk = probeOk(p), dOk = probeOk(d);
    state.enabled = pOk || dOk;
    if (!state.enabled) { state.prefs = null; state.pools = null; render(); return false; }
    state.prefs = p.status === 200 ? p.data : null;
    state.pools = d.status === 200 ? d.data : null;
    const hasWallet = !!auth && ACCOUNT.test(read('bcAcct'));
    const authFlag = [state.prefs, state.pools].map(s => boolOf(s, ['authenticated', 'signedIn'])).find(v => v !== undefined);
    state.signedIn = hasWallet && p.status !== 401 && d.status !== 401 && authFlag !== false;
    const pe = [state.prefs, state.pools].map(s => boolOf(s, ['payoutsEnabled', 'livePayoutsEnabled'])).find(v => v !== undefined);
    state.payoutsEnabled = pe;
    state.saved = state.signedIn && state.prefs ? readSlots(state.prefs) : readSlots(null);
    if (!keepMessages) { state.draft = null; state.saveMsg = null; state.proposalMsg = null; state.proposalResult = null; state.proposalDraft = null; }
    void auth;
    render();
    return true;
  }

  const onWallet = () => { void load(); };
  win.addEventListener?.('bc:wallet-changed', onWallet);
  win.addEventListener?.('storage', onWallet);

  return { root, load, render, state: () => ({ enabled: state.enabled, signedIn: state.signedIn, payoutsEnabled: state.payoutsEnabled }) };
}

if (typeof document !== 'undefined' && document.getElementById && !globalThis.__ESTATES_PAYOUT_PREFS_NO_AUTOMOUNT__) {
  const start = () => { const ui = mountEstatesPayoutPrefsUi(); if (ui) void ui.load(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}
