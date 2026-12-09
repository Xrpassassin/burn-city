// Local read-only browser smoke for the real main city HTML and boot modules.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]??'http://127.0.0.1:8102').origin;
const mobile=process.env.BURN_VIEW==='mobile';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1080,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!==base)return route.abort();
    if(u.pathname.startsWith('/api/'))return route.fulfill({status:404,json:{}});
    return route.continue();
  });
  const page=await context.newPage();
  await page.addInitScript(()=>{
    window.__bootScriptPolicyErrors=[];
    document.addEventListener('securitypolicyviolation',event=>{
      if(event.effectiveDirective.startsWith('script-src'))window.__bootScriptPolicyErrors.push(event.effectiveDirective);
    });
  });
  await page.goto(base+'/?q=low&noenv=1&live=0&noguide=1&noaegis=1&synccompile=1&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&document.querySelector('#loader.done'),null,{timeout:130000});
  assert.equal(await page.evaluate(()=>typeof window.__load),'function');
  assert.deepEqual(await page.evaluate(()=>window.__bootScriptPolicyErrors),[]);
  console.log((mobile?'Phone':'Desktop')+': BURN City booted under the restricted script policy.');
}finally{await browser.close();}
