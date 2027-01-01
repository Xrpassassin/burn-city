import A from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { CITY_CURB_FLEET, nearCityVehicle } from '../client/js/city-curb-fleet.mjs';

const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const wsBase=base.replace(/^http/,'ws');
const qs='?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city=xrpl&traffic=1&traffictest';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const observer=new WebSocket(wsBase+'/?mode=city');
let snapshot,observerId;const observerHistory=[];
observer.on('message',raw=>{const m=JSON.parse(raw.toString());if(m.t==='s'){snapshot=m;observerHistory.push({at:performance.now(),cv:m.cv,wanted:m.wanted});if(observerHistory.length>200)observerHistory.shift();}if(m.t==='w')observerId=m.id;});
const waitOptions={timeout:30000};
async function until(predicate,message) {
 for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,100));}
 A.fail(message);
}
try{
 await until(()=>observerId,'passive observer did not connect');
 const cases=[[false,'curb-21',960,640],[true,'curb-27',390,844],[true,'curb-28',568,320]].filter(([,id])=>!process.env.CURB_ACTIVE_CASE||id===process.env.CURB_ACTIVE_CASE);
 A.ok(cases.length,'unknown active curb case');
 for(const [touch,id,width,height] of cases){
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  try{
   await context.routeWebSocket(url=>url.origin!==wsBase,s=>s.close());
   await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   const page=await context.newPage(),claims=[],replies=[],wanted=[],faults=[],wire=[];
   const note=(direction,m)=>{if(direction==='client'||m.t==='cv'){wire.push({direction,at:performance.now(),...m});if(wire.length>60)wire.shift();}};
   page.on('pageerror',e=>faults.push(e.message));
   page.on('websocket',s=>{
    s.on('framesent',({payload})=>{const m=JSON.parse(payload); note('client',m);if(m.t==='cv')claims.push(m);});
    s.on('framereceived',({payload})=>{const m=JSON.parse(payload);note('server',m);if(m.t==='cv')replies.push(m);if(m.t==='wanted')wanted.push(m);});
   });
   await page.goto(base+'/'+qs+'&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on),null,{timeout:90000});
   const self=await page.evaluate(()=>window.__cityCurbCars.self);
   const bay=CITY_CURB_FLEET.find(b=>b.id===id);
   await page.evaluate(id=>{
    const c=window.__city,q=window.__traffic.loaners.cars.find(c=>c.publicId===id);
    c.P.pos.set(q.x+Math.cos(q.yaw)*2.15,0,q.z-Math.sin(q.yaw)*2.15);
    c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
   },id);
   const pose=()=>page.evaluate(()=>window.__city.P.pos.toArray());
   const approach=await pose();
   const ready=()=>page.waitForFunction(()=>{
    const p=document.getElementById('prompt'), target=window.__city?.P?.near;
    return target?.label?.startsWith('Take ')&&p.textContent.endsWith(target.label)&&getComputedStyle(p).display!=='none'&&getComputedStyle(p).visibility==='visible';
   },null,waitOptions);
   await ready();
   await until(()=>snapshot?.p?.some(r=>r[0]===self&&r[9]==='w'&&nearCityVehicle({x:r[3],y:r[4],z:r[5]},bay)),'observer did not see walking approach');
   const press=locator=>touch?locator.tap():locator.click();
   async function use(){
    if(!touch){await page.keyboard.press('e');return;}
    const hit=await page.locator('#tUse').boundingBox();
    A.ok(hit&&hit.width>=44&&hit.height>=44,'native touch target is visible and usable');
    const x=hit.x+hit.width/2,y=hit.y+hit.height/2;
    A.ok(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#tUse'),{x,y}),'USE receives touch');
    await page.touchscreen.tap(x,y);
   }
   // Real passive first action uses the existing confirmation, never sends a claim.
   await use();
   await page.waitForFunction(()=>window.__city?.P?.near?.label==='Confirm take · enters INFAMOUS',null,waitOptions);
   A.equal(await page.evaluate(()=>window.__cityWanted.active),false);
   A.equal(claims.length,0);
   A.ok(!snapshot.wanted.some(r=>r[0]===self),'passive first action remains outside chase');
   // Independently opt in using the actual city Settings / Destinations UI.
   const gear=page.getByRole('button',{name:'Settings',exact:true});
   if(await gear.isVisible()){await press(gear);await press(page.getByRole('tab',{name:'Destinations',exact:true}));}
   else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
   await press(page.locator('[data-city-action="infamous"]'));
   await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
   await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
   await page.waitForFunction(()=>window.__cityWanted.active&&window.__cityWanted.curbClaimReady,null,waitOptions);
   const entered=await pose();
   A.ok(Math.hypot(entered[0]-approach[0],entered[2]-approach[2])<.25,'opt-in leaves actor at the same curb');
   await ready();
   await until(()=>snapshot?.wanted?.some(r=>r[0]===self),'observer did not see opted-in player');
   const initial=wanted.find(m=>m.id===self&&m.active&&m.why==='street-start');
   A.ok(initial);
   await page.evaluate(touch=>{
    window.__curbNativeInput=null;
    addEventListener(touch?'touchstart':'keydown',e=>{
     if(!touch&&e.code!=='KeyE')return;
     if(touch&&!e.target.closest?.('#tUse'))return;
     window.__curbNativeInput={trusted:e.isTrusted,label:window.__city.P.near?.label};
    },{capture:true,once:true});
   },touch);
   // On short landscape reproduce a real stale walking heartbeat while the
   // player is already opted in. Only the actual native claim handler may
   // transmit its immediate truthful pose; no synthetic position or claim.
   if(width===568){
    await page.evaluate(()=>{
     const socket=window.__cityNet.ws,transmit=socket.send,send=window.__citySend;
     let claiming=false;
     window.__citySend=function(message){
      claiming=message.t==='cv'&&message.op==='claim-active';
      let submitted=false;
      try{submitted=send(message)===true;return submitted;}finally{
       // A locally queued intent has not touched the wire; keep the real
       // stale-pose fixture until the actual immediate pose+claim submits.
       if(claiming&&submitted){socket.send=transmit;window.__citySend=send;}
       claiming=false;
      }
     };
     socket.send=function(data){if(!claiming&&JSON.parse(data).t==='p')return;return transmit.call(this,data);};
    });
    await new Promise(resolve=>setTimeout(resolve,1950));
   }
   // Exactly one native E/USE, never a confirmation during an existing chase.
   await use();
   try{
    await page.waitForFunction(()=>window.__cityWanted.active&&window.__traffic.loaners.label?.startsWith('Exit '),null,waitOptions);
   }catch(error){
    const state=await page.evaluate(()=>({pose:window.__city.P.pos.toArray(),active:window.__cityWanted.active,label:window.__traffic.loaners.label,prompt:document.getElementById('prompt').textContent,input:window.__curbNativeInput,status:document.getElementById('city-loaner-status')?.textContent,rows:window.__cityCurbCars?.rows}));
    console.error('ACTIVE_CURB_DIAGNOSTIC '+JSON.stringify({id,width,height,state,claims,replies,wire,observerPose:snapshot?.p?.find(r=>r[0]===self),observerLease:snapshot?.cv?.find(r=>r[0]===id),priorObserverLeases:observerHistory.filter(s=>s.cv?.some(r=>r[0]===id&&r[1]===self)).slice(-10)}));
    throw error;
   }
   const claimAt=wire.findIndex(m=>m.direction==='client'&&m.t==='cv'&&m.op==='claim-active');
   const prior=wire[claimAt-1];
   A.ok(prior?.direction==='client'&&prior.t==='p'&&prior.md==='w'&&!prior.cv&&wire[claimAt].at-prior.at<500,
    'actual immediate same-socket on-foot presence immediately before one-action claim');
   A.ok(nearCityVehicle({x:prior.x,y:prior.y,z:prior.z},bay),'fresh ordinary walking pose matches exact curb');
   const previous=wire.slice(0,claimAt-1).reverse().find(m=>m.direction==='client'&&m.t==='p');
   const refreshedAge=wire[claimAt].at-prior.at,ordinaryAge=previous?wire[claimAt].at-previous.at:null;
   if(width===568)A.ok(ordinaryAge>=1800,'ordinary heartbeat was stale before the actual claim refresh');
   console.log('Active claim presence timing',JSON.stringify({id,width,height,refreshedAge,ordinaryAge,prior:[prior.x,prior.y,prior.z]}));
   const input=await page.evaluate(()=>window.__curbNativeInput);
   A.ok(input?.trusted&&input.label.startsWith('Take '),JSON.stringify(input));
   A.deepEqual(claims,[{t:'cv',op:'claim-active',id}],'one native action sends exactly one active-only claim');
   A.ok(replies.some(m=>m.op==='granted'&&m.id===id),'real lease granted');
   await until(()=>snapshot?.cv.some(r=>r[0]===id&&r[1]===self),'observer did not see exact same claimed ID');
   A.ok(!snapshot.wanted.some(r=>r[0]===observerId),'passive observer stays outside combat');
   A.equal(wanted.filter(m=>m.id===self&&m.why==='theft').length,0,'the prior pursuit is not restarted');
   const row=snapshot.wanted.find(r=>r[0]===self);
   A.equal(row[3],initial.until,'existing pursuit deadline is unchanged');
   const seated=await pose(),leased=snapshot.cv.find(r=>r[0]===id);
   A.ok(Math.hypot(seated[0]-bay.x,seated[2]-bay.z)<.25,'seat handoff arrives only at the adjacent car');
   await use();
   await page.waitForFunction(()=>!window.__traffic.loaners.active&&window.__cityWanted.active,null,waitOptions);
   await until(()=>snapshot?.cv.some(r=>r[0]===id&&r[1]===0),'observer sees same lease release');
   const exited=await pose();
   A.ok(Math.hypot(exited[0]-bay.x,exited[2]-bay.z)<4,'exit stays beside the same car');
   A.deepEqual(claims,[{t:'cv',op:'claim-active',id},{t:'cv',op:'release',id}]);
   A.ok(!faults.length,faults.join('\n'));
   console.log(JSON.stringify({touch,width,height,id,input,claims,observerId,actor:self,lease:leased,initialUntil:initial.until,currentUntil:row[3],entered,seated,exited}));
  }finally{await context.close();}
 }
}finally{observer.close();await browser.close();}
