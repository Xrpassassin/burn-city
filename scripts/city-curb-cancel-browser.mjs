import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { CITY_CURB_FLEET, nearCityVehicle } from '../client/js/city-curb-fleet.mjs';

const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const shots=process.env.SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const flags={q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',mode:'explore',city:'xrpl',traffic:'1',traffictest:'1',debug:'1'};
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let observer,snapshot,watcher;
async function until(fn,label,timeout=45000){
 const deadline=Date.now()+timeout;
 while(Date.now()<deadline){const value=fn();if(value)return value;await delay(40);}
 assert.fail(label);
}
const distance=(a,b)=>Math.hypot(a[0]-b.x,a[2]-b.z);
async function cancelDuringHandoff({id,touch,threshold,late=false,beforeGrant=false,denied=false}){
 const bay=CITY_CURB_FLEET.find(b=>b.id===id);
 assert.ok(bay?.occupied);
 const start={x:bay.x+Math.cos(bay.yaw)*2.15,y:0,z:bay.z-Math.sin(bay.yaw)*2.15};
 const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 let held=[],holding=false,actualLeave=null,heldGrant=null,holdTimer=null,claimTimer=null,delayingClaim=false,socketRef;
 const clear=()=>{clearTimeout(holdTimer);holding=false;for(const msg of held)socketRef.send(msg);held=[];};
 try{
  await ctx.routeWebSocket('**/*', socket=>{
   const url=new URL(socket.url());
   if(url.origin!==base.replace(/^http/, 'ws'))return socket.close();
   if(url.searchParams.get('mode')!=='city'){socket.connectToServer();return;}
   socketRef=socket;const server=socket.connectToServer();
   socket.onMessage(message=>{
    const m=JSON.parse(String(message));
    // Deliver a real claim after the server's walking pose goes stale, without
    // inventing a denial or changing the server's freshness policy.
    if(denied&&m.t==='cv'&&m.op==='claim'){
     delayingClaim=true;claimTimer=setTimeout(()=>{server.send(message);delayingClaim=false;},2000);return;
    }
    if(delayingClaim&&m.t==='p')return;
    if(late&&m.t==='wanted'&&m.op==='leave'){
     holding=true;holdTimer=setTimeout(clear,2800);
    }
    server.send(message);
   });
   server.onMessage(message=>{
    const m=JSON.parse(String(message));
    if(beforeGrant&&m.t==='cv'&&m.op==='granted'){
     // Real lease granted, but keep receipt in transit while the user acts.
     heldGrant=m;holding=true;holdTimer=setTimeout(clear,2900);
    }
    if(holding){
     if(m.t==='wanted'&&!m.active&&m.why==='leave'){
      actualLeave=m;
      // For pre-grant case, deliberately drop just the authoritative event
      // and deliver the genuine following snapshots to exercise recovery.
      if(beforeGrant){clear();return;}
     }
     held.push(message);
    }else socket.send(message);
   });
  });
  await ctx.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.origin!==base)return r.abort();
   if(url.pathname.endsWith('/city-seat-scene.mjs')){
    const response=await r.fetch();
    const source=await response.text();
    assert.ok(source.includes('began:performance.now()')&&source.includes('const now=performance.now()'));
    return r.fulfill({response,body:source.replace('began:performance.now()','began:window.__testSeatBegin()').replace('const now=performance.now()','const now=window.__testSeatStep()')});
   }
   return r.continue();
  });
  const p=await ctx.newPage(),wire=[],errors=[];
  // Preserve a real intermediate pose under the software renderer, only
  // controlling the two presentation-clock calls in city-seat-scene.
  // Never alter the server clock, lease time, network frames or input.
  await p.addInitScript(late=>{
   let released=false,began=null;
   // Playwright's wire instrumentation can see upstream frames that the
   // transport proxy withholds. Observe the actual page's message events
   // separately to establish which receipts the app could process.
   window.__testDelivered=[];
   const Socket=window.WebSocket;
   window.WebSocket=class extends Socket{
    constructor(...args){
     super(...args);
     this.addEventListener('message',event=>{
      try{const m=JSON.parse(event.data);if(m.t==='wanted'||m.t==='cv')window.__testDelivered.push(m);}catch{}
     });
    }
   };
   if(late)addEventListener('click',e=>{if(e.target?.closest('button')?.textContent==='Stand down')released=true;},true);
   window.__testSeatBegin=()=>began=performance.now();
   window.__testSeatStep=()=>released?performance.now():Math.min(performance.now(),began+1000);
  },late);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('websocket',s=>{
   for(const [direction,event] of [['client','framesent'],['server','framereceived']])s.on(event,({payload})=>{
    try{const m=JSON.parse(payload);if(m.t==='wanted'||m.t==='cv')wire.push({direction,...m});}catch{}
   });
  });
  await p.goto(base+'/?'+new URLSearchParams({...flags,citysrv:base,pos:start.x+','+start.z+',0'}),{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__cityCurbCars?.enabled&&window.__city?.P?.onGround&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on),null,{timeout:120000});
  await p.waitForFunction(id=>{
   const scene=window.__city.S.getObjectByName('NPC vehicle handoff'),q=window.__traffic.loaners.cars.find(c=>c.publicId===id);
   return q&&Math.hypot(window.__city.P.pos.x-q.x,window.__city.P.pos.z-q.z)<3.2&&scene?.visible&&document.getElementById('prompt').textContent.includes('Take ');
  },id,{timeout:60000});
  const self=await p.evaluate(()=>window.__cityCurbCars.self);
  await until(()=>snapshot?.p?.find(r=>r[0]===self&&r[9]==='w'&&nearCityVehicle({x:r[3],y:r[4],z:r[5]},bay)),'server did not receive curb approach');
  const before=await p.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(distance(before,start)<.2,'starts beside car instead of inside');
  if(shots)await p.screenshot({path:shots+'/'+(touch?'phone':'desktop')+'-before.png'});
  const use=async()=>{if(!touch)return p.keyboard.press('e');
   const {x,y}=await p.locator('#tUse').evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
   return p.touchscreen.tap(x,y);
  };
  await use();
  await p.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,{timeout:20000});
  assert.equal(await p.evaluate(()=>window.__cityWanted.active),false);
  await use();
  if(denied){
   await until(()=>wire.find(m=>m.direction==='server'&&m.t==='cv'&&m.op==='denied'),'server did not deny delayed claim');
   await p.waitForFunction(()=>!window.__traffic.loaners.active&&!window.__cityWanted.active&&window.__city.avatar.visible,null,{timeout:15000});
   const after=await p.evaluate(()=>window.__city.P.pos.toArray());
   await delay(1300);
   const peer=await until(()=>snapshot?.p?.find(r=>r[0]===self&&!snapshot.wanted.some(w=>w[0]===self)&&snapshot.cv.every(v=>v[1]!==self)),'observer did not see passive denied player');
   assert.ok(distance(after,start)<.15&&distance([peer[3],peer[4],peer[5]],start)<.15,'denied player remains on curb');
   assert.equal(wire.some(m=>m.direction==='client'&&m.t==='cv'&&m.op==='release'),false,'denied lease is not released');
   assert.equal(wire.some(m=>m.direction==='server'&&m.t==='wanted'&&m.active),false,'denied lease never enters wanted');
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({touch,id,denied,before,after,peer:[peer[3],peer[4],peer[5]],errors,wire}));
   return;
  }
  const claim=await until(()=>wire.find(m=>m.direction==='server'&&m.t==='wanted'&&m.id===self&&m.active&&m.why==='theft'),'theft event absent');
  assert.ok(distance(before,claim.pos)<.15,'wanted starts at original curb');
  // Wait for an actual visual displacement in the occupied-seat animation.
  // Sample the visible control and hit it with native input, without the
  // locator stability wait that can consume the remaining animation frames.
  if(beforeGrant)await until(()=>heldGrant,'server did not grant the real lease');
  const mark=await p.waitForFunction(({before,threshold,beforeGrant})=>{
   const c=window.__city,loaner=window.__traffic.loaners,scene=c.S.getObjectByName('NPC vehicle handoff');
   const move=Math.hypot(c.P.pos.x-before[0],c.P.pos.z-before[2]);
   if(beforeGrant){if(!loaner.label?.startsWith('Waiting for the driver')||move>.15)return false;}
   else if(!scene?.visible||!loaner.label?.startsWith('Taking the driver')||!c.avatar.visible||move<threshold)return false;
   const btn=[...document.querySelectorAll('.bc-wanted-panel button')].find(b=>b.textContent==='Stand down');
   if(!btn||btn.hidden)return false;
   const r=btn.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
   if(r.width<10||!btn.contains(document.elementFromPoint(x,y)))return false;
   return {x,y,move,p:c.P.pos.toArray(),yaw:c.avatar.rotation.y};
  },{before,threshold,beforeGrant},{timeout:15000});
  const mid=await mark.jsonValue();
  if(touch)await p.touchscreen.tap(mid.x,mid.y);else await p.mouse.click(mid.x,mid.y);
  if(late||beforeGrant)await until(()=>actualLeave,'real server did not acknowledge held leave');
  const leave=beforeGrant?actualLeave:await until(()=>wire.find(m=>m.direction==='server'&&m.t==='wanted'&&m.id===self&&!m.active&&m.why==='leave'),'no authoritative leave',15000);
  assert.ok(distance(before,leave.pos)<.15,'server confirms original curb, not car seat');
  await p.waitForFunction(()=>!window.__cityWanted.active&&!window.__traffic.loaners.active&&!window.__city.S.getObjectByName('NPC vehicle handoff')?.visible&&window.__city.avatar.visible,null,{timeout:15000});
  const after=await p.evaluate(()=>window.__city.P.pos.toArray());
  if(beforeGrant)assert.equal(await p.evaluate(()=>window.__testDelivered.some(m=>m.t==='wanted'&&!m.active&&m.why==='leave')),false,'must recover from snapshot without event');
  if(shots)await p.screenshot({path:shots+'/'+(touch?'phone':'desktop')+'-after.png'});
  await delay(1300);
  const settled=await p.evaluate(()=>window.__city.P.pos.toArray());
  const peer=await until(()=>snapshot?.p?.find(r=>r[0]===self&&!snapshot.wanted.some(w=>w[0]===self)&&snapshot.cv.every(v=>v[1]!==self)),'observer did not see passive released player');
  assert.ok(!snapshot.wanted.some(w=>w[0]===watcher),'observer stays passive');
  console.log(JSON.stringify({touch,id,late,beforeGrant,threshold,before,mid,claim:claim.pos,leave:leave.pos,after,settled,peer:[peer[3],peer[4],peer[5]],errors,wire}));
  assert.deepEqual(errors,[]);
  assert.equal(wire.filter(m=>m.direction==='client'&&m.t==='cv'&&m.op==='release').length,0,'authoritative cancellation must not release again');
  assert.ok(distance(after,leave.pos)<.15,'client must restore authoritative curb immediately');
  assert.ok(distance(settled,leave.pos)<.15,'client must remain on authoritative curb after ordinary updates');
  assert.ok(distance([peer[3],peer[4],peer[5]],leave.pos)<.15,'observer remains at same curb after heartbeat');
 }finally{clearTimeout(holdTimer);clearTimeout(claimTimer);held=[];await ctx.close();}
}
try{
 observer=new WebSocket(base.replace(/^http/,'ws')+'/?mode=city');
 observer.on('message',raw=>{const m=JSON.parse(raw.toString());if(m.t==='s')snapshot=m;if(m.t==='w')watcher=m.id;});
 await until(()=>watcher,'passive observer not connected');
 const cases=[{id:'curb-21',touch:false,threshold:.35,late:true},{id:'curb-27',touch:true,threshold:.6,late:true},{id:'curb-23',touch:false,threshold:0,beforeGrant:true},{id:'curb-24',touch:false,threshold:0,denied:true}];
 let failed=0;
 const selected=cases.filter(c=>!process.env.CURB_CASE||c.id===process.env.CURB_CASE);
 assert.ok(selected.length,'unknown curb case');
 for(const test of selected){
  try{await cancelDuringHandoff(test);}catch(e){failed++;console.error(test,e);}
 }
 assert.equal(failed,0,'all native cancellation paths passed');
}finally{observer?.close();await browser.close();}
