// Real game, native mouse/key/phone input and local free AION chat. No provider calls.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8490').origin;
const before=process.env.BEACH_VISITOR_BASELINE;
const parking=process.env.BEACH_VISITOR_PARKING==='1';
const out=process.env.BEACH_VISITOR_SHOTS;
if(out)mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
for(const [name,w,h,mobile,q] of [['desktop',960,640,false,'medium'],['phone',390,844,true,'low']]){
 const context=await browser.newContext({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 const ctxOrigin=base;const chatResponses=[];
 await context.route('**/*',r=>{const u=new URL(r.request().url()); if(u.origin!==ctxOrigin&&u.origin!==before)return r.abort(); if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});return r.continue()});
 await context.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 await context.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
 page.on('response',async r=>{if(new URL(r.url()).pathname==='/api/npcs/chat')try{chatResponses.push({http:r.status(),...(await r.json())})}catch{}});
 const path='/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod='+(parking?'.72':'.85')+'&embervista=1&emberharbor=1&emberbeachfleet=1';
 const camera=()=>page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking');const eye=park.localToWorld(c.P.pos.clone().set(5,4.5,9)),focus=park.localToWorld(c.P.pos.clone().set(0,1,20));c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);return {eye:eye.toArray(),focus:focus.toArray()};});
 const ready=()=>page.waitForFunction(()=>window.__ready&&window.__estate?.beach?.placementFound&&window.__cityCitizens?.ready&&window.__npcChatStarted&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 const actors=()=>page.evaluate(()=>{const e=window.__estate,cc=window.__cityCitizens,world=e.beach.visitorWorld;return {clock:world.clock(),stats:cc.stats,actors:cc.agents.filter(a=>a.beach).map(a=>({id:a.beach.id,model:a.model,hidden:a.hidden,safe:world.safe(a),local:world.local(a),y:a.y,activity:a.lifeState,velocity:a.v,rig:a.slot?.model??null,rigVisible:a.slot?.root.visible??false,phase:a.ph,role:a.mind?.profile.role,revision:a.mind?.revision,wet:e.inLake(a.x,a.z)}))};});
 try{
 if(before&&out){await page.goto(before+path,{waitUntil:'domcontentloaded'});await ready();await camera();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.screenshot({path:out+'/'+name+'-before.png'});errors.length=0;}
 await page.goto(base+path+(parking?'&emberparking=1':'')+'&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});await ready();
 if(parking){
  await page.waitForFunction(()=>window.__estate?.beach?.parkingPreview&&window.__city?.S.getObjectByName('beach-fleet-preview'),null,{timeout:90000});
  const lot=await page.evaluate(async()=>{
    const e=window.__estate,c=window.__city,b=e.beach,park=c.S.getObjectByName('city-beach-parking'),W=b.visitorWorld;
    const route=b.route,roadO=W.local(e.roadO),routeStart=W.local(route[0]);
    const {beachParkingPlan,beachApproachClearance}=await import('/js/beach-parking-plan.mjs');
    const meshLocal=p=>{const v=park.worldToLocal(c.P.pos.clone().set(p.x,0,p.z));return {x:v.x,z:v.z};};
    const entrySide=meshLocal(b.junction).x;
    const clearance=beachApproachClearance(route.map(meshLocal),beachParkingPlan(entrySide,b.walkEnd));
    let dry=0;for(let z=2;z<=b.walkEnd;z+=.5)for(const x of [-2,-1,0,1,2]){
       const p=W.point(x,z);if(e.inLake(p.x,p.z)||e.inCityIsland(p.x,p.z)||!b.contains(p.x,p.z))throw Error('bad dry parking path '+x+','+z);dry++;
    }
    const obstacles=c.colliders.filter(o=>o.r>0&&b.contains(o.x,o.z,o.r+.5)).length;
    const g=park.getObjectByName('beach-fleet-preview').geometry,a=g.attributes.position,buckets=Array.from({length:6},()=>0);
    for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i),slot=Math.round(x/6.2+2.5);
      if(slot<0||slot>5||slot===2||Math.abs(x-(slot-2.5)*6.2)>1.25+1e-5||z<-6.2-1e-5||z>-1.8+1e-5||y<.085-1e-5||y>1.545+1e-5)throw Error('parking fleet footprint');buckets[slot]++;
    }
    return {dry,walkEnd:b.walkEnd,obstacles,entrySide,clearance,roadO,routeStart,roadLen:e.roadLen,routeSamples:route.length,routeDry:route.every(p=>!e.inLake(p.x,p.z)),buckets};
  });
  assert.equal(lot.walkEnd,34,'current verified fixture reaches dry sand');
  assert.equal(lot.dry,325);assert.equal(lot.obstacles,0);assert.ok(lot.clearance>=3.7,'existing road sweep stays clear of sidewalk and curb');assert.equal(lot.routeSamples,37);assert.ok(lot.routeDry);
  assert.ok(Math.abs(lot.routeStart.x-lot.roadO.x)<.001&&lot.routeStart.z>=lot.roadO.z-.001&&lot.routeStart.z<=lot.roadO.z+lot.roadLen+.001,'approach starts on existing highway');
  assert.ok(lot.buckets.every((n,i)=>i===2?n===0:n>100));
  console.log(name,'combined parking geometry',JSON.stringify(lot));
  if(out)for(const view of ['overview','ground']){
   await page.evaluate(({mobile,view})=>{
    const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
    const focus=park.localToWorld(c.P.pos.clone().set(view==='overview'?11:0,.1,view==='overview'?4:9));
    const eye=park.localToWorld(c.P.pos.clone().set(view==='overview'?15:mobile?11:18,view==='overview'?(mobile?85:65):mobile?7:9,view==='overview'?4:-19));
    c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
   },{mobile,view});
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   await page.screenshot({path:out+'/'+name+'-parking-'+view+'.png'});
  }

 }
 const matched=await camera();
 console.log(name,'initial actual visitor state',JSON.stringify(await actors()));
 try{await page.waitForFunction(()=>{const a=window.__cityCitizens.agents.filter(a=>a.beach);return a.length===3&&a.every(a=>!a.hidden&&a.mind)&&a.some(a=>a.slot?.root.visible);},null,{timeout:160000});}catch(e){console.log(name,'visitor wait diagnosis',JSON.stringify(await actors()),errors);if(out)await page.screenshot({path:out+'/'+name+'-visitor-timeout.png'});throw e;}
 let a=await actors();assert.equal(a.actors.length,3);assert.equal(new Set(a.actors.map(a=>a.id)).size,3);assert.equal(new Set(a.actors.map(a=>a.model)).size,3);assert.ok(a.actors.every(a=>a.safe&&!a.wet&&a.y===.12&&a.role==='traveler'));assert.ok(a.stats.near<=a.stats.budget.near);assert.ok(a.actors.some(a=>a.rigVisible));console.log(name,'rendered visitors',JSON.stringify(a));console.log(name,'matched camera',JSON.stringify(matched));
 if(out)await page.screenshot({path:out+'/'+name+'-after.png'});
 // No duplicate legacy mesh groups: all visitor representation is the shared rig or existing FAR pool.
 assert.equal(await page.evaluate(()=>window.__city.S.getObjectByName('city-beach-parking').children.filter(c=>c.isGroup).length),0);
 // Continuous real renderer samples while the citizens navigate; every visible actor stays on the dry walkway.
 const samples=await page.evaluate(()=>new Promise(resolve=>{const rows=[];let n=0;const sample=()=>{const W=window.__estate.beach.visitorWorld,cc=window.__cityCitizens;rows.push({t:performance.now(),actors:cc.agents.filter(a=>a.beach&&!a.hidden).map(a=>({id:a.beach.id,x:a.x,z:a.z,safe:W.safe(a),phase:a.ph}))});if(++n<18)requestAnimationFrame(sample);else resolve(rows);};requestAnimationFrame(sample);}));
 assert.ok(samples.every(s=>s.actors.every(a=>a.safe)));for(const s of samples){for(let i=0;i<s.actors.length;i++)for(let j=i+1;j<s.actors.length;j++)assert.ok(Math.hypot(s.actors[i].x-s.actors[j].x,s.actors[i].z-s.actors[j].z)>.6,'distinct visitors never overlap');}
 // Use a real local visitor rather than injecting a dummy actor. Test entry positions player on dry public path.
 // The visit may be going either way by the time software-rendered mobile
 // frames reach here. Start on Lyra's side of the path, a step ahead of her
 // real current direction and away from the other visitors, rather than
 // using a fixed trail offset which can miss a moving or departing target.
 const entry=await page.evaluate(()=>{
   const W=window.__estate.beach.visitorWorld,all=window.__npcChat.candidates(),a=window.__cityCitizens.agents.find(a=>a.beach?.id==='beach-lyra'&&!a.hidden);
   if(!a)throw Error('visitor missing');
   const local=W.local(a),sign=a.beachReturning?-1:1;
   const candidates=[];
   for(const dx of [-.6,-.45,-.3,0,.35])for(const dz of [.85,1,1.15,-.85]){
     const p=W.point(Math.max(-1.72,Math.min(1.72,local.x+dx)),Math.max(2.6,Math.min(24.8,local.z+sign*dz)));
     const distance=Math.hypot(a.x-p.x,a.z-p.z);
     const separation=Math.min(...all.filter(c=>c.id!=='beach-lyra').map(c=>Math.hypot(c.x-p.x,c.z-p.z)));
     if(W.safe(p)&&distance>=.8&&distance<=1.4&&separation-distance>=.2)candidates.push({p,distance,separation,forward:dz>0});
   }
   candidates.sort((a,b)=>(b.forward-a.forward)||(b.separation-b.distance)-(a.separation-a.distance));
   if(!candidates.length)throw Error('no dry separated visitor entry');
   const {p,distance,separation}=candidates[0];
   if(!window.__walkTo(p.x,p.z,{x:a.x,z:a.z}))throw Error('beach entry failed');
   return {local:W.local(p),distance,separation,returning:a.beachReturning};
 });
 assert.ok(entry.distance>=.8&&entry.separation>entry.distance,'nearby test entry is safe and target-specific');
 try{await page.waitForFunction(()=>window.__city.P.onGround&&window.__city.P.near?.label==='Talk to Lyra Vale',null,{timeout:15000});}
 catch(e){console.log(name,'visitor target diagnosis',JSON.stringify({entry,state:await actors(),player:await page.evaluate(()=>({local:window.__estate.beach.visitorWorld.local(window.__city.P.pos),ground:window.__city.P.onGround,near:window.__city.P.near?.label}))}));if(out)await page.screenshot({path:out+'/'+name+'-target-timeout.png'});throw e;}
 // Observe real actor overlay DOM, not test-injected labels. The display
 // remains eligible while the visible conversation suppresses its painting.
 const overlays=()=>page.evaluate(()=>{
   const visible=e=>!!e&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility==='visible';
   const onscreen=e=>{const r=e.getBoundingClientRect();return r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight};
   const rows=window.__cityCitizens.agents.filter(a=>a.tag&&a.bub&&!a.hidden).map(a=>({id:a.beach?.id||a.named?.id||a.mind?.profile?.name,beach:!!a.beach,eligible:getComputedStyle(a.tag).display!=='none'&&onscreen(a.tag),tagCss:getComputedStyle(a.tag).visibility,tagVisible:visible(a.tag),bubbleVisible:visible(a.bub)&&a.bub.classList.contains('on'),bubble:a.bub.classList.contains('on')?a.bub.textContent:''}));
   return {rows,actualCount:[...document.querySelectorAll('.czAmbient')].length,painted:[...document.querySelectorAll('.czAmbient')].filter(e=>visible(e)&&(e.classList.contains('czTag')||e.classList.contains('on'))).length};
 });
 const beforeTalk=await overlays();
 // An approached actor's name can be outside the narrow phone camera at
 // entry. Verify the ordinary CSS state on the real actor, then the
 // on-screen pair during conversation and the actually restored names.
 assert.ok(beforeTalk.rows.some(a=>a.id==='beach-lyra'&&a.tagCss==='visible'),'ordinary name styling active outside chat');
 console.log(name,'ordinary overlays',JSON.stringify({eligible:beforeTalk.rows.filter(a=>a.eligible).map(a=>a.id),painted:beforeTalk.painted,nodes:beforeTalk.actualCount}));
 const use=mobile?page.locator('#tUse').tap():page.keyboard.press('KeyE');await use;
 const sheet=page.getByRole('dialog',{name:'Chat with a citizen'});await sheet.waitFor({state:'visible',timeout:10000});assert.equal(await sheet.locator('.npcc-who b').textContent(),'Lyra Vale');assert.match(await sheet.locator('.npcc-who small').textContent(),/photograph/i);
 await sheet.locator('input').fill('Where is the beach path?');if(mobile)await sheet.locator('button[type=submit]').tap();else await sheet.locator('input').press('Enter');
 await sheet.locator('.npcc-m.npc',{hasText:'public beach path'}).waitFor({timeout:18000});
 assert.ok(chatResponses.some(r=>r.http===200&&r.npc?.id==='beach-lyra'&&r.ai===false&&/public beach path/.test(r.reply)));
 console.log(name,'real deterministic chat',JSON.stringify(chatResponses.at(-1)));
 await page.waitForFunction(()=>window.__cityCitizens.agents.filter(a=>{
   if(!a.beach||a.hidden||!a.tag||getComputedStyle(a.tag).display==='none')return false;
   const r=a.tag.getBoundingClientRect();return r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight;
 }).length>=2,null,{timeout:20000});
 const focused=await overlays();
 assert.ok(focused.rows.filter(a=>a.beach&&a.eligible).length>=2,'at least two actual on-screen beach names would paint outside chat');
 assert.equal(focused.painted,0,'conversation must not paint ambient names or speech');
 assert.equal(focused.actualCount,beforeTalk.actualCount,'actor labels are not recreated');
 assert.ok(!focused.rows.find(a=>a.id==='beach-lyra')?.bubble.includes('public beach path'),'explicit chat reply not duplicated in ambient speech');
 console.log(name,'focused overlays',JSON.stringify({eligible:focused.rows.filter(a=>a.eligible).map(a=>a.id),painted:focused.painted,nodes:focused.actualCount}));
 if(out)await page.screenshot({path:out+'/'+name+'-chat.png'});
 if(mobile)await sheet.getByRole('button',{name:'Close chat'}).tap();else await sheet.getByRole('button',{name:'Close chat'}).click();
 await sheet.waitFor({state:'hidden'});
 await page.waitForFunction(()=>window.__cityCitizens.agents.some(a=>a.beach&&!a.hidden&&a.tag&&getComputedStyle(a.tag).display!=='none'&&getComputedStyle(a.tag).visibility==='visible'),null,{timeout:10000});
 const restored=await overlays();
 assert.equal(restored.actualCount,beforeTalk.actualCount);assert.ok(restored.painted>0,'ordinary overlays resume without duplication');
 assert.ok(!restored.rows.find(a=>a.id==='beach-lyra')?.bubble.includes('public beach path'),'no stale chat recap after close');
 if(out)await page.screenshot({path:out+'/'+name+'-chat-closed.png'});
 console.log(name,'restored overlays',JSON.stringify({painted:restored.painted,nodes:restored.actualCount}));
 // Native movement along beach corridor after closing conversation, plus real fishing HUD flow.
 const start=await page.evaluate(()=>window.__estate.beach.visitorWorld.local(window.__city.P.pos));
 await page.evaluate(parking=>{const c=window.__city,W=window.__estate.beach.visitorWorld,p=W.point(0,parking?2:6),f=W.point(0,16);if(!window.__walkTo(p.x,p.z,f))throw Error('native path entry');c.input.yp.yaw=Math.atan2(p.x-f.x,p.z-f.z);},parking);
 const reach=threshold=>{const c=window.__city,p=window.__estate.beach.visitorWorld.local(c.P.pos);return p.z>threshold&&Math.abs(p.x)<1&&c.P.onGround;};
 const walk=async()=>{await page.waitForFunction(reach,13,{timeout:parking?90000:35000});if(parking)await page.waitForFunction(reach,30,{timeout:90000});};
 if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await walk();}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
 else{await page.keyboard.down('w');try{await walk();}finally{await page.keyboard.up('w');}}
 await page.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;if(!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20}))throw Error('dock entry failed')});
 const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});if(mobile)await fish.tap();else{await fish.focus();await page.keyboard.press('Enter');}
 const aim=page.locator('#fGo');await aim.waitFor({state:'visible',timeout:12000});if(mobile)await aim.tap();else await aim.press('Enter');
 const cancel=page.locator('#fStop');await cancel.waitFor({state:'visible',timeout:12000});if(mobile)await cancel.tap();else await cancel.press('Enter');
 await page.locator('#fUI').waitFor({state:'hidden',timeout:12000});console.log(name,'native path and fishing passed',JSON.stringify(start));assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
}finally{await browser.close();}
