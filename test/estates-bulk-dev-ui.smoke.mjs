// Phase 2B browser smoke test: Estates bulk / DEV distribution / transfer & gifts / DEV neighborhood panel.
// Serves client/ from a local HTTP server with mocked /api/estates/* routes, then drives
// client/estate-properties.html on desktop (1280x800) and mobile (390x844) with Playwright.
//
// Run:  node test/estates-bulk-dev-ui.smoke.mjs
// playwright-core is loaded from process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core'.
// Optional: PLAYWRIGHT_CHROMIUM_PATH=/path/to/chrome (otherwise Playwright's own Chromium is used).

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
const RECIPIENT_A = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const RECIPIENT_B = 'rLNaPoKeeBjZe2qs6x52yVPZpZ8td4dc6w';
const ISSUER = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAABlbFJy0VAAAAP///+bYgZ6QXJseAAAAPQY2x4Zm9uZzF4aWcAAAA=', 'base64');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

function freshState() {
  return {
    requests: [],
    portfolio: [
      { propertyId: 'trailer-0003', address: 'Cedar Trailer Parks 0003', listed: false, canTransfer: true, receivedAsGift: null },
      { propertyId: 'trailer-0004', address: 'Cedar Trailer Parks 0004', listed: false, canTransfer: true, receivedAsGift: null },
      { propertyId: 'trailer-0009', address: 'Cedar Trailer Parks 0009', listed: false, canTransfer: true,
        receivedAsGift: { giftId: 'gft_1', fromAcct: RECIPIENT_A, source: 'distribution', batchId: 'dst_0', receivedAt: 1_800_000_000_000, canReturn: true } }
    ],
    profile: null,
    lastPreview: null
  };
}

const summary = {
  ownedLots: 3, ownedByTier: { trailer: 3, apartment: 0, starter: 0, family: 0, mansion: 0 }, ownedTrailerLots: 3,
  ownedPropertyIds: ['trailer-0003', 'trailer-0004', 'trailer-0009'], verifiedPrimaryLots: 25, verifiedPrimarySpendXrp: 75,
  devEligible: true, giftsReceivedActive: 1, giftsGivenActive: 0,
  trailerExpansion: { district: 'cedar-trailer-parks', legacyLots: 10, releasedLots: 40, expandedLots: 30, maxLots: 1000 }
};

