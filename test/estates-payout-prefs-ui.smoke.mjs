// Estates Phase 5B browser smoke test: standalone 2-slot payout preferences + DEV pool proposal UI
// (client/js/estates-payout-prefs-ui.mjs). Serves the real client/ files from a local HTTP test server whose
// /api/estates/{payout-preferences,dev-pools,dev-pools/propose} routes mock the Phase 5A contracts, on desktop
// (1280x800) and mobile (390x844) with Playwright.
//
// Run:  PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-payout-prefs-ui.smoke.mjs

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client');

const DEV = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const SMALL = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const ISSUER = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const TOKENS = { 'tok-dev': DEV, 'tok-small': SMALL };
const BADGE = 'Payouts & live pool routing disabled until separately approved';

let pass = 0, fail = 0; const failures = [];
function check(vp, name, ok, detail = '') {
  if (ok) { pass++; console.log('  ok   [' + vp + '] ' + name); }
  else { fail++; failures.push('[' + vp + '] ' + name + (detail ? ' :: ' + detail : '')); console.log('  FAIL [' + vp + '] ' + name + (detail ? ' :: ' + detail : '')); }
}

const mock = {};
function resetMock() {
  Object.assign(mock, { mode: 'on', payoutsEnabled: false, saved: {}, posts: [], proposals: [], proposeCalls: 0 });
}
resetMock();

const APPROVED_TOKENS = [
  { id: 'cedar', currency: 'CDR', issuer: ISSUER, label: 'Cedar Sample' },
  { id: 'plx2', currency: '5445535400000000000000000000000000000000', issuer: SMALL, label: '' }
];
const CHECKS = {
  eligibility: { ok: true, detail: 'Verified primary spend 120 XRP (>= 75 XRP).' },
  liquidity: { status: 'pass', reason: 'PLX/project-token pool has sufficient liquidity.' },
  reserve: { status: 'pending', detail: 'Reserve check runs at the next review.' },
  treasury: false
};
function spendFor(acct) { return acct === DEV ? 120 : 40; }
function devElig(acct) { const s = spendFor(acct); return { eligible: s >= 75, verifiedSpendXrp: s, requiredXrp: 75 }; }

