// Actual native roadside courier action and shared reaction. No game
// packets or poses fabricated; initial location uses the normal share URL.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const players=[];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function open(touch){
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
      if(r?.[0]==='xrp-courier-1'&&Number.isInteger(r[4])){frames.set(r[4],r);conn.rows.set(r[4],r);}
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
    await p.waitForFunction(()=>window.__traffic?.ready&&window.__traffic.stats().streetFleet==='ready'&&window.__cityMovingTrafficEnabled===true&&window.__cityMovingTraffic?.length===6&&window.__traffic.sharedMoving?.().on&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000,polling:100});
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
 await press(p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000,polling:100});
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
async function contact(actor,observer){
 const {p,touch,events,requests}=actor,other=observer.p;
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
 assert.equal(cueA.revision,a.revision);assert.equal(cueB.revision,b.revision);
 console.log('actual shared visible cue',JSON.stringify({touch,actor:cueA,observer:cueB}));
 if(touch&&process.env.COURIER_SHOTS){await Promise.all([p.screenshot({path:process.env.COURIER_SHOTS+'/phone-stopped.png'}),other.screenshot({path:process.env.COURIER_SHOTS+'/desktop-observer-stopped.png'})]);}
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
 const recovered=await read(p);assert.ok(dist(recovered.player,start.player)<.25);assert.equal((await read(other)).active,false);assert.ok(dist((await read(other)).player,bystander.player)<.25);
 const stand=p.getByRole('button',{name:'Stand down',exact:true});if(touch)await stand.tap();else await stand.click();
 await p.waitForFunction(action=>!window.__cityWanted.active&&window.__city.P.near?.label!==action,action,{timeout:30000,polling:100});assert.ok(dist((await read(p)).player,start.player)<.25);
 console.log('courier recovered and actor stands down in place',JSON.stringify({touch,recovered}));
}
try{
 await open(false);await open(true);
 const [a,b]=players;if(process.env.CONTACT_ACTOR!=='phone')await contact(a,b);if(process.env.CONTACT_ACTOR!=='desktop')await contact(b,a);
 for(const v of players)assert.deepEqual(v.errors,[]);
 console.log('Actual native '+(process.env.CONTACT_ACTOR||'desktop E and phone USE')+' contact accepted, same shared stopped sedan and recovery; no claim, drive, teleport or passive change.');
}finally{await browser.close();}
