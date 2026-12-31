// Real opt-in player and passive observer in the same ordinary XRPL city.
// Two actual accepted USE actions, same resident, different utility state.
// No injected game packets, actor state, clock, or runtime position changes.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8387').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.WITHDRAW_SHOTS,rollback=process.env.WITHDRAW_ROLLBACK==='1';if(shots)mkdirSync(shots,{recursive:true});
const draft='I hope you are doing okay.';
const clients=[],browsers=[],delay=ms=>new Promise(r=>setTimeout(r,ms)),wait=120000;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const press=({touch},l)=>touch?l.tap():l.click();
async function open(touch){
 const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});browsers.push(browser);
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});
 await c.routeWebSocket(u=>u.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),rows=new Map(),events=[],requests=[],civic=[],poses=[],welcomes=[],errors=[],receipts=[],chatRequests=[];
 const o={p,c,touch,rows,events,requests,civic,poses,welcomes,errors,receipts,chatRequests};clients.push(o);
 p.on('request',r=>{if(new URL(r.url()).pathname==='/api/npcs/chat')chatRequests.push(r.method());});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text())});
 p.on('websocket',ws=>{
  if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
  ws.on('framereceived',({payload})=>{try{
   const m=JSON.parse(payload);
   if(m.t==='s'&&m.room==='xrpl'||m.t==='w'&&m.room==='xrpl')for(const r of m.residents||[])if(r[0]==='calloway'){
    if(!rows.has(r[6])){rows.set(r[6],r);const rr={row:r,at:performance.now()};receipts.push(rr);o.latest=rr;}
   }
   if(m.t==='wanted')events.push(m);if(m.civic)civic.push(m.civic);if(m.t==='w')welcomes.push(m);
  }catch{}});
  ws.on('framesent',({payload})=>{try {const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift()}}catch{}});
 });
 // Ordinary Explore entry on the real mapped plaza lane. Both endpoints
 // remain inside the native interaction radius without moving the player.
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'-7.5,55.2,0':'-7.7,55.2,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin}),{waitUntil:'domcontentloaded',timeout:wait});
 await p.bringToFront();
 await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&
   window.__citySharedResidents.every(r=>r[8]==='aion-routine')&&
   window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway'&&a.authorityBound&&!a.hidden).length===1&&
   getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
 assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(welcomes.at(-1)?.civic);assert.ok(civic.length);
 const before=await p.evaluate(()=>({pos:window.__city.P.pos.toArray(),n:window.__cityCitizens.agents.length,street:window.__city.pedMesh.count,active:!!window.__cityWanted.active,
  w:innerWidth,h:innerHeight,dpr:window.__city.R.getPixelRatio()}));
 assert.equal(before.street,40);assert.equal(before.active,false);assert.ok(before.dpr>=.59&&before.dpr<=.61);assert.equal(before.w,touch?390:960);assert.equal(before.h,touch?844:640);
 o.before=before;return o;
}
async function activate(o){
 const p=o.p;await p.bringToFront();
 const settings=p.getByRole('button',{name:'Settings',exact:true});
 if(await settings.isVisible()){await press(o,settings);await press(o,p.getByRole('tab',{name:'Destinations',exact:true}))}
 else await press(o,p.getByRole('button',{name:'Movement and games',exact:true}));
 await press(o,p.locator('[data-city-action="infamous"]'));
 await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 const deadline=Date.now()+15000;
 while(Date.now()<deadline&&(!o.poses.length||Date.now()-o.poses.at(-1).at>1200||o.poses.at(-1).md!=='w'))await delay(100);
 assert.ok(o.poses.at(-1)?.md==='w'&&Date.now()-o.poses.at(-1).at<=1200);
 await press(o,p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});
}
async function arm(o){
 await o.p.evaluate(()=>{
  const city=window.__city,cc=window.__cityCitizens,comp=city.comp,render=comp.render,trace=window.__withdrawFrames=[],until=performance.now()+75000;
  comp.render=function(...args){
   if(performance.now()>until){comp.render=render;return render.apply(this,args)}
   const a=cc.agents.find(q=>q.named?.id==='calloway'),slot=a?.slot,at=cc.socialFrameAt;
   if(!a?.authorityBound||a.hidden||!slot?.root.visible||!Number.isFinite(at)||trace.at(-1)?.at===at||trace.length>=1200)return render.apply(this,args);
   let rig=false;const restore=[];
   slot.root.traverse(m=>{
    if(!m.isSkinnedMesh)return;const fn=m.onAfterRender;
    m.onAfterRender=function(...a){if(a[1]===city.S&&a[2]===city.C)rig=true;return fn.apply(this,a)};restore.push(()=>{m.onAfterRender=fn});
   });
   let result;try{result=render.apply(this,args)}finally{for(const r of restore)r()}
   trace.push({at,completedAt:performance.now(),revision:a.sharedResidentRevision,state:a.sharedResidentState,xyz:[a.x,a.y,a.z],root:slot.root.position.toArray(),rig,
    tag:a.tag?.style.display!=='none'?a.tag?.textContent:null,activity:a.sharedLifeActivity,walk:a.walkWeight,player:city.P.pos.toArray(),active:!!window.__cityWanted.active,
    chat:(()=>{const q=document.querySelector('#npcChat'),i=q?.querySelector('input'),n=q?.querySelector('.npcc-shared-pause');return {open:!!window.__npcChatOpen,paused:q?.dataset.sharedPaused==='true',inputDisabled:i?.disabled,sendDisabled:q?.querySelector('button[type=submit]')?.disabled,draft:i?.value,notice:n?.textContent,noticeVisible:!!n&&!n.hidden,provokeHidden:q?.querySelector('.npcc-confront')?.hidden}})()});
   return result;
  };
 });
}
async function readSetup(o){
 await o.p.evaluate(()=>{
  const button=document.getElementById('tUse');
  function read(){
   const city=window.__city,pos=city.P.pos,row=window.__citySharedResidents?.find(r=>r[0]==='calloway'),a=window.__cityCitizens.agents.find(q=>q.named?.id==='calloway');
   const q=button.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2,hit=document.elementFromPoint(x,y),style=getComputedStyle(button);
   const wireDist=row?Math.hypot(pos.x-row[1],pos.z-row[3]):Infinity,renderDist=a?Math.hypot(pos.x-a.x,pos.z-a.z):Infinity;
   const ready=window.__cityWanted.active===true&&city.P.onGround&&!window.__exploreLock?.()&&navigator.onLine&&!document.hidden&&
    city.P.near?.label==='Confront Mr. Calloway'&&button.classList.contains('hot')&&style.display!=='none'&&style.visibility==='visible'&&style.pointerEvents!=='none'&&
    (hit===button||button.contains(hit))&&row?.[7]==='normal'&&a?.authorityBound&&!a.hidden&&wireDist<2.2&&renderDist<2.2;
   return {ready,row,x,y,wireDist,renderDist,label:city.P.near?.label,hit:hit?.id||hit?.tagName};
  }
  window.__withdrawRead=read;window.__withdrawTouches=[];
  document.addEventListener('touchstart',e=>{if(window.__withdrawTouches.length<4)window.__withdrawTouches.push({trusted:e.isTrusted,target:e.target?.closest?.('#tUse')?.id||e.target?.id||e.target?.tagName,...read()})},{capture:true,passive:true});
 });
}
const firstWindow=r=>r?.[7]==='normal'&&r[8]==='aion-routine'&&r[9]===0&&r[1]>=-8.85&&r[1]<=-8.35&&r[5]===1&&Math.sin(r[4])<-.99;
const secondWindow=(r,seq)=>r?.[7]==='normal'&&r[8]==='aion-routine'&&r[9]===1&&r[10]==='recent-disturbance'&&r[11]===seq&&r[1]===-6&&r[5]===0;
async function input(o,which,seq=0){
 const p=o.p;await p.bringToFront();
 const dev=await o.c.newCDPSession(p);
 try{
  const before=await p.waitForFunction(()=>{const s=window.__withdrawRead();return s.ready&&s},null,{timeout:30000}).then(h=>h.jsonValue());
  let gate=null;const start=performance.now(),deadline=start+(which===1?22000:7000);
  while(performance.now()<deadline){
   if(which===1){
    const rr=o.latest;if(rr&&rr.at>=start&&performance.now()-rr.at<=250&&firstWindow(rr.row)){gate=rr;break}
   }else{
    const rr=o.receipts.find(q=>secondWindow(q.row,seq));
    if(rr&&secondWindow(o.latest?.row,seq)&&performance.now()-rr.at>=1800){gate=o.latest;break}
   }
   await delay(25);
  }
  assert.ok(gate,'actual independent routine state provides the qualified action window '+which);
  await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:before.x,y:before.y,id:1}]});
  await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const touches=await p.evaluate(()=>window.__withdrawTouches);
  assert.equal(touches.length,which);const t=touches.at(-1);
  assert.equal(t.trusted,true);assert.equal(t.target,'tUse');assert.equal(t.ready,true);
  assert.deepEqual(o.rows.get(t.row[6]),t.row);
  if(which===1)assert.ok(t.row[1]<=-8.1&&t.row[9]===0,'actual west-end ordinary goal at touch');
  else assert.ok(secondWindow(t.row,seq),'actual recovered opposite-end routine at touch');
  console.log('native withdrawal USE',JSON.stringify({which,before,gate,t}));
  return t.row;
 }finally{await dev.detach()}
}
const joined=async o=>(await o.p.evaluate(()=>window.__withdrawFrames)).flatMap(f=>{
 const row=o.rows.get(f.revision);return row&&row[7]===f.state?[{...f,row}]:[];
});
// A compositor frame can be slow under software rendering (particularly
// two independent browser processes). Join its actual skinned mesh draw to
// the received canonical revision, rather than testing a transient current
// wire row or requiring a fixed x coordinate inside the walking phase.
const firstMoving=(row,seq)=>row[7]==='withdrawing'&&row[8]===seq&&row[5]===1;
function firstJourney(frames,first,seq){
 const walks=frames.filter(f=>f.revision>first[6]&&firstMoving(f.row,seq)&&f.rig&&
   f.activity==='Leaving the disturbance'&&f.tag?.includes('Mr. Calloway')&&f.walk>.15&&distance(f.xyz,f.root)<.05);
 for(const [i,b] of walks.entries()){
  if(b.xyz[0]<=first[1]+.4)continue;
  // Two separate wire revisions AND two actual rendered positions prove
  // motion; a later label/endpoint alone cannot satisfy the gate.
  const a=walks.slice(0,i).find(q=>q.revision<b.revision&&q.at<b.at&&
    q.row[1]<b.row[1]&&q.xyz[0]+.05<b.xyz[0]);
  const arrived=frames.find(q=>q.revision>b.revision&&q.at>b.at&&q.rig&&
    secondWindow(q.row,seq)&&Math.abs(q.xyz[0]+6)<.2&&distance(q.xyz,q.root)<.05);
  if(a&&arrived)return {a,b,arrived};
 }
 return null;
}
function stationaryJourney(frames,first){
 const still=frames.filter(f=>f.revision>first[6]&&f.row[7]==='startled'&&f.rig&&
  f.activity==='Startled'&&f.tag?.includes('Mr. Calloway')&&Math.abs(f.xyz[0]-first[1])<.25);
 for(const startled of still){
  const recovered=frames.find(q=>q.revision>startled.revision&&q.at>startled.at&&q.rig&&
    q.row[7]==='normal'&&q.row[1]<-7&&q.xyz[0]<-7&&distance(q.xyz,q.root)<.05);
  if(recovered)return {startled,recovered};
 }
 return null;
}
async function waitJourney(o,label,receiptReady,evidence){
 const deadline=performance.now()+20000;
 let proof;
 // Do not poll compositor state until the matching actual canonical phase
 // has completed. Retained frames and receipts survive moving past the
 // transient phase between browser evaluation and WebSocket delivery.
 while(performance.now()<deadline){
  if(receiptReady([...o.rows.values()])){
   proof=evidence(await joined(o));
   if(proof){console.log('actual joined render journey',JSON.stringify({label,touch:o.touch,proof}));return;}
  }
  await delay(125);
 }
 assert.fail(label+' requires ordered rendered movement/recovery and matching received revisions ('+(o.touch?'phone':'desktop')+')');
}
async function afterFirst(o,first,seq){
 return waitJourney(o,'first withdrawal',rows=>rows.filter(r=>firstMoving(r,seq)).length>=2&&
  rows.some(r=>secondWindow(r,seq)),frames=>firstJourney(frames,first,seq));
}
async function afterSecond(o,first){
 return waitJourney(o,'stationary reaction',rows=>rows.some(r=>r[6]>first[6]&&r[7]==='startled'&&
  rows.some(q=>q[6]>r[6]&&q[7]==='normal'&&q[1]<-7)),frames=>stationaryJourney(frames,first));
}

