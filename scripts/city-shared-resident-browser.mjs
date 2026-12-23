// Native two-player verification. Flag on only on the isolated preview server.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const players=[];
async function open(touch){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await c.addInitScript(()=>{
    window.__residentNativeKeys=[];
    for(const type of ['keydown','keyup','focus','blur'])addEventListener(type,e=>{
      if(type.startsWith('key')&&!['KeyA','KeyE'].includes(e.code))return;
      const rec={type,code:e.code,trusted:e.isTrusted,target:e.target?.tagName,id:e.target?.id,active:document.activeElement?.tagName,activeId:document.activeElement?.id,at:performance.now()};
      window.__residentNativeKeys.push(rec);if(window.__residentNativeKeys.length>20)window.__residentNativeKeys.shift();
      setTimeout(()=>Object.assign(rec,{prevented:e.defaultPrevented,keys:window.__city?.input?.keys?.[e.code],menu:window.__bcMenu?.isOpen?.(),chat:window.__npcChatOpen,shown:!document.hidden}),0);
    },true);
  });
  const p=await c.newPage(), frames=new Map(), errors=[], events=[], requests=[], poses=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),r=m.residents?.find(r=>r[0]==='calloway');if(r)frames.set(r[6],r);if(m.t==='w')events.push(m);if(m.t==='wanted')events.push(m);}catch{}});
    ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({at:Date.now(),x:m.x,y:m.y,z:m.z,md:m.md,layoutV:m.layoutV});if(poses.length>10)poses.shift();}}catch{}});
  });
  players.push({c,p,touch,frames,errors,events,requests,poses});
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-7.5,55.2,0',q:'low',noguide:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__cityCitizens?.ready&&Array.isArray(window.__citySharedResidents)&&window.__citySharedResidents.length===1&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
}
async function read(p){
  return p.evaluate(()=>{
    const group=window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway'),a=group[0],r=window.__citySharedResidents?.[0];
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
  assert.notEqual((await read(p)).label,'Confront Mr. Calloway');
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
  await press(confirm);
  try{await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});}catch(e){console.log('entry diagnostic',JSON.stringify({touch,player:await read(p),events:events.slice(-8),requests:requests.slice(-6),poses:player.poses,focus:await p.evaluate(()=>({ground:window.__city.P.onGround,lock:window.__exploreLock?.(),online:!document.hidden,focus:document.hasFocus()}))}));throw e;}
  assert.ok(distance(start,(await read(p)).player)<.25,'enters here');
  await p.waitForFunction(()=>window.__city.P.near?.label==='Confront Mr. Calloway',null,{timeout:60000});
  const prev=(await read(p)).row[6], sentBefore=requests.filter(m=>m.op==='resident-confront').length;
  const startled=page=>page.waitForFunction(prev=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='calloway'),r=window.__citySharedResidents?.[0];if(a?.slot?.root.visible&&a.sharedResidentState==='startled'&&a.sharedReactionW>.25&&r?.[6]>prev&&r?.[7]==='startled'){const s=a.slot,armDelta=Math.max(0,...[s.bones?.upperarmR,s.bones?.upperarmL].filter(arm=>arm&&s.saved?.has(arm)).map(arm=>arm.quaternion.angleTo(s.saved.get(arm))));const label=window.__city.P.near?.label;if(armDelta<.15||a.bub?.classList.contains('on')||label==='Talk to Mr. Calloway')return false;return {revision:r[6],row:r,pitch:s.root.rotation.x,armDelta,weight:a.sharedReactionW,active:window.__cityWanted.active,label};}return false},prev,{timeout:25000}).then(h=>h.jsonValue());
  const renders=Promise.all([startled(p),startled(other)]);
  // Issue the actual native input. Both observers independently sample their rendered pose.
  if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');
  let a,b;try{[a,b]=await renders;}catch(err){console.log('reaction diagnostic', JSON.stringify({attacker:await read(p),observer:await read(other),events:events.slice(-6),requests:requests.slice(-6)}));throw err;}
  assert.equal(a.revision,b.revision);assert.deepEqual(a.row,b.row);assert.equal(a.active,true);assert.equal(b.active,false);assert.notEqual(b.label,'Talk to Mr. Calloway','startled resident no longer offers ordinary chat');
  assert.ok(a.pitch<-.035&&b.pitch<-.035,'the actual rendered model recoils on both devices');
  assert.equal(requests.filter(m=>m.op==='resident-confront').length,sentBefore+1);
  const ack=events.findLast(m=>m.why==='resident-confront'&&m.id===events[0].id);assert.equal(ack?.heat,2);
  if(process.env.RESIDENT_SHOTS)await Promise.all([p.screenshot({path:process.env.RESIDENT_SHOTS+'/reaction-'+(touch?'touch':'desktop')+'-actor.png'}),other.screenshot({path:process.env.RESIDENT_SHOTS+'/reaction-'+(touch?'touch':'desktop')+'-observer.png'})]);
  await Promise.all([p,other].map(page=>page.waitForFunction(prev=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='calloway'),r=window.__citySharedResidents?.[0];return r?.[6]>prev&&r?.[7]==='normal'&&a?.sharedResidentState==='normal'&&a.sharedReactionW<.1;},a.revision,{timeout:30000})));
  assert.ok(distance(start,(await read(p)).player)<.25,'confrontation does not teleport player');
  assert.ok(distance(bystander,(await read(other)).player)<.25,'bystander stays put');
  assert.equal((await read(other)).active,false);assert.notEqual((await read(other)).label,'Confront Mr. Calloway');
  await press(p.getByRole('button',{name:'Stand down',exact:true}));
  await p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:30000});
  assert.ok(distance(start,(await read(p)).player)<.25,'stands down here');
  assert.ok(events.some(e=>e.why==='leave'&&e.id===events[0].id));
  console.log(JSON.stringify({confrontedBy:touch?'phone':'desktop',sameRevision:a.revision,attackerPitch:a.pitch,observerPitch:b.pitch,attackerArm:a.armDelta,observerArm:b.armDelta,heat:ack.heat,passiveUnaffected:true}));
}
try{
  await open(false);await open(true);
  await confront(players[0],players[1]);
  await confront(players[1],players[0]);
  for(const {p,c,touch} of players){
    await p.bringToFront();
    const sample=await p.waitForFunction(()=>{
      const a=window.__cityCitizens.agents.find(a=>a.named?.id==='calloway'),r=window.__citySharedResidents?.[0];
      if(!a?.slot||!a.slot.root.visible||a.hidden||a.sharedResidentRevision!==r?.[6]||Math.hypot(a.x-r[1],a.z-r[3])>=.5)return false;
      return {row:r,revision:a.sharedResidentRevision,xyz:[a.x,a.y,a.z],root:a.slot.root.position.toArray(),count:window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway').length};
    },null,{timeout:60000});
    const s=await sample.jsonValue();assert.equal(s.count,1);
    assert.equal(s.revision,s.row[6]);assert.ok(Math.hypot(s.xyz[0]-s.row[1],s.xyz[2]-s.row[3])<.5);
    assert.ok(Math.hypot(s.root[0]-s.xyz[0],s.root[2]-s.xyz[2])<.15);
    console.log(JSON.stringify({touch,...s}));
    await p.waitForFunction(()=>window.__city.P.near?.label==='Talk to Mr. Calloway',null,{timeout:60000});
    const before=(await read(p)).player;
    if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');
    const sheet=p.getByRole('dialog',{name:'Chat with a citizen'});
    await sheet.waitFor();assert.match(await sheet.innerText(),/Mr\. Calloway/);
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
  assert.ok(new Set(common.map(k=>players[0].frames.get(k)[1])).size>1,'shared route actually moves');
  for(const p of players)assert.deepEqual(p.errors,[]);
  console.log('Same existing Calloway, matching server room revisions: '+common.length+'; desktop and phone real dialogue, movement recovered, no duplicate or teleport.');
}finally{await browser.close();}
