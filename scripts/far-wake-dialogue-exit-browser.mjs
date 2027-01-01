// Actual Far Wake flight and dock → story dialogue, with the real isolated
// space GoF handler; delay only the delivery of one genuine choice response.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createSpaceGof} from '../server/space-gof.mjs';
import {defaultState,SYSTEMS,STATIONS} from '../client/space/gof-core.mjs';
import {newSaga} from '../client/space/saga-core.mjs';
const origin=new URL(process.argv[2]).origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const landscape=process.env.DIALOGUE_VIEW==='landscape', mobile=landscape||process.env.DIALOGUE_VIEW==='phone', baseline=process.env.DIALOGUE_BASELINE==='1', shots=process.env.DIALOGUE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const guest='dialogueExitNativePilot';
const dir=mkdtempSync(join(tmpdir(),'far-wake-dialogue-')),file=join(dir,'pilot.json');
let clock=Date.UTC(2026,11,8,16);
const key=createSpaceGof({now:()=>clock}).playerKey({guest});
writeFileSync(file,JSON.stringify({players:{[key]:{s:{...defaultState(),credits:1200,saga:{...newSaga(),obj:'m2'}},at:clock}}}));
const gof=createSpaceGof({file,now:()=>clock});
const ops=[],errors=[];let holdChoice=false,releaseReply,waiting=false;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const ctx=await browser.newContext({viewport:landscape?{width:568,height:320}:mobile?{width:390,height:844}:{width:1100,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.addInitScript(g=>{localStorage.setItem('bc_npc_guest',g);localStorage.setItem('bc_sound','0'); window.__dialogueRejections=[];addEventListener('unhandledrejection',e=>window.__dialogueRejections.push(String(e.reason)));},guest);
 await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/api/space/gof'){
   const method=req.method(),body=method==='POST'?req.postDataJSON():undefined;
   if(body)clock+=15000;
   let result;
   await gof.handle({method,headers:{'x-bc-guest':guest}},{},url,{body:async()=>body,who:()=>null,ip:'test',json:(_r,status,json)=>{result={status,json};}});
   if(body)ops.push({op:body.op,body,status:result.status,ok:result.json.ok,obj:result.json.view?.saga?.obj,node:result.json.view?.saga?.node?.id,credits:result.json.view?.credits});
   if(body?.op==='choose'&&holdChoice){holdChoice=false;waiting=true;await new Promise(resolve=>{releaseReply=resolve;});waiting=false;}
   return route.fulfill(result);
  }
  if(url.pathname.startsWith('/api/'))return route.fulfill({status:404,json:{}});
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
 const press=sel=>mobile?page.locator(sel).tap():page.locator(sel).click();
 const view=()=>page.evaluate(()=>window.__citySpace.gof.stats().view);
 const waitView=(obj,system)=>page.waitForFunction(({obj,system})=>{
  const v=window.__citySpace?.gof?.stats().view;return v?.saga?.obj===obj&&v.system===system;
 },{obj,system},{timeout:60000});
 const shot=name=>shots?page.screenshot({path:join(shots,(landscape?'landscape':mobile?'phone':'desktop')+'-'+name+'.png')}):Promise.resolve();
 await page.goto(origin+'/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacegame=0&ships=0&races=0&war=0&spacemmo=0&fleet=0',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout:130000});
 await page.evaluate(()=>window.__citySpace.roam.load());
 await waitView('m2','burn');
 await press('#bcMoveGamesOpen');await press('[data-game=space-rpg]');
 await page.waitForFunction(()=>window.__citySpace.roam.toSpace(),null,{timeout:60000});
 await page.waitForFunction(()=>window.__citySpace.state().stage==='space',null,{timeout:60000});
 async function approach(p,action,to){
  const prior=await page.evaluate(p=>{
   if(!window.__citySpace.roam.at(p.x,p.y,p.z+680,0,0,0))throw Error('orbit checkpoint');
   return window.__citySpace.roam.state();
  },p);
  assert.notEqual(prior.prompt?.action,action);
  const prompt=page.locator('#bcSpPrompt[data-action='+action+']');
  await prompt.waitFor({state:'visible',timeout:90000});
  const after=await page.evaluate(()=>window.__citySpace.roam.state());
  assert.ok(after.local.z<prior.local.z-100);
  assert.match(await prompt.textContent(),to);await press('#bcSpPrompt');
 }
 await approach(SYSTEMS.burn.gates.ashfall,'gof-jump',/Ashfall/);
 await waitView('m2','ashfall');
 let visit=0;
 const dock=async()=>{
  if(visit++===0)await approach(STATIONS['ashfall-rig'].pos,'gof-dock',/Dock at Ashfall Rig/);
  else{
   // After closing the terminal we are still alongside this station. Use
   // the normal live prompt, without resetting pose or forcing another leg.
   await page.waitForFunction(()=>window.__citySpace.roam.state().prompt?.action==='gof-dock'&&window.__citySpace.roam.state().prompt?.station==='ashfall-rig',null,{timeout:30000});
   assert.match(await page.locator('#bcSpPrompt').textContent(),/Dock at Ashfall Rig/);await press('#bcSpPrompt');
  }
  await page.locator('#bcSaga .who').waitFor();assert.match(await page.locator('#bcSaga .who').textContent(),/Vey Sallow/);
 };
 const undock=async()=>{await page.locator('#bcGofTerm').waitFor();await press('#bcGofTerm .x');await page.waitForFunction(()=>!window.__citySpace.gof.docked&&!window.__citySpace.gof.stats().view.docked);};
 await dock();await shot('initial');
 const leave=page.getByRole('button',{name:'Leave conversation',exact:true});
 const initial=await view();assert.equal(initial.credits,1200);
 if(baseline){
  assert.equal(await leave.count(),0,'existing dialogue offers no touch exit control');
  if(!mobile){
   holdChoice=true;await press('#bcSaga [data-i="2"]');
   await page.waitForTimeout(150);assert.equal(waiting,true);
   const pre=await page.evaluate(()=>({recap:!!document.querySelector('#recap'),info:document.querySelector('#info').style.display}));
   await page.keyboard.press('Escape');await page.waitForTimeout(300);
   const post=await page.evaluate(()=>({recap:!!document.querySelector('#recap'),info:document.querySelector('#info').style.display,dialogue:!!document.querySelector('#bcSaga')}));
   console.log('BASELINE first Escape',JSON.stringify({pre,post}));
   if(post.dialogue){await page.keyboard.press('Escape');await page.waitForTimeout(300);}
   releaseReply();await page.waitForTimeout(1200);
   console.log('BASELINE delayed choice after Escape',JSON.stringify({ops,errors,rejections:await page.evaluate(()=>window.__dialogueRejections),terminal:await page.locator('#bcGofTerm').count()}));
  }
  console.log('BASELINE no Leave conversation control',mobile?'phone':'desktop');
 }else{
  assert.equal(await leave.isVisible(),true);const bounds=await leave.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,fit:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:el===hit||el.contains(hit)}});
  assert.ok(bounds.hit&&bounds.fit&&bounds.w>=44&&bounds.h>=44,JSON.stringify(bounds));
  assert.equal(await page.getByRole('dialog',{name:'Far Wake conversation'}).count(),1);
  assert.equal(await page.locator('#bcMenuGear').isVisible(),false,'dialogue must not overlap with a floating settings gear');
  const leaveNow=async keyboard=>{
   const n=ops.length;
   if(keyboard){
    const legacy=()=>page.evaluate(()=>({recap:!!document.querySelector('#recap'),info:document.querySelector('#info').style.display,bag:document.querySelector('#bagList').hidden}));
    const pre=await legacy();assert.equal(pre.recap,true,'real City recap remains behind dialogue');
    await page.keyboard.down('Escape');
    try{await page.locator('#bcSaga').waitFor({state:'hidden'});await page.keyboard.down('Escape');assert.deepEqual(await legacy(),pre,'held Escape cannot close underlying recap, info or bag');}
    finally{await page.keyboard.up('Escape');}
    assert.equal(await page.evaluate(()=>window.__gofDialogueEscapeHeld),false);
   }else if(mobile)await leave.tap();else await leave.click();
   await page.locator('#bcSaga').waitFor({state:'hidden'});
   await page.locator('#bcGofTerm').waitFor();
   assert.equal(await page.evaluate(()=>document.body.classList.contains('bc-gof-dialogue')),false,'terminal restores normal HUD styling');
   await page.waitForFunction(()=>window.__citySpace.gof.stats().view.saga.node==null);
   assert.deepEqual(ops.slice(n).map(x=>x.op),['close']);
   assert.equal((await view()).saga.obj,'m2'); assert.equal((await view()).credits,initial.credits);console.log('Close and terminal confirmed',JSON.stringify({keyboard,visit,op:ops.at(-1)}));
  };
  await leaveNow(!mobile);await undock();await dock();
  // Non-paying option yields the next real Vey dialogue node. The server
  // accepts once; the test deliberately delays delivery to the UI.
  holdChoice=true;await press('#bcSaga [data-i="2"]');
  await page.waitForTimeout(150);assert.equal(waiting,true);
  assert.equal(await leave.isDisabled(),true);
  assert.ok(await page.locator('#bcSaga [data-i="2"]').isDisabled());
  assert.match(await page.locator('#bcSaga [role=status]').textContent(),/Waiting for reply/);
  const n=ops.length;
  if(!mobile){
   const hadRecap=await page.locator('#recap').count();
   await page.keyboard.press('Escape');await page.keyboard.press('3');
   assert.equal(await page.locator('#recap').count(),hadRecap);
  }else {
   for(const target of [leave,page.locator('#bcSaga [data-i="2"]')]){await target.scrollIntoViewIfNeeded();const b=await target.boundingBox();await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);}
  }
  assert.equal(await page.locator('#bcSaga').count(),1);assert.equal(ops.length,n,'no close requested while the choice is in flight');
  await shot('pending');releaseReply();
  await page.waitForFunction(()=>document.querySelector('#bcSaga .say')?.textContent.includes('Crimson Veil'));
  assert.equal(await leave.isEnabled(),true);await shot('next-node');
  await leaveNow(false);await undock();await dock();
  await press('#bcSaga [data-i="1"]');await waitView('m2_ore','ashfall');await undock();
  assert.deepEqual(ops.map(x=>x.op),['jump','dock','close','undock','dock','choose','close','undock','dock','choose','undock']);
  assert.equal((await view()).credits,1200);
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__dialogueRejections),[]);
  assert.ok(ops.every(x=>x.ok&&x.status===200),JSON.stringify(ops));
  await press('#bcSpRet');await page.waitForFunction(()=>window.__citySpace.gof.stats().resident===null&&window.__citySpace.state().stage==='parked',null,{timeout:120000});
  console.log('PASS actual dialogue leave, delayed choice ordering, redock/progress and return',JSON.stringify({mobile,landscape,bounds,ops,errors}));
 }
}finally{releaseReply?.();await browser.close();gof.flush();rmSync(dir,{recursive:true,force:true});}
