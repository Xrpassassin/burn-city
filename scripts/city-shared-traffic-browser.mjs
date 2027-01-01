// Actual rendered city, two browser clients and native reconnect. No game
// packets or poses fabricated; initial location uses the normal share URL.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:8382';
// Physical viewers are separate browser processes, not two software WebGL
// contexts competing for a single process's compositor. Both remain live.
const launch=()=>chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const browsers=[];
const players=[];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function open(touch){
  const browser=await launch();browsers.push(browser);
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),errors=[],frames=new Map(),connections=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'&&/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/i.test(m.text()))errors.push(m.text());});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    const conn={epoch:connections.length+1,closed:null,welcome:null,rows:new Map()};
    connections.push(conn);ws.on('close',()=>conn.closed=Date.now());
    ws.on('framereceived',({payload})=>{try{
      const m=JSON.parse(payload),r=m.movingTraffic?.[0];
      if(r?.[0]==='xrp-courier-1'&&Number.isInteger(r[4])){frames.set(r[4],r);conn.rows.set(r[4],r);}
      if(m.t==='w'){conn.welcome={id:m.id,room:m.room,revision:r?.[4],at:Date.now()};console.log('actual traffic welcome',JSON.stringify({touch,...conn.welcome}));}
    }catch{}});
  });
  players.push({c,p,touch,errors,frames,connections});
  // Same supported cold-boot fixture as the shared-resident and Wanted
  // native suites. These two software WebGL contexts need the real street
  // scene, fleet meshes, controls and room, not optional PMREM/external feeds.
  // Keep normal loader fade and the original 120s real readiness gate.
  const started=Date.now(),bootFlags={mode:'explore',pos:'0,48,0',q:'low',noguide:'1',traffictest:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin};
  await p.goto(origin+'/?'+new URLSearchParams(bootFlags),{waitUntil:'domcontentloaded'});
  const boot=()=>p.evaluate(()=>{const l=document.querySelector('#loader'),c=window.__city,t=window.__traffic;return {visibility:document.visibilityState,focus:document.hasFocus(),ready:window.__ready||false,loader:l?getComputedStyle(l).visibility:null,loaderDone:l?.classList.contains('done')??null,loaderText:document.getElementById('ltxt')?.textContent,elapsedMs:Math.round(performance.now()),compiledMs:Math.round(window.__compiledMs||0),readyMs:Math.round(window.__readyMs||0),tier:c?.TIER,environment:!!c?.S.environment,fleet:t?.stats?.()?.streetFleet,sharedOn:t?.sharedMoving?.()?.on??null,draw:t?.sharedMoving?.()?.draw??null};});
  const initial=await boot();
  console.log('traffic boot',JSON.stringify({touch,...initial}));
  if(initial.visibility!=='visible')await p.bringToFront();
  try{
    await p.waitForFunction(()=>window.__traffic?.ready&&window.__traffic.stats().streetFleet==='ready'&&window.__cityMovingTrafficEnabled===true&&window.__traffic.sharedMoving?.().on&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000,polling:100});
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
function readRendered(minRevision=0){
    const t=window.__traffic,s=t?.sharedMoving?.(),r=s?.row;
    if(!s?.on||!s.draw||!r||s.revision!==r[4]||s.revision<=minRevision)return false;
    const mesh=window.__city.S.getObjectByName(s.draw.mesh);
    if(!mesh?.visible||mesh.count<=s.draw.slot||!mesh.geometry.attributes.paintMask)return false;
    const a=mesh.instanceMatrix.array,i=s.draw.slot*16,xyz=[a[i+12],a[i+13],a[i+14]];
    if(Math.hypot(xyz[0]-s.x,xyz[2]-s.z)>.03||Math.hypot(xyz[0]-r[1],xyz[2]-r[2])>2.3)return false;
    const forward=[a[i+8],a[i+10]];
    if(Math.abs(forward[0]-Math.sin(s.yaw))>.01||Math.abs(forward[1]-Math.cos(s.yaw))>.01)return false;
    return {row:r,revision:s.revision,xyz,yaw:s.yaw,mesh:mesh.name,slot:s.draw.slot,ambientOnReserved:s.ambientOnReserved,simHas:t.sim().cars.some(v=>v.id===s.id),loanerHas:t.loaners?.cars?.some(v=>v.id===s.id)||false,original:t.sharedMovingActor===window.__sharedMovingOriginal,player:window.__city.P.pos.toArray(),active:window.__cityWanted.active};
 }
