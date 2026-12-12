import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8054';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const touch of [false,true]){
  const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   await p.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&traffictest&street-links=1&city=xrpl&garage=preview&seat-preview=1',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__traffic?.loaners?.cars.find(c=>c.spec.type===0),null,{timeout:90000});
   const initial=await p.evaluate(()=>{
    const car=window.__traffic.loaners.cars.find(c=>c.spec.type===0), city=window.__city;
    city.P.pos.set(car.x+Math.cos(car.yaw)*2.35,0,car.z-Math.sin(car.yaw)*2.35);
    city.P.onGround=true;city.P.vel.set(0,0,0);city.P.spawned=1;
    window.__seatSamples=[];window.__preRender.push(()=>{
     const scene=city.S.getObjectByName('NPC vehicle handoff');if(scene?.visible&&window.__seatSamples.length<240)
       window.__seatSamples.push([scene.children[1].rotation.y,scene.children[0].position.x]);
    });
    return [car.x,car.z];
   });
   await p.waitForFunction(()=>window.__traffic.loaners.label?.includes('Take occupied Ember'),null,{timeout:30000});
   await p.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take occupied Ember'));
   if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('e');
   await p.waitForFunction(()=>window.__traffic.loaners.label?.includes('Exit Ember'),null,{timeout:30000});
   const result=await p.evaluate(()=>({samples:window.__seatSamples,vacated:window.__traffic.loaners.cars.find(c=>c.spec.type===0).vacated,health:window.__cityWanted?.active}));
   assert.ok(result.vacated&&!result.health);
   assert.ok(result.samples.some(([door,x])=>Math.abs(door)>.7&&x>1.9),'door visibly opens and model moves clear');
   await p.waitForFunction(()=>!document.getElementById('city-loaner-status').hidden);
   if(!touch){
    await p.keyboard.down('w');await p.waitForFunction(([x,z])=>{const c=window.__traffic.loaners.cars.find(c=>c.spec.type===0); return Math.hypot(c.x-x,c.z-z)>.35;},initial);await p.keyboard.up('w');
   }
   assert.deepEqual(faults,[]);
   console.log(touch?'Phone:':'Desktop:', 'door and NPC motion frame samples, seat ownership and existing driving HUD verified');
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
