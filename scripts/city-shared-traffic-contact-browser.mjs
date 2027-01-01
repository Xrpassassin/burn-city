// Actual native roadside courier action and shared reaction. No game
// packets or poses fabricated; initial location uses the normal share URL.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {SHARED_COURIER_DRIVER} from '../client/js/city-shared-traffic-core.mjs';
const DRIVER=process.env.COURIER_DRIVER==='1';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const browsers=[];
const players=[];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function open(touch){
  // Keep cold shader compilation off the other active city’s software GPU queue.
  const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  browsers.push(browser);
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),errors=[],frames=new Map(),connections=[],events=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'&&/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/i.test(m.text()))errors.push(m.text());});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    const conn={epoch:connections.length+1,closed:null,welcome:null,rows:new Map()};
    connections.push(conn);ws.on('close',()=>conn.closed=Date.now());
    ws.on('framereceived',({payload})=>{try{
      const m=JSON.parse(payload),r=m.movingTraffic?.[0];
      if(r?.[0]==='xrp-courier-1'&&Number.isInteger(r[4])){frames.set(r[4],r);conn.rows.set(r[4],r);conn.lastTraffic={row:r,at:Date.now()};}
      if(m.t==='wanted'||m.t==='wanted-dialog')events.push(m);
      if(m.t==='w'){conn.welcome={id:m.id,room:m.room,revision:r?.[4],at:Date.now()};console.log('actual traffic welcome',JSON.stringify({touch,...conn.welcome}));}
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);}catch{}});
  });
  players.push({c,p,touch,errors,frames,connections,events,requests});
  // Same supported cold-boot fixture as the shared-resident and Wanted
  // native suites. These two software WebGL contexts need the real street
  // scene, fleet meshes, controls and room, not optional PMREM/external feeds.
  // Keep normal loader fade and the original 120s real readiness gate.
  const started=Date.now(),bootFlags={mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin};
  await p.goto(origin+'/?'+new URLSearchParams(bootFlags),{waitUntil:'domcontentloaded'});
  const boot=()=>p.evaluate(()=>{const l=document.querySelector('#loader'),c=window.__city,t=window.__traffic;return {visibility:document.visibilityState,focus:document.hasFocus(),ready:window.__ready||false,loader:l?getComputedStyle(l).visibility:null,loaderDone:l?.classList.contains('done')??null,loaderText:document.getElementById('ltxt')?.textContent,elapsedMs:Math.round(performance.now()),compiledMs:Math.round(window.__compiledMs||0),readyMs:Math.round(window.__readyMs||0),tier:c?.TIER,environment:!!c?.S.environment,fleet:t?.stats?.()?.streetFleet,sharedOn:t?.sharedMoving?.()?.on??null,draw:t?.sharedMoving?.()?.draw??null};});
  const initial=await boot();
  console.log('traffic boot',JSON.stringify({touch,...initial}));
  if(initial.visibility!=='visible')await p.bringToFront();
  try{
    await p.waitForFunction(length=>window.__traffic?.ready&&window.__traffic.stats().streetFleet==='ready'&&window.__cityMovingTrafficEnabled===true&&window.__cityMovingTraffic?.length===length&&window.__traffic.sharedMoving?.().on&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',DRIVER?7:6,{timeout:120000,polling:100});
  }catch(e){
    console.log('traffic boot wire',JSON.stringify({touch,wallMs:Date.now()-started,...await boot(),connections:connections.map(({rows,...r})=>({...r,rows:rows.size})),errors}));
    console.log('traffic boot diagnostic',JSON.stringify(await p.evaluate(async()=>{
      const c=window.__city,t=window.__traffic,core=await import('/js/city-shared-traffic-core.mjs'),lane=core.sharedTrafficLane(t?.sim?.()?.G),bad=[];
      if(c)for(let i=0;i<128;i++)for(const p of core.sharedTrafficFootprint(i*Math.PI*2/128)){
        const hit=c.colliders.find(o=>o.r>0&&o.h>.05&&Math.hypot(p.x-o.x,p.z-o.z)<o.r),ground=c.groundAt(p.x,p.z,0),wet=c.isCitySurfaceWet(p.x,p.z);
        if((hit||ground>.05||wet)&&bad.length<10)bad.push({p,hit:hit&&{x:hit.x,z:hit.z,r:hit.r,h:hit.h},ground,wet});
      }
      return {online:navigator.onLine,visibility:document.visibilityState,socket:window.__cityNet?.ws?.readyState,awaitWelcome:window.__cityMovingTrafficAwaitWelcome,residents:window.__citySharedResidents,ready:window.__ready,traffic:t?.stats?.(),shared:t?.sharedMoving?.(),lane:lane?.id,capability:window.__cityMovingTrafficEnabled,row:window.__cityMovingTraffic,bad,room:window.__cityRoom,player:c?.P?.pos?.toArray()};
    })));throw e;
  }
  const accepted=await boot();
  assert.equal(accepted.tier,'low','real low-quality tier remains selected');
  assert.equal(accepted.environment,false,'only the optional PMREM map was skipped');
  assert.equal(accepted.loader,'hidden','normal loader hidden before native actions');
  assert.equal(accepted.loaderDone,true);
  assert.ok(accepted.compiledMs>0&&accepted.readyMs>=accepted.compiledMs,'actual shader and first frame stage completed');
  console.log('traffic boot ready',JSON.stringify({touch,wallMs:Date.now()-started,...accepted,connections:connections.map(({rows,...r})=>({...r,rows:rows.size}))}));
  await p.evaluate(()=>{window.__sharedMovingOriginal=window.__traffic.sharedMovingActor;});
  console.log('city traffic ready',JSON.stringify({touch,states:await p.evaluate(()=>({moving:window.__traffic.sharedMoving(),player:window.__city.P.pos.toArray(),room:window.__cityRoom,residents:window.__citySharedResidents?.map(r=>r[0]),ambient:window.__traffic.stats().active}))}));
}

