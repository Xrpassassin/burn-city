// Actual native phone user and desktop passive observer. No injected wanted
// packets, NPC locations, simulated decisions, or player translations.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.ROUTINE_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const clients=[],wait=120000,delay=ms=>new Promise(r=>setTimeout(r,ms));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const press=({touch},loc)=>touch?loc.tap():loc.click();
async function open(touch){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),rows=new Map(),events=[],requests=[],civic=[],poses=[],welcomes=[],errors=[];
  const o={c,p,touch,rows,events,requests,civic,poses,welcomes,errors};clients.push(o);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);
      for(const r of m.residents||[]){
        rows.set(r[6],r);
        if(r[0]==='dex'&&(!o.dexWindow||r[6]>o.dexWindow.row[6]))o.dexWindow={row:r,receivedAt:performance.now()};
      }
      if(m.t==='wanted')events.push(m);if(m.civic)civic.push(m.civic);if(m.t==='w')welcomes.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);
      if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift();}
    }catch{}});
  });
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:touch?'2.8,55.8,-0.82':'3,52.5,-2.08',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,...(process.env.ROUTINE_DEFAULT_TEST==='1'?{}:{civicsim:'1'})}),{waitUntil:'domcontentloaded',timeout:wait});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&
    window.__citySharedResidents.every(r=>r[8]==='aion-routine')&&window.__citySharedResidents.every(r=>window.__cityCitizens.agents.some(a=>a.named?.id===r[0]&&a.authorityBound))&&
    getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
  assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(civic.length);
  console.log('native AION routine boot',JSON.stringify({touch,rows:await p.evaluate(()=>window.__citySharedResidents)}));
  return o;
}
async function activate(actor){
  const p=actor.p;await p.bringToFront();
  const settings=p.getByRole('button',{name:'Settings',exact:true});
  if(await settings.isVisible()){await press(actor,settings);await press(actor,p.getByRole('tab',{name:'Destinations',exact:true}));}
  else await press(actor,p.getByRole('button',{name:'Movement and games',exact:true}));
  await press(actor,p.locator('[data-city-action="infamous"]'));
  await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
  const deadline=Date.now()+15000;
  while(Date.now()<deadline&&(!actor.poses.length||Date.now()-actor.poses.at(-1).at>1200||actor.poses.at(-1).md!=='w'))await delay(100);
  assert.ok(actor.poses.at(-1)?.md==='w'&&Date.now()-actor.poses.at(-1).at<=1200);
  await press(actor,p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
  await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});
}
async function arm(client){
  await client.p.evaluate(()=>{
    const until=performance.now()+55000,trace=window.__aionRoutineFrames=[];
    function frame(){
      const cc=window.__cityCitizens,rows=window.__citySharedResidents;
      const a=cc.agents.find(q=>q.named?.id==='dex'),r=rows?.find(x=>x[0]==='dex'),s=a?.slot;
      if(r&&a?.authorityBound&&!a.hidden&&trace.length<1200){
        trace.push({at:performance.now(),row:r,xyz:[a.x,a.y,a.z],revision:a.sharedResidentRevision,
          root:s?.root.position.toArray()||null,rig:!!s?.root.visible&&!!s.root.getObjectByProperty('isSkinnedMesh',true),
          tag:a.tag?.style.display!=='none'?a.tag?.textContent:null,activity:a.sharedLifeActivity,
          active:!!window.__cityWanted?.active,player:window.__city.P.pos.toArray()});
      }
      if(performance.now()<until)requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}
async function useFreshDex(actor){
  const p=actor.p,dev=await actor.c.newCDPSession(p);
  try{
    await p.bringToFront();
    await p.evaluate(()=>{
      function read(){
        const button=document.getElementById('tUse'),city=window.__city,pos=city.P.pos;
        const row=window.__citySharedResidents?.find(r=>r[0]==='dex'),a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');
        const q=button.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2,hit=document.elementFromPoint(x,y),style=getComputedStyle(button);
        const wireDist=row?Math.hypot(pos.x-row[1],pos.z-row[3]):Infinity,renderDist=a?Math.hypot(pos.x-a.x,pos.z-a.z):Infinity;
        const ready=window.__cityWanted.active===true&&city.P.onGround&&navigator.onLine&&!document.hidden&&
          city.P.near?.label==='Confront Dex'&&button.classList.contains('hot')&&style.display!=='none'&&style.visibility==='visible'&&style.pointerEvents!=='none'&&
          (hit===button||button.contains(hit))&&row?.[7]==='normal'&&row[9]===1&&row[10]==='role-preference'&&row[3]>=56.5&&
          a?.authorityBound&&!a.hidden&&wireDist<2.2&&renderDist<2.2;
        return {ready,row,x,y,wireDist,renderDist,label:city.P.near?.label,hit:hit?.id||hit?.tagName};
      }
      window.__routineRead=read;window.__routineTouches=[];
      document.addEventListener('touchstart',e=>{if(window.__routineTouches.length<3)window.__routineTouches.push({trusted:e.isTrusted,target:e.target?.closest?.('#tUse')?.id||e.target?.id||e.target?.tagName,...read()});},{capture:true,passive:true});
    });
    const hit=await p.waitForFunction(()=>{const ready=window.__routineRead();return ready.ready&&ready;},null,{timeout:30000}).then(h=>h.jsonValue());
    // A stationary role-preference receipt can be the final instant before
    // route-interest turns Dex away. A slow native frame then admits the
    // interaction but invalidates the intended causal choice precondition.
    // Keep the real DOM/geometry preflight above and the trusted-touch
    // readiness audit below. Wait for a NEW northbound role-preference
    // receipt near the far endpoint, with approach + first hold remaining.
    const gateStarted=performance.now(),gateDeadline=gateStarted+22000;let gate;
    while(performance.now()<gateDeadline){
      const w=actor.dexWindow,r=w?.row;
      if(w?.receivedAt>=gateStarted&&performance.now()-w.receivedAt<=250&&r[6]>hit.row[6]&&
        r[0]==='dex'&&r[1]===4&&r[2]===0&&r[3]>=56.7&&r[3]<=57.1&&r[5]===1&&Math.cos(r[4])>.99&&
        r[7]==='normal'&&r[8]==='aion-routine'&&r[9]===1&&r[10]==='role-preference'&&r.length===11){
        gate=w;break;
      }
      await delay(25);
    }
    assert.ok(gate,'fresh actual northbound role-preference receipt before the far-end hold');
    console.log('native routine fresh admission gate',JSON.stringify({preflight:hit,gate}));
    // Dispatch exactly one actual native touch, with no intervening renderer
    // round trip. No synthetic game command or actor position modification.
    await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:hit.x,y:hit.y,id:1}]});
    await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const touches=await p.evaluate(()=>window.__routineTouches);
    assert.equal(touches.length,1);assert.equal(touches[0].trusted,true);assert.equal(touches[0].target,'tUse');assert.equal(touches[0].ready,true);
    assert.deepEqual(actor.rows.get(touches[0].row[6]),touches[0].row,'real authority receipt at trusted touch');
    console.log('actual phone USE admission',JSON.stringify(touches[0]));
    return touches[0].row;
  }finally{await dev.detach();}
}
async function selected(client,seq,start){
  return client.p.waitForFunction(({seq,start})=>window.__aionRoutineFrames?.find(f=>
    f.row[7]==='normal'&&f.row[9]===0&&f.row[10]==='recent-disturbance'&&f.row[11]===seq&&f.revision===f.row[6]&&
    f.row[3]<start-.5&&f.rig&&f.root&&Math.hypot(f.xyz[0]-4,f.xyz[2]-f.row[3])<.6&&
    f.activity?.match(/quieter spot|after disturbance/)&&f.tag?.includes('Dex'))||false,{seq,start},{timeout:35000}).then(h=>h.jsonValue());
}
const persistence=process.env.ROUTINE_PERSISTENCE_TEST==='1';
async function ordinaryDefaultEntry(){
  // Same root page players use, no game/preview query parameters. The only
  // query picks this isolated loopback server (existing trusted local dev
  // behavior); low graphics is a saved player setting, not feature gating.
  const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:.6,serviceWorkers:'block'});
  try{
    await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
    await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await c.addInitScript(()=>localStorage.setItem('bc_quality','low'));
    const p=await c.newPage(),welcomes=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')==='city')ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')welcomes.push(m)}catch{}})});
    await p.goto(origin+'/?citysrv='+encodeURIComponent(origin),{waitUntil:'domcontentloaded',timeout:wait});
    await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&
      window.__citySharedResidents.every(r=>r[8]==='aion-routine')&&window.__citySharedResidents.every(r=>window.__cityCitizens.agents.filter(a=>a.named?.id===r[0]&&a.authorityBound&&!a.hidden).length===1)&&
      !window.__cityWanted.active&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
    assert.deepEqual([...new URL(p.url()).searchParams.keys()],['citysrv']);
    assert.equal(welcomes.at(-1)?.room,'xrpl');assert.ok(welcomes.at(-1)?.civic);
    assert.deepEqual(welcomes.at(-1)?.residents.map(r=>r[0]),['calloway','dex']);
    const data=await p.evaluate(()=>({rows:window.__citySharedResidents,actors:window.__cityCitizens.agents.filter(a=>['calloway','dex'].includes(a.named?.id)).map(a=>({id:a.named.id,activity:a.sharedLifeActivity,authorityBound:a.authorityBound})),active:!!window.__cityWanted.active}));
    assert.equal(data.active,false);assert.ok(data.actors.every(a=>a.authorityBound&&a.activity));
    assert.deepEqual(errors,[]);
    console.log('ordinary root page • no feature query',JSON.stringify(data));
  } finally{await c.close();}
}
async function reopenRoom(cause,before){
  // Exercise the real application's presence-pause/resume lifecycle.
  // No server pose, actor, motion or decision override. Both original pages
  // and rigs remain loaded while their actual city room is fully deleted.
  const old=clients.map(c=>c.welcomes.at(-1).id);
  await Promise.all(clients.map(c=>c.p.evaluate(()=>{
    window.__aionBeforeReset=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');
    window.__cityNet.setPaused(true);
  })));
  for(const c of clients)await c.p.waitForFunction(()=>{
    const a=window.__aionBeforeReset;return window.__citySharedResidents===null&&a?.hidden&&!a.authorityBound&&!a.slot?.root.visible;
  },null,{timeout:15000});
  const deadline=Date.now()+8000;let empty=false;
  while(Date.now()<deadline){const h=await(await fetch(origin+'/health')).json();if(h.rooms===0&&h.players===0){empty=true;break;}await delay(50);}
  assert.ok(empty,'both real sockets closed and room actually deleted');
  await Promise.all(clients.map(c=>c.p.evaluate(()=>window.__cityNet.setPaused(false))));
  const fresh=await Promise.all(clients.map(async(c,i)=>{
    await c.p.waitForFunction(seq=>{
      const r=window.__citySharedResidents?.find(r=>r[0]==='dex'),cc=window.__cityCitizens,a=window.__aionBeforeReset;
      return r?.[7]==='normal'&&r[9]===0&&r[10]==='recent-disturbance'&&r[11]===seq&&r[3]===54&&r[5]===0&&
        cc.agents.filter(x=>x.named?.id==='dex').length===1&&cc.agents.find(x=>x.named?.id==='dex')===a&&
        a.authorityBound&&!a.hidden&&a.sharedResidentRevision===r[6]&&a.slot?.root.visible&&
        !!a.slot.root.getObjectByProperty('isSkinnedMesh',true)&&Math.abs(a.z-54)<.25&&
        Math.hypot(a.slot.root.position.x-r[1],a.slot.root.position.z-r[3])<.25&&a.tag?.style.display!=='none'&&
        a.tag?.textContent?.includes('Taking space after disturbance')&&!window.__cityWanted.active;
    },cause.seq,{timeout:20000});
    const w=c.welcomes.at(-1),d=w.residents.find(r=>r[0]==='dex');
    assert.notEqual(w.id,old[i]);assert.equal(w.civic.lastSeq,cause.seq);
    assert.deepEqual(w.civic.history.find(e=>e.id===cause.id),cause);
    assert.deepEqual(d.slice(1,4),[4,0,54]);assert.deepEqual(d.slice(7),['normal','aion-routine',0,'recent-disturbance',cause.seq]);
    const f=await c.p.evaluate(()=>({player:window.__city.P.pos.toArray(),count:window.__cityCitizens.agents.length,
      row:window.__citySharedResidents.find(r=>r[0]==='dex'),root:window.__aionBeforeReset.slot.root.position.toArray(),
      tag:window.__aionBeforeReset.tag.textContent,passive:!window.__cityWanted.active}));
    assert.equal(f.count,before[i].count);assert.ok(dist(f.player,before[i].player)<.25);
    assert.equal(f.passive,true);assert.ok(!c.events.some(m=>m.id===w.id&&m.active));assert.deepEqual(c.errors,[]);
    return f;
  }));
  assert.deepEqual(fresh[0].row,fresh[1].row,'same restored authoritative resident row rendered by both native peers');
  console.log('real native room deletion and fresh passive views restore learned choice',JSON.stringify({cause,fresh}));
  if(shots)for(const c of clients)await c.p.screenshot({path:shots+'/routine-persistent-'+(c.touch?'phone':'desktop')+'.png'});
}
try{
  if(process.env.ROUTINE_DEFAULT_TEST==='1')await ordinaryDefaultEntry();
  const actor=await open(true),freeze=await actor.c.newCDPSession(actor.p);let observer;
  await freeze.send('Page.setWebLifecycleState',{state:'frozen'});
  try{observer=await open(false);}finally{await freeze.send('Page.setWebLifecycleState',{state:'active'});await freeze.detach();}
  await actor.p.bringToFront();
  const before=await Promise.all(clients.map(c=>c.p.evaluate(()=>({player:window.__city.P.pos.toArray(),count:window.__cityCitizens.agents.length,active:!!window.__cityWanted?.active}))));
  assert.ok(before.every(b=>!b.active));
  await activate(actor);
  const prior=Math.max(...actor.civic.map(c=>c.lastSeq)),sent=actor.requests.filter(m=>m.op==='resident-confront').length;
  await Promise.all(clients.map(arm));
  const admission=await useFreshDex(actor);
  const until=Date.now()+8000;let event;
  while(Date.now()<until&&!(event=actor.events.findLast(m=>m.why==='resident-confront'&&m.id===actor.welcomes.at(-1)?.id&&m.active)))await delay(40);
  assert.ok(event,'actual accepted INFAMOUS interaction');
  assert.equal(actor.requests.filter(m=>m.op==='resident-confront').length,sent+1);
  assert.equal(actor.requests.findLast(m=>m.op==='resident-confront')?.npc,'dex');
  let cause;const deadline=Date.now()+8000;
  while(Date.now()<deadline&&!(cause=actor.civic.flatMap(x=>x.history||[]).find(e=>e.seq>prior&&e.kind==='resident-confront'&&e.target==='dex')))await delay(30);
  assert.ok(cause,'actual shared civic event');
  const rendered=await Promise.all(clients.map(c=>selected(c,cause.seq,admission[3])));
  for(const [i,c] of clients.entries()){
    const f=rendered[i];assert.deepEqual(c.rows.get(f.revision),f.row,'real receipt used by renderer');
    assert.ok(dist(f.root,f.xyz)<.1);assert.equal(f.active,c.touch);assert.ok(dist(before[i].player,f.player)<.25);
    assert.ok(c.civic.some(x=>x.history?.some(e=>e.seq===cause.seq&&e.kind==='resident-confront'&&e.target==='dex')));
    // An actual held destination and ordinary subsequent choice follow the
    // visible turn; the model is never a second fabricated resident.
    await c.p.waitForFunction(seq=>{
      const a=window.__cityCitizens.agents.filter(q=>q.named?.id==='dex'),r=window.__citySharedResidents?.find(r=>r[0]==='dex');
      return a.length===1&&a[0].authorityBound&&!a[0].hidden&&a[0].slot?.root.visible&&
        r?.[7]==='normal'&&r[3]===54&&r[5]===0&&Math.abs(a[0].z-54)<.25&&
        (r[11]===seq||r[10]==='rest-need'||r[10]==='role-preference');
    },cause.seq,{timeout:35000});
    const after=await c.p.evaluate(()=>({player:window.__city.P.pos.toArray(),count:window.__cityCitizens.agents.length,active:!!window.__cityWanted?.active}));
    assert.equal(after.count,before[i].count);assert.ok(dist(after.player,before[i].player)<.25);
    assert.deepEqual(c.errors,[]);
  }
  const shared=[...actor.rows.values()].find(r=>r[0]==='dex'&&r[11]===cause.seq&&r[10]==='recent-disturbance'&&observer.rows.has(r[6]));
  assert.ok(shared);assert.deepEqual(observer.rows.get(shared[6]),shared);
  assert.ok(!observer.events.some(m=>m.id===observer.welcomes.at(-1)?.id&&m.active));
  console.log('native AION choice and actual visible motion',JSON.stringify({cause,admission,rendered,shared}));
  if(shots&&!persistence)for(const c of clients)await c.p.screenshot({path:shots+'/routine-recovered-'+(c.touch?'phone':'desktop')+'.png'});
  await press(actor,actor.p.getByRole('button',{name:'Stand down',exact:true}));
  await actor.p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:30000});
  if(persistence)await reopenRoom(cause,before);
}catch(e){
  for(const c of clients){
    console.log('native routine diagnostic',JSON.stringify({touch:c.touch,errors:c.errors,requests:c.requests.slice(-5),civic:c.civic.slice(-1),rows:[...c.rows.values()].slice(-12),
      last:await c.p.evaluate(()=>({near:window.__city?.P?.near?.label,player:window.__city?.P?.pos?.toArray(),touches:window.__routineTouches,frames:window.__aionRoutineFrames?.slice(-6)})).catch(()=>null)}));
    if(shots)await c.p.screenshot({path:shots+'/routine-failed-'+(c.touch?'phone':'desktop')+'.png'}).catch(()=>{});
  }throw e;
}finally{await browser.close();}
