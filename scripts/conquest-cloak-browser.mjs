import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
try {
  for (const touch of [true, false]) {
    const ctx = await browser.newContext({ viewport:touch ? {width:320,height:568} : {width:1024,height:720}, hasTouch:touch, isMobile:touch });
    try {
      const writes = [], faults = [];
      await ctx.route('**/api/**', r => {
        if (r.request().method() !== 'GET') writes.push(r.request().url());
        return r.fulfill({status:404,json:{}});
      });
      const page = await ctx.newPage();
      page.on('pageerror', err => faults.push(err.message));
      const url = base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&cutscenes=0&commander=0&tier=low';
      const deploy = () => page.locator('#cqDeploy').click({timeout:45000});
      const cloak = page.locator('#cqCloak');
      await page.goto(url + '&cloak=lab');
      await deploy();
      const box = await cloak.boundingBox();
      assert.ok(box.width>=44 && box.height>=44);
      assert.ok(box.y+box.height<= (touch ? 568 : 720) && box.y>=0);
      const waitText = re => page.waitForFunction(source => new RegExp(source).test(document.querySelector('#cqCloak').textContent), re.source);
      const activate = () => touch ? cloak.tap() : page.keyboard.press('v');
      await activate();
      await waitText(/^Cloaked/);
      await page.evaluate(() => {
        const t = window.__conquest;
        Object.assign(t.P,{hp:1e6,cd:0,reload:0,mag:30});
      });
      await page.keyboard.press('Space');
      await waitText(/^Recharging/);
      assert.ok(await cloak.isDisabled());

      await page.evaluate(() => { window.__conquest.st.t+=17; });
      await waitText(/^Cloak \[/);
      await activate();
      await waitText(/^Cloaked/);
      await page.evaluate(() => {
        const t = window.__conquest, p = t.st.posts.find(p => p.own !== 'p');
        Object.assign(t.P,{x:p.x,z:p.z, hp:1e6});
      });
      await waitText(/^Recharging/);
      await page.evaluate(() => { window.__conquest.st.t+=17; });
      await waitText(/^Leave capture ring/);
      assert.ok(await cloak.isDisabled());
      await page.goto(url);
      await deploy();
      assert.equal(await cloak.count(),0,'ordinary practice remains unchanged');
      assert.deepEqual(writes,[],'no battle submissions');
      assert.deepEqual(faults,[]);
      console.log((touch?'phone':'desktop') + ': activation, attack and capture reveal, cooldown, opt-in, no submission');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
