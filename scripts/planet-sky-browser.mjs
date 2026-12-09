// Planets only from space: the City scene draws no planet mesh, and "Fly CB1 to the Meme Planet" climbs into open space
// (where the Meme Planet is the first waypoint) instead of flying to a globe in the City sky. ?planetsky=1 = old view.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire((process.env.PLAYWRIGHT_DIR || process.cwd()) + '/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
// every mesh that draws the Meme Planet globe (its shader owns a districtEdge uniform) or is tagged as a planet, visible to the City camera
const planetsSeen = () => { const S = window.__city.S, C = window.__city.C, out = [];
  S.traverseVisible(o => { if (!o.isMesh) return; const planet = o.userData.planet || o.material?.uniforms?.districtEdge; if (planet && o.layers.test(C.layers)) out.push(o.name || o.type); });
  return out; };
async function boot(ctx, q) {
  const page = await ctx.newPage();
  await page.goto(base + '/?q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&spacemmo=0&gof=0' + q, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready && window.__citySpace?.ready && window.__city?.S, null, { timeout: 130000 });
  await page.waitForTimeout(1500);
  return page;
}
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  const page = await boot(ctx, '');
  assert.deepEqual(await page.evaluate(planetsSeen), [], 'no planet mesh in the City scene');
  // the City launcher goes through space now
  assert.ok(await page.evaluate(() => window.__citySpace.launch({ destination: 'memes-planet' })), 'Meme Planet launch accepted');
  await page.waitForFunction(() => window.__citySpace.roam?.state().stage === 'space', null, { timeout: 120000 });
  assert.equal(await page.evaluate(() => document.querySelector('#bcSpWaypoint')?.value), 'memes-planet', 'Meme Planet is the space waypoint');
  assert.ok(!/memes-planet\//.test(page.url()), 'no in-atmosphere jump to the planet page');
  await page.close();
  // kill switch: the old City-sky globe is back
  const old = await boot(ctx, '&planetsky=1');
  assert.ok((await old.evaluate(planetsSeen)).length >= 1, '?planetsky=1 restores the City-sky globe');
  console.log('City: no planet mesh visible; Meme Planet launch climbs into space with the planet as waypoint; ?planetsky=1 restores the globe.');
} finally { await browser.close(); }
