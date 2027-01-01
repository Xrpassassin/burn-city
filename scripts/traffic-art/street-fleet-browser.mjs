import assert from 'node:assert/strict';
import {trafficDiagnostic,isolateStaticTrafficContext} from './traffic-browser-diagnostics.mjs';
import { chromium } from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8080';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const path='/?q=low&mode=explore&pos=4,54,2.4&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&traffictest&street-links=1&city=xrpl';
try{
 for(const [width,height,touch,blocked] of [[1000,720,false,false],[390,844,true,false],[568,320,true,true]]){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  let diagnose;
  try{
   await isolateStaticTrafficContext(ctx);
   const p=await ctx.newPage(), faults=[];let assets=0;
   diagnose=await trafficDiagnostic(p);
   p.on('pageerror',e=>faults.push(e.message));
   p.on('console',e=>{if(/Shader Error|VALIDATE_STATUS/.test(e.text()))faults.push(e.text());});
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
    if(u.pathname.endsWith('/street-fleet.bin')){assets++;if(blocked)return r.abort();}
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   if(!touch){
    await p.goto(base+path+'&street-fleet=0',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.__traffic?.ready&&window.__traffic.stats().visible>0,null,{timeout:90000});
    assert.equal(assets,0);
    assert.equal(await p.evaluate(()=>window.__traffic.stats().streetFleet),'off');
   }
   // Both ordinary views omit street-fleet; fallback uses the previously shared explicit opt-in.
   await p.goto(base+path+'&garage=preview'+(blocked?'&street-fleet=1':''),{waitUntil:'domcontentloaded'});
   await p.waitForFunction(state=>window.__traffic?.stats().streetFleet===state&&window.__traffic.stats().visible>0,blocked?'fallback':'ready',{timeout:90000});
   if(!blocked){
    await p.waitForFunction(()=>window.__traffic.loaners?.cars.length===8);
    const counters=await p.evaluate(()=>{
     const t=window.__traffic, batches=t.grp.children.filter(o=>o.name.startsWith('street-fleet-'));
     return {count:batches.length,visible:batches.reduce((v,o)=>v+o.count,0),stats:t.stats().visible,old:t.grp.getObjectByName('traffic-vehicles').visible};
    });
    assert.equal(counters.count,10);assert.equal(counters.visible,counters.stats);assert.equal(counters.old,false);
    await p.evaluate(()=>{
     const car=window.__traffic.loaners.cars[0], c=window.__city;
     c.P.pos.set(car.x+Math.cos(car.yaw)*1.8,0,car.z-Math.sin(car.yaw)*1.8);c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
    });
    await p.waitForFunction(()=>{
     const t=window.__traffic, car=t.loaners.cars[0];
     return document.getElementById('prompt').textContent.includes('Drive Comet')&&
       !t.sim().cars.some(q=>q.on&&Math.hypot(q.x-car.x,q.z-car.z)<5.5);
    });
    if(process.env.FLEET_SCREENSHOT&&!touch)await p.screenshot({path:process.env.FLEET_SCREENSHOT});
    if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('e');
    await p.waitForFunction(()=>window.__traffic.loaners.active && !document.getElementById('city-loaner-status').hidden);
    const before=await p.evaluate(()=>window.__traffic.loaners.cars[0].body);
    assert.ok(before>0);
   }else assert.equal(await p.evaluate(()=>window.__traffic.grp.getObjectByName('traffic-vehicles').visible),true);
   assert.equal(assets,1);assert.deepEqual(faults,[]);
   console.log(width+'×'+height+': '+(blocked?'asset failure returned to existing visible traffic':'replacement bodies render in traffic; existing garage controls work'));
  }catch(e){await diagnose?.(e,width+'×'+height+' fleet');throw e;}finally{await ctx.close();}
 }
}finally{await browser.close();}
