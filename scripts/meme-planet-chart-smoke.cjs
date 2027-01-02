const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8080';
const liveToken = {
  key: 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000',
  name: 'BURN', label: 'BURN', q: 'kings', rank: 16, alpha: 72.7,
  ms: 70.4, hh: 78.1, mcap: 103229, tvl: 37274, holders: 840, lp_burned: 83.3
};

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 500, hasTouch: width < 500 });
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      let available = true;
      await page.route('**/api/memes-circle', route => route.fulfill(available
        ? { json: { ok: true, enabled: true, tokens: [liveToken] } }
        : { status: 503, json: { ok: false, enabled: true } }));
      await page.goto(new URL('/memes-planet/', base).href);
      const chart = page.locator('.published-chart[data-chain="xrpl"]');
      assert.equal(await chart.getAttribute('open'), null);
      const toggle = chart.locator('summary');
      await toggle.click();
      await page.waitForFunction(() => document.querySelector('.published-chart img').naturalWidth >= 1000);
      const entries = chart.locator('ol > li');
      assert.equal(await entries.count(), 15);
      assert.match(await entries.nth(0).innerText(), /ATM\s+88\.2/);
      assert.match(await entries.nth(12).innerText(), /ARMY \(r319\)\s+76\.3/);
      assert.match(await chart.innerText(), /BURN at #18 \(74\.2\)/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const [full] = await Promise.all([page.waitForEvent('popup'), chart.locator('.published-chart-art').click()]);
      await full.waitForLoadState();
      assert.ok(await full.locator('img').evaluate(image => image.naturalWidth >= 1000));
      await full.close();
      await toggle.click();
      await page.locator('#tokens').selectOption(liveToken.key);
      assert.equal(await page.locator('#towerName').innerText(), 'BURN');
      assert.equal(await page.locator('#mapControls').isVisible(), true);
      available = false;
      await page.reload();
      await page.getByText('Meme rankings are temporarily unavailable.').waitFor();
      await toggle.click();
      assert.equal(await entries.nth(12).isVisible(), true);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width + 'px: published chart opens and remains readable independently of the live tower feed');
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
