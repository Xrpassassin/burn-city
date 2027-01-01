// Native two-player verification. Flag on only on the isolated preview server.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const id=process.env.RESIDENT_ID||'calloway',target={calloway:{id:'calloway',name:'Mr. Calloway',pos:'-7.5,55.2,0'},dex:{id:'dex',name:'Dex',pos:'2.8,55.8,0'}}[id];
assert.ok(target,'known shared resident test target');
const talk='Talk to '+target.name,confrontLabel='Confront '+target.name;
const otherId=id==='calloway'?'dex':'calloway';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const players=[];
async function open(touch){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await c.addInitScript(({withhold,target})=>{
    window.__residentTestTarget=target;
    window.__residentNativeKeys=[];
    // Native desktop stress case: simulate a lost active heartbeat while retaining
    // the real room socket and real user input. Never fabricate a Wanted message.
    if(withhold){
      const original=WebSocket.prototype.send,stress=window.__residentPoseStress={start:0,drops:0,released:false};
      WebSocket.prototype.send=function(payload){
        try{if(new URL(this.url).searchParams.get('mode')==='city'){
          const m=JSON.parse(payload);
          if(m.t==='wanted'&&m.op==='street-start')stress.start=Date.now();
          if(m.t==='p'&&stress.start&&!stress.released&&Date.now()-stress.start<5500){stress.drops++;return;}
        }}catch{}
        return original.apply(this,arguments);
      };
    }else{
      // Native phone stress case: routine ground presence may stall while
      // the confirmation is displayed. Release on the trusted tap only;
      // the actual game's send path must refresh before explicit consent.
      const original=WebSocket.prototype.send,stress=window.__residentEntryStress={block:false,released:false,lastPose:0,drops:0,wire:[]};
      WebSocket.prototype.send=function(payload){
        try{if(new URL(this.url).searchParams.get('mode')==='city'){
          const m=JSON.parse(payload),at=Date.now();
          if(m.t==='p'){
            if(stress.block&&!stress.released){stress.drops++;return;}
            stress.lastPose=at;stress.wire.push({at,m});
          }else if(m.t==='wanted'&&m.op==='street-start')stress.wire.push({at,m});
          if(stress.wire.length>20)stress.wire.shift();
        }}catch{}
        return original.apply(this,arguments);
      };
      addEventListener('click',e=>{if(e.isTrusted&&e.target?.closest('button')?.textContent==='Become INFAMOUS'){stress.released=true;stress.confirm=Date.now();}},true);
    }
    window.__residentVisibility=[{at:performance.now(),state:document.visibilityState}];
    document.addEventListener('visibilitychange',()=>window.__residentVisibility.push({at:performance.now(),state:document.visibilityState,hadRow:Array.isArray(window.__citySharedResidents)}));
    for(const type of ['keydown','keyup','focus','blur'])addEventListener(type,e=>{
      if(type.startsWith('key')&&!['KeyA','KeyE'].includes(e.code))return;
      const rec={type,code:e.code,trusted:e.isTrusted,target:e.target?.tagName,id:e.target?.id,active:document.activeElement?.tagName,activeId:document.activeElement?.id,at:performance.now()};
      window.__residentNativeKeys.push(rec);if(window.__residentNativeKeys.length>20)window.__residentNativeKeys.shift();
      setTimeout(()=>Object.assign(rec,{prevented:e.defaultPrevented,keys:window.__city?.input?.keys?.[e.code],menu:window.__bcMenu?.isOpen?.(),chat:window.__npcChatOpen,shown:!document.hidden}),0);
    },true);
  },{withhold:!touch,target});
  const p=await c.newPage(), frames=new Map(), otherFrames=new Map(), errors=[], events=[], requests=[], poses=[], connections=[], failed=[], chatRequests=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
  p.on('request',r=>{if(new URL(r.url()).pathname==='/api/npcs/chat')chatRequests.push(r.method());});
  p.on('requestfailed',r=>{if(new URL(r.url()).origin===origin&&failed.length<20)failed.push({url:r.url(),error:r.failure()?.errorText});});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    const conn={epoch:connections.length+1,opened:Date.now(),closed:null,welcome:null,rows:new Map()};
    connections.push(conn);ws.on('close',()=>{conn.closed=Date.now();});
    ws.on('framereceived',({payload})=>{try{
      const m=JSON.parse(payload),r=m.residents?.find(r=>r[0]===id),other=m.residents?.find(r=>r[0]===otherId);
      if(other&&Number.isInteger(other[6]))otherFrames.set(other[6],other);
      if(r&&Number.isInteger(r[6])){frames.set(r[6],r);conn.rows.set(r[6],r);}
      if(m.t==='w'){events.push(m);conn.welcome={id:m.id,room:m.room,revision:r?.[6],at:Date.now()};}
      if(m.t==='wanted')events.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({at:Date.now(),x:m.x,y:m.y,z:m.z,md:m.md,layoutV:m.layoutV});if(poses.length>10)poses.shift();}}catch{}});
  });
  players.push({c,p,touch,frames,otherFrames,errors,events,requests,poses,connections,chatRequests});
  // This is a two-context SwiftShader gameplay test, not an environment-
  // lighting or external-feed test. Use the same supported boot flags as the
  // other Wanted native suites: skip the optional offscreen PMREM map and
  // external feeds, warm actual scene shaders synchronously. Keep the real
  // loader fade, resident rigs, scene, room socket and native input unchanged.
  const started=Date.now(),bootFlags={mode:'explore',pos:target.pos,q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin};
  try{await p.goto(origin+'/?'+new URLSearchParams(bootFlags),{waitUntil:'domcontentloaded'});}
  catch(e){console.log('native navigation diagnostic',JSON.stringify({touch,url:p.url(),errors,failed,connections:connections.map(({epoch,opened,closed,welcome})=>({epoch,opened,closed,welcome}))}));throw e;}
  const boot=()=>p.evaluate(()=>{const l=document.querySelector('#loader'),city=window.__city;return {visibility:document.visibilityState,focus:document.hasFocus(),ready:window.__ready||false,citizens:window.__cityCitizens?.ready||false,citizenCount:window.__cityCitizens?.agents?.length,loader:l?getComputedStyle(l).visibility:null,loaderDone:l?.classList.contains('done')??null,loaderText:document.getElementById('ltxt')?.textContent,elapsedMs:Math.round(performance.now()),compiledMs:Math.round(window.__compiledMs||0),readyMs:Math.round(window.__readyMs||0),tier:city?.TIER,environment:!!city?.S.environment,row:window.__citySharedResidents??null,enabled:window.__citySharedResidentEnabled??null,room:window.__cityRoom??null,visibilityTrace:window.__residentVisibility};});
  const initial=await boot();console.log('city boot',JSON.stringify({touch,...initial}));
  // Activating the game tab is an actual user action. A hidden page
  // deliberately refuses to establish its presence connection.
  if(initial.visibility!=='visible')await p.bringToFront();
  try{await p.waitForFunction(()=>window.__cityCitizens?.ready&&Array.isArray(window.__citySharedResidents)&&window.__citySharedResidents.length===2&&window.__citySharedResidents.some(r=>r[0]==='calloway')&&window.__citySharedResidents.some(r=>r[0]==='dex')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});}
  catch(e){console.log('city boot diagnostic',JSON.stringify({touch,wallMs:Date.now()-started,...await boot(),connections:connections.map(({epoch,opened,closed,welcome})=>({epoch,opened,closed,welcome})),errors,failed}));throw e;}
  const accepted=await boot();
  assert.equal(accepted.tier,'low','real low-quality tier remains selected');
  assert.equal(accepted.environment,false,'optional environment map skipped, not the real city');
  assert.equal(accepted.loader,'hidden','normal loader is fully hidden before native use');
  assert.equal(accepted.loaderDone,true);
  assert.ok(accepted.compiledMs>0&&accepted.readyMs>=accepted.compiledMs,'actual scene shader and frame stage completed');
  console.log('city boot ready',JSON.stringify({touch,wallMs:Date.now()-started,...accepted,connections:connections.map(({epoch,opened,closed,welcome})=>({epoch,opened,closed,welcome}))}));
}
async function read(p){
  return p.evaluate(()=>{
    const group=window.__cityCitizens.agents.filter(a=>a.named?.id===window.__residentTestTarget.id),a=group[0],r=window.__citySharedResidents?.find(r=>r[0]===window.__residentTestTarget.id);
    return {count:group.length,hidden:a?.hidden,revision:a?.sharedResidentRevision,slot:!!a?.slot,xyz:[a?.x,a?.y,a?.z],root:a?.slot?.root.position.toArray(),row:r,player:window.__city.P.pos.toArray(),label:window.__city.P.near?.label,active:window.__cityWanted.active,state:a?.sharedResidentState,reactionW:a?.sharedReactionW,pitch:a?.slot?.root.rotation.x};
  });
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function confront(player,observer){
  const {p,touch,events,requests}=player, other=observer.p;
  const press=locator=>touch?locator.tap():locator.click();
  await p.bringToFront();
  const start=(await read(p)).player, bystander=(await read(other)).player;
  assert.equal((await read(other)).active,false);
  assert.notEqual((await read(p)).label,confrontLabel);
  const settings=p.getByRole('button',{name:'Settings',exact:true});
  if(await settings.isVisible()){await press(settings);await press(p.getByRole('tab',{name:'Destinations',exact:true}));}
  else await press(p.getByRole('button',{name:'Movement and games',exact:true}));
  await press(p.locator('[data-city-action="infamous"]'));
  await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
  // A background browser can lose its presence heartbeat. Require a fresh
  // native ground pose before confirmation, without injecting a game packet.
  const confirm=p.getByRole('button',{name:'Become INFAMOUS',exact:true});
  const deadline=Date.now()+15000;
  while(Date.now()<deadline&&(!player.poses.length||Date.now()-player.poses.at(-1).at>1200||player.poses.at(-1).md!=='w'))await new Promise(r=>setTimeout(r,100));
  assert.ok(player.poses.at(-1)?.md==='w'&&Date.now()-player.poses.at(-1).at<=1200,'fresh native ground presence before entry');
  let stalePoseAt;
  if(touch){
    stalePoseAt=await p.evaluate(()=>{const stress=window.__residentEntryStress;stress.block=true;return stress.lastPose;});
    assert.ok(stalePoseAt>0);
    await new Promise(r=>setTimeout(r,Math.max(7500,stalePoseAt+8000-Date.now())));
  }
  await press(confirm);
  try{await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});}catch(e){console.log('entry diagnostic',JSON.stringify({touch,player:await read(p),events:events.slice(-8),requests:requests.slice(-6),poses:player.poses,focus:await p.evaluate(()=>({ground:window.__city.P.onGround,lock:window.__exploreLock?.(),online:!document.hidden,focus:document.hasFocus()}))}));throw e;}
  assert.ok(distance(start,(await read(p)).player)<.25,'enters here');
  if(touch){
    const stress=await p.evaluate(()=>window.__residentEntryStress);
    const i=stress.wire.findIndex(x=>x.m.op==='street-start'),entry=stress.wire[i],pose=stress.wire[i-1];
    assert.ok(stress.released&&stress.confirm-stalePoseAt>6500,'trusted consent after stale prior presence');
    assert.equal(stress.wire.filter(x=>x.m.op==='street-start').length,1,'one explicit consent, no retry');
    assert.equal(pose?.m?.t,'p');assert.equal(pose.m.md,'w');
    assert.equal(pose.m.layoutV,entry.m.layoutV);
    assert.ok(entry.at-pose.at<1000&&Math.hypot(pose.m.x-entry.m.origin.x,pose.m.z-entry.m.origin.z)<.15,'fresh truthful same-socket ground pose immediately precedes consent');
    console.log('native stale phone entry refreshed ground presence',JSON.stringify({age:stress.confirm-stalePoseAt,drops:stress.drops,poseToConsent:entry.at-pose.at}));
  }
  if(!touch){
    await p.waitForFunction(()=>window.__residentPoseStress.drops>0&&window.__cityWanted.active,null,{timeout:6000});
    const blocked=await p.evaluate(()=>({stress:{...window.__residentPoseStress},label:window.__city.P.near?.label,age:Date.now()-window.__residentPoseStress.start}));
    assert.ok(blocked.age<5500&&blocked.stress.drops>0&&!blocked.stress.released,'first post-entry heartbeat withheld');
    assert.notEqual(blocked.label,confrontLabel,'no premature confrontation offer');
    assert.notEqual(blocked.label,talk,'existing active INFAMOUS chat prohibition remains');
    assert.equal((await read(other)).active,false,'passive observer remains unaffected');
    assert.equal(requests.filter(m=>m.op==='resident-confront').length,0);
    console.log('native withheld foot pose keeps conversation safe',JSON.stringify(blocked));
    await p.evaluate(()=>{window.__residentPoseStress.released=true;});
  }
  const self=events.findLast(m=>m.t==='w')?.id;assert.ok(self,'server welcome on current session');
  await p.waitForFunction(()=>window.__city.P.near?.label==='Confront '+window.__residentTestTarget.name,null,{timeout:60000});
  const reactionReconnect=id==='dex'&&!touch?await prepareReconnect(observer):null;
  // A passive visitor who was already chatting must see the same reaction,
  // not continue speaking to an unavailable citizen. Exercise real controls
  // and keep an unsent draft; the existing reconnect scenario remains separate.
  const pauseChat=!reactionReconnect, draft='Are you all right?';
  const observerSheet=other.getByRole('dialog',{name:'Chat with a citizen'});
  if(pauseChat){
    await other.bringToFront();
    await other.waitForFunction(label=>window.__city.P.near?.label===label,talk,{timeout:60000});
    if(observer.touch)await other.locator('#tUse').tap();else await other.keyboard.press('KeyE');
    await observerSheet.waitFor();
    assert.equal(await observerSheet.locator('.npcc-who b').textContent(),target.name);
    await observerSheet.getByRole('textbox',{name:'Message'}).fill(draft);
    assert.equal(await observerSheet.getByRole('textbox',{name:'Message'}).inputValue(),draft);
    await p.bringToFront();
  }
  await p.waitForFunction(()=>window.__city.P.near?.label==='Confront '+window.__residentTestTarget.name,null,{timeout:60000});
  const prev=(await read(p)).row[6], sentBefore=requests.filter(m=>m.op==='resident-confront').length;
  // Start CDP on the phone's rendered proof, before either JSHandle is
  // serialized. The independent actor render can arrive after recovery.
  let reconnect;
  if(reactionReconnect)await other.exposeBinding('__residentReconnectFromRender',(_,before)=>{
    reconnect=reconnectResident(observer,player,{prepared:reactionReconnect,before,start:bystander});
    reconnect.catch(()=>{}); // Joined below after both pose assertions.
  });
  const startled=(page,expectChat=false)=>page.waitForFunction(({prev,expectChat,draft,trigger})=>{
    const a=window.__cityCitizens.agents.find(a=>a.named?.id===window.__residentTestTarget.id),r=window.__citySharedResidents?.find(r=>r[0]===window.__residentTestTarget.id);
    if(a?.slot?.root.visible&&a.sharedResidentState==='startled'&&a.sharedReactionW>.25&&r?.[6]>prev&&r?.[7]==='startled'){
      const s=a.slot,armDelta=Math.max(0,...[s.bones?.upperarmR,s.bones?.upperarmL].filter(arm=>arm&&s.saved?.has(arm)).map(arm=>arm.quaternion.angleTo(s.saved.get(arm))));
      const label=window.__city.P.near?.label,q=document.querySelector('#npcChat'),input=q?.querySelector('input'),notice=q?.querySelector('.npcc-shared-pause');
      const chat={open:window.__npcChatOpen===true,paused:q?.dataset.sharedPaused==='true',inputDisabled:input?.disabled,sendDisabled:q?.querySelector('button[type=submit]')?.disabled,draft:input?.value,notice:notice?.textContent,noticeVisible:!!notice&&!notice.hidden,provokeHidden:q?.querySelector('.npcc-confront')?.hidden};
      if(armDelta<.15||a.bub?.classList.contains('on')||label==='Talk to '+window.__residentTestTarget.name||!a.tag.classList.contains('czSharedStartled'))return false;
      if(expectChat&&(!chat.open||!chat.paused||!chat.inputDisabled||!chat.sendDisabled||chat.draft!==draft||!chat.noticeVisible||!chat.provokeHidden||getComputedStyle(a.tag).visibility==='hidden'))return false;
      const proof={revision:r[6],row:r,pitch:s.root.rotation.x,armDelta,weight:a.sharedReactionW,active:window.__cityWanted.active,label,chat};
      if(trigger)return window.__residentReconnectFromRender({revision:proof.revision,row:proof.row}).then(()=>proof);
      return proof;
    }return false;
  },{prev,expectChat,draft,trigger:page===other&&!!reactionReconnect},{timeout:25000}).then(h=>h.jsonValue());
  const renders=Promise.all([startled(p),startled(other,pauseChat)]);
  // Issue the actual native input. Both observers independently sample their rendered pose.
  if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');
  let a,b;try{[a,b]=await renders;}catch(err){console.log('reaction diagnostic', JSON.stringify({attacker:await read(p),observer:await read(other),events:events.slice(-6),requests:requests.slice(-6)}));throw err;}
  assert.equal(a.revision,b.revision);assert.deepEqual(a.row,b.row);assert.equal(a.active,true);assert.equal(b.active,false);assert.notEqual(b.label,talk,'startled resident no longer offers ordinary chat');
  assert.ok(a.pitch<-.035&&b.pitch<-.035,'the actual rendered model recoils on both devices');
  if(pauseChat){
    assert.ok(b.chat.open&&b.chat.paused&&b.chat.inputDisabled&&b.chat.sendDisabled&&b.chat.provokeHidden,'passive open chat is actually paused for the exact shared reaction');
    assert.equal(b.chat.draft,draft);
    assert.match(b.chat.notice,/Conversation paused/);
    assert.equal(observer.chatRequests.length,0,'no new NPC chat request while interrupted');
    console.log('passive chat paused on actual shared revision',JSON.stringify({observer:observer.touch?'phone':'desktop',revision:b.revision,chat:b.chat}));
  }
  assert.equal(requests.filter(m=>m.op==='resident-confront').length,sentBefore+1);
  assert.equal(requests.findLast(m=>m.op==='resident-confront')?.npc,id,'native contextual action selected exact resident');
  const ack=events.findLast(m=>m.why==='resident-confront'&&m.id===self);assert.equal(ack?.heat,2);
  if(reactionReconnect){assert.ok(reconnect);await reconnect;}
  if(process.env.RESIDENT_SHOTS&&!reactionReconnect)await Promise.all([p.screenshot({path:process.env.RESIDENT_SHOTS+'/reaction-'+(touch?'touch':'desktop')+'-actor.png'}),other.screenshot({path:process.env.RESIDENT_SHOTS+'/reaction-'+(touch?'touch':'desktop')+'-observer.png'})]);
  await Promise.all([p,other].map(page=>page.waitForFunction(prev=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id===window.__residentTestTarget.id),r=window.__citySharedResidents?.find(r=>r[0]===window.__residentTestTarget.id);return r?.[6]>prev&&r?.[7]==='normal'&&a?.sharedResidentState==='normal'&&a.sharedReactionW<.1;},a.revision,{timeout:30000})));
  if(pauseChat){
    await other.waitForFunction(draft=>{
      const q=document.querySelector('#npcChat'),i=q?.querySelector('input');
      return !!q&&!q.hidden&&q.dataset.sharedPaused==='false'&&i?.value===draft&&!i.disabled&&!q.querySelector('button[type=submit]')?.disabled&&q.querySelector('.npcc-shared-pause')?.hidden;
    },draft,{timeout:10000});
    assert.equal(observer.chatRequests.length,0,'resume does not send unsent draft');
    if(observer.touch)await observerSheet.getByRole('button',{name:'Close chat'}).tap();else await observerSheet.getByRole('button',{name:'Close chat'}).click();
    await observerSheet.waitFor({state:'hidden'});
    console.log('passive chat resumed with exact preserved draft, no request');
  }
  assert.ok(distance(start,(await read(p)).player)<.25,'confrontation does not teleport player');
  assert.ok(distance(bystander,(await read(other)).player)<.25,'bystander stays put');
  assert.equal((await read(other)).active,false);assert.notEqual((await read(other)).label,confrontLabel);
  await press(p.getByRole('button',{name:'Stand down',exact:true}));
  await p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:30000});
  assert.ok(distance(start,(await read(p)).player)<.25,'stands down here');
  assert.ok(events.some(e=>e.why==='leave'&&e.id===self));
  console.log(JSON.stringify({confrontedBy:touch?'phone':'desktop',sameRevision:a.revision,attackerPitch:a.pitch,observerPitch:b.pitch,attackerArm:a.armDelta,observerArm:b.armDelta,heat:ack.heat,passiveUnaffected:true}));
}
async function sampleResident(p){
  const sample=await p.waitForFunction(()=>{
    const a=window.__cityCitizens.agents.find(a=>a.named?.id===window.__residentTestTarget.id),r=window.__citySharedResidents?.find(r=>r[0]===window.__residentTestTarget.id);
    // Visibility/transport changes intentionally clear both revision and
    // snapshot. Two undefined revisions are not a matching server row.
    if(!Array.isArray(r)||r[0]!==window.__residentTestTarget.id||!Number.isInteger(r[6])||![r[1],r[2],r[3]].every(Number.isFinite))return false;
    if(!a?.slot?.root.visible||a.hidden||!a.authorityBound||a.sharedResidentRevision!==r[6]||![a.x,a.y,a.z].every(Number.isFinite)||Math.hypot(a.x-r[1],a.z-r[3])>=.5)return false;
    return {row:r,revision:a.sharedResidentRevision,xyz:[a.x,a.y,a.z],root:a.slot.root.position.toArray(),count:window.__cityCitizens.agents.filter(a=>a.named?.id===window.__residentTestTarget.id).length};
  },null,{timeout:60000});
  const s=await sample.jsonValue();assert.equal(s.count,1);
  assert.equal(s.revision,s.row[6]);assert.ok(Math.hypot(s.xyz[0]-s.row[1],s.xyz[2]-s.row[3])<.5);
  assert.ok(Math.hypot(s.root[0]-s.xyz[0],s.root[2]-s.xyz[2])<.15);
  return s;
}
async function prepareReconnect(player){
  const {p,c}=player;
  // Retain read-only identities and prep native CDP before a reaction so the
  // short reaction window is not consumed by debugging setup.
  await p.evaluate(()=>{window.__residentTestOriginal=window.__cityCitizens.agents.find(a=>a.named?.id===window.__residentTestTarget.id);window.__residentTestOriginals=window.__cityCitizens.agents.filter(a=>['calloway','dex'].includes(a.named?.id));});
  assert.equal(await p.evaluate(()=>window.__residentTestOriginals.length),2);
  const dev=await c.newCDPSession(p);
  await dev.send('Runtime.enable');await dev.send('Network.enable');
  // Capture the exact connected city socket BEFORE the browser goes offline.
  // Online recovery may itself begin closing it before the next CDP command.
  // Keep a real close-event audit on that same object, never search for any
  // other OPEN socket after reconnect has already started.
  await p.evaluate(()=>{
    const ws=window.__cityNet?.ws;
    if(ws?.readyState!==WebSocket.OPEN)throw new Error('expected current open native city socket');
    window.__residentTestSocket=ws;
    window.__residentTestClose=null;
    // Audit the actual socket through the offline event, including frames
    // delivered between the CDP command and the browser's network change.
    let latest;
    ws.addEventListener('message',e=>{
      const row=JSON.parse(e.data).residents?.find(r=>r[0]===window.__residentTestTarget.id);
      if(row)latest=row;
    });
    addEventListener('offline',()=>{window.__residentOfflineRow=latest;},{once:true});
    ws.addEventListener('close',e=>{window.__residentTestClose={at:performance.now(),row:window.__citySharedResidents,enabled:window.__citySharedResidentEnabled,code:e.code,reason:e.reason};},{once:true});
    window.__residentTestOfflineAt=null;window.__residentTestOfflineReaction=null;window.__residentTestOfflineSocket=null;addEventListener('offline',()=>{window.__residentTestOfflineAt=performance.now();window.__residentTestOfflineReaction=window.__residentTestOriginal?.sharedResidentState??null;window.__residentTestOfflineSocket={same:ws===window.__cityNet?.ws,state:ws.readyState};},{once:true});
  });
  return {dev};
}
async function reconnectResident(player,observer,during=null){
  const {p,c,connections}=player;
  if(!during)await p.bringToFront();
  const before=during?.before??await sampleResident(p),start=during?.start??(await read(p)).player;
  const old=connections.at(-1), other=observer.connections.at(-1);
  assert.ok(old?.welcome?.room==='xrpl'&&!old.closed&&other?.welcome?.room==='xrpl'&&!other.closed,'two current real room sockets before reconnect');
  const {dev}=during?.prepared??await prepareReconnect(player);
  let offline=false;
  try{
    if(during){
      const latest=Array.from(player.frames.values()).at(-1);
      assert.equal(latest?.[7],'startled','native offline begins while latest received shared row is startled');
      assert.deepEqual(latest,before.row);
    }
    await dev.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});offline=true;
    const absent=()=>p.waitForFunction(()=>{
      const a=window.__residentTestOriginal;
      return window.__citySharedResidentEnabled===true&&window.__citySharedResidents===null&&window.__residentTestOriginals.every(x=>x.hidden&&x.sharedResidentMissing&&!x.authorityBound&&!x.slot?.root.visible)&&a?.hidden&&a.sharedResidentMissing&&!a.authorityBound&&a.sharedResidentRevision===undefined&&!a.slot?.root.visible&&window.__city.P.near?.label!=='Talk to '+window.__residentTestTarget.name;
    },null,{timeout:30000});
    // Real browser offline must hide the resident BEFORE we deliberately
    // close the socket (Chromium can leave it OPEN despite network loss).
    const offlineSocket=await p.waitForFunction(()=>window.__residentTestOfflineAt!==null&&!navigator.onLine?window.__residentTestOfflineSocket:false,null,{timeout:10000}).then(h=>h.jsonValue());
    assert.ok(offlineSocket.same||offlineSocket.state===3,'exact previously captured native city socket at offline, or already closed');
    if(during){
      const {state,row}=await p.evaluate(()=>({state:window.__residentTestOfflineReaction,row:window.__residentOfflineRow}));
      assert.equal(state,'startled','native offline event during visible shared reaction');
      assert.deepEqual(row,before.row,'no newer shared row before native offline');
      console.log('native offline began during rendered shared reaction',JSON.stringify({target:id,revision:before.revision,received:row[6],state}));
    }
    await absent();
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const beforeClose=await p.evaluate(()=>{const a=window.__residentTestOriginal;return {at:performance.now(),offlineAt:window.__residentTestOfflineAt,online:navigator.onLine,socketState:window.__cityNet?.ws?.readyState??null,row:window.__citySharedResidents,hidden:a.hidden,visible:!!a.slot?.root.visible,authority:a.authorityBound,revision:a.sharedResidentRevision??null,label:window.__city.P.near?.label??null}});
    assert.equal(beforeClose.online,false);assert.equal(beforeClose.row,null);assert.equal(beforeClose.hidden,true);assert.equal(beforeClose.visible,false);assert.equal(beforeClose.authority,false);assert.equal(beforeClose.revision,null);assert.notEqual(beforeClose.label,talk);
    console.log('native offline hidden before forced close',JSON.stringify(beforeClose));
    const pending=await p.evaluate(()=>({state:document.visibilityState,online:navigator.onLine,enabled:window.__citySharedResidentEnabled,row:window.__citySharedResidents,hidden:window.__residentTestOriginal.hidden,label:window.__city.P.near?.label||null,visible:!!window.__residentTestOriginal.slot?.root.visible,revision:window.__residentTestOriginal.sharedResidentRevision??null,count:window.__cityCitizens.agents.filter(a=>a.named?.id===window.__residentTestTarget.id).length,original:window.__cityCitizens.agents.includes(window.__residentTestOriginal),visibility:window.__residentVisibility}));
    assert.equal(pending.count,1);assert.equal(pending.original,true);assert.equal(pending.visible,false);assert.equal(pending.online,false);
    assert.equal((await read(p)).active,false);
    // Chromium can retain a CLOSING socket while forced offline and delay its
    // handshake past the real test's 15-second gate. The rendered offline
    // absence was already verified independently above. Restore connectivity
    // and observe an actual close + fresh native socket rather than force a
    // second artificial offline race. Inspect the row in the real close
    // event, after the game's previously installed onclose handler ran.
    if(!old.closed){
      await dev.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});offline=false;
      await p.waitForFunction(()=>navigator.onLine,null,{timeout:10000});
      const closeState=await p.evaluate(()=>{
        const w=window.__residentTestSocket;
        if(w.readyState===WebSocket.OPEN){
          if(w!==window.__cityNet?.ws)throw new Error('captured OPEN socket is no longer current');
          w.close(1000,'local reconnect check');return 'requested';
        }
        if(w.readyState===WebSocket.CLOSING)return 'closing';
        if(w.readyState===WebSocket.CLOSED)return 'closed';
        throw new Error('captured native socket has invalid reconnect state '+w.readyState);
      });
      assert.ok(['requested','closing','closed'].includes(closeState));
      console.log('exact old socket reconnect state',closeState);
    }
    const deadline=Date.now()+15000;
    while(Date.now()<deadline&&(!old.closed||!Array.from(other.rows.keys()).some(k=>k>before.revision)))await new Promise(r=>setTimeout(r,100));
    assert.ok(old.closed,'real browser WebSocket disconnect observed');
    const cleared=await p.waitForFunction(()=>window.__residentTestClose||false,null,{timeout:15000}).then(h=>h.jsonValue());
    assert.equal(cleared.row,null,'old socket close clears its row');assert.equal(cleared.enabled,true,'old socket close retains confirmed authority');
    console.log('native close event clears exact old row',JSON.stringify(cleared));
    assert.ok(!other.closed&&Array.from(other.rows.keys()).some(k=>k>before.revision),'passive observer keeps same server room moving while phone is disconnected');
    console.log('pending authoritative resident',JSON.stringify({before:before.revision,oldEpoch:old.epoch,closed:old.closed,observerRevision:Math.max(...other.rows.keys()),...pending}));
  }finally{
    if(offline)await dev.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});
    await dev.detach();
  }
  const after=await sampleResident(p);
  const deadline=Date.now()+5000;
  while(Date.now()<deadline&&(!connections.at(-1)?.welcome||!connections.at(-1)?.rows.has(after.revision)))await new Promise(r=>setTimeout(r,50));
  const fresh=connections.at(-1);
  assert.ok(fresh.epoch>old.epoch&&fresh.welcome?.room==='xrpl'&&fresh.welcome.at>=old.closed&&fresh.rows.has(after.revision),'fresh server welcome after old socket close and current rendered row on new socket');
  assert.deepEqual(fresh.rows.get(after.revision),after.row);
  assert.ok(after.revision>before.revision,'same shared room advanced while phone absent');
  assert.equal(await p.evaluate(()=>window.__cityCitizens.agents.find(a=>a.named?.id===window.__residentTestTarget.id)===window.__residentTestOriginal&&window.__residentTestOriginals.every(x=>window.__cityCitizens.agents.filter(a=>a.named?.id===x.named.id).length===1&&window.__cityCitizens.agents.includes(x))),true,'reconnect restores the original actors, never duplicates them');
  assert.ok(distance(start,(await read(p)).player)<.25,'reconnect does not teleport player');
  assert.equal((await read(p)).active,false);
  console.log('rejoined authoritative resident',JSON.stringify({before:before.revision,after:after.revision,oldEpoch:old.epoch,newEpoch:fresh.epoch,welcome:fresh.welcome,original:true,count:after.count,visibility:await p.evaluate(()=>window.__residentVisibility)}));
}
try{
  // Boot the expensive phone city alone first. The already-running desktop
  // 960×640 SwiftShader scene otherwise competes with the phone's startup
  // shader compile/first painted frame. Keep both real scenes running and
  // retain the original desktop-first interaction and reconnect order.
  await open(true);await open(false);
  players.sort((a,b)=>Number(a.touch)-Number(b.touch));
  assert.deepEqual(players.map(p=>p.touch),[false,true]);
  for(const {p,touch,connections} of players){
    const ready=await p.evaluate(()=>({socket:window.__cityNet?.ws?.readyState,visible:!document.hidden,room:window.__cityRoom,loader:getComputedStyle(document.querySelector('#loader')).visibility,rows:window.__citySharedResidents?.map(r=>r[0]).sort(),citizens:!!window.__cityCitizens?.ready,onGround:!!window.__city.P.onGround,active:window.__cityWanted?.active}));
    assert.deepEqual(ready,{socket:1,visible:true,room:'xrpl',loader:'hidden',rows:['calloway','dex'],citizens:true,onGround:true,active:false},'both real city clients are ready before native input');
    assert.ok(connections.at(-1)?.welcome?.id&&!connections.at(-1).closed,'each socket has its own live server welcome');
    console.log('native shared clean baseline',JSON.stringify({touch,id:connections.at(-1).welcome.id,...ready}));
  }
  assert.notEqual(players[0].connections.at(-1).welcome.id,players[1].connections.at(-1).welcome.id,'two independent room participants');
  await confront(players[0],players[1]);
  await confront(players[1],players[0]);
  if(id==='calloway')await reconnectResident(players[1],players[0]);
  for(const {p,c,touch} of players){
    await p.bringToFront();
    const s=await sampleResident(p);
    console.log(JSON.stringify({touch,...s}));
    await p.waitForFunction(()=>window.__city.P.near?.label==='Talk to '+window.__residentTestTarget.name,null,{timeout:60000});
    const before=(await read(p)).player;
    if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');
    const sheet=p.getByRole('dialog',{name:'Chat with a citizen'});
    await sheet.waitFor();assert.ok((await sheet.innerText()).includes(target.name),'real dialogue names the selected resident');
    const after=(await read(p)).player;assert.ok(Math.hypot(before[0]-after[0],before[2]-after[2])<.15,'dialogue keeps player in place');
    if(process.env.RESIDENT_SHOTS)await p.screenshot({path:process.env.RESIDENT_SHOTS+'/'+(touch?'phone':'desktop')+'.png'});
    const close=sheet.getByRole('button',{name:'Close chat'});if(touch)await close.tap();else await close.click();
    await sheet.waitFor({state:'hidden'});
    const closed=(await read(p)).player;assert.ok(Math.hypot(before[0]-closed[0],before[2]-closed[2])<.15,'closing dialogue does not move player');
    const moved=async()=>{try{await p.waitForFunction(o=>Math.hypot(window.__city.P.pos.x-o[0],window.__city.P.pos.z-o[2])>.55,closed,{timeout:30000});}catch(e){console.log('movement diagnostic',JSON.stringify(await p.evaluate(()=>({pos:window.__city.P.pos.toArray(),lock:window.__exploreLock?.(),mode:window.__city.getMode(),chat:window.__npcChatOpen,focus:document.activeElement?.outerHTML?.slice(0,150),joy:window.__city.input?.joy,keys:window.__city.input?.keys}))));throw e;}};
    if(touch){
      const joy=await p.locator('#joy').boundingBox();assert.ok(joy);
      const x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      const cdp=await c.newCDPSession(p);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-34,y}]});await moved();}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await p.bringToFront();await p.waitForFunction(()=>document.hasFocus(),null,{timeout:10000});await p.keyboard.down('KeyA');try{await p.waitForFunction(()=>window.__city.input.keys.KeyA>0,null,{timeout:5000});await moved();}catch(e){console.log('native input trace',JSON.stringify(await p.evaluate(()=>({keyTrace:window.__residentNativeKeys,menu:window.__bcMenu?.isOpen?.(),chat:window.__npcChatOpen,active:document.activeElement?.outerHTML?.slice(0,150),focus:document.hasFocus(),overlays:[...document.querySelectorAll('dialog[open]')].map(d=>d.getAttribute('aria-label'))}))));throw e;}finally{await p.keyboard.up('KeyA');}}
  }
  const common=[...players[0].frames.keys()].filter(k=>players[1].frames.has(k));
  assert.ok(common.length>2,'two actual browsers received overlapping shared revisions');
  for(const k of common)assert.deepEqual(players[0].frames.get(k),players[1].frames.get(k));
  assert.ok(new Set(common.map(k=>{const r=players[0].frames.get(k);return r[1]+','+r[3];})).size>1,'shared route actually moves');
  const otherCommon=[...players[0].otherFrames.keys()].filter(k=>players[1].otherFrames.has(k));
  assert.ok(otherCommon.length>2,'other resident also shares room revisions');
  for(const k of otherCommon){const r=players[0].otherFrames.get(k);assert.deepEqual(r,players[1].otherFrames.get(k));assert.equal(r[7],'normal','other resident does not react to target confrontation');}
  assert.ok(new Set(otherCommon.map(k=>{const r=players[0].otherFrames.get(k);return r[1]+','+r[3];})).size>1,'other resident continues walking');
  for(const p of players){assert.deepEqual(p.errors,[]);console.log('native visibility',JSON.stringify({touch:p.touch,transitions:await p.p.evaluate(()=>window.__residentVisibility),connections:p.connections.map(({epoch,opened,closed,welcome})=>({epoch,opened,closed,welcome}))}));}
  console.log('Same existing '+target.name+', matching server room revisions: '+common.length+'; other resident '+otherId+' matching normal revisions: '+otherCommon.length+'; desktop and phone real dialogue, movement recovered, no duplicate or teleport.');
}finally{await browser.close();}
