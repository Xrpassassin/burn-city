import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = new URL(process.argv[2] || 'http://127.0.0.1:8090');
const original=['vael-ithren','chicken-run','space-rpg','chicken-academy','pirate-roost','arena','fishing','undercroft','emberbar','wilds','city'];
const destinations=(arcade,mine)=>[...original.slice(0,6),...(arcade?['pixel-arcade']:[]),...original.slice(6),...(mine?['ember-mine']:[])];
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const [width,height,touch] of [[320,568,true],[750,342,true],[1280,800,false]]) {
    const ctx = await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,serviceWorkers:'block',reducedMotion:'reduce'});
    try {
      // Same static-site fixture used by the Roost test: actual city models,
      // no backend market/availability claims or external requests.
      await ctx.route('**/*', r => {
        const url=new URL(r.request().url());
        if(url.origin!==base.origin)return r.abort();
        if(url.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
        return r.continue();
      });
      await ctx.addInitScript(() => localStorage.setItem('bc_guide','1'));
      const page=await ctx.newPage();
      const opener=page.locator('#bcMoveGamesOpen');
      const panel=page.locator('#bcGameMenu.on #gmPane-destinations');
      const games=page.getByRole('tab',{name:'Destinations'});
      const entries=panel.locator('#bcMgGames [data-game]');
      const mine=panel.getByRole('button',{name:/^Ember Mine Free local practice/});
      const arcade=panel.getByRole('button',{name:'Pixel Arcade Free Ember Catcher · pin the cabinet on your city map',exact:true});
      const press=(locator,opts)=>touch?locator.tap(opts):locator.click(opts);
      const ids=()=>entries.evaluateAll(es=>es.map(e=>e.dataset.game));
      async function openDirectory(query='',{arcadeEnabled=true}={}){
        // Pixel Arcade is emitted only after real city properties have
        // loaded, not when the static menu first opens. Wait on the actual
        // city readiness (including physical cabinets) in every variant.
        await page.goto(new URL('/?noguide=1&hubtest=1&q=low'+query,base).href,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>window.__ready===true&&window.__cityScene==='xrpl'&&window.__cityProps?.ready===true&&
          window.__cityProps.stats?.arcade>0&&document.querySelector('#loader.done'),null,{timeout:120000});
        const props=await page.evaluate(()=>{
          const p=window.__cityProps;
          return {cabinets:p.stats.arcade,guide:!!p.arcadeGuide,available:p.arcadeGuide?.available===true,active:p.arcadeGuide?.active===true};
        });
        assert.ok(props.cabinets>0,'physical cabinets loaded');
        assert.equal(props.guide,arcadeEnabled,'guide availability follows actual URL rollback');
        assert.equal(props.available,arcadeEnabled);
        assert.equal(props.active,false,'fresh real directory starts unpinned');
        await press(opener,{timeout:45000});
        await panel.waitFor({state:'visible'});
      }
      async function verifyDirectory({arcadeEnabled,mineEnabled}){
        const expected=destinations(arcadeEnabled,mineEnabled);
        assert.equal(await entries.count(),expected.length);
        assert.deepEqual(await ids(),expected,'exact destination order after actual city prop readiness');
        assert.equal(await mine.count(),mineEnabled?1:0);
        assert.equal(await arcade.count(),arcadeEnabled?1:0);
        assert.equal(await entries.filter({has:page.locator('img.bc-mg-cover')}).count(),11,'original eleven cover images');
        if(mineEnabled)assert.match(await mine.innerText(),/dig, sell ore, upgrade tools · return to your street\. No payments\./);
        if(arcadeEnabled){
          assert.equal(await arcade.getAttribute('aria-pressed'),'false');
          assert.equal(await arcade.locator('small').innerText(),'Free Ember Catcher · pin the cabinet on your city map');
        }
        // Use exact ordered IDs instead of iterating a live changing locator
        // list. Neither arcade nor mine attempts to download cover art.
        for(const key of expected){
          const entry=panel.locator('#bcMgGames [data-game="'+key+'"]');
          assert.equal(await entry.count(),1);
          await entry.scrollIntoViewIfNeeded();
          if(key==='ember-mine'||key==='pixel-arcade'){
            const icon=entry.locator('.bc-mg-icon');
            assert.equal(await icon.getAttribute('aria-hidden'),'true');
            if(key==='ember-mine')assert.equal(await icon.innerText(),'⛏');
            else{
              // Forge replaces the authored 🎮 glyph with the licensed
              // decorative inline controller. Check the real rendered
              // representation, not the transient pre-Forge text node.
              const gamepad=icon.locator('svg.bc-ico[data-i="device-gamepad-2"]');
              await gamepad.waitFor({state:'visible'});
              assert.equal(await gamepad.count(),1);
              assert.equal(await gamepad.getAttribute('aria-hidden'),'true');
              assert.equal(await gamepad.getAttribute('focusable'),'false');
              assert.equal(await gamepad.locator('path').count(),5);
              const gb=await gamepad.boundingBox();assert.ok(gb&&gb.height>0&&gb.width>0);
            }
            assert.equal(await entry.locator('img').count(),0);
            const ib=await icon.boundingBox();assert.ok(ib&&ib.height===54&&ib.width>=50);
          }else{
            const art=entry.locator('img.bc-mg-cover');
            await art.waitFor();
            assert.ok(await art.evaluate(i=>i.decode().then(()=>i.naturalWidth>0&&i.naturalHeight>0)));
          }
          const b=await entry.boundingBox();
          assert.ok(b&&b.height>=44&&b.x>=0&&b.x+b.width<=width+1);
        }
        assert.deepEqual(await ids(),expected,'directory stays stable while scrolling and decoding covers');
      }
      await openDirectory();
      assert.equal(await page.locator('#bcMoveGamesPanel').count(),1);
      assert.equal(await opener.getAttribute('aria-expanded'),'true');
      assert.equal(await page.locator('#estatesPreviewLink').isVisible(),false);
      assert.equal(await page.locator('#tour').isVisible(),false);
      assert.equal(await page.locator('#playBtn').isVisible(),false);
      assert.equal(await page.locator('#hzArena').count(),0);
      assert.equal(await panel.locator('[data-move="estates"]').isVisible(),true);
      assert.equal(await panel.locator('[data-game="homefront"],[data-game="blacktide"],[data-game="eternal-grind"]').count(),0);
      assert.equal(await games.getAttribute('aria-selected'),'true');
      await verifyDirectory({arcadeEnabled:true,mineEnabled:true});
      if (process.env.GAMES_COVER_SHOTS) {
        await mine.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.GAMES_COVER_SHOTS+'/'+width+'-mine.png'});
        await arcade.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.GAMES_COVER_SHOTS+'/'+width+'-arcade.png'});
        await games.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.GAMES_COVER_SHOTS+'/'+width+'.png'});
      }
      assert.equal(await panel.locator('#bcMgMovement').isVisible(),true);
      await page.keyboard.press('Escape');
      await panel.waitFor({state:'hidden'});
      assert.equal(await opener.getAttribute('aria-expanded'),'false');
      await press(page.locator('#bcMenuGear'));
      await press(games);
      assert.equal(await panel.locator('[data-move="tour"]').isVisible(),true);
      const arena=panel.locator('[data-game="arena"]');
      await ctx.route('**/arena/', r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Arena route test</title>'}));
      await Promise.all([page.waitForURL('**/arena/'),press(arena)]);
      console.log(width+'x'+height+': exact thirteen destinations, eleven decoded original covers, accessible Mine/Arcade icons, unpinned arcade readout, compact HUD and arena route verified');
      if(!touch){
        await openDirectory('&mine=0');
        await verifyDirectory({arcadeEnabled:true,mineEnabled:false});
        console.log('mine=0 rollback: all eleven original covers and Pixel Arcade retained, mine absent');
        await openDirectory('&arcade=0',{arcadeEnabled:false});
        await verifyDirectory({arcadeEnabled:false,mineEnabled:true});
        console.log('arcade=0 rollback: physical cabinets load, guide absent, all eleven original covers and Ember Mine retained');
      }
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
