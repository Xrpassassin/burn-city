import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:8090';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const [width,height,touch] of [[320,568,true],[750,342,true],[1280,800,false]]) {
    const ctx = await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,serviceWorkers:'block',reducedMotion:'reduce'});
    try {
      await ctx.route('**/api/**', r => r.fulfill({status:404,json:{}}));
      await ctx.addInitScript(() => localStorage.setItem('bc_guide','1'));
      const page=await ctx.newPage();
      await page.goto(base+'/?noguide=1&hubtest=1&tier=low',{waitUntil:'domcontentloaded'});
      const opener=page.locator('#bcMoveGamesOpen');
      const panel=page.locator('#bcMoveGamesPanel.on');
      await opener.click({timeout:45000});
      const games=panel.getByRole('tab',{name:/Games/});
      assert.equal(await games.getAttribute('aria-selected'),'true');
      assert.equal(await page.locator('#playBtn,#hzArena').count(),0,'no second city arena launcher');
      const entries=panel.locator('#bcMgGames [data-game]');
      assert.equal(await entries.count(),10);
      for (const entry of await entries.all()) {
        await entry.scrollIntoViewIfNeeded();
        const art=entry.locator('img.bc-mg-cover');
        await art.waitFor();
        assert.ok(await art.evaluate(i=>i.decode().then(()=>i.naturalWidth>0)));
        const b=await entry.boundingBox();
        assert.ok(b.height>=44 && b.x>=0 && b.x+b.width<=width+1);
      }
      if (process.env.GAMES_COVER_SHOTS) {
        await games.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.GAMES_COVER_SHOTS+'/'+width+'.png'});
      }
      await panel.getByRole('tab',{name:/Movement/}).click();
      assert.equal(await panel.locator('#bcMgMovement').isVisible(),true);
      await games.click();
      const arena=panel.locator('[data-game="arena"]');
      await ctx.route('**/arena/', r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Arena route test</title>'}));
      await Promise.all([page.waitForURL('**/arena/'),arena.click()]);
      console.log(width+'x'+height+': single launcher, all ten covers loaded, Movement and arena route verified');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
