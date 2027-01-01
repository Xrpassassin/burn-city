import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const [width,height,touch] of [[1000,720,false],[390,844,true]]) {
    const ctx = await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block',reducedMotion:touch?'reduce':'no-preference'});
    await ctx.route('**/*', r => {
      const url = new URL(r.request().url());
      if (url.origin !== base) return r.abort();
      if (url.pathname.startsWith('/api/')) return r.fulfill({status:404,json:{}});
      return r.continue();
    });
    const p = await ctx.newPage();
    await p.goto(base+'/?mode=explore&q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&fleet=0&spacemmo=0&skybox=0',{waitUntil:'domcontentloaded'});
    const wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:65000});
    await wait(()=>window.__ready && window.__citySpace?.ready && window.__cityWanted && window.__citySpace.cinder);
    assert.equal(await p.evaluate(()=>window.__cityScene),'xrpl');
    // Inject the Wanted reader contract; the renderer and public launch method are real.
    const launchPose = await p.evaluate(()=>window.__city.P.pos.toArray());
    assert.ok(await p.evaluate(()=>{
      Object.defineProperty(window.__cityWanted, "active", { configurable:true, value:true });
      Object.defineProperty(window.__cityWanted, "citywide", { configurable:true, value:true });
      return window.__citySpace.launch({destination:'free-flight'});
    }));
    await wait(()=>window.__citySpace.isInfamousIntercept() && document.querySelector('#bcSpStatus')?.textContent.includes('Unauthorised launch'));
    await wait(()=>document.querySelector('#bcSpStatus')?.textContent.includes('Intercepted'));
    assert.equal(await p.evaluate(()=>window.__citySpace.cinder().presentationCount),1,'existing game intercept invokes one cosmetic presentation');
    await wait(()=>document.querySelector('#bcSpStatus')?.textContent.includes('Emergency landing'));
    await wait(()=>window.__citySpace.state().stage==='parked');
    assert.equal(await p.evaluate(()=>window.__citySpace.isInfamousIntercept()),false);
    const returned = await p.evaluate(()=>window.__city.P.pos.toArray());
    assert.ok(Math.hypot(returned[0]-launchPose[0],returned[2]-launchPose[2])<.25,'returned to the prelaunch street position');
    const standardStage=await p.evaluate(()=>{
      Object.defineProperty(window.__cityWanted, "active", { configurable:true, value:false });
      if (!window.__citySpace.launch({destination:'free-flight'})) return null;
      return window.__citySpace.state().stage;
    });
    assert.ok(['preflight','pilot-lift'].includes(standardStage),standardStage);
    console.log(`${width}×${height}: warned, intercepted, returned to the pad; passive launch unaffected`);
    await ctx.close();
  }
} finally { await browser.close(); }
