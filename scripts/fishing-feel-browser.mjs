import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
try {
  for (const [city, width, height, touch] of [['xrpl',1000,680,false],['solana',390,844,true],['sui',568,320,true]].filter(([id])=>!process.env.FISH_CITY||process.env.FISH_CITY===id)) {
    const context = await browser.newContext({ viewport:{width,height}, isMobile:touch, hasTouch:touch, serviceWorkers:'block' });
    try {
      await context.route('**/*',r => {
        const u=new URL(r.request().url());
        if(u.origin!==new URL(base).origin)return r.abort();
        if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui']}});
        if(u.pathname==='/api/universe/market'){
          const chain=u.searchParams.get('city'),symbol=chain==='sui'?'SUI':'SOL';
          return r.fulfill({json:{chain,native:{id:chain,name:symbol,symbol,marketCapUsd:5e9,liquidityUsd:4e5,priceUsd:12},projects:[],pools:[],asOf:Date.now()}});
        }
        if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
        return r.continue();
      });
      const page = await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&spacegame=0&gof=0&spacemmo=0'+(city==='xrpl'?'':'&city='+city),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(city=>window.__fishWorld && window.__cityScene===city && document.querySelector('#loader.done'),city,{timeout:120000});
      await page.evaluate(() => {
        const {tip,dir}=window.__fishWorld.dock;
        if (!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20})) throw Error('Dock spawn failed');
      });
      const fish=page.locator('#fCast'), aim=page.locator('#fGo'), hook=page.getByRole('button',{name:'Hook it!'}), reel=page.locator('#fReel');
      await fish.waitFor({timeout:12000});
      if (touch) { await fish.tap(); await aim.tap(); } else { await fish.focus(); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(()=>document.activeElement.id),'fGo'); await page.keyboard.press('Enter'); }
      await hook.waitFor({timeout:14000});
      assert.ok(await page.locator('#fBiteMeter').isVisible());
      if (touch) await hook.tap({force:true}); else { assert.equal(await page.evaluate(()=>document.activeElement.id),'fHook'); await page.keyboard.press('Enter'); }
      await reel.waitFor({timeout:8000}).catch(async e=>{console.error(city, await page.locator('#fUI').innerText(), errors);throw e});
      assert.equal(await page.locator('#fTension').getAttribute('aria-valuenow'),'0');
      const b=await reel.boundingBox();assert.ok(b.height>=44 && b.y>=0 && b.y+b.height<=height,'reel usable in viewport');
      const same=await reel.elementHandle();
      if (touch) await reel.tap(); else { assert.equal(await page.evaluate(()=>document.activeElement.id),'fReel'); await page.keyboard.press('Enter'); }
      assert.ok(await same.evaluate(n=>n.isConnected),'reel action does not replace the button or steal focus');
      // A common fish needs one good tap (hits = 1 + rarity), so that tap may already have landed it; cancel only a fight still on.
      await page.waitForTimeout(300);
      if (await page.evaluate(()=>!!document.querySelector('#fUI #fReel') && getComputedStyle(document.querySelector('#fUI')).display!=='none')) {
        assert.ok(await page.locator('#fCancel').isVisible(),'stop control shown during the fight');
        await page.locator('#fCancel').click();
      }
      await reel.waitFor({state:'hidden'});
      assert.equal(errors.filter(e=>/fishing|NaN|fCue|fBite|funds/i.test(e)).length,0);
      console.log(city+' '+width+'x'+height+': cast, bite, stable reel control, cancel');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
