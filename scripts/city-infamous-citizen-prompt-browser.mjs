// Real city regression: an opted-in player is already pursuing and cannot use
// normal conversation. Don't advertise an inert interaction which masks other USE choices.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8382';
// Pin only the authored citizen timetable. Dex rests at city spawn from 06:00 to 08:00;
// Calloway’s overnight schedule can route him away from the initial marshal fixture.
// The real multiplayer WebSocket, confirmation and pursuit rules stay untouched.
const today=new Date();
const scheduleTime=Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate(),14); // 07:00 Phoenix
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const touch of [false,true]){
  const viewport=touch?{width:390,height:844}:{width:960,height:640};
  const ctx=await browser.newContext({hasTouch:touch,isMobile:touch,viewport,serviceWorkers:'block',timezoneId:'UTC'});
  await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
   if(u.pathname==='/api/npcs/world'){
    const result=await r.fetch(), json=await result.json();
    assert.equal(json.schema,'burn-city-npc-world/1');
    return r.fulfill({response:result,json:{...json,serverTime:scheduleTime}});
   }
   return r.continue();
  });
  const page=await ctx.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const wire=[], sent=[];let myId;
  page.on('websocket',ws=>{
   if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
   ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')myId=m.id;if(m.t==='wanted'&&m.id===myId)wire.push(m);}catch{}});
   ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='p'&&m.md==='w'){sent.push({x:m.x,z:m.z,at:Date.now()});if(sent.length>12)sent.shift();}}catch{}});
  });
  const press=b=>touch?b.tap():b.click();
  const prompt=page.locator('#prompt');
  const sheet=page.getByRole('dialog',{name:'Chat with a citizen'});
  const actor=()=>page.evaluate(()=>window.__city.P.pos.toArray());
  const use=()=>touch?page.locator('#tUse').tap():page.keyboard.press('KeyE');
  const nearCitizen=()=>page.evaluate(()=>{const p=window.__city.P.pos;return window.__cityCitizens.agents.some(a=>!a.hidden&&(a.named?.id||a.mind?.profile?.id)&&Math.hypot(p.x-a.x,p.z-a.z)<2.2)});
  const screenshot=async name=>{if(process.env.CITIZEN_PROMPT_SHOTS)await page.screenshot({path:`${process.env.CITIZEN_PROMPT_SHOTS}/${touch?'phone':'desktop'}-${name}.png`});};
  try{
   await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'3,53.4,0',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityCitizens?.agents?.length&&window.__npcChatStarted,null,{timeout:90000});
   await page.waitForFunction(()=>window.__npcLife?.shared?.().mode==='shared'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:90000});
   const diagnose=async phase=>console.log('citizen fixture '+phase+' '+JSON.stringify({wire:wire.slice(-8),state:await page.evaluate(()=>({active:window.__cityWanted.active,pos:window.__city.P.pos.toArray(),label:window.__city.P.near?.label,lock:window.__exploreLock?.(),npc:window.__cityCitizens.agents.filter(a=>a.named?.id==='dex'||a.named?.id==='calloway').map(a=>({id:a.named.id,x:a.x,z:a.z,v:a.v,arrived:a.arrived,navigation:a.navigation?.status,place:a.place,entry:a.entry?.activity,target:a.tgt,hidden:a.hidden}))}))}));
   try{await page.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex'),p=window.__city.P.pos;return a&&a.place==='spawn'&&a.v<.08&&Math.hypot(a.x-p.x,a.z-p.z)<2.2&&window.__city.P.near?.label==='Talk to Dex';},null,{timeout:60000});}catch(e){await diagnose('before native chat');throw e;}
   assert.ok(await nearCitizen(),'real nearby resident at spawn');
   const start=await actor();assert.match(await prompt.textContent(),/Talk to /);
   // Observe the actual selected near-LOD skeleton and its restored clip
   // quaternions. The native conversation action, not a test hook, starts the nod.
   await page.evaluate(async()=>{
    const {activeNpcChatAgent}=await import('/js/npc-chat.mjs');
    window.__nodTrace=[];
    function sample(){
      requestAnimationFrame(sample);
      const a=activeNpcChatAgent();if(!a)return;
      window.__nodActor=a;
      const s=a.slot,h=s?.bones?.head,n=s?.bones?.neck;
      const head=h&&s.saved?.get(h),neck=n&&s.saved?.get(n);
      if(window.__nodTrace.length<500)window.__nodTrace.push({
        selected:a.named?.id||a.mind?.profile?.id,v:a.v,visible:s?.root?.visible||false,
        nod:a.chatNod||0,headDelta:head?h.quaternion.angleTo(head):0,neckDelta:neck?n.quaternion.angleTo(neck):0,
        otherNods:window.__cityCitizens.agents.filter(b=>b!==a&&(b.chatNod||0)>.01).length,
      });
    }requestAnimationFrame(sample);
   });
   await use();await sheet.waitFor({state:'visible'});await screenshot('passive-chat');
   await page.waitForFunction(()=>window.__nodTrace.some(r=>r.visible&&r.nod>.13&&r.headDelta>.065&&r.neckDelta>.04),null,{timeout:30000});
   await screenshot('nod');
   await page.waitForFunction(()=>window.__nodActor?.chatNodTime>=.9&&window.__nodActor?.chatNod<.01,null,{timeout:30000});
   const trace=await page.evaluate(()=>window.__nodTrace);
   assert.deepEqual([...new Set(trace.map(r=>r.selected))],['dex'],'same selected settled Dex throughout conversation');
   assert.ok(trace.every(r=>r.otherNods===0),'no other resident nods');
   assert.ok(trace.every(r=>r.nod<=.2),'nod stays within a small natural tilt');
   assert.equal(trace.filter((r,i)=>r.nod>.025&&(trace[i-1]?.nod??0)<=.025).length,1,'acknowledges once');
   console.log(JSON.stringify({touch,citizen:trace[0]?.selected,peakNod:Math.max(...trace.map(r=>r.nod)),peakHead:Math.max(...trace.map(r=>r.headDelta)),peakNeck:Math.max(...trace.map(r=>r.neckDelta)),samples:trace.length}));
   const afterNod=await actor();
   assert.ok(Math.hypot(afterNod[0]-start[0],afterNod[2]-start[2])<.25,'gesture never relocates player');
   await press(sheet.getByRole('button',{name:'Close chat'}));await sheet.waitFor({state:'hidden'});
   await page.waitForFunction(()=>window.__nodActor?.chatNodTime===undefined,null,{timeout:20000});
   await press(page.getByRole('button',{name:'Speak to Marshal Vale'}));
   await press(page.getByRole('button',{name:'Defy the marshal · opt into PvP'}));
   await page.getByRole('progressbar',{name:'Shield'}).waitFor();
   const active=await actor();assert.ok(Math.hypot(active[0]-start[0],active[2]-start[2])<.25,'starts in place');
   // The real AION actor may walk away while we deliberate. Follow him with
   // native controls instead of changing his schedule, pose or player position.
   const approachDex=async wanted=>{
     let cd=null;
     try{
       for(let step=0;step<12;step++){
         const t=await page.evaluate(()=>{const c=window.__city,a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');const dx=a?.x-c.P.pos.x,dz=a?.z-c.P.pos.z,d=Math.hypot(dx,dz),y=c.input.yp.yaw;return {d,f:d?(-Math.sin(y)*dx-Math.cos(y)*dz)/d:0,s:d?(Math.cos(y)*dx-Math.sin(y)*dz)/d:0,pos:c.P.pos.toArray(),active:window.__cityWanted.active,hidden:a?.hidden,lock:window.__exploreLock?.()};});
         assert.equal(t.active,wanted);assert.ok(!t.hidden&&!t.lock&&Number.isFinite(t.d));
         if(t.d<1.5)return;
         const moved=()=>page.waitForFunction(o=>{const c=window.__city,a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return Math.hypot(c.P.pos.x-o[0],c.P.pos.z-o[2])>.4||Math.hypot(a.x-c.P.pos.x,a.z-c.P.pos.z)<1.25},t.pos,{timeout:5000});
         if(touch){
           cd??=await ctx.newCDPSession(page);const j=await page.locator('#joy').boundingBox();assert.ok(j);
           const x=j.x+j.width/2,y=j.y+j.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
           await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
           try{await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+30*t.s,y:y-30*t.f}]});await moved();}finally{await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
         }else{
           const keys=[...(t.f>.383?['KeyW']:t.f<-.383?['KeyS']:[]),...(t.s>.383?['KeyD']:t.s<-.383?['KeyA']:[])];
           try{for(const k of keys)await page.keyboard.down(k);await moved();}finally{for(const k of keys)await page.keyboard.up(k);}
         }
       }
       assert.fail('Dex remained out of native interaction range');
     }catch(e){await diagnose('native approach to Dex');throw e;}finally{await cd?.detach();}
   };
   await approachDex(true);
   // Two actual visual frames after authority reaches the client.
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const observed=await page.evaluate(()=>{const c=window.__city,a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return {near:!a.hidden&&Math.hypot(a.x-c.P.pos.x,a.z-c.P.pos.z)<2.2,label:c.P.near?.label||null};});
   assert.ok(observed.near,'actual Dex in conversation range during pursuit');
   const label=observed.label;
   const apparent=await prompt.isVisible()?await prompt.textContent():null;
   console.log(`${touch?'phone':'desktop'} active near=${JSON.stringify(label)} prompt=${JSON.stringify(apparent)}`);
   await screenshot('active');
   assert.ok(!label?.startsWith('Talk to '),'does not offer impossible conversation during pursuit');
   assert.ok(!apparent?.includes('Talk to '),'no false visible conversation prompt');
   const standSpot=await actor();
   const deadline=Date.now()+5000;
   const sentHere=()=>sent.some(m=>Date.now()-m.at<1200&&Math.hypot(m.x-standSpot[0],m.z-standSpot[2])<.17);
   while(!sentHere()&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));
   assert.ok(sentHere(),'recent native pose published before standing down');
   await press(page.getByRole('button',{name:'Stand down',exact:true}));
   try{await page.waitForFunction(()=>!window.__cityWanted.active);}catch(e){await diagnose('stand down authority');throw e;}
   assert.ok(wire.some(m=>m.active&&m.why==='challenge')&&wire.some(m=>!m.active&&m.why==='leave'),'server confirms both transitions');
   const after=await actor();assert.ok(Math.hypot(after[0]-standSpot[0],after[2]-standSpot[2])<.25,'stands down in place');
   await approachDex(false);
   try{await page.waitForFunction(()=>window.__city.P.near?.label==='Talk to Dex');}catch(e){await diagnose('restored ordinary conversation');throw e;}
   assert.ok(await nearCitizen());assert.match(await prompt.textContent(),/Talk to Dex/);
   await use();await sheet.waitFor({state:'visible'});await screenshot('restored-chat');
   assert.deepEqual(errors,[]);
   console.log(`${touch?'phone':'desktop'}: real nearby citizen restored after stand-down, position retained`);
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
