import assert from 'node:assert/strict';
import {checkVehicleHud} from './vehicle-hud-check.mjs';
import {trafficDiagnostic,isolateStaticTrafficContext} from './traffic-browser-diagnostics.mjs';
import { chromium } from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8059';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shot=process.env.CONDITION_SHOTS;
try{
 for(const [w,h,touch] of [[960,640,false],[390,844,true],[375,667,true],[568,320,true]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
  let diagnose;
  try{
   await isolateStaticTrafficContext(ctx);
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==base?r.abort():u.pathname.startsWith('/api/')?r.fulfill({status:404,json:{}}):r.continue();});
   const p=await ctx.newPage(),faults=[];
   diagnose=await trafficDiagnostic(p);
   p.on('pageerror',e=>faults.push(e.message));
   p.on('console',e=>{if(/Shader Error|VALIDATE_STATUS/.test(e.text()))faults.push(e.text());});
   await p.goto(base+'/?q=low&mode=explore&pos=4,54,2.4&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&traffic=32&traffictest&street-links=1&city=xrpl&garage=preview',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__traffic?.loaners?.cars.length===8&&window.__traffic.stats().streetFleet==='ready',null,{timeout:90000});
   await p.evaluate(()=>{
    const t=window.__traffic,c=window.__city,q=t.loaners.cars[0];
    for(const car of t.sim().cars)if(car.on)t.sim().remove(car);
    t.sim().step=()=>{};
    window.__setBurnMode('explore');
    c.P.pos.set(q.x+Math.cos(q.yaw)*1.8,0,q.z-Math.sin(q.yaw)*1.8);c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
   });
   await p.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Drive Comet'),null,{timeout:25000});
   if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('e');
   await p.waitForFunction(()=>window.__traffic.loaners.active&&document.getElementById('city-loaner-status').textContent.includes('Intact'));
   const state=()=>p.evaluate(()=>{
    const t=window.__traffic,q=t.loaners.cars[0],m=t.grp.getObjectByName('traffic-condition-vapour');
    return {body:q.body,max:q.spec.body,speed:q.speed,zones:q.damageZones??[],hud:document.getElementById('city-loaner-status').textContent,count:m?.geometry.drawRange.count??0,visible:m?.visible??false,particles:Array.from(m?.geometry.attributes.position.array.slice(0,24)??[]),alphas:Array.from(m?.geometry.attributes.color.array.slice(0,32).filter((_,i)=>i%4===3)??[]),camDist:Math.hypot(window.__city.C.position.x-q.x,window.__city.C.position.z-q.z)};
   });
   await p.waitForFunction(()=>{const q=window.__traffic.loaners.cars[0],c=window.__city.C.position;return Math.hypot(c.x-q.x,c.z-q.z)>6;},null,{timeout:20000});
   console.log('HUD',w,h,await checkVehicleHud(p));
   const intact=await state();assert.equal(intact.count,0);assert.equal(intact.visible,false);
   if(shot)await p.screenshot({path:shot+'/'+w+'-intact.png'});
   // Existing city collision path: seed a hard-impact speed and one ordinary circle collider.
   // No fabricated body/condition is written. The actual driving simulation owns the impact.
   await p.evaluate(()=>{
    const t=window.__traffic,c=window.__city,q=t.loaners.cars[0],f=Math.sin(q.yaw),g=Math.cos(q.yaw);
    c.colliders.push({x:q.x+f*2.6+g*.8,z:q.z+g*2.6-f*.8,r:.45,h:2});q.speed=19.7;
   });
   await p.waitForFunction(()=>window.__traffic.loaners.cars[0].body<78,null,{timeout:22000});
   await p.waitForTimeout(350);
   const scuffed=await state();
   const checkCue=async s=>{
    const hp=Math.ceil(s.body/s.max*100),expected=hp===0?8:hp<=35?6:hp<=72?4:0;
    await p.waitForFunction(expected=>{
     const m=window.__traffic.grp.getObjectByName('traffic-condition-vapour');
     return m?.geometry.drawRange.count===expected&&m.visible===(expected>0)&&(!expected||m.geometry.attributes.color.array.some((a,i)=>i%4===3&&i<expected*4&&a>.08));
    },expected,{timeout:12000});
    const rendered=await state();
    assert.equal(rendered.body,s.body,'visual cue must not change the condition');
    return rendered;
   };
   await checkCue(scuffed);
   for(let hit=0;hit<5;hit++){
    const current=await state();await checkCue(current);if(current.body/current.max<=.35)break;
    await p.evaluate(()=>window.__traffic.loaners.cars[0].speed=19.7);
    await p.waitForFunction(body=>window.__traffic.loaners.cars[0].body<body,current.body,{timeout:22000});
   }
   await p.waitForTimeout(1500);
   let damaged=await state();
   console.log(w+'×'+h,JSON.stringify({intact,scuffed,damaged,faults}));
   damaged=await checkCue(damaged);
   console.log('Critical HUD',w,h,await checkVehicleHud(p,{critical:true}));
   await p.evaluate(()=>{
    const m=window.__traffic.grp.getObjectByName('traffic-condition-vapour');
    window.__conditionDraws=0;m.onAfterRender=()=>window.__conditionDraws++;
   });
   await p.waitForFunction(()=>window.__conditionDraws>0,null,{timeout:12000});
   await p.waitForFunction(prior=>{
    const m=window.__traffic.grp.getObjectByName('traffic-condition-vapour');
    return m?.visible&&m.geometry.attributes.position.array.slice(0,18).some((v,i)=>Math.abs(v-prior[i])>.01);
   },damaged.particles,{timeout:10000});
   if(shot){await p.screenshot({path:shot+'/'+w+'-damaged.png'});await p.waitForTimeout(750);await p.screenshot({path:shot+'/'+w+'-damaged-next.png'});}
   assert.ok(damaged.body<=damaged.max*.35,damaged.hud);
   // Actual reverse input after collision; the cue does not steal or alter controls.
   if(touch){
    const stick=await p.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(p);
    const x=Math.round(stick.x+stick.width/2),y=Math.round(stick.y+stick.height/2);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    try{
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+33}]});
     await p.waitForFunction(()=>window.__traffic.loaners.cars[0].speed<-.7,null,{timeout:15000});
    }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   }else{
    await p.keyboard.down('s');
    try{await p.waitForFunction(()=>window.__traffic.loaners.cars[0].speed<-.7,null,{timeout:15000});}
    finally{await p.keyboard.up('s');}
   }
   await p.waitForFunction(()=>Math.abs(window.__traffic.loaners.cars[0].speed)<.5,null,{timeout:15000});
   if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('e');
   await p.waitForFunction(()=>!window.__traffic.loaners.active&&window.__city.avatar.visible);
   assert.equal((await state()).body,damaged.body,'render-only condition must persist through exit');
   assert.deepEqual(faults,[]);
  }catch(e){await diagnose?.(e,w+'×'+h+' condition');throw e;}finally{await ctx.close();}
 }
}finally{await browser.close();}
