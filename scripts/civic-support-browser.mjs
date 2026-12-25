// Native phone and desktop passive visitor check in on the same existing
// recovered citizen after a real accepted incident. Public links, actual
// UI buttons and native touch/key input; no synthetic game packets.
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
  const p=await c.newPage(),rows=new Map(),results=[],events=[],requests=[],civic=[],chatRequests=[],poses=[],errors=[],welcomes=[];
  const client={p,c,touch,rows,results,events,requests,civic,chatRequests,poses,errors,welcomes};clients.push(client);
  p.on('request',r=>{if(new URL(r.url()).pathname==='/api/npcs/chat')chatRequests.push(r.method())});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error|^citylife /i.test(m.text()))errors.push(m.text())});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),row=m.residents?.find(r=>r[0]==='dex');
      if(row)rows.set(row[6],row);if(m.t==='civic-support-result')results.push(m);if(m.t==='wanted')events.push(m);if(m.civic)civic.push(m.civic);if(m.t==='w')welcomes.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted'||m.t==='civic-support')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift()}}catch{}});
  });
  // Reuse the original successful 2.8,55.8 Dex interaction fixture. Both
  // ends of his 4,54..57.5 route are <2.2m from this position, unlike x2.35
  // where the live candidate can vanish between prompt render and touch.
  // Guests stand on opposite sides of Dex's existing lane, both within the
  // same checked interaction envelope, to keep the original rig in view.
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'2.8,55.8,-1.57':'5.2,55.8,1.57',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin,civicsim:'1'}),{waitUntil:'domcontentloaded',timeout:wait});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
  assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(civic.length,'actual civic capability welcome');
  return client;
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
const pos=c=>c.p.evaluate(()=>window.__city.P.pos.toArray());
const district=s=>s?.districts?.find(d=>d.id==='civic-plaza');
const currentCivic=c=>c.civic.at(-1);
const dialog=c=>c.p.getByRole('dialog',{name:'Chat with a citizen'});
const button=c=>dialog(c).getByRole('button',{name:'Check on Dex',exact:true});
async function openChat(c,{front=true}={}){
  if(front)await c.p.bringToFront();
  await c.p.waitForFunction(()=>!window.__cityWanted.active&&window.__city.P.near?.label==='Talk to Dex',null,{timeout:30000});
  if(c.touch)await c.p.locator('#tUse.hot').tap();else await c.p.keyboard.press('KeyE');
  await dialog(c).waitFor();assert.equal(await dialog(c).locator('.npcc-who b').textContent(),'Dex');
}
async function sample(c,state,after=0){
  return c.p.waitForFunction(({state,after})=>{
    const cc=window.__cityCitizens,all=cc?.agents.filter(a=>a.named?.id==='dex')||[],a=all[0],r=window.__citySharedResidents?.find(r=>r[0]==='dex'),s=a?.slot;
    if(!r||r[7]!==state||r[6]<=after||a?.sharedResidentRevision!==r[6]||!a.authorityBound||a.hidden||!s?.root.visible||Math.hypot(a.x-r[1],a.z-r[3])>.4)return false;
    const neck=s.bones?.neck,head=s.bones?.head,neckDelta=Math.max(0,...[neck,head].filter(b=>b&&s.saved?.has(b)).map(b=>b.quaternion.angleTo(s.saved.get(b))));
    const yawError=Math.abs(Math.atan2(Math.sin(s.root.rotation.y-r[4]),Math.cos(s.root.rotation.y-r[4])));
    if(state==='reassured'&&(a.sharedSupportW<.25||neckDelta<.025||yawError>.4||a.sharedLifeActivity!=='Thanks for checking in'))return false;
    if(state==='normal'&&a.sharedSupportW>.1)return false;
    return {count:all.length,model:a.model,mesh:!!s.root.getObjectByProperty('isSkinnedMesh',true),row:r,xyz:[a.x,a.y,a.z],root:s.root.position.toArray(),yawError,neckDelta,active:window.__cityWanted.active,player:window.__city.P.pos.toArray(),weight:a.sharedSupportW};
  },{state,after},{timeout:30000}).then(h=>h.jsonValue());
}
function rig(s){assert.equal(s.count,1);assert.equal(s.mesh,true);assert.ok(dist(s.xyz,s.root)<.1);assert.equal(s.row[1],4);assert.ok(s.row[3]>=54&&s.row[3]<=57.5)}
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await delay(100)}assert.fail('timed out awaiting actual socket receipt')}
try{
  const actor=await open(true),frozen=await actor.c.newCDPSession(actor.p);let observer;
  await frozen.send('Page.setWebLifecycleState',{state:'frozen'});
  try{observer=await open(false)}finally{await frozen.send('Page.setWebLifecycleState',{state:'active'});await frozen.detach()}
  const starts=await Promise.all([pos(actor),pos(observer)]);
  await until(()=>district(currentCivic(actor))?.strain===0&&district(currentCivic(observer))?.strain===0,45000);
  await openChat(observer);assert.equal(await button(observer).isVisible(),false,'no check-in without an actual incident');
  await activate(actor);
  const previous=Math.max(...actor.civic.map(c=>c.lastSeq)),sent=actor.requests.filter(m=>m.op==='resident-confront').length;
  const ownId=actor.welcomes.at(-1).id,priorEvents=actor.events.length;
  await useFreshDex(actor,sent,()=>{});
  // The existing Wanted acceptance arrives immediately; don't burn part of
  // the 20s actual support window waiting for an additional civic broadcast.
  await until(()=>actor.events.slice(priorEvents).find(e=>e.id===ownId&&e.active&&e.why==='resident-confront'),8000);
  const activeUi=await actor.p.evaluate(()=>{const b=document.querySelector('#npcChat .npcc-support button');return {active:window.__cityWanted.active,actionable:!!b&&!b.hidden&&!b.disabled&&!b.parentElement.hidden&&b.getBoundingClientRect().width>0}});
  assert.deepEqual(activeUi,{active:true,actionable:false},'active player has no actionable support');
  assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,sent+1);
  await press(actor,actor.p.getByRole('button',{name:'Stand down',exact:true}));
  await actor.p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:15000});
  // Observer is already positioned and chatting. Arm both native offer
  // checks in parallel while the actor opens his recovered citizen's sheet.
  const ready=c=>c.p.waitForFunction(()=>{const b=document.querySelector('#npcChat .npcc-support button');return !window.__cityWanted.active&&b&&!b.hidden&&!b.disabled&&!b.parentElement.hidden&&b.textContent==='Check on Dex'},null,{timeout:15000});
  const [incident]=await Promise.all([
    until(()=>actor.civic.flatMap(c=>c.history).find(e=>e.seq>previous&&e.kind==='resident-confront'&&e.target==='dex')),
    openChat(actor,{front:false}).then(()=>ready(actor)),ready(observer)
  ]);
  assert.ok(incident);
  console.log('support race admission',JSON.stringify({elapsedMs:Date.now()-incident.at,strain:[district(currentCivic(actor))?.strain,district(currentCivic(observer))?.strain],seq:incident.seq}));
  const prior=Math.max(...[actor,observer].map(c=>Math.max(...c.rows.keys())));
  const show=async c=>{const s=await sample(c,'reassured',prior);if(shots)await c.p.screenshot({path:shots+'/support-'+(c.touch?'phone':'desktop')+'.png'});return s};
  const poses=Promise.all([show(actor),show(observer)]);poses.catch(()=>{});
  // Both real buttons are eligible now. If the winner's receipt disables the
  // loser's before a second native click, that is valid prevention, not a fake
  // second submission. The exact in-memory city.js test enforces concurrent
  // two submitted requests and a single acceptance independently.
  const clicks=await Promise.allSettled([button(actor).tap({timeout:5000}),button(observer).click({timeout:5000})]);
  assert.ok(clicks.some(c=>c.status==='fulfilled'),'at least one real UI action');
  const [a,b]=await poses;rig(a);rig(b);assert.deepEqual(a.row,b.row);assert.equal(a.row[5],0);assert.equal(a.active,false);assert.equal(b.active,false);
  const receiptFor=c=>c.civic.find(s=>s.history.some(e=>e.seq===a.row[8]&&e.kind==='resident-support'&&e.cause==='event:'+incident.seq));
  await until(()=>receiptFor(actor)&&receiptFor(observer));
  const rA=receiptFor(actor),rB=receiptFor(observer),support=rA.history.find(e=>e.seq===a.row[8]);
  assert.deepEqual(support,rB.history.find(e=>e.seq===a.row[8]));assert.equal(support.target,'dex');
  assert.equal(rA.history.filter(e=>e.kind==='resident-support'&&e.cause==='event:'+incident.seq).length,1);
  assert.equal(rB.history.filter(e=>e.kind==='resident-support'&&e.cause==='event:'+incident.seq).length,1);
  for(const r of [rA,rB])assert.equal(district(r).strain,Math.max(0,12-4*Math.floor((r.updatedAt-incident.at)/10000)-4),'one 4-point shared reduction, independent of natural decay');
  const requests=[...actor.requests,...observer.requests].filter(m=>m.t==='civic-support');
  assert.ok(requests.length>=1&&requests.length<=2);assert.ok(requests.every(m=>m.npc==='dex'&&m.causeSeq===incident.seq));
  const accepted=[...actor.results,...observer.results].filter(m=>m.seq===support.seq);assert.equal(accepted.length,1,'only one server acceptance');
  const winner=actor.results.some(m=>m.seq===support.seq)?starts[0]:starts[1];
  const expectedYaw=Math.atan2(Math.round(winner[0]*10)/10-a.row[1],Math.round(winner[2]*10)/10-a.row[3]);
  assert.ok(Math.abs(Math.atan2(Math.sin(a.row[4]-expectedYaw),Math.cos(a.row[4]-expectedYaw)))<.01,'resident faces actual accepted visitor without exposing visitor ID');
  for(const [i,c] of [actor,observer].entries()){
    await dialog(c).getByText(`Already checked on · City Pulse event #${support.seq}.`,{exact:true}).waitFor();
    assert.equal(await button(c).isVisible(),false,'already resolved action cannot be repeated through UI');
    assert.equal(c.chatRequests.length,0,'check-in never called an AI/chat HTTP provider');
    assert.ok(dist(await pos(c),starts[i])<.25,'same physical city position');
    assert.ok(!c.events.some(m=>m.active&&m.id===c.welcomes.at(-1).id&&c===observer),'bystander never entered pursuit');
    if(shots)await c.p.screenshot({path:shots+'/support-'+(c.touch?'phone':'desktop')+'-settled.png'});
  }
  for(const c of [actor,observer])await press(c,dialog(c).getByRole('button',{name:'Close chat',exact:true}));
  const recovered=await Promise.all([sample(actor,'normal',a.row[6]),sample(observer,'normal',b.row[6])]);
  for(const [i,c] of [actor,observer].entries()){
    rig(recovered[i]);assert.equal(recovered[i].active,false);assert.equal(recovered[i].row.length,8);
    const first=[...c.rows.values()].find(r=>r[6]>a.row[6]&&r[7]==='normal');assert.ok(first&&Math.abs(first[3]-a.row[3])<=.4,'same authored route continues');
    assert.equal(c.errors.length,0,JSON.stringify(c.errors));
  }
  // Open the actual existing City Pulse in the same world after support.
  const p=observer.p,point=await p.evaluate(async()=>{
    const {civicBulletinPoint}=await import('/js/civic-precinct-chronicle.mjs');const station=window.__cityLife.police;
    return {...civicBulletinPoint(station),yaw:station.yaw};
  });
  assert.ok(Number.isFinite(point.x)&&Number.isFinite(point.z));
  const dev=await actor.c.newCDPSession(actor.p);await dev.send('Page.setWebLifecycleState',{state:'frozen'});
  try{
    await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:[point.x,point.z,point.yaw+Math.PI].join(','),q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin,civicsim:'1'}),{waitUntil:'domcontentloaded',timeout:wait});
    await p.bringToFront();
    await p.waitForFunction(()=>window.__ready&&window.__cityLife?.police&&window.__city.P.onGround&&window.__city.P.near?.label==='Read City Pulse · Precinct 1'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
    await p.keyboard.press('KeyE');const pulse=p.getByRole('dialog',{name:'City Pulse',exact:true});await pulse.waitFor();
    await pulse.getByText('Resident checked on · Dex',{exact:true}).waitFor();
    await pulse.getByText(`A peaceful check-in for event #${incident.seq} reduced plaza strain by 4.`,{exact:true}).waitFor();
    if(shots)await p.screenshot({path:shots+'/support-chronicle.png'});
  }finally{await dev.send('Page.setWebLifecycleState',{state:'active'});await dev.detach()}
  console.log('native civic support',JSON.stringify({incident,support,receipts:[rA,rB],reacting:[a,b],recovered,results:[actor.results,observer.results]}));
}catch(e){
  for(const c of clients){console.log('civic support diagnostic',JSON.stringify({touch:c.touch,errors:c.errors,results:c.results,requests:c.requests.slice(-8),rows:[...c.rows.values()].slice(-8),civic:c.civic.slice(-2),state:await c.p.evaluate(()=>({pos:window.__city?.P.pos.toArray(),active:window.__cityWanted?.active,near:window.__city?.P.near?.label,chat:document.getElementById('npcChat')?.innerText})).catch(()=>null)}));if(shots)await c.p.screenshot({path:shots+'/support-failed-'+(c.touch?'phone':'desktop')+'.png'}).catch(()=>{})}
  throw e;
}finally{for(const c of contexts)await c.close();await browser.close()}
