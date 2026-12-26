// Actual normal city surface, current real moving identity and rendered seat.
// The separate raw room fixture exercises accepted lease input while both
// actual browser clients observe the same held and resumed sedan. No browser
// game state is injected; usual low-quality native test boot only.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {SHARED_TRAFFIC,SHARED_COURIER_DRIVER,sharedTrafficPose} from '../client/js/city-shared-traffic-core.mjs';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';
// Use authored road geometry as a camera aim point only, not a synthetic row.
const southAim=sharedTrafficPose(1.48),bay=CITY_CURB_FLEET[0];
const lookAt={x:(southAim.x+bay.x)*.5,z:(southAim.z+SHARED_TRAFFIC.radius)*.5};
const origin=process.argv[2],browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const clients=[];let probe=null,probeResult=null;
// A tiny conservative route settle is still the same visible held actor.
// Only capture exact common wire revisions, never a mixed pair.
const sameHeld=(a,b)=>a?.[0]===b?.[0]&&a?.[6]===b?.[6]&&a?.[5]==='holding-passive'&&b?.[5]==='holding-passive'&&Math.hypot(a[1]-b[1],a[2]-b[2])<=.25;
async function open(touch){
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.65,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),rows=new Map(),errors=[],events=[],requests=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text())});
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
   ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),r=m.movingTraffic?.[0];if(r)rows.set(r[4],r);if(m.t==='w')client.self=m.id;if(m.t==='wanted')events.push(m)}catch{}});
   ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m)}catch{}});
 });
 const client={c,p,rows,errors,events,requests,touch};clients.push(client);
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__traffic?.sharedMoving?.()?.on&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 await p.evaluate(async ({id,southAim})=>{
   const THREE=await import('three'),city=window.__city,t=window.__traffic;
   window.__baseTrafficAudit={initial:city.P.pos.toArray(),stage:'ordinary',resumeAfter:0,rows:[],heldCandidates:[],counts:{candidate:0,mesh:0,rig:0,label:0,paired:0}};
   const audit=window.__baseTrafficAudit,actor=t.sharedMovingActor,seen=new Set(),hooked=new WeakSet();let pending=null;
   // These are observation callbacks only. A candidate is recorded once both
   // exact actual scene draws happen in the same frame; failed/cull-only
   // candidates can be sampled again on the next frame of a stable revision.
   function hook(object,kind){
     if(hooked.has(object))return;hooked.add(object);
     const old=object.onAfterRender;
     object.onAfterRender=function(...args){
       old?.apply(this,args);
       const p=pending;
       if(!p||p[kind]!==object||args[1]!==city.S||args[2]!==city.C)return;
       audit.counts[kind]++;p.data[kind==='mesh'?'drawn':kind==='rig'?'rigDrawn':'labelDrawn']=true;
       if(p.data.drawn&&p.data.rigDrawn&&(!p.label||p.data.labelDrawn)&&!p.done){p.done=true;seen.add(p.data.key);audit.counts.paired++;audit.rows.push(p.data);}
     };
   }
   window.__preRender.push(()=>{
     pending=null;
     const s=t.sharedMoving(),r=s?.row,d=s?.driver;
     if(!s?.on||!s.draw||!d||!r)return;
     const stage=audit.stage,active=window.__cityWanted.active;
     // Observation-only filters avoid traversing/render auditing every
     // irrelevant rolling revision while native input is under software load.
     if(stage==='ordinary'||stage==='framed'||stage==='resume'){
       if(r[5]!=='rolling-passive'||audit.rows.some(v=>v.stage===stage))return;
       if(stage==='ordinary'&&active)return;
       if(stage==='framed'&&(active||Math.hypot(r[1]-southAim.x,r[2]-southAim.z)>4))return;
       if(stage==='resume'&&r[4]<=audit.resumeAfter)return;
     }else if(stage!=='held'||r[5]!=='holding-passive')return;
     const key=stage+':'+r[4]+':'+active;if(seen.has(key))return;
     const mesh=city.S.getObjectByName(s.draw.mesh),i=s.draw.slot*16,a=mesh?.instanceMatrix?.array;
     const g=city.S.getObjectByName(d.group),rig=g?.getObjectByProperty('isSkinnedMesh',true),groups=[];
     city.S.traverse(o=>{if(o.name===d.group&&o.visible)groups.push(o)});
     if(!mesh?.visible||!a||!g?.visible||!rig?.visible||!rig.skeleton||groups.length!==1||mesh.geometry.attributes.iCourierWindow?.getX(s.draw.slot)!==1)return;
     if(Math.hypot(a[i+12]-s.x,a[i+14]-s.z)>.03||Math.hypot(a[i+12]-r[1],a[i+14]-r[2])>2.3)return;
     g.updateMatrixWorld(true);rig.skeleton.update();
     const lease=window.__cityCurbCars?.rows?.find(v=>v[0]==='curb-0');
     const model=t.loaners?.cars?.find(v=>v.publicId==='curb-0');let blockedSlot=null;
     if(r[5]==='holding-passive'){
       if(!lease||!model?.on||Math.hypot(model.x-lease[2],model.z-lease[3])>.05)return;
       for(let j=0;j<mesh.count;j++){if(j===s.draw.slot)continue;if(Math.hypot(a[j*16+12]-lease[2],a[j*16+14]-lease[3])<.05){blockedSlot=j;break;}}
       if(blockedSlot===null)return;
     }
     let view=null,label=null,nameplate=null;
     const plate=city.S.getObjectByName('courier-driver-name');
     if(r[5]==='holding-passive'){
       if(!plate?.visible||!d.label||plate.userData.courierDetail!=='Waiting for lane')return;label=plate;
       const anchor=label.getWorldPosition(new THREE.Vector3()),right=new THREE.Vector3(1,0,0).applyQuaternion(city.C.quaternion).multiplyScalar(label.scale.x/2),up=new THREE.Vector3(0,1,0).applyQuaternion(city.C.quaternion).multiplyScalar(label.scale.y/2);
       const corners=[];for(const i of [-1,1])for(const j of [-1,1]){const p=anchor.clone().addScaledVector(right,i).addScaledVector(up,j).project(city.C);corners.push({x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2});}
       const x0=Math.min(...corners.map(p=>p.x)),x1=Math.max(...corners.map(p=>p.x)),y0=Math.min(...corners.map(p=>p.y)),y1=Math.max(...corners.map(p=>p.y)),mx=(x0+x1)/2,my=(y0+y1)/2;
       const hits=[...corners,{x:mx,y:my}].map(p=>{const e=document.elementFromPoint(p.x,p.y);return {x:p.x,y:p.y,canvas:e===city.R.domElement,tag:e?.tagName??null,id:e?.id??null,cls:typeof e?.className==='string'?e.className:null};});
       const unobscured=hits.every(h=>h.canvas);
       let plateCount=0;city.S.traverse(o=>{if(o.name==='courier-driver-name')plateCount++;});
       nameplate={count:plateCount,detail:label.userData.courierDetail,x0,x1,y0,y1,unobscured,hits,visible:label.visible,position:anchor.toArray(),atlas:[label.material.map.image.width,label.material.map.image.height],scale:label.scale.toArray()};
       // Only observe the current normal renderer's camera and cached rig
       // bounds. No frustum switch, model/LOD change or fabricated projection.
       city.C.updateMatrixWorld(true);
       const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(city.C.projectionMatrix,city.C.matrixWorldInverse));
       const sphere=(rig.boundingSphere||rig.geometry.boundingSphere)?.clone().applyMatrix4(rig.matrixWorld);
       // SkinnedMesh uses its own cached sphere; if it is not yet computed,
       // don't infer a culling result from the static geometry sphere.
       const cached=rig.boundingSphere||(!rig.isSkinnedMesh&&rig.geometry.boundingSphere);
       const screen=(x,y,z)=>new THREE.Vector3(x,y,z).project(city.C).toArray();
       view={camera:city.C.position.toArray(),yaw:city.input.yp.yaw,pitch:city.input.yp.pitch,fov:city.C.fov,aspect:city.C.aspect,
         distance:Math.hypot(city.C.position.x-city.P.pos.x,city.C.position.z-city.P.pos.z),rigDistance:Math.hypot(city.C.position.x-s.x,city.C.position.z-s.z),
         frustum:cached?frustum.intersectsSphere(sphere):null,frustumCulled:rig.frustumCulled,layers:rig.layers.test(city.C.layers),sphere:sphere&&{center:sphere.center.toArray(),r:sphere.radius},
         rigScreen:sphere&&screen(sphere.center.x,sphere.center.y,sphere.center.z),courierScreen:screen(s.x,1,s.z),blockerScreen:screen(lease[2],1,lease[3])};
     }
     const data={stage,key,r,brake:s.brake,draw:s.draw,driver:d.id,ambient:s.ambientOnReserved,pose:city.P.pos.toArray(),active:window.__cityWanted.active,drawn:false,rigDrawn:false,labelDrawn:false,nameplate,labelVisible:d.label,groups:groups.length,view,
       routeOK:s.routeOK,ambientTotal:t.stats().active,contactOff:t.sharedCourierNear(city.P.pos,Infinity)===null&&city.P.near?.label!=='Flag down courier',blockedLease:lease?.slice(0,6),blockedSlot,
       original:actor===t.sharedMovingActor,simHas:t.sim().cars.some(v=>v.id===s.id),loanerHas:t.loaners?.cars?.some(v=>v.id===s.id)||false,
       pedestrian:(window.__cityCitizens?.agents||[]).filter(v=>v.named?.id===id||v.sharedSocialId===id).length,
       driverPosition:g.position.toArray(),car:[s.x,s.z],viewport:[innerWidth,innerHeight],buffer:[city.R.domElement.width,city.R.domElement.height]};
     if(view){audit.heldCandidates.push(data);if(audit.heldCandidates.length>160)audit.heldCandidates.shift();}
     hook(mesh,'mesh');hook(rig,'rig');if(label)hook(label,'label');audit.counts.candidate++;pending={data,mesh,rig,label,done:false};
   });
 },{id:SHARED_COURIER_DRIVER.id,southAim});
 console.log('native base traffic ready',JSON.stringify({touch,initial:await p.evaluate(()=>window.__baseTrafficAudit.initial)}));
 return client;
}
async function shotWhileHeld(client,s){
 const {p}=client;
 const verify=()=>p.evaluate(({rev,active,lease})=>{
   const now=window.__traffic.sharedMoving(),a=window.__baseTrafficAudit;
   const currentLease=window.__cityCurbCars?.rows?.find(v=>v[0]===lease[0]);
   if(JSON.stringify(currentLease?.slice(0,6))!==JSON.stringify(lease))return null;
   return now.row?.[4]===rev&&now.phase==='holding-passive'&&now.on&&now.draw&&now.driver&&window.__cityWanted.active===active&&a.rows.some(r=>r.r[4]===rev&&r.active===active&&r.drawn&&r.rigDrawn)?now.row:null;
 },{rev:s.r[4],active:s.active,lease:s.blockedLease});
 const before=await verify();if(!before)return null;
 const png=await p.screenshot();const after=await verify();if(!after)return null;
 assert.deepEqual(before,s.r);assert.deepEqual(after,s.r);
 // Decode the same central screenshot crop in Node instead of doing a third
 // expensive browser evaluation within the live occupied-lease window.
 const meta=await sharp(png).metadata(),left=Math.floor(meta.width*.20),top=Math.floor(meta.height*.25);
 const px=await sharp(png).extract({left,top,width:Math.floor(meta.width*.60),height:Math.floor(meta.height*.50)}).resize(32,32,{fit:'fill'}).ensureAlpha().raw().toBuffer();
 const bins=new Set();for(let i=0;i<px.length;i+=4)if(px[i+3])bins.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));const colors=bins.size;
 assert.ok(colors>8,'real same-revision browser screenshot has a nonblank central scene');
 return {png,colors};
}
async function preframePhone(client){
 const {p,c}=client;await p.bringToFront();
 const before=await p.evaluate(()=>({row:window.__traffic.sharedMoving().row,pose:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,camera:window.__city.C.position.toArray(),active:window.__cityWanted.active}));
 assert.equal(before.active,false);assert.equal(before.row[5],'rolling-passive');assert.deepEqual(before.row,client.rows.get(before.row[4]));
 const targetYaw=Math.atan2(-(lookAt.x-before.pose[0]),-(lookAt.z-before.pose[2]));
 const delta=Math.atan2(Math.sin(targetYaw-before.yaw),Math.cos(targetYaw-before.yaw));
 // Ordinary one-finger camera drag, then the existing native pinch. Do
 // this before a raw owner is even admitted, so no game timer is extended.
 const dx=Math.round(-delta/.005);assert.ok(Math.abs(dx)<=100,'bounded legitimate look gesture');
 const distance=Math.hypot(before.camera[0]-before.pose[0],before.camera[2]-before.pose[2]);
 const pos=await p.evaluate(dx=>{
   const c=window.__city.R.domElement,w=innerWidth;
   for(const y of [330,380,420,470,520,280]){
     const x=Math.round(w*.5-dx*.5);if(document.elementFromPoint(x,y)===c&&document.elementFromPoint(x+dx,y)===c&&document.elementFromPoint(75,y)===c&&document.elementFromPoint(w-75,y)===c)return {x,y,w};
   }
   return null;
 },dx);assert.ok(pos,'actual clear touch canvas area');
 const dev=await c.newCDPSession(p),touch=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
 try{
   await touch('touchStart',[{x:pos.x,y:pos.y,id:1}]);
   for(let i=1;i<=4;i++){await touch('touchMove',[{x:Math.round(pos.x+dx*i/4),y:pos.y,id:1}]);await new Promise(r=>setTimeout(r,45));}
   await touch('touchEnd',[]);
   // Pinch inward by 70px total, the existing control adds ~1.75m to
   // chase distance. Keep it inside the existing 14m driver LOD.
   const left=75,right=pos.w-75,y=pos.y;
   await touch('touchStart',[{x:left,y,id:1},{x:right,y,id:2}]);
   for(let i=1;i<=4;i++){const d=Math.round(35*i/4);await touch('touchMove',[{x:left+d,y,id:1},{x:right-d,y,id:2}]);await new Promise(r=>setTimeout(r,45));}
   await touch('touchEnd',[]);
 }finally{await dev.detach();}
 await p.waitForFunction(({yaw,distance})=>window.__traffic.sharedMoving().phase==='rolling-passive'&&Math.abs(Math.atan2(Math.sin(window.__city.input.yp.yaw-yaw),Math.cos(window.__city.input.yp.yaw-yaw)))<.06&&Math.hypot(window.__city.C.position.x-window.__city.P.pos.x,window.__city.C.position.z-window.__city.P.pos.z)>distance+1,{yaw:targetYaw,distance},{timeout:12000,polling:100});
 const after=await p.evaluate(()=>({row:window.__traffic.sharedMoving().row,pose:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,camera:window.__city.C.position.toArray()}));
 assert.equal(after.row[0],before.row[0]);assert.equal(after.row[6],before.row[6]);assert.equal(after.row[5],'rolling-passive');assert.deepEqual(after.row,client.rows.get(after.row[4]));assert.ok(Math.hypot(after.pose[0]-before.pose[0],after.pose[2]-before.pose[2])<.25);assert.ok(Math.abs(after.yaw-before.yaw)>.08,'actual native camera turned');
 console.log('Actual native phone preframe before any raw ownership, no player movement',JSON.stringify({at:Date.now(),before,after,dragPixels:dx,lookAt}));
}
async function prepareEntry(client){
 const {p,touch}=client,press=l=>touch?l.tap():l.click();
 await p.bringToFront();const settings=p.getByRole('button',{name:'Settings',exact:true});
 if(await settings.isVisible()){await press(settings);await press(p.getByRole('tab',{name:'Destinations',exact:true}));}else await press(p.getByRole('button',{name:'Movement and games',exact:true}));
 await press(p.locator('[data-city-action="infamous"]'));await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 const state=await p.evaluate(()=>({active:window.__cityWanted.active,paused:window.__cityPaused===true,open:!!document.querySelector('dialog[open][aria-label="Start INFAMOUS"]')}));
 assert.deepEqual(state,{active:false,paused:false,open:true});assert.ok(!client.requests.some(m=>m.op==='street-start'));
 console.log('Actual passive INFAMOUS confirmation prepared before raw lease',JSON.stringify({at:Date.now(),...state}));
}
async function enter(client){
 const {p,touch}=client,button=p.getByRole('button',{name:'Become INFAMOUS',exact:true});
 await (touch?button.tap():button.click());await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000,polling:100});
}
try{
 const phone=await open(true),desktop=await open(false);
 const setStage=(stage,resumeAfter=0)=>Promise.all(clients.map(v=>v.p.evaluate(({stage,resumeAfter})=>{const a=window.__baseTrafficAudit;a.stage=stage;a.resumeAfter=resumeAfter;},{stage,resumeAfter})));
 const get=(stage,rev=null)=>Promise.all(clients.map(v=>v.p.evaluate(({stage,rev})=>{const a=window.__baseTrafficAudit;return {initial:a.initial,counts:a.counts,rows:a.rows.filter(r=>r.stage===stage&&(rev===null||r.r[4]===rev)),heldCandidates:a.heldCandidates.filter(r=>rev===null||r.r[4]===rev).slice(-5)};},{stage,rev})));
 const waitStage=async stage=>{await Promise.all(clients.map(v=>v.p.waitForFunction(stage=>window.__baseTrafficAudit.rows.some(r=>r.stage===stage&&r.drawn&&r.rigDrawn),stage,{timeout:90000,polling:200})));return get(stage);};
 // Confirm both phones/desktops see the base actor before any INFAMOUS action.
 const initial=await waitStage('ordinary');assert.ok(initial.every(c=>c.rows.some(r=>r.drawn&&r.rigDrawn&&!r.active&&r.r[5]==='rolling-passive')),'both ordinary passive browsers rendered real seated moving actor');
 for(const [i,c] of initial.entries()){const row=c.rows[0];assert.deepEqual(row.r,clients[i].rows.get(row.r[4]));assert.equal(row.driver,SHARED_COURIER_DRIVER.id);assert.equal(row.labelVisible,false,'normal rolling courier has no waiting label');}
 for(const v of clients)assert.equal(v.requests.some(m=>m.op==='street-start'),false,'no automatic entry when observing traffic');
 await preframePhone(phone);await setStage('framed');
 const framed=await waitStage('framed');
 for(const [i,c] of framed.entries()){const row=c.rows[0];assert.deepEqual(row.r,clients[i].rows.get(row.r[4]));assert.equal(row.active,false);assert.equal(row.labelVisible,false);assert.ok(row.drawn&&row.rigDrawn&&Math.hypot(row.r[1]-southAim.x,row.r[2]-southAim.z)<=4);}
 console.log('Both actual framed passive native draws on south corridor before any raw lease',JSON.stringify(framed.map(c=>c.rows[0].r)));
 await prepareEntry(phone);await setStage('held');
 probe=spawn(process.execPath,[fileURLToPath(new URL('./city-base-traffic-rooms.mjs',import.meta.url)),origin,'base'],{stdio:['ignore','pipe','pipe','ipc']});
 let trace='';probe.stdout.on('data',v=>{trace+=v;process.stdout.write(v)});probe.stderr.on('data',v=>{trace+=v;process.stderr.write(v)});
 probeResult=new Promise(resolve=>probe.once('exit',code=>resolve({code,trace})));
 const rawStartedAt=Date.now();let firstHeldAt=null;
 let deadline=rawStartedAt+75000;let chosen,heldCapture,heldRevision,entered=false,pendingShot=null,latest=null,confirmed=null,stale=null;
 probe.on('message',m=>{
  if(m?.op==='held-row'){if(!latest){firstHeldAt=Date.now();deadline=firstHeldAt+50000;console.log('Actual occupied held capture window opened',JSON.stringify({at:firstHeldAt,rawStartedAt,row:m.row}));}latest=m.row;heldRevision=latest[4];}
  if(m?.op==='capture-confirmed')confirmed=m.revision;
  if(m?.op==='capture-stale')stale=m.revision;
 });
 while(Date.now()<deadline){const state=await get(heldCapture?'resume':'held',heldCapture?null:latest?.[4]??null);
  if(latest&&!entered){
   const rev=latest[4],row=latest;
   const y=state[1].rows.find(r=>r.r[4]===rev&&!r.active&&r.drawn&&r.rigDrawn);
   const x=state[0].rows.find(r=>r.r[4]===rev&&!r.active&&r.drawn&&r.rigDrawn);
   if(x&&y){
    assert.deepEqual(x.r,row);assert.deepEqual(y.r,row);assert.deepEqual(x.blockedLease,y.blockedLease);assert.ok(x.blockedLease[1]>0);
    const before=await phone.p.evaluate(()=>({row:window.__traffic.sharedMoving().row,pose:window.__city.P.pos.toArray(),active:window.__cityWanted.active}));
    if(sameHeld(before.row,row)&&!before.active){
     assert.deepEqual(before.row,phone.rows.get(before.row[4]));
     console.log('Matched actual passive held portrait and desktop before INFAMOUS',JSON.stringify({revision:rev,phone:x.view,desktop:y.view}));
     await enter(phone);entered=true;
     const after=await phone.p.evaluate(()=>({row:window.__traffic.sharedMoving().row,pose:window.__city.P.pos.toArray(),active:window.__cityWanted.active}));
     assert.ok(sameHeld(after.row,before.row),'same held actor after actual street-start (small authoritative clearance settle permitted)');assert.deepEqual(after.row,phone.rows.get(after.row[4]));
     assert.ok(Math.hypot(after.pose[0]-before.pose[0],after.pose[2]-before.pose[2])<.25);assert.equal(after.active,true);
     assert.ok(phone.events.some(e=>e.id===phone.self&&e.active&&e.why==='street-start'),'actual own street-start receipt');
     assert.equal(await desktop.p.evaluate(()=>window.__cityWanted.active),false);
     console.log('Native INFAMOUS activated in place during same authoritative held actor',JSON.stringify({at:Date.now(),heldElapsedMs:Date.now()-firstHeldAt,before,after,self:phone.self,events:phone.events.filter(e=>e.id===phone.self).map(e=>({active:e.active,why:e.why,health:e.health}))}));
    }
   }
  }
  if(entered&&!heldCapture&&!pendingShot&&latest){
   const row=latest,rev=row[4];
   const x=state[0].rows.find(r=>r.r[4]===rev&&r.active&&r.drawn&&r.rigDrawn);
   const y=state[1].rows.find(r=>r.r[4]===rev&&!r.active&&r.drawn&&r.rigDrawn);
   if(x&&y){
    assert.deepEqual(x.r,row);assert.deepEqual(y.r,row);assert.deepEqual(x.blockedLease,y.blockedLease);assert.ok(x.blockedLease[1]>0,'real occupied lease throughout both renders');
    const [a,b]=await Promise.all([shotWhileHeld(phone,x),shotWhileHeld(desktop,y)]);
    if(a&&b&&latest[4]===rev){
     const live=await Promise.all(clients.map(v=>v.p.evaluate(()=>({row:window.__traffic.sharedMoving().row,active:window.__cityWanted.active,lease:window.__cityCurbCars?.rows?.find(r=>r[0]==='curb-0')?.slice(0,6)}))));
     if(live.every((v,i)=>v.row?.[4]===rev&&v.active===(i===0)&&JSON.stringify(v.lease)===JSON.stringify(x.blockedLease))){
      assert.deepEqual(live.map(v=>v.row),[row,row]);pendingShot={x,y,shots:[a,b]};
      assert.ok(probe.connected);await new Promise((resolve,reject)=>probe.send({op:'captured-held',revision:rev},err=>err?reject(err):resolve()));
     }
    }
   }
  }
  if(pendingShot&&stale===pendingShot.x.r[4]){pendingShot=null;stale=null;}
  if(pendingShot&&confirmed===pendingShot.x.r[4]){
   heldCapture=pendingShot;pendingShot=null;deadline=Date.now()+55000;await setStage('resume',heldCapture.x.r[4]);
   console.log('Matched actual native held screenshot revision acknowledged by occupied raw fixture',JSON.stringify({at:Date.now(),heldElapsedMs:Date.now()-firstHeldAt,rev:heldCapture.x.r[4],colors:heldCapture.shots.map(v=>v.colors)}));
  }
  if(heldCapture&&state.every(c=>c.rows.some(r=>r.drawn&&r.rigDrawn&&r.r[4]>heldCapture.x.r[4]&&r.r[5]==='rolling-passive'))){chosen={state,...heldCapture};break;}
  if(probe.exitCode!==null&&probe.exitCode!==0)assert.fail(trace);await new Promise(r=>setTimeout(r,200));
 }
 if(!chosen)console.log('native held/resume diagnostics',JSON.stringify({heldCapture:heldCapture?.x?.r,heldRevision,entered,raw:trace,events:clients.map(c=>c.events.filter(e=>e.id===c.self).map(e=>({active:e.active,why:e.why,health:e.health}))),clients:(await get(heldCapture?'resume':'held')).map(c=>({counts:c.counts,held:c.heldCandidates.slice(-5).map(r=>({r:r.r,view:r.view,drawn:r.drawn,rigDrawn:r.rigDrawn,active:r.active})),rows:c.rows.map(r=>({r:r.r,active:r.active,drawn:r.drawn,rigDrawn:r.rigDrawn,slot:r.draw.slot,blockedSlot:r.blockedSlot}))}))}));
 assert.ok(chosen,'both native clients must render a common authoritative held revision, capture matching frames and later same named actor rolling');
 for(const [i,c] of chosen.state.entries()){const row=c.rows[0];assert.ok(row.r[4]>chosen.x.r[4]&&row.r[5]==='rolling-passive'&&row.drawn&&row.rigDrawn);assert.deepEqual(row.r,clients[i].rows.get(row.r[4]));assert.equal(row.driver,SHARED_COURIER_DRIVER.id);assert.equal(row.r[0],chosen.x.r[0]);assert.equal(row.labelVisible,false,'nameplate disappears when real actor rolls after clearance');}
 // Preserve real screenshots and exact projected hit elements even if a
 // later hard visual requirement fails; never waive the failure.
 for(const [i,s] of [chosen.x,chosen.y].entries()){
   const artifact=chosen.shots[i];console.log('Actual held nameplate projected evidence',JSON.stringify({touch:clients[i].touch,revision:s.r[4],nameplate:s.nameplate}));
   if(process.env.COURIER_SHOTS){await mkdir(process.env.COURIER_SHOTS,{recursive:true});await writeFile(process.env.COURIER_SHOTS+'/'+(i===0?'phone-active':'desktop-passive')+'-'+s.r[4]+'.png',artifact.png);}
 }
 for(const [i,s] of [chosen.x,chosen.y].entries()){
   assert.deepEqual(s.r,clients[i].rows.get(s.r[4]));assert.equal(s.r[0],SHARED_TRAFFIC.id);assert.equal(s.driver,SHARED_COURIER_DRIVER.id);assert.equal(s.r[6],s.driver);
   assert.equal(s.groups,1);assert.equal(s.original,true);assert.equal(s.simHas,false);assert.equal(s.loanerHas,false);assert.equal(s.pedestrian,0);assert.equal(s.ambient,0);assert.ok(s.ambientTotal>0);assert.equal(s.routeOK,true);assert.equal(s.contactOff,true);assert.equal(s.brake,1);
   assert.ok(s.labelDrawn&&s.nameplate?.visible&&s.labelVisible,'actual in-world held nameplate drawn in same renderer frame');assert.equal(s.nameplate.detail,'Waiting for lane');assert.equal(s.nameplate.count,1,'one reused nameplate only');assert.deepEqual(s.nameplate.atlas,[384,96]);assert.ok(s.nameplate.unobscured,'held world nameplate not behind current HUD');
   assert.ok(s.nameplate.x0>=0&&s.nameplate.y0>=0&&s.nameplate.x1<=s.viewport[0]&&s.nameplate.y1<=s.viewport[1],'held nameplate fits actual view');
   assert.ok(s.nameplate.x1-s.nameplate.x0>=50&&s.nameplate.y1-s.nameplate.y0>=12,'held nameplate has readable screen footprint');assert.ok(Math.abs(s.nameplate.position[1]-1.9)<.01&&Math.hypot(s.nameplate.position[0]-(s.car[0]+Math.sin(s.r[3])*.35),s.nameplate.position[2]-(s.car[1]+Math.cos(s.r[3])*.35))<.05,'nameplate attached to actual front cabin, not screen');
   assert.equal(s.blockedLease[0],'curb-0');assert.ok(Number.isInteger(s.blockedSlot)&&s.blockedSlot!==s.draw.slot,'two distinct actual drawn vehicle slots in the same scene');
   assert.ok(Math.hypot(s.driverPosition[0]-s.car[0],s.driverPosition[2]-s.car[1])<.2);
   assert.ok(Math.hypot(s.pose[0]-chosen.state[i].initial[0],s.pose[2]-chosen.state[i].initial[2])<.25,'same world position');
   const artifact=chosen.shots[i];assert.ok(artifact.png.length>10000&&artifact.colors>8);
   assert.deepEqual(clients[i].errors,[]);assert.ok(!clients[i].requests.some(m=>m.op==='courier-stop'),'no contact granted or suggested by base traffic');
 }
 const result=await probeResult;assert.equal(result.code,0,result.trace);
 console.log('Actual common native held revision, active phone and passive desktop, same seated driver and resumed actor',JSON.stringify([chosen.x,chosen.y]));
}finally{if(probe?.exitCode===null)probe.kill();await browser.close();}
