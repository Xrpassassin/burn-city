import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(process.env.BROWSER_MODULE_ROOT||process.cwd()+'/package.json');
const { chromium }=require('playwright');
const root=new URL(process.argv[2]||'http://127.0.0.1:8080/');
const browser=await chromium.launch({
  ...(process.env.BROWSER_BIN?{executablePath:process.env.BROWSER_BIN}:{}),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const at=new Date().toISOString();
const one={ticker:'ASH',issuer:'r'+'A'.repeat(26),currency:'ASH',launchTx:'1'.repeat(64),observedAt:at,status:'waiting_funding'};
const fixture={version:1,state:'connected',asOf:at,igniteAsset:{currency:'IGN',issuer:'r'+'F'.repeat(26)},
  launches:[one,{...one,ticker:'FLR',currency:'FLR',issuer:'r'+'D'.repeat(26),launchTx:'2'.repeat(64),status:'pool_confirmed',poolTx:'3'.repeat(64)}]};
try{
  for(const [width,height,mobile] of [[360,720,true],[1280,800,false]]){
    const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===root.origin?r.continue():r.abort());
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    if(mobile){
      await page.goto(new URL('?noguide=1&live=0&q=low',root).href,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__ready&&window.__bcHudZones,null,{timeout:90000});
      await page.locator('#moreBtn').click({timeout:15000});
      await Promise.all([
        page.waitForURL('**/ignition/',{timeout:15000}),
        page.getByRole('menuitem',{name:'Ignition Board'}).click({timeout:15000})
      ]);
    }else{
      await page.goto(new URL('ignition/',root).href,{waitUntil:'domcontentloaded'});
    }
    await page.getByText('Waiting for the verified Bitx feed.').waitFor();
    assert.equal(await page.locator('#n-pools').textContent(),'—');
    assert.equal(await page.locator('#ignite-tag').textContent(),'Upcoming');
    assert.equal(await page.getByRole('link',{name:'Back to the city'}).getAttribute('href'),'../');
    await page.route('**/ignition/feed.json',r=>r.fulfill({json:fixture}));
    await page.getByRole('button',{name:'Refresh'}).click();
    await page.getByText('Pool confirmed',{exact:true}).waitFor();
    assert.equal(await page.locator('#n-pools').textContent(),'1');
    await page.getByRole('button',{name:'In queue'}).click();
    assert.equal(await page.locator('#entries li').count(),1);
    assert.equal(await page.getByRole('link',{name:/Pool receipt/}).count(),0);
    await page.getByRole('button',{name:'Pools',exact:true}).click();
    assert.equal(await page.getByRole('link',{name:/Pool receipt/}).getAttribute('href'),
      'https://xrpscan.com/tx/'+fixture.launches[1].poolTx);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal scroll');
    assert.deepEqual(errors,[]);
    console.log(`Ignition Board: ${width}×${height}, ${mobile?'city HUD navigation + ':''}empty feed, refresh, filters and receipt passed`);
    await ctx.close();
  }
}finally{await browser.close();}