const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
function send(res, code, body) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); }
async function readBody(req) { let s = ''; for await (const c of req) s += c; try { return JSON.parse(s || '{}'); } catch { return {}; } }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const acct = TOKENS[(req.headers.authorization || '').replace(/^Bearer /, '')] || null;
  if (url.pathname === '/api/estates/payout-preferences') {
    if (mock.mode === '404') return send(res, 404, { error: 'not_found' });
    if (mock.mode === 'off') return send(res, 200, { enabled: false });
    if (req.method === 'GET') {
      const base = { enabled: true, payoutsEnabled: mock.payoutsEnabled, approvedProjectTokens: APPROVED_TOKENS,
        basePools: [{ pair: 'IMG/RLUSD', shareBps: 500 }, { pair: 'IMG/XRP', shareBps: 500 }, { pair: 'IMG/PLX', shareBps: 9000 }] };
      if (!acct) return send(res, 401, { error: 'sign_in_with_xaman' });
      const s = mock.saved[acct] || {};
      return send(res, 200, { ...base, authenticated: true, preferences: { slot1: s.slot1 || null, slot2: s.slot2 || null,
        slot2TokenId: s.slot2TokenId || null, slot2Issuer: s.slot2Issuer || null, slot2Currency: s.slot2Currency || null, updatedAt: s.updatedAt || null },
        devEligible: devElig(acct).eligible });
    }
    if (req.method === 'POST') {
      if (!acct) return send(res, 401, { error: 'sign_in_with_xaman' });
      const b = await readBody(req); mock.posts.push({ acct, body: b });
      if (b.slot1 !== 'IMG' && b.slot1 !== 'XRP') return send(res, 400, { ok: false, error: 'invalid_slot1' });
      if (b.slot2 !== 'XRP' && b.slot2 !== 'DEV') return send(res, 400, { ok: false, error: 'invalid_slot2' });
      if (b.slot2 === 'DEV' && !APPROVED_TOKENS.some(t => t.id === b.slot2TokenId)) return send(res, 400, { ok: false, error: 'slot2_token_not_approved' });
      const rec = { slot1: b.slot1, slot2: b.slot2, slot2TokenId: b.slot2 === 'DEV' ? b.slot2TokenId : null,
        slot2Issuer: b.slot2 === 'DEV' ? b.slot2Issuer : null, slot2Currency: b.slot2 === 'DEV' ? b.slot2Currency : null, updatedAt: Date.now() };
      mock.saved[acct] = rec;
      return send(res, 200, { ok: true, payoutsEnabled: mock.payoutsEnabled, preferences: rec });
    }
  }
  if (url.pathname === '/api/estates/dev-pools' && req.method === 'GET') {
    if (mock.mode === '404') return send(res, 404, { error: 'not_found' });
    if (mock.mode === 'off') return send(res, 200, { featureEnabled: false });
    const out = { enabled: true, payoutsEnabled: mock.payoutsEnabled,
      basePools: [{ pair: 'IMG/RLUSD' }, { pair: 'IMG/XRP' }, { pair: 'IMG/PLX' }],
      approvedPools: [{ id: 'dp_cedar', status: 'approved', token: { currency: 'CDR', issuer: ISSUER, label: 'Cedar Sample' }, split: '50/50',
        checks: { eligibility: 'pass', liquidity: 'pass', reserve: 'pass', treasury: 'pass' } }] };
    if (acct) { out.authenticated = true; out.devEligibility = devElig(acct); out.proposals = mock.proposals.filter(p => p.acct === acct); }
    return send(res, 200, out);
  }
  if (url.pathname === '/api/estates/dev-pools/propose' && req.method === 'POST') {
    if (!acct) return send(res, 401, { error: 'sign_in_with_xaman' });
    const b = await readBody(req); mock.proposeCalls++;
    if (!devElig(acct).eligible) return send(res, 403, { ok: false, error: 'not_dev_eligible' });
    const p = { acct, id: 'pr_' + mock.proposeCalls, issuer: b.issuer, currency: b.currency, note: b.note || '', status: 'pending', checks: CHECKS, createdAt: Date.now() };
    mock.proposals.push(p);
    return send(res, 200, { ok: true, proposal: { id: p.id, issuer: p.issuer, currency: p.currency, status: 'pending' }, checks: CHECKS });
  }
  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
  let p = decodeURIComponent(url.pathname); if (p === '/') p = '/estate-properties.html';
  const file = path.join(CLIENT, p);
  if (!file.startsWith(CLIENT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const HARNESS = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>payout prefs harness</title><style>body{margin:0;padding:12px;background:#0e1520;color:#fff;font-family:system-ui}</style></head><body>' +
  '<main id="host"></main><script>window.__ESTATES_PAYOUT_PREFS_NO_AUTOMOUNT__=true;</script>' +
  '<script type="module">import { mountEstatesPayoutPrefsUi } from "/js/estates-payout-prefs-ui.mjs";' +
  'window.__ui = mountEstatesPayoutPrefsUi({ api: location.origin, mountPoint: document.getElementById("host") });' +
  'window.__uiReady = window.__ui.load();</script></body></html>';

let base = '';
async function open(browser, vp, { token, acct, page = '/__harness', keepStorage = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 500, hasTouch: vp.w < 500, deviceScaleFactor: vp.w < 500 ? 3 : 1 });
  if (!keepStorage) await ctx.addInitScript(([t, a]) => { try { localStorage.clear(); if (t) { localStorage.setItem('bcToken', t); localStorage.setItem('bcAcct', a); } } catch {} }, [token || '', acct || '']);
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push('pageerror: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await pg.route('**/__harness', r => r.fulfill({ status: 200, contentType: 'text/html', body: HARNESS }));
  await pg.goto(base + page);
  await pg.evaluate(() => window.__uiReady ?? new Promise(r => setTimeout(r, 800)));
  await pg.waitForTimeout(200);
  return { ctx, pg, errors };
}

async function layout(pg) {
  return pg.evaluate(() => {
    const over = document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth;
    const small = [];
    for (const e of document.querySelectorAll('#estates-payout-prefs button, #estates-payout-prefs select, #estates-payout-prefs input, #estates-payout-prefs textarea')) {
      const r = e.getBoundingClientRect(); if (!r.width && !r.height) continue;
      if (r.height < 44) small.push((e.dataset.testid || e.textContent.trim()).slice(0, 30) + '=' + Math.round(r.height));
    }
    return { over, sw: document.documentElement.scrollWidth, iw: window.innerWidth, small };
  });
}
const rootState = pg => pg.evaluate(() => { const r = document.getElementById('estates-payout-prefs'); return r ? { exists: true, hidden: r.hidden, h: r.getBoundingClientRect().height, kids: r.childElementCount, enabled: r.dataset.enabled } : { exists: false }; });
const txt = async (pg, sel) => (await pg.$(sel)) ? pg.$eval(sel, e => e.textContent) : null;

async function run() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try {
    for (const vp of [{ name: 'desktop 1280x800', w: 1280, h: 800 }, { name: 'mobile 390x844', w: 390, h: 844 }]) {
      const V = vp.name; console.log('\n== ' + V + ' ==');

      // 1. hidden when disabled (404 and enabled:false)
      for (const mode of ['404', 'off']) {
        resetMock(); mock.mode = mode;
        const { ctx, pg, errors } = await open(browser, vp);
        const st = await rootState(pg);
        check(V, 'disabled(' + mode + '): panel exists but stays hidden/inactive in harness', st.exists && st.hidden && st.h === 0 && st.kids === 0 && st.enabled === 'false', JSON.stringify(st));
        const real = await open(browser, vp, { page: '/estate-properties.html' });
        const rst = await rootState(real.pg);
        const scripted = await real.pg.evaluate(() => !!document.querySelector('script[src="./js/estates-payout-prefs-ui.mjs"]'));
        check(V, 'disabled(' + mode + '): mounted by estate-properties.html and hidden', scripted && rst.exists && rst.hidden && rst.h === 0 && rst.kids === 0, JSON.stringify({ scripted, ...rst }));
        check(V, 'disabled(' + mode + '): no page errors', errors.length === 0 && real.errors.length === 0, errors.concat(real.errors).join(' | '));
        await real.ctx.close(); await ctx.close();
      }

      // 2. visitor read-only
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp);
        const st = await rootState(pg);
        const badge = await txt(pg, '[data-testid=top-disabled-badge]');
        const poolsBadge = await txt(pg, '[data-testid=payouts-disabled-badge]');
        const base = await pg.$$eval('[data-base-pool]', els => els.map(e => e.dataset.basePool));
        const devPools = await txt(pg, '[data-testid=dev-pools]');
        const signin = await txt(pg, '[data-testid=signin-prompt]');
        const forms = await pg.$$eval('#estates-payout-prefs form, #estates-payout-prefs select, #estates-payout-prefs input', els => els.length);
        check(V, 'visitor: panel visible', st.exists && !st.hidden && st.h > 0, JSON.stringify(st));
        check(V, 'visitor: exact disabled badge shown (top + pool breakdown)', badge === BADGE && poolsBadge === BADGE, JSON.stringify({ badge, poolsBadge }));
        check(V, 'visitor: base 3 pools shown', JSON.stringify(base) === JSON.stringify(['IMG/RLUSD', 'IMG/XRP', 'IMG/PLX']), JSON.stringify(base));
        check(V, 'visitor: approved DEV PLX/project-token 50/50 pool shown', /PLX\/CDR 50\/50/.test(devPools || ''), String(devPools));
        check(V, 'visitor: sign-in prompt for Xaman or Joey Wallet', /Sign in with Xaman or Joey Wallet/.test(signin || ''), String(signin));
        check(V, 'visitor: no owner write controls rendered', forms === 0, 'controls=' + forms);
        const L = await layout(pg);
        check(V, 'visitor: no horizontal overflow, >=44px tap targets', !L.over && L.small.length === 0, JSON.stringify(L));
        check(V, 'visitor: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // 3 + 4. owner slots + pool breakdown + reload persistence (real estate-properties.html)
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp, { token: 'tok-dev', acct: DEV, page: '/estate-properties.html' });
        await pg.waitForSelector('#estates-payout-prefs [data-testid=slots-form]');
        const st = await rootState(pg);
        check(V, 'owner: panel auto-mounted and visible on estate-properties.html', st.exists && !st.hidden && st.h > 0, JSON.stringify(st));
        const s1opts = await pg.$$eval('[data-testid=slot1] option', o => o.map(x => x.value));
        const s2opts = await pg.$$eval('[data-testid=slot2] option', o => o.map(x => x.value));
        const s2labels = await pg.$$eval('[data-testid=slot2] option', o => o.map(x => x.textContent));
        check(V, 'owner: Slot 1 offers IMG and XRP', s1opts.includes('IMG') && s1opts.includes('XRP'), JSON.stringify(s1opts));
        check(V, 'owner: Slot 2 offers approved DEV tokens (label + issuer) and XRP', s2opts.includes('token:cedar') && s2opts.includes('token:plx2') && s2opts.includes('XRP')
          && s2labels.some(l => /Cedar Sample/.test(l) && /rJ1adr/.test(l)) && s2labels.some(l => /TEST/.test(l)), JSON.stringify(s2labels));

        // client validation: nothing chosen
        await pg.click('[data-testid=save-slots]');
        await pg.waitForSelector('[data-testid=save-status]:not([hidden])');
        const v1 = await txt(pg, '[data-testid=save-status]');
        check(V, 'owner: client validation asks for Slot 1 before posting', /Slot 1/.test(v1 || '') && mock.posts.length === 0, String(v1));
        await pg.selectOption('[data-testid=slot1]', 'IMG');
        await pg.click('[data-testid=save-slots]');
        await pg.waitForTimeout(150);
        const v2 = await txt(pg, '[data-testid=save-status]');
        check(V, 'owner: client validation asks for Slot 2 before posting', /Slot 2/.test(v2 || '') && mock.posts.length === 0, String(v2));

        // independence: changing slot 1 does not change slot 2
        await pg.selectOption('[data-testid=slot2]', 'token:cedar');
        await pg.selectOption('[data-testid=slot1]', 'XRP');
        const indep = await pg.$eval('[data-testid=slot2]', s => s.value);
        check(V, 'owner: slots are independent', indep === 'token:cedar', indep);
        await pg.selectOption('[data-testid=slot1]', 'IMG');
        await pg.click('[data-testid=save-slots]');
        await pg.waitForFunction(() => /Saved at/.test(document.querySelector('[data-testid=save-status]')?.textContent || ''));
        const saved = await txt(pg, '[data-testid=save-status]');
        const post = mock.posts[0]?.body || {};
        check(V, 'owner: POST sends canonical slot fields', mock.posts.length === 1 && post.slot1 === 'IMG' && post.slot2 === 'DEV' && post.slot2TokenId === 'cedar' && post.slot2Issuer === ISSUER && post.slot2Currency === 'CDR', JSON.stringify(mock.posts));
        check(V, 'owner: confirmation shows timestamp + selected slots, labeled preference-only while payouts disabled', /Saved at .+IMG.+Cedar Sample/.test(saved || '') && /preference only/.test(saved || ''), String(saved));
        const savedLine = await txt(pg, '[data-testid=saved-slots]');
        check(V, 'owner: saved summary lists both slots', /Slot 1 \u00b7 IMG/.test(savedLine || '') && /Cedar Sample/.test(savedLine || ''), String(savedLine));

        // pool breakdown
        const base = await pg.$$eval('[data-base-pool]', els => els.map(e => e.dataset.basePool + '|' + e.textContent));
        const devPools = await txt(pg, '[data-testid=dev-pools]');
        const badge = await txt(pg, '[data-testid=payouts-disabled-badge]');
        check(V, 'pools: base IMG/RLUSD, IMG/XRP, IMG/PLX with server shares', base.length === 3 && /IMG\/RLUSD\|.*5%/.test(base[0]) && /IMG\/XRP/.test(base[1]) && /IMG\/PLX\|.*90%/.test(base[2]), JSON.stringify(base));
        check(V, 'pools: approved DEV PLX/CDR 50/50 pool', /PLX\/CDR 50\/50/.test(devPools || ''), String(devPools));
        check(V, 'pools: exact disabled badge when payoutsEnabled !== true', badge === BADGE, String(badge));
        let L = await layout(pg);
        check(V, 'owner: no horizontal overflow, >=44px tap targets', !L.over && L.small.length === 0, JSON.stringify(L));

        // reload persistence
        await pg.reload();
        await pg.waitForSelector('#estates-payout-prefs [data-testid=slots-form]');
        const after = await pg.evaluate(() => ({ s1: document.querySelector('[data-testid=slot1]').value, s2: document.querySelector('[data-testid=slot2]').value }));
        check(V, 'owner: choices persist after reload', after.s1 === 'IMG' && after.s2 === 'token:cedar', JSON.stringify(after));

        // switch Slot 2 to XRP, Slot 1 to XRP
        await pg.selectOption('[data-testid=slot1]', 'XRP');
        await pg.selectOption('[data-testid=slot2]', 'XRP');
        await pg.click('[data-testid=save-slots]');
        await pg.waitForFunction(() => /Slot 2 \u00b7 XRP/.test(document.querySelector('[data-testid=save-status]')?.textContent || ''));
        const p2 = mock.posts[1]?.body || {};
        check(V, 'owner: Slot 2 = XRP saves without token fields', mock.posts.length === 2 && p2.slot1 === 'XRP' && p2.slot2 === 'XRP' && p2.slot2TokenId === undefined, JSON.stringify(mock.posts));

        // server validation error surfaces
        mock.saved[DEV] = mock.saved[DEV];
        await pg.route('**/api/estates/payout-preferences', async route => {
          if (route.request().method() === 'POST') return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'slot2_token_not_approved' }) });
          return route.continue();
        });
        await pg.selectOption('[data-testid=slot2]', 'token:plx2');
        await pg.click('[data-testid=save-slots]');
        await pg.waitForFunction(() => document.querySelector('[data-testid=save-status]')?.classList.contains('epp-error'));
        const se = await txt(pg, '[data-testid=save-status]');
        check(V, 'owner: server validation error shown clearly', /not approved/.test(se || ''), String(se));
        await pg.unroute('**/api/estates/payout-preferences');
        check(V, 'owner: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // payouts enabled -> no badge
      resetMock(); mock.payoutsEnabled = true;
      {
        const { ctx, pg, errors } = await open(browser, vp);
        const badges = await pg.$$eval('.epp-badge', e => e.length);
        const st = await rootState(pg);
        check(V, 'payoutsEnabled true: no disabled badge', !st.hidden && badges === 0, JSON.stringify({ ...st, badges }));
        check(V, 'payoutsEnabled true: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // 5a. DEV proposal: ineligible owner
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp, { token: 'tok-small', acct: SMALL });
        await pg.waitForSelector('[data-testid=proposal]');
        const ds = await txt(pg, '[data-testid=dev-status]');
        const gate = await txt(pg, '[data-testid=dev-gate]');
        const disabled = await pg.evaluate(() => ['proposal-issuer', 'proposal-currency', 'proposal-note', 'proposal-submit'].every(t => document.querySelector('[data-testid=' + t + ']')?.disabled === true));
        check(V, 'proposal: ineligible owner sees DEV status (< 75 XRP)', /Not DEV eligible/.test(ds || '') && /40 XRP/.test(ds || ''), String(ds));
        check(V, 'proposal: ineligible owner sees clear >= 75 XRP gate and disabled form', /75 XRP/.test(gate || '') && disabled, JSON.stringify({ gate, disabled }));
        check(V, 'proposal: ineligible owner sent no proposal', mock.proposeCalls === 0, String(mock.proposeCalls));
        const L = await layout(pg);
        check(V, 'proposal ineligible: no horizontal overflow, >=44px tap targets', !L.over && L.small.length === 0, JSON.stringify(L));
        check(V, 'proposal ineligible: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // 5b. DEV proposal: eligible owner
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp, { token: 'tok-dev', acct: DEV });
        await pg.waitForSelector('[data-testid=proposal-form]');
        const ds = await txt(pg, '[data-testid=dev-status]');
        const novalidate = await pg.$eval('[data-testid=proposal-form]', f => f.noValidate);
        check(V, 'proposal: eligible owner sees DEV eligible status', /DEV eligible/.test(ds || '') && !/Not DEV/.test(ds || '') && /120 XRP/.test(ds || ''), String(ds));
        check(V, 'proposal: form uses novalidate for custom errors', novalidate === true, String(novalidate));
        await pg.fill('[data-testid=proposal-issuer]', 'not-an-address');
        await pg.fill('[data-testid=proposal-currency]', 'CDR');
        await pg.click('[data-testid=proposal-submit]');
        await pg.waitForSelector('[data-testid=proposal-status]:not([hidden])');
        let e1 = await pg.$eval('[data-testid=proposal-status]', e => ({ t: e.textContent, vis: e.getBoundingClientRect().height > 0 }));
        check(V, 'proposal: bad issuer rejected visibly client-side', e1.vis && /issuer address/.test(e1.t) && mock.proposeCalls === 0, JSON.stringify(e1));
        await pg.fill('[data-testid=proposal-issuer]', ISSUER);
        await pg.fill('[data-testid=proposal-currency]', 'TOOLONG');
        await pg.click('[data-testid=proposal-submit]');
        await pg.waitForTimeout(150);
        const e2 = await pg.$eval('[data-testid=proposal-status]', e => ({ t: e.textContent, vis: e.getBoundingClientRect().height > 0 }));
        check(V, 'proposal: bad currency rejected visibly client-side', e2.vis && /currency code/.test(e2.t) && mock.proposeCalls === 0, JSON.stringify(e2));
        await pg.fill('[data-testid=proposal-issuer]', ISSUER);
        await pg.fill('[data-testid=proposal-currency]', 'CDR');
        await pg.fill('[data-testid=proposal-note]', 'Cedar neighborhood pool');
        await pg.click('[data-testid=proposal-submit]');
        await pg.waitForSelector('[data-testid=proposal-result]');
        const sent = mock.proposals[0] || {};
        check(V, 'proposal: valid POST /dev-pools/propose sent', mock.proposeCalls === 1 && sent.issuer === ISSUER && sent.currency === 'CDR' && sent.note === 'Cedar neighborhood pool', JSON.stringify(mock.proposals));
        const ok = await txt(pg, '[data-testid=proposal-status]');
        check(V, 'proposal: success status shown', /Proposal submitted/.test(ok || ''), String(ok));
        const checks = await pg.$$eval('[data-testid=proposal-result] [data-check]', els => Object.fromEntries(els.map(e => [e.dataset.check, { status: e.dataset.status, text: e.textContent }])));
        check(V, 'proposal: eligibility/liquidity/reserve/treasury check results render', checks.eligibility?.status === 'pass' && checks.liquidity?.status === 'pass' && checks.reserve?.status === 'pending' && checks.treasury?.status === 'fail'
          && /Eligibility: Pass/.test(checks.eligibility.text) && /Reserve: Pending/.test(checks.reserve.text) && /Treasury: Fail/.test(checks.treasury.text) && /120 XRP/.test(checks.eligibility.text), JSON.stringify(checks));
        const mine = await pg.$$eval('[data-testid=my-proposals] [data-pool-kind=proposal] [data-check]', els => els.map(e => e.dataset.check + ':' + e.dataset.status));
        check(V, 'proposal: own proposals from GET /dev-pools list check results', mine.length === 4, JSON.stringify(mine));
        const L = await layout(pg);
        check(V, 'proposal eligible: no horizontal overflow, >=44px tap targets', !L.over && L.small.length === 0, JSON.stringify(L));
        check(V, 'proposal eligible: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }
    }
  } finally {
    await browser.close(); server.close();
  }
  const byVp = {};
  console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total');
  if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
}
run().catch(e => { console.error(e); process.exit(1); });
