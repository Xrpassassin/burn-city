// Native phone actor and passive desktop visitor observe the existing
// municipal officer walk a checked response to a real accepted civic event.
// No fabricated game packet, new model, or camera/actor state injection.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {SHARED_OFFICER,validOfficerRoutine} from '../client/js/citizens-core.mjs';
import {readPublicEconomy,INITIAL_RESERVE} from '../client/js/city-npc-economy-core.mjs';
import WebSocket from 'ws';
const id=SHARED_OFFICER.id,choices=process.env.OFFICER_CHOICES_TEST==='1',economyTest=process.env.NPC_ECONOMY_TEST==='1';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
const shots=process.env.CIVIC_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const launch=()=>chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const browser=await launch(),browsers=[browser];
const clients=[],contexts=[],wait=120000,delay=ms=>new Promise(r=>setTimeout(r,ms));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const press=({touch},locator)=>touch?locator.tap():locator.click();
async function open(touch){
  // Use the game's actual supported adaptive-resolution floor (0.6), while
  // preserving phone/desktop CSS sizes, actual city geometry, mesh, and labels.
  // Two full 1x software GPU canvases missed the entire stationary check hold.
  // Two native clients may use separate software GPU processes rather than
  // monopolizing a single serial renderer. The original visit gate keeps its
  // existing single-browser configuration and all same proof thresholds.
  const instance=(choices||economyTest)&&!touch?await launch():browser;if(instance!==browser)browsers.push(instance);
  const c=await instance.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});contexts.push(c);
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),rows=new Map(),sourceByVisit=new Map(),events=[],requests=[],civic=[],poses=[],errors=[],welcomes=[],economy=[],economyAtRows=new Map();
  const client={p,c,touch,rows,sourceByVisit,events,requests,civic,poses,errors,welcomes,economy,economyAtRows};clients.push(client);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error|^citylife /i.test(m.text()))errors.push(m.text())});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),row=m.residents?.find(r=>r[0]===id);
      if(m.aionEconomy)economy.push({packet:m.t,snapshot:m.aionEconomy});
      if(row){rows.set(row[6],row);economyAtRows.set(row[6],economy.at(-1)?.snapshot.state.revision);client.officerWindow={row,receivedAt:performance.now()};const source=m.residents.find(r=>r[0]==='dex');if(source?.[7]==='startled'&&row[7]==='responding')sourceByVisit.set(row[6],source)}if(m.t==='wanted')events.push(m);if(m.civic)civic.push(m.civic);if(m.t==='w')welcomes.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift()}}catch{}});
  });
  // Reuse the original successful 2.8,55.8 Dex interaction fixture. Both
  // ends of his 4,54..57.5 route are <2.2m from this position, unlike x2.35
  // where the live candidate can vanish between prompt render and touch.
  // Both views face the actual precinct beat and checked response corridor.
  // Disable unrelated off-world experiences just as other native city
  // suites do; retain every actual plaza actor, route, rig, label and scene.
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'2.8,55.8,1.95':'1.5,56.3,1.95',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,civicsim:'1'}),{waitUntil:'domcontentloaded',timeout:wait});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===3&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
  assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(civic.length,'actual civic capability welcome');
  if(economyTest){
    const first=readPublicEconomy(welcomes.at(-1)?.aionEconomy);assert.ok(first);assert.equal(first.state.revision,0);assert.equal(first.state.reserve,INITIAL_RESERVE);
    assert.equal(first.state.accounts[id].bank,0);assert.equal(first.state.accounts[id].cash,0);assert.equal(first.shopAuthority,false);
    assert.deepEqual(await p.evaluate(()=>window.__cityAionEconomy),first);
  }
  const budget=await p.evaluate(()=>({ratio:window.__city.R.getPixelRatio(),width:innerWidth,height:innerHeight,drawWidth:window.__city.R.domElement.width,drawHeight:window.__city.R.domElement.height}));
  assert.ok(budget.ratio>=.59&&budget.ratio<=.61&&budget.width===(touch?390:960)&&budget.height===(touch?844:640),'actual low-resolution native renderer with unchanged full CSS viewport');
  assert.ok(Math.abs(budget.drawWidth-budget.width*budget.ratio)<2&&Math.abs(budget.drawHeight-budget.height*budget.ratio)<2,'actual WebGL drawing buffer matches supported resolution');
  console.log('native civic renderer budget',JSON.stringify({touch,...budget}));
  return client;
}
// The legal Dex route includes its southern endpoint z54. At this
// portrait aspect the original default camera projects (2.2,54) outside
// the name-tag cutoff (x≈1.154). Frame the same street with the real native
// two-finger zoom gesture, without changing actor position, yaw, or route.
async function framePhone(actor){
 const p=actor.p,dev=await actor.c.newCDPSession(p);
 const setup=await p.evaluate(()=>{
  const city=window.__city,canvas=city.R.domElement,points=[];
  // Locate two native canvas contacts, not HUD controls. An 80px inward
  // movement changes the game's actual 6.5m camera zoom by ~2m.
  for(let y=Math.round(innerHeight*.28);y<innerHeight*.62;y+=20){
   for(const a of [70,95,110,45]){
    const b=innerWidth-a;
    if(b-a>100&&[a,a+20,a+40,b-40,b-20,b].every(x=>document.elementFromPoint(x,y)===canvas)){points.push({x:a,y},{x:b,y});break;}
   }
   if(points.length)break;
  }
  window.__officerPinchTrace=[];
  const record=e=>{if(e.touches.length===2&&window.__officerPinchTrace.length<16)window.__officerPinchTrace.push({type:e.type,trusted:e.isTrusted,count:e.touches.length})};
  canvas.addEventListener('touchstart',record,{passive:true});canvas.addEventListener('touchmove',record,{passive:true});
  return {points,player:city.P.pos.toArray(),yaw:city.input.yp.yaw,pitch:city.input.yp.pitch,distance:Math.hypot(city.C.position.x-city.P.pos.x,city.C.position.z-city.P.pos.z)};
 });
 assert.equal(setup.points.length,2,'actual canvas has two unobstructed native contact points');
 try{
  const contacts=n=>setup.points.map((v,i)=>({...v,x:v.x+(i===0?n:-n),id:i+10,radiusX:3,radiusY:3,force:1}));
  await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:contacts(0)});
  for(const n of [10,20,30,40])await dev.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:contacts(n)});
  await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }finally{
  await dev.detach();
 }
 // Preflight every legal endpoint of the checked route against the actual
 // live phone camera. Straight-path points lie between these extrema.
 // Retain the existing low-tier skinned-rig distance budget (14×1.18).
 const framed=await p.waitForFunction(async before=>{
  const THREE=await import('three'),city=window.__city,camera=city.C,position=city.P.pos;
  const distance=Math.hypot(camera.position.x-position.x,camera.position.z-position.z);
  if(distance<8.15||distance>8.65)return false;
  camera.updateMatrixWorld(true);
  const points=[[-3,59],[1,59],[2.2,54],[2.2,57.5]].map(([x,z])=>({x,z,ndc:new THREE.Vector3(x,2.15,z).project(camera).toArray(),d:Math.hypot(x-camera.position.x,z-camera.position.z)}));
  const maxX=Math.max(...points.map(v=>Math.abs(v.ndc[0]))),maxY=Math.max(...points.map(v=>Math.abs(v.ndc[1]))),maxD=Math.max(...points.map(v=>v.d));
  if(maxX>=.96||maxY>=.95||maxD>=16.4||points.some(v=>Math.abs(v.ndc[2])>=1))return false;
  const a=window.__cityCitizens.agents.find(a=>a.named?.id==='rowan-hale');
  if(!a?.slot?.root.visible)return false;
  return {points,maxX,maxY,maxD,player:position.toArray(),yaw:city.input.yp.yaw,pitch:city.input.yp.pitch,distance,trace:window.__officerPinchTrace};
 },setup,{timeout:30000,polling:100}).then(h=>h.jsonValue());
 assert.ok(framed.trace.some(e=>e.type==='touchstart'&&e.trusted&&e.count===2)&&framed.trace.some(e=>e.type==='touchmove'&&e.trusted&&e.count===2),'real trusted two-finger gesture');
 assert.ok(dist(framed.player,setup.player)<.05,'zoom never changes the actor position');
 assert.ok(Math.abs(framed.yaw-setup.yaw)<.001&&Math.abs(framed.pitch-setup.pitch)<.001,'zoom never changes the actor look direction');
 console.log('actual portrait checked route framing',JSON.stringify({setup,framed}));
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
async function useFreshDex(actor,sent){
  const p=actor.p;await p.bringToFront();
  await p.evaluate(()=>{
    const button=document.getElementById('tUse');
    const read=()=>{
      const city=window.__city,pos=city.P.pos,row=window.__citySharedResidents?.find(r=>r[0]==='dex');
      const officer=window.__citySharedResidents?.find(r=>r[0]==='rowan-hale');
      const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='dex'),q=button.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;
      const hit=document.elementFromPoint(x,y),style=getComputedStyle(button),label=city.P.near?.label;
      const wireDist=row?Math.hypot(pos.x-row[1],pos.z-row[3]):null,renderDist=a?Math.hypot(pos.x-a.x,pos.z-a.z):null;
      const ready=window.__cityWanted.active===true&&city.P.onGround&&!window.__exploreLock?.()&&navigator.onLine&&!document.hidden&&
        label==='Confront Dex'&&button.classList.contains('hot')&&style.display!=='none'&&style.visibility==='visible'&&style.pointerEvents!=='none'&&q.width>0&&q.height>0&&
        (hit===button||button.contains(hit))&&row?.[7]==='normal'&&a?.authorityBound&&!a.hidden&&wireDist<2.2&&renderDist<2.2;
      // Prefer a longer on-screen walk at preflight. This is NOT part of
      // Dex's actual native action eligibility; the independent officer can
      // naturally move before a player's trusted touch arrives.
      const preferredRoute=row?.[3]>=55.2&&officer?.[7]==='normal'&&officer[1]<=-2.4;
      return {ready,preferredRoute,active:window.__cityWanted.active,ground:city.P.onGround,label,wireDist,renderDist,row,officer,hot:button.classList.contains('hot'),hit:hit?.id||hit?.tagName,rect:[q.x,q.y,q.width,q.height]};
    };
    window.__witnessUseRead=read;window.__witnessUseTrace=[];
    document.addEventListener('touchstart',e=>{
      const t=e.changedTouches[0];if(window.__witnessUseTrace.length<8)window.__witnessUseTrace.push({trusted:e.isTrusted,target:e.target?.closest?.('#tUse')?.id||e.target?.id||e.target?.tagName,x:t?.clientX,y:t?.clientY,...read()});
    },{capture:true,passive:true});
  });
  const before=await p.waitForFunction(choices=>{const s=window.__witnessUseRead();return s.ready&&(choices||s.preferredRoute)?s:false},choices,{timeout:25000}).then(h=>h.jsonValue());
  // Locator.tap's auto-wait took long enough for the independent beat to
  // cross the whole plaza in CI. Dispatch the same real touchscreen input
  // directly at the observed, currently hit-tested USE button center. The
  // captured trusted event still has to hit USE with the real live Dex prompt.
  const [x,y,w,h]=before.rect;
  if(choices){
    // Use a fresh actual westbound beat receipt rather than a late stationary
    // row so the reported east side is a real later walking choice. This is
    // only timing the trusted action, not altering either NPC or player.
    const dev=await actor.c.newCDPSession(p);try{
      const start=performance.now(),deadline=start+35000;let gate;
      while(performance.now()<deadline){
        const w=actor.officerWindow,r=w?.row;
        if(w?.receivedAt>=start&&performance.now()-w.receivedAt<=250&&r[6]>before.officer[6]&&validOfficerRoutine(r)&&
          r[9]===0&&r[10]==='civic-watch'&&r[5]===1&&Math.sin(r[4])<-.99&&r[1]>=-2.6&&r[1]<=-1.6){gate=w;break;}
        await delay(25);
      }
      assert.ok(gate,'fresh real westbound civic beat before endpoint hold');
      console.log('native officer decision admission gate',JSON.stringify(gate));
      await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+w/2,y:y+h/2,id:1}]});
      await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }finally{await dev.detach();}
  }else await p.touchscreen.tap(x+w/2,y+h/2);
  const deadline=Date.now()+8000;
  while(Date.now()<deadline&&actor.requests.filter(m=>m.op==='resident-confront').length===sent)await delay(100);
  if(actor.requests.filter(m=>m.op==='resident-confront').length!==sent+1){
    console.log('native USE rejected diagnostic',JSON.stringify({before,trace:await p.evaluate(()=>window.__witnessUseTrace),requests:actor.requests.slice(-3)}));
    assert.fail('one actual native touch must send one resident confrontation');
  }
  return before;
}
// Read the captured actual input AFTER both brief rendered phases finish, so
// WebGL software rendering is not interrupted by evaluation/screenshot work.
async function verifyUse(actor,before,sent){
  const audit=await actor.p.evaluate(()=>({touches:window.__witnessUseTrace,current:window.__witnessUseRead()}));
  console.log('native officer USE admission',JSON.stringify({before,...audit,requests:actor.requests.slice(-3)}));
  assert.equal(audit.touches.length,1,'exactly one native touch, not retries');
  assert.equal(audit.touches[0].trusted,true,'real phone touchstart');
  assert.equal(audit.touches[0].target,'tUse','actual button received touchstart');
  assert.equal(audit.touches[0].ready,true,'actual live Dex prompt and eligible geometry at input time');
  assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,sent+1,'qualified native touch sent exactly one confrontation');
  assert.equal(actor.requests.findLast(m=>m.op==='resident-confront')?.npc,'dex');
}
async function armAudit(c){
 await c.p.evaluate(({id,choices})=>{
  const audit=window.__civicOfficerVisitAudit=[];const end=performance.now()+(choices?95000:60000);
  function frame(now){
   const cc=window.__cityCitizens,all=cc?.agents.filter(a=>a.named?.id===id)||[],a=all[0],r=window.__citySharedResidents?.find(r=>r[0]===id),s=a?.slot;
   if((r?.[7]==='responding'||choices&&r?.[8]==='aion-duty')&&a?.sharedResidentRevision===r[6]&&a.authorityBound&&!a.hidden&&s?.root.visible){
    const neck=s.bones?.neck,head=s.bones?.head,neckDelta=Math.max(0,...[neck,head].filter(b=>b&&s.saved?.has(b)).map(b=>b.quaternion.angleTo(s.saved.get(b))));
    const yawError=Math.abs(Math.atan2(Math.sin(s.root.rotation.y-r[4]),Math.cos(s.root.rotation.y-r[4])));
    audit.push({at:performance.now(),row:r,count:all.length,roe:cc.agents.filter(a=>a.named?.id==='roe').length,model:a.model,mesh:!!s.root.getObjectByProperty('isSkinnedMesh',true),xyz:[a.x,a.y,a.z],root:s.root.position.toArray(),gap:Math.hypot(a.x-r[1],a.z-r[3]),yawError,speed:a.v,walk:a.walkWeight,check:a.sharedIncidentW,neckDelta,tag:a.tag?.textContent,tagVisible:a.tag?.style.display!=='none',active:window.__cityWanted.active,player:window.__city.P.pos.toArray()});
   }
   if(audit.length<1200&&now<end)requestAnimationFrame(frame);
  }requestAnimationFrame(frame);
 },{id,choices});
}
async function until(fn,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await delay(100)}assert.fail('timed out awaiting actual shared wire receipt')}
async function initial(c){
 return c.p.waitForFunction(id=>{
  const cc=window.__cityCitizens,a=cc?.agents.find(a=>a.named?.id===id),r=window.__citySharedResidents?.find(r=>r[0]===id),s=a?.slot;
  return r?.[7]==='normal'&&s?.root.visible&&a.sharedResidentRevision===r[6]&&Math.hypot(a.x-r[1],a.z-r[3])<.45?{row:r,player:window.__city.P.pos.toArray(),count:cc.agents.filter(a=>a.named?.id===id).length,roe:cc.agents.filter(a=>a.named?.id==='roe').length,model:a.model,active:window.__cityWanted.active}:false;
 },id,{timeout:30000}).then(h=>h.jsonValue());
}
function verifyWire(c,seq,source){
 const rows=[...c.rows.values()],visit=rows.filter(r=>r[7]==='responding'&&r[8]===seq);
 assert.ok(visit.length>=5,'actual moving authoritative rows');
 const phases=[...new Set(visit.map(r=>r[9]))];assert.deepEqual(phases,['approach','check','return']);
 const stand=[2.2,0,source[3]],hold=visit.filter(r=>r[9]==='check');assert.ok(hold.length);
 for(const r of visit){assert.equal(r[0],id);assert.ok(r[1]>=-3&&r[1]<=2.2&&r[3]>=source[3]&&r[3]<=59,'checked plaza response envelope');assert.equal(r[2],0);assert.equal(r[5],r[9]==='check'?0:1);if(r[9]==='check')assert.deepEqual(r.slice(1,4),stand)}
 for(const phase of ['approach','return']){
  const p=visit.filter(r=>r[9]===phase);assert.ok(p.length>=2&&dist(p[0].slice(1,4),p.at(-1).slice(1,4))>.6,'actual path moves each way');
 }
 const first=rows.find(r=>r[6]>visit.at(-1)[6]&&r[7]==='normal');assert.ok(first&&first[3]===59&&first[1]>=-3&&first[1]<=1,'returned to original municipal beat');
 assert.ok(dist(first.slice(1,4),visit.at(-1).slice(1,4))<=.65,'last returning pose and original beat are contiguous');
 return {visit,first};
}
function verifyRender(trace,seq,wires){
 const visit=trace.filter(s=>s.row[8]===seq);
 assert.ok(visit.every(s=>s.count===1&&s.roe===1&&s.speed<=1.65),'one officer, unchanged local Roe, and real rendered speed cap');
 for(let i=1;i<visit.length;i++)assert.ok(dist(visit[i].xyz,visit[i-1].xyz)<=1.6*(visit[i].at-visit[i-1].at)/1000+.1,'no rendered position jump between frames');
 const renders=visit.filter(s=>s.count===1&&s.model==='patrol-officer'&&s.mesh&&s.gap<.5&&s.yawError<.45&&s.tagVisible);
 assert.ok(renders.length>=3,'actual existing officer rig visible in browser');
 for(const phase of ['approach','return']){
  const frames=renders.filter(s=>s.row[9]===phase&&s.walk>.15&&s.speed>0.15&&s.speed<=1.65);
  assert.ok(frames.length>=2&&dist(frames[0].xyz,frames.at(-1).xyz)>.3,'actual authored gait progresses through '+phase);
  for(const f of frames){assert.ok(dist(f.xyz,f.root)<.1);assert.deepEqual(wires.get(f.row[6]),f.row);}
 }
 const checked=renders.find(s=>s.row[9]==='check'&&s.check>.25&&s.neckDelta>.025&&s.speed<.35&&s.tag==='Officer Rowan Hale · Precinct 1 · Checking incident area');
 assert.ok(checked,'actual relaxed incident-area nod rendered, no extra model or invented event');
 assert.deepEqual(wires.get(checked.row[6]),checked.row);
 assert.ok(dist(checked.xyz,checked.root)<.1);return {approach:renders.filter(s=>s.row[9]==='approach').length,return:renders.filter(s=>s.row[9]==='return').length,checked};
}
try{
 const actor=await open(true),frozen=await actor.c.newCDPSession(actor.p);let observer;
 await frozen.send('Page.setWebLifecycleState',{state:'frozen'});try{observer=await open(false)}finally{await frozen.send('Page.setWebLifecycleState',{state:'active'});await frozen.detach()}
 await actor.p.bringToFront();
 const before=await Promise.all([initial(actor),initial(observer)]);
 for(const s of before){if(choices)assert.ok(validOfficerRoutine(s.row));assert.equal(s.count,1);assert.equal(s.roe,1);assert.equal(s.model,'patrol-officer');assert.equal(s.active,false)}
 await framePhone(actor);await activate(actor);await Promise.all([armAudit(actor),armAudit(observer)]);
 const seqBefore=Math.max(...actor.civic.map(c=>c.lastSeq)),sent=actor.requests.filter(m=>m.op==='resident-confront').length;
 // Real interaction at the known stable Dex position. While the authentic
 // officer beat is on its western leg, the resulting route is long enough
 // to observe its actual native gait, without modifying server time/routes.
 const touchBefore=await useFreshDex(actor,sent);
 const event=await until(()=>actor.civic.flatMap(c=>c.history).find(e=>e.seq>seqBefore&&e.kind==='resident-confront'&&e.target==='dex'));
 assert.ok(event);assert.equal(actor.requests.findLast(m=>m.op==='resident-confront')?.npc,'dex');
 const source=await until(()=>[...actor.sourceByVisit.values()].find(r=>r[7]==='startled'));
 assert.ok(source);
 // Continuous native rAF audits are already armed. Let both existing live
 // browsers render without expensive serial screenshot or action requests
 // during their brief approach/check/return. No phase or rig gate changes.
 await until(()=>[actor,observer].every(c=>{const rows=[...c.rows.values()],v=rows.filter(r=>r[7]==='responding'&&r[8]===event.seq);return v.some(r=>r[9]==='return')&&rows.some(r=>r[6]>v.at(-1)[6]&&r[7]==='normal')}),35000);
 const [a,b]=[actor,observer].map(c=>verifyWire(c,event.seq,source));
 if(economyTest){
  await until(()=>[actor,observer].every(c=>c.economy.some(e=>e.packet==='aion-economy'&&e.snapshot.state.revision===1)),10000);
  const snapshots=[actor,observer].map(c=>c.economy.find(e=>e.packet==='aion-economy').snapshot);
  assert.deepEqual(snapshots[0],snapshots[1]);const paid=readPublicEconomy(snapshots[0]);assert.ok(paid);
  assert.equal(paid.state.revision,1);assert.equal(paid.state.reserve,INITIAL_RESERVE-30);assert.equal(paid.state.accounts[id].bank,24);assert.equal(paid.state.accounts[id].cash,6);
  assert.equal(paid.state.lastDuty.seq,event.seq);assert.equal(paid.state.lastDuty.startedAt,event.at);assert.equal(paid.state.lastDuty.target,'dex');
  assert.equal(paid.state.journal.length,1);assert.equal(paid.state.journal[0].kind,'salary');assert.deepEqual(paid.state.businesses,{coffee:0,mart:0,arcade:0});assert.equal(paid.shopAuthority,false);
  for(const [i,c] of [actor,observer].entries()){
    const wire=[a,b][i];assert.ok(wire.visit.every(r=>c.economyAtRows.get(r[6])===0),'actual work phases never prepay');
    assert.equal(c.economy.filter(e=>e.packet==='aion-economy').length,1);
    const shown=await c.p.waitForFunction(()=>window.__cityAionEconomy?.state.revision===1?window.__cityAionEconomy:false,null,{timeout:10000}).then(h=>h.jsonValue());
    assert.deepEqual(shown,paid);
  }
  console.log('actual shared NPC payroll receipt after real duty phases',JSON.stringify({event,paid,visits:[a.visit.length,b.visit.length]}));
 }
 const common=a.visit.filter(r=>observer.rows.has(r[6]));assert.deepEqual([...new Set(common.map(r=>r[9]))],['approach','check','return']);
 for(const r of common)assert.deepEqual(observer.rows.get(r[6]),r,'two sockets see exactly same server row/revision');
 const trace=await Promise.all([actor,observer].map(c=>c.p.evaluate(()=>window.__civicOfficerVisitAudit)));
 await verifyUse(actor,touchBefore,sent);
 assert.ok(trace[0].filter(s=>s.row[8]===event.seq).every(s=>s.active===true),'officer never changed the active player mode');
 assert.ok(trace[1].filter(s=>s.row[8]===event.seq).every(s=>s.active===false),'officer never activated the passive visitor');
 const rendered=[],renderFailures=[];
 for(const [i,c] of clients.entries())try{rendered.push(verifyRender(trace[i],event.seq,c.rows));}
 catch(e){if(!choices)throw e;renderFailures.push(e);console.log('existing strict visit render gate failed',JSON.stringify({touch:c.touch,message:e.message}));}
 // The optional follow-up test still captures independent evidence if a
 // preceding native rendering gate fails. Never mark this run green unless
 // ALL of the original gait/pose/visit assertions also passed.
 if(choices)for(const [i,frames] of trace.entries()){
  const first=frames.findIndex(f=>f.row[7]==='responding');
  const ordinary=frames.slice(0,first).find(f=>validOfficerRoutine(f.row)&&f.row[10]==='civic-watch'&&f.count===1&&f.roe===1&&f.mesh&&f.gap<.45&&f.tagVisible&&f.tag?.match(/Walking the plaza beat|Watching the plaza/));
  assert.ok(ordinary,'actual ordinary duty before accepted event');assert.deepEqual(clients[i].rows.get(ordinary.row[6]),ordinary.row);
 }
 // Only this explicit native player input stands down after the actual
 // officer already returned; the municipal response never changes mode.
 await press(actor,actor.p.getByRole('button',{name:'Stand down',exact:true}));
 await actor.p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:15000});
 if(choices){
  const matched=await Promise.all(clients.map(c=>c.p.waitForFunction(seq=>{
    const f=window.__civicOfficerVisitAudit||[],good=f.filter(s=>s.row[7]==='normal'&&s.row[8]==='aion-duty'&&s.row[9]===1&&s.row[10]==='civic-followup'&&s.row[11]===seq&&
      s.count===1&&s.roe===1&&s.model==='patrol-officer'&&s.mesh&&s.gap<.45&&s.tagVisible&&s.row[5]===1&&s.walk>.15&&s.speed>.15&&s.tag==='Officer Rowan Hale · Precinct 1 · Checking the reported side');
    return good.length>=2&&good.at(-1).xyz[0]-good[0].xyz[0]>.35?[good[0],good.at(-1)]:false;
  },event.seq,{timeout:40000}).then(h=>h.jsonValue())));
  for(const [i,frames] of matched.entries())for(const f of frames){assert.deepEqual(clients[i].rows.get(f.row[6]),f.row);assert.ok(dist(f.xyz,f.root)<.1);}
  const commonChoice=[...actor.rows.values()].find(r=>validOfficerRoutine(r)&&r[10]==='civic-followup'&&r[11]===event.seq&&observer.rows.has(r[6]));
  assert.ok(commonChoice);assert.deepEqual(observer.rows.get(commonChoice[6]),commonChoice);
  assert.ok(matched[1].every(f=>f.active===false));
  console.log('native independently chosen municipal follow-up after return',JSON.stringify({cause:event,matched,commonChoice}));
 }
 const final=await Promise.all([initial(actor),initial(observer)]);
 for(const [i,c] of [actor,observer].entries()){
  assert.equal(final[i].active,false);assert.ok(dist(final[i].player,before[i].player)<.25,'no player teleport due to officer');assert.equal(final[i].count,1);assert.equal(final[i].roe,1);
  assert.ok(!c.events.some(m=>m.active&&m.id===c.welcomes.at(-1).id&&c===observer),'passive observer remains outside pursuit');
  assert.equal(c.errors.length,0,JSON.stringify(c.errors));
  assert.equal(c.civic.at(-1).lastSeq,event.seq,'municipal visit does not manufacture a second civic event');
  if(shots)await c.p.screenshot({path:shots+'/officer-visit-'+(c.touch?'phone':'desktop')+'-returned.png'});
 }
 console.log('native civic municipal visit',JSON.stringify({event,source,wire:[a,b],rendered,final}));
 if(economyTest){
  for(const room of ['xrpl','solana','sui']){
   const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city'+(room==='xrpl'?'':'&city='+room));
   try{const welcome=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('no native room welcome '+room)),8000);
    ws.on('error',reject);ws.on('message',raw=>{try{const m=JSON.parse(raw);if(m.t==='w'){clearTimeout(timer);resolve(m);}}catch(e){clearTimeout(timer);reject(e);}});
   });
   assert.equal(welcome.room,room);
   if(room==='xrpl'){assert.deepEqual(welcome.aionEconomy,actor.economy.at(-1).snapshot);}
   else assert.equal(Object.hasOwn(welcome,'aionEconomy'),false);
   }finally{ws.close();}
  }
  console.log('actual fresh XRPL NPC payroll welcome and SOL/SUI isolation');
 }
 if(renderFailures.length)throw renderFailures[0];
}catch(e){
 for(const c of clients){console.log('municipal visit diagnostic',JSON.stringify({touch:c.touch,errors:c.errors,rows:[...c.rows.values()].slice(-24),civic:c.civic.slice(-3),requests:c.requests.slice(-5),audit:await c.p.evaluate(()=>window.__civicOfficerVisitAudit).catch(()=>null)}));if(shots)await c.p.screenshot({path:shots+'/officer-visit-failed-'+(c.touch?'phone':'desktop')+'.png'}).catch(()=>{})}
 throw e;
}finally{for(const c of contexts)await c.close();for(const b of browsers)await b.close()}
