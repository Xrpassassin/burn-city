// Native phone actor + desktop passive visitor observe the same existing
// resident's actual civic consequence. No game packet or scene actor is made
// by this test. Public Explore links and normal input controls only.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
const shots=process.env.CIVIC_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const clients=[],contexts=[],wait=120000,delay=ms=>new Promise(r=>setTimeout(r,ms));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const press=({touch},locator)=>touch?locator.tap():locator.click();
async function open(touch){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});contexts.push(c);
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),rows=new Map(),sourceByWitness=new Map(),events=[],requests=[],civic=[],poses=[],errors=[],welcomes=[];
  const client={p,c,touch,rows,sourceByWitness,events,requests,civic,poses,errors,welcomes};clients.push(client);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error|^citylife /i.test(m.text()))errors.push(m.text())});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),row=m.residents?.find(r=>r[0]==='calloway');
      if(row){rows.set(row[6],row);const source=m.residents.find(r=>r[0]==='dex');if(source?.[7]==='startled'&&row[7]==='observing')sourceByWitness.set(row[6],source)}if(m.t==='wanted')events.push(m);if(m.civic)civic.push(m.civic);if(m.t==='w')welcomes.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift()}}catch{}});
  });
  // Reuse the original successful 2.8,55.8 Dex interaction fixture. Both
  // ends of his 4,54..57.5 route are <2.2m from this position, unlike x2.35
  // where the live candidate can vanish between prompt render and touch.
  // Face west toward Calloway; the passive observer looks the same way.
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'2.8,55.8,1.57':'-3,55,1.57',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin,civicsim:'1'}),{waitUntil:'domcontentloaded',timeout:wait});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
  assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(civic.length,'actual civic capability welcome');
  return client;
}
async function zoomPhone(client){
  const {p,c}=client,dev=await c.newCDPSession(p);
  try{
    const y=await p.evaluate(()=>[380,420,460,500].find(y=>[40,155,195,355].every(x=>document.elementFromPoint(x,y)===window.__city.R.domElement)));
    assert.ok(y,'actual canvas area for native pinch');
    const send=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',[{x:155,y,id:1}]);await send('touchStart',[{x:155,y,id:1},{x:195,y,id:2}]);
    await send('touchMove',[{x:40,y,id:1},{x:355,y,id:2}]);await send('touchEnd',[]);
    await p.waitForFunction(()=>{const c=window.__city;const d=Math.hypot(c.C.position.x-c.P.pos.x,c.C.position.z-c.P.pos.z);return d>=2.25&&d<2.8},null,{timeout:15000});
  }finally{await dev.detach()}
}
async function sample(client,state,after=0){
  return client.p.waitForFunction(({state,after})=>{
    const cc=window.__cityCitizens,all=cc?.agents.filter(a=>a.named?.id==='calloway')||[],a=all[0],r=window.__citySharedResidents?.find(r=>r[0]==='calloway'),s=a?.slot;
    if(!r||r[7]!==state||r[6]<=after||a?.sharedResidentRevision!==r[6]||!a.authorityBound||a.hidden||!s?.root.visible||Math.hypot(a.x-r[1],a.z-r[3])>.45)return false;
    const neck=s.bones?.neck,head=s.bones?.head,neckDelta=Math.max(0,...[neck,head].filter(b=>b&&s.saved?.has(b)).map(b=>b.quaternion.angleTo(s.saved.get(b))));
    const delta=n=>{const b=s.bones?.[n];return b&&s.saved?.has(b)?b.quaternion.angleTo(s.saved.get(b)):0;};
    const armDelta=delta('upperarmL'),forearmDelta=delta('forearmL');
    const contact=()=>['handL','handR','footL','footR'].map(n=>s.bones?.[n]?.getWorldPosition(s.root.position.clone()).toArray()||null);
    const yawError=Math.abs(Math.atan2(Math.sin(s.root.rotation.y-r[4]),Math.cos(s.root.rotation.y-r[4])));
    if(state==='observing'&&(a.sharedObserveW<.25||a.sharedWitnessSeq!==r[8]||a.sharedWitnessW<.25||armDelta<.09||forearmDelta<.12||neckDelta<.025||yawError>.4||!a.tag?.textContent.includes('Noticed a disturbance')||a.tag.style.display==='none'||a.bub?.classList.contains('on')))return false;
    if(state==='normal'&&(a.sharedObserveW>.1||a.sharedWitnessW>.1))return false;
    return {count:all.length,dex:cc.agents.filter(a=>a.named?.id==='dex').length,model:a.model,mesh:!!s.root.getObjectByProperty('isSkinnedMesh',true),row:r,xyz:[a.x,a.y,a.z],root:s.root.position.toArray(),yawError,neckDelta,armDelta,forearmDelta,gestureW:a.sharedWitnessW||0,gestureAge:a.sharedWitnessAge||0,contacts:contact(),weight:a.sharedObserveW,tag:a.tag?.textContent,active:window.__cityWanted.active,player:window.__city.P.pos.toArray()};
  },{state,after},{timeout:30000}).then(h=>h.jsonValue());
}
async function activate(actor){
  const p=actor.p;await p.bringToFront();
  const settings=p.getByRole('button',{name:'Settings',exact:true});
  if(await settings.isVisible()){await press(actor,settings);await press(actor,p.getByRole('tab',{name:'Destinations',exact:true}))}
  else await press(actor,p.getByRole('button',{name:'Movement and games',exact:true}));
  await press(actor,p.locator('[data-city-action="infamous"]'));
  await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
  const deadline=Date.now()+15000;
  while(Date.now()<deadline&&(!actor.poses.length||Date.now()-actor.poses.at(-1).at>1200||actor.poses.at(-1).md!=='w'))await delay(100);
  assert.ok(actor.poses.at(-1)?.md==='w'&&Date.now()-actor.poses.at(-1).at<=1200,'fresh native ground pose');
  await press(actor,p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
  await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});
  await p.waitForFunction(()=>window.__city.P.near?.label==='Confront Dex',null,{timeout:60000});
}
// Read only the actual presented native button and existing shared state.
// Capture the TRUSTED event before the real game's touchstart handler; a tap
// on a stale prompt or different element must never count as a confrontation.
async function useFreshDex(actor,sent,beginObservation){
  const p=actor.p;await p.bringToFront();
  await p.evaluate(()=>{
    const button=document.getElementById('tUse');
    const read=()=>{
      const city=window.__city,pos=city.P.pos,row=window.__citySharedResidents?.find(r=>r[0]==='dex');
      const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='dex'),q=button.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;
      const hit=document.elementFromPoint(x,y),style=getComputedStyle(button),label=city.P.near?.label;
      const wireDist=row?Math.hypot(pos.x-row[1],pos.z-row[3]):null,renderDist=a?Math.hypot(pos.x-a.x,pos.z-a.z):null;
      const ready=window.__cityWanted.active===true&&city.P.onGround&&!window.__exploreLock?.()&&navigator.onLine&&!document.hidden&&
        label==='Confront Dex'&&button.classList.contains('hot')&&style.display!=='none'&&style.visibility==='visible'&&style.pointerEvents!=='none'&&q.width>0&&q.height>0&&
        (hit===button||button.contains(hit))&&row?.[7]==='normal'&&a?.authorityBound&&!a.hidden&&wireDist<2.2&&renderDist<2.2;
      return {ready,active:window.__cityWanted.active,ground:city.P.onGround,label,wireDist,renderDist,row,hot:button.classList.contains('hot'),hit:hit?.id||hit?.tagName,rect:[q.x,q.y,q.width,q.height]};
    };
    window.__witnessUseRead=read;window.__witnessUseTrace=[];
    document.addEventListener('touchstart',e=>{
      const t=e.changedTouches[0];if(window.__witnessUseTrace.length<8)window.__witnessUseTrace.push({trusted:e.isTrusted,target:e.target?.closest?.('#tUse')?.id||e.target?.id||e.target?.tagName,x:t?.clientX,y:t?.clientY,...read()});
    },{capture:true,passive:true});
  });
  const before=await p.waitForFunction(()=>{const s=window.__witnessUseRead();return s.ready?s:false},null,{timeout:20000}).then(h=>h.jsonValue());
  beginObservation();
  await p.locator('#tUse.hot').tap({timeout:15000});
  const deadline=Date.now()+8000;
  while(Date.now()<deadline&&actor.requests.filter(m=>m.op==='resident-confront').length===sent)await delay(100);
  const audit=await p.evaluate(()=>({touches:window.__witnessUseTrace,current:window.__witnessUseRead()}));
  console.log('native witness USE admission',JSON.stringify({before,...audit,requests:actor.requests.slice(-3)}));
  assert.equal(audit.touches.length,1,'exactly one native touch, not retries');
  assert.equal(audit.touches[0].trusted,true,'real phone touchstart');
  assert.equal(audit.touches[0].target,'tUse','actual button received touchstart');
  assert.equal(audit.touches[0].ready,true,'actual live Dex prompt and eligible geometry at input time');
  assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,sent+1,'qualified native touch sent exactly one confrontation');
  assert.equal(actor.requests.findLast(m=>m.op==='resident-confront')?.npc,'dex');
}
const route=r=>r[0]==='calloway'&&r[1]>=-9&&r[1]<=-6&&r[2]===0&&r[3]===54;
function rig(s){assert.equal(s.count,1);assert.equal(s.dex,1);assert.equal(s.mesh,true);assert.ok(dist(s.xyz,s.root)<.1);assert.ok(route(s.row));assert.ok(s.contacts.every(p=>p?.every(Number.isFinite)));}
async function watchFrames(client){
  await client.p.evaluate(()=>{
    const trace=window.__witnessGestureFrames=[],started=performance.now();
    function frame(at){
      const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='calloway'),s=a?.slot;
      if(a?.authorityBound&&!a.hidden&&s?.root.visible&&a.sharedWitnessSeq&&trace.length<600){
        const arm=s.bones?.upperarmL,delta=arm&&s.saved?.has(arm)?arm.quaternion.angleTo(s.saved.get(arm)):0;
        trace.push({at,seq:a.sharedWitnessSeq,age:a.sharedWitnessAge,w:a.sharedWitnessW||0,delta,state:a.sharedResidentState});
      }
      if(performance.now()-started<45000)requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

try{
  const actor=await open(true);await zoomPhone(actor);
  const frozen=await actor.c.newCDPSession(actor.p);let observer;
  await frozen.send('Page.setWebLifecycleState',{state:'frozen'});
  try{observer=await open(false)}finally{await frozen.send('Page.setWebLifecycleState',{state:'active'});await frozen.detach()}
  await actor.p.bringToFront();
  const [beforeA,beforeB]=await Promise.all([sample(actor,'normal'),sample(observer,'normal')]);rig(beforeA);rig(beforeB);
  assert.equal(beforeA.active,false);assert.equal(beforeB.active,false);
  await activate(actor);
  const prior=Math.max(beforeA.row[6],beforeB.row[6]),seq=Math.max(...actor.civic.map(c=>c.lastSeq));
  await Promise.all(clients.map(watchFrames));
  const sent=actor.requests.filter(m=>m.op==='resident-confront').length,passive=observer.events.length;
  // Sample the real rendered rig on both devices as soon as an actual row is
  // presented. Capture screenshots immediately, without changing the camera.
  const shown=async c=>{const s=await sample(c,'observing',prior);if(shots)await c.p.screenshot({path:shots+'/witness-'+(c.touch?'phone':'desktop')+'.png'});return s;};
  let both;
  await useFreshDex(actor,sent,()=>{
    both=Promise.all([shown(actor),shown(observer)]);
    // Avoid an unhandled rejection if strict input admission fails first.
    both.catch(()=>{});
  });
  const [a,b]=await both;rig(a);rig(b);
  assert.deepEqual(a.row,b.row,'same server row including facing, stop, and event sequence');
  for(const s of [a,b]){assert.ok(s.armDelta>=.09&&s.armDelta<=.39&&s.forearmDelta>=.12&&s.forearmDelta<=.64,'actual authored rig raises one free forearm');assert.ok(s.gestureW>=.25&&s.gestureW<=1);}
  assert.equal(a.row[5],0);assert.ok(a.row[8]>seq);assert.ok(dist(a.xyz,b.xyz)<.5);
  assert.equal(a.active,true);assert.equal(b.active,false);
  assert.ok(dist(a.player,beforeA.player)<.25&&dist(b.player,beforeB.player)<.25,'no teleport while observing');
  assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,sent+1);
  assert.equal(actor.requests.findLast(m=>m.op==='resident-confront')?.npc,'dex');
  const civicDeadline=Date.now()+15000;
  const eventFor=c=>c.civic.find(s=>s.history?.some(e=>e.seq===a.row[8]&&e.kind==='resident-confront'&&e.target==='dex'));
  while(Date.now()<civicDeadline&&(!eventFor(actor)||!eventFor(observer)))await delay(100);
  assert.ok(eventFor(actor)&&eventFor(observer),'witness sequence refers to actual accepted civic event on both sockets');
  assert.deepEqual(eventFor(actor).history.find(e=>e.seq===a.row[8]),eventFor(observer).history.find(e=>e.seq===a.row[8]));
  assert.deepEqual(actor.rows.get(a.row[6]),observer.rows.get(b.row[6]));
  const source=actor.sourceByWitness.get(a.row[6]);
  assert.ok(source&&source[7]==='startled','actual target row accompanied the witness response');
  assert.deepEqual(source,observer.sourceByWitness.get(a.row[6]));
  assert.equal(a.row[4],Math.atan2(source[1]-a.row[1],source[3]-a.row[3]),'witness faces actual source, not the local player');
  assert.ok(!observer.events.slice(passive).some(r=>r.active&&r.id===observer.welcomes.at(-1).id));
  // Authoritative recovery reuses the exact held route phase. Allow the
  // normal 333ms room tick + 0.1m row rounding, never a route teleport.
  const restored=await Promise.all([sample(actor,'normal',a.row[6]),sample(observer,'normal',b.row[6])]);
  for(const [i,c] of [actor,observer].entries()){
    const first=[...c.rows.values()].find(r=>r[6]>a.row[6]&&r[7]==='normal');
    assert.ok(first&&route(first));assert.ok(Math.abs(first[1]-a.row[1])<=.4,'first resumed authoritative pose is continuous');
    assert.ok(c.rows.get(a.row[6]));rig(restored[i]);assert.ok(route(restored[i].row));
    assert.equal(restored[i].row.length,8,'observation sequence cleared');
    assert.ok(restored[i].gestureW<=.1,'accepted gesture returns to normal animation');
    const trace=await c.p.evaluate(()=>window.__witnessGestureFrames);
    const event=trace.filter(f=>f.seq===a.row[8]);
    assert.ok(event.some(f=>f.state==='observing'&&f.w>=.25&&f.delta>=.09),'actual frame-by-frame witness arm overlay');
    assert.ok(event.every(f=>f.w>=0&&f.w<=1&&(f.state!=='observing'||f.delta<=.39)),'bounded one-shot gesture per rendered frame');
    for(let i=1;i<event.length;i++)assert.ok(event[i].age>=event[i-1].age&&event[i].at>=event[i-1].at,'same accepted row never restarts gesture');
    console.log('native witness gesture frame evidence',JSON.stringify({touch:c.touch,frames:event.length,peak:Math.max(...event.map(f=>f.w)),peakArm:Math.max(...event.map(f=>f.delta)),restored:restored[i].gestureW}));
    assert.equal(c.errors.length,0,JSON.stringify(c.errors));
    if(shots)await c.p.screenshot({path:shots+'/witness-'+(c.touch?'phone':'desktop')+'-recovered.png'});
  }
  assert.equal(restored[1].active,false);
  console.log('native civic witness',JSON.stringify({before:[beforeA,beforeB],observing:[a,b],recovered:restored,seq:a.row[8]}));
}catch(e){
  for(const c of clients){console.log('witness native diagnostic',JSON.stringify({touch:c.touch,errors:c.errors,rows:[...c.rows.values()].slice(-8),civic:c.civic.slice(-2),events:c.events.slice(-4),requests:c.requests.slice(-4),state:await c.p.evaluate(()=>({camera:window.__city?.C.position.toArray(),player:window.__city?.P.pos.toArray(),witness:window.__cityCitizens?.agents.find(a=>a.named?.id==='calloway')?.sharedResidentState,near:window.__city?.P.near?.label})).catch(()=>null)}));if(shots)await c.p.screenshot({path:shots+'/witness-failed-'+(c.touch?'phone':'desktop')+'.png'}).catch(()=>{})}
  throw e;
}finally{for(const c of contexts)await c.close();await browser.close()}
