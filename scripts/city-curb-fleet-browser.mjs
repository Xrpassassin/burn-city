import A from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {checkVehicleHud} from './traffic-art/vehicle-hud-check.mjs';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { CITY_CURB_FLEET, nearCityVehicle } from '../client/js/city-curb-fleet.mjs';
import { seatDriverCabin } from '../client/js/city-seat-handoff.mjs';

const base=process.env.CITY_URL||'http://127.0.0.1:8382',shots=process.env.CURB_STEP_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
// traffictest provides the vehicle fixtures. Global debug also forces synchronous
// shader-status queries on the software renderer during the moving lease.
// Exercise the production renderer at the original viewports and real inputs.
const qs='?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city=xrpl&traffic=1&traffictest';
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});

// The test often runs under a slow software renderer. Record the actual wire
// ordering, not additional polling/assertions, and print only on failure.
const boot=performance.now(), timeline=[], transitions=[], pages=[];
let phase='observer connect';
// Hold the phone's actual driver GLTF until its loading prompt is observed.
// A fixed request delay can expire during the variable boot/approach rendering,
// skipping the transient UI this test is specifically intended to exercise.
let releasePhoneDriver,phoneDriverHeld=0;
const phoneDriverGate=new Promise(resolve=>{releasePhoneDriver=resolve;});
const at=()=>Math.round(performance.now()-boot);
const record=(source,event,detail={})=>{
 const row={ms:at(),phase,source,event,...detail};
 timeline.push(row);
 if(timeline.length>180)timeline.shift();
 if(event!=='pose'&&event!=='snapshot'){transitions.push(row);if(transitions.length>64)transitions.shift();}
};
const lastRoster=new Map(), lastPose=new Map();
const wire=(source,m)=>{
 if(m.t==='p'){
  const pose={x:m.x,y:m.y,z:m.z,md:m.md,cv:m.cv,b:m.b,j:m.j,ship:!!m.sh,layoutV:m.layoutV};
  lastPose.set(source,{ms:at(),...pose});record(source,'pose',pose);
 }
 if(m.t==='w')record(source,'welcome',{id:m.id,room:m.room,layoutV:m.fightLayout?.v});
 if(m.t==='cv'||m.t==='wanted')record(source,m.t,{op:m.op,id:m.id,active:m.active,why:m.why,pose:m.pose??m.pos,
  priorPose:lastPose.get(source.split(':')[0]+':client')});
 if(m.t==='s'){
  const roster={room:m.room,n:m.n,cv:m.cv?.map(r=>[r[0],r[1]]),wanted:m.wanted?.map(r=>r[0])};
  const signature=JSON.stringify(roster);
  if(lastRoster.get(source)!==signature){lastRoster.set(source,signature);record(source,'roster-transition',roster);}
  record(source,'snapshot',{room:m.room,n:m.n,p:m.p?.map(r=>[r[0],r[3],r[4],r[5],r[9]]),cv:m.cv,wanted:m.wanted});
 }
};
async function enter(touch){
 const ctx=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await ctx.routeWebSocket(url => url.origin !== base.replace(/^http/, 'ws'), socket => socket.close());
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base)return r.abort();
  if(touch&&u.pathname.endsWith('/casual-m-b.gltf')&&u.searchParams.get('gait')==='4'){
   phoneDriverHeld++;
   record('phone','driver-asset-held',{path:u.pathname});
   await phoneDriverGate;
   record('phone','driver-asset-released',{path:u.pathname});
  }
  return r.continue();
 });
 const p=await ctx.newPage(), messages=[];
 const name=touch?'phone':'desktop';pages.push([name,p]);
 await p.addInitScript(()=>{
  const events=[],start=performance.now();
  const add=(event,detail)=>{events.push({ms:Math.round(performance.now()-start),event,...detail});if(events.length>64)events.shift();};
  window.__curbTestEvents=events;
  for(const type of ['keydown','keyup','pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','click']){
   window.addEventListener(type,e=>add(type,{key:e.key,pointer:e.pointerType,target:e.target?.id||e.target?.tagName,
    trusted:e.isTrusted,x:e.clientX,y:e.clientY}),{capture:true,passive:true});
  }
  document.addEventListener('visibilitychange',()=>add('visibility',{hidden:document.hidden}));
  window.addEventListener('blur',()=>add('blur',{}));
  window.addEventListener('focus',()=>add('focus',{}));
 });

 p.on('websocket',s=>{
  record(name,'socket-open',{url:s.url()});
  s.on('close',()=>record(name,'socket-close'));
  for(const [direction,event] of [['client','framesent'],['server','framereceived']]) s.on(event,({payload})=>{
   try{const m=JSON.parse(payload);wire(name+':'+direction,m);if(m.t==='cv'||m.t==='wanted')messages.push([direction,m]);if(messages.length>16)messages.shift();}catch{}
  });
 });
 p.curbMessages=messages;
 p.on('pageerror',e=>console.error(e));
 await p.goto(base+'/'+qs+'&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
 try{await p.waitForFunction(()=>window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on),null,{timeout:90000});}catch(e){console.log(await p.evaluate(()=>({city:window.__cityScene,ready:window.__ready,curb:window.__cityCurbCars,error:window.__traffic?.error,traffic:window.__traffic?.ready,sock:window.__cityNet?.ws?.readyState})));throw e;}

 return p;
}
async function approach(p,id){
 return p.evaluate(async ({id,capture})=>{
  const THREE=await import('three');
  const c=window.__city,q=window.__traffic.loaners.cars.find(c=>c.publicId===id);
  c.P.pos.set(q.x+Math.cos(q.yaw)*2.15,0,q.z-Math.sin(q.yaw)*2.15);
  c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
  window.__carFrames=[];window.__carFrameTiming=null;window.__carGeometry={idle:null,step:null};
  window.__preRender.push(()=>{
   const pose=c.S.getObjectByName('NPC vehicle handoff');
   if(pose?.visible&&Math.hypot(pose.position.x-q.x,pose.position.z-q.z)<.1&&window.__carFrames.length<320){
    const now=performance.now(),timing=window.__carFrameTiming??={first:now,last:now,maxGap:0};
    timing.maxGap=Math.max(timing.maxGap,now-timing.last);timing.last=now;
    window.__carFrames.push([pose.children[1].rotation.y,pose.children[0].position.x]);
    // Sample the actual skinned mesh at idle and one existing open-door
    // beat. No synthetic actor or per-frame CPU skin scan.
    const [driver,door]=pose.children,g=window.__carGeometry;
    const key=!door.visible&&driver.position.x<.6?'idle':door.visible&&Math.abs(door.rotation.y)>.7&&driver.position.x>2?'step':null;
    if(key&&!g[key]){
     const mesh=driver.getObjectByProperty('isSkinnedMesh',true);
     if(mesh?.geometry.index){
      pose.updateMatrixWorld(true);mesh.skeleton.update();
      const box=new THREE.Box3().makeEmpty(),v=new THREE.Vector3(),p=mesh.geometry.attributes.position;
      for(const i of new Set(mesh.geometry.index.array)){mesh.applyBoneTransform(i,v.fromBufferAttribute(p,i));mesh.localToWorld(v);pose.worldToLocal(v);box.expandByPoint(v);}
      const rig={};mesh.skeleton.bones.filter(b=>/^(thigh|shin|foot|upperarm|forearm)[LR]$/.test(b.name)).forEach(b=>rig[b.name]=b.quaternion.toArray());
      g[key]={bounds:[box.min.toArray(),box.max.toArray()],driver:driver.position.toArray(),door:door.visible,angle:door.rotation.y,walker:pose.worldToLocal(c.P.pos.clone()).toArray(),rig};
      if(key==='step'){
       const data=g[key],after=mesh.onAfterRender;
       mesh.onAfterRender=function(...args){after?.apply(this,args);data.drawn=true;mesh.onAfterRender=after};
       if(capture)queueMicrotask(()=>{
        window.__curbStepShot=createImageBitmap(c.R.domElement).then(bitmap=>{
         const frame=document.createElement('canvas');frame.width=bitmap.width;frame.height=bitmap.height;
         frame.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
         const mini=document.createElement('canvas');mini.width=mini.height=32;const dc=mini.getContext('2d',{willReadFrequently:true});dc.drawImage(frame,0,0,32,32);
         const px=dc.getImageData(0,0,32,32).data,colors=new Set();for(let i=0;i<px.length;i+=4)if(px[i+3])colors.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));
         data.gpuColors=colors.size;
         return frame.toDataURL('image/png');
        }).catch(e=>{data.captureError=String(e);return null});
       });
      }

     }
    }
   }
  });
  return [q.x,q.z];
 },{id,capture:!!shots});
}
const use=async(p,touch)=>touch?p.locator('#tUse').tap():p.keyboard.press('e');
const waitOptions={timeout:30000};
async function eventually(f,msg) {
 for(let i=0;i<180;i++){if(f())return;await new Promise(r=>setTimeout(r,100));}
 A.fail(msg);
}

