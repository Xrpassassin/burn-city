// Actual city ground-level Talk prompt. Native jump clears the contextual
// invitation, landing restores it and one real USE opens the same citizen.
// Test-only positioning follows the existing in-city walk-up fixture.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const origin=new URL(process.argv[2]).origin,view=process.argv[3]||'phone',baseline=process.env.NPC_CHAT_WALKUP_BASELINE==='1';
const out=process.env.NPC_CHAT_INPUT_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(process.env.DRY_RUN==='true'&&out&&['desktop','phone'].includes(view));
mkdirSync(out,{recursive:true});
const touch=view==='phone',viewport=touch?{width:390,height:844}:{width:960,height:640};
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(u=>u.origin!==origin.replace(/^http/,'ws'),s=>s.close());
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),errors=[],requests=[],report={view,baseline,errors,requests};
p.on('pageerror',e=>errors.push(e.message));
p.on('request',r=>{const path=new URL(r.url()).pathname;if(path==='/api/npcs/chat'||path.startsWith('/assets/npc-voices/'))requests.push(path)});
const cdp=touch?await ctx.newCDPSession(p):null;
const shot=name=>p.screenshot({path:join(out,name+'.png'),timeout:90000});
async function button(selector){
 return p.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(x,y))}});
}
try{
 const q=new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85',citysrv:origin});
 await p.goto(origin+'/?'+q,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__cityCitizens?.ready&&window.__ready&&window.__npcLife?.shared()?.mode==='shared'&&document.querySelector('#loader.done')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 // Dex follows the existing north-plaza lane from z54 to z57.5. Select a
 // clear approach that remains in horizontal range along that whole lane.
 const approach=await p.evaluate(()=>{
  const city=window.__city,all=window.__npcChat.candidates(),a=all.find(o=>o.id==='dex');
  if(!a)return null;
  for(const x of [5,3,4.8,3.2]){
   const z=55.75,q={x,z};
   if(city.isCitySurfaceWet(x,z)||city.colliders.some(v=>v.h>.05&&Math.hypot(v.x-x,v.z-z)<v.r+.5)||all.some(v=>v.id!=='dex'&&Math.hypot(v.x-x,v.z-z)<1.8))continue;
   if(window.__walkTo(x,z,a))return q;
  }
  return null;
 });
 assert.ok(approach,'existing real clear plaza approach');report.approach=approach;
 await p.waitForFunction(()=>{const c=window.__city,a=window.__npcChat.candidates().find(o=>o.id==='dex');return c.P.onGround&&c.P.near?.label==='Talk to Dex'&&a?.agent?.slot?.root.visible&&Math.hypot(c.P.pos.x-a.x,c.P.pos.z-a.z)<1.6;},null,{timeout:60000});
 // Capture the actual rendered prompt each animation frame; polling from
 // Node can miss a short jump on a slower or faster renderer.
 await p.evaluate(()=>{
  window.__npcWalkupFrames=[];window.__npcWalkupActions=[];
  for(const type of ['keydown','keyup','touchstart','touchend'])addEventListener(type,e=>{
   if(e.code==='Space'||e.code==='KeyE'||e.target?.id==='tJump'||e.target?.id==='tUse')window.__npcWalkupActions.push({type,id:e.target?.id,code:e.code,trusted:e.isTrusted,ground:window.__city.P.onGround});
  },{capture:true,passive:true});
  const frame=()=>{
   const c=window.__city,a=window.__npcChat.candidates().find(o=>o.id==='dex'),pos=c.P.pos,el=document.getElementById('prompt');
   if(a&&window.__npcWalkupFrames.length<360)window.__npcWalkupFrames.push({ground:c.P.onGround,dy:pos.y-a.y,d:Math.hypot(pos.x-a.x,pos.z-a.z),visible:!!a.agent?.slot?.root.visible,near:c.P.near?.label||'',prompt:getComputedStyle(el).display==='none'?'':el.textContent,chat:!!window.__npcChatOpen});
   requestAnimationFrame(frame);
  };requestAnimationFrame(frame);
 });
 await shot('ground-before');
 if(touch){
  const b=await button('#tJump');assert.ok(b.hit&&b.w>=44&&b.h>=44,'real unobscured jump button');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x,y:b.y,id:1}]});
 }else await p.keyboard.down('Space');
 await p.waitForFunction(()=>!window.__city.P.onGround&&window.__city.P.pos.y>.12,null,{timeout:10000});
 if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await p.keyboard.up('Space');
 await p.waitForFunction(()=>window.__npcWalkupFrames.some(f=>!f.ground&&Math.abs(f.dy)>.7&&f.d<2.2)&&window.__city.P.onGround,null,{timeout:30000});
 const frames=await p.evaluate(()=>window.__npcWalkupFrames.slice());report.frames=frames;
 const air=frames.filter(f=>!f.ground&&Math.abs(f.dy)>.7&&f.d<2.2&&f.visible);
 assert.ok(air.length>0,'actual airborne rendered citizen remains within horizontal reach');
 const prompts=air.filter(f=>f.near==='Talk to Dex'||f.prompt.includes('Talk to Dex'));
 if(baseline)assert.ok(prompts.length>0,'old walk-up prompt remains visible through an actual jump');
 else assert.deepEqual(prompts,[],'no false airborne Talk prompt');
 assert.ok(!frames.some(f=>f.chat));
 await p.waitForFunction(()=>window.__city.P.onGround&&window.__city.P.near?.label==='Talk to Dex'&&window.__npcChat.candidates().find(o=>o.id==='dex')?.agent?.slot?.root.visible,null,{timeout:60000});
 await shot('ground-restored');
 if(touch){
  const b=await button('#tUse');assert.ok(b.hit&&b.w>=44&&b.h>=44,'real unobscured Use button');
  await p.touchscreen.tap(b.x,b.y);
 }else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>window.__npcChatOpen&&window.__npcChat.state.npc==='dex',null,{timeout:15000});
 await shot('ground-chat');
 assert.equal((await p.locator('#npcChat .npcc-who b').textContent()).trim(),'Dex');
 report.action=await p.evaluate(()=>window.__npcWalkupActions);
 assert.ok(report.action.some(e=>e.trusted&&(touch?e.id==='tJump'&&e.type==='touchstart':e.code==='Space'&&e.type==='keydown')));
 assert.ok(report.action.some(e=>e.trusted&&(touch?e.id==='tUse'&&e.type==='touchstart':e.code==='KeyE'&&e.type==='keydown')&&e.ground),'grounded native USE');
 assert.ok(!await p.evaluate(()=>window.__cityWanted?.active));assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log(JSON.stringify({view,baseline,air:air.length,badPrompts:prompts.length,groundRestored:true,opened:'dex',action:report.action,errors,requests}));
}catch(e){report.failure=e.stack;await shot('failure').catch(()=>{});throw e;}
finally{writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}).catch(()=>{});await browser.close();}
