// Estates Phase 4B browser smoke test: standalone P2P property market UI (client/js/estates-resale-market-ui.mjs).
// Serves the real client/ files from a local HTTP test server whose /api/estates/* routes mock the resale contracts on
// main (server/estate-resale-market.js + server/server.js: public GET /market with resaleEnabled + #988 propertyFacts,
// public GET /history, bearer POST /resale/{list,cancel,reserve,payment/start,payment/confirm}) and drives the panel on
// desktop (1280x800) and mobile (390x844) with Playwright.
//
// Run:  PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-resale-market-ui.smoke.mjs

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client');

const SELLER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const BUYER = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const OWNER2 = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const TOKENS = { 'tok-seller': SELLER, 'tok-buyer': BUYER };

let pass = 0, fail = 0; const failures = [];
function check(vp, name, ok, detail = '') {
  if (ok) { pass++; console.log('  ok   [' + vp + '] ' + name); }
  else { fail++; failures.push('[' + vp + '] ' + name + (detail ? ' :: ' + detail : '')); console.log('  FAIL [' + vp + '] ' + name + (detail ? ' :: ' + detail : '')); }
}

// ---- mock state (reset per scenario) ----
const mock = { enabled: true, listings: [], owners: [], history: {}, reserveError: null, posts: [], joeyIntents: [] };
function facts(tier, address, ups, label, features) {
  return { asOfMs: Date.now(), address, tier, installedUpgrades: ups.map(n => ({ id: n.toLowerCase().replace(/\W+/g, '-'), name: n })),
    appearance: { label, features }, baseUnits: 3, eligibleUpgradeUnits: ups.length, currentRewardUnits: 3 + ups.length };
}
function resetMock() {
  mock.enabled = true; mock.reserveError = null; mock.posts = []; mock.joeyIntents = [];
  mock.listings = [
    { listingId: 'rl_a', propertyId: 'starter-04', seller: SELLER, askDrops: '120000000', version: 3, status: 'active', createdAt: Date.now(), updatedAt: Date.now(),
      propertyFacts: facts('starter', 'Starter Lane 04', ['Garden bed', 'Porch swing'], 'Established', ['Flower beds', 'Paved path']) },
    { listingId: 'rl_b', propertyId: 'family-02', seller: OWNER2, askDrops: '250500000', version: 1, status: 'active', createdAt: Date.now(), updatedAt: Date.now(),
      propertyFacts: facts('family', 'Family Crescent 02', [], 'New build', []) }
  ];
  mock.owners = [{ propertyId: 'starter-04', owner: SELLER }, { propertyId: 'starter-02', owner: SELLER }, { propertyId: 'family-02', owner: OWNER2 }];
  mock.history = {
    'starter-04': [{ propertyId: 'starter-04', fromAcct: null, toAcct: OWNER2, kind: 'primary', priceDrops: '75000000', txHash: 'A'.repeat(64), at: Date.UTC(2026, 10, 10) },
      { propertyId: 'starter-04', fromAcct: OWNER2, toAcct: SELLER, kind: 'resale', priceDrops: '90000000', txHash: 'B'.repeat(64), at: Date.UTC(2026, 11, 1) }],
    'family-02': [{ propertyId: 'family-02', fromAcct: null, toAcct: OWNER2, kind: 'primary', priceDrops: '150000000', txHash: 'C'.repeat(64), at: Date.UTC(2026, 10, 12) }]
  };
}

