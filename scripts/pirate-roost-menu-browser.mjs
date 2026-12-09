import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] || 'http://127.0.0.1:8080');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  for (const [city, width, height, mobile] of [
    ['xrpl', 1050, 700, false], ['solana', 390, 844, true], ['sui', 740, 390, true],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
    try {
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort();
        if (url.pathname === '/api/universe/market') return route.fulfill({ json: {
          chain: city, native: { id: city, name: city, symbol: city === 'solana' ? 'SOL' : 'SUI', marketCapUsd: 100000, liquidityUsd: 1000 },
          projects: [], pools: [], stale: false, asOf: Date.now(),
        } });
        if (url.pathname === '/api/universe/routes') return route.fulfill({ json: { landingCities: ['solana','sui'] } });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
        return route.continue();
      });
      const page = await ctx.newPage();
      const query = '/?q=low&noenv=1&synccompile=1&noaegis=1&noguide=1&live=0&city=' + city;
      await page.goto(new URL(query, base).href, { waitUntil: 'domcontentloaded' });
      const ready = () => page.waitForFunction(() => window.__ready && window.__cityProps?.partyBarge && document.querySelector('#loader.done'), null, { timeout: 120000 });
      await ready();
      // Real menu, normal foot interaction, no payment or match started.
      const press = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
      await press('#bcMoveGamesOpen');
      await press('#bcMgGamesTab');
      assert(await page.locator('[data-game="chicken-run"]').isVisible());
      await press('[data-game="pirate-roost"]');
      const arrived = () => page.waitForFunction(() => {
        const ship = window.__cityProps?.partyBarge, p = window.__city?.P.pos, target = ship?.roostArrival;
        return target && p && window.__burnMode() === 'explore' &&
          Math.hypot(p.x - target.x, p.z - target.z) < .5 &&
          Math.abs(p.y - ship.berth.deckY) < .25 &&
          document.querySelector('#prompt')?.textContent.includes('The Roost');
      });
      await arrived();
      assert(await page.evaluate(() => {
        const { x, z, face } = window.__cityProps.partyBarge.roostArrival;
        const { yaw } = window.__city.input.yp;
        return -Math.sin(yaw) * (face.x - x) - Math.cos(yaw) * (face.z - z) > Math.hypot(face.x - x, face.z - z) * .99;
      }), "player faces the Roost on arrival");
      assert(!(await page.locator('#bcMoveGamesPanel').evaluate(el => el.classList.contains('on'))));
      if (mobile) await press('#prompt');
      else await page.keyboard.press('e');
      await page.locator('.chicken-arena-card[open]').waitFor({ state: 'visible' });
      if (city === 'xrpl') {
        await page.goto(new URL(query + '&game=pirate-roost', base).href, { waitUntil: 'domcontentloaded' });
        await ready();
        await arrived();
        assert(!new URL(page.url()).searchParams.has('game'));
        assert(!(await page.locator('.chicken-arena-card[open]').count()), 'direct links only travel, never open a panel or match');
      }
      console.log(city, width + 'x' + height, 'menu, grounded deck and normal Roost interaction');
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
