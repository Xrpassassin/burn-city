import A from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { CITY_CURB_FLEET, nearCityVehicle } from '../client/js/city-curb-fleet.mjs';

const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const qs='?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city=xrpl&traffic=1&traffictest&debug=1';
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});

async function enter(touch){
 const ctx=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base)return r.abort();
  if(touch&&u.pathname.endsWith('/casual-m-b.gltf')&&u.searchParams.get('gait')==='4')
    await new Promise(resolve=>setTimeout(resolve,2600));
  return r.continue();
 });
 const p=await ctx.newPage(), messages=[];
 p.on('websocket',s=>{
  for(const [direction,event] of [['client','framesent'],['server','framereceived']]) s.on(event,({payload})=>{
   try{const m=JSON.parse(payload);if(m.t==='cv'||m.t==='wanted')messages.push([direction,m]);if(messages.length>16)messages.shift();}catch{}
  });
 });
 p.curbMessages=messages;
 p.on('pageerror',e=>console.error(e));
 await p.goto(base+'/'+qs+'&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
 try{await p.waitForFunction(()=>window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on),null,{timeout:90000});}catch(e){console.log(await p.evaluate(()=>({city:window.__cityScene,ready:window.__ready,curb:window.__cityCurbCars,error:window.__traffic?.error,traffic:window.__traffic?.ready,sock:window.__cityNet?.ws?.readyState})));throw e;}

 return p;
}
async function approach(p,id){
 return p.evaluate(id=>{
  const c=window.__city,q=window.__traffic.loaners.cars.find(c=>c.publicId===id);
  c.P.pos.set(q.x+Math.cos(q.yaw)*2.15,0,q.z-Math.sin(q.yaw)*2.15);
  c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
  window.__carFrames=[];
  window.__preRender.push(()=>{
   const pose=c.S.getObjectByName('NPC vehicle handoff');
   if(pose?.visible&&window.__carFrames.length<320)
    window.__carFrames.push([pose.children[1].rotation.y,pose.children[0].position.x]);
  });
  return [q.x,q.z];
 },id);
}
const use=async(p,touch)=>touch?p.locator('#tUse').tap():p.keyboard.press('e');
const waitOptions={timeout:30000};
async function eventually(f,msg) {
 for(let i=0;i<180;i++){if(f())return;await new Promise(r=>setTimeout(r,100));}
 A.fail(msg);
}
let observer, snapshot, watching;
async function confirmedApproach(p,id){
 const self=await p.evaluate(()=>window.__cityCurbCars.self);
 const bay=CITY_CURB_FLEET.find(b=>b.id===id);
 try{
  await eventually(()=>snapshot?.p?.some(r=>r[0]===self&&r[9]==='w'&&nearCityVehicle({x:r[3],y:r[4],z:r[5]},bay)),
    'server did not receive the walking approach for '+id);
 }catch(e){console.error({id,self,room:snapshot?.room,pose:snapshot?.p?.find(r=>r[0]===self)});throw e;}
}
async function seat(p,id,touch){
 try{
  await use(p,touch);
  await p.waitForFunction(()=>window.__cityWanted.active&&window.__traffic.loaners.label?.startsWith('Exit '),null,waitOptions);
 }catch(e){
  const state=await p.evaluate(id=>({prompt:document.getElementById('prompt').textContent,
    status:document.getElementById('city-loaner-status')?.textContent,
    pose:window.__city.P.pos.toArray(),active:window.__cityWanted.active,
    car:window.__cityCurbCars?.rows.find(r=>r[0]===id)}),id);
  console.error({id,touch,state,wire:p.curbMessages});throw e;
 }
}
try{
 observer=new WebSocket(base.replace(/^http/,'ws')+'/?mode=city');
 observer.on('message',e=>{
  const m=JSON.parse(e.toString());if(m.t==='s')snapshot=m;if(m.t==='w')watching=m.id;
 });
 await eventually(()=>watching,'passive observer did not connect');
 const desk=await enter(false);
 const id='curb-21', start=await approach(desk,id);
 await desk.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take '),null,waitOptions);
 await confirmedApproach(desk,id);
 await use(desk,false);
 await desk.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,waitOptions);
 A.equal(await desk.evaluate(()=>window.__cityWanted.active),false,'confirmation does not silently start mode');
 await seat(desk,id,false);
 const poses=await desk.evaluate(()=>window.__carFrames);
 A.ok(poses.some(([angle,x])=>Math.abs(angle)>.7&&x>1.8),'the driver visibly exits through an open door');
 await eventually(()=>snapshot?.cv?.some(r=>r[0]===id&&r[1]!==0),'passive observer did not see the lease');
 A.ok(!snapshot.wanted.some(r=>r[0]===watching),'passive observer must remain outside combat');
 await desk.keyboard.down('w');
 try{
  await eventually(()=>snapshot?.cv?.some(r=>r[0]===id&&Math.hypot(r[2]-start[0],r[3]-start[1])>.5),'observer did not see the same car move');
 }finally{await desk.keyboard.up('w');}
 await desk.context().close();
 console.log('Desktop animated seat and real passive-observer sync passed');
 const phone=await enter(true);
 await approach(phone,'curb-27');
 await phone.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Driver animation loading'),null,waitOptions);
 A.equal(await phone.evaluate(()=>window.__cityWanted.active),false,'loading a driver does not make a player wanted');
 await phone.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take '),null,waitOptions);
 await confirmedApproach(phone,'curb-27');
 // Reproduce a stale room pose without freezing Chromium or its touch input.
 // Let the real tap/claim handler send normally, but pause the periodic pose
 // heartbeat long enough to exceed the server's 1.8 s freshness gate.
 await phone.evaluate(()=>{
  const socket=window.__cityNet.ws, transmit=socket.send, send=window.__citySend;
  let claiming=false;
  window.__citySend=function(message){
   claiming=message.t==='cv'&&message.op==='claim';
   try{return send(message);}finally{
    if(claiming){socket.send=transmit;window.__citySend=send;}
    claiming=false;
   }
  };
  socket.send=function(data){
   if(!claiming&&JSON.parse(data).t==='p')return;
   return transmit.call(this,data);
  };
 });
 await new Promise(resolve=>setTimeout(resolve,1950));
 await use(phone,true);
 await phone.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,waitOptions);
 await seat(phone,'curb-27',true);
 console.log('Phone touch confirmation and separate outer district seat passed');
}finally{observer?.close();await b.close();}
