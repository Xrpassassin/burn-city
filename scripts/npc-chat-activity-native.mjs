import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const origin=new URL(process.argv[2]).origin, view=process.argv[3]||'desktop',baseline=process.env.NPC_ACTIVITY_BASELINE==='1',shots=process.env.NPC_ACTIVITY_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(shots&&process.env.DRY_RUN==='true');mkdirSync(shots,{recursive:true});
const touch=view!=='desktop',viewport=touch?{width:568,height:320}:{width:960,height:640};
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),errors=[],calls=[],rows=[],report={view,baseline,viewport,errors,calls,rows};
p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const path=new URL(r.url()).pathname;if(path==='/api/npcs/chat'||path.startsWith('/assets/npc-voices/'))calls.push(path);});
p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')==='city')ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),row=m.residents?.find(r=>r[0]==='dex');if(row&&rows.at(-1)?.[6]!==row[6]&&rows.length<100)rows.push(row)}catch{}})});
await ctx.addInitScript(()=>{window.__npcActivityInputs=[];for(const type of ['keydown','touchstart','click'])addEventListener(type,e=>{if(window.__npcActivityInputs.length<100)window.__npcActivityInputs.push({type,trusted:e.isTrusted,code:e.code,target:e.target?.id||e.target?.className});},{capture:true,passive:true});});
const read=()=>p.evaluate(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex'),r=window.__citySharedResidents?.find(r=>r[0]==='dex'),s=document.querySelector('#npcChat'),b=s?.querySelector('.npcc-who small'),btn=s?.querySelector('.npcc-x'),q=btn?.getBoundingClientRect(),input=s?.querySelector('input');return {row:r,revision:a?.sharedResidentRevision,authorityBound:a?.authorityBound,activity:a?.sharedLifeActivity,local:a?.lifeTarget?.activity||a?.entry?.activity||null,tag:a?.tag?.textContent,tagVisible:a?.tag?.style.display!=='none',rig:a?.slot?.root.visible,header:b?.textContent,title:b?.title,headerWidth:b?.getBoundingClientRect().width,open:!!window.__npcChatOpen,npc:window.__npcChat?.state.npc,draft:input?.value,close:q?{w:q.width,h:q.height,hit:btn.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2))}:null,near:window.__city.P.near?.label,wanted:window.__cityWanted?.active,overflow:document.documentElement.scrollWidth>innerWidth};});
const shot=name=>p.screenshot({path:join(shots,name+'.png'),timeout:90000});
try{
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',debug:'1',weather:'clear',tod:'.85',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__cityCitizens.agents.some(a=>a.named?.id==='dex'&&a.authorityBound&&!a.hidden&&a.sharedLifeActivity)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 // Existing passive local fixture positions player beside actual resident, not
 // fabricated actor position, row, activity, or conversation.
 const approach=await p.evaluate(()=>{const city=window.__city,all=window.__npcChat.candidates(),a=all.find(o=>o.id==='dex');if(!a)return null;
 for(const[dX,dZ]of[[3.2-a.x,55.75-a.z],[4.9-a.x,55.75-a.z],[1.55,0],[-1.55,0],[0,1.55],[0,-1.55]]){const x=a.x+dX,z=a.z+dZ;if(!city.isCitySurfaceWet(x,z)&&!city.colliders.some(v=>v.h>.05&&Math.hypot(v.x-x,v.z-z)<v.r+.5)&&!all.some(v=>v.id!==a.id&&Math.hypot(v.x-x,v.z-z)<1.5)&&window.__walkTo(x,z,a))return {x,z,npc:[a.x,a.z]};}return null;});
 assert.ok(approach,'real clear passive approach');report.approach=approach;
 await p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return window.__city.P.near?.label==='Talk to Dex'&&a?.slot?.root.visible&&a.tag?.style.display!=='none'&&a.sharedLifeActivity},null,{timeout:30000});
 report.before=await read();assert.ok(report.before.authorityBound&&report.before.rig&&report.before.tagVisible&&report.before.tag.includes(report.before.activity)&&report.before.wanted===false);await shot('before');
 await p.waitForFunction(()=>window.__city.P.near?.label==='Talk to Dex',null,{timeout:30000});
 if(touch){const use=p.locator('#tUse');await use.tap();}else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>window.__npcChatOpen&&window.__npcChat.state.npc==='dex');
 if(!baseline)await p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return a?.sharedLifeActivity&&document.querySelector('#npcChat .npcc-who small').textContent.includes(a.sharedLifeActivity)},null,{timeout:10000});
 report.open=await read();assert.ok(report.open.authorityBound&&report.open.rig&&report.open.activity&&report.open.open&&!report.open.wanted);
 if(baseline){assert.ok(!report.open.header.includes(report.open.activity),'confirmed shared activity absent from dialogue header');}
 else{assert.ok(report.open.header.includes(report.open.activity)&&report.open.title===report.open.header,'exact authoritative rendered activity in dialogue and title');}
 assert.ok(report.open.close.hit&&report.open.close.w>=44&&report.open.close.h>=44&&!report.open.overflow);await shot('open');
 if(!baseline){
  const inp=p.getByRole('textbox',{name:'Message'});if(touch)await inp.tap();else await inp.click();await p.keyboard.type('How is your day?');
  report.draft=await read();assert.equal(report.draft.draft,'How is your day?');
  // Actual routine clock, no time advance or injected shared receipt.
  await p.waitForFunction(first=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return window.__npcChatOpen&&a.authorityBound&&a.sharedLifeActivity&&a.sharedLifeActivity!==first&&document.querySelector('#npcChat .npcc-who small').textContent.includes(a.sharedLifeActivity)},report.open.activity,{timeout:45000,polling:100});
  report.changed=await read();assert.ok(report.changed.row[6]>report.open.row[6]&&report.changed.header.includes(report.changed.activity)&&report.changed.title===report.changed.header);assert.equal(report.changed.draft,'How is your day?');assert.ok(report.changed.close.hit&&!report.changed.overflow);await shot('changed');
 }
 const close=p.getByRole('button',{name:'Close chat'});if(touch)await close.tap();else await p.keyboard.press('Escape');
 await p.waitForFunction(()=>!window.__npcChatOpen);
 report.closed=await read();assert.ok(!report.closed.open&&!report.closed.wanted);assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);
 report.inputs=await p.evaluate(()=>window.__npcActivityInputs);assert.ok(report.inputs.some(e=>e.trusted&&(touch?e.type==='touchstart'&&e.target==='tUse':e.code==='KeyE')));console.log(JSON.stringify(report));
}catch(e){report.error=e.stack;report.failure=await read().catch(()=>null);console.error(e,JSON.stringify(report.failure));await shot('failure').catch(()=>{});process.exitCode=1;}
finally{report.inputs=await p.evaluate(()=>window.__npcActivityInputs).catch(()=>[]);writeFileSync(join(shots,'report.json'),JSON.stringify(report,null,2));await browser.close();}
