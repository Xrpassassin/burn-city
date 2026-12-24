import assert from 'node:assert/strict';
import {trafficDiagnostic,isolateStaticTrafficContext} from './traffic-art/traffic-browser-diagnostics.mjs';
import { createRequire } from 'node:module';
const {chromium}=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/')('playwright');
const base=process.argv[2]||'http://127.0.0.1:8054';
const args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'];
const browser=await chromium.launch({args});
try{
 for(const [cityId,mobile] of [['xrpl',false],['xrpl',true],['solana',true],['sui',true]].filter(([id])=>!process.env.GARAGE_CITY||id===process.env.GARAGE_CITY)){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:960,height:640},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  let diagnose;
  try{
   await isolateStaticTrafficContext(ctx);
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base)return r.abort();
    if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui'],fullCityPreview:['solana','sui']}});
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   const p=await ctx.newPage(),faults=[];
   diagnose=await trafficDiagnostic(p);
   p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
   p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Vehicle preview unavailable/.test(m.text()))console.error(m.text());});
   const q='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&traffictest&street-links=1&city='+cityId;
   await p.goto(base+q+(mobile?'':'&garage=preview'),{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__traffic?.ready,null,{timeout:120000});
   if(mobile){
    assert.ok(!await p.evaluate(()=>!!window.__traffic.loaners),'default city has no preview');
    await p.goto(base+q+'&garage=preview',{waitUntil:'domcontentloaded'});
   }
   if(faults.length)console.log('page faults',faults);
   await p.waitForFunction(()=>window.__traffic?.loaners?.cars.length===8,null,{timeout:90000});
   const data=await p.evaluate(()=>window.__traffic.loaners.cars.map(({x,z,spec})=>({x,z,name:spec.name})));
   console.log(cityId,data.map(q=>q.name));
   if(cityId!=='xrpl')assert.equal(await p.evaluate(()=>window.__planetCity),cityId);
   assert.equal(new Set(data.map(q=>q.name)).size,8);
   await p.evaluate(()=>{
    const car=window.__traffic.loaners.cars[0], city=window.__city;
    window.__setBurnMode('explore');city.P.pos.set(car.x+Math.cos(car.yaw)*1.8,0,car.z-Math.sin(car.yaw)*1.8);
    city.P.onGround=true;city.P.vel.set(0,0,0);city.P.spawned=1;
   });
   await p.locator('#city-loaner-showroom summary').click();
   assert.match(await p.locator('#city-loaner-showroom').textContent(),/Free local test drives/);
   await p.locator('#city-loaner-showroom summary').click();
   // Hidden prompts retain their last text; wait for the actual actionable target.
   await p.waitForFunction(()=>{
    const prompt=document.getElementById('prompt'),target=window.__city?.P?.near;
    if(!prompt||!target?.label?.startsWith('Drive Comet')||typeof target.act!=='function')return false;
    const {display,visibility}=getComputedStyle(prompt);
    return display!=='none'&&visibility==='visible'&&prompt.textContent.endsWith(target.label);
   });
   await p.evaluate(mobile=>{
    addEventListener(mobile?'touchstart':'keydown',e=>{
     if(!mobile&&e.code!=='KeyE')return;
     const prompt=document.getElementById('prompt');
     const traffic=window.__traffic,comet=traffic.loaners.cars[0];
     const nearbyCars=traffic.sim?.()?.cars?.filter(car=>car.on&&Math.hypot(car.x-comet.x,car.z-comet.z)<6)
      .map(car=>[car.x,car.z,car.yaw,car.v]);
     window.__loanerInputAtEntry={trusted:e.isTrusted,target:e.target?.id||e.target?.tagName,nearbyCars,
      nearby:window.__city.P.near?.label,prompt:prompt.textContent,shown:getComputedStyle(prompt).display!=='none'};
    },{capture:true,once:true});
   },mobile);
   if(mobile){
    const use=await p.locator('#tUse').boundingBox(), uni=await p.locator('#universe-toggle').boundingBox();
    assert.ok(use,'USE button missing');
    assert.ok(!uni,'Universe shortcut must stay off the main HUD (it lives in the Movement & games menu)');
    await p.locator('#tUse').tap();
   }else await p.keyboard.press('e');
   try{
    await p.waitForFunction(()=>window.__traffic.loaners.active);
   }catch(error){
    console.error('Loaner entry did not activate',await p.evaluate(()=>({
     input:window.__loanerInputAtEntry??null,position:window.__city.P.pos.toArray(),grounded:window.__city.P.onGround,
     nearby:window.__city.P.near?.label,loaner:window.__traffic.loaners.label,focus:document.activeElement?.id
    })).catch(error=>error.message));
    throw error;
   }
   await p.locator('#city-loaner-status').waitFor();
   assert.match(await p.locator('#city-loaner-status').textContent(),/Condition 100%/);
   if(mobile){
    const stick=await p.locator('#joy').boundingBox(), cdp=await ctx.newCDPSession(p);
    const x=Math.round(stick.x+stick.width/2),y=Math.round(stick.y+stick.height/2);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    try {
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-33}]});
     await p.waitForFunction(()=>window.__traffic.loaners.cars[0].speed>1.25,null,{timeout:12000});
    } finally {await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    await p.waitForFunction(()=>Math.abs(window.__traffic.loaners.cars[0].speed)<1,null,{timeout:12000});
   }else{
    // Inject one ordinary city circle collider ahead; the actual frame and user inputs still drive the test.
    await p.evaluate(()=>{
     const q=window.__traffic.loaners.cars[0],city=window.__city;
     window.__traffic.sim().cars.forEach(c=>c.on=false); // keep ambient cars from racing the injected obstacle
     window.__roadTestBlock={x:q.x+Math.sin(q.yaw)*4.5,z:q.z+Math.cos(q.yaw)*4.5,r:.45,h:2};
     city.colliders.push(window.__roadTestBlock);
    });
    await p.keyboard.down('w');
    try{await p.waitForFunction(()=>window.__traffic.loaners.cars[0].body<78,null,{timeout:22000});}
    catch(e){console.log(await p.evaluate(()=>({car:window.__traffic.loaners.cars[0],b:window.__roadTestBlock,k:window.__city.input.keys.KeyW,h:document.getElementById('city-loaner-status')?.textContent})));throw e;}
    await p.keyboard.up('w');
    assert.match(await p.locator('#city-loaner-status').textContent(),/Condition (?:[0-9]|[1-9][0-9])%/);
    await p.waitForFunction(()=>{
     const t=window.__traffic, car=t.loaners.cars[0];
     const mesh=t.grp.getObjectByName(t.stats().streetFleet==='ready'?'street-fleet-'+car.type:'traffic-vehicles');
     if(!mesh?.visible)return false;
     const damage=mesh.geometry.attributes.iCrash?.array, positions=mesh.instanceMatrix.array;
     for(let slot=0;damage&&slot<mesh.count;slot++){
      if(Math.hypot(positions[slot*16+12]-car.x,positions[slot*16+14]-car.z)>.04)continue;
      if(damage.slice(slot*4,slot*4+4).some(x=>x>0))return true;
     }
     return false;
    });
   }
   if(mobile){
    const use=await p.locator('#tUse').boundingBox(), uni=await p.locator('#universe-toggle').boundingBox();
    assert.ok(use,'USE button missing');
    assert.ok(!uni,'Universe shortcut must stay off the main HUD (it lives in the Movement & games menu)');
    await p.locator('#tUse').tap();
   }else await p.keyboard.press('e');
   await p.waitForFunction(()=>!window.__traffic.loaners.active&&window.__city.avatar.visible);
   await p.evaluate(()=>{
    const q=window.__traffic.loaners.cars[3],city=window.__city;
    city.P.pos.set(q.x+Math.cos(q.yaw)*2.3,0,q.z-Math.sin(q.yaw)*2.3);
    city.P.vel.set(0,0,0);city.P.onGround=true;
   });
   await p.locator('#city-loaner-showroom summary').click();
   const call=p.getByRole('button',{name:'Call Comet hatchback'});
   const readCars=()=>p.evaluate(()=>window.__traffic.loaners.cars.map(({x,z,body})=>({x,z,body})));
   const before=await readCars();
   // Block all local bays for one click; restore the world before the next physics step.
   await p.evaluate(()=>{
    const {colliders,P}=window.__city;
    const block={x:P.pos.x,z:P.pos.z,r:55,h:3};
    colliders.push(block);
    document.querySelector('#city-loaner-showroom button').click();
    colliders.splice(colliders.indexOf(block),1);
   });
   assert.match(await p.locator('#city-loaner-recall').textContent(),/No clear curb/);
   assert.deepEqual(await readCars(),before,'blocked recall must not move or reset any car');
   await p.waitForTimeout(3000);
   if(mobile)await call.tap();else await call.click();
   const after=await readCars();
   assert.match(await p.locator('#city-loaner-recall').textContent(),/Comet hatchback parked [0-9]+ m/);
   assert.equal(after[0].body,before[0].body,'recall preserves damage');
   assert.ok(Math.hypot(after[0].x-before[0].x,after[0].z-before[0].z)>3,"caller's car moves");
   assert.deepEqual(after.slice(1),before.slice(1),'other loaners never move');
   assert.ok(!faults.length,faults.join('\n'));
   console.log(mobile?'Phone: preview hidden by default, USE boards/exits, stick accelerates and release brakes, recall only the last-driven car':'Desktop: E boards, W impacts/loses condition, E exits safely, blocked and successful recall');
  }catch(e){await diagnose?.(e,cityId+' '+(mobile?'phone':'desktop'));throw e;}finally{await ctx.close();}
 }
}finally{await browser.close();}
