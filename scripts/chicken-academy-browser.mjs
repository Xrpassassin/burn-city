// Chicken Academy smoke test: real server + real browser (desktop and iPhone 13). Usage: node scripts/chicken-academy-browser.mjs [outDir]
// Starts server/server.js on a temp DATA_DIR, signs a test wallet token with the same secret, drives Barn -> Train -> Race -> Shop.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium, devices } from 'playwright';
const require = createRequire(import.meta.url);
const OUT = process.argv[2] || '/workspace/verify'; mkdirSync(OUT, { recursive: true });
const PORT = 8400 + Math.floor(Math.random() * 400), DIR = mkdtempSync(path.join(tmpdir(), 'chicken-smoke-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: DIR, TOKEN_SECRET: 'chicken-smoke', SESSIONS_STRICT: '0', DRY_RUN: 'true', CHICKEN_PAY: '1', XAMAN_API_KEY: '', XAMAN_API_SECRET: '', XUMM_API_KEY: '', XUMM_API_SECRET: '', BURN_JOB_IN_SERVER: 'false', XRPL_WSS: 'ws://127.0.0.1:1' };
Object.assign(process.env, env);
const Pay = require('../server/payments.js');
const server = spawn('node', ['server/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; server.stdout.on('data', d => log += d); server.stderr.on('data', d => log += d);
const base = 'http://127.0.0.1:' + PORT;
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/chicken')).status === 401) break; } catch {} await new Promise(r => setTimeout(r, 300)); if (i === 99) { console.log(log.slice(-800)); throw new Error('server did not start'); } }
const acct = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe', token = Pay.sign({ acct, exp: Date.now() + 36e5 });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
async function run(label, ctxOpts, { race }) {
  const ctx = await browser.newContext({ ...ctxOpts, serviceWorkers: 'block' });
  await ctx.addInitScript(t => { try { localStorage.setItem('bcToken', t); } catch {} }, token);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  const press = sel => ctxOpts.isMobile ? page.locator(sel).first().tap() : page.locator(sel).first().click();
  await page.goto(base + '/chicken-academy.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ca-root [data-name]');
  assert.match(await page.textContent('[data-seeds]'), /\d+/);
  await page.screenshot({ path: path.join(OUT, 'chicken-barn-' + label + '.png') });
  // training: tap the hop button on schedule
  await press('[data-tab=train]'); await press('[data-drill=run]');
  await page.waitForSelector('[data-cv]');
  await page.evaluate(() => {   // hop 0.3 s before each hurdle (hurdle i arrives at 1.8 + i seconds)
    const b = document.querySelector('[data-k=a]'), t0 = performance.now();
    for (let i = 0; i < 12; i++) setTimeout(() => b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })), (1.5 + i) * 1000 - (performance.now() - t0));
  });
  await page.waitForTimeout(6000); await page.screenshot({ path: path.join(OUT, 'chicken-train-' + label + '.png') });
  await page.waitForSelector('[data-again]', { timeout: 30000 });
  const resultText = await page.textContent('[data-stage] .ca-card');
  const cleared = Number(/(\d+) \/ 12 cleared/.exec(resultText)?.[1]); assert.ok(cleared >= 6, label + ': hopping on schedule clears most hurdles, got ' + cleared);
  // server state is authoritative: the saved stat went up
  const me = await (await fetch(base + '/api/chicken', { headers: { authorization: 'Bearer ' + token } })).json();
  assert.ok(me.chicken.stats.run > 1 && me.chicken.trained >= 1, label + ': server saved the training');
  await press('[data-back]');
  if (race) {
    await press('[data-tab=race]'); await press('[data-race=bronze-1]');
    await page.waitForSelector('[data-boost]'); await page.waitForTimeout(9000); await press('[data-boost]');
    await page.screenshot({ path: path.join(OUT, 'chicken-race-' + label + '.png') });
    await page.waitForSelector('[data-again]', { timeout: 90000 });
    assert.match(await page.textContent('[data-stage] .ca-card'), /place/);
    const after = await (await fetch(base + '/api/chicken', { headers: { authorization: 'Bearer ' + token } })).json();
    assert.ok(after.chicken.raced === 1, 'race result saved on server');
  }
  await press('[data-tab=shop]'); await page.waitForSelector('[data-sec=food] button');
  // CHICKEN tab: prices shown in CHICKEN; with no Xaman keys the order is refused politely and nothing is credited
  await press('[data-cur=chicken]'); await page.waitForSelector('[data-sec=food] button');
  assert.match(await page.textContent('[data-sec=food] button'), /\d+ CHICKEN/, label + ': CHICKEN prices shown');
  await page.screenshot({ path: path.join(OUT, 'chicken-shop-chicken-' + label + '.png') });
  await press('[data-sec=food] button');
  await page.waitForFunction(() => /Xaman payments/.test(document.querySelector('[data-msg]')?.textContent || ''));
  await press('[data-cur=seeds]'); await page.waitForSelector('[data-sec=food] button');
  await press('[data-sec=food] button');          // buy a Seed Snack
  await page.waitForFunction(() => /Bought/.test(document.querySelector('[data-msg]')?.textContent || ''));
  await press('[data-tab=barn]'); assert.ok(await page.locator('[data-food] button').count() >= 1, label + ': bought snack shows in the barn');
  assert.deepEqual(errors, [], label + ': page errors'); await ctx.close();
}
try {
  await run('desktop', { viewport: { width: 1100, height: 760 } }, { race: true });
  await run('iphone13', { ...devices['iPhone 13'] }, { race: false });
  console.log('chicken-academy-browser: ok');
} finally { server.kill(); await browser.close(); }
