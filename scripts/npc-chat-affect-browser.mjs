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
const variants=[['desktop',960,640,false,false],['phone',390,844,true,false],['rollback',320,568,true,true]];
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
  if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');await sheet.waitFor({state:'visible'});assert.equal(await sheet.locator('.npcc-who b').textContent(),'Dex');
  if(!rollback)await p.waitForFunction(()=>{const l=document.querySelector('#npcChat .npcc-affect');return l&&!l.hidden&&l.textContent==='Mood: Frightened';},null,{timeout:10000});
  let state=await read();assert.equal(state.shared,true);assert.ok(state.visible);assert.equal(state.chat.npc,'dex');
  if(rollback){assert.equal(state.hidden,true);assert.equal(state.affect,undefined);}else{assert.equal(state.label,'Mood: Frightened');assert.equal(state.hidden,false);}
  if(name!=='rollback')assert.deepEqual(state.episodes,dex.state.episodes);
  console.log(name,'actual chat opened',JSON.stringify(state));await p.screenshot({path:resolve(process.env.AFFECT_CHAT_SHOTS||'/tmp',name+'-chat.png'),timeout:90000});
  if(name==='phone'){
   // Preserve draft during accepted memory revision; no conversation request.
   await sheet.locator('input').fill('Can I help?');
   for(let i=0;i<8;i++)assert.equal(db.verified({key:'affect-chat-help-'+i,npc:'dex',kind:'help',place:'spawn'}).status,'confirmed');
   const expected=(await hit()).npcs.find(r=>r.id==='dex').state.episodes;
   await p.waitForFunction(()=>{const l=document.querySelector('#npcChat .npcc-affect');return l&&!l.hidden&&l.textContent==='Mood: Content';},null,{timeout:75000});state=await read();assert.equal(state.affect.affect,'content');assert.deepEqual(state.episodes,expected);assert.equal(await sheet.locator('input').inputValue(),'Can I help?');
   console.log(name,'accepted real recovery while chat remains open',JSON.stringify(state));await p.screenshot({path:resolve(process.env.AFFECT_CHAT_SHOTS||'/tmp','phone-recovered-chat.png'),timeout:90000});
  }
  // Both normal and compact portrait controls remain actual hit targets.
  const controls=await sheet.evaluate(s=>[s.querySelector('.npcc-x'),s.querySelector('button[type=submit]'),s.querySelector('input')].map(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,hit:!!hit&&(hit===e||e.contains(hit))};}));
  assert.ok(controls.every(c=>c.w>=44&&c.h>=40&&c.hit),JSON.stringify(controls));assert.deepEqual(voiceOrChatRequests,[],'mood display never sends speech or conversation requests');
  await press(sheet.getByRole('button',{name:'Close chat'}));await sheet.waitFor({state:'hidden'});assert.equal(await sheet.locator('.npcc-affect').evaluate(l=>l.hidden&&l.textContent===''),true,'closing clears old actor mood');assert.deepEqual(errors,[]);
 }catch(e){console.log(name,'diagnostic',JSON.stringify({errors,state:await read().catch(()=>null)}));throw e;}finally{await c.close();}
}}finally{await browser.close();db.close();}
