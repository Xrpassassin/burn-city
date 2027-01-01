import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  for (const [width, height, touch] of [[320, 568, true], [568, 320, true], [1024, 720, false]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    try {
      const page = await context.newPage();
      const faults = [];
      page.on('pageerror', err => faults.push(err.message));
      page.on('console', msg => { if (/THREE.WebGLProgram: Shader Error/.test(msg.text())) faults.push(msg.text()); });
      await context.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
      await page.addInitScript(({ touch }) => {
        localStorage.setItem('bcToken', 'fixture-only');
        localStorage.setItem('bcAcct', 'rFixture');
        // Account-mismatched look falls back to Basic on desktop, named equipped look on mobile.
        localStorage.setItem('bc-equipped-character', JSON.stringify({ account: touch ? 'rFixture' : 'rOther', model: 'ashenborn' }));
      }, { touch });
      await page.goto(base + '/conquest/?incursion=0&conquesttest=1&coop=0&tier=low', { waitUntil: 'domcontentloaded' });
      await page.locator('#cqDeploy').click({ timeout: 60000 });
      await page.waitForFunction(() => {
        const m = window.__conquest?.models();
        return m?.playerVisible && Object.values(m.cast).some(n => n > 0);   // shared crowd model(s) drawn (near-pool soldiers are full models)
      }, {}, { timeout: 45000 });
      const models = await page.evaluate(() => window.__conquest.models());
      assert.equal(models.player, touch ? 'ashenborn' : 'human');
      assert.equal(models.fallback, 0);
      assert.ok(models.infantry < 12);
      assert.ok(Object.keys(models.cast).length >= 1 && Object.keys(models.cast).every(k => ['army-officer', 'patrol-officer', 'infantry'].includes(k)), 'two shared soldier models at most (one far model on low tier)');
      const hud = await page.evaluate(() => {
        const copy = id => {
          const b = document.getElementById(id).getBoundingClientRect();
          return { x: b.x, y: b.y, right: b.right, bottom: b.bottom, w: b.width, h: b.height };
        };
        const cross = document.getElementById('cqCross');
        const had = cross.classList.contains('on');
        cross.classList.remove('on');
        const dot = getComputedStyle(cross).backgroundColor;
        cross.classList.add('on');
        const targetDot = getComputedStyle(cross).backgroundColor;
        cross.classList.toggle('on', had);
        return { ret: copy('cqCross'), dot, targetDot, vitals: copy('cqVit'), scores: copy('cqTop'), controls: ['cqStick', 'cqFire', 'cqReload', 'cqAb', 'cqZoom', 'cqMenu', 'cqMelee', 'cqNade'].map(copy) };
      });
      assert.deepEqual([hud.ret.w, hud.ret.h], [4, 4]);
      assert.notEqual(hud.targetDot, hud.dot, 'aim feedback changes color, not size');
      assert.ok(Math.abs(hud.ret.x + hud.ret.w / 2 - width / 2) <= 1);
      assert.ok(Math.abs(hud.ret.y + hud.ret.h / 2 - height / 2) <= 1);
      assert.ok(hud.vitals.y > height * 0.7, 'health and ammo stay low');
      const hit = (a, b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
      for (const ctrl of hud.controls.filter(a => a.w > 0)) {
        assert.ok(ctrl.w >= 44 && ctrl.h >= 44, 'touch targets stay usable');
        assert.ok(ctrl.x >= 0 && ctrl.y >= 0 && ctrl.right <= width && ctrl.bottom <= height);
        assert.ok(!hit(ctrl, hud.ret) && !hit(ctrl, hud.vitals) && !hit(ctrl, hud.scores));
        for (const other of hud.controls) if (other !== ctrl && other.w > 0) assert.ok(!hit(ctrl, other), `controls overlap ${JSON.stringify([ctrl, other])}`);
      }
      assert.deepEqual(faults, []);
      console.log(JSON.stringify({ width, height, touch, models, hud }));
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