function checkSample(s,p){
  const client=players.find(v=>v.p===p);assert.deepEqual(client.frames.get(s.revision),s.row,'actual drawn revision came from room wire');assert.equal(s.mesh,'street-fleet-0');assert.equal(s.ambientOnReserved,0);
  assert.equal(s.simHas,false);assert.equal(s.loanerHas,false);assert.equal(s.original,true);assert.equal(s.active,false);
  return s;
}
async function sample(p,minRevision=0){
  let handle;try{handle=await p.waitForFunction(readRendered,minRevision,{timeout:90000,polling:100});}catch(e){console.log('moving sample diagnostic',JSON.stringify(await p.evaluate(()=>({on:window.__traffic.sharedMoving(),current:window.__cityMovingTraffic,visible:document.visibilityState,online:navigator.onLine,player:window.__city.P.pos.toArray()}))));throw e;}
  return checkSample(await handle.jsonValue(),p);
}
async function reconnect(player,observer,before){
  const {c,p,connections}=player;await p.bringToFront();
  const old=connections.at(-1),other=observer.connections.at(-1);assert.ok(old?.welcome&&other?.welcome&&!old.closed&&!other.closed);
  const dev=await c.newCDPSession(p);let offline=false;
  try{
    await dev.send('Network.enable');
    // Observe the actual original socket; the test never closes it.
    await p.evaluate(()=>{
      window.__movingClose=null;
      window.__cityNet.ws.addEventListener('close',()=>{window.__movingClose={row:window.__cityMovingTraffic,enabled:window.__cityMovingTrafficEnabled,awaitWelcome:window.__cityMovingTrafficAwaitWelcome};},{once:true});
    });
    await dev.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});offline=true;
    await p.waitForFunction(()=>!navigator.onLine&&window.__cityMovingTrafficEnabled===true&&window.__cityMovingTraffic===null&&window.__cityMovingTrafficAwaitWelcome===true&&!window.__traffic.sharedMoving().on&&window.__traffic.sharedMoving().draw===null,null,{timeout:30000,polling:100});
    const absent=await p.evaluate(()=>({socket:window.__cityNet.ws?.readyState??null,row:window.__cityMovingTraffic,...window.__traffic.sharedMoving(),original:window.__traffic.sharedMovingActor===window.__sharedMovingOriginal}));
    assert.equal(absent.original,true);assert.equal(absent.ambientOnReserved,0);
    console.log('actual offline moving car hidden before automatic reconnect',JSON.stringify(absent));
    await dev.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});offline=false;
    await p.waitForFunction(()=>navigator.onLine,null,{timeout:10000,polling:100});
    const closeState=await p.waitForFunction(()=>window.__movingClose||false,null,{timeout:15000,polling:100}).then(h=>h.jsonValue());
    assert.deepEqual(closeState,{row:null,enabled:true,awaitWelcome:true});
    const until=Date.now()+15000;while(Date.now()<until&&(!old.closed||!Array.from(other.rows.keys()).some(k=>k>before.revision)))await new Promise(r=>setTimeout(r,100));
    assert.ok(old.closed&&!other.closed&&Array.from(other.rows.keys()).some(k=>k>before.revision),'observer room advances while phone reconnects automatically');
  }finally{
    if(offline)await dev.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});
    await dev.detach();
  }
  const after=await sample(p,before.revision),fresh=connections.at(-1);
  assert.ok(fresh.epoch>old.epoch&&fresh.welcome?.room==='xrpl'&&fresh.welcome.at>=old.closed&&fresh.rows.has(after.revision));
  assert.deepEqual(fresh.rows.get(after.revision),after.row);
  assert.ok(after.revision>before.revision&&dist(after.player,before.player)<.25);
  assert.equal(connections.filter(conn=>conn.epoch>old.epoch&&conn.welcome).length,1,'one fresh welcomed socket');
  console.log('actual automatic moving car fresh welcome',JSON.stringify({before:before.revision,after:after.revision,oldEpoch:old.epoch,newEpoch:fresh.epoch,welcome:fresh.welcome,original:after.original,observerRevision:[...other.rows.keys()].at(-1)}));
}
try{
  await open(false);
  const originalObserver=players[0].connections.at(-1),beforePhone=[...originalObserver.rows.keys()].at(-1);
  assert.ok(originalObserver.welcome&&!originalObserver.closed&&Number.isInteger(beforePhone));
  await open(true);
  const [a,b]=players;
  assert.equal(a.connections.length,1,'first actual observer session remains connected throughout phone boot');
  assert.equal(a.connections[0],originalObserver);assert.equal(originalObserver.closed,null);
  assert.ok([...originalObserver.rows.keys()].some(k=>k>beforePhone),'first actual observer wire advanced during phone boot');
  console.log('First actual observer still connected after independent phone boot',JSON.stringify({beforePhone,afterPhone:[...originalObserver.rows.keys()].at(-1),welcome:originalObserver.welcome}));
  const first=await Promise.all([sample(a.p),sample(b.p)]);
  console.log('actual existing fleet model first samples',JSON.stringify(first));
  const next=await Promise.all(players.map(async (v,i)=>{
    await v.p.waitForFunction(rev=>window.__cityMovingTraffic?.[4]>rev+2,first[i].revision,{timeout:15000});
    return sample(v.p,first[i].revision+2);
  }));
  for(let i=0;i<2;i++){assert.ok(next[i].revision>first[i].revision);assert.ok(dist(next[i].xyz,first[i].xyz)>.2);assert.ok(dist(next[i].player,first[i].player)<.25);}
  console.log('actual existing fleet model motion',JSON.stringify(next));
  // Find an actual rendered revision common to both contexts without
  // driving or changing cameras. The wire rows also overlap exactly.
  const rendered=players.map((_,i)=>new Map([[first[i].revision,first[i]],[next[i].revision,next[i]]]));
  // Two software-rendered contexts may each skip poses between remote
  // polling calls. Collect actual instance-matrix evidence every rendered
  // frame in each client; do not fabricate messages or demand simultaneous
  // host-side calls. The exact common revision and wire/matrix gates remain.
  await Promise.all(players.map(v=>v.p.evaluate(`(() => {
    const read = ${readRendered.toString()}; const samples = new Map();
    window.__trafficTestCapture = {samples,active:true};
    function record(){ if(!window.__trafficTestCapture.active)return;
      const row = read(); if(row){samples.set(row.revision,row);if(samples.size>512)samples.delete(samples.keys().next().value);}
      requestAnimationFrame(record);
    }
    requestAnimationFrame(record);
  })()`)));
  const deadline=Date.now()+120000;
  let commonDraw=[];
  try{
    while(Date.now()<deadline){
      commonDraw=[...rendered[0].keys()].filter(k=>rendered[1].has(k));if(commonDraw.length)break;
      const captured=await Promise.all(players.map(v=>v.p.evaluate(()=>[...window.__trafficTestCapture.samples.values()])));
      for(let i=0;i<2;i++)for(const row of captured[i])rendered[i].set(row.revision,checkSample(row,players[i].p));
      await new Promise(r=>setTimeout(r,150));
    }
  }finally{await Promise.all(players.map(v=>v.p.evaluate(()=>{window.__trafficTestCapture.active=false;})));}
  assert.ok(commonDraw.length,'same rendered shared revision visible on both actual clients');
  const same=commonDraw[0],left=rendered[0].get(same),right=rendered[1].get(same);
  assert.deepEqual(left.row,right.row);assert.ok(dist(left.xyz,right.xyz)<2.3);
  console.log('same rendered moving identity',JSON.stringify({revision:same,left,right}));
  await reconnect(b,a,await sample(b.p));
  const common=[...a.frames.keys()].filter(k=>b.frames.has(k));assert.ok(common.length>2);
  for(const k of common)assert.deepEqual(a.frames.get(k),b.frames.get(k));
  assert.ok(new Set(common.map(k=>a.frames.get(k).slice(1,3).join(','))).size>2,'same room car traverses actual lane');
  for(const v of players)assert.deepEqual(v.errors,[]);
  console.log('One dedicated moving street sedan; '+common.length+' exact shared revisions, real model/poses on desktop and phone, reconnect safe, no duplicate or player displacement.');
}finally{await Promise.all(browsers.map(browser=>browser.close()));}