async function verifyParkedDriver(p,id){
 const type=CITY_CURB_FLEET.find(v=>v.id===id).type,[x,y,z,roof,side,floor]=seatDriverCabin(type);
 const data=await p.waitForFunction(()=>window.__carGeometry?.idle||false,null,waitOptions).then(h=>h.jsonValue());
 A.equal(data.door,false,'no decorative door while parked');
 A.ok(data.bounds[1][1]<roof&&data.bounds[0][1]>=floor&&data.bounds[1][0]<=side,'actual seated mesh below roof and above cabin floor: '+JSON.stringify(data));
 A.ok(data.driver.every((v,i)=>Math.abs(v-[x,y,z][i])<.001));
 A.equal(Object.keys(data.rig).length,10,'actual sanitized limb names loaded');
 return data;
}
async function verifyExitedDriver(p,id,idle){
 const data=await p.evaluate(()=>window.__carGeometry.step);
 A.ok(data?.door&&Math.abs(data.angle)>.7&&data.driver[0]>1.8,'actual open-door step');
 A.ok(data.bounds[0][1]>=-.015,'no visible feet through roadway: '+JSON.stringify(data));
 A.ok(Math.hypot(data.driver[0]-data.walker[0],data.driver[2]-data.walker[2])>.55,'driver visibly separates from approaching player');
 A.ok(data.rig.thighL.some((v,i)=>Math.abs(v-idle.rig.thighL[i])>.05),'leg pose changes through actual step');
 console.log('Actual seated and step-out skinned geometry '+id,JSON.stringify({idle,step:data}));
 // Compare each live joint against its own original seated quaternion.
 // A symmetric fold alone produces equal left/right deltas even if the
 // authored rest orientations differ. The real visible step must now show
 // distinct lead/trailing thighs, while the existing body checks stay exact.
 const angle=(a,b)=>2*Math.atan2(a[3]*b[0]-a[0]*b[3]-a[1]*b[2]+a[2]*b[1],a[3]*b[3]+a[0]*b[0]+a[1]*b[1]+a[2]*b[2]);
 const thighDifference=Math.abs(angle(idle.rig.thighL,data.rig.thighL)-angle(idle.rig.thighR,data.rig.thighR));
 A.ok(data.drawn&&thighDifference>.08&&thighDifference<.56,'actual renderer shows bounded asymmetric lead/trailing step: '+JSON.stringify({drawn:data.drawn,thighDifference}));
 if(shots){
  const captured=await p.evaluate(async()=>({png:await window.__curbStepShot,gpuColors:window.__carGeometry.step.gpuColors}));
  A.ok(captured.png&&captured.gpuColors>8,'actual drawn step reference frame');
  await writeFile(shots+'/'+id+'-step.png',Buffer.from(captured.png.split(',')[1],'base64'));
 }
 console.log('Actual curb step articulation '+id,JSON.stringify({thighDifference,drawn:data.drawn}));

}
let observer, snapshot, watching;
async function confirmedApproach(p,id){
 phase='confirm walking approach '+id;
 const self=await p.evaluate(()=>window.__cityCurbCars.self);
 const bay=CITY_CURB_FLEET.find(b=>b.id===id);
 try{
  await eventually(()=>snapshot?.p?.some(r=>r[0]===self&&r[9]==='w'&&nearCityVehicle({x:r[3],y:r[4],z:r[5]},bay)),
    'server did not receive the walking approach for '+id);
 }catch(e){console.error({id,self,room:snapshot?.room,pose:snapshot?.p?.find(r=>r[0]===self)});throw e;}
}
async function seat(p,id,touch,nativeUse=()=>use(p,touch)){
 phase='seat '+id;
 try{
  await nativeUse();
  await p.waitForFunction(()=>window.__cityWanted.active&&window.__traffic.loaners.label?.startsWith('Exit '),null,waitOptions);
 }catch(e){
  console.error({id,touch,wire:p.curbMessages});throw e;
 }
}
try{
 observer=new WebSocket(base.replace(/^http/,'ws')+'/?mode=city');
 observer.on('close',()=>record('observer','socket-close'));
 observer.on('message',e=>{
  const m=JSON.parse(e.toString());wire('observer',m);if(m.t==='s')snapshot=m;if(m.t==='w')watching=m.id;
 });
 await eventually(()=>watching,'passive observer did not connect');
 phase='desktop loading';
 const desk=await enter(false);
 const id='curb-21', start=await approach(desk,id);
 await desk.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take '),null,waitOptions);
 const parkedDesktop=await verifyParkedDriver(desk,id);
 await confirmedApproach(desk,id);
 phase='desktop initial confirmation';
 await use(desk,false);
 await desk.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,waitOptions);
 A.equal(await desk.evaluate(()=>window.__cityWanted.active),false,'confirmation does not silently start mode');
 await seat(desk,id,false);
 console.log('Public desktop HUD',await checkVehicleHud(desk));
 phase='desktop handoff frames';
 const poses=await desk.evaluate(()=>window.__carFrames);
 A.ok(poses.some(([angle,x])=>Math.abs(angle)>.7&&x>1.8),'the driver visibly exits through an open door');
 await verifyExitedDriver(desk,id,parkedDesktop);
 phase='desktop passive lease';
 await eventually(()=>snapshot?.cv?.some(r=>r[0]===id&&r[1]!==0),'passive observer did not see the lease');
 A.ok(!snapshot.wanted.some(r=>r[0]===watching),'passive observer must remain outside combat');
 phase='desktop driving';
 await desk.keyboard.down('w');
 try{
  await eventually(()=>snapshot?.cv?.some(r=>r[0]===id&&Math.hypot(r[2]-start[0],r[3]-start[1])>.5),'observer did not see the same car move');
 }finally{await desk.keyboard.up('w');}
 await desk.context().close();
 console.log('Desktop animated seat and real passive-observer sync passed');
 phase='phone animation loading';
 const phone=await enter(true);
 await approach(phone,'curb-27');
 await phone.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Driver animation loading'),null,waitOptions);
 A.equal(await phone.evaluate(()=>window.__cityWanted.active),false,'loading a driver does not make a player wanted');
 A.ok(phoneDriverHeld>0,'the actual phone driver asset is held while loading prompt is visible');
 record('phone','driver-loading-prompt-observed');
 releasePhoneDriver();
 await phone.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take '),null,waitOptions);
 console.log('Phone driver loading sequence',JSON.stringify(transitions.filter(r=>r.source==='phone'&&r.event.startsWith('driver-'))));
 const parkedPhone=await verifyParkedDriver(phone,'curb-27');
 await confirmedApproach(phone,'curb-27');
 // Reproduce a stale room pose without freezing Chromium or its touch input.
 // Let the real tap/claim handler send normally, but pause the periodic pose
 // heartbeat long enough to exceed the server's 1.8 s freshness gate.
 await phone.evaluate(()=>{
  const socket=window.__cityNet.ws, transmit=socket.send, send=window.__citySend;
  let claiming=false;
  window.__citySend=function(message){
   claiming=message.t==='cv'&&message.op==='claim';
   let submitted=false;
   try{submitted=send(message)===true;return submitted;}finally{
    // Keep the existing stale-pose gate throughout a locally unsent claim.
    if(claiming&&submitted){socket.send=transmit;window.__citySend=send;}
    claiming=false;
   }
  };
  socket.send=function(data){
   if(!claiming&&JSON.parse(data).t==='p')return;
   return transmit.call(this,data);
  };
 });
 phase='phone stale pose and confirmation';
 // Hosted failure proved two trusted taps 3959 ms apart, with renderer gaps
 // up to 2278 ms. Reproduce the actual pre-paint stall after the first native
 // handler, not a longer timeout or a synthetic confirm action.
 let receiptResolve;
 const visibleReceipt=new Promise(resolve=>{receiptResolve=resolve;});
 await phone.exposeBinding('__curbVisibleReceipt',(_,receipt)=>receiptResolve(receipt));
 await phone.evaluate(()=>{
  const use=document.getElementById('tUse'),prompt=document.getElementById('prompt');
  const probe=window.__curbConfirmTiming={first:null,shown:null,second:null};
  const observe=new MutationObserver(()=>{
   if(probe.first!==null&&probe.shown===null&&prompt.textContent.endsWith('Confirm take · enters INFAMOUS')&&
     prompt.getClientRects().length&&getComputedStyle(prompt).visibility==='visible'){
    probe.shown=performance.now();
    void window.__curbVisibleReceipt({first:probe.first,shown:probe.shown});
   }
  });
  observe.observe(prompt,{childList:true,subtree:true,characterData:true,attributes:true});
  use.addEventListener('touchstart',e=>{
   if(probe.first===null){
    probe.first=performance.now();probe.firstTrusted=e.isTrusted;
    const until=performance.now()+3400;
    while(performance.now()<until){} // one finite pre-paint slow-render fixture
   }else if(probe.second===null){probe.second=performance.now();probe.secondTrusted=e.isTrusted;observe.disconnect();}
  },{passive:true});
 });
 await new Promise(resolve=>setTimeout(resolve,1950));
 const tap=await phone.locator('#tUse').evaluate(el=>{
  const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
  return {x,y,hit:!!document.elementFromPoint(x,y)?.closest('#tUse')};
 });
 A.ok(tap.hit,'the actual USE control is tappable');
 await phone.touchscreen.tap(tap.x,tap.y);
 let receipt, receiptTimeout;
 try{
  receipt=await Promise.race([visibleReceipt,new Promise((_,reject)=>{receiptTimeout=setTimeout(()=>reject(Error('No visibly committed confirmation prompt')),30000);})]);
 }finally{clearTimeout(receiptTimeout);}
 // Schedule the real second tap from the observed first visible prompt,
 // without an extra rAF polling/actionability cycle that could itself consume
 // the entire 3.9s window under the slow software renderer.
 await new Promise(resolve=>setTimeout(resolve,Math.max(0,4050-(receipt.shown-receipt.first))));
 await seat(phone,'curb-27',true,()=>phone.touchscreen.tap(tap.x,tap.y));
 const timing=await phone.evaluate(()=>window.__curbConfirmTiming);
 A.ok(timing.firstTrusted&&timing.secondTrusted,'both are native trusted touches');
 A.ok(timing.shown-timing.first>=3300,'actual confirmation delayed by pre-paint render stall');
 A.ok(timing.second-timing.first>3900,'old initial-press deadline would have expired');
 A.ok(timing.second-timing.shown<3900,'second tap still within the same original visible window');
 console.log('Phone visible confirmation timing',JSON.stringify(timing));
 console.log('Public phone HUD',await checkVehicleHud(phone));
 await verifyExitedDriver(phone,'curb-27',parkedPhone);
 console.log('Phone touch confirmation and separate outer district seat passed');
}catch(error){
 const readState=(p)=>new Promise(resolve=>{
  const limit=setTimeout(()=>resolve({error:'diagnostic evaluation exceeded 3s'}),3000);
  p.evaluate(()=>({pageMs:Math.round(performance.now()),hidden:document.hidden,
   events:window.__curbTestEvents,self:window.__cityCurbCars?.self,room:window.__cityRoom,
   pose:window.__city?.P?.pos?.toArray(),active:window.__cityWanted?.active,
   loanerActive:window.__traffic?.loaners?.active,label:window.__traffic?.loaners?.label,
   confirmTiming:window.__curbConfirmTiming,prompt:document.getElementById('prompt')?.textContent,status:document.getElementById('city-loaner-status')?.textContent,
   rows:window.__cityCurbCars?.rows,frames:window.__carFrames?.length,frameTiming:window.__carFrameTiming,
   socket:window.__cityNet?.ws?.readyState})).then(value=>{clearTimeout(limit);resolve(value);},e=>{clearTimeout(limit);resolve({error:String(e)});});
 });
 const state=await Promise.all(pages.filter(([,p])=>!p.isClosed()).map(async([name,p])=>{
  return {name,...await readState(p)};
 }));
 console.error('CURB_FLEET_DIAGNOSTIC '+JSON.stringify({phase,ms:at(),watching,state,transitions,timeline}));
 throw error;
}finally{releasePhoneDriver();observer?.close();await b.close();}
