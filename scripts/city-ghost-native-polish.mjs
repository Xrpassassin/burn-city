// Run only against a loopback dry-run preview with NPC_CHAT_PROVIDER=off.
// ESTATES_CHROMIUM points to a local Playwright Chromium; GHOST_SHOTS sets evidence directory.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]).origin,shots=process.env.GHOST_SHOTS,expected=true;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ESTATES_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
let failed=[];
const contexts=[['desktop',960,640,false,'medium','no-preference'],['phone',390,844,true,'low','no-preference'],['landscape',568,320,true,'low','no-preference'],['small-reduced',320,568,true,'low','reduce']];
try{for(const [label,w,h,touch,q,reducedMotion] of contexts){
 if(process.env.GHOST_DEVICE&&process.env.GHOST_DEVICE!==label)continue;
 const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,reducedMotion,serviceWorkers:'block'});
 const errors=[],blockedWrites=[],askRequests=[],askResponses=[],result={label,w,h,touch,reducedMotion,errors,blockedWrites,askRequests,askResponses};
 await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()==='POST'&&u.pathname==='/api/npcs/chat'){askRequests.push(JSON.parse(req.postData()||'{}'));return r.continue();}if(req.method()!=='GET'){blockedWrites.push(u.pathname);return r.abort();}return r.continue();});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
 page.on('response',async r=>{if(new URL(r.url()).pathname==='/api/npcs/chat'&&r.request().method()==='POST')try{askResponses.push({status:r.status(),body:await r.json()});}catch{}});
 const click=async sel=>{const el=page.locator(sel);await el.scrollIntoViewIfNeeded({timeout:4000});if(touch)await el.tap({timeout:5000});else await el.click({timeout:5000});};
 const state=()=>page.evaluate(()=>({...__cityGhost.getState(),fov:__city.C.fov,scale:__city.avatar.scale.toArray(),player:__city.P.pos.toArray(),camera:__city.C.position.toArray(),draws:__city.R.info.render.calls,triangles:__city.R.info.render.triangles}));
 const panel=()=>page.evaluate(()=>{const p=document.querySelector('#ghostComms'),b=document.querySelector('#ghostBtn'),rect=e=>{const z=e.getBoundingClientRect();return {x:z.x,y:z.y,w:z.width,h:z.height,right:z.right,bottom:z.bottom}},css=getComputedStyle(p);
  return {panel:rect(p),opener:rect(b),clientHeight:p.clientHeight,scrollHeight:p.scrollHeight,maxHeight:css.maxHeight,overflow:css.overflowY,closedInert:!!p.inert,ariaHidden:p.getAttribute('aria-hidden'),focusableClosed:Array.from(p.querySelectorAll('button,input')).filter(e=>e.tabIndex>=0&&!e.disabled).length,controls:Array.from(p.querySelectorAll('button,input')).filter(e=>e.getClientRects().length).map(e=>({id:e.id||e.dataset.id||e.textContent.trim(),...rect(e),disabled:e.disabled}))};});
 try{
  const flags=new URLSearchParams({q,synccompile:'1',noenv:'1',planetary:'1',city:'xrpl',traffic:'1',citysrv:base,mode:'explore',view:'street',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',notrack:'1',weather:'clear',tod:'.85'});
  await page.goto(base+'/?'+flags,{waitUntil:'commit'});
  await page.waitForFunction(()=>window.__ready&&window.__cityGhost&&window.__fishWorld&&window.__cityProps?.ready&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
  await page.waitForTimeout(500);
  result.closed=await panel();result.idle=await state();
  await click('#ghostBtn');await page.waitForFunction(()=>__cityGhost.getState().open);await page.waitForTimeout(500);result.open=await panel();result.openState=await state();
  await page.screenshot({path:shots+'/'+label+'-open.png'});
  try{
   await click('#ghGuideToggle');await click('#ghDests [data-id=beach]');await page.waitForFunction(()=>__cityGhost.getState().waypoint?.id==='beach');result.guide=await state();await click('#ghWpClear');await page.waitForFunction(()=>!__cityGhost.getState().waypoint);
   await page.locator('#ghAskInput').fill('Where can I go fishing?',{timeout:3000});await click('#ghAskForm button');await page.waitForFunction(()=>!document.querySelector('#ghLine').textContent.includes('Scanning'),null,{timeout:8000});result.answer=await page.locator('#ghLine').textContent();result.afterAsk=await state();await page.screenshot({path:shots+'/'+label+'-guide.png'});
  }catch(e){result.guideError=String(e).slice(0,1500);}
  // Try actual Ghost mode control. Capture state immediately, then final.
  try{await click('#ghTransmat');result.launchStart=await state();await page.waitForFunction(()=>__cityGhost.getState().mode==='fly'&&!__cityGhost.getState().transmatActive,null,{timeout:8000});result.fly=await state();await page.waitForTimeout(300);
   if(expected&&reducedMotion==='no-preference'){
    const beforeCancel=await state();await click('#ghTransmat');await page.waitForFunction(()=>__cityGhost.getState().transmatActive,null,{timeout:4000});
    // Explicit fixed-frame harness, not fake player pose: press the actual
    // same control while the running cinematic is paused at 40%.
    await page.evaluate(()=>__cityGhost.pauseTransmatAt(.4));await page.waitForTimeout(150);
    result.cancelDuring=await state();await click('#ghTransmat');await page.waitForFunction(()=>!__cityGhost.getState().transmatActive);const afterCancel=await state();
    result.cancel={before:beforeCancel,during:result.cancelDuring,after:afterCancel};
    assert.equal(afterCancel.mode,'fly');assert.ok(!afterCancel.portalVisible);assert.deepEqual(afterCancel.scale,beforeCancel.scale);assert.ok(Math.hypot(afterCancel.player[0]-beforeCancel.player[0],afterCancel.player[1]-beforeCancel.player[1],afterCancel.player[2]-beforeCancel.player[2])<.01);
   }
   await page.screenshot({path:shots+'/'+label+'-fly.png'});
   await click('#ghTransmat');result.landStart=await state();await page.waitForFunction(()=>__cityGhost.getState().mode==='explore'&&!__cityGhost.getState().transmatActive,null,{timeout:8000});result.ground=await state();
   // Real programmatic destination entry, identical to Movement & Games fishing route. No pose assertion manufactured in page.
   await click('#ghTransmat');await page.waitForFunction(()=>__cityGhost.getState().mode==='fly'&&!__cityGhost.getState().transmatActive,null,{timeout:8000});
   result.travelImmediate=await page.evaluate(()=>{const f=__fishWorld.dock,d=f.dir,p=f.base,target={x:p.x+d.x*16,z:p.z+d.z*16},ok=window.__walkTo(target.x,target.z,{x:p.x+d.x*30,z:p.z+d.z*30});return {ok,target,mode:__city.getMode(),pos:__city.P.pos.toArray(),transmat:__cityGhost.getState().transmatActive}});
   await page.waitForTimeout(1400);result.travelFinal=await state();result.travelError=Math.hypot(result.travelFinal.player[0]-result.travelImmediate.target.x,result.travelFinal.player[2]-result.travelImmediate.target.z);
  }catch(e){result.modeError=String(e).slice(0,1500);}
  // A closed panel is not a keyboard or screen-reader target. Observe actual DOM.
  try{if(await page.evaluate(()=>__cityGhost.getState().open)){
     if(touch&&h<=600){assert.equal(await page.locator('#ghostBtn').isVisible(),false,'compact opener is not trapped behind panel');await click('#ghClose');}
     else await click('#ghostBtn');
   }await page.waitForTimeout(350);result.closedAfter=await panel();assert.equal(await page.locator('#ghostBtn').isVisible(),true);}catch(e){result.closeError=String(e).slice(0,1000);}
  if(expected){
   const a=result.open;assert.ok(a.clientHeight>=100&&a.panel.x>=-1&&a.panel.y>=-1&&a.panel.right<=w+1&&a.panel.bottom<=h+1,'usable bounded open panel');
   assert.equal(result.closed.closedInert,true);assert.equal(result.closed.ariaHidden,'true');
   assert.ok(!result.guideError&&!result.modeError&&!result.closeError);
   assert.ok(result.answer?.length>10&&askRequests.length===0,'local guide immediate, zero NPC API calls');
   assert.equal(result.travelImmediate.ok,true);assert.equal(result.travelImmediate.mode,'explore');assert.equal(result.travelImmediate.transmat,false);assert.ok(result.travelError<3,'programmatic target preserved');
   assert.equal(result.ground.mode,'explore');assert.ok(result.ground.scale.every(v=>Math.abs(v-1)<1e-8));
   assert.deepEqual(errors,[]);if(reducedMotion==='reduce')assert.equal(result.launchStart.transmatActive,false);
   assert.ok(result.answer.includes('fishing')||result.answer.includes('Fishing'),'real local guide answer retained');
  }
 }catch(e){result.error=String(e);failed.push(label+': '+String(e));}
 finally{
  writeFileSync(shots+'/'+label+'.json',JSON.stringify(result,null,2));console.log(label,JSON.stringify({open:result.open&&{panel:result.open.panel,clientHeight:result.open.clientHeight,scrollHeight:result.open.scrollHeight,maxHeight:result.open.maxHeight},closedInert:result.closed?.closedInert,askRequests,askResponses,answer:result.answer,guideError:result.guideError,modeError:result.modeError,travelImmediate:result.travelImmediate,travelError:result.travelError,error:result.error,errors,blockedWrites}));await ctx.close();
 }
}}finally{await browser.close();}
if(expected)assert.deepEqual(failed,[]);
