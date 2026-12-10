import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
try {
  for (const [width,height,touch] of [[320,568,true],[568,320,true],[1024,720,false]]) {
    const page = await browser.newPage({ viewport:{width,height}, hasTouch:touch, isMobile:touch });
    try {
      const faults = [];
      page.on('pageerror', e => faults.push(e.message));
      let posts = 0;
      await page.route('**/api/**', r => {
        if (r.request().method() === 'POST') posts++;
        return r.fulfill({ status:404, json:{} });
      });
      const url = base + '/conquest/?conquesttest=1&coop=0&practice=0&tier=low';
      await page.goto(url + '&loadout=lab');
      await page.locator('#cqDeploy').click();
      await page.evaluate(() => {
        const t = window.__conquest;
        t.st.map.rocks.length = 0;
        t.P.hp = 10000;
        t.tp(0, 0);
        t.aim(0, 0);
      });
      const hit = (a,b) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
      for (const id of ['#cqSwap','#cqThrow']) {
        const box = await page.locator(id).boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
        for (const check of ['#cqCross','#cqVit','#cqZoom','#cqReload','#cqAb','#cqStick','#cqFire','#cqMenu','#cqMelee','#cqNade', id === '#cqSwap' ? '#cqThrow' : '#cqSwap']) {
          const other = await page.locator(check).boundingBox();
          if (other) assert.ok(!hit(box,other), id + ' overlaps ' + check);
        }
      }
      if (touch) await page.locator('#cqSwap').tap(); else await page.keyboard.press('x');
      await page.waitForFunction(() => window.__conquest.P.gear.active);
      assert.match(await page.locator('#cqAmmo').textContent(), /10 \/ 10/);
      await page.waitForFunction(() => window.__conquest.P.cd <= 0);
      await page.evaluate(() => window.__conquest.fire(true));
      await page.waitForFunction(() => window.__conquest.P.mag < 10);
      await page.evaluate(() => window.__conquest.fire(false));
      if (touch) await page.locator('#cqSwap').tap(); else await page.keyboard.press('x');
      await page.waitForFunction(() => !window.__conquest.P.gear.active);
      assert.equal(await page.evaluate(() => window.__conquest.P.mag),30);
      if (touch) await page.locator('#cqThrow').tap(); else await page.keyboard.press('g');
      await page.waitForFunction(() => window.__conquest.P.gear.charges === 1 && !window.__conquest.P.gear.pending);
      assert.equal(posts, 0);
      await page.goto(url + '&loadout=lab&token=abcdef');
      assert.equal(await page.locator('#cqSwap').isVisible(), false);
      assert.ok(await page.locator('#cqThrow').getAttribute('hidden') !== null);
      assert.deepEqual(faults, []);
      console.log(width + 'x' + height + ': independent ammo, throw, no war controls, no submissions');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
