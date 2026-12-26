import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const id of ['xrpl','solana','sui']) {
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const page = await context.newPage(), faulty=[];
    page.on('pageerror',e=>{if (/pirate|shader|crew/i.test(e.message)) faulty.push(e.message);});
    await context.route('**/*',r=>{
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
    try {
      await page.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&spacegame=0&gof=0&spacemmo=0'+(id==='xrpl'?'':'&city='+id),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(id=>window.__cityScene===id && window.__cityProps?.partyBarge && document.querySelector('#loader.done'),id,{timeout:120000});
      assert.ok(await page.evaluate(()=>{
        const {site}=window.__cityProps.partyBarge;
        return window.__walkTo(site.x, site.z, {x:site.x,z:site.z+2});
      }));
      await page.waitForFunction(()=>window.__cityProps.partyBarge.root.children.filter(o=>o.name.startsWith('Deck crew')&&o.visible).length===2,null,{timeout:30000});
      const info=await page.evaluate(()=>{
        const B=window.__cityProps.partyBarge;
        return B.root.children.filter(o=>o.name.startsWith('Deck crew')).map(o=>({name:o.name,n:o.count,instance:o.isInstancedMesh,
          skin:o.geometry.hasAttribute('skinIndex'),verts:o.geometry.getAttribute('position').count,r:o.geometry.boundingSphere.radius,
          finite:o.instanceMatrix.array.every(Number.isFinite)})).sort((x,y)=>x.name.localeCompare(y.name));
      });
      assert.deepEqual(info.map(x=>x.n),[2,6]);
      assert.ok(info.every(x=>x.instance&&!x.skin&&x.verts>1000&&x.r>.25&&x.r<2.8&&x.finite),JSON.stringify(info));
      assert.deepEqual(faulty,[]);
      console.log(id, JSON.stringify(info));
      await page.evaluate(()=>{
        const {site}=window.__cityProps.partyBarge;
        window.__walkTo(site.x+140,site.z);
      });
      await page.waitForFunction(()=>window.__cityProps.partyBarge.root.children.filter(o=>o.name.startsWith('Deck crew')).every(o=>!o.visible));
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
