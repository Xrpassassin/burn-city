// Actual room server, canonical curb lease and two independent native views.
// No injected NPC position, fabricated car, accelerated clock, or new event.
import A from 'node:assert/strict';
import WebSocket from 'ws';
import {chromium} from 'playwright';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';
import {WEST_CURB,WEST_FAR,westCrossingRow,westPoint} from '../client/js/city-officer-crossing-core.mjs';
import {mkdirSync} from 'node:fs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8386').origin;
A.equal(new URL(origin).hostname,'127.0.0.1');
const native=process.env.WEST_NATIVE==='1',shots=process.env.WEST_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms)),sockets=[],browsers=[],views=[];
const send=(c,m)=>c.ws.send(JSON.stringify(m));
async function wait(fn,why,ms=120000){const due=Date.now()+ms;while(Date.now()<due){const q=fn();if(q)return q;await delay(40);}A.fail(why);}
const officer=m=>m?.residents?.find(r=>r[0]==='rowan-hale');
function raw(city='xrpl'){
 const c={ws:new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+city),closed:false,rows:new Map(),events:[],w:null,s:null};sockets.push(c);
 c.ws.on('close',()=>c.closed=true);
 c.ws.on('message',payload=>{const m=JSON.parse(payload);if(m.t==='w')c.w=m;if(m.t==='s')c.s=m;const r=officer(m);if(r)c.rows.set(r[6],r);
  if(['wanted','cv','wanted-correct'].includes(m.t))c.events.push(m);});return c;
}
const ground=(c,x,z)=>({t:'p',x,y:0,z,r:0,md:'w',layoutV:c.w?.fightLayout?.v});
const lease=(c,id='curb-3')=>c.s?.cv?.find(v=>v[0]===id);
async function open(touch){
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});browsers.push(b);
 const ctx=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.6,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await ctx.newPage(),v={p,ctx,touch,rows:new Map(),w:null,s:null,events:[],errors:[]};views.push(v);
 p.on('pageerror',e=>v.errors.push(e.message));
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
  ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),r=officer(m);if(r)v.rows.set(r[6],r);if(m.t==='w')v.w=m;if(m.t==='s')v.s=m;if(m.t==='wanted')v.events.push(m);}catch{}});});
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'-55.5,5.6,1.0':'-56.5,7.5,0.83',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,traffic:'1',traffictest:''}),{waitUntil:'commit',timeout:120000});
 await p.bringToFront();await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__traffic?.ready&&window.__cityCitizens.agents.some(a=>a.named?.id==='rowan-hale'&&a.authorityBound)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 await p.evaluate(()=>{
   const trace=window.__westTrace=[],city=window.__city,composer=city.comp,render=composer.render;
   composer.render=function(...args){
    const c=window.__cityCitizens?.agents.find(a=>a.named?.id==='rowan-hale'),mesh=c?.slot?.root?.getObjectByProperty('isSkinnedMesh',true);
    const old=mesh?.onAfterRender;let drawn=false;if(mesh)mesh.onAfterRender=function(...a){drawn=true;old?.apply(this,a);};
    let result;try{result=render.apply(this,args);}finally{if(mesh)mesh.onAfterRender=old;}
    if(c?.authorityBound&&trace.length<4096)trace.push({at:window.__cityCitizens.socialFrameAt,completedAt:performance.now(),revision:c.sharedResidentRevision,x:c.x,z:c.z,distance:c.westVisualDistance,gait:c.walkWeight||0,tag:c.tag?.textContent,rig:!!mesh&&drawn&&c.slot.root.visible,root:c.slot?.root.position.toArray(),active:!!window.__cityWanted?.active,localCross:window.__traffic?.sharedWestCrossing||null});
    return result;
   };
 });
 console.log('actual native view ready',JSON.stringify({touch,row:officer(v.w),errors:v.errors}));return v;
}
async function frameCrossing(v){
 const {p,ctx}=v;
 const player=await p.evaluate(()=>window.__city.P.pos.toArray());
 // Real player-facing input on BOTH devices; the default desktop follow
 // distance can place the far sidewalk just outside the ordinary low-tier
 // rig retention radius (14*1.18m), even while the officer is still visible
 // as the far instanced model. Never override camera pose or LOD selection.
 if(!v.touch){
   const pt=await p.evaluate(()=>{const x=Math.round(innerWidth*.5),y=Math.round(innerHeight*.44);return {x,y,canvas:document.elementFromPoint(x,y)===window.__city.R.domElement};});
   A.ok(pt.canvas,'actual desktop canvas area for native wheel');
   await p.mouse.move(pt.x,pt.y);for(let i=0;i<6;i++)await p.mouse.wheel(0,-180);
   await p.waitForFunction(()=>{const c=window.__city;const d=Math.hypot(c.C.position.x-c.P.pos.x,c.C.position.z-c.P.pos.z);return d>=2.25&&d<2.8},null,{timeout:15000});
 }else{
   // Real two-finger mobile zoom; bring the existing low-tier rig radius
   // into range of both sidewalks without raising renderer budgets.
   const dev=await ctx.newCDPSession(p);
   try{
     const y=await p.evaluate(()=>[380,420,460,500].find(y=>[40,155,195,355].every(x=>document.elementFromPoint(x,y)===window.__city.R.domElement)));
     A.ok(y,'actual canvas area for native pinch');
     const sendTouch=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
     await sendTouch('touchStart',[{x:155,y,id:1}]);await sendTouch('touchStart',[{x:155,y,id:1},{x:195,y,id:2}]);
     await sendTouch('touchMove',[{x:40,y,id:1},{x:355,y,id:2}]);await sendTouch('touchEnd',[]);
     await p.waitForFunction(()=>{const c=window.__city;const d=Math.hypot(c.C.position.x-c.P.pos.x,c.C.position.z-c.P.pos.z);return d>=2.25&&d<2.8},null,{timeout:15000});
     // Left-drag rotates west another .22rad; keep the actual far
     // sidewalk in the phone's narrow field without moving the player.
     await sendTouch('touchStart',[{x:195,y,id:3}]);await sendTouch('touchMove',[{x:151,y,id:3}]);await sendTouch('touchEnd',[]);
     await p.waitForFunction(()=>{const c=window.__city,d=c.C.getWorldDirection(c.C.position.clone());return d.x<-.8&&d.z<-.3},null,{timeout:10000});
   }finally{await dev.detach();}
 }
 // Both actual legal endpoints and the whole straight crossing between
 // them must be in the current ordinary frustum AND within the unretained
 // low-tier near radius. This is a stronger gate than relying on a slot
 // retained from the near sidewalk. No fabricated actor or camera state.
 const points=[westPoint(WEST_CURB),westPoint(WEST_FAR)].map(({x,z})=>({x,z}));
 const framed=await p.waitForFunction(async points=>{
   const THREE=await import('three'),c=window.__city,cam=c.C,budget=window.__cityCitizens.stats?.budget;
   if(budget?.nearR!==14)return false;
   cam.updateMatrixWorld(true);
   const projected=points.map(({x,z})=>({x,z,d:Math.hypot(x-cam.position.x,z-cam.position.z),body:new THREE.Vector3(x,1.1,z).project(cam).toArray(),tag:new THREE.Vector3(x,2.15,z).project(cam).toArray()}));
   if(projected.some(q=>q.d>=budget.nearR-.15||[q.body,q.tag].some(ndc=>ndc.some(x=>!Number.isFinite(x))||Math.abs(ndc[0])>=.98||Math.abs(ndc[1])>=.98||Math.abs(ndc[2])>=1)))return false;
   return {projected,camera:cam.position.toArray(),player:c.P.pos.toArray(),budget,framedAt:performance.now()};
 },points,{timeout:15000}).then(h=>h.jsonValue());
 A.ok(Math.hypot(framed.player[0]-player[0],framed.player[2]-player[2])<.05,'actual framing does not move the passive observer');
 v.framedAt=framed.framedAt;
 console.log('actual low-tier west crossing framing',JSON.stringify({touch:v.touch,...framed}));
}