const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
function send(res, code, body) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); }
async function readBody(req) { let s = ''; for await (const c of req) s += c; try { return JSON.parse(s || '{}'); } catch { return {}; } }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const acct = TOKENS[(req.headers.authorization || '').replace(/^Bearer /, '')] || null;
  if (url.pathname === '/api/estates/market' && req.method === 'GET') {
    return send(res, 200, { asOfMs: Date.now(), resaleEnabled: mock.enabled, marketplaceFeeDrops: '0', feeDisclosure: 'No marketplace fee. XRPL network fees apply.',
      settlement: 'buyer_pays_seller_directly', owners: mock.owners, listings: mock.enabled ? mock.listings : [] });
  }
  if (url.pathname === '/api/estates/history' && req.method === 'GET') {
    const id = String(url.searchParams.get('propertyId') || '');
    return send(res, 200, { propertyId: id, history: mock.history[id] || [] });
  }
  if (url.pathname.startsWith('/api/estates/joey/')) {
    if (!acct) return send(res, 401, { error: 'sign_in_with_xaman' });
    const b = req.method === 'POST' ? await readBody(req) : {};
    if (url.pathname === '/api/estates/joey/payment/intent') {
      mock.joeyIntents.push({ acct, reservationId: b.reservationId });
      return send(res, 200, { ok: true, intentId: 'ji_1', reservationId: b.reservationId, status: 'pending', expiresAt: Date.now() + 600000, chainId: 'xrpl:0',
        payment: { destination: SELLER, amountDrops: '120000000', memoType: 'burncity/estates', memoData: b.reservationId, txjson: { TransactionType: 'Payment' } } });
    }
    return send(res, 404, { ok: false, error: 'not_found' });
  }
  if (url.pathname.startsWith('/api/estates/resale/') && req.method === 'POST') {
    if (!acct) return send(res, 401, { error: 'sign_in_with_xaman' });
    const b = await readBody(req), op = url.pathname.slice('/api/estates/resale/'.length);
    mock.posts.push({ op, acct, body: b });
    if (op !== 'cancel' && !mock.enabled) return send(res, 409, { ok: false, error: 'estate_resale_disabled' });
    if (op === 'list') {
      if (b.approveTransfer !== true) return send(res, 400, { ok: false, error: 'seller_transfer_authorization_required' });
      if (!mock.owners.some(o => o.propertyId === b.propertyId && o.owner === acct)) return send(res, 400, { ok: false, error: 'not_property_owner' });
      const drops = Number(b.askDrops);
      if (!Number.isSafeInteger(drops) || drops < 1e6) return send(res, 400, { ok: false, error: 'invalid_ask' });
      const listing = { listingId: 'rl_' + b.propertyId, propertyId: b.propertyId, seller: acct, askDrops: String(drops), version: 1, status: 'active', createdAt: Date.now(), updatedAt: Date.now(),
        propertyFacts: facts('starter', 'Starter Lane 02', [], 'New build', []) };
      mock.listings.push(listing); mock.history[b.propertyId] = mock.history[b.propertyId] || [];
      return send(res, 200, { ok: true, listing });
    }
    if (op === 'cancel') {
      const l = mock.listings.find(x => x.listingId === b.listingId);
      if (!l || l.seller !== acct) return send(res, 400, { ok: false, error: 'listing_not_found' });
      mock.listings = mock.listings.filter(x => x !== l);
      return send(res, 200, { ok: true, listing: { ...l, status: 'cancelled' } });
    }
    if (op === 'reserve') {
      if (mock.reserveError) { const e = mock.reserveError; return send(res, e.status, { ok: false, error: e.error }); }
      const l = mock.listings.find(x => x.listingId === b.listingId);
      if (!l) return send(res, 400, { ok: false, error: 'listing_not_found' });
      if (l.seller === acct) return send(res, 400, { ok: false, error: 'cannot_buy_own_listing' });
      if (b.expectedTitleVersion !== undefined && b.expectedTitleVersion !== l.version) return send(res, 409, { ok: false, error: 'title_version_mismatch' });
      return send(res, 200, { ok: true, reservation: { reservationId: 'rr_' + l.listingId, listingId: l.listingId, propertyId: l.propertyId, destination: l.seller,
        amountDrops: l.askDrops, memoType: 'burncity/estates-resale', memoData: 'rr_' + l.listingId, expiresAt: Date.now() + 15 * 60 * 1000 } });
    }
    if (op === 'payment/start') return send(res, 200, { ok: true, uuid: 'u-1', qr: null, deeplink: 'https://xumm.app/sign/u-1', reservationId: b.reservationId });
    if (op === 'payment/confirm') return send(res, 202, { ok: false, pending: true, error: 'awaiting_xaman_signature' });
    return send(res, 404, { error: 'not_found' });
  }
  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
  // static client files
  let p = decodeURIComponent(url.pathname); if (p === '/') p = '/estate-properties.html';
  const file = path.join(CLIENT, p);
  if (!file.startsWith(CLIENT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const HARNESS = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>resale market harness</title><style>body{margin:0;padding:12px;background:#0e1520;color:#fff;font-family:system-ui}</style></head><body>' +
  '<main id="host"></main><script>window.__ESTATES_RESALE_MARKET_NO_AUTOMOUNT__=true;</script>' +
  '<script type="module">import { mountEstatesResaleMarketUi } from "/js/estates-resale-market-ui.mjs";' +
  'window.__ui = mountEstatesResaleMarketUi({ api: location.origin, mountPoint: document.getElementById("host"), pollMs: 300 });' +
  'window.__uiReady = window.__ui.load();</script></body></html>';

async function open(browser, vp, { token, acct, page = '/__harness' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 500, hasTouch: vp.w < 500, deviceScaleFactor: vp.w < 500 ? 3 : 1 });
  await ctx.addInitScript(([t, a]) => { try { localStorage.clear(); if (t) { localStorage.setItem('bcToken', t); localStorage.setItem('bcAcct', a); } } catch {} }, [token || '', acct || '']);
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push('pageerror: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await pg.route('**/__harness', r => r.fulfill({ status: 200, contentType: 'text/html', body: HARNESS }));
  await pg.goto(base + page);
  await pg.evaluate(() => window.__uiReady ?? new Promise(r => setTimeout(r, 800)));
  await pg.waitForTimeout(150);
  return { ctx, pg, errors };
}

async function layout(pg) {
  return pg.evaluate(() => {
    const over = document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth;
    const small = [];
    for (const e of document.querySelectorAll('#estates-resale-market button, #estates-resale-market input:not([type=checkbox]), #estates-resale-market a.erm-link, .erm-modal button, .erm-modal a.erm-link, #bcEstatesJoey button')) {
      const r = e.getBoundingClientRect(); if (!r.width && !r.height) continue;
      if (r.height < 44) small.push((e.dataset.testid || e.textContent.trim()).slice(0, 30) + '=' + Math.round(r.height));
    }
    for (const e of document.querySelectorAll('#estates-resale-market label.erm-check')) { const r = e.getBoundingClientRect(); if (r.height && r.height < 44) small.push('checkbox-label=' + Math.round(r.height)); }
    return { over, sw: document.documentElement.scrollWidth, iw: window.innerWidth, small };
  });
}

let base = '';
async function run() {
  resetMock();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try {
    for (const vp of [{ name: 'desktop 1280x800', w: 1280, h: 800 }, { name: 'mobile 390x844', w: 390, h: 844 }]) {
      const V = vp.name; console.log('\n== ' + V + ' ==');

      // 1. hidden when disabled
      resetMock(); mock.enabled = false;
      {
        const { ctx, pg, errors } = await open(browser, vp);
        const st = await pg.evaluate(() => { const r = document.getElementById('estates-resale-market'); return { exists: !!r, hidden: r ? r.hidden : null, visible: r ? r.getBoundingClientRect().height > 0 : false, enabled: r?.dataset.enabled, kids: r?.childElementCount }; });
        check(V, 'disabled: panel exists but stays hidden', st.exists && st.hidden === true && !st.visible && st.enabled === 'false', JSON.stringify(st));
        check(V, 'disabled: panel inactive (no rendered content, no modal)', st.kids === 0 && (await pg.$('[data-testid=buyer-modal]')) === null, JSON.stringify(st));
        const real = await open(browser, vp, { page: '/estate-properties.html' });
        const rst = await real.pg.evaluate(() => { const r = document.getElementById('estates-resale-market'); return r ? { hidden: r.hidden, h: r.getBoundingClientRect().height } : null; });
        check(V, 'disabled: hidden on the real estate-properties.html page', !rst || (rst.hidden && rst.h === 0), JSON.stringify(rst));
        check(V, 'disabled: no page errors', errors.length === 0 && real.errors.length === 0, errors.concat(real.errors).join(' | '));
        await real.ctx.close(); await ctx.close();
      }

      // 2. visitor read-only view
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp);
        const st = await pg.evaluate(() => {
          const r = document.getElementById('estates-resale-market');
          const card = r.querySelector('[data-listing-id=rl_a]');
          const f = k => card?.querySelector('[data-fact=' + k + ']')?.textContent || '';
          return { visible: !r.hidden && r.getBoundingClientRect().height > 0, cards: r.querySelectorAll('[data-listing-id]').length,
            propertyId: f('propertyId'), tier: f('tier'), ask: f('ask'), tv: f('titleVersion'), ups: f('upgrades'), yard: f('yard'),
            history: [...(card?.querySelectorAll('[data-fact=history] li') || [])].map(li => li.textContent),
            ownerControls: !!r.querySelector('[data-testid=owner-controls]'), joeyPrompt: !!document.getElementById('bcEstatesJoey') };
        });
        check(V, 'visitor: panel visible with both active listings', st.visible && st.cards === 2, JSON.stringify(st));
        check(V, 'visitor: fact sheet property ID + tier', st.propertyId === 'starter-04' && st.tier === 'starter', JSON.stringify(st));
        check(V, 'visitor: fact sheet asking XRP + title version', st.ask === '120 XRP' && st.tv === '3', JSON.stringify(st));
        check(V, 'visitor: fact sheet installed upgrades', /Garden bed/.test(st.ups) && /Porch swing/.test(st.ups), st.ups);
        check(V, 'visitor: fact sheet yard summary', /Established/.test(st.yard) && /Flower beds/.test(st.yard), st.yard);
        check(V, 'visitor: verified ownership history (primary + resale)', st.history.length === 2 && /Primary purchase/.test(st.history[0]) && /Resale/.test(st.history[1]), JSON.stringify(st.history));
        check(V, 'visitor: read-only (no owner controls, no wallet prompt)', !st.ownerControls && !st.joeyPrompt, JSON.stringify(st));
        const noneListed = await pg.evaluate(() => [...document.querySelectorAll('[data-listing-id=rl_b] [data-fact=upgrades]')].map(e => e.textContent)[0]);
        check(V, 'visitor: empty upgrades shown as none recorded', noneListed === 'None recorded', noneListed);
        let L = await layout(pg);
        check(V, 'visitor: zero horizontal overflow', !L.over, JSON.stringify(L));
        check(V, 'visitor: tap targets >= 44px', L.small.length === 0, L.small.join(','));
        await pg.screenshot({ path: '/workspace/estates-p4b-shots/' + (vp.w < 500 ? 'mobile' : 'desktop') + '-visitor.png', fullPage: true }).catch(() => {});

        // 5a. visitor taps buy -> sign-in required, no reserve call
        await pg.click('[data-listing-id=rl_a] [data-testid=buy]');
        await pg.waitForSelector('[data-testid=buyer-modal]');
        const ve = await pg.$eval('[data-testid=buyer-error]', e => ({ hidden: e.hidden, text: e.textContent }));
        check(V, 'visitor: buy asks to sign in without reserving', !ve.hidden && /Sign in/.test(ve.text) && !mock.posts.some(p => p.op === 'reserve'), JSON.stringify(ve));
        check(V, 'visitor: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // 3. owner controls
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp, { token: 'tok-seller', acct: SELLER });
        check(V, 'owner: owner controls shown for signed-in owner', !!(await pg.$('[data-testid=owner-controls]')));
        check(V, 'owner: own listing offers cancel', !!(await pg.$('[data-owned-property="starter-04"] [data-testid=owner-cancel]')));
        await pg.click('[data-owned-property="starter-02"] [data-testid=list-for-sale]');
        await pg.fill('[data-owned-property="starter-02"] [data-testid=ask-input]', '80.5');
        await pg.click('[data-owned-property="starter-02"] [data-testid=review-listing]');
        const noApprove = await pg.$eval('[data-owned-property="starter-02"] [role=alert]', e => e.hidden ? '' : e.textContent).catch(() => '');
        check(V, 'owner: review blocked until transfer approval ticked', /approve/i.test(noApprove) && !(await pg.$('[data-testid=list-preview]')), noApprove);
        await pg.check('[data-owned-property="starter-02"] [data-testid=approve-transfer]');
        await pg.click('[data-owned-property="starter-02"] [data-testid=review-listing]');
        await pg.waitForSelector('[data-testid=list-preview]');
        const pv = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=list-preview] [data-preview]')].map(e => [e.dataset.preview, e.textContent])));
        check(V, 'owner: confirmation preview shows property, asking XRP, fee/net, title version',
          pv.propertyId === 'starter-02' && pv.ask === '80.5 XRP' && pv.fee === '0 XRP' && /^80\.5 XRP/.test(pv.net) && /^1/.test(pv.titleVersion), JSON.stringify(pv));
        check(V, 'owner: nothing submitted before confirm', !mock.posts.some(p => p.op === 'list'));
        let L = await layout(pg);
        check(V, 'owner: preview layout clean (no overflow, >= 44px)', !L.over && L.small.length === 0, JSON.stringify(L));
        await pg.screenshot({ path: '/workspace/estates-p4b-shots/' + (vp.w < 500 ? 'mobile' : 'desktop') + '-owner-preview.png', fullPage: true }).catch(() => {});
        await pg.click('[data-testid=confirm-listing]');
        await pg.waitForSelector('[data-listing-id="rl_starter-02"]');
        const lp = mock.posts.find(p => p.op === 'list');
        check(V, 'owner: confirm posts list with drops string + approveTransfer', !!lp && lp.body.propertyId === 'starter-02' && String(lp.body.askDrops) === '80500000' && lp.body.approveTransfer === true && lp.acct === SELLER, JSON.stringify(lp));
        // cancel
        await pg.click('[data-owned-property="starter-04"] [data-testid=owner-cancel]');
        await pg.waitForFunction(() => !document.querySelector('[data-listing-id=rl_a]'));
        const cp = mock.posts.find(p => p.op === 'cancel');
        const cancelled = await pg.evaluate(() => document.querySelector('[data-owned-property="starter-04"] [role=status]')?.textContent || '');
        check(V, 'owner: cancel active listing posts cancel and removes it', !!cp && cp.body.listingId === 'rl_a' && !(await pg.$('[data-listing-id=rl_a]')), JSON.stringify(cp));
        check(V, 'owner: cancel confirmation message', /canceled/i.test(cancelled), cancelled);
        L = await layout(pg);
        check(V, 'owner: layout clean after changes', !L.over && L.small.length === 0, JSON.stringify(L));
        check(V, 'owner: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // 4. buyer modal: Xaman + Joey
      resetMock();
      {
        const { ctx, pg, errors } = await open(browser, vp, { token: 'tok-buyer', acct: BUYER });
        check(V, 'buyer: signed-in non-owner sees no owner controls', !(await pg.$('[data-testid=owner-controls]')));
        await pg.click('[data-listing-id=rl_a] [data-testid=buy]');
        await pg.waitForSelector('[data-testid=expiry-countdown]');
        const rp = mock.posts.find(p => p.op === 'reserve');
        check(V, 'buyer: reserve sent with listingId and seen title version', !!rp && rp.body.listingId === 'rl_a' && rp.body.expectedTitleVersion === 3 && rp.acct === BUYER, JSON.stringify(rp));
        const bm = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=buyer-modal] [data-buy]')].map(e => [e.dataset.buy, e.textContent])));
        check(V, 'buyer: modal shows exact XRP amount', bm.amount === '120 XRP', JSON.stringify(bm));
        check(V, 'buyer: modal shows title version', bm.titleVersion === '3', JSON.stringify(bm));
        const c1 = await pg.$eval('[data-testid=expiry-countdown]', e => e.textContent);
        await pg.waitForTimeout(2200);
        const c2 = await pg.$eval('[data-testid=expiry-countdown]', e => e.textContent);
        const secs = t => { const m = /^(\d+):(\d\d)$/.exec(t); return m ? +m[1] * 60 + +m[2] : NaN; };
        check(V, 'buyer: live expiry countdown ticks down', /^1[45]:\d\d$/.test(c1) && secs(c2) < secs(c1), c1 + ' -> ' + c2);
        check(V, 'buyer: Xaman and Joey Wallet options offered', !!(await pg.$('[data-testid=pay-xaman]')) && !!(await pg.$('[data-testid=pay-joey]')));
        let L = await layout(pg);
        check(V, 'buyer: modal layout clean (no overflow, >= 44px)', !L.over && L.small.length === 0, JSON.stringify(L));
        await pg.screenshot({ path: '/workspace/estates-p4b-shots/' + (vp.w < 500 ? 'mobile' : 'desktop') + '-buyer-modal.png' }).catch(() => {});
        await pg.click('[data-testid=pay-xaman]');
        await pg.waitForSelector('[data-testid=xaman-link]');
        const sp = mock.posts.find(p => p.op === 'payment/start');
        const xl = await pg.$eval('[data-testid=xaman-link]', a => a.href);
        const xt = await pg.$eval('[data-testid=pay-box]', e => e.textContent);
        check(V, 'buyer: Xaman flow starts payment for the reservation and shows deep link', !!sp && sp.body.reservationId === 'rr_rl_a' && xl === 'https://xumm.app/sign/u-1' && /120 XRP/.test(xt), JSON.stringify({ sp, xl, xt }));
        await pg.waitForTimeout(500);
        check(V, 'buyer: Xaman flow polls payment/confirm', mock.posts.some(p => p.op === 'payment/confirm' && p.body.reservationId === 'rr_rl_a'));
        await pg.click('[data-testid=buyer-close]');
        check(V, 'buyer: modal closes', !(await pg.$('[data-testid=buyer-modal]')));

        await pg.click('[data-listing-id=rl_b] [data-testid=buy]');
        await pg.waitForSelector('[data-testid=expiry-countdown]');
        await pg.click('[data-testid=pay-joey]');
        await pg.waitForSelector('#bcEstatesJoey', { timeout: 5000 }).catch(() => {});
        check(V, 'buyer: Joey Wallet option opens the #1013 Joey dialog for this reservation', !!(await pg.$('#bcEstatesJoey')) && mock.joeyIntents.some(j => j.reservationId === 'rr_rl_b' && j.acct === BUYER), JSON.stringify(mock.joeyIntents));
        L = await layout(pg);
        check(V, 'buyer: Joey dialog layout no horizontal overflow', !L.over, JSON.stringify(L));
        check(V, 'buyer: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }

      // 5. error states
      for (const [label, err, re] of [
        ['stale title version', { status: 409, error: 'title_version_mismatch' }, /stale title version/i],
        ['already sold', { status: 400, error: 'already_sold' }, /already been sold/i],
        ['already sold (not_listed)', { status: 400, error: 'not_listed' }, /no longer listed/i],
        ['canceled listing', { status: 400, error: 'listing_canceled' }, /canceled this listing/i],
        ['canceled listing (cancelled)', { status: 400, error: 'listing_cancelled' }, /canceled this listing/i]
      ]) {
        resetMock(); mock.reserveError = err;
        const { ctx, pg, errors } = await open(browser, vp, { token: 'tok-buyer', acct: BUYER });
        await pg.click('[data-listing-id=rl_a] [data-testid=buy]');
        await pg.waitForSelector('[data-testid=buyer-error]:not([hidden])');
        const e = await pg.$eval('[data-testid=buyer-error]', x => ({ text: x.textContent, code: x.dataset.error, visible: x.getBoundingClientRect().height > 0 }));
        const payOffered = !!(await pg.$('[data-testid=pay-xaman]'));
        check(V, 'error: ' + label + ' shows a clear message', e.visible && re.test(e.text) && e.code === err.error && !payOffered, JSON.stringify(e));
        const L = await layout(pg);
        check(V, 'error: ' + label + ' layout clean', !L.over && L.small.length === 0, JSON.stringify(L));
        check(V, 'error: ' + label + ' no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }
    }
  } finally {
    await browser.close(); server.close();
  }
  console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total');
  if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
}
run().catch(e => { console.error(e); process.exit(1); });
