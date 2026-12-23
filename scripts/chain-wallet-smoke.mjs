// Browser smoke for the chain-city wallet chip with MOCKED wallets (?chainwallettest=…): Sol City → Phantom,
// Sui City → Wallet Standard Sui wallets, BURN City → Xaman only, kill switch. No real wallet, no network wallet calls.
//   node scripts/chain-wallet-smoke.mjs [base] [iphone|desktop] [sol,sui,burn,kill]
// PLAYWRIGHT_DIR = dir with node_modules/playwright; PW_EXEC optional; SHOTS=dir saves screenshots.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire((process.env.PLAYWRIGHT_DIR || process.cwd()) + '/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8080';
const device = process.argv[3] || 'iphone';
const phases = (process.argv[4] || 'sol,sui,burn,kill').split(',');
const SHOTS = process.env.SHOTS || '';
const XRPL = 'rPyrLQMkLRiKxHQxpq2a1cPXYiAHU8Kq2';
const launch = { args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] };
if (process.env.PW_EXEC) launch.executablePath = process.env.PW_EXEC;
const ctxOpts = device === 'desktop'
  ? { viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }
  : { viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
const common = '/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&spacegame=0&gof=0&spacemmo=0&recap=0';
const browser = await chromium.launch(launch);
const log = (...a) => console.log(`[${device}]`, ...a);
// HUD things the chip/menu must not cover (same idea as hud-overlap-smoke, scoped to the chip's neighbourhood)
const NEIGHBOURS = ['#minimap', '#hud', '#btns', '#cityChat', '#gearBar', '#bcMenuGear', '#status', '#touch', '#music', '#recap'];
async function overlaps(page, sel, neighbours = NEIGHBOURS) {
  return page.evaluate(([sel, list]) => {
    const vis = el => { if (!el) return null; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05) return null; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 ? r : null; };
    const a = vis(document.querySelector(sel)); if (!a) return ['not visible: ' + sel];
    const out = [];
    if (a.left < 0 || a.top < 0 || a.right > innerWidth + .5 || a.bottom > innerHeight + .5) out.push(sel + ' off-screen');
    for (const s of list) { const el = document.querySelector(s); if (!el || el.contains(document.querySelector(sel))) continue; const b = vis(el); if (!b) continue;
      const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ix > 1 && iy > 1) out.push(`${sel} overlaps ${s} (${Math.round(ix)}x${Math.round(iy)})`); }
    return out;
  }, [sel, neighbours]);
}
async function open(query, { xrpl = true } = {}) {
  const context = await browser.newContext(ctxOpts);
  await context.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== new URL(base).origin) return r.abort();
    if (u.pathname === '/api/universe/routes') return r.fulfill({ json: { landingCities: ['solana', 'sui'], railCities: ['xrpl', 'solana', 'sui'], fullCityPreview: [] } });
    if (u.pathname === '/api/universe/market') {
      const chain = u.searchParams.get('city'), sym = chain === 'sui' ? 'SUI' : 'SOL';
      const native = { id: chain, name: sym, symbol: sym, marketCapUsd: 5e9, liquidityUsd: 400000, priceUsd: 12 };
      const projects = Array.from({ length: 12 }, (_, i) => ({ id: 'token' + i, name: sym + ' project ' + (i + 1), symbol: sym + (i + 1), marketCapUsd: 5e8 - i * 1e6, liquidityUsd: 57000, priceUsd: 1 }));
      const pools = projects.map((x, i) => ({ id: 'pool' + i, a: chain, b: x.id, liquidityUsd: 500000, volume24hUsd: 3000 + i }));
      return r.fulfill({ json: { chain, native, projects, pools, asOf: Date.now() } });
    }
    return r.continue();
  });
  // a live XRPL session in this browser: the chain wallet must never touch it
  if (xrpl) await context.addInitScript(a => { try { localStorage.setItem('bcToken', 'fake-token'); localStorage.setItem('bcAcct', a); localStorage.setItem('bc_guide', '1'); } catch {} }, XRPL);
  const page = await context.newPage();
  page.on('pageerror', e => log('page:', e.message));
  await page.goto(base + common + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready && document.querySelector('#loader.done'), null, { timeout: 150000 });
  await page.waitForTimeout(1500);
  return { context, page };
}
const chipText = page => page.locator('#bcWalletChip > span').innerText();
const click = (page, sel) => page.evaluate(s => document.querySelector(s).click(), sel);
const clickText = (page, text) => page.evaluate(t => [...document.querySelectorAll('#bcWalletMenu button,#bcWalletMenu a')].find(b => b.textContent === t && b.offsetParent)?.click(), text);
const menuItems = page => page.evaluate(() => [...document.querySelectorAll('#bcWalletMenu button,#bcWalletMenu a')].filter(b => b.offsetParent).map(b => b.textContent + (b.href ? ' -> ' + b.href : '')));
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${device}-${name}.png`, scale: 'css', timeout: 120000 }).catch(e => log('shot skipped', name, e.message.split('\n')[0])); } };
async function xrplUntouched(page) {
  const s = await page.evaluate(() => ({ t: localStorage.getItem('bcToken'), a: localStorage.getItem('bcAcct') }));
  assert.deepEqual(s, { t: 'fake-token', a: XRPL }, 'XRPL session untouched');
}

async function chainPhase(city, want) {
  const { context, page } = await open(`&city=${city}&chainwallettest=1`);
  try {
    await page.waitForFunction(c => window.__planetCity === c, city, { timeout: 30000 });
    await page.waitForFunction(c => document.querySelector('#bcWalletChip')?.dataset.chain === c && !document.querySelector('#bcWalletChip').hidden, want.chain, { timeout: 20000 });
    assert.ok(want.labels.includes(await chipText(page)), 'label: ' + await chipText(page));
    assert.ok(await page.evaluate(() => { const s = document.querySelector('#bcWalletChip > span'); return s.scrollWidth <= s.clientWidth + 1; }), 'label fits, not truncated');
    assert.deepEqual(await overlaps(page, '#bcWalletChip'), [], 'chip clear of HUD (disconnected)');
    await shot(page, city + '-0-chip');
    await click(page, '#bcWalletChip');
    await page.waitForSelector('#bcWalletMenu:not([hidden])');
    const items = await menuItems(page);
    log(city, 'connect menu:', items.join(' | '));
    assert.deepEqual(items, want.options);
    assert.deepEqual(await overlaps(page, '#bcWalletMenu', []), [], 'menu on screen'); // a popover, like the Xaman menu
    await shot(page, city + '-1-menu');
    await clickText(page, want.options[0]);
    await page.waitForFunction(s => document.querySelector('#bcWalletChip > span')?.textContent === s, want.short, { timeout: 10000 });
    assert.ok(await page.locator('#bcWalletChip.on').count());
    assert.deepEqual(await overlaps(page, '#bcWalletChip'), [], 'chip clear of HUD (connected)');
    const st = await page.evaluate(() => window.__bcWalletChip.chain());
    assert.equal(st.mode, want.chain); assert.equal(st.connected, true); assert.equal(st.account, want.address);
    await shot(page, city + '-2-connected');
    await click(page, '#bcWalletChip');
    await page.waitForSelector('#bcWalletMenu:not([hidden])');
    assert.deepEqual(await menuItems(page), ['Copy address', 'Disconnect']);
    assert.match(await page.locator('#bcWalletMenu .wm-acct').innerText(), new RegExp(want.address));
    assert.deepEqual(await overlaps(page, '#bcWalletMenu', []), [], 'connected menu on screen');
    await shot(page, city + '-3-connected-menu');
    await clickText(page, 'Copy address');
    await page.waitForSelector('#bcWalletMenu', { state: 'hidden' });
    await xrplUntouched(page);
    // reload keeps the address (display only, from localStorage)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ready && document.querySelector('#loader.done'), null, { timeout: 150000 });
    await page.waitForFunction(s => document.querySelector('#bcWalletChip > span')?.textContent === s, want.short, { timeout: 20000 });
    await click(page, '#bcWalletChip');
    await page.waitForSelector('#bcWalletMenu:not([hidden])');
    await clickText(page, 'Disconnect');
    await page.waitForFunction(l => l.includes(document.querySelector('#bcWalletChip > span')?.textContent), want.labels, { timeout: 10000 });
    await xrplUntouched(page);
    assert.equal(await page.evaluate(c => localStorage.getItem('bcChainWallet:' + c), want.chain), null);
    const calls = await page.evaluate(() => window.__chainWalletMock.calls);
    log(city, 'wallet calls:', calls.join(', '));
    assert.ok(!calls.some(c => /sign|send|execute/i.test(c)), 'no signing / sending');
    assert.ok(calls.some(c => /disconnect/.test(c)), 'wallet told to disconnect');
    // a phone with no wallet installed: universal link / hint instead of a connect button
    await page.evaluate(() => { delete window.phantom; delete window.solana; window.__bcChainWalletMobile = true; window.__bcWalletStandard?.get().forEach(() => {}); });
    if (want.chain === 'sui') await page.evaluate(() => { const r = window.__bcWalletStandard; const all = r.get(); r.get = () => []; window.__restoreSui = () => (r.get = () => all); });
    await click(page, '#bcWalletChip');
    await page.waitForSelector('#bcWalletMenu:not([hidden])');
    const mob = await menuItems(page);
    log(city, 'no-wallet phone menu:', mob.join(' | '));
    assert.equal(mob.length, 1); assert.match(mob[0], /^Open in Phantom -> https:\/\/phantom\.app\/ul\/browse\/http/);
    assert.ok(mob[0].includes(encodeURIComponent('city=' + city)), 'universal link reopens this city');
    await shot(page, city + '-4-nowallet-phone');
    await page.keyboard.press('Escape');
  } finally { await context.close(); }
}

try {
  if (phases.includes('sol')) { await chainPhase('solana', { chain: 'solana', labels: ['Connect Phantom', 'Phantom'], options: ['Connect Phantom'], short: '7xKX…gAsU', address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU' }); log('sol ok'); }
  if (phases.includes('sui')) { await chainPhase('sui', { chain: 'sui', labels: ['Connect Sui', 'Sui wallet'], options: ['Connect Slush', 'Connect Suiet'], short: '0x1a2b…9f3e', address: '0x' + '1a2b3c4d5e6f'.repeat(5) + '9f3e' }); log('sui ok'); }
  if (phases.includes('burn')) {
    // BURN City: Xaman only, even with mocked chain wallets present
    const { context, page } = await open('&chainwallettest=1');
    try {
      await page.waitForFunction(() => document.querySelector('#bcWalletChip')?.dataset.chain === 'xrpl' && !document.querySelector('#bcWalletChip').hidden, null, { timeout: 20000 });
      assert.equal(await chipText(page), 'rPyr…8Kq2');
      assert.equal(await page.evaluate(() => window.__bcWalletChip.chain().mode), null);
      assert.deepEqual(await overlaps(page, '#bcWalletChip'), []);
      await click(page, '#bcWalletChip'); await page.waitForSelector('#bcWalletMenu:not([hidden])');
      assert.deepEqual(await menuItems(page), ['Copy address', 'Disconnect']);
      await shot(page, 'burn-xaman');
      await page.keyboard.press('Escape');
      await page.evaluate(() => { localStorage.removeItem('bcToken'); localStorage.removeItem('bcAcct'); dispatchEvent(new Event('bc:wallet-changed')); });
      await page.waitForFunction(() => document.querySelector('#bcWalletChip > span')?.textContent === 'Connect wallet');
      assert.deepEqual(await page.evaluate(() => window.__chainWalletMock.calls), [], 'BURN City never calls a chain wallet');
      log('burn ok (Xaman only)');
    } finally { await context.close(); }
  }
  if (phases.includes('kill')) {
    const { context, page } = await open('&city=solana&chainwallettest=1&phantom=0');
    try {
      await page.waitForFunction(() => window.__planetCity === 'solana', null, { timeout: 30000 });
      await page.waitForTimeout(1200);
      assert.equal(await page.evaluate(() => document.querySelector('#bcWalletChip')?.dataset.chain), 'xrpl');
      assert.equal(await chipText(page), 'rPyr…8Kq2');
      log('kill ok (?phantom=0 → Xaman)');
    } finally { await context.close(); }
  }
  log('ALL OK');
} finally { await browser.close(); }
