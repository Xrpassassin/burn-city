import assert from 'node:assert/strict';
import {trafficDiagnostic,isolateStaticTrafficContext} from './traffic-browser-diagnostics.mjs';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8080';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [w,h,touch,fleet] of [[1000,720,false,true],[390,844,true,true],[568,320,true,false]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  let diagnose;
  try{
   await isolateStaticTrafficContext(ctx);
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==base?r.abort():u.pathname.startsWith('/api/')?r.fulfill({status:404,json:{}}):r.continue();});
   const p=await ctx.newPage(),faults=[];
   diagnose=await trafficDiagnostic(p);
   p.on('pageerror',e=>faults.push(e.message));
   p.on('console',e=>{if(/Shader Error|VALIDATE_STATUS/.test(e.text()))faults.push(e.text());});
   const suffix=fleet?'1':'0';
   await p.goto(base+'/?q=low&mode=explore&pos=4,54,2.4&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&traffic=32&traffictest&street-links=1&city=xrpl&street-fleet='+suffix+'&garage=preview&vehicle-wear=1',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(status=>window.__traffic?.loaners?.cars.length===8&&window.__traffic.stats().streetFleet===status,fleet?'ready':'off',{timeout:90000});
   await p.evaluate(()=>{
    const t=window.__traffic,c=window.__city,q=t.loaners.cars[0];
    for(const car of t.sim().cars)if(car.on)t.sim().remove(car);
    t.sim().step=()=>{};
    c.P.pos.set(q.x+Math.cos(q.yaw)*1.8,0,q.z-Math.sin(q.yaw)*1.8);c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
   });
   await p.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Drive Comet'),null,{timeout:25000});
   if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('e');
   await p.waitForFunction(()=>window.__traffic.loaners.active);
   await p.evaluate(()=>{
    const t=window.__traffic,c=window.__city,q=t.loaners.cars[0],f=Math.sin(q.yaw),g=Math.cos(q.yaw);
    c.colliders.push({x:q.x+f*2.6+g*.8,z:q.z+g*2.6-f*.8,r:.45,h:2});
    q.speed=19.7;
   });
   try{
    await p.waitForFunction(()=>{
     const t=window.__traffic,q=t.loaners.cars[0];
     const mesh=t.grp.getObjectByName(t.stats().streetFleet==='ready'?'street-fleet-'+q.type:'traffic-vehicles');
     if(!mesh?.visible||q.wear.glass!==2||q.wear.flats.join('')!=='1000')return false;
     const pos=mesh.instanceMatrix.array,glass=mesh.geometry.attributes.iGlassDamage.array,flats=mesh.geometry.attributes.iFlatTires.array;
     for(let i=0;i<mesh.count;i++)if(Math.hypot(pos[16*i+12]-q.x,pos[16*i+14]-q.z)<.04&&glass[i]===2&&flats[4*i]===1)return true;
     return false;
    },null,{timeout:22000});
   }catch(e){console.error(await p.evaluate(()=>({car:window.__traffic.loaners.cars[0],hud:document.getElementById('city-loaner-status').textContent})),faults);throw e;}
   await p.waitForFunction(()=>/Glass broken.*1 flat tire/.test(document.getElementById('city-loaner-status').textContent));
   assert.deepEqual(faults,[]);
   console.log(w+'×'+h+' '+(fleet?'new fleet':'legacy art')+': broken glass and one flat corner passed same-frame model and HUD checks');
  }catch(e){await diagnose?.(e,w+'×'+h+' wear');throw e;}finally{await ctx.close();}
 }
}finally{await browser.close();}
