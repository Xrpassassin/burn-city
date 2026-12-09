import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base=process.argv[2] || 'http://127.0.0.1:8095';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for(const [city,label,viewport] of [['sui','Sui City',{width:390,height:844}],['xrpl','BURN City',{width:1280,height:720}]]){
    const context=await browser.newContext({ viewport, isMobile:city==='sui', hasTouch:city==='sui', serviceWorkers:'block' });
    const paths=[];
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==new URL(base).origin)return route.abort();
      if(url.pathname==='/api/universe/routes')return route.fulfill({json:{landingCities:['solana','sui'],railCities:['solana','sui','xrpl']}});
      if(url.pathname==='/api/universe/market')return route.fulfill({status:503,json:{error:'fixture offline'}});
      return route.continue();
    });
    const page=await context.newPage();
    page.on('request',request=>paths.push(new URL(request.url()).pathname));
    await page.goto(base+'/?live=0&synccompile=1&q=low&noenv=1&noaegis=1&noguide=1'+(city==='sui'?'&city=sui':''),{waitUntil:'domcontentloaded'});
    assert.equal(await page.locator('#loader .lt').textContent(),'Infinicity');
    assert.match(await page.locator('#loader .lcity').textContent(),new RegExp(label));
    await page.waitForFunction(()=>window.__ready&&document.querySelector('#loader.done')&&window.__airport?.ready,null,{timeout:120000});
    const scene=await page.evaluate(()=>{
      const scene=window.__city.S;
      const asset=scene.getObjectByName('Infinicity advertising blimp');
      const all=window.__city.pick;
      const slot=all.find(m=>m.userData.kind==='ad-slot'&&m.parent.parent?.parent===asset) || all.find(m=>m.userData.kind==='ad-slot');
      if(!asset||!slot)return null;
      window.__city.showInfo(slot.userData);
      return {blimp:!!asset, airports:all.filter(m=>m.parent?.parent?.name==='Aerial banner rig').length, boards:all.filter(m=>m.userData.kind==='billboard').length};
    });
    assert.ok(scene?.blimp&&scene.airports===4&&scene.boards>0,JSON.stringify(scene));
    await page.getByText('Your project here',{exact:true}).waitFor();
    const link=page.getByRole('link',{name:'Explore advertising placements'});
    assert.equal(await link.getAttribute('href'),'./advertise.html');
    const ad=page;
    if(city==='sui')await link.tap();else await link.click();
    await page.waitForURL('**/advertise.html');
    await ad.getByRole('heading',{name:'Your project here.'}).waitFor();
    assert.equal(await ad.getByRole('link',{name:/Ask about a placement/}).getAttribute('href'),'https://x.com/BurnXrp28366');
    assert.equal(await ad.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.ok(paths.includes('/assets/infinicity/skyline.svg'));
    assert.equal(paths.some(p=>/\/assets\/blimp\/.*\.webp$/.test(p)),city==='xrpl','XRPL artwork restricted to BURN City');
    console.log(`${label}: splash, three advertising surfaces, placement page; chain-correct art`);
    await context.close();
  }
} finally {await browser.close();}
