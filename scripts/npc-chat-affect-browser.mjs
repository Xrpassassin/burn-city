// Native gameplay through the actual isolated shared NPC world. The fixture
// uses only accepted fictional danger/help receipts; no injected NPC pose,
// mocked endpoint, private user message or AI provider calls.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {createNpcWorld} from '../server/npc-world.mjs';
const origin=new URL(process.argv[2]).origin,data=process.argv[3];
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(data&&process.env.DRY_RUN==='true');
const db=createNpcWorld({filename:resolve(data,'npc-world.db')});
const hit=async()=>await(await fetch(origin+'/api/npcs/world')).json();
for(let i=0;i<3;i++)assert.equal(db.verified({key:'affect-chat-danger-'+i,npc:'dex',kind:'danger',place:'spawn'}).status,'confirmed');
const first=await hit(),dex=first.npcs.find(r=>r.id==='dex');assert.equal(first.source,'shared-server');assert.equal(dex.state.episodes.filter(e=>e.kind==='danger').length,3);
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const variants=[['desktop',960,640,false,false],['compact',320,568,true,false],['phone',390,844,true,false],['rollback',320,568,true,true]].filter(v=>!process.env.AFFECT_CHAT_CASE||v[0]===process.env.AFFECT_CHAT_CASE);assert.ok(variants.length,'unknown native chat case');
try{for(const[name,w,h,touch,rollback]of variants){
 const c=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),errors=[],voiceOrChatRequests=[];p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{const path=new URL(r.url()).pathname;if(path==='/api/npcs/chat'||path.startsWith('/assets/npc-voices/'))voiceOrChatRequests.push(path);});
 const url=origin+'/?'+new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85',citysrv:origin,...(rollback?{aionaffect:'0'}:{})});
 const press=async l=>touch?l.tap():l.click(),sheet=p.locator('#npcChat');
 const read=()=>p.evaluate(()=>{const a=window.__cityCitizens.agents.find(o=>o.named?.id==='dex'),v=a.affectVisual,label=document.querySelector('#npcChat .npcc-affect');return{shared:a.mind?._shared,revision:a.mind?.revision,episodes:a.mind?.episodes,affect:v?.sample,visible:a.slot?.root.visible,chat:window.__npcChat.state,header:document.querySelector('#npcChat .npcc-who')?.innerText,label:label?.textContent||'',hidden:!label||label.hidden}});
 try{
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__cityCitizens?.ready&&window.__ready&&window.__npcLife?.shared()?.mode==='shared'&&document.querySelector('#loader.done')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
  await p.waitForFunction(()=>{const city=window.__city,all=window.__npcChat.candidates(),a=all.find(o=>o.id==='dex');if(!a||!city.P.onGround)return false;if(city.P.near?.label==='Talk to Dex')return true;
   for(const[dx,dz]of[[1.1,0],[-1.1,0],[0,1.1],[0,-1.1],[1,1],[-1,-1]]){const x=a.x+dx,z=a.z+dz;if(all.some(v=>v!==a&&Math.hypot(v.x-x,v.z-z)<1.8)||city.colliders.some(v=>v.r>0&&Math.hypot(v.x-x,v.z-z)<v.r+.5))continue;if(window.__walkTo(x,z,a))return true;}return false;},null,{timeout:60000});
  await p.waitForFunction(({rollback})=>{const a=window.__cityCitizens.agents.find(o=>o.named?.id==='dex');return window.__city.P.near?.label==='Talk to Dex'&&a.slot?.root.visible&&a.mind?._shared&&(rollback?!a.affectVisual:a.affectVisual?.sample.affect==='frightened');},{rollback},{timeout:60000});
  // Samples the actual painted rounded control interior and identifies
  // anything stealing its pointer. Native chat activation remains untouched.
  await p.evaluate(()=>{
    const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
    const info=e=>{const r=box(e),cs=getComputedStyle(e);return {r,opacity:+cs.opacity,visibility:cs.visibility,display:cs.display,pointerEvents:cs.pointerEvents,z:cs.zIndex,hidden:e.hidden,spot:e.dataset.spot||null};};
    const intersect=(a,b)=>{const w=Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x)),h=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y));return {w,h,area:w*h};};
    function grid(e){
      const a=box(e),cs=getComputedStyle(e),hit={},misses=[],radius=Math.min(a.w/2,a.h/2,parseFloat(cs.borderTopLeftRadius)||0,parseFloat(cs.borderTopRightRadius)||0,parseFloat(cs.borderBottomLeftRadius)||0,parseFloat(cs.borderBottomRightRadius)||0);
      let n=0,ok=0;
      const test=(x,y)=>{
        const cx=Math.max(a.x+radius,Math.min(a.right-radius,x)),cy=Math.max(a.y+radius,Math.min(a.bottom-radius,y));
        if(Math.hypot(x-cx,y-cy)>Math.max(0,radius-.7))return;
        n++;const el=document.elementFromPoint(x,y);
        if(el&&e.contains(el)){ok++;return;}
        const who=el?(el.closest?.('#bcMenuGear')?'#bcMenuGear':el.id?'#'+el.id:el.tagName+'.'+String(el.className).slice(0,70)):'outside';
        hit[who]=(hit[who]||0)+1;if(misses.length<8)misses.push({x,y,who});
      };
      for(let x=a.x+2;x<a.right-1;x+=4)for(let y=a.y+2;y<a.bottom-1;y+=4)test(x,y);
      test(a.x+a.w/2,a.y+a.h/2);
      return {label:e.getAttribute('aria-label')||e.textContent||e.tagName,rect:a,n,ok,missed:n-ok,hit,misses};
    }
    const snap=()=>{
      const s=document.querySelector('#npcChat'),g=document.querySelector('#bcMenuGear'),t=performance.now();
      const controls=[...s.querySelectorAll('.npcc-starters button,.npcc-x,.npcc-form input,.npcc-form button,.npcc-confront button,.npcc-support button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible');
      const gear=info(g),targets=controls.map(e=>({...grid(e),gearIntersect:intersect(box(e),gear.r)})),end=performance.now();
      return {at:t,measureMs:end-t,sheet:info(s),gear,sheetIntersect:intersect(box(s),gear.r),targets,end};
    };
    window.__chatHudProof={};
    const observer=new MutationObserver(()=>{const s=document.querySelector('#npcChat');
      if(!s||s.hidden||s.querySelectorAll('.npcc-starters button').length!==2)return;
      observer.disconnect();const now=performance.now();window.__chatHudProof.openedAt=now;
      window.__chatHudProof.immediate=snap();
      setTimeout(()=>{window.__chatHudProof.settled=snap();},550);
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
  });
  if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');await sheet.waitFor({state:'visible'});assert.equal(await sheet.locator('.npcc-who b').textContent(),'Dex');
  await p.waitForFunction(()=>window.__chatHudProof.settled,null,{timeout:15000});
  const geometry=await p.evaluate(()=>window.__chatHudProof);
  console.log(name,'actual HUD immediate/settled grid',JSON.stringify(geometry));
  assert.ok(geometry.settled.at-geometry.openedAt>=400,'after the real placement interval');
  for(const [phase,snap] of Object.entries({immediate:geometry.immediate,settled:geometry.settled})){
    const obstructed=snap.targets.filter(t=>t.n<30||t.missed!==0);
    assert.ok(!obstructed.length,phase+' visible rounded-interior full hit grid '+JSON.stringify(obstructed));
    const stillPainted=snap.gear.opacity>.05&&snap.gear.visibility==='visible'&&snap.gear.display!=='none'&&!snap.gear.hidden;
    assert.ok(!snap.sheetIntersect.area||(!stillPainted&&snap.gear.pointerEvents==='none'),phase+' settings gear may not overlap the modal, even during its old slide '+JSON.stringify({gear:snap.gear,intersect:snap.sheetIntersect}));
  }
  if(!rollback)await p.waitForFunction(()=>{const l=document.querySelector('#npcChat .npcc-affect');return l&&!l.hidden&&l.textContent==='Mood: Frightened';},null,{timeout:10000});
  let state=await read();assert.equal(state.shared,true);assert.ok(state.visible);assert.equal(state.chat.npc,'dex');
  if(rollback){assert.equal(state.hidden,true);assert.equal(state.affect,undefined);}else{assert.equal(state.label,'Mood: Frightened');assert.equal(state.hidden,false);}
  if(name!=='rollback')assert.deepEqual(state.episodes,dex.state.episodes);
  console.log(name,'actual chat opened',JSON.stringify(state));await p.screenshot({path:resolve(process.env.AFFECT_CHAT_SHOTS||'/tmp',name+'-chat.png'),timeout:90000});
  // Real visible actor, actual passive walk-up chat, accepted mood only.
  // A native starter tap prepares editable text. It does not chat, speak,
  // provoke, or submit anything to the city.
  const starterGroup=sheet.getByRole('group',{name:'Conversation starters'});
  const expectSecond=rollback?await p.evaluate(()=>{const a=window.__cityCitizens.agents.find(o=>o.named?.id==='dex'),profile=a.mind.profile,activity=a.lifeTarget?.activity||a.entry?.activity;return profile.hobby&&activity===profile.hobby?'Ask about interests':profile.job?'Ask about work':profile.hobby?'Ask about interests':'Ask about the city';}):'Ask what happened';
  assert.equal(await starterGroup.getByRole('button').count(),2);
  const first=rollback?starterGroup.getByRole('button').first():starterGroup.getByRole('button',{name:'Check in'});
  assert.ok((await first.boundingBox()).height>=44);
  assert.equal(await starterGroup.getByRole('button',{name:expectSecond}).isEnabled(),true);
  if(!rollback){
   const hit=await first.evaluate(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};});
   assert.ok(hit.w>=44&&hit.h>=44&&hit.hit,'real contextual action visibly hit-testable '+JSON.stringify(hit));
   await p.evaluate(()=>{window.__starterNativeTap=null;addEventListener('pointerdown',e=>{
     const b=e.target.closest?.('.npcc-starters button');if(b)window.__starterNativeTap={trusted:e.isTrusted,pointer:e.pointerType,label:b.textContent,npc:window.__npcChat.state.npc};
   },{capture:true});});
   await press(first);
   const native=await p.evaluate(()=>window.__starterNativeTap);
   assert.deepEqual(native,{trusted:true,pointer:touch?'touch':'mouse',label:'Check in',npc:'dex'});
   assert.equal(await sheet.locator('input').inputValue(),'Are you doing all right?');
   assert.equal(await starterGroup.getByRole('button',{name:expectSecond}).isDisabled(),true);
   assert.deepEqual(voiceOrChatRequests,[],'real mood starter only creates an unsent draft');
   console.log(name,'trusted native starter prepared',JSON.stringify({native,hit,first:await first.textContent(),second:expectSecond,draft:await sheet.locator('input').inputValue(),requests:voiceOrChatRequests}));
   await p.screenshot({path:resolve(process.env.AFFECT_CHAT_SHOTS||'/tmp',name+'-starter.png'),timeout:90000});
  }else{
   assert.notEqual(await first.textContent(),'Check in','affect rollback never invents a troubled mood');
  }
  if(name==='phone'){
   // Preserve draft during accepted memory revision; no conversation request.
   await sheet.locator('input').fill('Can I help?');
   for(let i=0;i<8;i++)assert.equal(db.verified({key:'affect-chat-help-'+i,npc:'dex',kind:'help',place:'spawn'}).status,'confirmed');
   const expected=(await hit()).npcs.find(r=>r.id==='dex').state.episodes;
   await p.waitForFunction(()=>{const l=document.querySelector('#npcChat .npcc-affect');return l&&!l.hidden&&l.textContent==='Mood: Content';},null,{timeout:75000});state=await read();assert.equal(state.affect.affect,'content');assert.deepEqual(state.episodes,expected);assert.equal(await sheet.locator('input').inputValue(),'Can I help?');
   assert.equal(await starterGroup.getByRole('button',{name:'Check in'}).count(),0,'recovered mood no longer supplies check-in starter');
   assert.ok(await starterGroup.getByRole('button').first().isDisabled(),'current draft cannot be overwritten after recovery');
   console.log(name,'accepted real recovery while chat remains open',JSON.stringify(state));await p.screenshot({path:resolve(process.env.AFFECT_CHAT_SHOTS||'/tmp','phone-recovered-chat.png'),timeout:90000});
  }
  // Both normal and compact portrait controls remain actual hit targets.
  const controls=await sheet.evaluate(s=>[s.querySelector('.npcc-x'),s.querySelector('button[type=submit]'),s.querySelector('input')].map(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,hit:!!hit&&(hit===e||e.contains(hit))};}));
  assert.ok(controls.every(c=>c.w>=44&&c.h>=40&&c.hit),JSON.stringify(controls));assert.deepEqual(voiceOrChatRequests,[],'mood display never sends speech or conversation requests');
  await press(sheet.getByRole('button',{name:'Close chat'}));await sheet.waitFor({state:'hidden'});assert.equal(await sheet.locator('.npcc-affect').evaluate(l=>l.hidden&&l.textContent===''),true,'closing clears old actor mood');assert.deepEqual(errors,[]);
  await p.waitForFunction(()=>{const e=document.querySelector('#bcMenuGear'),r=e?.getBoundingClientRect(),cs=e&&getComputedStyle(e);return e&&!e.hidden&&r.width>=44&&r.height>=44&&cs.pointerEvents!=='none'&&+cs.opacity>.5&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));},null,{timeout:15000});
  const g=p.getByRole('button',{name:'Settings',exact:true});
  const gearAfter=await g.evaluate(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,opacity:+cs.opacity,pointerEvents:cs.pointerEvents,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};});
  await p.evaluate(()=>{window.__chatHudGearInput=null;addEventListener('pointerdown',e=>{
   if(e.target.closest?.('#bcMenuGear'))window.__chatHudGearInput={trusted:e.isTrusted,pointer:e.pointerType};
  },{capture:true});});
  await press(g);await p.waitForFunction(()=>window.__bcMenu?.isOpen(),null,{timeout:15000});
  const gearInput=await p.evaluate(()=>window.__chatHudGearInput);assert.deepEqual(gearInput,{trusted:true,pointer:touch?'touch':'mouse'});
  await press(p.getByRole('button',{name:'Close settings'}));await p.waitForFunction(()=>!window.__bcMenu?.isOpen(),null,{timeout:15000});
  assert.deepEqual(errors,[]);assert.deepEqual(voiceOrChatRequests,[]);
  console.log(name,'real Settings gear reopened and closed after chat',JSON.stringify({gearAfter,gearInput,errors,requests:voiceOrChatRequests}));

 }catch(e){console.log(name,'diagnostic',JSON.stringify({errors,state:await read().catch(()=>null)}));throw e;}finally{await c.close();}
}}finally{await browser.close();db.close();}
