import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_EXECUTABLE || undefined,
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']
});
try {
  for (const [width,height,touch] of [[320,568,true],[568,320,true],[1024,720,false]]) {
    const ctx = await browser.newContext({ viewport:{width,height}, hasTouch:touch, isMobile:touch });
    try {
      const page = await ctx.newPage();
      const faults = [];
      page.on('pageerror',e => faults.push(e.message));
      await ctx.route('**/api/**',r => r.fulfill({ json:{}, status:404 }));
      await page.goto(base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&commander=0&tier=low');
      const pref = page.locator('#cqAutoFire');
      // the camera and aim prefs live in the deploy screen
      const openPrefs = async () => { await page.locator('#cqAutoFire').waitFor({ state: 'attached' }); await page.evaluate(() => { document.querySelector('#cqSpawn details.opts').open = true; }); await pref.waitFor(); };
      await openPrefs();
      assert.equal(await pref.isChecked(), true, 'auto-fire is on for a fresh player');
      const perspective = page.locator('#cqPerspective');
      assert.equal(await perspective.inputValue(), 'third');
      assert.ok((await perspective.boundingBox()).height >= 44, 'camera picker has a touch-sized target');
      await pref.uncheck();
      await page.reload();
      await openPrefs();
      assert.equal(await pref.isChecked(), false, 'manual-fire preference survives reload');
      await pref.check();
      await page.locator('#cqDeploy').click();
      assert.equal(await page.locator('#cqZoom').getAttribute('aria-pressed'),'false');
      if (touch) await page.locator('#cqZoom').tap(); else await page.keyboard.press('z');
      await page.waitForFunction(() => window.__conquest.aimZoom().fov < 55);
      const z = await page.locator('#cqZoom').boundingBox();
      const cross = await page.locator('#cqCross').boundingBox();
      assert.ok(z.width>=44 && z.height>=44 && z.x>=0 && z.x+z.width<=width && z.y>=0 && z.y+z.height<=height);
      assert.ok(z.x > cross.x + cross.width + 30,'leaves the sight area clear');
      await page.evaluate(async () => {
        const t=window.__conquest, {heightAt}=await import('/conquest/conquest-core.mjs'), map=t.st.map;
        map.rocks.length=0;
        for (const u of t.st.units) if (u!==t.P) { u.ai=false; u.x=120; u.z=100; }
        const v=t.st.units.find(u=>u.side==='e');
        v.x=0; v.z=0; v.alive=true; v.hp=99999;
        Object.assign(t.P,{x:0,z:30,hp:99999,cd:0,reload:0,mag:30});
        t.aim(0, Math.asin((heightAt(map,0,0)-heightAt(map,0,30)-.34)/30));
        // Temporarily cover the visible test enemy, then remove cover before testing an actual shot.
        map.rocks.push({x:0,z:15,r:3,h:5});
      });
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(()=>window.__conquest.P.mag),30,'no fire through a rock');
      // Exit shoulder zoom and test that the same assist works using the wide reticle.
      if (touch) await page.locator('#cqZoom').tap(); else await page.keyboard.press('z');
      await page.evaluate(()=>window.__conquest.st.map.rocks.pop());
      await page.waitForFunction(()=>!window.__conquest.aimZoom().zoom && window.__conquest.P.mag<30);
      await page.evaluate(()=>{const t=window.__conquest;t.aim(0,.45);t.P.mag=30;});
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(()=>window.__conquest.P.mag),30,'no fire when looking over the target');
      if (touch) await page.locator('#cqZoom').tap(); else await page.keyboard.press('z');
      await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      await page.waitForFunction(()=>!window.__conquest.aimZoom().zoom && window.__conquest.aimZoom().fov>66);
      if (touch) await page.locator('#cqZoom').tap(); else await page.keyboard.press('z');
      await page.evaluate(()=>{ window.__conquest.P.alive=false; });
      await page.waitForFunction(()=>!window.__conquest.aimZoom().zoom && !document.getElementById('cqSpawn').hidden);
      assert.deepEqual(faults,[]);
      // Third-person zoom with an 8× optic equipped must still be a shoulder view.
      const aim = () => touch ? page.locator('#cqZoom').tap() : page.keyboard.press('z');
      const gun = () => page.evaluate(() => window.__conquest.gun());
      await page.reload();
      await openPrefs();
      await page.locator('[data-cls="sniper"]').click();
      await page.locator('#cqDeploy').click();
      await aim();
      await page.waitForFunction(() => {
        const t = window.__conquest, a = t.gun(), [x,,z] = t.aimZoom().position;
        return a.scope === '' && a.fov > 35 && a.fov < 38 && t.models().playerVisible && Math.hypot(x-t.P.x,z-t.P.z) > 1;
      });
      assert.equal((await gun()).sight, 'scope');
      assert.equal(await page.locator('#cqZoom').getAttribute('aria-label'), 'Shoulder zoom (Z)');
      assert.equal(await page.locator('#cqBreath').isVisible(), false, 'breath control is scoped first person only');
      await aim();
      await page.waitForFunction(() => { const a = window.__conquest.gun(); return a.scope === '' && a.fov > 66; });
      // Hip third person stays behind the avatar and contracts the boom when cover is behind the avatar.
      await page.evaluate(() => {
        const t = window.__conquest;
        t.st.map.rocks.length = 0;
        t.tp(0, 30);
        t.aim(0, 0);
      });
      await page.waitForFunction(() => {
        const t = window.__conquest, [x,,z] = t.aimZoom().position;
        return Math.hypot(x-t.P.x,z-t.P.z) > 3.6 && Math.hypot(x-t.P.x,z-t.P.z) < 4.8 && t.models().playerVisible;
      });
      await page.evaluate(() => { window.__conquest.st.map.rocks.push({ x: .35, z: 31.5, r: .8, h: 6 }); });
      await page.waitForFunction(() => {
        const t = window.__conquest, [x,,z] = t.aimZoom().position;
        return Math.hypot(x-t.P.x,z-t.P.z) < 1.4;
      });
      await page.evaluate(() => { window.__conquest.P.alive=false; });
      await page.locator('#cqSpawn').waitFor();
      await perspective.selectOption('first');
      await page.reload();
      await openPrefs();
      assert.equal(await perspective.inputValue(), 'first', 'perspective survives reload');
      if (!touch) await pref.uncheck();
      await page.locator('#cqDeploy').click();
      await page.waitForFunction(() => {
        const t = window.__conquest, [x,,z] = t.aimZoom().position;
        return Math.hypot(x-t.P.x,z-t.P.z) < .25 && !t.models().playerVisible;
      });
      await aim();
      await page.waitForFunction(() => { const a = window.__conquest.gun(); return a.scope === 'scope' && a.fov < 9; });
      if (touch) assert.equal(await page.locator('#cqBreath').isVisible(), true);
      else {
        // Real button chords with autofire explicitly off. The right-drag stays usable
        // when primary is released first, and firing stays held when aim is released first.
        await page.evaluate(() => {
          const t = window.__conquest;
          for (const u of t.st.units) if (u !== t.P) { u.ai = false; u.x = 120; u.z = 100; }
          t.P.hp = 99999;
          Object.assign(t.P, { mag: 5, cd: 0, reload: 0 });
        });
        assert.equal(await page.evaluate(() => window.__conquest.aimZoom().auto), false);
        const point = { x: Math.round(width * .6), y: Math.round(height * .47) };
        const yaw = () => page.evaluate(() => window.__conquest.aimZoom().yaw);
        const mag = () => page.evaluate(() => window.__conquest.P.mag);
        const nextShot = old => page.waitForFunction(n => window.__conquest.P.mag < n, old);
        await page.mouse.move(point.x, point.y);
        await page.mouse.down({ button: 'right' });
        const initialYaw = await yaw();
        await page.mouse.move(point.x + 35, point.y);
        assert.notEqual(await yaw(), initialYaw, 'right drag reticle turns while scoped');
        await page.mouse.down({ button: 'left' });
        await nextShot(5);
        await page.mouse.up({ button: 'left' });
        const afterLeft = await mag(), leftReleaseYaw = await yaw();
        await page.mouse.move(point.x + 68, point.y + 6);
        assert.notEqual(await yaw(), leftReleaseYaw, 'aim drag survives left button release');
        await page.waitForTimeout(1250); // longer than the Sniper weapon cooldown
        assert.equal(await mag(), afterLeft, 'left release stops fire while right is still down');
        await page.mouse.up({ button: 'right' });
        await page.mouse.down({ button: 'right' });
        await page.mouse.down({ button: 'left' });
        await nextShot(afterLeft);
        await page.mouse.up({ button: 'right' });
        const afterRight = await mag();
        await nextShot(afterRight);
        await page.mouse.up({ button: 'left' });
        const finalMag = await mag();
        await page.waitForTimeout(1250);
        assert.equal(await mag(), finalMag, 'both releases leave no stuck fire');
        assert.equal(await page.evaluate(() => window.__conquest.aimZoom().zoom), true);
      }
      await aim();
      await page.waitForFunction(() => { const a = window.__conquest.gun(); return a.scope === '' && a.fov > 66; });
      assert.equal(await page.evaluate(() => window.__conquest.models().playerVisible), false);
      assert.deepEqual(faults,[]);
      console.log(width+'x'+height+': third-person shoulder zoom, cover boom, first-person scope, persistent settings, cover, pitch, blur, death');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
