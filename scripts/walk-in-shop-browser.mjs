import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const { chromium }=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080', origin=new URL(base).origin;
const browser=await chromium.launch({executablePath:process.env.PW_EXEC||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 for(const id of ['xrpl','solana','sui']){
  const ctx=await browser.newContext({viewport:{width:840,height:560},serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui'],fullCityPreview:['solana','sui']}});
    if(u.pathname==='/api/universe/market'){
      const chain=u.searchParams.get('city'),symbol=chain==='sui'?'SUI':'SOL';
      return r.fulfill({json:{chain,native:{id:chain,name:symbol,symbol,marketCapUsd:5e9,liquidityUsd:400000,priceUsd:12},projects:[],pools:[],asOf:Date.now()}});
    }
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   const page=await ctx.newPage(), faults=[];
   page.on('pageerror',e=>faults.push(e.message));
   await page.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city='+id,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(id=>window.__ready&&window.__fishWorld?.shop&&window.__cityScene===id, id,{timeout:120000});
   // Assert actual movement and collision. Allow the slow software renderer
   // enough wall-clock time, but always release keys and log stalled pose.
   async function walk(key,axis,sign,target) {
    try {
      await page.keyboard.down(key);
      await page.waitForFunction(({axis,sign,target})=>sign*window.shopLocal()[axis]>sign*target,
        {axis,sign,target},{timeout:35000,polling:120});
    } catch(error) {
      console.error(id,key,await page.evaluate(()=>({local:window.shopLocal(),mode:window.__city.getMode(),
        input:Object.keys(window.__city.input.keys).filter(k=>window.__city.input.keys[k]),locked:!!window.__exploreLock?.()})));
      throw error;
    } finally {await page.keyboard.up(key);}
   }
   await page.evaluate(async()=>{
      const helpers=await import('/js/walk-in-shop-core.mjs');
      window.shopFixture=(x,z)=>{
        window.__setBurnMode('explore');
        const c=window.__city, {layout}=window.__fishWorld.shop;
        const p=helpers.worldShopPoint(layout,x,0,z);
        c.P.pos.set(p.x,p.y,p.z); c.P.vel.set(0,0,0); c.P.spawned=1;c.P.onGround=true;
        c.input.yp.yaw=Math.atan2(layout.s,layout.c); c.input.yp.pitch=0;
      };
      window.shopLocal=()=>helpers.localShopPoint(window.__fishWorld.shop.layout,window.__city.P.pos);
      window.shopFixture(0,5.1);
   });
   await page.evaluate(()=>window.__fish.openShop());
   assert.equal(await page.locator('#fPanel').isVisible(),false,'outside clicks cannot open the counter');
   await walk('w','z',-1,.15);
   await page.getByRole('button',{name:'🛒 Tackle & Bait'}).click();
   await page.getByRole('heading',{name:'🎣 Tackle & Bait',exact:true}).waitFor();
   await page.locator('#fPanel .x').click();
   await walk('s','z',1,3.9);
   await page.evaluate(()=>window.shopFixture(-5.3,0));
   await walk('d','x',1,-5);
   // Keep pushing after reaching the wall; a fixed 1.4s wait on its own can
   // falsely pass under load before the player even reaches the collision.
   await page.keyboard.down('d');
   try {await page.waitForTimeout(600);} finally {await page.keyboard.up('d');}
   const side=await page.evaluate(()=>window.shopLocal().x);
   assert.ok(side>-5 && side<-4.85,'player reaches the side wall but cannot clip inside: '+side);
   assert.ok(!faults.filter(x=>/walk-in-shop|fishing|shop layout/i.test(x)).length, faults.join('\n'));
   console.log(id+': doorway walked in/out, counter opened, side wall blocked');
  } finally {await ctx.close();}
 }
} finally{await browser.close();}
