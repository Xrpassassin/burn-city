import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8098';
const mobile=process.env.JETWAY_VIEW==='mobile';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 for(const fail of [false,true]){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  let requests=0;
  await context.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==new URL(base).origin)return r.abort();
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
   if(u.pathname.endsWith('jet-bridge-cc0.glb')){requests++;if(fail)return r.fulfill({status:404,body:'fixture unavailable'});}
   return r.continue();
  });
  const page=await context.newPage();
  await page.goto(base+'/?q=low&noguide=1&noenv=1&noaegis=1&synccompile=1&live=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__airport?.ready,{}, {timeout:120000});
  assert.equal(requests,0,'do not preload airport art from downtown');
  await page.evaluate(()=>{
   const c=window.__city; c.orbit.target.set(86,3,-589);c.C.position.set(97,16,-623);c.orbit.update();
  });
  await page.waitForFunction(fail=>fail?!!window.__airport.jetwayError:!!window.__airport.api.grp.getObjectByName('airport-jetway-cc0'),fail,{timeout:16000});
  const result=await page.evaluate(()=>{
   const g=window.__airport.api.grp;
   return {fallback:g.getObjectByName('airport-jetway-fallback').visible, replaced:!!g.getObjectByName('airport-jetway-cc0'),gates:window.__airport.gates};
  });
  assert.deepEqual(result,{fallback:fail,replaced:!fail,gates:6});
  assert.equal(requests,1);
  if(!fail&&process.env.JETWAY_SCREENSHOT)await page.screenshot({path:process.env.JETWAY_SCREENSHOT});
  await context.close();
 }
 console.log((mobile?'mobile':'desktop')+': lazy-load and failure fallback worked; all six gates remain.');
}finally{await browser.close();}
