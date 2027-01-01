import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  for (const touch of [true, false]) {
    const ctx = await browser.newContext({ viewport: touch ? { width:390, height:844 } : { width:1280, height:800 }, hasTouch:touch, isMobile:touch });
    try {
      await ctx.route('**/api/**', r => r.fulfill({ status:404, json:{} }));
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.text().includes('THREE.WebGLProgram: Shader Error')) errors.push(m.text()); });
      await page.goto(origin + '/conquest/?incursion=0&conquesttest=1&coop=0&tier=low&cutscenes=0&commander=0', { waitUntil:'domcontentloaded' });
      const pref = page.locator('#cqPerspective');
      await page.locator('#cqDeploy').click({timeout:60000});
      await page.waitForFunction(() => window.__conquest?.weaponPose().holding, null, {timeout:45000});
      const getPose = () => page.evaluate(() => window.__conquest.weaponPose());
      await page.evaluate(() => { const {st,P} = window.__conquest; P.hp=1e6; P.mag--; for(const u of st.units) if(u!==P) u.cd=1e4; });
      if (touch) await page.locator('#cqReload').tap(); else await page.keyboard.press('r');
      await page.waitForFunction(() => { const p = window.__conquest.weaponPose(); return p.holding && p.load > .6; });
      const loaded = await getPose();
      assert.ok(loaded.matrix.every(Number.isFinite));
      await page.waitForFunction(() => window.__conquest.weaponPose().load < .01);
      assert.notDeepEqual((await getPose()).matrix,loaded.matrix);
      await page.evaluate(() => { window.__conquest.P.alive=false; });
      await page.locator('#cqSpawn').waitFor();
      await page.evaluate(() => { document.querySelector('#cqSpawn details.opts').open = true; });
      await pref.selectOption('first');
      await page.locator('#cqDeploy').click({timeout:60000});
      await page.waitForFunction(() => window.__conquest.weaponPose().first);
      assert.equal((await getPose()).holding,false,'shoulder rig does not move behind the first-person camera');
      assert.deepEqual(errors,[]);
      console.log((touch?'390×844 touch':'1280×800 keyboard')+': shoulder grip, reload dip/return, first-person prop');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
