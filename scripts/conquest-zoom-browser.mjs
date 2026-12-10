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
      await page.goto(base + '/conquest/?conquesttest=1&coop=0&practice=0&commander=0&tier=low');
      const pref = page.locator('#cqAutoFire');
      // the aim prefs live in the deploy screen's "Aim settings" disclosure
      const openPrefs = async () => { await page.locator('#cqAutoFire').waitFor({ state: 'attached' }); await page.evaluate(() => { document.querySelector('#cqSpawn details.opts').open = true; }); await pref.waitFor(); };
      await openPrefs();
      assert.equal(await pref.isChecked(), false, 'never opted-in by default');
      await pref.check();
      await page.reload();
      await openPrefs();
      assert.equal(await pref.isChecked(), true, 'device preference survives reload');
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
      await page.evaluate(()=>window.__conquest.st.map.rocks.pop());
      await page.waitForFunction(()=>window.__conquest.P.mag<30);
      await page.evaluate(()=>{const t=window.__conquest;t.aim(0,.45);t.P.mag=30;});
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(()=>window.__conquest.P.mag),30,'no fire when looking over the target');
      await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      await page.waitForFunction(()=>!window.__conquest.aimZoom().zoom && window.__conquest.aimZoom().fov>66);
      if (touch) await page.locator('#cqZoom').tap(); else await page.keyboard.press('z');
      await page.evaluate(()=>{ window.__conquest.P.alive=false; });
      await page.waitForFunction(()=>!window.__conquest.aimZoom().zoom && !document.getElementById('cqSpawn').hidden);
      assert.deepEqual(faults,[]);
      console.log(width+'x'+height+': zoom, persistent opt-in, cover, pitch, blur, death');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
