// Native two-client civic life evidence. Actual XRPL room, actual authored
// citizen models, low-phone capacity unchanged. No synthetic meshes or
// client-originated schedule/position messages. Only the isolated server
// test clock advances, allowing the real daily transitions to be observed.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {chromium} from 'playwright';
import WebSocket from 'ws';
import {createDecisionTrigger} from './city-social-decisions-rooms.mjs';
import {sharedSocialPair,SHARED_SOCIAL_ROUTES,socialRouteOffAsphalt} from '../client/js/citizens-core.mjs';
const origin=process.argv[2]||'http://127.0.0.1:8382',
  off=process.argv[3]==='off',decisions=process.argv[3]==='decisions',clock=process.env.SOCIAL_CLOCK_FILE,
  out=process.env.SOCIAL_SHOTS||'social-preview-output';
const ids=['resident-19','resident-123'],timeout=120000;
const wsOrigin=origin.replace(/^http/,'ws');
const roomRows=m=>m.residents?.filter(r=>ids.includes(r[0]))||[];
const radius=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function checkRoom(city,enabled){
 const ws=new WebSocket(wsOrigin+'/?mode=city&city='+city);
 try{await new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('no welcome '+city)),8000);
  ws.on('error',reject);ws.on('message',data=>{try{
   const m=JSON.parse(data);if(m.t!=='w')return;
   assert.equal(m.room,city);
   assert.equal(m.residentSocial===true,enabled);
   assert.equal(roomRows(m).length,enabled?2:0);
   if(enabled)assert.ok(sharedSocialPair(m.residents));
   if(city==='xrpl')assert.ok(m.residents.some(r=>r[0]==='calloway')&&m.residents.some(r=>r[0]==='dex'));
   clearTimeout(t);resolve();
  }catch(e){clearTimeout(t);reject(e);}});
 });}finally{ws.close();}
}
await checkRoom('xrpl',!off);
await checkRoom('solana',false);await checkRoom('sui',false);
if(!off)assert.ok(clock&&clock.startsWith('/tmp/'));
function minute(m){writeFileSync(clock+'.next',String(m));renameSync(clock+'.next',clock);}
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const clients=[];
async function open(touch,enabled=true){
 const label=touch?'phone':'desktop';
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==wsOrigin,socket=>socket.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),welcomes=[],wire=[],errors=[],wanted=[];
 const client={p,c,touch,label,welcomes,wire,errors,wanted};clients.push(client);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(/^(citizens: falling back|citylife )|Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
 p.on('websocket',ws=>{
   if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
   ws.on('framereceived',({payload})=>{try{
     const m=JSON.parse(payload);if(m.t==='w')welcomes.push(m);
     if(m.residentSocial===true&&m.room==='xrpl'){
       const rows=roomRows(m);if(rows.length===2){wire.push({at:Date.now(),rows});if(wire.length>1500)wire.shift();}
     }
     if(m.t==='wanted')wanted.push(m);
   }catch{}});
 });
 // Public Explore deep-link starts normal walking view on mapped plaza ground.
 // Two separate passive player positions; no injected camera, actor or movement.
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?(decisions?'11,52,3.141592653589793':'10.8,52,3.141592653589793'):'13,52,3.141592653589793',q:touch?'low':'medium',noguide:'1',noenv:'1',live:'0',noaegis:'1',planetary:'1',skybox:'0',space:'0',citysrv:origin,...(enabled?{civicsim:'1'}:{})}),{waitUntil:'commit',timeout});
 await p.bringToFront();
 await p.waitForFunction(({ids,enabled})=>window.__cityCitizens?.ready&&window.__cityLife?.counts?.drawCalls>0&&window.__citySharedSocialEnabled===enabled&&(!enabled||window.__citySharedSocialAwaitWelcome===false)&&window.__citySharedResidents?.some(r=>r[0]==='calloway')&&(!enabled||ids.every(id=>window.__citySharedResidents?.some(r=>r[0]===id)&&window.__cityCitizens.agents.some(a=>a.sharedSocialId===id&&a.authorityBound)))&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',{ids,enabled},{timeout});
 if(enabled){
  // Inspect the complete fixed lanes against the actual native roads (which
  // include extra client connectors) and actual scene collision envelopes.
  const layout=await p.evaluate(routes=>{
   const c=window.__city;
   const roads=c.streets.map(s=>s.type==='ring'?{type:'ring',c:{x:s.c.x,z:s.c.z},r:s.r}:{type:'line',a:{x:s.a.x,z:s.a.z},b:{x:s.b.x,z:s.b.z}});
   const overlaps=[];
   for(const r of routes)for(let k=0;k<=40;k++){
     const x=r.x0+(r.x1-r.x0)*k/40,z=r.z0+(r.z1-r.z0)*k/40;
     for(const box of c.colliders)if(box.r>0&&box.h>.3&&Math.hypot(x-box.x,z-box.z)<box.r+.38)overlaps.push({id:r.id,x,z,box:{x:box.x,z:box.z,r:box.r,h:box.h}});
   }
   return {roads,overlaps,actualPlayer:c.P.pos.toArray(),mode:c.getMode()};
  },SHARED_SOCIAL_ROUTES);
  assert.ok(SHARED_SOCIAL_ROUTES.every(r=>socialRouteOffAsphalt(r,layout.roads)),'actual native road network excludes both complete pedestrian lanes');
  assert.deepEqual(layout.overlaps,[],'actual native route does not cross solid scenery');
  assert.equal(layout.mode,'explore');
  console.log('native safe plaza lanes',JSON.stringify({roads:layout.roads.length,overlaps:layout.overlaps,actualPlayer:layout.actualPlayer}));
  // Same actual production ES module/socket as the station renderer, no
  // new subscription endpoint or state injection. Both independent preview
  // receipts must have made it through a real welcome.
  await p.waitForFunction(async()=>{
   const {civicPrecinctChannel:c}=await import('/js/civic-precinct-channel.mjs');
   let view;const off=c.subscribe(v=>{view=v});off();return !c.needsWelcome&&view?.known===true;
  },null,{timeout});
 }
 return client;
}
// Decision-specific composition: keep the original portrait/low tier and the
// already acquired near rigs. A real native two-finger pinch widens the view
// before the existing server decision trigger, so both entire plaza lanes are
// in-frame throughout the naturally timed withdrawal.
async function framePhoneDecision(client,before){
 const {p,c}=client,dev=await c.newCDPSession(p);await p.bringToFront();
 try{
   const y=await p.evaluate(()=>[380,420,460,500].find(y=>[40,155,195,214,355].every(x=>document.elementFromPoint(x,y)===window.__city.R.domElement)));
   assert.ok(y,'actual unobstructed canvas for decision view pinch');
   await p.evaluate(()=>{window.__socialPinchTrusted=[];for(const type of ['touchstart','touchmove','touchend'])addEventListener(type,e=>{if(window.__socialPinchTrusted.length<30)window.__socialPinchTrusted.push({type,trusted:e.isTrusted,touches:e.touches.length});},{capture:true,passive:true});});
   const send=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
   for(let i=0;i<2;i++){await send('touchStart',[{x:40,y,id:1}]);await send('touchStart',[{x:40,y,id:1},{x:355,y,id:2}]);await send('touchMove',[{x:178,y,id:1},{x:214,y,id:2}]);await send('touchEnd',[]);}
   // Import once, sample synchronously on actual rendered frames. Playwright's
   // async predicate can resolve a Promise handle before the camera settles.
   await p.evaluate(async ids=>{
    const T=await import('three');
    window.__socialCompositionRead=()=>{const city=window.__city,cc=window.__cityCitizens,actors=ids.map(id=>cc.agents.find(a=>a.sharedSocialId===id)),distance=Math.hypot(city.C.position.x-city.P.pos.x,city.C.position.z-city.P.pos.z);
     const points=[7,10,11.6,15].map(x=>{const v=new T.Vector3(x,2.15,54).project(city.C);return{x,ndc:[v.x,v.y,v.z]};});
     return {distance,points,camera:city.C.position.toArray(),player:city.P.pos.toArray(),actors:actors.map(a=>({id:a.sharedSocialId,rig:!!a.slot?.root.visible,tag:a.tag.textContent,tagVisible:a.tag.style.display!=='none'})),trusted:window.__socialPinchTrusted};
    };
   },ids);
   let composition;try{
    composition=await p.waitForFunction(()=>{const v=window.__socialCompositionRead();return v.distance>=13.8&&v.distance<=14.15&&v.points.every(({ndc:[x,y,z]})=>Math.abs(x)<1&&Math.abs(y)<1&&z>=-1&&z<1)&&v.actors.every(a=>a.rig&&a.tagVisible)?v:false;},null,{timeout:20000}).then(h=>h.jsonValue());
   }catch(e){console.log('actual decision composition not reached',JSON.stringify(await p.evaluate(()=>window.__socialCompositionRead?.())));throw e;}
   assert.ok(composition?.player,'actual native composition sample');
   assert.ok(radius(composition.player,before.player)<.05,'native pinch never moves player');
   assert.ok(composition.trusted.some(e=>e.type==='touchmove'&&e.trusted&&e.touches===2),'actual trusted two-contact native pinch');
   console.log('native decision portrait composition',JSON.stringify(composition));
   writeFileSync(out+'/phone-decision-composition.json',JSON.stringify(composition,null,2));
 }finally{await dev.detach()}
}
async function sample(client,{stage,phase,visible=false,changedFrom=null,quiet=false}){
 const {p}=client;
 return p.waitForFunction(({ids,stage,phase,visible,changedFrom,quiet})=>{
  const cc=window.__cityCitizens,c=window.__city;
  const rows=ids.map(id=>window.__citySharedResidents?.find(r=>r[0]===id));
  const actors=ids.map(id=>cc?.agents.find(a=>a.sharedSocialId===id));
  if(rows.some(r=>!r||r[8]!==stage||(phase&&r[9]!==phase)))return false;
  if(quiet&&rows.some((r,i)=>r[5]!==0||r[1]!==[7,15][i]))return false;
  if(changedFrom&&!rows.some((r,i)=>Math.abs(r[1]-changedFrom[i])>.2))return false;
  if(actors.some((a,i)=>!a?.authorityBound||a.hidden||!a.sharedSocial||a.sharedResidentRevision!==rows[i][6]||Math.hypot(a.x-rows[i][1],a.z-rows[i][3])>.5))return false;
  if(visible&&actors.some((a,i)=>!a.slot?.root.visible||!a.slot.root.getObjectByProperty('isSkinnedMesh',true)||Math.abs(Math.atan2(Math.sin(a.slot.root.rotation.y-rows[i][4]),Math.cos(a.slot.root.rotation.y-rows[i][4])))>.18||a.tag?.style.display==='none'))return false;
  if(visible&&phase==='meeting'&&actors.some(a=>!a.sharedSocialMeeting))return false;
  if(visible&&actors.some(a=>{const r=a.tag?.getBoundingClientRect();return !r||r.left<4||r.right>innerWidth-4||r.top<4||r.bottom>innerHeight-4;}))return false;
  return {rows,actors:actors.map(a=>({id:a.sharedSocialId,name:a.sharedSocialProfile.name,tag:a.tag?.textContent,tagVisible:a.tag?.style.display!=='none',activity:a.sharedLifeActivity,xy:[a.x,a.y,a.z],slot:a.i,model:a.model,rig:!!a.slot?.root.visible,root:a.slot?.root.position.toArray(),yaw:a.slot?.root.rotation.y,local:a.mind?.profile.id??null,localPosePreserved:!!a.sharedSocialLocal,sourceSlot:a.src===c.pedMesh,hidden:a.hidden})),visibleCount:cc.agents.filter(a=>a.src===c.pedMesh).length,streetSlots:c.pedMesh.count,allCount:cc.agents.length,canonical:cc.agents.filter(a=>a.sharedSocial).map(a=>a.sharedSocialId).sort(),active:!!window.__cityWanted?.active,player:c.P.pos.toArray(),mode:c.getMode(),near:cc.stats.near,budget:cc.stats.budget.near,camera:c.C.position.toArray()};
 },{ids,stage,phase,visible,changedFrom,quiet},{timeout}).then(h=>h.jsonValue());
}
function assertIdentity(s){
 assert.deepEqual(s.actors.map(a=>a.id),ids);
 assert.deepEqual(s.actors.map(a=>a.name),['Morgan Gray','Rowan Gray']);
 assert.deepEqual(s.actors.map(a=>a.model),['inked-warrior','trekker'],'same canonical licensed crowd models across graphics tiers');
 assert.equal(s.visibleCount,s.streetSlots,'no additional street walker slot');
 assert.deepEqual(s.canonical,ids.slice().sort(),'no duplicate or orphan authoritative actor');
 assert.ok(s.rows[1][1]-s.rows[0][1]>=1.59);
 assert.ok(s.actors[1].xy[0]-s.actors[0].xy[0]>=1.5);
 assert.equal(s.active,false);assert.equal(s.mode,'explore');
 assert.ok(s.near<=s.budget);
}
async function auditStart(client){
 await client.p.evaluate(async ({ids,decisionTrace})=>{
   const T=decisionTrace?await import('three'):null;
   window.__socialAudit=[];
   const until=performance.now()+30000;
   function sample(){
    const cc=window.__cityCitizens;
    const a=ids.map(id=>cc.agents.find(a=>a.sharedSocialId===id));
    if(a.every(x=>x?.authorityBound&&!x.hidden)&&Number.isFinite(cc.socialFrameAt)&&cc.socialFrameAt!==window.__socialAudit.at(-1)?.at&&window.__socialAudit.length<2000)
      window.__socialAudit.push({at:cc.socialFrameAt,x:a.map(x=>x.x),z:a.map(x=>x.z),phase:a.map(x=>x.sharedSocialMeeting?'meeting':x.sharedLifeActivity),...(decisionTrace?{projection:a.map(x=>{const v=new T.Vector3(x.x,x.y+2.15,x.z).project(window.__city.C);return[v.x,v.y,v.z];}),rig:a.map(x=>!!x.slot?.root.visible),root:a.map(x=>x.slot?.root.position.toArray()||null),tag:a.map(x=>{const r=x.tag?.getBoundingClientRect();return r&&x.tag.style.display!=='none'&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight?x.tag.textContent:null;})}:{})});
    if(performance.now()<until)requestAnimationFrame(sample);
   }
   requestAnimationFrame(sample);
 },{ids,decisionTrace:decisions});
}
function auditMotion(samples){
 assert.ok(samples.length>2,'actual rendered motion sampled');
 assert.ok(samples.some(s=>s.phase.every(p=>p==='meeting')),'actual held body pose rendered');
 let moved=[false,false];
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i],dt=(b.at-a.at)/1000;
  assert.ok(dt>0,'actual completed frame stamps strictly increase');
  for(let j=0;j<2;j++){
   const d=Math.hypot(b.x[j]-a.x[j],b.z[j]-a.z[j]);if(d>.02)moved[j]=true;
   assert.ok(d<=Math.max(.12,dt*1.85+.05),'no rendered teleport '+JSON.stringify({dt,d,a,b}));
  }
  assert.ok(b.x[1]-b.x[0]>=1.5,'rendered actors remain separated');
 }
 assert.ok(moved.every(Boolean),'both actual actor models move');
}
function assertWire(client){
 const social=client.wire.filter(x=>x.rows.every(r=>r[8]==='social'));
 assert.ok(social.some(x=>x.rows.some(r=>r[9]==='approach'&&r[5]===1)),'real authority sent walking approach');
 assert.ok(social.some(x=>x.rows.every(r=>r[9]==='meeting')),'real authority sent held meeting');
 for(let i=1;i<social.length;i++){
  const a=social[i-1],b=social[i];
  for(let j=0;j<2;j++)assert.ok(Math.abs(b.rows[j][1]-a.rows[j][1])<=Math.max(.8,(b.at-a.at)/1000*1.5+.3),'ordinary bounded route packets');
 }
}
try{
 if(off){
  const phone=await open(true,false);
  const baseline=await phone.p.evaluate(()=>{
   const cc=window.__cityCitizens,c=window.__city;
   return {tier:c.TIER,slots:c.pedMesh.count,actual:cc.agents.filter(a=>a.src===c.pedMesh).length,localMorgan:cc.agents.filter(a=>a.mind?.profile.id==='resident-19').map(a=>a.mind.profile.name),localRowan:cc.agents.filter(a=>a.mind?.profile.id==='resident-123').length,reservations:cc.agents.filter(a=>a.sharedSocialId).map(a=>({slot:a.i,id:a.sharedSocialId,model:a.model,local:a.mind?.profile.id??null,source:a.src===c.pedMesh})).sort((a,b)=>Number(a.id.slice(9))-Number(b.id.slice(9))),social:cc.agents.filter(a=>a.sharedSocial||a.sharedSocialLocal).length,active:!!window.__cityWanted?.active};
  });
  console.log('Flag-off native baseline',JSON.stringify(baseline));
  assert.equal(baseline.tier,'low');
  assert.equal(baseline.actual,baseline.slots);
  assert.equal(baseline.slots,40,'native low graphics remains within its existing forty-walker budget');
  assert.deepEqual(baseline.localMorgan,['Morgan Gray']);
  assert.equal(baseline.localRowan,0);
  assert.equal(baseline.social,0);
  assert.deepEqual(baseline.reservations.map(r=>r.id),ids);
  assert.ok(baseline.reservations.every(r=>r.source&&r.local!== 'resident-123'&&(!r.local||r.local==='resident-'+r.slot)));
  assert.equal(baseline.reservations[0].slot,19);
  assert.ok(baseline.reservations[1].slot<40&&baseline.reservations[1].slot!==19);
  assert.deepEqual(baseline.reservations.map(r=>r.model),['inked-warrior','trekker']);
  assert.equal(baseline.active,false);
  assert.deepEqual(phone.errors,[]);
  await phone.p.screenshot({path:out+'/phone-flag-off.png'});
 }else{
 minute(0);
 const phone=await open(true),freeze=await phone.c.newCDPSession(phone.p);
 let desktop;
 await freeze.send('Page.setWebLifecycleState',{state:'frozen'});
 try{desktop=await open(false);}finally{await freeze.send('Page.setWebLifecycleState',{state:'active'});await freeze.detach();}
 await phone.p.bringToFront();
 const before=await Promise.all(clients.map(c=>sample(c,{stage:'rest',phase:'idle'})));
 before.forEach(assertIdentity);
 assert.equal(before[0].streetSlots,40,'native low graphics lacks original Rowan slot and keeps forty-walker budget');
 assert.ok(before[0].actors[1].slot!==123,'existing low-tier slot reserved instead');
 assert.equal(before[0].actors[0].slot,19);
 assert.ok(before[0].actors.every(a=>a.sourceSlot&&a.localPosePreserved&&(!a.local||a.local==='resident-'+a.slot)),'real renderer reserved existing local slots without overwriting their minds');
 assert.ok(before[0].actors[1].local!=='resident-123','low-tier canonical visual is not a fabricated extra local mind');
 for(const c of clients)await auditStart(c);
 minute(1272); // actual daily overlapping social schedule, 21:12 Arizona
 const hold=await Promise.all(clients.map(c=>sample(c,{stage:'social',phase:'meeting',visible:true})));
 hold.forEach(assertIdentity);
 assert.deepEqual(hold[0].rows,hold[1].rows,'both clients see identical authoritative hold revisions');
 for(let i=0;i<clients.length;i++){
  const c=clients[i],s=hold[i];
  assert.equal(s.allCount,before[i].allCount);assert.equal(s.streetSlots,before[i].streetSlots);
  assert.ok(radius(s.player,before[i].player)<.25);
  assert.ok(s.actors.every(a=>a.rig&&radius(a.root,a.xy)<.1));
  assert.match(s.actors[0].tag,/Morgan Gray\nMeeting Rowan/);assert.match(s.actors[1].tag,/Rowan Gray\nMeeting Morgan/);
  assertWire(c);
  await c.p.waitForFunction(()=>window.__socialAudit?.some(s=>s.phase.every(p=>p==='meeting')),null,{timeout});
  auditMotion(await c.p.evaluate(()=>window.__socialAudit));
  await c.p.screenshot({path:out+'/'+c.label+'-meeting.png'});
 }
 console.log('native held meeting',JSON.stringify(hold));
 if(decisions){
  await framePhoneDecision(phone,hold[0]);
  for(const c of clients)await auditStart(c);
  const trigger=await createDecisionTrigger(origin);
  try{
    const quiet=await Promise.all(clients.map(c=>sample(c,{stage:'social',phase:'defer',quiet:true})));
    quiet.forEach(assertIdentity);
    assert.deepEqual(quiet[0].rows,quiet[1].rows,'identical current authoritative decision pair');
    assert.deepEqual(quiet[0].rows.map(r=>r.slice(10)),[[trigger.seq,ids[0],'nearby-disturbance'],[trigger.seq,ids[0],'partner-deferred']]);
    for(const [i,c] of clients.entries()){
      assert.deepEqual(quiet[i].actors.map(a=>a.activity),['Taking space · plaza','Giving Morgan space']);
      assert.ok(quiet[i].actors.every(a=>a.rig&&a.tagVisible),'both real quiet actors and labels visible in composed native view');
      assert.ok(radius(quiet[i].player,before[i].player)<.25);
      assert.equal(quiet[i].allCount,before[i].allCount);
      assert.equal(quiet[i].streetSlots,before[i].streetSlots);
      if(quiet[i].actors.every(a=>a.rig))await c.p.screenshot({path:out+'/'+c.label+'-decision-quiet.png'});
    }
    const resumed=await Promise.all(clients.map(c=>sample(c,{stage:'social',phase:'meeting',visible:true})));
    resumed.forEach(assertIdentity);
    assert.deepEqual(resumed[0].rows,resumed[1].rows,'both native clients rejoin the actual shared meeting');
    for(const [i,c] of clients.entries()){
      const trace=await c.p.evaluate(()=>window.__socialAudit);
      writeFileSync(out+'/'+c.label+'-decision-trace.json',JSON.stringify(trace,null,2));
      auditMotion(trace);
      const departure=trace.filter(f=>f.phase[0]==='Taking space · plaza'&&f.phase[1]==='Giving Morgan space');
      assert.ok(departure.length>=2&&departure.some(f=>f.x[0]<9.8&&f.x[1]>11.8),'actual existing bodies take separate paths');
      assert.ok(departure.some(f=>f.rig.every(Boolean)&&f.root.every((p,j)=>Math.abs(p[0]-f.x[j])<.1&&Math.abs(p[2]-f.z[j])<.1)),'real near rigs present on changed route');
      for(const [j,label] of ['Taking space · plaza','Giving Morgan space'].entries())assert.ok(departure.some(f=>f.rig[j]&&f.tag[j]?.includes(label)),'actual native actor and decision label visible: '+label);
      assert.ok(!c.wanted.some(m=>m.id===c.welcomes.at(-1)?.id&&m.active),'passive native observer remains safe');
      assert.deepEqual(c.errors,[]);
      assert.ok(radius(resumed[i].player,before[i].player)<.25);
      await c.p.screenshot({path:out+'/'+c.label+'-decision-resumed.png'});
    }
    console.log('native autonomous decision',JSON.stringify({cause:trigger.event,quiet,resumed}));
  }finally{trigger.close();}
 }else{
 // Verify same native low-tier slot stays hidden offline (no local actor
 // substituted) and binds the same object following a real fresh welcome.
 await phone.p.evaluate(ids=>{
  window.__socialOriginal=ids.map(id=>window.__cityCitizens.agents.find(a=>a.sharedSocialId===id));
  window.__socialOriginalLocal=window.__socialOriginal.map(a=>a.sharedSocialLocal);
 },ids);
 const n=phone.welcomes.length;
 try{
  await phone.c.setOffline(true);
  await phone.p.waitForFunction(()=>!navigator.onLine&&window.__citySharedResidents===null&&window.__citySharedSocialEnabled&&window.__citySharedSocialAwaitWelcome&&window.__socialOriginal.every(a=>a.hidden&&!a.authorityBound&&!a.slot?.root.visible),null,{timeout});
  await phone.p.waitForFunction(async()=>{
    const {civicPrecinctChannel:c}=await import('/js/civic-precinct-channel.mjs');
    let view;const off=c.subscribe(v=>{view=v});off();return c.needsWelcome&&view?.known===false;
  },null,{timeout});
  assertIdentity(await sample(desktop,{stage:'social',phase:'meeting'}));
 }finally{await phone.c.setOffline(false);}
 // Production online recovery requests a fresh welcome for the two independent previews; no synthetic socket close.
 const reconnected=await sample(phone,{stage:'social',phase:'meeting',visible:true});
 assert.ok(phone.welcomes.length>n);
 assert.deepEqual(reconnected.rows,hold[0].rows);
 assert.equal(await phone.p.evaluate(ids=>ids.every((id,i)=>window.__cityCitizens.agents.find(a=>a.sharedSocialId===id)===window.__socialOriginal[i]&&window.__socialOriginal[i].sharedSocialLocal===window.__socialOriginalLocal[i]),ids),true);
 await phone.p.waitForFunction(async()=>{
  const {civicPrecinctChannel:c}=await import('/js/civic-precinct-channel.mjs');
  let view;const off=c.subscribe(v=>{view=v});off();return !c.needsWelcome&&view?.known===true&&window.__citySharedSocialAwaitWelcome===false;
 },null,{timeout});
 minute(600); // next ordinary work period, no manufacture of employment or courtship events
 const work=await Promise.all(clients.map(c=>sample(c,{stage:'work',changedFrom:[10,11.6],visible:true})));
 for(let i=0;i<clients.length;i++){
  const c=clients[i],s=work[i];assertIdentity(s);
  assert.equal(s.allCount,before[i].allCount);assert.equal(s.streetSlots,before[i].streetSlots);
  assert.ok(radius(s.player,before[i].player)<.25);
  assert.ok(s.actors.every(a=>a.activity==='Plaza grounds shift'&&(!a.tagVisible||a.tag?.includes('Plaza grounds shift'))));
  assert.ok(!c.wanted.some(m=>m.id===c.welcomes.at(-1)?.id&&m.active),'passive players never become wanted');
  assert.deepEqual(c.errors,[]);
  await c.p.screenshot({path:out+'/'+c.label+'-work.png'});
 }
 console.log('native real work resumed',JSON.stringify(work));
 }
 }
}catch(e){
 for(const c of clients){
  const trace=await c.p.evaluate(()=>window.__socialAudit||[]).catch(()=>[]);if(decisions)writeFileSync(out+'/'+c.label+'-failure-trace.json',JSON.stringify(trace,null,2));
  console.log('social native diagnostic',JSON.stringify({client:c.label,welcomes:c.welcomes.length,errors:c.errors,rows:c.wire.slice(-4),state:await c.p.evaluate(()=>({ready:window.__cityCitizens?.ready,error:window.__cityCitizens?.error,enabled:window.__citySharedSocialEnabled,rows:window.__citySharedResidents,actors:window.__cityCitizens?.agents?.filter(a=>a.sharedSocialId).map(a=>({id:a.sharedSocialId,x:a.x,z:a.z,hidden:a.hidden,authority:a.authorityBound,model:a.model,slot:!!a.slot,tag:a.tag?.textContent})),camera:window.__city?.C?.position.toArray()})).catch(()=>null)}));
  await c.p.screenshot({path:out+'/'+c.label+'-failure.png'}).catch(()=>{});
 }
 throw e;
}finally{await browser.close();}