const action='Flag down courier';
const read=p=>p.evaluate(()=>({player:window.__city.P.pos.toArray(),active:window.__cityWanted.active,label:window.__city.P.near?.label,draw:window.__traffic.sharedMoving(),current:window.__cityMovingTraffic,ready:window.__city.P.onGround}));
async function enter(client){
 const {p,touch}=client,press=l=>touch?l.tap():l.click();
 await p.bringToFront();
 const settings=p.getByRole('button',{name:'Settings',exact:true});if(await settings.isVisible()){await press(settings);await press(p.getByRole('tab',{name:'Destinations',exact:true}));}
 else await press(p.getByRole('button',{name:'Movement and games',exact:true}));
 await press(p.locator('[data-city-action="infamous"]'));
 await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 // Wait as a passive observer for the real approaching courier, not a full
 // extra lap after the server starts damaging the stationary actor. The
 // south-ring approach slows naturally; sample an earlier, rolling segment
 // while the native confirmation is already open. Do not freeze the vehicle,
 // alter patrol timing, change position, or inject a game packet.
 const prior=await read(p);assert.equal(prior.active,false);assert.ok(dist(prior.player,[0,0,42])<.25);
 // The far approach need not be rendered behind the confirmation dialog:
 // phase-align with a fresh actual server row on this actor's open socket.
 // All existing prompt/visible-draw/receipt checks still apply at native E/USE.
 const conn=client.connections.at(-1),beforeRev=conn.lastTraffic?.row[4]??0;
 const until=Date.now()+120000;let approaching;
 while(Date.now()<until){
   const sample=conn.lastTraffic,r=sample?.row;
   if(r&&r[4]>beforeRev&&Date.now()-sample.at<1000&&r[5]==='rolling'&&r[1]>=18&&r[1]<=35&&r[2]>0){approaching=sample;break;}
   await new Promise(resolve=>setTimeout(resolve,75));
 }
 assert.ok(approaching,'fresh real approaching courier before activation: '+JSON.stringify({beforeRev,last:conn.lastTraffic,closed:conn.closed}));
 console.log('passive approaching courier before native entry',JSON.stringify({touch,...approaching,player:prior.player}));
 const enteredAt=client.events.length,actorId=conn.welcome.id;
 await press(p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000,polling:100});
 assert.ok(client.events.slice(enteredAt).some(e=>e.id===actorId&&e.active&&e.why==='street-start'),'actual server-accepted active entry');
 console.log('native entry',JSON.stringify({touch,state:await read(p)}));
}
async function stopped(client,minimum){
 const h=await client.p.waitForFunction(minimum=>{
  const t=window.__traffic,s=t?.sharedMoving?.(),r=s?.row;
  if(!s?.on||!s.draw||r?.[5]!=='stopped'||s.revision<=minimum||s.brake!==1)return false;
  const mesh=window.__city.S.getObjectByName(s.draw.mesh),i=s.draw.slot*16,a=mesh?.instanceMatrix?.array;
  if(!mesh?.visible||!mesh.geometry.attributes.paintMask||mesh.count<=s.draw.slot||Math.hypot(a[i+12]-r[1],a[i+14]-r[2])>.2)return false;
  return {row:r,revision:s.revision,xyz:[a[i+12],a[i+13],a[i+14]],brake:s.brake,mesh:mesh.name,original:t.sharedMovingActor===window.__sharedMovingOriginal,ambientOnReserved:s.ambientOnReserved,player:window.__city.P.pos.toArray(),active:window.__cityWanted.active};
 },minimum,{timeout:30000,polling:100});
 const s=await h.jsonValue();assert.deepEqual(client.frames.get(s.revision),s.row);assert.equal(s.original,true);assert.equal(s.ambientOnReserved,0);assert.equal(s.mesh,'street-fleet-0');return s;
}
// Read the real renderer, rig, geometry and actual camera; no scene pose or
// network input is fabricated. A clear ray through the exact masked pane
// plus a real GPU draw/crop guards against an opaque-glass hidden driver.
async function frameNamedPortrait(client){
 if(!client.touch||client.namedFramed)return;
 const {p,c}=client;
 await p.bringToFront();
 const before=await p.evaluate(()=>({pose:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),yaw:window.__city.input.yp.yaw}));
 const target=await p.evaluate(()=>{
  const canvas=window.__city.R.domElement,w=innerWidth;
  for(const y of [340,390,430,480,520,290])if([75,135,w-135,w-75].every(x=>document.elementFromPoint(x,y)===canvas))return {y,w};
  return null;
 });assert.ok(target,'actual clear portrait canvas for native pinch');
 const dev=await c.newCDPSession(p),touch=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
 try{
  const {y,w}=target;
  // One ordinary pinch inward: leave the player and action range alone,
  // widen the view of the approaching sedan within its existing 14m driver LOD.
  await touch('touchStart',[{x:75,y,id:1},{x:w-75,y,id:2}]);
  for(let i=1;i<=5;i++){const d=12*i;await touch('touchMove',[{x:75+d,y,id:1},{x:w-75-d,y,id:2}]);await new Promise(r=>setTimeout(r,45));}
  await touch('touchEnd',[]);
 }finally{await dev.detach();}
 const distance=a=>Math.hypot(a.camera[0]-a.pose[0],a.camera[2]-a.pose[2]);
 await p.waitForFunction(d=>Math.hypot(window.__city.C.position.x-window.__city.P.pos.x,window.__city.C.position.z-window.__city.P.pos.z)>d+2,distance(before),{timeout:10000,polling:100});
 const after=await p.evaluate(()=>({pose:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),yaw:window.__city.input.yp.yaw}));
 assert.ok(dist(before.pose,after.pose)<.25);assert.equal(after.yaw,before.yaw);client.namedFramed=true;
 console.log('Named portrait actual native pinch; player/action range unchanged',JSON.stringify({before,after}));
}
async function armDriver(client){
 await client.p.evaluate(async id=>{
  window.__stopCourierDriverAudit?.();
  const THREE=await import('three'),{courierWindowOpening}=await import('/js/traffic-art.mjs'),city=window.__city,audit=window.__courierDriverAudit=[],misses=window.__courierDriverMisses=[];
  let last=0,pending=null;const seen=new Set(),hooks=new Map();window.__courierDriverShot=null;
  const counts=window.__courierDriverCounts={candidate:0,rig:0,car:0,paired:0,crop:0};
  function hook(object,kind){
   if(hooks.has(object))return;const old=object.onAfterRender;
   const wrap=function(...args){old?.apply(this,args);const p=pending;
    if(!p||p[kind]!==object||args[1]!==city.S||args[2]!==city.C)return;
    counts[kind]++;p.data[kind==='rig'?'drawn':'carDrawn']=true;
   };
   hooks.set(object,{old,wrap});object.onAfterRender=wrap;
  }
  const beforeFrame=()=>{
   pending=null;
   const s=window.__traffic.sharedMoving(),d=s?.driver;
   if(!d||d.id!==id||!['rolling','stopped'].includes(s.phase)||seen.has(s.phase)||performance.now()-last<240)return;
   last=performance.now();
   const g=city.S.getObjectByName(d.group),mesh=g?.getObjectByProperty('isSkinnedMesh',true),car=city.S.getObjectByName(s.draw?.mesh);
   const mask=car?.geometry.attributes.courierGlass,windows=car?.geometry.attributes.iCourierWindow;
   if(!g?.visible||!mesh||!car||!mask||!windows||windows.getX(s.draw.slot)!==1)return;
   g.updateMatrixWorld(true);mesh.skeleton.update();car.updateMatrixWorld(true);city.C.updateMatrixWorld(true);
   const bounds=new THREE.Box3().makeEmpty(),pos=mesh.geometry.attributes.position,v=new THREE.Vector3(),head=[];
   for(const i of new Set(mesh.geometry.index.array)){
    mesh.applyBoneTransform(i,v.fromBufferAttribute(pos,i));mesh.localToWorld(v);
    if(pos.getY(i)>1.45)head.push(v.clone());
    g.worldToLocal(v);bounds.expandByPoint(v);
   }
   const matrix=new THREE.Matrix4();car.getMatrixAt(s.draw.slot,matrix);matrix.premultiply(car.matrixWorld);
   const proxy=new THREE.Mesh(car.geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));proxy.matrixWorld.copy(matrix);const inverse=matrix.clone().invert(),paint=car.geometry.attributes.paintMask;
   const ray=new THREE.Raycaster();let view=null;
   // Flat geometry raycast considers the exact real baked triangles. Its
   // selected window faces are ignored just as the production shader does.
   if(s.phase==='stopped'){
    for(let i=0;i<head.length;i+=Math.max(1,Math.floor(head.length/100))){
     const point=head[i],n=point.clone().project(city.C);
     if(Math.abs(n.x)>=.98||Math.abs(n.y)>=.98||Math.abs(n.z)>=1)continue;
     const dir=point.clone().sub(city.C.position),len=dir.length();
     ray.set(city.C.position,dir.normalize());
     const hits=ray.intersectObject(proxy,false).filter(h=>h.distance<len-.012);
     if(hits.length&&hits.every(h=>{const q=h.point.clone().applyMatrix4(inverse);return courierWindowOpening(q.x,q.y,q.z)&&[h.face.a,h.face.b,h.face.c].every(k=>mask.getX(k)>.5||paint.getX(k)>.5)})){view={ndc:n.toArray(),through:hits.length};break;}
    }
    if(!view){if(misses.length<12)misses.push({reason:'no-clear-head-ray',row:s.row,camera:city.C.position.toArray(),head:head.slice(0,3).map(v=>({world:v.toArray(),ndc:v.clone().project(city.C).toArray()}))});proxy.material.dispose();return;}
   }
   proxy.material.dispose();
   let groupCount=0;city.S.traverse(o=>{if(o.name===d.group&&o.visible)groupCount++});
   const label=city.S.getObjectByName('courier-driver-name'),data={phase:s.phase,row:s.row,id:d.id,groupCount,root:g.position.toArray(),vehicle:[s.x,.02,s.z],yaw:g.rotation.y,vehicleYaw:s.yaw,seat:g.children[0].position.toArray(),bounds:[bounds.min.toArray(),bounds.max.toArray()],window:windows.getX(s.draw.slot),otherSlots:Array.from({length:car.count},(_,i)=>i===s.draw.slot?0:windows.getX(i)).reduce((a,b)=>a+b,0),pedestrian:(window.__cityCitizens?.agents||[]).filter(a=>a.named?.id===id||a.sharedSocialId===id).length,label:!!label?.visible,lod:d.lod,distance:Math.hypot(city.C.position.x-s.x,city.C.position.z-s.z),active:window.__cityWanted.active,player:city.P.pos.toArray(),view,drawn:false,carDrawn:false};
   hook(mesh,'rig');hook(car,'car');counts.candidate++;pending={data,rig:mesh,car};
  };
  // Keep the actual renderer completely unchanged: invoke its real composer
  // once, then copy the *completed* WebGL framebuffer synchronously in the
  // same render call, before presentation clears the default buffer. Don't
  // mark a phase seen until both real scene/camera callbacks and crop pass.
  const render=city.comp.render,wrappedRender=function(...args){
   const p=pending;let result;
   try{result=render.apply(this,args);}finally{pending=null;}
   if(!p||!p.data.drawn||!p.data.carDrawn)return result;
   const data=p.data;counts.paired++;
   if(data.phase==='stopped'){
    try{
     const source=city.R.domElement,frame=document.createElement('canvas');frame.width=source.width;frame.height=source.height;
     frame.getContext('2d').drawImage(source,0,0);
     const crop=document.createElement('canvas');crop.width=32;crop.height=32;
     const x=(data.view.ndc[0]+1)*source.width/2,y=(1-data.view.ndc[1])*source.height/2,ctx=crop.getContext('2d');
     ctx.drawImage(frame,Math.max(0,x-10),Math.max(0,y-10),20,20,0,0,32,32);
     const px=ctx.getImageData(0,0,32,32).data,colors=new Set();for(let k=0;k<px.length;k+=4)if(px[k+3])colors.add((px[k]>>4)*256+(px[k+1]>>4)*16+(px[k+2]>>4));
     data.gpuColors=colors.size;
     if(data.gpuColors<=2){if(misses.length<12)misses.push({reason:'blank-head-crop',row:data.row,colors:data.gpuColors});return result;}
     counts.crop++;
     window.__courierDriverShot=new Promise(resolve=>frame.toBlob(blob=>{if(!blob)return resolve(null);const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(blob)},'image/png'));
    }catch(error){if(misses.length<12)misses.push({reason:'frame-copy',row:data.row,error:String(error)});return result;}
   }
   audit.push(data);seen.add(data.phase);return result;
  };
  window.__preRender.push(beforeFrame);city.comp.render=wrappedRender;
  window.__stopCourierDriverAudit=()=>{const list=window.__preRender,i=list.indexOf(beforeFrame);if(i>=0)list.splice(i,1);if(city.comp.render===wrappedRender)city.comp.render=render;for(const [object,{old,wrap}] of hooks)if(object.onAfterRender===wrap)object.onAfterRender=old;};
 },SHARED_COURIER_DRIVER.id);
}
async function verifyDriver(client,phase,active){
 const a=await client.p.evaluate(()=>({samples:window.__courierDriverAudit,misses:window.__courierDriverMisses,counts:window.__courierDriverCounts}));
 const s=a.samples.find(s=>s.phase===phase&&s.drawn);
 assert.ok(s&&s.carDrawn,'actual same-frame drawn seated courier and car '+phase+' '+JSON.stringify(a));
 assert.equal(s.id,SHARED_COURIER_DRIVER.id);assert.equal(s.row[6],s.id);assert.deepEqual(client.frames.get(s.row[4]),s.row);
 assert.equal(s.groupCount,1);assert.equal(s.pedestrian,0);assert.equal(s.otherSlots,0);assert.equal(s.window,1);assert.equal(s.active,active);
 assert.ok(dist(s.root,s.vehicle)<.01&&Math.abs(s.yaw-s.vehicleYaw)<.001);assert.deepEqual(s.seat,[.28,-.20,.10]);
 assert.ok(s.bounds[1][1]<=1.30&&s.bounds[0][1]>=.35&&s.bounds[1][0]<=.55,'actual skinned driver respects sedan cabin');
 assert.ok(s.distance<s.lod&&s.lod===(client.touch?14:18));
 if(phase==='stopped'){assert.equal(s.label,true);assert.ok(s.view?.through>0&&s.gpuColors>2,'actual unobstructed head ray through open driver pane and nonblank GPU crop');}
 else assert.equal(s.label,false);
 return s;
}
async function contact(actor,observer){
 const {p,touch,events,requests}=actor,other=observer.p;
 if(DRIVER){await frameNamedPortrait(actor);await frameNamedPortrait(observer);await Promise.all([armDriver(actor),armDriver(observer)]);}
 const start=await read(p),bystander=await read(other);assert.equal(start.active,false);assert.equal(bystander.active,false);assert.notEqual(start.label,action);assert.notEqual(bystander.label,action);
 await enter(actor);assert.ok(dist(start.player,(await read(p)).player)<.25);
 await p.evaluate(()=>{
   const trace=window.__contactTrace=[];let last=0;
   function f(now){requestAnimationFrame(f);const p=window.__city.P.pos,r=window.__cityMovingTraffic,s=window.__traffic.sharedMoving();
     if(now-last<80||!r||Math.hypot(p.x-r[1],p.z-r[2])>15)return;last=now;
     trace.push({now,row:r,draw:s,label:window.__city.P.near?.label,ground:window.__city.P.onGround,active:window.__cityWanted.active,candidate:window.__traffic.sharedCourierNear(p,Infinity),lock:window.__exploreLock?.()});
     if(trace.length>80)trace.shift();
   }requestAnimationFrame(f);
 });
 const epoch=actor.connections.at(-1),before=requests.filter(m=>m.op==='courier-stop').length;
 await p.evaluate(()=>{
   window.__contactInput=[];
   const record=e=>{
     if(e.type==='keydown'&&e.code!=='KeyE'||e.type==='touchstart'&&!e.target.closest?.('#tUse'))return;
     const p=window.__city.P.pos,t=window.__traffic,r=window.__cityMovingTraffic,s=t.sharedMoving();
     window.__contactInput.push({at:performance.now(),trusted:e.isTrusted,type:e.type,label:window.__city.P.near?.label,wire:r,draw:s.row,candidate:t.sharedCourierNear(p,Infinity)});
   };
   window.addEventListener('keydown',record,true);window.addEventListener('touchstart',record,true);
 });
 // Join the actual first approaching prompt on the south service segment.
 // A trailing-edge sample can expire while separate CDP read/assertion
 // commands compete with the two WebGL renderers. Poll the real offered
 // action and one interior approaching wire/visual sample together. Both
 // ranges remain unchanged; the test still sends exactly one trusted E/USE.
 let ready;try{
   ready=await (await p.waitForFunction(action=>{
     const p=window.__city.P.pos,r=window.__cityMovingTraffic,s=window.__traffic.sharedMoving();
     if(window.__city.P.near?.label!==action||!s.draw||!r||r[1]<0.5||Math.hypot(r[1]-p.x,r[2]-p.z)>4.25)return false;
     return {at:performance.now(),player:p.toArray(),active:window.__cityWanted.active,label:action,draw:s,current:r,ready:window.__city.P.onGround};
   },action,{timeout:120000,polling:100})).jsonValue();
 }catch(e){console.log('prompt diagnostic',JSON.stringify({touch,state:await read(p),events:events.slice(-8),requests:requests.slice(-8),recent:[...actor.frames.values()].slice(-4),trace:await p.evaluate(()=>window.__contactTrace)}));throw e;}
 const rev=ready.draw.revision;
 if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');
 console.log('native courier prompt',JSON.stringify({touch,...ready}));
 let a,b;try{[a,b]=await Promise.all([stopped(actor,rev),stopped(observer,rev)]);}catch(e){console.log('native contact diagnostic',JSON.stringify({touch,actor:await read(p),observer:await read(other),requests:requests.slice(-6),events:events.slice(-6),recent:[...actor.frames.values()].slice(-4),input:await p.evaluate(()=>window.__contactInput)}));throw e;}
 const input=await p.evaluate(()=>window.__contactInput);console.log('trusted input receipt',JSON.stringify({touch,input}));
 assert.ok(input.some(e=>e.trusted&&e.label==='Flag down courier'&&e.candidate),'actual trusted contextual input while offered');
 assert.equal(a.revision,b.revision);assert.deepEqual(a.row,b.row);assert.ok(dist(a.xyz,b.xyz)<.2);
 assert.equal(a.active,true);assert.equal(b.active,false);
 assert.equal(requests.filter(m=>m.op==='courier-stop').length,before+1);
 assert.equal(requests.findLast(m=>m.op==='courier-stop').car,'xrp-courier-1');
 assert.ok(events.some(m=>m.id===epoch.welcome.id&&m.why==='courier-stop'));
 assert.ok(dist(a.player,start.player)<.25);assert.ok(dist(b.player,bystander.player)<.25);
 console.log('same actual stopped courier model',JSON.stringify({touch,a,b}));

 const checkCue=async(client,active)=>{
  const text=active?'Courier stopped · roadside only':'Courier stopped · passive safe';
  const h=await client.p.waitForFunction(text=>{
   const status=document.querySelector('.bc-wanted-status'),r=status?.getBoundingClientRect();
   if(status?.textContent!==text||!r?.width||!r?.height||getComputedStyle(status).visibility!=='visible'||window.__traffic.sharedMoving()?.phase!=='stopped')return false;
   const overlaps=[...document.querySelectorAll('#joy,#tUse,#tJump,#tRun,#tUp,#tDown,.bc-wanted-strike,.bc-wanted-panel button')].filter(e=>{
     const b=e.getBoundingClientRect(),s=getComputedStyle(e);return b.width&&b.height&&s.visibility==='visible'&&s.display!=='none'&&b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom;
   }).map(e=>e.id||e.textContent);
   return {text,r:{x:r.x,y:r.y,w:r.width,h:r.height},overlaps,revision:window.__traffic.sharedMoving().revision};
  },text,{timeout:12000,polling:100});
  const state=await h.jsonValue();assert.deepEqual(state.overlaps,[]);return state;
 };
 const [cueA,cueB]=await Promise.all([checkCue(actor,true),checkCue(observer,false)]);
 if(DRIVER){
  try{await Promise.all([p,other].map(page=>page.waitForFunction(rev=>window.__courierDriverAudit.some(s=>s.phase==='stopped'&&s.row[4]===rev&&s.drawn&&s.carDrawn&&s.gpuColors>2),a.revision,{timeout:10000,polling:100})));}
  catch(error){console.log('named actual frame diagnostics',JSON.stringify(await Promise.all([p,other].map(page=>page.evaluate(()=>({samples:window.__courierDriverAudit,misses:window.__courierDriverMisses,counts:window.__courierDriverCounts,now:window.__traffic.sharedMoving(),camera:window.__city.C.position.toArray()}))))));throw error;}
 }
 assert.equal(cueA.revision,a.revision);assert.equal(cueB.revision,b.revision);
 console.log('actual shared visible cue',JSON.stringify({touch,actor:cueA,observer:cueB}));
 if(!DRIVER&&touch&&process.env.COURIER_SHOTS){await Promise.all([p.screenshot({path:process.env.COURIER_SHOTS+'/phone-stopped.png'}),other.screenshot({path:process.env.COURIER_SHOTS+'/desktop-observer-stopped.png'})]);}
 // Rejoin while the server-owned exchange is still visible. The observer's
 // old socket closes; fresh welcome must carry exactly one current actor.
 if(!touch){
  const old=observer.connections.at(-1);
  const dev=await observer.c.newCDPSession(other);
  try{
   const proto=(await dev.send('Runtime.evaluate',{expression:'WebSocket.prototype'})).result.objectId;
   const objs=(await dev.send('Runtime.queryObjects',{prototypeObjectId:proto})).objects.objectId;
   const close=await dev.send('Runtime.callFunctionOn',{objectId:objs,arguments:[{value:origin.replace(/^http/,'ws')}],returnByValue:true,
     functionDeclaration:"function(origin){const w=this.find(s=>s.readyState===WebSocket.OPEN&&new URL(s.url).origin===origin&&new URL(s.url).searchParams.get('mode')==='city');if(!w)return false;w.close(1000,'native courier reconnect');return true;}"});
   assert.equal(close.result.value,true);
   await other.waitForFunction(()=>window.__cityMovingTrafficAwaitWelcome===true&&window.__cityMovingTraffic===null,null,{timeout:10000,polling:100});
   await other.waitForFunction(()=>window.__cityMovingTrafficAwaitWelcome===false&&window.__traffic.sharedMoving().on,null,{timeout:30000,polling:100});
   const fresh=observer.connections.at(-1),state=await read(other);
   assert.ok(old.closed&&fresh.epoch>old.epoch&&fresh.welcome?.room==='xrpl'&&fresh.welcome.at>=old.closed);
   assert.equal(state.draw.id,'xrp-courier-1');assert.equal(fresh.welcome.revision,b.revision,'fresh welcome during still-stopped exchange');assert.equal(state.draw.phase,'stopped');assert.deepEqual(state.draw.row,b.row);assert.equal(state.active,false);assert.ok(dist(state.player,bystander.player)<.25);
   assert.equal(await other.evaluate(()=>window.__traffic.sharedMovingActor===window.__sharedMovingOriginal),true);
   console.log('real courier reconnect',JSON.stringify({old:old.epoch,fresh:fresh.epoch,welcome:fresh.welcome,state}));
  }finally{await dev.detach();}
 }
 await Promise.all([p,other].map(page=>page.waitForFunction(rev=>{const s=window.__traffic.sharedMoving();return s?.on&&s.revision>rev&&s.phase==='rolling'&&s.brake===0;},a.revision,{timeout:30000,polling:100})));
 await Promise.all([p,other].map(page=>page.waitForFunction(()=>!/^Courier (braking|stopped|departing)/.test(document.querySelector('.bc-wanted-status')?.textContent||''),null,{timeout:10000,polling:100})));
 if(DRIVER){
  const samples=await Promise.all([verifyDriver(actor,'stopped',true),verifyDriver(observer,'stopped',false)]);
  assert.equal(samples[0].row[4],samples[1].row[4]);assert.deepEqual(samples[0].row,samples[1].row);
  console.log('actual named seated shared courier stopped',JSON.stringify(samples));
 }
 if(DRIVER){
  // Rolling may have been drawn before or after opt-in; verify its actual
  // driver identity, matrix and same seat without fabricating mode.
  for(const client of [actor,observer]){
   const state=await client.p.evaluate(()=>window.__courierDriverAudit.find(s=>s.phase==='rolling'&&s.drawn));
   assert.ok(state,'actual named rig drawn on rolling route');await verifyDriver(client,'rolling',state.active);
   if(process.env.COURIER_SHOTS){await mkdir(process.env.COURIER_SHOTS,{recursive:true});const png=await client.p.evaluate(()=>window.__courierDriverShot);assert.ok(png);await writeFile(process.env.COURIER_SHOTS+'/'+(client.touch?'phone':'desktop')+'-named-courier.png',Buffer.from(png.split(',')[1],'base64'));}
  }
 }
 const recovered=await read(p);assert.ok(dist(recovered.player,start.player)<.25);assert.equal((await read(other)).active,false);assert.ok(dist((await read(other)).player,bystander.player)<.25);
 assert.equal(recovered.active,true,'actor still active to exercise native Stand down, not automatically cleared or busted: '+JSON.stringify(events.filter(e=>e.id===epoch.welcome.id).slice(-6)));
 const beforeLeave=events.length,stand=p.getByRole('button',{name:'Stand down',exact:true});if(touch)await stand.tap();else await stand.click();
 await p.waitForFunction(action=>!window.__cityWanted.active&&window.__city.P.near?.label!==action,action,{timeout:30000,polling:100});assert.ok(dist((await read(p)).player,start.player)<.25);
 const leave=events.slice(beforeLeave).find(e=>e.id===epoch.welcome.id&&!e.active&&e.why==='leave');
 assert.ok(leave,'actual authoritative Stand down receipt, not a patrol expiry');
 assert.ok(dist([leave.pos.x,leave.pos.y,leave.pos.z],start.player)<.25);
 console.log('courier recovered and actor stands down in place',JSON.stringify({touch,recovered,leave}));
}
try{
 await open(false);await open(true);
 const [a,b]=players;if(process.env.CONTACT_ACTOR!=='phone')await contact(a,b);if(process.env.CONTACT_ACTOR!=='desktop')await contact(b,a);
 for(const v of players)assert.deepEqual(v.errors,[]);
 console.log('Actual native '+(process.env.CONTACT_ACTOR||'desktop E and phone USE')+' contact accepted, same shared stopped sedan and recovery; no claim, drive, teleport or passive change.');
}finally{await Promise.all(browsers.map(b=>b.close()));}
