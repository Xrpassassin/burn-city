import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8679';
const baseline=process.env.KO_OVERLAY_BASELINE==='1';
const view=process.env.KO_OVERLAY_VIEW;
const today=new Date(),scheduleTime=Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate(),8); // local authored night timetable, real room receipts untouched
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true]].filter(([w,h])=>!view||view===w+'x'+h)){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:.65,serviceWorkers:'block',timezoneId:'UTC'});
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname==='/api/npcs/world'){
    const original=await r.fetch(),json=await original.json();assert.equal(json.schema,'burn-city-npc-world/1');return r.fulfill({response:original,json:{...json,serverTime:scheduleTime}});
  }return r.continue()});
  await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
  const p=await ctx.newPage();const events=[],errors=[];let self=null;
  p.on('pageerror',e=>errors.push(e.message));
  p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')self=m.id;if(m.t==='nko'||m.t==='wanted'&&m.id===self)events.push({...m,seenAt:Date.now()});}catch{}})});
  const waitReceipt=async predicate=>{const until=Date.now()+10000;while(Date.now()<until){const value=events.find(predicate);if(value)return value;await new Promise(r=>setTimeout(r,40));}assert.fail('actual server receipt missing: '+JSON.stringify(events.slice(-10)));};
  const press=l=>touch?l.tap():l.click(),ready=()=>p.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityCitizens?.ready&&window.__npcLife?.shared?.().mode==='shared'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
  const scene=()=>p.evaluate(async()=>{const T=await import('three'),c=window.__city,actor=c.P.pos;
    return {pos:actor.toArray(),yaw:c.input.yp.yaw,avatar:c.avatar.rotation.y,npc:window.__cityCitizens.agents.filter(a=>a.named&&!a.hidden).map(a=>({id:a.named.id,x:a.x,z:a.z,d:Math.hypot(actor.x-a.x,actor.z-a.z),y:a.y,exempt:!!(a.authorityBound||a.sharedSocialId||a.sharedResidentMissing),tag:a.tag?.style.display,rig:!!a.slot?.root.visible,projection:new T.Vector3(a.x,a.y+2.15,a.z).project(c.C).toArray()})),near:window.__npcTakedown?.near?.()?.named?.id};
  });
  const go=pos=>p.goto(base+'/?'+new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
  try{
   await go('-29.8,75.97,1.5707963267948966');await ready();
   console.log(width+'x'+height+' actual initial civil actors',JSON.stringify(await scene()));
   if(process.env.KO_OVERLAY_DISCOVERY==='1')continue;
   // Enter through the ordinary city action picker; no synthetic Wanted or KO receipt.
   assert.equal(await p.evaluate(()=>window.__cityWanted.active),false);
   const settings=p.getByRole('button',{name:'Settings',exact:true});
   if(await settings.isVisible()){
     await press(settings);await press(p.getByRole('tab',{name:'Destinations',exact:true}));
   } else await press(p.getByRole('button',{name:'Movement and games',exact:true}));
   await press(p.locator('[data-city-action="infamous"]'));
   await press(p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
   await p.waitForFunction(()=>window.__cityWanted.active);
   assert.ok(events.some(m=>m.t==='wanted'&&m.active&&m.why==='street-start'));
   // Wait for an actual Maya speaking frame while in range. This is a normal
   // authored ambient cue, not test text or a generated game state.
   const initial=await p.waitForFunction(()=>{
     const a=window.__cityCitizens.agents.find(a=>a.named?.id==='maya'),w=window.__city,pos=w.P.pos;
     if(!a||a.hidden||a.authorityBound||a.ko||Math.hypot(pos.x-a.x,pos.z-a.z)>2.1||!a.slot?.root.visible||
       a.tag.style.display==='none'||a.bub.style.display==='none'||!a.bub.classList.contains('on')||
       !a.bub.textContent||a.next-performance.now()<10500)return false;
     return {id:a.named.id,tag:a.tag.textContent,bubble:a.bub.textContent,next:a.next,at:performance.now(),
       pos:pos.toArray(),actor:[a.x,a.y,a.z],rig:a.slot.model};
   },null,{timeout:45000}).then(h=>h.jsonValue());
   console.log(width+'x'+height+' live Maya before',JSON.stringify(initial));
   await p.evaluate(()=>{window.__koAudit=[];const tick=()=>{
     const C=window.__cityCitizens,a=C.agents.find(a=>a.named?.id==='maya'),w=window.__city;
     if(a.ko&&window.__koAudit.length<60){
       const tag=a.tag,bub=a.bub,visible=e=>!!e&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility==='visible'&&e.getBoundingClientRect().width>0;
       window.__koAudit.push({age:performance.now()-a.ko.at,frame:C.socialFrameAt,tagVisible:visible(tag),tag:tag.textContent,bubbleVisible:visible(bub)&&bub.classList.contains('on'),bubble:bub.textContent,
         rig:!!a.slot?.root.visible,pitch:a.slot?.root.rotation.x,marker:[...document.querySelectorAll('.npcKoTag:not([hidden])')].some(el=>el.textContent==='Knocked out'&&visible(el)),draws:w.R.info.render.calls});
     }
     requestAnimationFrame(tick);
   };requestAnimationFrame(tick);});
   const attack=p.getByRole('button',{name:'Attack',exact:true});
   await press(attack);
   await p.waitForFunction(()=>window.__cityCitizens.agents.find(a=>a.named?.id==='maya')?.koHit>0,null,{timeout:5000});
   await press(attack);
   await p.waitForFunction(()=>window.__cityCitizens.agents.find(a=>a.named?.id==='maya')?.ko?.quick===true,null,{timeout:5000});
   await p.waitForFunction(()=>window.__koAudit.some(s=>s.age>750&&s.marker&&s.rig&&s.pitch<-.9&&s.draws>0),null,{timeout:4500});
   const down=(await p.evaluate(()=>window.__koAudit)).filter(s=>s.age>750&&s.marker&&s.rig&&s.pitch<-.9&&s.draws>0);
   assert.ok(events.some(m=>m.t==='nko'&&m.op==='hit'&&m.id==='maya'&&m.by===self),'actual accepted named citizen hit');
   assert.ok(events.some(m=>m.t==='nko'&&m.op==='down'&&m.id==='maya'&&m.q===1&&m.by===self),'actual accepted named citizen down');
   console.log(width+'x'+height+' genuine KO painted frames',JSON.stringify(down.slice(0,4)));
   if(baseline)assert.ok(down.some(s=>s.tagVisible),'reproduce contradictory ordinary activity above downed Maya');
   else assert.ok(down.every(s=>!s.tagVisible&&!s.bubbleVisible&&s.bubble===''),'only KO marker paints; clear ordinary speech');
   // Same named citizen gets up on the existing timeline. No new actor/pose.
   await p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='maya');return a&&!a.ko&&!a.hidden&&a.tag.style.display!=='none'&&a.slot?.root.visible;},null,{timeout:12000});
   const after=await p.evaluate(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='maya');return {id:a.named.id,tag:a.tag.textContent,bubble:a.bub.textContent,bubbleOn:a.bub.classList.contains('on'),next:a.next,at:performance.now(),actor:[a.x,a.y,a.z],ko:!!a.ko,rig:a.slot.model};});
   assert.equal(after.id,initial.id);assert.equal(after.rig,initial.rig);assert.equal(after.ko,false);assert.ok(after.tag.startsWith('Maya'));
   await waitReceipt(m=>m.t==='nko'&&m.op==='up'&&m.id==='maya');
   if(!baseline){
    // Local get-up can complete just before the genuine server up arrives.
    // The ordinary speech clock is unchanged, and the stale cue is gone.
    assert.equal(after.next,initial.next,'recovered before next natural line');
    assert.ok(!after.bubbleOn&&!after.bubble,'old bubble cannot repaint after recovery');
    const fresh=await p.waitForFunction(old=>{
      const a=window.__cityCitizens.agents.find(a=>a.named?.id==='maya');
      if(!a||a.ko||a.next<=old||a.tag.style.display==='none'||a.bub.style.display==='none'||!a.bub.classList.contains('on')||!a.bub.textContent)return false;
      return {id:a.named.id,tag:a.tag.textContent,bubble:a.bub.textContent,next:a.next,at:performance.now(),rig:a.slot?.model};
    },initial.next,{timeout:20000}).then(h=>h.jsonValue());
    assert.equal(fresh.id,initial.id);assert.equal(fresh.rig,initial.rig);assert.ok(fresh.at>=initial.next);
    console.log(width+'x'+height+' ordinary speech resumes on real unchanged clock',JSON.stringify(fresh));
   }
   await press(p.getByRole('button',{name:'Stand down',exact:true}));
   await p.waitForFunction(()=>!window.__cityWanted.active);
   assert.ok(events.some(m=>m.t==='wanted'&&!m.active&&m.why==='leave'));
   assert.deepEqual(errors,[]);
   console.log(width+'x'+height+' '+(baseline?'REPRODUCED contradictory ordinary label':'PASS only KO marker during down; ordinary name restored')+' '+JSON.stringify({before:initial,after,down:down.slice(0,4),wire:events.filter(m=>m.t==='nko'||m.why==='street-start'||m.why==='leave')}));

  }catch(e){console.log(width+'x'+height+' diagnosis',JSON.stringify({events:events.slice(-8),errors,state:await scene().catch(()=>null)}));throw e;}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
