// Native phone actor and desktop passive observer see actual NPC helping
// another after a genuine opt-in touch. Public Explore and ordinary input.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {chromium} from 'playwright';
import {primeWorkHelp} from './city-social-help-rooms.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');const clock=process.env.SOCIAL_CLOCK_FILE;assert.ok(clock?.startsWith('/tmp/'));
writeFileSync(clock+'.next','600');renameSync(clock+'.next',clock);
const shots=process.env.CIVIC_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browsers=[];
const clients=[],contexts=[],wait=120000,delay=ms=>new Promise(r=>setTimeout(r,ms));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const press=({touch},locator)=>touch?locator.tap():locator.click();
async function open(touch){
  // Each peer gets its own actual browser/GPU process. Two contexts in a
  // single Chromium share the software GPU queue; a slow desktop frame can
  // starve the phone (or vice versa) for the entire ~1.17s return phase.
  const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});browsers.push(browser);
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});contexts.push(c);
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),rows=new Map(),events=[],requests=[],civic=[],poses=[],errors=[],welcomes=[];
  const receivedPairs=new Map(),receiptTimes=[];
  const client={p,c,touch,rows,events,requests,civic,poses,errors,welcomes,receivedPairs,receiptTimes};clients.push(client);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error|^citylife /i.test(m.text()))errors.push(m.text())});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);
      for(const row of m.residents||[])if(row[0]==='resident-19'||row[0]==='dex')rows.set(row[6],row);
      if(m.t==='s'&&m.room==='xrpl'){
        const dex=m.residents?.find(r=>r[0]==='dex'),helper=m.residents?.find(r=>r[0]==='resident-19');
        if(dex&&helper){
          // JSON-parsed rows are immutable receipt evidence, not mutable
          // client objects. Keep the exact pair from one server snapshot.
          receivedPairs.set(helper[6]+':'+dex[6],[helper,dex]);receiptTimes.push({at:performance.now(),helper:helper.slice(),dex:dex.slice()});if(receiptTimes.length>2048)receiptTimes.shift();
          if(receivedPairs.size>2048)receivedPairs.delete(receivedPairs.keys().next().value);
          if(dex[6]!==client.helpWindow?.dex[6])client.helpWindow={dex,helper,receivedAt:performance.now()};
        }
      }
      if(m.t==='wanted')events.push(m);if(m.civic)civic.push(m.civic);if(m.t==='w')welcomes.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift()}}catch{}});
  });
  // Reuse the original successful 2.8,55.8 Dex interaction fixture. Both
  // ends of his 4,54..57.5 route are <2.2m from this position, unlike x2.35
  // where the live candidate can vanish between prompt render and touch.
  // Face east across the actual open plaza, alongside the helper corridor.
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'2.8,55.8,-0.82':'3,52.5,-2.08',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,civicsim:'1'}),{waitUntil:'domcontentloaded',timeout:wait});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===4&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
  assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(civic.length&&welcomes.at(-1)?.residentSocial,'actual independent civic/social welcome');
  const b=await p.evaluate(()=>({r:window.__city.R.getPixelRatio(),w:innerWidth,h:innerHeight,dw:window.__city.R.domElement.width,dh:window.__city.R.domElement.height}));
  assert.ok(b.r>=.59&&b.r<=.61&&b.w===(touch?390:960)&&b.h===(touch?844:640)&&Math.abs(b.dw-b.w*b.r)<2&&Math.abs(b.dh-b.h*b.r)<2,'actual supported two-native renderer '+JSON.stringify(b));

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
  const dev=await actor.c.newCDPSession(p);
  try{
  const point=await p.evaluate(()=>{
    const button=document.getElementById('tUse');
    const read=()=>{
      const city=window.__city,pos=city.P.pos,row=window.__citySharedResidents?.find(r=>r[0]==='dex');
      const helper=window.__citySharedResidents?.find(r=>r[0]==='resident-19');
      const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='dex'),q=button.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;
      const hit=document.elementFromPoint(x,y),style=getComputedStyle(button),label=city.P.near?.label;
      const wireDist=row?Math.hypot(pos.x-row[1],pos.z-row[3]):null,renderDist=a?Math.hypot(pos.x-a.x,pos.z-a.z):null;
      const ready=window.__cityWanted.active===true&&city.P.onGround&&!window.__exploreLock?.()&&navigator.onLine&&!document.hidden&&
        label==='Confront Dex'&&button.classList.contains('hot')&&style.display!=='none'&&style.visibility==='visible'&&style.pointerEvents!=='none'&&q.width>0&&q.height>0&&
        (hit===button||button.contains(hit))&&row?.[7]==='normal'&&a?.authorityBound&&!a.hidden&&wireDist<2.2&&renderDist<2.2&&row[3]>=54&&row[3]<=55&&helper?.[8]==='rest'&&helper[9]==='idle'&&helper[1]===7&&helper[5]===0&&helper.length===10;
      // Morgan is actually stationary at his normal rest endpoint after
      // the prior accepted work help. Dex alone needs timing headroom.
      const launchReady=ready&&(row[5]===0||Math.cos(row[4])<0||row[3]<=54.4);
      return {ready,launchReady,active:window.__cityWanted.active,ground:city.P.onGround,label,wireDist,renderDist,row,helper,hot:button.classList.contains('hot'),hit:hit?.id||hit?.tagName,rect:[q.x,q.y,q.width,q.height]};
    };
    window.__witnessUseRead=read;window.__witnessUseTrace=[];
    document.addEventListener('touchstart',e=>{
      const t=e.changedTouches[0];if(window.__witnessUseTrace.length<8)window.__witnessUseTrace.push({trusted:e.isTrusted,target:e.target?.closest?.('#tUse')?.id||e.target?.id||e.target?.tagName,x:t?.clientX,y:t?.clientY,...read()});
    },{capture:true,passive:true});
    const q=button.getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2};
  });
  // The HUD button has already passed hit-testing on the live renderer.
  // Locator.tap performs extra actionability frames; on SwiftShader that
  // delayed input 2.5s, beyond the naturally moving eligible pair. Dispatch
  // a trusted browser touch instead and audit its actual state after the
  // fresh room receipt timing gate below.
  const beforeHandle=await p.waitForFunction(point=>{const s=window.__witnessUseRead();return s.launchReady&&Math.abs(s.rect[0]+s.rect[2]/2-point.x)<1&&Math.abs(s.rect[1]+s.rect[3]/2-point.y)<1?s:false},point,{timeout:30000});
  const before=await beforeHandle.jsonValue();
  await beforeHandle.dispose();
  // A stationary south-end row says nothing about how much of Dex's
  // 1700ms rest is left. On a slow renderer the old rAF preflight can
  // return a valid but late-rest row, then the real touch happens after
  // he has left the helper's checked lane. Keep the exact DOM/geometry
  // preflight above and actual trusted-touch audit below; time the single
  // touch from a NEW actual room receipt, moving south toward the rest.
  // At z54.2..54.8 inbound, the remaining approach + rest + outward
  // travel to z55 is over 3 seconds. No extra clock advance, actor pose
  // or synthetic server action is used.
  let gate=null;const gateStarted=performance.now(),gateDeadline=gateStarted+18000;
  while(performance.now()<gateDeadline){
    const w=actor.helpWindow,d=w?.dex,h=w?.helper;
    if(w?.receivedAt>=gateStarted&&performance.now()-w.receivedAt<=250&&d[7]==='normal'&&
      d[1]===4&&d[2]===0&&d[3]>=54.2&&d[3]<=54.8&&d[5]===1&&Math.cos(d[4])<-.99&&
      h[1]===7&&h[2]===0&&h[3]===54&&h[5]===0&&h[7]==='normal'&&h[8]==='rest'&&h[9]==='idle'&&h.length===10){
      gate=w;break;
    }
    await delay(25);
  }
  assert.ok(gate,'fresh actual southbound room receipt with helper at real rest endpoint');
  // No renderer round trip between this fresh receipt and the native
  // dispatch. The capture listener still verifies exact live eligibility.
  await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1}]});
  await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const deadline=Date.now()+8000;
  while(Date.now()<deadline&&actor.requests.filter(m=>m.op==='resident-confront').length===sent)await delay(100);
  const audit=await p.evaluate(()=>({touches:window.__witnessUseTrace,current:window.__witnessUseRead()}));
  console.log('native help USE admission',JSON.stringify({before,gate,...audit,requests:actor.requests.slice(-3)}));
  assert.equal(audit.touches.length,1,'exactly one native touch, not retries');
  assert.equal(audit.touches[0].trusted,true,'real phone touchstart');
  assert.equal(audit.touches[0].target,'tUse','actual button received touchstart');
  assert.equal(audit.touches[0].ready,true,'actual live Dex prompt and eligible geometry at input time');
  assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,sent+1,'qualified native touch sent exactly one confrontation');
  assert.equal(actor.requests.findLast(m=>m.op==='resident-confront')?.npc,'dex');
  }finally{await dev.detach()}
}

