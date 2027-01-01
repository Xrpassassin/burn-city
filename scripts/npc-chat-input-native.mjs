import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const origin=new URL(process.argv[2]).origin,view=process.argv[3]||'phone',baseline=process.env.NPC_CHAT_INPUT_BASELINE==='1',shots=process.env.NPC_CHAT_INPUT_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(shots&&process.env.DRY_RUN==='true');mkdirSync(shots,{recursive:true});
const touch=view!=='desktop',viewport=view==='compact'?{width:320,height:568}:view==='landscape'?{width:568,height:320}:touch?{width:390,height:844}:{width:960,height:640};
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),errors=[],conversationCalls=[],report={view,baseline,viewport,errors,conversationCalls};p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const path=new URL(r.url()).pathname;if(path==='/api/npcs/chat'||path.startsWith('/assets/npc-voices/'))conversationCalls.push(path);});
await ctx.addInitScript(()=>{window.__inputNativeLog=[];window.__inputNativeFrames=0;const f=()=>{window.__inputNativeFrames++;requestAnimationFrame(f);};requestAnimationFrame(f);for(const kind of ['touchstart','touchmove','touchend','touchcancel','keydown','keyup','pointerdown','click'])addEventListener(kind,e=>{if(window.__inputNativeLog.length>200)return;window.__inputNativeLog.push({kind,trusted:e.isTrusted,target:e.target?.id||e.target?.className,code:e.code,pointerType:e.pointerType,touches:e.touches?[...e.touches].map(t=>({id:t.identifier,x:t.clientX,y:t.clientY,target:t.target?.id})):null,changed:e.changedTouches?[...e.changedTouches].map(t=>({id:t.identifier,x:t.clientX,y:t.clientY,target:t.target?.id})):null,at:performance.now()});},{capture:true,passive:true});});
const cdp=touch?await ctx.newCDPSession(p):null,dispatch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
const read=()=>p.evaluate(()=>{const c=window.__city,i=c.input,j=i.joy,k=document.querySelector('#knob'),a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return {at:performance.now(),frame:window.__inputNativeFrames,pos:c.P.pos.toArray(),yaw:i.yp.yaw,joy:{...j},tb:{...i.tb},knob:[k.style.left,k.style.top],keys:Object.fromEntries(Object.entries(i.keys).filter(([,v])=>v)),near:c.P.near?.label,chat:!!window.__npcChatOpen,npc:window.__npcChat?.state.npc,ground:c.P.onGround,visible:a?.slot?.root.visible,wanted:window.__cityWanted?.active};});
const dist=(a,b)=>Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2]);
const frameWait=async(n=5)=>{const f=await p.evaluate(()=>window.__inputNativeFrames);await p.waitForFunction(({f,n})=>window.__inputNativeFrames>=f+n,{f,n},{timeout:45000});return read();};
const hit=selector=>p.evaluate(selector=>{const e=document.querySelector(selector),r=e?.getBoundingClientRect();if(!e||!r)return null;const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(x,y))};},selector);
const screenshot=name=>p.screenshot({path:join(shots,name+'.png'),timeout:90000});
try{
 const url=origin+'/?'+new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85',citysrv:origin});
 await p.goto(url,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__cityCitizens?.ready&&window.__ready&&window.__npcLife?.shared()?.mode==='shared'&&document.querySelector('#loader.done')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 // Same existing safe fixture approach, but actual native movement to the real
 // visible Dex interaction range follows. Never change NPC position or input.
 const approach=await p.evaluate(()=>{const city=window.__city,all=window.__npcChat.candidates(),a=all.find(o=>o.id==='dex');if(!a)return null;
 for(const[dX,dZ]of[[2.0,0],[-2,0],[0,2],[0,-2],[1.7,1.7],[-1.7,-1.7]]){const x=a.x+dX,z=a.z+dZ;const clear=Array.from({length:8},(_,i)=>({x:x-dX*i*.05,z:z-dZ*i*.05})).every(q=>!city.isCitySurfaceWet(q.x,q.z)&&!city.colliders.some(v=>v.h>.05&&Math.hypot(v.x-q.x,v.z-q.z)<v.r+.5)&&!all.some(v=>v.id!==a.id&&Math.hypot(v.x-q.x,v.z-q.z)<1.8));if(clear&&window.__walkTo(x,z,a))return {x,z,npc:[a.x,a.z]};}return null;});assert.ok(approach,'real clear approach');
 await p.waitForFunction(()=>window.__city.P.onGround&&window.__cityCitizens.agents.find(o=>o.named?.id==='dex')?.slot?.root.visible,null,{timeout:45000});
 report.start=await read();assert.ok(report.start.visible&&!report.start.wanted);
 if(touch){
  const j=await hit('#joy');assert.ok(j?.hit&&j.w>100);const thumb={x:j.x,y:j.y,id:1},move={...thumb,y:j.y-32};
  await dispatch('touchStart',[thumb]); await dispatch('touchMove',[move]);
  await p.waitForFunction(s=>{const c=window.__city;return c.P.near?.label==='Talk to Dex'&&c.input.joy.id!==null&&c.input.joy.y<-.2&&Math.hypot(c.P.pos.x-s.pos[0],c.P.pos.z-s.pos[2])>.25;},report.start,{timeout:20000,polling:50});
  report.walk=await read();const use=await hit('#tUse');assert.ok(use?.hit&&use.w>=44&&use.h>=44);const second={x:use.x,y:use.y,id:2};
  await dispatch('touchStart',[move,second]);
  await p.waitForFunction(()=>window.__npcChatOpen&&window.__npcChat.state.npc==='dex',null,{timeout:12000});
  report.open=await read();
  // Keep both genuine contacts down. A subsequent old-finger move must not
  // re-arm locomotion or camera after the dialogue owns the input.
  await dispatch('touchMove',[{...move,y:move.y-5},second]);
  report.openHeld=await frameWait(7);
  console.log('actual held thumb plus second USE',JSON.stringify({walk:report.walk,open:report.open,openHeld:report.openHeld,drift:dist(report.open,report.openHeld)}));await screenshot('open-held');
  report.native=await p.evaluate(()=>window.__inputNativeLog);assert.ok(report.native.some(e=>e.kind==='touchstart'&&e.trusted&&e.touches?.length===2&&e.changed.some(t=>t.target==='tUse')),'two trusted native contacts at Use');assert.ok(report.native.some(e=>e.kind==='touchmove'&&e.trusted&&e.changed.some(t=>t.target==='joy'||t.target==='knob')));
  if(baseline){assert.ok(report.openHeld.chat&&report.openHeld.joy.id!==null&&Math.abs(report.openHeld.joy.y)>.2&&dist(report.open,report.openHeld)>.2,'confirmed original sustained movement while chat remains open');await dispatch('touchEnd',[]);}
  else{
   assert.equal(report.open.chat,true);assert.deepEqual(report.open.joy,{x:0,y:0,id:null},'synchronous handoff at actual open');assert.equal(report.openHeld.chat,true);assert.equal(report.open.yaw,report.openHeld.yaw);assert.deepEqual(report.openHeld.joy,{x:0,y:0,id:null});assert.deepEqual(report.openHeld.knob,['35px','35px']);assert.ok(dist(report.open,report.openHeld)<.035,'open and held old thumb never drifts');
   // Close with the original thumb still physically held on the primary
   // phone, move that OLD contact again, and only then release it.
   if(view==='phone'){
    const heldClose=await hit('#npcChat .npcc-x');assert.ok(heldClose?.hit);await p.mouse.click(heldClose.x,heldClose.y);await p.waitForFunction(()=>!window.__npcChatOpen);
    report.closedWhileHeld=await frameWait(3);
    await dispatch('touchMove',[{...move,y:move.y-10},second]);report.oldAfterClose=await frameWait(4);
    assert.ok(dist(report.openHeld,report.closedWhileHeld)<.035&&dist(report.closedWhileHeld,report.oldAfterClose)<.035,'old physical contact cannot resume after close');
    assert.deepEqual(report.oldAfterClose.joy,{x:0,y:0,id:null});
    const heldLog=await p.evaluate(()=>window.__inputNativeLog);assert.ok(heldLog.some(e=>e.kind==='click'&&e.trusted&&String(e.target).includes('npcc-x')));assert.ok(!heldLog.some(e=>e.kind==='touchend'||e.kind==='touchcancel'),'both original physical contacts still held across actual close');
    await dispatch('touchEnd',[]);report.released=await frameWait(3);assert.ok(dist(report.oldAfterClose,report.released)<.035);
   }else{
    await dispatch('touchEnd',[]);report.released=await frameWait(3);assert.ok(dist(report.openHeld,report.released)<.035);assert.equal(report.released.joy.id,null);
    // If a portion of the stick remains exposed (e.g. landscape), a wholly
    // new trusted thumb contact must not arm movement during the open sheet.
    const exposed=await p.evaluate(()=>{const j=document.querySelector('#joy'),r=j.getBoundingClientRect();for(let x=r.left+12;x<r.right-8;x+=8){let y=r.top+r.height/2;if(j.contains(document.elementFromPoint(x,y)))return {x,y,id:4};}return null;});
    report.exposedStickWhileChat=exposed;
    if(exposed){await dispatch('touchStart',[exposed]);await dispatch('touchMove',[{...exposed,y:exposed.y-30}]);report.newDuringChat=await frameWait(4);assert.deepEqual(report.newDuringChat.joy,{x:0,y:0,id:null});assert.ok(dist(report.released,report.newDuringChat)<.035);const attempted=await p.evaluate(()=>window.__inputNativeLog);for(const kind of ['touchstart','touchmove'])assert.ok(attempted.some(e=>e.kind===kind&&e.trusted&&e.changed?.some(t=>t.id===4&&(t.target==='joy'||t.target==='knob'))),'actual fresh exposed joystick '+kind);await dispatch('touchEnd',[]);}
    if(view==='landscape')assert.ok(exposed&&report.newDuringChat,'actual new contact on exposed joystick during open dialogue');
   }
   if(view!=='phone'){const close=await hit('#npcChat .npcc-x');assert.ok(close?.hit);await p.touchscreen.tap(close.x,close.y);await p.waitForFunction(()=>!window.__npcChatOpen);}
   report.closed=await frameWait(4);assert.ok(dist(report.released,report.closed)<.035);assert.equal(report.closed.joy.id,null);
   await dispatch('touchStart',[{...thumb,id:3}]);await dispatch('touchMove',[{...move,id:3}]);await p.waitForFunction(s=>Math.hypot(window.__city.P.pos.x-s.pos[0],window.__city.P.pos.z-s.pos[2])>.35,report.closed,{timeout:20000});report.resumed=await read();assert.ok(report.resumed.joy.y<-.2);await dispatch('touchEnd',[]);report.end=await frameWait(4);assert.deepEqual(report.end.joy,{x:0,y:0,id:null});report.endSettled=await frameWait(4);assert.ok(dist(report.end,report.endSettled)<.035,'fresh thumb release leaves no residual movement');await screenshot('resumed-released');
  }
 }else{
  await p.keyboard.down('KeyW');await p.waitForFunction(s=>window.__city.P.near?.label==='Talk to Dex'&&Math.hypot(window.__city.P.pos.x-s.pos[0],window.__city.P.pos.z-s.pos[2])>.25,report.start,{timeout:20000,polling:50});
  report.walk=await read();await p.keyboard.press('KeyE');await p.waitForFunction(()=>window.__npcChatOpen&&window.__npcChat.state.npc==='dex');report.open=await read();report.openHeld=await frameWait(7);
  assert.ok(dist(report.open,report.openHeld)<.035);assert.ok(!report.openHeld.keys.KeyW);await p.keyboard.up('KeyW');await p.keyboard.down('KeyD');report.newKeyDuringChat=await frameWait(4);assert.ok(!report.newKeyDuringChat.keys.KeyD&&dist(report.openHeld,report.newKeyDuringChat)<.035);await p.keyboard.up('KeyD');await screenshot('keyboard-open');
  await p.keyboard.press('Escape');await p.waitForFunction(()=>!window.__npcChatOpen);report.closed=await frameWait(4);assert.ok(dist(report.openHeld,report.closed)<.035);
  await p.keyboard.down('KeyW');await p.waitForFunction(s=>Math.hypot(window.__city.P.pos.x-s.pos[0],window.__city.P.pos.z-s.pos[2])>.35,report.closed,{timeout:20000});report.resumed=await read();await p.keyboard.up('KeyW');report.end=await frameWait(4);assert.ok(!report.end.keys.KeyW);report.endSettled=await frameWait(4);assert.ok(dist(report.end,report.endSettled)<.035,'native key release leaves no residual movement');await screenshot('keyboard-resumed');
 }
 assert.deepEqual(conversationCalls,[]);assert.deepEqual(errors,[]);assert.equal((await read()).wanted,false);
 console.log('actual NPC input lifecycle',JSON.stringify(report));
}catch(e){report.error=e.stack;report.failure=await read().catch(()=>null);console.error(e,JSON.stringify(report.failure));await screenshot('failure').catch(()=>{});process.exitCode=1;}
finally{report.native=await p.evaluate(()=>window.__inputNativeLog).catch(()=>[]);writeFileSync(join(shots,'report.json'),JSON.stringify(report,null,2));if(cdp)await dispatch('touchEnd',[]).catch(()=>{});await browser.close();}
