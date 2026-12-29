// Local-only native UI audit through the actual BURN City Settings > Help entry.
// The isolated NPC history uses explicitly simulated observations, not public
// histories or real players. It exercises the unchanged server report endpoint.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createNpcWorld} from '../server/npc-world.mjs';
import {npcSuggestionMarkdown} from '../client/js/npc-suggestions.mjs';
const proof=path.resolve(process.argv[2]||'../npc-ideas-proof'),port=Number(process.argv[3]||8468),origin='http://127.0.0.1:'+port,baseline=process.argv.includes('--baseline');
assert.ok(port>1024);fs.mkdirSync(proof,{recursive:true});
const data=fs.mkdtempSync(path.join(proof,'data-')),wait=150000,delay=ms=>new Promise(r=>setTimeout(r,ms));
const env={...process.env,DATA_DIR:data,PORT:String(port),DRY_RUN:'true',BURN_JOB_IN_SERVER:'false',XRPL_WSS:'ws://127.0.0.1:1',NODE_ENV:'test',ECO_NO_WS:'1',NPC_CHAT:'0',NPC_SHARED_MEMORY:'1',MARKET_HOLOGRAM:'0',BURN_UNIVERSE_PILOT:'1',CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1'};
delete env.FLY_APP_NAME;for(const k of ['TREASURY_SEED','XAMAN_API_KEY','XAMAN_API_SECRET','XUMM_API_KEY','XUMM_API_SECRET','NPC_FEEDBACK_READ_TOKEN','NPC_ARCADE_FEEDBACK_FIXTURE'])delete env[k];
const out=fs.openSync(path.join(proof,'server.log'),'w');
const server=spawn(process.execPath,['scripts/city-preview-server.cjs'],{env,stdio:['ignore',out,out]});fs.closeSync(out);
let browser,seeded=false;
const observations=[];
async function health(){for(let i=0;i<120;i++){try{if((await fetch(origin+'/health')).ok&&(await fetch(origin+'/api/npcs/suggestions')).ok)return;}catch{}if(server.exitCode!==null)throw Error('fixture exited');await delay(250);}throw Error('health timeout');}
function seed(){
 assert.equal(seeded,false);seeded=true;
 let at=Date.now()-3*60000;
 const w=createNpcWorld({filename:path.join(data,'npc-world.db'),clock:()=>at});
 for(const [npc,kind,place] of [['skye','blocked','shop:arcade'],['maya','danger','shop:coffee']]){
  for(let i=0;i<2;i++){assert.equal(w.verified({key:'test:npc-ideas:'+npc+i,npc,kind,place}).status,'confirmed');at+=500;}
 }
 const report=w.feedback();assert.equal(report.suggestions.length,2);w.close();
}
async function open(name,width,height,touch){
 const c=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:true,permissions:['clipboard-read','clipboard-write']});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 const v={name,c,p:await c.newPage(),touch,api:[],writes:[],errors:[],offline:false,welcomes:[]};observations.push(v);
 await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname==='/api/npcs/suggestions'){
  if(v.offline)return r.abort();
  if(v.holdNext){
   v.holdNext=false;const actual=await r.fetch();
   let resume;const pending=new Promise(resolve=>{resume=resolve;});
   v.held={release:resume,payload:await actual.json()};await pending;return r.fulfill({response:actual});
  }
 }return r.continue();});
 const p=v.p;
 p.on('pageerror',e=>v.errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))v.errors.push(m.text());});
 p.on('request',r=>{const u=new URL(r.url());if(u.origin===origin&&/^\/api\/npcs\//.test(u.pathname)&&r.method()!=='GET')v.writes.push([u.pathname,r.method()]);});
 p.on('response',async r=>{if(new URL(r.url()).pathname==='/api/npcs/suggestions'&&r.ok())v.api.push(await r.json());});
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')v.welcomes.push({id:m.id,room:m.room});}catch(e){v.errors.push(String(e));}});});
 const boot=Date.now();
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-37,0,89',q:'low',aion:'2',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,weather:'clear'}),{waitUntil:'domcontentloaded',timeout:wait});
 await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__npcLife?.shared().mode==='shared'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden'&&window.__cityNet?.ws?.readyState===1,null,{timeout:wait});
 console.log('boot',name,Date.now()-boot,JSON.stringify(v.welcomes));
 return v;
}
const press=(v,loc)=>v.touch?loc.tap({timeout:wait}):loc.click({timeout:wait}), panel=v=>v.p.locator('#npcSuggestions');
async function desk(v){
 await press(v,v.p.getByRole('button',{name:'Settings',exact:true}));await press(v,v.p.getByRole('tab',{name:'Help',exact:true}));await press(v,v.p.locator('#npcSuggestionsOpen'));await panel(v).waitFor();
}
async function report(v,expected,refresh=false){
 const p=v.p,d=panel(v),min=refresh?v.api.length+1:1;if(refresh)await press(v,d.getByRole('button',{name:'Refresh',exact:true}));
 await p.waitForFunction(({expected,baseline})=>{
  const d=document.querySelector('#npcSuggestions');return d?.open&&
   (baseline?d.querySelector('p')?.textContent.startsWith(expected+' suggestions'):d.dataset.reportState===(expected?'ready':'empty')&&d.querySelectorAll('.ni-card').length===expected)&&
   ![...d.querySelectorAll('button')].find(b=>b.textContent==='Download JSON')?.disabled;
 },{expected,baseline},{timeout:wait});
 for(let i=0;i<100&&(v.api.length<min||v.api.at(-1)?.suggestions.length!==expected);i++)await delay(20);
 assert.ok(v.api.length>=min);const r=v.api.at(-1);assert.equal(r?.suggestions.length,expected);assert.equal(r.schema,'burn-city-npc-suggestions/1');assert.match(r.scope,/Shared server NPC history/);
 const markdown=npcSuggestionMarkdown(r);
 if(baseline)assert.equal(await d.getByRole('textbox',{name:'NPC suggestions for your coding assistant'}).inputValue(),markdown);
 else {
  assert.equal(await d.locator('.ni-scope').textContent(),r.scope);
  for(const item of r.suggestions){
   const card=d.locator('.ni-card').filter({hasText:item.request});assert.equal(await card.count(),1);assert.ok((await card.textContent()).includes(item.npc.name));assert.ok((await card.textContent()).includes(item.reason));assert.equal(await card.locator('details').evaluate(e=>e.open),false);
  }
 }
 const g=await d.evaluate(d=>{const r=d.getBoundingClientRect();const controls=[...d.querySelectorAll('button')].map(b=>{const x=b.getBoundingClientRect();return {text:b.textContent,h:x.height,x:x.x,y:x.y,w:x.width,b:x.bottom,r:x.right};});const main=d.querySelector('.ni-main');return{viewport:[innerWidth,innerHeight],bounds:[r.left,r.top,r.right,r.bottom],controls,documentScroll:document.documentElement.scrollWidth>innerWidth,main:main&&{height:main.clientHeight,scroll:main.scrollHeight,width:main.clientWidth,scrollWidth:main.scrollWidth}}});
 console.log('layout',v.name,JSON.stringify(g));
 if(!baseline){
  assert.equal(g.documentScroll,false);assert.ok(g.bounds[0]>=-1&&g.bounds[1]>=-1&&g.bounds[2]<=g.viewport[0]+1&&g.bounds[3]<=g.viewport[1]+1);assert.ok(g.controls.every(b=>b.h>=44&&b.x>=g.bounds[0]&&b.r<=g.bounds[2]+1&&b.y>=g.bounds[1]&&b.b<=g.bounds[3]+1));assert.ok(g.main.height>=70);assert.equal(g.main.scrollWidth,g.main.width);
  for(let i=0;i<g.controls.length;i++)for(let j=i+1;j<g.controls.length;j++){let a=g.controls[i],b=g.controls[j];assert.ok(Math.min(a.r,b.r)<=Math.max(a.x,b.x)||Math.min(a.b,b.b)<=Math.max(a.y,b.y),'action controls must not overlap');}
 }
 return {r,markdown,g};
}
async function download(v,button,filename){
 const d=await Promise.all([v.p.waitForEvent('download'),press(v,panel(v).getByRole('button',{name:button,exact:true}))]).then(r=>r[0]);const file=path.join(proof,v.name+'-'+filename);await d.saveAs(file);return fs.readFileSync(file,'utf8');
}
try{
 await health();browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows']});
 for(const [name,w,h,touch] of [['portrait',390,844,true],['landscape',568,320,true],['desktop',960,640,false]]){
  const v=await open(name,w,h,touch);await desk(v);
  let refresh=false;if(!seeded){await report(v,0);if(!baseline)await v.p.screenshot({path:path.join(proof,name+'-empty.png')});seed();refresh=true;}
  const {r,markdown}=await report(v,2,refresh);await v.p.screenshot({path:path.join(proof,name+'-report.png')});
  if(!baseline){
   if(name==='landscape'){
    // Real touchscreen drag scrolls only the report, not the game document.
    const box=await panel(v).locator('.ni-main').boundingBox();assert.ok(box&&box.height>70);
    const cdp=await v.c.newCDPSession(v.p),x=box.x+box.width-22,from=box.y+box.height-18,to=box.y+20;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:from}]});
    for(let i=1;i<=8;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:from+(to-from)*i/8}]});await delay(35);}
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
    await v.p.waitForFunction(()=>document.querySelector('#npcSuggestions .ni-main').scrollTop>8,null,{timeout:5000});
    assert.equal(await v.p.evaluate(()=>document.scrollingElement.scrollTop),0);
    await v.p.screenshot({path:path.join(proof,name+'-scrolled.png')});
   }
   // Text-only hostile payload probe on a detached DOM, never the actual API.
   const escaped=await v.p.evaluate(async()=>{
    const {renderNpcSuggestionCards}=await import('/js/npc-suggestions-ui.mjs');
    const container=document.createElement('div'),marker='<img src=x onerror=alert(1)>';
    renderNpcSuggestionCards(container,[{npc:{id:marker,name:marker,role:marker},category:marker,place:marker,request:marker,reason:marker,evidence:[{kind:marker,place:marker,at:Date.now(),replay:marker}],suggestedFiles:[marker],acceptanceChecks:[marker],status:marker}]);
    return{literal:container.textContent.includes(marker),markup:container.querySelector('img,script,iframe,a')!==null,links:container.querySelector('[onclick],[onerror]')!==null};
   });assert.deepEqual(escaped,{literal:true,markup:false,links:false});
   const raw=panel(v).locator('.ni-raw');await press(v,raw.locator('summary'));assert.equal(await raw.locator('textarea').inputValue(),markdown);await press(v,raw.locator('summary'));
   const first=panel(v).locator('.ni-card').first();await press(v,first.locator('summary'));assert.equal(await first.locator('details').evaluate(e=>e.open),true);
   assert.ok((await first.textContent()).includes(r.suggestions[0].evidence[0].kind));await press(v,first.locator('summary'));
   assert.equal(await download(v,'Download Markdown','report.md'),markdown);assert.deepEqual(JSON.parse(await download(v,'Download JSON','report.json')),r);
   await press(v,panel(v).getByRole('button',{name:'Copy for coding AI',exact:true}));assert.equal(await v.p.evaluate(()=>navigator.clipboard.readText()),markdown);
   v.offline=true;await press(v,panel(v).getByRole('button',{name:'Refresh',exact:true}));await v.p.waitForFunction(()=>document.querySelector('#npcSuggestions')?.dataset.reportState==='offline');
   assert.equal(await panel(v).locator('.ni-card').count(),0);assert.equal(await panel(v).getByRole('button',{name:'Download JSON',exact:true}).isEnabled(),false);
   if(name==='portrait')await v.p.screenshot({path:path.join(proof,name+'-offline.png')});
   v.offline=false;await report(v,2,true);
   if(name==='portrait'){
    // Hold a real server response; a newer refresh completes first. Releasing
    // the older response must not replace the currently exportable report.
    v.holdNext=true;await press(v,panel(v).getByRole('button',{name:'Refresh',exact:true}));
    for(let i=0;i<100&&!v.held;i++)await delay(20);
    assert.ok(v.held);const newer=await report(v,2,true);assert.notEqual(newer.r.generatedAt,v.held.payload.generatedAt);
    const count=v.api.length;v.held.release();for(let i=0;i<100&&v.api.length===count;i++)await delay(20);
    assert.ok(v.api.length>count);assert.equal(v.api.at(-1).generatedAt,v.held.payload.generatedAt);
    const current=panel(v).locator('.ni-raw');await press(v,current.locator('summary'));assert.equal(await current.locator('textarea').inputValue(),newer.markdown);await press(v,current.locator('summary'));
   }
  }
  await press(v,panel(v).getByRole('button',{name:'Close',exact:true}));assert.equal(await panel(v).evaluate(d=>d.open),false);if(!baseline)await v.p.waitForFunction(()=>['npcSuggestionsOpen','bcMenuGear'].includes(document.activeElement?.id),null,{timeout:10000});
  assert.equal(await v.p.evaluate(()=>__city.getMode()),'explore');assert.deepEqual(v.errors,[]);assert.deepEqual(v.writes,[]);
  await v.c.close();
 }
 fs.writeFileSync(path.join(proof,'observations.json'),JSON.stringify(observations.map(v=>({name:v.name,api:v.api,writes:v.writes,errors:v.errors,welcomes:v.welcomes})),null,2));
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.kill('SIGTERM');if(server.exitCode===null)await new Promise(r=>server.once('exit',r));}
