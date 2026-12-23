// Real city regression: an opted-in player is already pursuing and cannot use
// normal conversation. Don't advertise an inert interaction which masks other USE choices.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8382';
// Pin only the authored citizen timetable. Calloway's night shift is near
// the marshal; a CI run at midday must not wait for him to walk across town.
// The real multiplayer WebSocket, confirmation and pursuit rules stay untouched.
const today=new Date();
const scheduleTime=Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate(),8); // 01:00 Phoenix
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
  const wire=[];let myId;
  page.on('websocket',ws=>{
   if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
   ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')myId=m.id;if(m.t==='wanted'&&m.id===myId)wire.push(m);}catch{}});
  });
  const press=b=>touch?b.tap():b.click();
  const prompt=page.locator('#prompt');
  const sheet=page.getByRole('dialog',{name:'Chat with a citizen'});
  const actor=()=>page.evaluate(()=>window.__city.P.pos.toArray());
  const use=()=>touch?page.locator('#tUse').tap():page.keyboard.press('KeyE');
  const nearCitizen=()=>page.evaluate(()=>{const p=window.__city.P.pos;return window.__cityCitizens.agents.some(a=>!a.hidden&&(a.named?.id||a.mind?.profile?.id)&&Math.hypot(p.x-a.x,p.z-a.z)<2.2)});
  const screenshot=async name=>{if(process.env.CITIZEN_PROMPT_SHOTS)await page.screenshot({path:`${process.env.CITIZEN_PROMPT_SHOTS}/${touch?'phone':'desktop'}-${name}.png`});};
  try{
   await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'3,56,0',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityCitizens?.agents?.length&&window.__npcChatStarted&&window.__city.P.near?.label.startsWith('Talk to '),null,{timeout:90000});
   await page.waitForFunction(()=>window.__npcLife?.shared?.().mode==='shared'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:90000});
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
   assert.equal(new Set(trace.map(r=>r.selected)).size,1,'same selected actor throughout conversation');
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
   assert.ok(await nearCitizen(),'citizen still in conversation range during pursuit');
   const active=await actor();assert.ok(Math.hypot(active[0]-start[0],active[2]-start[2])<.25,'starts in place');
   // Two actual visual frames after authority reaches the client.
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const label=await page.evaluate(()=>window.__city.P.near?.label||null);
   const apparent=await prompt.isVisible()?await prompt.textContent():null;
   console.log(`${touch?'phone':'desktop'} active near=${JSON.stringify(label)} prompt=${JSON.stringify(apparent)}`);
   await screenshot('active');
   assert.ok(!label?.startsWith('Talk to '),'does not offer impossible conversation during pursuit');
   assert.ok(!apparent?.includes('Talk to '),'no false visible conversation prompt');
   await press(page.getByRole('button',{name:'Stand down',exact:true}));
   await page.waitForFunction(()=>!window.__cityWanted.active&&window.__city.P.near?.label.startsWith('Talk to '));
   assert.ok(await nearCitizen());assert.match(await prompt.textContent(),/Talk to /);
   assert.ok(wire.some(m=>m.active&&m.why==='challenge')&&wire.some(m=>!m.active&&m.why==='leave'),'server confirms both transitions');
   const after=await actor();assert.ok(Math.hypot(after[0]-start[0],after[2]-start[2])<.25,'stands down in place');
   await use();await sheet.waitFor({state:'visible'});await screenshot('restored-chat');
   assert.deepEqual(errors,[]);
   console.log(`${touch?'phone':'desktop'}: real nearby citizen restored after stand-down, position retained`);
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