function startServer({ enabled }) {
  const state = freshState();
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (p.startsWith('/api/')) {
      let body = null;
      if (req.method === 'POST') { let b = ''; for await (const c of req) b += c; try { body = JSON.parse(b || '{}'); } catch { body = {}; } }
      state.requests.push({ method: req.method, path: p, body, auth: req.headers.authorization || '' });
      const bulk = p.startsWith('/api/estates/bulk/') || p === '/api/estates/portfolio/transfer' || p === '/api/estates/gifts/return' || p.startsWith('/api/estates/dev/neighborhood');
      if (bulk && !enabled) return json(res, 404, { ok: false, error: 'estates_bulk_checkout_disabled' });

      if (p === '/api/estates/bulk/catalog') return json(res, 200, { ok: true, tier: 'trailer', label: 'Trailer', currency: 'XRP', unitPriceXrp: 3, unitPriceDrops: 3_000_000, minQuantity: 1, maxQuantity: 150, availableRemaining: 900, treasury: 'rTreasuryXXXXXXXXXXXXXXXXXXXXXXXXX', memoType: 'burncity/estates-bulk' });
      if (p === '/api/estates/bulk/reserve' && req.method === 'POST') {
        const q = body.quantity;
        if (!Number.isInteger(q) || q < 1 || q > 150) return json(res, 400, { ok: false, error: 'invalid_quantity' });
        return json(res, 201, { ok: true, replayed: false, checkout: { checkoutId: 'blk_smoke01', buyer: DEV, tier: 'trailer', quantity: q, unitPriceDrops: 3_000_000, totalDrops: 3_000_000 * q, treasury: 'rTreasuryXXXXXXXXXXXXXXXXXXXXXXXXX', memoType: 'burncity/estates-bulk', memoData: 'blk_smoke01', status: 'reserved', expiresAt: 1_800_000_900_000, propertyIds: Array.from({ length: q }, (_, i) => 'trailer-' + String(11 + i).padStart(4, '0')) } });
      }
      if (p === '/api/estates/bulk/confirm' && req.method === 'POST') {
        if (!/^[A-Fa-f0-9]{64}$/.test(body.txHash || '')) return json(res, 400, { ok: false, error: 'invalid_transaction_hash' });
        return json(res, 200, { ok: true, checkout: { checkoutId: body.checkoutId, status: 'settled', propertyIds: ['trailer-0011'] } });
      }
      if (p === '/api/estates/bulk/cancel') return json(res, 200, { ok: true, checkout: { checkoutId: body?.checkoutId, status: 'cancelled' } });
      if (p === '/api/estates/bulk/holders/snapshot' && req.method === 'POST') {
        const holders = Array.from({ length: 30 }, (_, i) => ({ account: i === 0 ? RECIPIENT_A : i === 1 ? RECIPIENT_B : 'rHolder' + String(i).padStart(2, '0') + 'xxxxxxxxxxxxxxxxxx', balance: String(10000 - i * 100) }));
        return json(res, 200, { ok: true, snapshot: { ledgerIndex: 99123456, ledgerHash: 'A'.repeat(64), issuer: body.issuer, currency: body.currency, currencyHex: body.currency, holders,
          exclusions: [{ account: ISSUER, balance: '0', reason: 'issuer', description: 'Token issuer account' }, { account: 'rBlackhole11111111111111111111111', balance: '5', reason: 'blackhole', description: 'Known burn account' }], stats: {} } });
      }
      if (p === '/api/estates/bulk/distribution/preview' && req.method === 'POST') {
        let targets;
        if (body.mode === 'top') targets = [RECIPIENT_A, RECIPIENT_B].concat(Array.from({ length: Math.max(0, body.top - 2) }, (_, i) => 'rHolder' + String(i + 2).padStart(2, '0') + 'xxxxxxxxxxxxxxxxxx')).slice(0, body.top);
        else targets = body.selected || [];
        const alloc = new Map((body.allocations || []).map(a => [a.wallet, a.quantity]));
        let cursor = 0;
        const assignments = targets.map(w => { const qty = alloc.get(w) || body.perHolder || 1; const ids = Array.from({ length: qty }, (_, i) => 'trailer-' + String(11 + cursor + i).padStart(4, '0')); cursor += qty; return { wallet: w, quantity: qty, propertyIds: ids }; });
        state.lastPreview = { distributionId: 'dst_smoke01', checkoutId: body.checkoutId, devWallet: DEV, mode: body.mode, status: 'previewed', snapshot: body.mode === 'top' ? { ledgerIndex: 99123456, ledgerHash: 'A'.repeat(64), holderCount: 30, excludedCount: 2 } : null, assignments, retainedByDev: [], totalAssigned: cursor, totalAvailable: cursor, createdAt: 1_800_000_000_000 };
        return json(res, 200, { ok: true, preview: state.lastPreview });
      }
      if (p === '/api/estates/bulk/distribution/commit' && req.method === 'POST') {
        if (body.confirm !== true) return json(res, 400, { ok: false, error: 'confirmation_required' });
        const pv = state.lastPreview;
        return json(res, 200, { ok: true, receipt: { distributionId: pv.distributionId, checkoutId: pv.checkoutId, purchaseTx: 'B'.repeat(64), devWallet: DEV, mode: pv.mode, ledgerIndex: 99123456, ledgerHash: 'A'.repeat(64), excludedCount: 2, exclusions: [], assignments: pv.assignments, retainedByDev: [], totalAssigned: pv.totalAssigned, totalAvailable: pv.totalAvailable, committedAt: 1_800_000_100_000 } });
      }
      if (p === '/api/estates/bulk/portfolio') return json(res, 200, { ok: true, wallet: DEV, count: state.portfolio.length, properties: state.portfolio, devEligibility: { eligible: true, totalXrp: 75, thresholdXrp: 75 } });
      if (p === '/api/estates/portfolio/transfer' && req.method === 'POST') {
        const ids = body.propertyIds || [];
        state.portfolio = state.portfolio.filter(x => !ids.includes(x.propertyId));
        return json(res, 200, { ok: true, transferId: 'trf_smoke01', fromAcct: DEV, toAcct: body.toAcct, propertyIds: ids, giftIds: ids.map((_, i) => 'gft_t' + i), count: ids.length, at: 1_800_000_200_000 });
      }
      if (p === '/api/estates/gifts/return' && req.method === 'POST') {
        const g = state.portfolio.find(x => x.propertyId === body.propertyId && x.receivedAsGift);
        if (!g) return json(res, 409, { ok: false, error: 'gift_not_returnable' });
        state.portfolio = state.portfolio.filter(x => x !== g);
        return json(res, 200, { ok: true, returnId: 'ret_smoke01', giftId: g.receivedAsGift.giftId, propertyId: g.propertyId, returnedFrom: DEV, returnedTo: g.receivedAsGift.fromAcct, at: 1_800_000_300_000 });
      }
      if (p === '/api/estates/dev/neighborhood/me') return json(res, 200, { ok: true, wallet: DEV, eligibility: { eligible: true, totalXrp: 75, thresholdXrp: 75 }, profile: state.profile, areaSummary: summary });
      if (p === '/api/estates/dev/neighborhood' && req.method === 'POST') {
        if (/[<>]/.test(body.projectName || '')) return json(res, 400, { ok: false, error: 'project_name_unsafe_characters' });
        state.profile = { wallet: DEV, projectName: body.projectName, description: body.description || '', logoUrl: body.logoUrl || null, officialLinks: body.officialLinks || [], displayNote: body.displayNote || '', createdAt: 1_800_000_000_000, updatedAt: 1_800_000_400_000 };
        return json(res, 200, { ok: true, profile: state.profile, areaSummary: summary });
      }
      if (p === '/api/estates/dev/neighborhoods') return json(res, 200, { ok: true, count: state.profile ? 1 : 0, neighborhoods: state.profile ? [{ ...state.profile, areaSummary: summary }] : [] });
      if (p.startsWith('/api/estates/dev/neighborhood/')) {
        if (!state.profile) return json(res, 404, { ok: false, error: 'neighborhood_not_found' });
        return json(res, 200, { ok: true, neighborhood: { ...state.profile, areaSummary: summary } });
      }
      // Surrounding Estates page reads: benign, well-formed empty responses so the page renders cleanly.
      if (p === '/api/estates/status') return json(res, 200, { salesEnabled: false });
      if (p === '/api/estates/ownership') return json(res, 200, { properties: [] });
      if (p === '/api/estates/portfolio') return json(res, 200, { owned: [], portfolio: { properties: [], portfolioShareUnits: 0, totalShareUnits: 0 } });
      if (p === '/api/estates/market') return json(res, 200, { resaleEnabled: false, owners: [], listings: [] });
      return json(res, 404, { error: 'not_found' });
    }
    // Static client files.
    let rel = decodeURIComponent(p === '/' ? '/index.html' : p);
    const file = path.normalize(path.join(CLIENT, rel));
    if (!file.startsWith(CLIENT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, state, base: 'http://127.0.0.1:' + server.address().port })));
}

