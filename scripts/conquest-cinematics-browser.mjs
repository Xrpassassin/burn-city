// node scripts/conquest-cinematics-browser.mjs http://127.0.0.1:8080 — Ground Conquest cutscenes on the real page (iPhone SE
// + desktop): the first deploy plays the letterboxed dropship landing (bars, title, Skip ≥ 44 px), Skip lands you at once; a
// reload in the same tab deploys instantly (full only once per session); a win plays the VICTORY scene with the end card
// held under it; ?cutscenes=0 = none. Automated browsers need ?cutscenes=1 (cinematics.mjs skips them for webdriver).
// SHOTS=dir writes screenshots.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080', shots = process.env.SHOTS;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms });
const url = q => base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&tier=low&commander=0' + q;
try {
  for (const [width, height, touch] of [[320, 568, true], [1024, 720, false]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    try {
      const faults = []; page.on('pageerror', e => faults.push(e.message));
      await page.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
      await page.goto(url('&cutscenes=1&from=capital'), { waitUntil: 'domcontentloaded' });
      await page.locator('#cqDeploy').click({ timeout: 60000 });
      await until(page, () => document.body.classList.contains('bc-cut') && window.__conquest.cine()?.kind === 'landing');
      const land = await page.evaluate(() => ({ alive: window.__conquest.alive, title: document.querySelector('#bcCut h2').textContent, sub: document.querySelector('#bcCut p').textContent, skip: document.querySelector('#bcCut button').getBoundingClientRect().toJSON(), spawn: getComputedStyle(document.getElementById('cqSpawn')).visibility }));
      assert.equal(land.alive, false, 'not on the ground until the scene ends');
      assert.match(land.sub, /flagship is down/i, 'from=capital changes the landing line');
      assert.ok(land.skip.width >= 44 && land.skip.height >= 44 && land.skip.right <= width && land.skip.y >= 0, 'Skip is a real tap target');
      assert.equal(land.spawn, 'hidden');
      await until(page, () => window.__conquest.cine()?.shipVisible, null, 30000);
      await page.waitForTimeout(1500);
      if (shots) await page.screenshot({ path: `${shots}/cine-landing-${width}.png` });
      if (touch) await page.locator('#bcCut button').tap(); else await page.locator('#bcCut button').click();
      await until(page, () => window.__conquest.alive && !document.body.classList.contains('bc-cut') && !window.__conquest.cine().active, null, 15000);
      // a reload in the same tab: already seen this session -> straight onto the field
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#cqDeploy').click({ timeout: 60000 });
      await until(page, () => window.__conquest?.alive, null, 15000);
      assert.equal(await page.evaluate(() => document.body.classList.contains('bc-cut')), false, 'landing plays in full only once per session');
      // victory: the scene plays, the end card waits under it, Skip shows the card
      await page.evaluate(() => window.__conquest.finish({ win: 'p', why: 'tickets' }));
      await until(page, () => window.__conquest.cine()?.kind === 'victory' && document.body.classList.contains('bc-cut'));
      await page.waitForTimeout(1200);
      const vic = await page.evaluate(() => ({ title: document.querySelector('#bcCut h2').textContent, end: getComputedStyle(document.getElementById('cqEnd')).visibility, player: window.__conquest.preview().vis }));
      assert.equal(vic.title, 'VICTORY'); assert.equal(vic.end, 'hidden', 'end card waits for the scene');
      if (shots) await page.screenshot({ path: `${shots}/cine-victory-${width}.png` });
      if (touch) await page.locator('#bcCut button').tap(); else await page.keyboard.press('Escape');
      await until(page, () => !document.body.classList.contains('bc-cut') && getComputedStyle(document.getElementById('cqEnd')).visibility === 'visible', null, 15000);
      assert.deepEqual(faults, []);
      console.log(JSON.stringify({ width, land, vic }));
    } finally { await page.close(); }
  }
  // kill switch
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  await page.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
  await page.goto(url('&cutscenes=0'), { waitUntil: 'domcontentloaded' });
  await page.locator('#cqDeploy').click({ timeout: 60000 });
  await until(page, () => window.__conquest?.alive, null, 15000);
  assert.equal(await page.evaluate(() => document.body.classList.contains('bc-cut') || !!document.getElementById('bcCut')), false, '?cutscenes=0 = no scene at all');
  await page.close();
  console.log('conquest cinematics browser checks passed');
} finally { await browser.close(); }