try{
 const observer=raw(),driver=raw(),sol=raw('solana'),sui=raw('sui');
 const boots=native?Promise.all([open(false),open(true)]):Promise.resolve([]);
 await wait(()=>[observer,driver,sol,sui].every(x=>x.w),'all actual welcomes');
 A.ok(!officer(sol.w)&&!officer(sui.w));
 send(observer,ground(observer,-57,8));
 const bay=CITY_CURB_FLEET[3],p=ground(driver,bay.x+2.15*Math.cos(bay.yaw),bay.z-2.15*Math.sin(bay.yaw));
 send(driver,p);
 // Start a genuine existing lease only once the officer is already on the
 // actual west path; this keeps the owner's ordinary wanted clock independent.
 await wait(()=>{const r=westCrossingRow(officer(observer.s));return r?.[9]==='walk'&&r[10]>=55;},'officer walks actual city route');
 send(driver,p);await delay(400);send(driver,{t:'wanted',op:'street-start',origin:{x:p.x,y:p.y,z:p.z},layoutV:p.layoutV});
 await wait(()=>driver.events.some(e=>e.t==='wanted'&&e.active&&e.id===driver.w.id),'real active lease driver');
 send(driver,p);await delay(400);send(driver,{t:'cv',op:'claim-active',id:bay.id});
 await wait(()=>driver.events.some(e=>e.t==='cv'&&e.op==='granted'&&e.id===bay.id),'real authored pickup grant');
 await delay(1400);
 const drive=(x,z,yaw=bay.yaw)=>send(driver,{...p,x,z,cv:[x,z,yaw]});
 // Accepted actual driver moves through the existing lane, not teleport:
 // each ordinary pose is within server reach, on the canonical map and lease.
 drive(-63,-1);await delay(450);await wait(()=>Math.abs(lease(observer)?.[2]+63)<.05&&Math.abs(lease(observer)?.[3]+1)<.05,'first accepted actual lease pose');
 drive(-62,4);await delay(450);await wait(()=>Math.abs(lease(observer)?.[2]+62)<.05&&Math.abs(lease(observer)?.[3]-4)<.05,'pickup physically occupies real crossing');
 const keep=setInterval(()=>drive(-62,4),350);
 let waited,openViews;
 try{
   waited=await wait(()=>{const r=westCrossingRow(officer(observer.s));return r?.[9]==='wait'&&r[11]===1?r:null;},'real officer waits at west sidewalk');
   A.equal(waited[10],WEST_CURB);A.equal(waited[5],0);
   if(native){openViews=await boots;await Promise.all(openViews.map(frameCrossing));}
   // Both actual views receive and draw that same fixed stationary row.
   const ready=async v=>v.p.waitForFunction(({rev,framedAt})=>window.__westTrace?.some(q=>q.completedAt>=framedAt&&q.revision===rev&&q.rig&&Math.hypot(q.x+58,q.z-4)<.4&&q.tag?.includes('Waiting at the west crossing')&&q.gait<.2),{rev:waited[6],framedAt:v.framedAt},{timeout:35000});
   if(native){try{await Promise.all(openViews.map(ready));}catch(e){
      console.log('native wait diagnostic',JSON.stringify(await Promise.all(openViews.map(async v=>({touch:v.touch,wire:officer(v.s),trace:await v.p.evaluate(()=>({player:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),recent:window.__westTrace.slice(-12),tag:window.__cityCitizens.agents.find(a=>a.named?.id==='rowan-hale')?.tag?.textContent,localGraph:window.__traffic.sim?.().G.juncs.filter(j=>Math.hypot(j.x+62,j.z)<.2).map(j=>({x:j.x,z:j.z,signal:j.signal,walks:j.xw}))}))})))));
      if(shots)await Promise.all(openViews.map(v=>v.p.screenshot({path:shots+'/'+(v.touch?'phone':'desktop')+'-failed-wait.png'}).catch(()=>{})));throw e;
   }}else await delay(2500);
   A.deepEqual(officer(observer.s),waited);A.deepEqual(officer(driver.s),waited);
   A.equal(lease(observer)[1],driver.w.id);
   console.log('real occupied crosswalk, identical waiting receipt',JSON.stringify({waited,lease:lease(observer),native}));
   if(shots&&native)await Promise.all(openViews.map(v=>v.p.screenshot({path:shots+'/'+(v.touch?'phone':'desktop')+'-wait.png'})));
 }finally{clearInterval(keep);}
 // Leave the actual crossing on the same real seat. A blocked move back
 // during admission must be corrected, never commit the occupied pose.
 await delay(500);drive(-62,9);await delay(550);await wait(()=>Math.abs(lease(observer)?.[3]-9)<.05,'actual lease physically clears west crossing');
 const booked=await wait(()=>{const r=westCrossingRow(officer(observer.s));return r?.[9]==='cross'&&r[11]===1?r:null;},'real crossing admitted after actual clear');
 const prior=lease(observer).slice(0,6),events=driver.events.length;
 drive(-62,4);
 await wait(()=>driver.events.slice(events).some(e=>e.t==='cv'&&e.op==='correct'&&e.id===bay.id),'actual crossing reservation rejects conflicting lease');
 A.deepEqual(lease(observer).slice(0,6),prior);
 const late=raw();await wait(()=>late.w,'late actual room welcome');
 const lateRow=westCrossingRow(officer(late.w));A.ok(lateRow?.[9]==='cross'&&lateRow[11]===1);
 const lateCommon=await wait(()=>[...late.rows.values()].find(r=>r[6]>=lateRow[6]&&observer.rows.has(r[6])&&r[9]==='cross'&&r[11]===1),'existing peer and late welcome converge on a common actual crossing revision',4000);
 A.deepEqual(observer.rows.get(lateCommon[6]),lateCommon);
 console.log('late client actual crossing authority',JSON.stringify({lateRow,lateCommon}));
 const homeKeep=setInterval(()=>drive(-62,9),350);
 try{
   const arrived=await wait(()=>{const r=westCrossingRow(officer(observer.s));return r?.[9]==='far-rest'&&r[11]===1?r:null;},'actual officer crosses to opposite sidewalk',22000);
   A.equal(arrived[10],WEST_FAR);A.equal(arrived[5],0);A.equal(arrived[1],-66.5);
   const same=[...observer.rows].filter(([k,r])=>r[8]==='aion-west-crossing'&&driver.rows.has(k));
   for(const [k,r] of same)A.deepEqual(driver.rows.get(k),r);
   const moved=[...observer.rows.values()].filter(r=>r[8]==='aion-west-crossing'&&r[9]==='cross'&&r[11]===1);
   A.ok(moved.length>8);for(let i=1;i<moved.length;i++)A.ok(Math.abs(moved[i][10]-moved[i-1][10])<=.6);
   if(native){
     const results=await Promise.all(openViews.map(async v=>{
      try{await v.p.waitForFunction(rev=>window.__westTrace?.some(q=>q.revision===rev&&q.rig&&Math.hypot(q.x+66.5,q.z-4.2)<.45&&q.tag?.includes('Checking the west sidewalk')),arrived[6],{timeout:22000});}catch(e){
       console.log('native arriving-side diagnostic',JSON.stringify({touch:v.touch,arrived,trace:await v.p.evaluate(()=>({player:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),trace:window.__westTrace.slice(-70)}))}));
       if(shots)await v.p.screenshot({path:shots+'/'+(v.touch?'phone':'desktop')+'-failed-exit.png'}).catch(()=>{});throw e;
      }
      const trace=await v.p.evaluate(()=>window.__westTrace);
      const frames=trace.filter(q=>q.rig&&q.revision>=waited[6]&&q.revision<=arrived[6]);
      const walk=frames.filter(q=>q.distance>WEST_CURB+.3&&q.distance<WEST_FAR-.3&&q.gait>.1&&q.tag?.includes('Crossing the ring road')&&q.localCross);
      A.ok(walk.length>=2,'native actual skinned officer walks and local traffic receives same crosswalk occupancy');
      A.ok(frames.every(q=>!q.active&&q.root&&Math.hypot(q.root[0]-q.x,q.root[2]-q.z)<.1));
      for(let i=1;i<frames.length;i++)A.ok(Math.hypot(frames[i].x-frames[i-1].x,frames[i].z-frames[i-1].z)<=1.6*(frames[i].at-frames[i-1].at)/1000+.06,'completed actual native frame speed bound: '+JSON.stringify([frames[i-1],frames[i]]));
      for(const q of walk){const wire=v.rows.get(q.revision);A.ok(wire&&wire[9]==='cross'&&wire[11]===1);A.deepEqual(observer.rows.get(q.revision),wire);}
      A.ok(!v.events.some(e=>e.active&&e.id===v.w.id));A.deepEqual(v.errors,[]);
      return {touch:v.touch,waited:frames.find(q=>q.revision===waited[6]&&q.completedAt>=v.framedAt&&q.gait<.2),walk:walk.slice(0,3),arrived:frames.findLast(q=>q.revision===arrived[6])};
     }));
     console.log('actual native occupied-to-clear crossing',JSON.stringify(results));
     if(shots)await Promise.all(openViews.map(v=>v.p.screenshot({path:shots+'/'+(v.touch?'phone':'desktop')+'-exit.png'})));
   }
   console.log('actual lease clearance and same authoritative crossing, passive/cross-chain isolated',JSON.stringify({booked,arrived,prior,common:same.length,native}));
 }finally{clearInterval(homeKeep);}
 A.ok(!observer.events.some(e=>e.active&&e.id===observer.w.id)&&!late.events.some(e=>e.active&&e.id===late.w.id)&&!officer(sol.s)&&!officer(sui.s));
 // Ordinary disconnect releases the real existing lease and resets its bay;
 // the remaining passive observers receive actual reverse crossing/exit.
 driver.ws.close();await wait(()=>driver.closed,'real driver disconnected');
 await wait(()=>!lease(observer),'existing released lease restored its original off-zone bay');
 const returnStart=await wait(()=>{const r=westCrossingRow(officer(observer.s));return r?.[9]==='cross'&&r[11]===-1?r:null;},'same officer returns across after actual lease-holder disconnect',20000);
 const returned=await wait(()=>{const r=westCrossingRow(officer(observer.s));return r?.[9]==='walk'&&r[11]===-1&&r[10]<=WEST_CURB?r:null;},'same officer exits reverse crossing',20000);
 await wait(()=>late.rows.has(returned[6]),'late passive observes actual return');A.deepEqual(late.rows.get(returned[6]),returned);
 console.log('actual late welcome, lease-holder disconnect and same reverse crossing clearance',JSON.stringify({lateRow,returnStart,returned}));
 // Empty XRPL rooms share the existing process-local resident lifetime.
 // No live leases or reservations may leak into a new room.
 await Promise.all(browsers.map(b=>b.close()));observer.ws.close();late.ws.close();
 await wait(()=>observer.closed&&late.closed,'old XRPL observers closed');await delay(700);
 const fresh=raw();await wait(()=>fresh.w,'fresh room welcome');
 A.ok(!fresh.w.cv?.length&&officer(fresh.w)?.[0]==='rowan-hale'&&officer(fresh.w)?.[8]!=='aion-west-crossing');
 A.ok(!officer(sol.w)&&!officer(sui.w));console.log('new XRPL room has original officer, no stale reservation or parked lease');
}finally{for(const c of sockets)c.ws.close();await Promise.all(browsers.map(b=>b.close()));}