const results = [];
function check(cond, label) {
  results.push({ ok: !!cond, label });
  console.log((cond ? '  ok   ' : '  FAIL ') + label);
}

async function launch() {
  const opts = { headless: true };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) opts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  try { return await chromium.launch(opts); }
  catch (e) {
    if (opts.executablePath) throw e;
    for (const c of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(c)) return chromium.launch({ headless: true, executablePath: c });
    throw e;
  }
}

async function newPage(browser, vp, base, enabled = true) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: vp.mobile ? 3 : 1 });
  await context.addInitScript(() => { try { localStorage.setItem('bcToken', 'smoke-token'); } catch {} });
  // External logo image: serve a tiny PNG so the preview never depends on the network.
  await context.route(/^https:\/\/cdn\.example\.com\//, route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1x1 }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const at = m.location()?.url || '';
    // The flag-off signal is a 404 from #1012's public catalog; Chromium logs any 404 response as a resource error.
    if (!enabled && /\/api\/estates\/bulk\/catalog$/.test(at) && /404/.test(m.text())) return;
    errors.push('console: ' + m.text() + ' @ ' + at);
  });
  await page.goto(base + '/estate-properties.html', { waitUntil: 'load' });
  return { context, page, errors };
}

const overflow = page => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bsw: document.body.scrollWidth }));

async function smallTargets(page) {
  return page.evaluate(() => {
    const root = document.getElementById('estates-bulk-dev');
    const bad = [];
    for (const n of root.querySelectorAll('button, input, select, textarea, a')) {
      if (n.closest('[hidden]')) continue;
      const r = n.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (n.matches('input[type=checkbox], input[type=radio]')) {
        const lab = n.closest('label');
        const lr = lab ? lab.getBoundingClientRect() : r;
        if (lr.height < 44 && r.height < 24) bad.push(n.id || n.getAttribute('aria-label') || n.outerHTML.slice(0, 60));
        continue;
      }
      if (r.height < 43.5) bad.push((n.id || n.textContent || n.tagName).slice(0, 40) + ' h=' + Math.round(r.height));
    }
    return bad;
  });
}

