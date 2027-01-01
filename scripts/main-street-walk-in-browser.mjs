import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const { chromium }=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080', origin=new URL(base).origin;
const browser=await chromium.launch({executablePath:process.env.PW_EXEC||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 for(const [id,mobile] of [['xrpl',false],['xrpl',true],['solana',false],['sui',false]]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:840,height:560},serviceWorkers:'block',isMobile:mobile,hasTouch:mobile});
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
   const page=await ctx.newPage(), faults=[],chairTraffic=[];
   const isChair=url=>new URL(url).pathname.endsWith('/estates-kit/furniture/chair.glb');
   page.on('pageerror',e=>faults.push(e.message));
   page.on('console',m=>{if(/^citylife /i.test(m.text()))faults.push(m.text());});
   page.on('request',r=>{if(isChair(r.url()))chairTraffic.push('requested')});
   page.on('response',r=>{if(isChair(r.url()))chairTraffic.push('HTTP '+r.status())});
   page.on('requestfailed',r=>{if(isChair(r.url()))chairTraffic.push(r.failure()?.errorText||'request failed')});
   await page.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city='+id,{waitUntil:'domcontentloaded'});
   // The visible world and native city loop must be running before fixtures.
   // cityLife.ready alone precedes loader dismissal and related door/prop setup.
   await page.waitForFunction(id=>window.__ready&&window.__cityLife?.ready&&window.__cityScene===id&&window.__cityProps?.ready&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',id,{timeout:120000});
   const complete=await page.evaluate(()=>({counts:window.__cityLife.counts,update:typeof window.__cityLife.update,coffee:!!window.__city.S.getObjectByName('shop-furniture:coffee')}));
   assert.ok(complete.counts?.drawCalls>0&&complete.update==='function'&&complete.coffee,'actual citylife builder and coffee fitout must finish '+JSON.stringify({complete,faults}));
   const shops=await page.evaluate(async()=>{
      const helpers=await import('/js/walk-in-shop-core.mjs');
      window.storeFixture=(id,x,z)=>{
        window.__setBurnMode('explore');
        const c=window.__city, {layout}=window.__cityLife.shops.find(s=>s.id===id);
        const p=helpers.worldShopPoint(layout,x,0,z);
        c.P.pos.set(p.x,p.y,p.z); c.P.vel.set(0,0,0); c.P.spawned=1;
        c.input.yp.yaw=Math.atan2(layout.s,layout.c)+Math.PI; c.input.yp.pitch=0;
        window.storeLocal=()=>helpers.localShopPoint(layout,c.P.pos);
      };
      return window.__cityLife.shops.map(o=>o.id);
   });
   assert.deepEqual(shops,['mart','smoke','disp','coffee','arcade']);
   assert.ok(await page.evaluate(async()=>{
     const {Raycaster,Vector3}=await import('three');
     const {worldShopPoint}=await import('/js/walk-in-shop-core.mjs');
     const mesh=window.__city.S.getObjectByName('main-street-interiors');
     const ray=new Raycaster(),down=new Vector3(0,-1,0);
     return window.__cityLife.shops.every(({layout})=>{
       // Sample the empty aisle across the radius where the river plane is
       // otherwise drawn at 12 cm. The finished surface remains above it.
       const origin=worldShopPoint(layout,2.6,1,3.5);
       ray.set(new Vector3(origin.x,origin.y,origin.z),down);
       const y=ray.intersectObject(mesh,false)[0]?.point.y;
       return y>.12 && y<.17;
     });
   }), 'all five finished floors sit above the city river plane');

   const cdp=mobile?await ctx.newCDPSession(page):null;
   async function move(key,done,ms){
    if(!mobile)await page.keyboard.down(key);
    else{
      const r=await page.locator('#joy').boundingBox();
      assert.ok(r,'phone joystick must be visible');
      const x=r.x+r.width/2,y=r.y+r.height/2;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(key==='w'?-31:31),id:1}]});
    }
    try{
      if(done)await page.waitForFunction(done,null,{timeout:16000});
      else await page.waitForTimeout(ms);
    }finally{
      if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      else await page.keyboard.up(key);
    }
   }
   for(const shop of shops){
    await page.evaluate(shop=>window.storeFixture(shop,2.6,-1.45),shop);
    await move('w',()=>window.storeLocal().z>1.0);
    if(shop==='coffee'){
     await page.waitForFunction(()=>{
      const s=window.__cityLife.shops.find(s=>s.id==='coffee'),g=window.__city.S.getObjectByName('shop-furniture:coffee');
      return g?.visible===true&&g.children.length===2&&s.layout.solids.length===12;
     },null,{timeout:15000}).catch(async error=>{
      console.error('first native coffee entry fit-out not ready',JSON.stringify({id,mobile,chairTraffic,faults,state:await page.evaluate(()=>{
       const s=window.__cityLife.shops.find(s=>s.id==='coffee'),g=window.__city.S.getObjectByName('shop-furniture:coffee'),p=window.__city.P.pos;
       return {visible:g?.visible??null,children:g?.children.length??null,solids:s.layout.solids.length,local:window.storeLocal(),distance:Math.hypot(p.x-s.x,p.z-s.z),paused:!!window.__cityPaused};
      })}));throw error;
     });
    }
    await move('s',()=>window.storeLocal().z<-.75);
   }
   await page.evaluate(()=>window.storeFixture('mart',-.5,-1.25));
   await move('w',null,1000);
   assert.ok(await page.evaluate(()=>window.storeLocal().z<-.30),'opaque front wall still blocks entry outside the doorway');
   await page.evaluate(()=>window.storeFixture('coffee',2.6,3.5));
   // Check the same actual two lazy meshes and exact twelve solid hulls.
   // A frame can still be busy with GLB parsing or pending collision-safe
   // attachment; keep the original 15s deadline and report what really stalled.
   try{
    await page.waitForFunction(()=>{
      const shop=window.__cityLife.shops.find(s=>s.id==='coffee');
      const group=window.__city.S.getObjectByName('shop-furniture:coffee');
      return group?.visible===true && group.children.length===2 && shop.layout.solids.length===12;
    },null,{timeout:15000});
   }catch(error){
    const state=await page.evaluate(()=>{
      const shop=window.__cityLife.shops.find(s=>s.id==='coffee');
      const group=window.__city.S.getObjectByName('shop-furniture:coffee');
      const p=window.__city.P.pos;
      return {groupVisible:group?.visible??null,children:group?.children.length??null,
        solids:shop?.layout.solids.length,position:p.toArray(),local:window.storeLocal(),
        distance:Math.hypot(p.x-shop.x,p.z-shop.z),paused:!!window.__cityPaused,
        hidden:document.hidden,mode:window.__burnMode(),calls:window.__info?.calls};
    });
    console.error('native coffee fit-out not ready',JSON.stringify({id,mobile,state,chairTraffic,faults}));throw error;
   }
   assert.ok(!faults.filter(x=>/walk-in-shop|citylife|store layout/i.test(x)).length, faults.join('\n'));
   console.log(id+' '+(mobile?'mobile joystick':'keyboard')+': all five shops, solid façade, and licensed chair collision');
  } finally {await ctx.close();}
 }
} finally{await browser.close();}
