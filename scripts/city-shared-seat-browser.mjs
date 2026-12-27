// Actual native phone does one occupied curb handoff, desktop is a passive
// witness of the same grant. No substituted game message or visual actor.
import A from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {CITY_CURB_FLEET,nearCityVehicle} from '../client/js/city-curb-fleet.mjs';
const origin=process.argv[2]||'http://127.0.0.1:8382',shots=process.env.CITY_SEAT_SHOTS;
const bay=CITY_CURB_FLEET.find(b=>b.id==='curb-21'),id=bay.id;
const browsers=[];
const clients=[],wait={timeout:120000},delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function until(fn,ms=30000){const deadline=Date.now()+ms;while(Date.now()<deadline){const v=fn();if(v)return v;await delay(80)}A.fail('timed out awaiting real shared curb receipt')}
async function open(touch){
 // Each actual player has an independent browser and renderer process.
 // In the shared Chromium process a passive reconnect coincided with a
 // gap in the active phone's truthful pose delivery beyond the unchanged
 // server inactivity limit. Isolate the two actual renderers as on two
 // devices. Keep both real GPU scenes and the existing raster budgets; no synthetic packets, pause, lease or timeout override.
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});browsers.push(browser);
 const cssViewport=touch?{width:390,height:844}:{width:960,height:640};
 const rasterBudget=touch ? .65 : .5;
 const c=await browser.newContext({viewport:cssViewport,deviceScaleFactor:rasterBudget,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),rows=[],requests=[],replies=[],poses=[],events=[],errors=[],welcomes=[],timeline=[];
 const client={c,p,touch,rows,requests,replies,poses,events,errors,welcomes,timeline};clients.push(client);
 const note=(event,value)=>{timeline.push({at:performance.now(),event,...value});if(timeline.length>180)timeline.shift();};
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text())});
 p.on('websocket',s=>{
  if(new URL(s.url()).searchParams.get('mode')!=='city')return;
  s.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cv'){requests.push(m);note('client-cv',m)}if(m.t==='p'){poses.push(m);if(poses.length>60)poses.shift();note('client-p',{x:m.x,y:m.y,z:m.z,cv:m.cv})}}catch{}});
  s.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w'){welcomes.push(m);note('welcome',{id:m.id,row:m.cv?.find(r=>r[0]===id)||null})}if(m.t==='cv'){replies.push(m);note('server-cv',m)}if(m.t==='wanted')events.push(m);if(m.t==='s'){const row=m.cv?.find(r=>r[0]===id)||null;rows.push({at:performance.now(),row,wanted:m.wanted});note('snapshot',{row,wanted:m.wanted});}}catch{}});
 });
 const lateral=touch?2.15:5.4,along=touch?0:-1.6;
 const x=bay.x+Math.cos(bay.yaw)*lateral+Math.sin(bay.yaw)*along,z=bay.z-Math.sin(bay.yaw)*lateral+Math.cos(bay.yaw)*along;
 const pos=[x,z,Math.atan2(x-bay.x,z-bay.z)].join(',');
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos,q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',city:'xrpl',traffic:'1',traffictest:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.bringToFront();
 await p.waitForFunction(()=>window.__ready&&window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,wait);
 A.equal(welcomes.at(-1)?.room,'xrpl');
 const raster=await p.evaluate(()=>({css:[innerWidth,innerHeight],dpr:devicePixelRatio,canvas:[window.__city.R.domElement.width,window.__city.R.domElement.height]}));
 A.deepEqual(raster.css,[cssViewport.width,cssViewport.height]);A.ok(Math.abs(raster.dpr-rasterBudget)<.01&&raster.canvas.every(x=>x>0),'actual native viewport/raster '+JSON.stringify(raster));
 console.log(touch?'phone actor raster':'desktop passive raster',JSON.stringify(raster));
 return client;
}
async function arm(client){
 await client.p.evaluate(async bay=>{
  const THREE=await import('three'),city=window.__city;
  const audit=window.__seatAudit=[],initial=city.P.pos.toArray(),look=[city.input.yp.yaw,city.input.yp.pitch];
  window.__seatShots={};window.__seatInput=[];
  addEventListener('touchstart',e=>{if(e.target.closest?.('#tUse'))window.__seatInput.push({trusted:e.isTrusted,label:city.P.near?.label,at:performance.now(),lock:!!window.__exploreLock?.(),prompt:document.getElementById('prompt')?.textContent});},{capture:true,passive:true});
  const once=new Set();
  window.__preRender.push(()=>{
   const all=[];city.S.traverse(o=>{if(o.name==='NPC vehicle handoff'&&o.visible)all.push(o)});
   const g=all[0],car=window.__traffic.loaners.cars.find(v=>v.publicId===bay.id);
   if(!g||Math.hypot(g.position.x-bay.x,g.position.z-bay.z)>.05)return;
   const [driver,door]=g.children,mesh=driver.getObjectByProperty('isSkinnedMesh',true);
   if(!mesh)return;
   const phase=!door.visible&&driver.position.x<.6?'seated':door.visible&&Math.abs(door.rotation.y)>.7&&driver.position.x>1.8?'exit':!door.visible&&driver.position.x>1.8?'settled':null;
   if(!phase||once.has(phase))return;
   g.updateMatrixWorld(true);mesh.skeleton.update();
   const p=mesh.geometry.attributes.position,bounds=new THREE.Box3().makeEmpty(),v=new THREE.Vector3(),rig={};
   for(const i of new Set(mesh.geometry.index.array)){mesh.applyBoneTransform(i,v.fromBufferAttribute(p,i));mesh.localToWorld(v);g.worldToLocal(v);bounds.expandByPoint(v);}
   mesh.skeleton.bones.filter(b=>/^(thigh|shin|foot|upperarm|forearm)[LR]$/.test(b.name)).forEach(b=>rig[b.name]=b.quaternion.toArray());
   const projected=driver.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,.8,0)).project(city.C);
   const data={phase,count:all.length,rig,bounds:[bounds.min.toArray(),bounds.max.toArray()],driver:driver.position.toArray(),origin:g.position.toArray(),door:door.visible,angle:door.rotation.y,player:city.P.pos.toArray(),initial,look,lookNow:[city.input.yp.yaw,city.input.yp.pitch],active:window.__cityWanted.active,receipt:window.__traffic.loaners.sharedSeatVisual,car:[car.x,car.z],projected:projected.toArray(),drawn:false};
   // The callback is on the actual renderer's skinned mesh, not an invented
   // fixture. Capture the same compositor frame after its normal draw.
   const previous=mesh.onAfterRender;
   mesh.onAfterRender=function(...args){previous?.apply(this,args);data.drawn=true;mesh.onAfterRender=previous};
   once.add(phase);audit.push(data);
   if(phase==='exit')queueMicrotask(()=>{
    // Snapshot the actual composed frame now, but don't synchronously read
    // back either browser's GPU while the phone needs a live lease heartbeat.
    const source=city.R.domElement;
    window.__seatShots.exit=createImageBitmap(source).then(bitmap=>{
     const frame=document.createElement('canvas');frame.width=bitmap.width;frame.height=bitmap.height;
     const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
     const ctx=canvas.getContext('2d',{willReadFrequently:true});
     try {
      frame.getContext('2d').drawImage(bitmap,0,0);
      ctx.drawImage(bitmap,0,0,32,32);
      const px=ctx.getImageData(0,0,32,32).data,colors=new Set();
      for(let i=0;i<px.length;i+=4)if(px[i+3])colors.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));
      data.gpuColors=colors.size;
     } finally { bitmap.close(); }
     return new Promise(resolve=>frame.toBlob(blob=>{
      if(!blob)return resolve(null);
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(blob);
     },'image/png'));
    }).catch(error=>{data.captureError=String(error);return null});
   });
  });
 },bay);
}
async function saveExit(client,name,png){
 if(!shots)return;
 await mkdir(shots,{recursive:true});
 const data=png??await client.p.evaluate(()=>window.__seatShots.exit||null);
 A.ok(data,'real GPU exit frame captured');await writeFile(shots+'/'+name+'-exit.png',Buffer.from(data.split(',')[1],'base64'));
}
async function freshDrive(actor,self){
 return until(()=>{
  const now=performance.now(),s=actor.rows.at(-1),p=actor.poses.at(-1),w=s?.wanted?.find(r=>r[0]===self)?.[5];
  const sent=actor.timeline.findLast(e=>e.event==='client-p'&&Array.isArray(e.cv));
  // A fresh *ordinary* native drive heartbeat must have preceded the actual
  // authoritative snapshot, not just an older pose or another peer's tick.
  if(!s||!sent||now-s.at>=1800||now-sent.at>=1800||s.at<sent.at||
     s.row?.[1]!==self||s.row[5]!==1||s.row.length!==6||!p?.cv||!w||
     Math.hypot(w.x-bay.x,w.z-bay.z)>.15||Math.hypot(s.row[2]-sent.cv[0],s.row[3]-sent.cv[1])>.03)return false;
  return {rowAge:now-s.at,heartbeatAge:now-sent.at,receiptAfterHeartbeat:s.at-sent.at,row:s.row,drive:sent.cv,authoritative:w};
 },15000);
}
async function capture(client,name){if(!shots)return;await mkdir(shots,{recursive:true});const png=await client.p.evaluate(()=>window.__seatShots.exit||null);if(png)await writeFile(shots+'/'+name+'-exit.png',Buffer.from(png.split(',')[1],'base64'));await client.p.screenshot({path:shots+'/'+name+'-after.png'})}
async function use(p){
 const hit=await p.locator('#tUse').evaluate(el=>{const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,hit:!!document.elementFromPoint(x,y)?.closest('#tUse')}});
 A.ok(hit.hit,'real USE hit target');await p.touchscreen.tap(hit.x,hit.y);
}
try{
 const actor=await open(true),freeze=await actor.c.newCDPSession(actor.p);let witness;
 await freeze.send('Page.setWebLifecycleState',{state:'frozen'});try{witness=await open(false)}finally{await freeze.send('Page.setWebLifecycleState',{state:'active'});await freeze.detach()}
 A.equal(browsers.length,2);A.notEqual(actor.c.browser(),witness.c.browser(),'independent launched native browser processes');
 await actor.p.bringToFront();
 await Promise.all(clients.map(arm));
 const seated=await Promise.all(clients.map(v=>v.p.waitForFunction(()=>window.__seatAudit.some(s=>s.phase==='seated'&&s.drawn),null,wait)));
 A.equal(seated.length,2);
 await actor.p.waitForFunction(()=>window.__city.P.near?.label?.startsWith('Take ')&&document.getElementById('prompt').textContent.endsWith(window.__city.P.near.label),null,wait);
 const self=actor.welcomes.at(-1).id,other=witness.welcomes.at(-1).id;
 A.ok(await until(()=>actor.poses.some(p=>p.md==='w'&&nearCityVehicle(p,bay))));
 await use(actor.p);
 // Confirmation has a real short lifetime. Read the visible prompt AND
 // actual USE hit-point in the same rendered state, then send the trusted
 // native second touch directly (no extra renderer round trip).
 const confirmHit=await actor.p.waitForFunction(()=>{
  const label='Confirm take · enters INFAMOUS',prompt=document.getElementById('prompt'),el=document.getElementById('tUse');
  if(window.__cityWanted.active||window.__city.P.near?.label!==label||!prompt||!el||prompt.hidden||!prompt.getClientRects().length||getComputedStyle(prompt).visibility!=='visible'||!prompt.textContent.endsWith(label))return false;
  const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  return document.elementFromPoint(x,y)?.closest('#tUse')?{x,y,at:performance.now()}:false;
 },null,{timeout:30000}).then(h=>h.jsonValue());
 A.equal(actor.requests.length,0);
 await actor.p.touchscreen.tap(confirmHit.x,confirmHit.y);
 await until(()=>actor.replies.some(r=>r.id===id&&r.op==='granted'));
 // No serial evaluations or screenshots during the short handoff. Both
 // real WebGL loops record the actual existing rig when it is drawn.
 await until(()=>clients.every(c=>c.rows.some(s=>s.row?.[1]===self&&s.row[6])&&c.rows.some(s=>s.row?.[1]===self&&!s.row[6]&&c.rows.some(r=>r.row?.[6]))),15000);
 await actor.p.waitForFunction(()=>window.__traffic.loaners.label?.startsWith('Exit '),null,{timeout:30000});
 await witness.p.waitForFunction(()=>window.__seatAudit.some(s=>s.phase==='settled'&&s.drawn)&&window.__traffic.loaners.sharedSeatVisual===null,null,{timeout:30000});
 const audits=await Promise.all(clients.map(v=>v.p.evaluate(async()=>{
  await window.__seatShots.exit;
  return {samples:window.__seatAudit,inputs:window.__seatInput,player:window.__city.P.pos.toArray(),active:window.__cityWanted.active,visual:window.__traffic.loaners.sharedSeatVisual};
 })));
 const actual=actor.rows.filter(s=>s.row?.[6]).map(s=>s.row);
 A.ok(actual.length);A.equal(new Set(actual.map(r=>r[6][0])).size,1);
 A.equal(actor.replies.find(r=>r.id===id&&r.op==='granted').handoffDirection,actual[0][6][2],'same authorized direction on local grant and observer receipt');
 A.ok(actual.every(r=>r[1]===self&&r[6][3]===bay.x&&r[6][4]===bay.z));
 for(const r of actual)A.ok(witness.rows.some(s=>JSON.stringify(s.row)===JSON.stringify(r)),'same exact server receipt to both browsers');
 A.equal(actor.requests.filter(r=>r.op==='claim'&&r.id===id).length,1);A.equal(witness.requests.length,0);
 A.equal(audits[0].inputs.length,2);A.ok(audits[0].inputs.every(e=>e.trusted));
 A.ok(audits[0].inputs[0].label?.startsWith('Take '));
 A.equal(audits[0].inputs[1].label,'Confirm take · enters INFAMOUS','second trusted touch must actually hit the active consent prompt');
 console.log('native two-step consent',JSON.stringify({observedAt:confirmHit.at,inputs:audits[0].inputs,secondDelayMs:audits[0].inputs[1].at-confirmHit.at}));
 for(const [i,a] of audits.entries()){
  const seated=a.samples.find(s=>s.phase==='seated'),exit=a.samples.find(s=>s.phase==='exit');
  A.ok(seated?.drawn&&exit?.drawn,'actual seated and exit rig drawn '+JSON.stringify(a.samples));
  A.equal(seated.count,1);A.equal(exit.count,1);A.ok(exit.gpuColors>8,'actual compositor frame is nonblank');A.equal(Object.keys(exit.rig).length,10);
  A.ok(exit.bounds[0][1]>=-.015,'real skinned feet stay out of roadway');
  A.ok(exit.rig.thighL.some((v,j)=>Math.abs(v-seated.rig.thighL[j])>.05));
  A.ok(Math.abs(exit.projected[0])<1&&Math.abs(exit.projected[1])<1&&Math.abs(exit.projected[2])<1,'exit actor is in actual camera');
  if(i===1){
   A.ok(exit.receipt&&actual.some(r=>r[6][0]===exit.receipt.at&&r[6][2]===exit.receipt.direction));
   A.equal(exit.active,false);A.equal(a.active,false);A.deepEqual(exit.lookNow,exit.look,'observer camera input unchanged');
   A.ok(a.samples.some(s=>s.phase==='settled'&&s.drawn),'observer sees actual standing driver after door closes');A.ok(distance(exit.player,exit.initial)<.25&&distance(a.player,exit.initial)<.25);
   A.equal(a.visual,null,'actual observer visual expires');
  }
 }
 A.ok(witness.rows.every(s=>!s.wanted?.some(r=>r[0]===other)),'passive witness never entered wanted mode');
 A.ok(audits[0].active);A.ok(Math.hypot(audits[0].player[0]-bay.x,audits[0].player[2]-bay.z)<.25);
 for(const c of clients)A.equal(c.errors.length,0,JSON.stringify(c.errors));
 // A fresh welcome must include the already vacant car, not briefly
 // reconstruct an occupied bay before the first regular room snapshot.
 // Reconnect the existing passive browser, not a third expensive renderer.
 await witness.p.evaluate(id=>{
  window.__seatReconnectFlashes=[];
  window.__preRender.push(()=>{
   const s=window.__cityCurbCars,q=window.__traffic.loaners.cars.find(v=>v.publicId===id),r=s?.rows.find(r=>r[0]===id),g=window.__city.S.getObjectByName('NPC vehicle handoff');
   if(s?.seatReady===true&&r?.[5]===1&&!r[6]&&g?.visible&&Math.hypot(g.position.x-q.bay.x,g.position.z-q.bay.z)<.05)window.__seatReconnectFlashes.push({row:r,driver:g.children[0].position.toArray()});
  });
 },id);
 const beforeDrive=await freshDrive(actor,self);
 console.log('actual driving heartbeat before passive reconnect',JSON.stringify(beforeDrive));
 const net=await witness.c.newCDPSession(witness.p),beforeWelcome=witness.welcomes.length;
 let offline=false;
 try{
  await net.send('Network.enable');
  await net.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});offline=true;
  await witness.p.waitForFunction(()=>!navigator.onLine&&window.__traffic.loaners.sharedSeatVisual===null,null,{timeout:15000});
  await net.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});offline=false;
  const w=await until(()=>witness.welcomes.length>beforeWelcome&&witness.welcomes.at(-1),20000);
  const car=w.cv?.find(r=>r[0]===id);
  A.ok(car&&car[1]===self&&car[5]===1&&car.length===6,'fresh welcome contains real leased/vacant car without expired receipt');
  A.notEqual(w.id,other);
  const reopened=await witness.p.waitForFunction(bay=>{
   const q=window.__traffic.loaners.cars.find(v=>v.publicId===bay.id),g=window.__city.S.getObjectByName('NPC vehicle handoff');
   return window.__cityCurbCars?.seatReady===true&&q?.on&&q.vacated&&!g?.visible&&!window.__cityWanted.active?{player:window.__city.P.pos.toArray(),row:window.__cityCurbCars.rows.find(r=>r[0]===bay.id),visual:window.__traffic.loaners.sharedSeatVisual}:false;
  },bay,{timeout:20000}).then(h=>h.jsonValue());
  A.equal(reopened.row[1],self);A.equal(reopened.visual,null);A.ok(distance(reopened.player,audits[1].player)<.25);
  // Extract the already-captured compositor frame, not a new screenshot.
  // Sequential CDP screenshots before this lease-sensitive reconnect used
  // to stall software WebGL long enough for the actual driver to lose its
  // ordinary lease. Keep real live heartbeat and timeout policy unchanged.
  const phoneExit=shots?await actor.p.evaluate(()=>window.__seatShots.exit||null):null;
  if(shots)A.ok(phoneExit,'actual phone GPU exit frame is ready before browser disconnect');
  const disconnectDrive=await freshDrive(actor,self);
  console.log('actual driving heartbeat before actor disconnect',JSON.stringify(disconnectDrive));
  // Existing authoritative disconnect reset restores the same bay and its
  // one occupied driver; no new actor or second lease is fabricated.
  await actor.c.close();
  const drivePackets=actor.timeline.filter(e=>e.event==='client-p'&&Array.isArray(e.cv));
  console.log('actual isolated browser driving pose delivery',JSON.stringify({packets:drivePackets.map(e=>e.at),maxObservedGapMs:Math.max(0,...drivePackets.slice(1).map((e,i)=>e.at-drivePackets[i].at))}));
  const restored=await witness.p.waitForFunction(bay=>{
   const q=window.__traffic.loaners.cars.find(v=>v.publicId===bay.id),g=window.__city.S.getObjectByName('NPC vehicle handoff');
   return q?.on&&!q.vacated&&!q.driver&&g?.visible&&Math.hypot(g.position.x-bay.x,g.position.z-bay.z)<.05&&g.children[0].position.x<.6&&!g.children[1].visible?{player:window.__city.P.pos.toArray(),active:window.__cityWanted.active,driver:g.children[0].position.toArray(),row:window.__cityCurbCars.rows.find(r=>r[0]===bay.id)||null}:false;
  },bay,{timeout:20000}).then(h=>h.jsonValue());
  A.equal(restored.row,null);A.equal(restored.active,false);A.ok(distance(restored.player,audits[1].player)<.25);
  A.deepEqual(await witness.p.evaluate(()=>window.__seatReconnectFlashes),[],'no transient occupied driver on known vacant receipt');
  if(shots){
   await saveExit(actor,'phone',phoneExit);
   await saveExit(witness,'desktop');
   await witness.p.screenshot({path:shots+'/desktop-restored.png'});
  }
  console.log('Shared curb native reconnect and reset',JSON.stringify({welcome:w.cv,reopened,restored}));
 }finally{
  if(offline)await net.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'}).catch(()=>{});
  await net.detach();
 }
 console.log('Shared curb native actual accepted handoff',JSON.stringify({id,actual,audits}));
}catch(e){for(const c of clients){console.error('SHARED_SEAT_DIAGNOSTIC',JSON.stringify({touch:c.touch,errors:c.errors,rows:c.rows.slice(-15),requests:c.requests,replies:c.replies,events:c.events,pose:c.poses.at(-1),timeline:c.timeline,audit:await c.p.evaluate(()=>({samples:window.__seatAudit,inputs:window.__seatInput,player:window.__city?.P?.pos.toArray(),label:window.__city?.P?.near?.label})).catch(()=>null)}));await capture(c,c.touch?'phone-failed':'desktop-failed').catch(()=>{})}throw e}
finally{await Promise.all(browsers.map(b=>b.close()))}