async function runViewport(browser, vp) {
  console.log('\n=== ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') ===');
  const tag = vp.name + ': ';

  // Flag OFF.
  {
    const { server, base } = await startServer({ enabled: false });
    const { context, page, errors } = await newPage(browser, vp, base, false);
    await page.waitForTimeout(800);
    const panel = await page.$('#estates-bulk-dev');
    const visible = panel ? await panel.isVisible() : false;
    check(!visible, tag + 'flag OFF: panel hidden/not rendered');
    check(errors.length === 0, tag + 'flag OFF: zero page/console errors' + (errors.length ? ' -> ' + errors.join(' | ') : ''));
    await context.close(); server.close();
  }

  // Flag ON.
  const { server, base, state } = await startServer({ enabled: true });
  const { context, page, errors } = await newPage(browser, vp, base, true);
  await page.waitForSelector('#estates-bulk-dev:not([hidden])', { timeout: 10000 });
  check(await page.isVisible('#estates-bulk-dev'), tag + 'flag ON: panel visible');
  check((await page.$$('#estates-bulk-dev [role=tab]')).length === 4, tag + 'four tabs rendered');

  // a. Buy
  const quote = () => page.textContent('#ebd-quote');
  check(/1 × 3 XRP = 3 XRP/.test(await quote()), tag + 'buy: initial quote 1 = 3 XRP');
  for (const n of [10, 25, 50, 100, 150]) {
    await page.click('#estates-bulk-dev button[data-preset="' + n + '"]');
    check((await quote()).includes('= ' + (3 * n).toLocaleString('en-US') + ' XRP'), tag + 'buy: preset ' + n + ' -> ' + 3 * n + ' XRP');
  }
  await page.fill('#ebd-qty', '7');
  check((await quote()).includes('= 21 XRP'), tag + 'buy: typed quantity 7 -> 21 XRP');
  await page.click('#estates-bulk-dev button[aria-label="Increase quantity"]');
  check((await page.inputValue('#ebd-qty')) === '8' && (await quote()).includes('= 24 XRP'), tag + 'buy: stepper + -> 8 = 24 XRP');
  await page.click('#estates-bulk-dev button[data-preset="25"]');
  await page.click('#ebd-reserve');
  await page.waitForSelector('#ebd-checkout-card');
  const reserveReq = state.requests.find(r => r.path === '/api/estates/bulk/reserve');
  check(reserveReq && reserveReq.body.quantity === 25 && reserveReq.auth === 'Bearer smoke-token', tag + 'buy: reserve sent quantity 25 with session token');
  check((await page.textContent('#ebd-checkout-total')).includes('75 XRP'), tag + 'buy: checkout shows server total 75 XRP');
  await page.fill('#ebd-tx-hash', 'C'.repeat(64));
  await page.click('#ebd-confirm-payment');
  await page.waitForFunction(() => /Settled/.test(document.getElementById('ebd-confirm-status')?.textContent || ''));
  check(true, tag + 'buy: confirm payment flow settles');
  check((await page.inputValue('#ebd-dist-checkout')) === 'blk_smoke01', tag + 'buy: checkout ID carried into distribution planner');

  // b. Snapshot + distribution
  await page.click('#ebd-tab-distribute');
  check(await page.isVisible('#ebd-panel-distribute'), tag + 'distribution tab opens');
  await page.fill('#ebd-issuer', ISSUER);
  await page.fill('#ebd-currency', 'BURN');
  await page.click('#ebd-snapshot');
  await page.waitForSelector('#ebd-snapshot-card');
  const ledger = await page.textContent('#ebd-snapshot-ledger');
  check(ledger.includes('99123456') && ledger.includes('A'.repeat(64)), tag + 'snapshot: validated ledger index + hash rendered');
  check((await page.textContent('#ebd-snapshot-counts')).includes('30 holders') && (await page.textContent('#ebd-snapshot-counts')).includes('2 excluded'), tag + 'snapshot: holder and exclusion counts');
  check((await page.$$('#ebd-exclusions tbody tr')).length === 2 && (await page.textContent('#ebd-exclusions')).includes('blackhole'), tag + 'snapshot: exclusions list with reasons');
  await page.selectOption('#ebd-top', '10');
  await page.click('#ebd-preview');
  await page.waitForSelector('#ebd-preview-table');
  const prevReq = state.requests.filter(r => r.path === '/api/estates/bulk/distribution/preview').pop();
  check(prevReq.body.mode === 'top' && prevReq.body.top === 10 && prevReq.body.checkoutId === 'blk_smoke01' && prevReq.body.perHolder === 1, tag + 'planner: preview request top 10, 1 per wallet');
  const rows = await page.$$eval('#ebd-preview-table tbody tr', trs => trs.map(tr => [...tr.children].map(td => td.textContent)));
  check(rows.length === 10 && rows[0][0] === 'trailer-0011' && rows[0][1] === RECIPIENT_A && rows[0][2] === '1' && rows[9][0] === 'trailer-0020', tag + 'planner: preview table exact property IDs, recipients, quantities');
  check(await page.isDisabled('#ebd-commit'), tag + 'planner: commit disabled before explicit confirm');
  await page.check('#ebd-confirm-check');
  check(!(await page.isDisabled('#ebd-commit')), tag + 'planner: commit enabled after confirm checkbox');
  await page.click('#ebd-commit');
  await page.waitForSelector('#ebd-receipt-card');
  const commitReq = state.requests.find(r => r.path === '/api/estates/bulk/distribution/commit');
  check(commitReq.body.confirm === true && commitReq.body.distributionId === 'dst_smoke01', tag + 'planner: commit sent confirm:true');
  const receiptText = await page.textContent('#ebd-receipt-meta');
  check(receiptText.includes('dst_smoke01') && receiptText.includes('blk_smoke01') && receiptText.includes('committed'), tag + 'receipt: IDs, timestamp, status rendered');
  check((await page.$$('#ebd-receipt-table tbody tr')).length === 10 && (await page.textContent('#ebd-receipt-json')).includes('"distributionId": "dst_smoke01"'), tag + 'receipt: rows + raw JSON available');
  check(await page.isVisible('#ebd-receipt-download'), tag + 'receipt: download JSON button');

  // explicit multi-lot allocation, manual mode
  await page.check('#ebd-mode-manual');
  await page.check('#ebd-alloc-explicit');
  await page.fill('#ebd-explicit', RECIPIENT_A + ' 3\n' + RECIPIENT_B + ' 2');
  await page.click('#ebd-preview');
  await page.waitForFunction(() => document.querySelectorAll('#ebd-preview-table tbody tr').length === 5);
  const prevReq2 = state.requests.filter(r => r.path === '/api/estates/bulk/distribution/preview').pop();
  const rows2 = await page.$$eval('#ebd-preview-table tbody tr', trs => trs.map(tr => [...tr.children].map(td => td.textContent)));
  check(prevReq2.body.mode === 'manual' && JSON.stringify(prevReq2.body.allocations) === JSON.stringify([{ wallet: RECIPIENT_A, quantity: 3 }, { wallet: RECIPIENT_B, quantity: 2 }]), tag + 'planner: manual explicit multi-lot allocations sent');
  check(rows2.filter(r => r[1] === RECIPIENT_A).length === 3 && rows2.filter(r => r[1] === RECIPIENT_B).length === 2 && rows2[0][2] === '3', tag + 'planner: explicit allocation preview rows (3 + 2 lots)');

  // c. Portfolio transfer + gift return
  await page.click('#ebd-tab-portfolio');
  await page.waitForSelector('#ebd-portfolio-list input[data-property]');
  check((await page.$$('#ebd-portfolio-list input[data-property]')).length === 3, tag + 'portfolio: owned properties listed with checkboxes');
  await page.check('#ebd-portfolio-list input[data-property="trailer-0003"]');
  await page.check('#ebd-portfolio-list input[data-property="trailer-0004"]');
  await page.fill('#ebd-transfer-to', RECIPIENT_B);
  await page.click('#ebd-transfer');
  await page.waitForFunction(() => /Transferred 2/.test(document.getElementById('ebd-portfolio-status')?.textContent || ''));
  const trReq = state.requests.find(r => r.path === '/api/estates/portfolio/transfer');
  check(trReq && trReq.body.toAcct === RECIPIENT_B && JSON.stringify(trReq.body.propertyIds) === JSON.stringify(['trailer-0003', 'trailer-0004']), tag + 'portfolio: multi-select transfer posts selected IDs + recipient');
  check((await page.$$('#ebd-portfolio-list input[data-property]')).length === 1, tag + 'portfolio: list refreshed after transfer');
  check((await page.$$('#ebd-gift-list button[data-return]')).length === 1, tag + 'gifts: received gift listed with decline/return');
  await page.click('#ebd-gift-list button[data-return="trailer-0009"]');
  await page.waitForFunction(() => /Returned trailer-0009/.test(document.getElementById('ebd-portfolio-status')?.textContent || ''));
  const retReq = state.requests.find(r => r.path === '/api/estates/gifts/return');
  check(retReq && retReq.body.propertyId === 'trailer-0009', tag + 'gifts: decline/return posts property ID');
  check((await page.$$('#ebd-gift-list button[data-return]')).length === 0, tag + 'gifts: list refreshed after return');

  // d. DEV neighborhood
  await page.click('#ebd-tab-neighborhood');
  await page.waitForSelector('#ebd-nb-summary-card');
  check((await page.textContent('#ebd-nb-summary-card')).includes('Cedar trailer expansion: 40 lots released'), tag + 'DEV: area lot/expansion summary rendered');
  await page.fill('#ebd-nb-name', 'Cedar Hollow');
  await page.fill('#ebd-nb-desc', 'A quiet trailer community by the pines.');
  await page.fill('#ebd-nb-logo', 'https://cdn.example.com/logos/cedar.png');
  await page.waitForFunction(() => { const i = document.getElementById('ebd-nb-logo-preview'); return i && !i.hidden; });
  check(true, tag + 'DEV: safe logo preview shown for https image');
  await page.fill('#ebd-nb-logo', 'javascript:alert(1)//.png');
  check(await page.$eval('#ebd-nb-logo-preview', i => i.hidden), tag + 'DEV: unsafe logo URL never previewed');
  await page.fill('#ebd-nb-logo', 'https://cdn.example.com/logos/cedar.png');
  await page.click('#ebd-nb-add-link');
  await page.fill('#ebd-nb-links input[data-link-label="0"]', 'Website');
  await page.fill('#ebd-nb-links input[data-link-url="0"]', 'https://cedar.example.org/');
  await page.fill('#ebd-nb-note', 'Phase 1 lots');
  await page.click('#ebd-nb-save');
  await page.waitForSelector('#ebd-nb-visitor [data-visitor-wallet]');
  const saveReq = state.requests.find(r => r.path === '/api/estates/dev/neighborhood' && r.method === 'POST');
  check(saveReq && saveReq.body.projectName === 'Cedar Hollow' && saveReq.body.officialLinks[0]?.url === 'https://cedar.example.org/', tag + 'DEV: save posts profile with official links');
  check((await page.textContent('#ebd-nb-status')).includes('Neighborhood saved'), tag + 'DEV: saved status');
  const visitor = await page.textContent('#ebd-nb-visitor');
  check(visitor.includes('Cedar Hollow') && visitor.includes('quiet trailer community') && visitor.includes('Website') && visitor.includes('Lots owned: 3'), tag + 'DEV: visitor read-only preview rendered');
  check(await page.$eval('#ebd-nb-visitor a', a => a.rel.includes('noopener') && a.href === 'https://cedar.example.org/'), tag + 'DEV: visitor link is safe https with noopener');

  // Layout checks on every tab.
  for (const t of ['buy', 'distribute', 'portfolio', 'neighborhood']) {
    await page.click('#ebd-tab-' + t);
    const o = await overflow(page);
    check(o.sw <= o.iw && o.bsw <= o.iw, tag + 'no horizontal overflow on ' + t + ' tab (scrollWidth ' + o.sw + ' / innerWidth ' + o.iw + ')');
    const bad = await smallTargets(page);
    check(bad.length === 0, tag + 'tap targets >= 44px on ' + t + ' tab' + (bad.length ? ' -> ' + bad.join(', ') : ''));
  }
  check(errors.length === 0, tag + 'flag ON: zero page/console errors' + (errors.length ? ' -> ' + errors.join(' | ') : ''));
  await context.close(); server.close();
}

(async () => {
  const browser = await launch();
  try {
    for (const vp of [{ name: 'desktop', width: 1280, height: 800, mobile: false }, { name: 'mobile', width: 390, height: 844, mobile: true }]) {
      await runViewport(browser, vp);
    }
  } finally {
    await browser.close();
  }
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed' + (failed.length ? ', ' + failed.length + ' FAILED' : ''));
  process.exit(failed.length ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });
