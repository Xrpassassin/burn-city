// Real pad boarding and native controls; no injected flight state, warp or launch calls.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const mobile of [false,true]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1000,height:680},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui']}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
   return r.continue();
  });
  const page=await ctx.newPage();
  await page.goto(origin+'/?mode=explore&pos=205,-614,0&q=low&noenv=1&noguide=1&live=0&noaegis=1&synccompile=1&spacetest=1&spacegame=0&gof=0&spacemmo=0',{waitUntil:'domcontentloaded'});
  const timeout=120000;
  await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout});
  assert.equal(await page.evaluate(()=>window.__planetCity),undefined);
  const prompt=page.locator('#prompt');
  await page.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('Board CB1 · free flight'),null,{timeout});
  if(mobile)await prompt.tap();else await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__citySpace.state().stage==='pilot',null,{timeout});
  const throttle=page.locator('#bcSpThrottle');
  await throttle.waitFor({state:'visible'});
  const setThrottle=async max=>{
   if(!mobile){await throttle.focus();await throttle.press(max?'End':'Home');}
   else{
    const r=await throttle.boundingBox();
    await page.touchscreen.tap(max?r.x+r.width-1:r.x+1,r.y+r.height/2);
   }
   await page.waitForFunction(v=>Number(document.querySelector('#bcSpThrottle').value)===v,max?100:0);
  };
  await setThrottle(false);
  await page.waitForFunction(()=>window.__citySpace.state().manual?.speed<1,null,{timeout});
  assert.equal(await page.locator('#bcSpStatus').textContent(),'CB1 free flight');
  let before=await page.evaluate(()=>window.__citySpace.state().manual);
  // Steer at idle: turning must be independent of throttle.
  const cdp=mobile?await ctx.newCDPSession(page):null;
  const stick=await page.locator('#bcSpStick').boundingBox();
  const steer=async(axis,cond)=>{
   if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:stick.x+stick.width*(axis==='right'?.95:.5),y:stick.y+stick.height*(axis==='right'?.5:.05)}]});
   else await page.keyboard.down(axis==='right'?'d':'w');
   try{await page.waitForFunction(cond,before,{timeout});}
   finally{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up(axis==='right'?'d':'w');}
  };
  await steer('right',b=>window.__citySpace.state().manual?.yaw>b.yaw+.25);
  const turned=await page.evaluate(()=>window.__citySpace.state().manual);
  assert.ok(turned.speed<1&&Math.abs(turned.y-before.y)<2&&Math.abs(turned.pitch-before.pitch)<.1);
  before=turned;
  await steer('up',b=>window.__citySpace.state().manual?.pitch>.85);
  await setThrottle(true);
  // Native ascent crosses the threshold and must begin in BURN's ordinary
  // near-ISS spawn, not the unclassified Meme Planet departure point.
  await page.waitForFunction(()=>window.__citySpace.roam?.state().stage==='space',null,{timeout});
  const orbit=await page.evaluate(()=>window.__citySpace.roam.state().local);
  assert.ok(Math.abs(orbit.x)<700&&Math.abs(orbit.y-300)<700&&Math.abs(orbit.z-600)<700,JSON.stringify(orbit));
  const ret=page.locator('#bcSpRet');
  if(mobile)await ret.tap();else await ret.click();
  await page.waitForFunction(()=>window.__citySpace.state().stage==='parked',null,{timeout});
  await ctx.close();
  console.log(mobile?'phone':'desktop','native pad, manual idle/steering/ascent, ordinary BURN orbit and return passed',orbit);
 }
}finally{await browser.close();}