async function armAudit(client){
  await client.p.evaluate(({slow,slowApproach})=>{
    const trace=window.__helpFrames=[],until=performance.now()+45000;
    const city=window.__city,composer=city.comp,render=composer.render;
    const longTasks=window.__helpLongTasks=[],stallLog=window.__helpStall=[],approachStall=window.__helpApproachStall=[];
    if(slowApproach){
      // A genuine trusted USE starts the existing action. Delay the phone's
      // main thread immediately afterwards; the independent server and
      // desktop peer continue receiving ordinary motion receipts.
      const delayPhone=e=>{
        if(!e.isTrusted||!e.target?.closest?.('#tUse'))return;
        document.removeEventListener('touchstart',delayPhone,true);
        setTimeout(()=>{const start=performance.now();while(performance.now()-start<1450){};approachStall.push({start,end:performance.now()});},0);
      };
      document.addEventListener('touchstart',delayPhone,{capture:true,passive:true});
    }
    try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(longTasks.length<1000)longTasks.push({start:e.startTime,duration:e.duration})}).observe({type:'longtask',buffered:false})}catch{}
    let stalled=false;
    // Measure completed actual city draws, not an independent RAF which
    // can observe updated state before it renders or miss a short phase.
    // Preserve every original mesh callback and the compositor itself.
    composer.render=function(...args){
      const cc=window.__cityCitizens,rows=['resident-19','dex'].map(id=>window.__citySharedResidents?.find(r=>r[0]===id));
      const a=[cc.agents.find(q=>q.sharedSocialId==='resident-19'),cc.agents.find(q=>q.named?.id==='dex')];
      const eligible=rows.every(Boolean)&&a.every(q=>q?.authorityBound&&!q.hidden)&&Number.isFinite(cc.socialFrameAt)&&trace.at(-1)?.at!==cc.socialFrameAt&&trace.length<1200;
      if(!eligible||performance.now()>=until){if(performance.now()>=until)composer.render=render;return render.apply(this,args)}
      const drawn=[false,false],restore=[];
      for(const [i,q] of a.entries())q.slot?.root.traverse(o=>{
        if(!o.isSkinnedMesh)return;
        const original=o.onAfterRender;
        o.onAfterRender=function(...drawArgs){if(drawArgs[1]===city.S&&drawArgs[2]===city.C)drawn[i]=true;return original.apply(this,drawArgs)};
        restore.push(()=>{o.onAfterRender=original});
      });
      let result;
      try{result=render.apply(this,args)}finally{for(const r of restore)r()}
      const actors=a.map((q,i)=>{const s=q.slot,b=s?.bones?.neck,delta=b&&s.saved?.has(b)?b.quaternion.angleTo(s.saved.get(b)):0;
        return {id:rows[i][0],revision:q.sharedResidentRevision,xyz:[q.x,q.y,q.z],root:s?.root.position.toArray()||null,rig:!!s?.root.visible&&!!s.root.getObjectByProperty('isSkinnedMesh',true)&&drawn[i],
          tag:q.tag?.style.display!=='none'?q.tag?.textContent:null,support:q.sharedSupportW||0,neck:delta,
          gait:q.walkWeight||0,approachVisual:q.sharedHelpApproachVisual||null,
          returnVisual:q.sharedHelpReturnRevision?{revision:q.sharedHelpReturnRevision,seq:q.sharedHelpReturnSeq}:null};
      });
      trace.push({at:cc.socialFrameAt,completedAt:performance.now(),rows,actors,active:!!window.__cityWanted?.active,player:city.P.pos.toArray()});
      if(slow&&!stalled&&drawn[0]&&rows[0][9]==='help-check'&&actors[0].revision===rows[0][6]){
        // Optional regression reproducer: a real slow main thread across
        // the short authoritative return, never changed clocks or state.
        stalled=true;setTimeout(()=>{const start=performance.now();while(performance.now()-start<1900){};stallLog.push({start,end:performance.now()});},1450);
      }
      return result;
    };

  },{slow:client.touch&&process.env.SOCIAL_SLOW_RENDER==='1',slowApproach:client.touch&&process.env.SOCIAL_SLOW_APPROACH==='1'});
}
// The citizen tick and composer draw are independent of socket delivery.
// A newer wire snapshot can arrive between them. Match the two actual
// drawn actor revisions to the immutable pair received in one authoritative
// server snapshot. Never label an older model with a newer wire phase.
function renderedPairs(client,trace){
  return trace.flatMap(f=>{
    const rows=client.receivedPairs.get(f.actors.map(q=>q.revision).join(':'));
    if(!rows||!rows.every((r,i)=>r[0]===f.actors[i].id&&r[6]===f.actors[i].revision))return [];
    const q=f.actors[0],visual=q.returnVisual,r=visual&&client.rows.get(visual.revision);
    const returnSource=r?.[0]==='resident-19'&&r[9]==='help-return'&&r[10]===visual.seq&&
      r[6]===visual.revision&&r[6]<=q.revision&&[...client.receivedPairs.values()].some(pair=>pair[0][6]===r[6])?r:null;
    // An accepted approach receipt may coalesce with the latest check.
    // Verify the actual visual source just as for the existing return
    // path; never substitute that source for the current drawn authority.
    const av=q.approachVisual,ar=av&&client.rows.get(av.revision);
    const approachSource=ar?.[0]==='resident-19'&&ar[9]==='help-approach'&&ar[10]===av.seq&&ar[6]===av.revision&&
      ar[6]<q.revision&&rows[0][9]==='help-check'&&rows[0][10]===ar[10]&&rows[0][8]===ar[8]&&rows[0][12]===ar[12]&&
      [...client.receivedPairs.values()].some(pair=>pair[0][6]===ar[6]&&pair[1][7]==='startled')?ar:null;
    return [{...f,wireRows:f.rows,rows,returnSource,approachSource}];
  });
}
function currentCheck(trace,seq){
  return trace.find(f=>f.rows[0][9]==='help-check'&&f.rows[0][10]>seq&&f.rows[1][7]==='reassured'&&f.rows[1][8]===f.rows[0][10]&&f.rows[1][9]==='npc-help'&&
    f.actors.every((q,i)=>q.rig&&q.revision===f.rows[i][6]&&Math.hypot(q.xyz[0]-f.rows[i][1],q.xyz[2]-f.rows[i][3])<.5)&&
    f.actors[0].tag?.includes('Checking on Dex')&&f.actors[1].tag?.includes('Reassured by Morgan')&&f.actors[1].support>.25&&f.actors[1].neck>.02);
}
async function recoverAndRead(client){
  // Do not force any compositor round-trip during the short interaction.
  // The actual render callback has retained approach, check and return;
  // wait for ordinary recovery and one genuinely drawn returning helper.
  await client.p.waitForFunction(()=>{
    const rows=window.__citySharedResidents,a=rows?.find(r=>r[0]==='resident-19'),d=rows?.find(r=>r[0]==='dex');
    return a?.length===10&&a[8]==='rest'&&a[9]==='idle'&&a[1]===7&&a[5]===0&&d?.[7]==='normal'&&
      window.__helpFrames.some(f=>f.actors[0].rig&&f.actors[0].tag?.includes('Returning to plaza'))&&
      window.__helpFrames.some(f=>f.actors[0].rig&&f.actors[0].revision===a[6]&&Math.abs(f.actors[0].xyz[0]-a[1])<.04&&f.actors[0].tag?.includes('Resting · plaza'));
  },null,{timeout:30000});
  const trace=await client.p.evaluate(()=>({frames:window.__helpFrames,longTasks:window.__helpLongTasks,stall:window.__helpStall,approachStall:window.__helpApproachStall}));
  if(process.env.SOCIAL_SLOW_RENDER==='1'){
    console.log('full help evidence',JSON.stringify({touch:client.touch,trace,receipts:client.receiptTimes.filter(r=>r.helper[10]>0)}));
    if(client.touch){assert.ok(trace.stall.some(s=>s.end-s.start>=1800),'actual main-thread render stall');assert.ok(trace.longTasks.some(t=>t.duration>=1800),'actual observed long task');}
  }
  if(client.touch&&process.env.SOCIAL_SLOW_APPROACH==='1')assert.ok(trace.approachStall.some(s=>s.end-s.start>=1450)&&trace.longTasks.some(t=>t.duration>=1450),'actual trusted-touch main-thread stall during independent server approach');
  return renderedPairs(client,trace.frames);
}

