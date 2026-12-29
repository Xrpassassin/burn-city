// Run with the npc-chat-input-native dry-run fixture, provider off.
// The RLUSD inspection target stays in reach while talking to a nearby resident.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const origin=new URL(process.argv[2]).origin, view=process.argv[3]||'landscape';
const viewport={landscape:{width:568,height:320},phone:{width:390,height:844},desktop:{width:960,height:640}}[view];
const touch=view!=='desktop', shots=process.env.NPC_CHAT_INPUT_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(viewport && process.env.DRY_RUN==='true');
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 const errors=[], calls=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.routeWebSocket(u=>u.origin!==origin.replace('http:','ws:'),s=>s.close());
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/npcs/chat'||u.pathname.startsWith('/assets/npc-voices/')){
   calls.push(u.pathname);return r.abort();
  }
  return r.continue();
 });
 const shot=name=>shots&&page.screenshot({path:join(shots,name+'.png'),timeout:90000});
 const use=page.locator('#tUse'), sheet=page.locator('#npcChat'), info=page.locator('#info');
 const tap=(x,y)=>touch?page.touchscreen.tap(x,y):page.mouse.click(x,y);
 await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,162,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__npcLife?.shared()?.mode==='shared'&&
  getComputedStyle(document.querySelector('#loader')).visibility==='hidden'&&
  window.__city.P.near?.label==='Inspect RLUSD tower',null,{timeout:150000});
 await page.evaluate(()=>{
  window.useEvents=[];
  for(const type of ['touchstart','keydown'])addEventListener(type,e=>{
   if(e.target.id==='tUse'||e.code==='KeyE')useEvents.push([type,e.isTrusted,!!window.__npcChatOpen]);
  },true);
 });
 // Project an actual rendered resident. Only a normal tap on the canvas opens chat.
 async function open(){
  const target=await page.waitForFunction(touch=>{
   const c=window.__city;
   for(const a of window.__npcChat.candidates()){
    if(!a.agent?.slot?.root.visible)continue;
    const v=c.C.position.clone().set(a.x,a.y+.95,a.z).project(c.C);
    const x=(v.x+1)*innerWidth/2,y=(1-v.y)*innerHeight/2;
    if(Math.abs(v.z)<1&&document.elementFromPoint(x,y)===c.R.domElement&&
       window.__npcChat.pick(x,y,touch)?.id===a.id)return {x,y,id:a.id};
   }
  },touch);
  const {x,y,id}=await target.jsonValue();
  await tap(x,y);
  await page.waitForFunction(id=>window.__npcChatOpen&&window.__npcChat.state.npc===id,id);
  return id;
 }
 async function close(){
  if(touch)await sheet.locator('.npcc-x').tap();
  else await sheet.locator('.npcc-x').click();
  await sheet.waitFor({state:'hidden'});
 }
 await shot('world');
 const id=await open(), draft=sheet.locator('input');
 await draft.fill('Unsent draft');
 await draft.blur();
 await shot('open');
 const exposed=touch&&await use.evaluate(b=>{
  const r=b.getBoundingClientRect();
  for(let x=r.left+r.width/2;x<r.right-3;x+=2){
   const y=r.top+r.height/2;
   if(b.contains(document.elementFromPoint(x,y)))return {x,y};
  }
 });
 if(view==='landscape')assert.ok(exposed,'USE must really be exposed');
 if(exposed)await page.touchscreen.tap(exposed.x,exposed.y);
 if(!touch)await page.keyboard.press('KeyE');
 await shot('during');
 assert.equal(await info.isVisible(),false,'USE must not inspect a tower through dialogue');
 assert.equal(await draft.inputValue(),'Unsent draft');
 assert.deepEqual(await page.evaluate(()=>[window.__npcChatOpen,window.__npcChat.state.npc,window.__city.P.near?.label]),[true,id,'Inspect RLUSD tower']);
 await close();
 assert.equal(await open(),id);
 await close();
 if(touch)await use.tap();else await page.keyboard.press('KeyE');
 await info.waitFor({state:'visible'});
 assert.match(await info.innerText(),/RLUSD/);
 await shot('fresh');
 const events=await page.evaluate(()=>window.useEvents);
 const kind=touch?'touchstart':'keydown';
 assert.deepEqual(events,[...(!touch||exposed?[[kind,true,true]]:[]),[kind,true,false]]);
 assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);
 console.log(JSON.stringify({view,id,exposed,events,calls,errors,fresh:'Inspect RLUSD tower'}));
}finally{await browser.close()}