try{
 const actor=await open(true);
 const frozen=await actor.c.newCDPSession(actor.p);let observer;
 await frozen.send('Page.setWebLifecycleState',{state:'frozen'});
 try{observer=await open(false)}finally{await frozen.send('Page.setWebLifecycleState',{state:'active'});await frozen.detach()}
 // The already-present passive visitor opens the real contextual chat and
 // composes (but does not send) a draft before the other player opts in.
 await observer.p.bringToFront();
 await observer.p.waitForFunction(()=>window.__city.P.near?.label==='Talk to Mr. Calloway',null,{timeout:30000});
 await observer.p.keyboard.press('KeyE');
 const sheet=observer.p.getByRole('dialog',{name:'Chat with a citizen'});
 await sheet.waitFor();assert.equal(await sheet.locator('.npcc-who b').textContent(),'Mr. Calloway');
 await sheet.getByRole('textbox',{name:'Message'}).fill(draft);
 await activate(actor);await Promise.all(clients.map(arm));await readSetup(actor);
 const base=Math.max(0,...actor.civic.map(c=>c.lastSeq));assert.equal(base,0);
 const first=await input(actor,1),seq=base+1;
 await Promise.all(clients.map(c=>rollback?afterSecond(c,first):afterFirst(c,first,seq)));
 const firstTraces=await Promise.all(clients.map(joined));
 if(rollback){
  for(const c of clients){
   const frames=await joined(c),still=frames.filter(f=>f.revision>first[6]&&f.state==='startled');
   assert.ok(still.some(f=>f.rig&&f.activity==='Startled'&&Math.abs(f.xyz[0]-first[1])<.25),'original stationary reaction with explicit rollback');
   assert.ok(![...c.rows.values()].some(r=>r[7]==='withdrawing'),'no retreat with rollback');
   assert.ok(c.civic.some(x=>x.history?.some(e=>e.seq===seq&&e.kind==='resident-confront'&&e.target==='calloway')));
   console.log('actual rollback stationary reaction',JSON.stringify({touch:c.touch,still:still.slice(-4)}));
  }
 }else for(const [i,c] of clients.entries()){
  const traces=firstTraces[i],visits=traces.filter(f=>f.row[7]==='withdrawing'&&f.row[8]===seq);
  assert.ok(visits.some(f=>f.rig&&f.activity==='Leaving the disturbance'&&f.tag?.includes('Mr. Calloway')&&f.walk>.15&&f.xyz[0]>first[1]+.4));
  assert.ok(visits.every(f=>f.row[9]===1&&f.row[10]==='recent-disturbance'&&f.xyz[0]>=-9.05&&f.xyz[0]<=-5.95&&Math.abs(f.xyz[2]-54)<.01));
  assert.ok(c.civic.some(x=>x.history?.some(e=>e.seq===seq&&e.kind==='resident-confront'&&e.target==='calloway')));
  for(const f of visits){assert.deepEqual(clients[1-i].rows.get(f.revision),f.row);assert.ok(distance(f.xyz,f.root)<.05)}
  console.log('actual first chosen withdrawal',JSON.stringify({touch:c.touch,visits}));
 }
 // The same accepted revision that drove the visible body also controls
 // the actual passive conversation. No fabricated NPC action or chat send.
 const interrupted=firstTraces[1].filter(f=>f.rig&&f.revision>first[6]&&f.state===(rollback?'startled':'withdrawing')&&f.chat?.open&&f.chat.paused&&f.chat.inputDisabled&&f.chat.sendDisabled&&f.chat.provokeHidden&&f.chat.draft===draft&&f.chat.noticeVisible);
 assert.ok(interrupted.length,'actual passive chat paused during rendered response');
 const notice=interrupted.find(f=>rollback?f.chat.notice.includes('was startled'):f.row[5]===1&&f.chat.notice.includes('is stepping away to take some space'));
 assert.ok(notice,'the exact accepted reaction describes actual reason '+JSON.stringify(interrupted.map(f=>({state:f.state,notice:f.chat.notice,row:f.row}))));
 assert.match(notice.chat.notice,/Conversation paused · your draft is kept/);
 assert.deepEqual(observer.chatRequests,[]);
 console.log('passive chat exact accepted reaction notice',JSON.stringify({row:notice.row,activity:notice.activity,chat:notice.chat}));
 await observer.p.waitForFunction(draft=>{const q=document.querySelector('#npcChat'),i=q?.querySelector('input');return q&&!q.hidden&&q.dataset.sharedPaused==='false'&&i?.value===draft&&!i.disabled&&!q.querySelector('button[type=submit]').disabled&&q.querySelector('.npcc-shared-pause').hidden;},draft,{timeout:15000});
 // Close natively and let routine continue; no slow screenshot before the next live action window.
 await sheet.getByRole('button',{name:'Close chat'}).click();await sheet.waitFor({state:'hidden'});
 if(!rollback){
 const second=await input(actor,2,seq),secondSeq=seq+1;
 await Promise.all(clients.map(c=>afterSecond(c,second)));
 for(const [i,c] of clients.entries()){
  const traces=await joined(c),later=traces.filter(f=>f.revision>second[6]),still=later.filter(f=>f.row[7]==='startled');
  assert.ok(still.some(f=>f.rig&&f.activity==='Startled'&&f.tag?.includes('Mr. Calloway')&&Math.abs(f.xyz[0]-second[1])<.25));
  assert.ok(![...c.rows.values()].some(r=>r[7]==='withdrawing'&&r[8]===secondSeq),'second genuine accepted event leaves ordinary goal unchanged, no forced retreat');
  assert.ok(later.some(f=>f.rig&&f.row[7]==='normal'&&f.xyz[0]<-7));
  assert.ok(c.civic.some(x=>x.history?.some(e=>e.seq===secondSeq&&e.kind==='resident-confront'&&e.target==='calloway')));
  assert.equal(Math.max(...c.civic.map(x=>x.lastSeq)),secondSeq,'no fabricated extra incident');
  for(let k=1;k<traces.length;k++){
   const a=traces[k-1],b=traces[k];assert.ok(distance(a.xyz,b.xyz)<=2.4*(b.at-a.at)/1000+.2,'bounded actual visible motion '+JSON.stringify([a,b]));
  }
  const after=await c.p.evaluate(()=>({pos:window.__city.P.pos.toArray(),n:window.__cityCitizens.agents.length,street:window.__city.pedMesh.count,
   count:window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway').length,active:!!window.__cityWanted.active}));
  assert.ok(distance(after.pos,c.before.pos)<.25);assert.equal(after.n,c.before.n);assert.equal(after.street,c.before.street);assert.equal(after.count,1);
  if(c.touch)assert.equal(after.active,true);else{assert.equal(after.active,false);assert.ok(!c.events.some(m=>m.id===c.welcomes.at(-1)?.id&&m.active));}
  assert.deepEqual(c.errors,[]);
  console.log('actual second stationary response and normal recovery',JSON.stringify({touch:c.touch,still,later:later.slice(-6),after}));
 }
 }
 const expected=rollback?1:2;
 assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,expected);
 assert.equal(actor.events.filter(m=>m.why==='resident-confront'&&m.id===actor.welcomes.at(-1).id).length,expected);
 assert.equal(observer.requests.filter(m=>m.op==='resident-confront').length,0);
 // A fresh ordinary browser reconnect must restore this exact existing
 // resident, not spawn a second actor or reset the peer's event.
 const previous=observer.welcomes.length,priorSeq=Math.max(...actor.civic.map(c=>c.lastSeq));
 await observer.p.reload({waitUntil:'domcontentloaded',timeout:wait});
 await observer.p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&
    window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway'&&a.authorityBound&&!a.hidden).length===1&&
    getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
 assert.equal(observer.welcomes.length,previous+1);
 const rejoined=await observer.p.evaluate(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='calloway');return {ids:window.__citySharedResidents.map(r=>r[0]),count:window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway').length,active:window.__cityWanted.active,position:window.__city.P.pos.toArray(),row:window.__citySharedResidents.find(r=>r[0]==='calloway'),revision:a.sharedResidentRevision,xyz:[a.x,a.y,a.z]};});
 assert.deepEqual(rejoined.ids,['calloway','dex']);assert.equal(rejoined.count,1);assert.equal(rejoined.active,false);assert.ok(distance(rejoined.position,observer.before.pos)<.25);
 const latestDeadline=Date.now()+3000;
 while(Date.now()<latestDeadline&&!actor.rows.has(rejoined.revision))await delay(30);
 assert.deepEqual(actor.rows.get(rejoined.revision),observer.rows.get(rejoined.revision),'newly rejoined render uses the same authoritative row as the active peer');
 assert.ok(observer.rows.has(rejoined.revision)&&rejoined.revision>=observer.welcomes.at(-1).residents[0][6]);
 assert.ok(observer.welcomes.at(-1).civic?.lastSeq>=priorSeq);assert.deepEqual(observer.chatRequests,[]);
 for(const c of clients)assert.deepEqual(c.errors,[]);
 console.log('same canonical resident rejoined, no duplicate or player relocation',JSON.stringify(rejoined));
 if(shots)for(const c of clients)await c.p.screenshot({path:shots+'/calloway-recovered-'+(c.touch?'phone':'desktop')+'.png'});
}catch(e){
 for(const c of clients){console.log('native withdrawal diagnostic',JSON.stringify({touch:c.touch,errors:c.errors,receipts:c.receipts.slice(-80),trace:await c.p.evaluate(()=>window.__withdrawFrames).catch(()=>null),requests:c.requests,events:c.events,civic:c.civic.slice(-4)}));if(shots)await c.p.screenshot({path:shots+'/withdrawal-failed-'+(c.touch?'phone':'desktop')+'.png'}).catch(()=>{})}
 throw e;
}finally{for(const c of clients)await c.c.close();for(const b of browsers)await b.close()}