try{
 const actor=await open(true);await zoomPhone(actor);
 const frozen=await actor.c.newCDPSession(actor.p);let observer;
 await frozen.send('Page.setWebLifecycleState',{state:'frozen'});try{observer=await open(false)}finally{await frozen.send('Page.setWebLifecycleState',{state:'active'});await frozen.detach()}
 const before=await Promise.all(clients.map(c=>c.p.evaluate(()=>({player:window.__city.P.pos.toArray(),count:window.__cityCitizens.agents.length,street:window.__city.pedMesh.count,active:!!window.__cityWanted?.active}))));
 assert.ok(before.every(b=>!b.active&&b.street===40));
 // Both already-connected native peers observe one real ordinary work help
 // through an independently opted-in actual room peer. Keep these clients
 // passive through the whole first incident, then observe the helper walk
 // to his normal rest endpoint. The existing schedule fixture sets time,
 // never injects memory, route progress, gestures or incident state.
 const workSeq=await primeWorkHelp();
 for(const c of clients){
  await c.p.waitForFunction(()=>{const rows=window.__citySharedResidents,h=rows?.find(r=>r[0]==='resident-19'),d=rows?.find(r=>r[0]==='dex');return h?.[8]==='rest'&&h[9]==='idle'&&h[1]===7&&h[5]===0&&h.length===10&&d?.[7]==='normal'&&!window.__cityWanted?.active},null,{timeout:15000});
  const received=[...c.rows.values()];
  assert.ok(c.civic.some(m=>m.history?.some(e=>e.seq===workSeq&&e.kind==='resident-confront'&&e.target==='dex')),'both native peers received prior real civic incident');
  assert.ok(received.some(r=>r[0]==='resident-19'&&r[9]==='help-approach'&&r[10]===workSeq&&r[12]==='nearby-distress'));
  assert.ok(received.some(r=>r[0]==='resident-19'&&r[9]==='help-check'&&r[10]===workSeq));
  assert.ok(received.some(r=>r[0]==='dex'&&r[7]==='reassured'&&r[8]===workSeq&&r[9]==='npc-help'&&r[10]==='resident-19'));
  assert.ok(received.some(r=>r[0]==='resident-19'&&r[9]==='help-return'&&r[10]===workSeq));
  assert.ok(received.some(r=>r[0]==='resident-19'&&r[8]==='rest'&&r[9]==='idle'&&r[1]===7));
  assert.ok(!c.events.some(m=>m.id===c.welcomes.at(-1)?.id&&m.active),'both native observers remain passive during prior work help');
 }
 await activate(actor);
 const prior=Math.max(...actor.civic.map(c=>c.lastSeq)),sent=actor.requests.filter(m=>m.op==='resident-confront').length;
 assert.equal(prior,workSeq,'only the genuine initial accepted civic event preceded the native touch');
 await Promise.all(clients.map(armAudit));
 await useFreshDex(actor,sent);
 // Never interrupt these short real approach/check/return phases with a
 // compositor screenshot. Both native render callbacks are already armed;
 // retain their actual matching check frame and wait for real recovery first.
 const traces=await Promise.all(clients.map(recoverAndRead));
 const [a,b]=traces.map(t=>currentCheck(t,prior));
 assert.ok(a&&b,'both actual drawn check pairs match one authoritative receipt and learned reassurance');const seq=a.rows[0][10];
 assert.equal(b.rows[0][10],seq);assert.deepEqual(a.rows.map(r=>r.slice(8)),b.rows.map(r=>r.slice(8)));
 for(const [i,c] of clients.entries()){
  const f=[a,b][i];assert.equal(f.rows[0][1],5.8);assert.equal(f.rows[0][12],'learned-help');assert.equal(f.rows[0][8],'rest');
  assert.deepEqual(f.rows[1].slice(8),[seq,'npc-help','resident-19']);
  assert.ok(f.actors.every((q,j)=>dist(q.xyz,q.root)<.1&&Math.abs(q.xyz[2]-f.rows[j][3])<.5));
  assert.ok(c.civic.some(m=>m.history?.some(e=>e.seq===seq&&e.kind==='resident-confront'&&e.target==='dex')));
  for(const r of f.rows)assert.deepEqual(c.rows.get(r[6]),r);
  const visit=traces[i].filter(f=>f.rows[0][10]===seq||f.returnSource?.[10]===seq);
  console.log('native actual help visit frames',JSON.stringify({touch:c.touch,seq,visit}));
  const directFrames=visit.filter(f=>f.rows[0][9]==='help-approach'&&f.actors[0].rig);
  const directApproach=directFrames.some(f=>f.actors[0].tag?.includes('Going to check on Dex'));
  if(directFrames.length)assert.ok(directApproach,'actual visible helper approaching');
  const coalescedFrame=visit.find(f=>f.approachSource?.[10]===seq&&f.actors[0].rig&&f.actors[0].tag?.includes('Going to check on Dex')&&
    f.actors[0].gait>.1&&f.actors[0].approachVisual.fromX>f.actors[0].xyz[0]+.001&&
    f.actors[0].approachVisual.fromX<=8.5&&f.actors[0].xyz[0]>=5.79&&f.rows[0][9]==='help-check');
  assert.ok(directApproach||coalescedFrame,'actual visible helper approaching from a genuine received row and real gait');
  if(c.touch&&process.env.SOCIAL_SLOW_APPROACH==='1')assert.ok(coalescedFrame,'actual delayed approach renders genuine accepted walking while authority is already check');
  if(coalescedFrame){
    // Never weaken the original speed cap for the first coalesced walk
    // just because its most recent prior draw was the ordinary rest row.
    const priorDraw=traces[i].findLast(q=>q.at<coalescedFrame.at&&q.actors[0].rig);
    assert.ok(priorDraw&&dist(priorDraw.actors[0].xyz,coalescedFrame.actors[0].xyz)<=1.8*(coalescedFrame.at-priorDraw.at)/1000+.05);
    assert.ok(coalescedFrame.actors[0].approachVisual.fromX-coalescedFrame.actors[0].xyz[0]<=1.8*.8+.01);
  }
  console.log('actual approach presentation',JSON.stringify({touch:c.touch,seq,directApproach,coalescedApproach:!!coalescedFrame}));
  assert.ok(visit.some(f=>f.returnSource?.[10]===seq&&f.actors[0].rig&&f.actors[0].tag?.includes('Returning to plaza')&&f.actors[0].xyz[0]>5.84),'actual visible moving helper returning from a genuine received return row');
  if(c.touch&&process.env.SOCIAL_SLOW_RENDER==='1')assert.ok(visit.some(f=>f.returnSource?.[10]===seq&&f.rows[0][9]==='idle'&&f.rows[0][6]>f.returnSource[6]&&f.actors[0].rig&&f.actors[0].tag?.includes('Returning to plaza')&&f.actors[0].xyz[0]>5.84),'real delayed moving return shows its accepted activity without replacing latest idle authority');
  for(let k=1;k<visit.length;k++)assert.ok(dist(visit[k-1].actors[0].xyz,visit[k].actors[0].xyz)<=1.8*(visit[k].at-visit[k-1].at)/1000+.05,'actual completed-frame speed cap');
  assert.ok(visit.every(f=>f.actors[0].xyz[0]>=5.79&&f.actors[0].xyz[0]<=8.51&&Math.abs(f.actors[0].xyz[2]-54)<.01));
  const rest=traces[i].findLast(f=>f.rows[0][9]==='idle'&&f.rows[0][1]===7&&f.actors[0].rig&&f.actors[0].tag?.includes('Resting · plaza')&&Math.abs(f.actors[0].xyz[0]-7)<.04);
  assert.ok(rest&&rest.at>visit.at(-1).at,'actual completed rest frame after returning');
  assert.ok(dist(visit.at(-1).actors[0].xyz,rest.actors[0].xyz)<=1.8*(rest.at-visit.at(-1).at)/1000+.05,'bounded final physical settlement');
  const after=await c.p.evaluate(()=>({player:window.__city.P.pos.toArray(),count:window.__cityCitizens.agents.length,street:window.__city.pedMesh.count}));
  assert.ok(dist(after.player,before[i].player)<.25);assert.equal(after.count,before[i].count);assert.equal(after.street,before[i].street);
  assert.deepEqual(c.errors,[]);
 }
 assert.equal(a.active,true);assert.equal(b.active,false);
 assert.ok(!observer.events.some(m=>m.id===observer.welcomes.at(-1)?.id&&m.active));
 console.log('native actual paired help',JSON.stringify({workSeq,seq,phone:a,desktop:b,passive:true}));
 // Visual artifact is explicitly post-recovery; exact check and return are
 // the already-captured native frame measurements above, never a reenactment.
 if(shots)for(const c of clients)await c.p.screenshot({path:shots+'/npc-help-recovered-'+(c.touch?'phone':'desktop')+'.png'});
}catch(e){for(const c of clients){console.log('native help diagnostic',JSON.stringify({touch:c.touch,errors:c.errors,rows:[...c.rows.values()].slice(-12),receiptTimes:c.receiptTimes.filter(r=>r.helper[10]>0),trace:await c.p.evaluate(()=>({frames:window.__helpFrames,stall:window.__helpStall,longTasks:window.__helpLongTasks,recent:window.__helpFrames?.slice(-12),causal:window.__helpFrames?.filter(f=>f.rows[0].length===13)})).catch(()=>null)}));if(shots)await c.p.screenshot({path:shots+'/npc-help-failed-'+(c.touch?'phone':'desktop')+'.png'}).catch(()=>{});}throw e;}
finally{for(const c of contexts)await c.close();for(const b of browsers)await b.close();}
