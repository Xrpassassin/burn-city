// Native regression for actual city car input in the isolated free garage.
// The same production stepLoaner call drives ordinary, curb, and jacked cars.
// Only the initial passive walker is placed beside an actual parked car.
import assert from 'node:assert/strict';import fs from 'node:fs';import {chromium} from 'playwright';
const B=new URL(process.argv[2]).origin,P=process.env.DRIVING_PROOF_DIR??'/tmp/city-driving-controls',before=process.env.DRIVING_BASELINE_CORE;
assert.equal(new URL(B).hostname,'127.0.0.1');fs.mkdirSync(P,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{for(const label of ['desktop','phone','landscape']){
 if(process.env.DRIVING_VIEW&&label!==process.env.DRIVING_VIEW)continue;
 const mobile=label!=='desktop',ctx=await browser.newContext({viewport:label==='phone'?{width:390,height:844}:label==='landscape'?{width:844,height:390}:{width:960,height:640},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
 const err=[],writes=[],sockets=[];await ctx.routeWebSocket('**/*',s=>s.close());
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==B)return r.abort();if(r.request().method()!=='GET'){writes.push(u.pathname);return r.abort();}
 if(before&&u.pathname==='/js/city-loaner-core.mjs')return r.fulfill({path:before,contentType:'text/javascript'});return r.continue()});
 const page=await ctx.newPage();page.on('pageerror',e=>err.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))err.push(m.text())});page.on('websocket',s=>{if(new URL(s.url()).searchParams.get('mode')==='city')sockets.push(s.url())});
 try{
  await page.goto(B+'/?'+new URLSearchParams({mode:'explore',q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',notrack:'1',skybox:'0',space:'0',city:'xrpl',garage:'preview',traffic:'0',street:'1','street-links':'1',citysrv:B,shot:'1',nomarkettraffic:'1',traffictest:'1'}),{waitUntil:'commit'});
  await page.waitForFunction(()=>window.__ready&&window.__traffic?.loaners?.cars.length===8&&window.__traffic?.stats().streetFleet==='ready'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:240000});
  await page.evaluate(()=>{const car=__traffic.loaners.cars[0],city=__city;
   window.__setBurnMode('explore');city.P.pos.set(car.x+Math.cos(car.yaw)*1.8,0,car.z-Math.sin(car.yaw)*1.8);
   city.P.onGround=true;city.P.vel.set(0,0,0);city.P.spawned=1;});
  await page.waitForFunction(()=>window.__city.P.near?.label?.startsWith('Drive Comet')&&getComputedStyle(document.querySelector('#prompt')).display!=='none',null,{timeout:20000});
  if(mobile)await page.locator('#tUse').tap();else await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__traffic.loaners.activeCar?.spec.name==='Comet hatchback');
  const cdp=mobile?await ctx.newCDPSession(page):null;
  const read=()=>page.evaluate(()=>{const q=__traffic.loaners.activeCar,c=__city.C;const e=c.matrixWorld.elements;return {x:q.x,z:q.z,yaw:q.yaw,speed:q.speed,body:q.body,right:[e[0],e[2]],cam:[c.position.x,c.position.y,c.position.z],joy:[__city.input.joy.x,__city.input.joy.y],keys:[!!__city.input.keys.KeyW,!!__city.input.keys.KeyS,!!__city.input.keys.KeyD,!!__city.input.keys.KeyA]}});
  const still=()=>page.waitForFunction(()=>Math.abs(__traffic.loaners.activeCar.speed)<.05,null,{timeout:18000});
  async function input(f,s,check){
   let k=[];
   if(mobile){
    const stick=await page.locator('#joy').boundingBox(),x=Math.round(stick.x+stick.width/2),y=Math.round(stick.y+stick.height/2);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+s*21,y:y-f*30}]});
   }else{if(f)k.push(f>0?'w':'s');if(s)k.push(s>0?'d':'a');for(const key of k)await page.keyboard.down(key);}
   try{return await check();}finally{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else for(const key of k)await page.keyboard.up(key);}
  }
  const waitAligned=()=>page.waitForFunction(()=>{const q=__traffic.loaners.activeCar,e=__city.C.matrixWorld.elements;return -e[0]*Math.cos(q.yaw)+e[2]*Math.sin(q.yaw)>.94},null,{timeout:15000});
  const turns=[];
  for(const side of [1,-1]){
   await still();await waitAligned();const origin=await read();
   const ret=await input(1,side,async()=>{await page.waitForFunction(y=>Math.abs(Math.atan2(Math.sin(__traffic.loaners.activeCar.yaw-y),Math.cos(__traffic.loaners.activeCar.yaw-y)))>.095,origin.yaw,{timeout:20000});return read()});
   const dy=Math.atan2(Math.sin(ret.yaw-origin.yaw),Math.cos(ret.yaw-origin.yaw)),rightDot=-(ret.x-origin.x)*Math.cos(origin.yaw)+(ret.z-origin.z)*Math.sin(origin.yaw);
   // Chase camera may trail a few degrees. Measure lateral displacement in
   // the exact driver frame, and separately establish camera agreement.
   const align=-origin.right[0]*Math.cos(origin.yaw)+origin.right[1]*Math.sin(origin.yaw);assert.ok(align>.94);
   assert.ok(ret.speed>0&&ret.body===origin.body,JSON.stringify({origin,ret}));
   assert.ok(side*dy*(before?1:-1)>0,JSON.stringify({side,dy,origin,ret}));
   assert.ok(side*rightDot*(before?-1:1)>0,JSON.stringify({side,rightDot,origin,ret}));
   if(mobile)assert.ok(ret.joy[0]*side>0&&ret.joy[1]<0);else assert.equal(side>0?ret.keys[2]:ret.keys[3],true);
   turns.push({side,origin,ret,dy,rightDot});
  }
  await still();await waitAligned();const start=await read();
  const back=await input(-1,0,async()=>{await page.waitForFunction(()=>__traffic.loaners.activeCar.speed<-1.1,null,{timeout:15000});return read()});
  const fwd=(back.x-start.x)*Math.sin(start.yaw)+(back.z-start.z)*Math.cos(start.yaw);
  assert.ok(fwd<0&&back.body===start.body,'reverse moves backward with no damage');
  await still();
  if(mobile)await page.locator('#tUse').tap();else await page.keyboard.press('e');
  await page.waitForFunction(()=>!__traffic.loaners.active&&__city.avatar.visible,null,{timeout:20000});
  assert.deepEqual(err,[]);assert.deepEqual(writes,[]);assert.deepEqual(sockets,[]);
  fs.writeFileSync(P+'/'+label+'.json',JSON.stringify({baseline:!!before,turns,reverse:{start,back,fwd},err,writes,sockets,exited:true},null,2));
  await page.screenshot({path:P+'/'+label+'-exit.png',timeout:60000});console.log(label,JSON.stringify({baseline:!!before,turns:turns.map(r=>[r.side,r.dy,r.rightDot]),reverse:fwd,exited:true,err,writes,sockets}));
 }finally{await ctx.close();}
}}finally{await browser.close();}
