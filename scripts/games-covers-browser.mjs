import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:8090';
const original=['vael-ithren','chicken-run','space-rpg','chicken-academy','pirate-roost','arena','fishing','undercroft','emberbar','wilds','city'];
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
      const panel=page.locator('#bcGameMenu.on #gmPane-destinations');
      await opener.click({timeout:45000});
      const games=page.getByRole('tab',{name:'Destinations'});
      assert.equal(await page.locator('#bcMoveGamesPanel').count(),1);
      assert.equal(await page.locator('#bcMoveGamesOpen').getAttribute('aria-expanded'),'true');
      assert.equal(await page.locator('#estatesPreviewLink').isVisible(),false);
      assert.equal(await page.locator('#tour').isVisible(),false);
      assert.equal(await page.locator('#playBtn').isVisible(),false);
      assert.equal(await page.locator('#hzArena').count(),0);
      assert.equal(await panel.locator('[data-move="estates"]').isVisible(),true);
      assert.equal(await panel.locator('[data-game="homefront"],[data-game="blacktide"],[data-game="eternal-grind"]').count(),0);
      assert.equal(await games.getAttribute('aria-selected'),'true');
      const entries=panel.locator('#bcMgGames [data-game]');
      assert.equal(await entries.count(),12);
      assert.deepEqual(await entries.evaluateAll(es=>es.map(e=>e.dataset.game)),[...original,'ember-mine']);
      const mine=panel.getByRole('button',{name:/^Ember Mine Free local practice/});
      assert.equal(await mine.count(),1);
      assert.match(await mine.innerText(),/dig, sell ore, upgrade tools · return to your street\. No payments\./);
      for (const entry of await entries.all()) {
        await entry.scrollIntoViewIfNeeded();
        if(await entry.getAttribute('data-game')==='ember-mine'){
          // Existing decorative pickaxe (not an unrelated screenshot or a new download).
          const icon=entry.locator('.bc-mg-icon');
          assert.equal(await icon.getAttribute('aria-hidden'),'true');
          assert.equal(await icon.innerText(),'⛏');
          assert.equal(await entry.locator('img').count(),0);
          const ib=await icon.boundingBox();assert.ok(ib&&ib.height===54&&ib.width>=50);
        }else{
          const art=entry.locator('img.bc-mg-cover');
          await art.waitFor();
          assert.ok(await art.evaluate(i=>i.decode().then(()=>i.naturalWidth>0)));
        }
        const b=await entry.boundingBox();
        assert.ok(b.height>=44 && b.x>=0 && b.x+b.width<=width+1);
      }
      if (process.env.GAMES_COVER_SHOTS) {
        await mine.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.GAMES_COVER_SHOTS+'/'+width+'-mine.png'});
        await games.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.GAMES_COVER_SHOTS+'/'+width+'.png'});
      }
      assert.equal(await panel.locator('#bcMgMovement').isVisible(),true);
      await page.keyboard.press('Escape');
      await panel.waitFor({state:'hidden'});
      assert.equal(await opener.getAttribute('aria-expanded'),'false');
      await page.locator('#bcMenuGear').click();
      await games.click();
      assert.equal(await panel.locator('[data-move="tour"]').isVisible(),true);
      const arena=panel.locator('[data-game="arena"]');
      await ctx.route('**/arena/', r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Arena route test</title>'}));
      await Promise.all([page.waitForURL('**/arena/'),arena.click()]);
      console.log(width+'x'+height+': exact original eleven covers plus accessible Ember Mine icon, compact HUD and arena route verified');
      if(!touch){
        await page.goto(base+'/?noguide=1&hubtest=1&tier=low&mine=0',{waitUntil:'domcontentloaded'});
        await opener.click({timeout:45000});
        assert.equal(await mine.count(),0);
        assert.deepEqual(await entries.evaluateAll(es=>es.map(e=>e.dataset.game)),original,'explicit rollback retains every original destination');
        for(const entry of await entries.all()){
          await entry.scrollIntoViewIfNeeded();
          const art=entry.locator('img.bc-mg-cover');await art.waitFor();
          assert.ok(await art.evaluate(i=>i.decode().then(()=>i.naturalWidth>0)));
          const b=await entry.boundingBox();assert.ok(b.height>=44&&b.x>=0&&b.x+b.width<=width+1);
        }
        console.log('mine=0 rollback: all eleven original covers retained, mine absent');
      }
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
