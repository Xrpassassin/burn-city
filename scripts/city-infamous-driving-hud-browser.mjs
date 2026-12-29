// Native INFAMOUS HUD regression on the actual isolated city preview server.
// Usage: node scripts/city-infamous-driving-hud-browser.mjs http://127.0.0.1:8382 portrait
// Run each of desktop, portrait and landscape. Set INFAMOUS_HUD_PROOF_DIR for screenshots.
// A bounded, initial passive-only fixture approach beside a real qualifying ambient car
// avoids making a long city walk a test dependency. All subsequent player actions
// are real keyboard/touch/gear UI inputs, with real room authority and no mock server.
import {chromium} from 'playwright';
import {writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildFightLayout } from '../client/js/city-layout-core.mjs';
const require=createRequire(import.meta.url),{roadTest}=require('../server/city-carjack.js');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin, label='candidate', view=process.argv[3]||'desktop';
assert.equal(new URL(origin).hostname,'127.0.0.1','isolated local server only');
assert.ok(['desktop','portrait','landscape'].includes(view),'known viewport');
// The local preview's committed map is the same authoritative source used by
// the room's road guard. Some client-only road extensions are not in it.
const status=await fetch(origin+'/api/eco').then(r=>r.json());
assert.equal(status.fixture,'committed-city-snapshot');
assert.equal(status.ok,true);
const served=await fetch(origin+'/data.js').then(r=>{assert.ok(r.ok);return r.text();});
const layout=buildFightLayout(JSON.parse(served.slice(served.indexOf('{'),served.lastIndexOf('}')+1)));
assert.ok(layout.streets.length>0,'committed authority streets');
const mappedRoad=roadTest(layout);
const mobile=view!=='desktop', viewport=mobile?(view==='portrait'?{width:390,height:844}:{width:568,height:320}):{width:960,height:640};
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser=await chromium.launch({...(executablePath?{executablePath}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const screenshotDir=process.env.INFAMOUS_HUD_PROOF_DIR;
const dir=screenshotDir?join(screenshotDir,view):await mkdtemp(join(tmpdir(),'infamous-driving-hud-'));
await mkdir(dir,{recursive:true});
const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),ev=[],err=[],report={label,view,viewport,ev,err};
p.on('pageerror',e=>err.push(e.message));p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload); if(m.t==='cj'||m.t==='wanted')ev.push(['recv',m]);}catch{}});ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cj')ev.push(['send',m]);else if(m.t==='p'){report.latestPose={x:m.x,y:m.y,z:m.z,md:m.md,at:Date.now()}};}catch{}})});
const scan=()=>p.evaluate(()=>{const c=window.__city, a=window.__carjack,b=document.querySelector('#carjackBtn');const box=b?.getBoundingClientRect();return{state:a?.state(),near:a?.nearest(),pos:c.P.pos.toArray(),onGround:c.P.onGround,active:window.__traffic?.loaners?.active,car:window.__traffic?.loaners?.activeCar?.publicId,menu:window.__bcMenu?.isOpen(),paused:window.__cityPaused,travel:window.__exploreLock?.(),btn:b?{hidden:b.hidden,disabled:b.disabled,display:getComputedStyle(b).display,txt:b.textContent,x:box.x,y:box.y,w:box.width,h:box.height}:null,wanted:window.__cityWanted?.active};});
const capture=async(name)=>{report[name]=await scan();if(screenshotDir)await p.screenshot({path:dir+'/'+name+'.png',timeout:90000});console.log(name,JSON.stringify(report[name]));};
const tap=async(selector)=>{const b=p.locator(selector);if(mobile)await b.tap({timeout:20000});else await b.click({timeout:20000});};
// A moving-world action is time-sensitive. Locator.tap waits for several
// stable frames and can outlive a real traffic target. Read its live centre,
// demand an unobstructed 44px hit target, then dispatch trusted native touch
// immediately (no force, synthetic DOM input, mocked network, or retry after input).
const nativeHit=selector=>p.evaluate(selector=>{
 const b=document.querySelector(selector),r=b?.getBoundingClientRect(),near=window.__carjack?.nearest();
 if(!b||b.hidden||b.disabled||!r||getComputedStyle(b).display==='none'||getComputedStyle(b).visibility!=='visible')return null;
 const x=r.x+r.width/2,y=r.y+r.height/2;
 return {x,y,w:r.width,h:r.height,hit:b.contains(document.elementFromPoint(x,y)),near,pos:window.__city.P.pos.toArray()};
},selector);
const checkHit=(pt,selector)=>{
 assert.ok(pt&&pt.w>=44&&pt.h>=44&&pt.hit,selector+' is a visible unobstructed touch target');
 return pt;
};
const touchNow=async selector=>{const pt=checkHit(await nativeHit(selector),selector);await p.touchscreen.tap(pt.x,pt.y);};
// A genuinely stopped traffic car must stay eligible across a normal native
// input round trip. A single v=0 sample may occur as a signal changes or a
// queue advances. Read the existing signal planner and actual traffic state;
// never hold, freeze, retime, spawn, or move an ambient car in the fixture.
async function installNaturalStopProbe(){
 await p.waitForFunction(v=>window.__cityWanted?.layoutV===v,layout.v,{timeout:15000});
 await p.evaluate(async streets=>{
   const K=await import('/js/carjack-core.mjs'),TC=await import('/js/traffic-core.mjs');
   const c=window.__city;
   window.__hudNaturalStop=(id,minRed=4)=>{
     const S=window.__traffic.sim(),a=S.cars.find(a=>a.i===id),l=a?.lane,n=a?.next,J=n?.J>=0?S.G.juncs[n.J]:null;
     if(!a?.on||a.v>.2||a.wait<.1||l?.kind!=='road'||a.commit||a.lc||a.jackHeld||n?.kind!=='conn'||n.in!==l||n.move==='R'||!J?.signal)return null;
     const plan=S.holdPlan(a);if(!plan)return null;
     const mappedDistance=Math.min(...streets.map(s=>TC.distToStreet(s,+plan.x.toFixed(2),+plan.z.toFixed(2))));
     // Keep a small margin within the unchanged server's <6m road predicate.
     if(!(mappedDistance<5.75))return null;
     const now=performance.now()/1000;
     const red=t=>{const state=TC.signalState(J.off,t,n.grp);return n.move==='L'?state.left==='r':state.thru==='r';};
     let remaining=0;while(remaining<=24&&red(now+remaining))remaining+=.1;
     if(remaining-.1<minRed)return null;
     const d=K.doorPoint(a);
     if(c.groundAt(d.x,d.z,.45)>=.3||Math.hypot(d.x,d.z)>=300||c.colliders.some(o=>o.h>.05&&Math.hypot(d.x-o.x,d.z-o.z)<o.r+.45))return null;
     return {id:a.i,x:a.x,z:a.z,v:a.v,wait:a.wait,door:d,type:a.type,lane:l.id,junction:J.id,move:n.move,remaining:remaining-.1,mappedDistance,plan:{x:+plan.x.toFixed(2),z:+plan.z.toFixed(2)}};
   };
   window.__hudPlaceStopped=()=>{
     if(window.__cityWanted.active||window.__traffic.loaners.active)throw Error('passive fixture only');
     const S=window.__traffic.sim(),valid=S.cars.map(a=>window.__hudNaturalStop(a.i,9)).filter(Boolean).sort((a,b)=>b.remaining-a.remaining||b.wait-a.wait);
     if(!valid.length)return null;
     const car=valid[0],d=car.door,p=c.P.pos;
     // Existing passive fixture relocation only; no simulated car or server
     // state edits. The actual ordinary presence update is still required.
     p.set(d.x,0,d.z);c.P.vel.set(0,0,0);c.avatar.position.copy(p);c.input.yp.yaw=Math.atan2(d.x-car.x,d.z-car.z);c.input.yp.pitch=.05;c.C.position.set(d.x,3,d.z);
     return {count:valid.length,car,door:d};
   };
 },layout.streets);
}
async function initialJack(){
 report.approaches=[];
 await installNaturalStopProbe();
 const deadline=Date.now()+120000;
 // Only before any Jack input: select another natural stop if the current
 // target departs. Require advancing genuine stop time across observations,
 // fresh ordinary presence and unobstructed hit target before trusted input.
 for(let i=0;i<4&&Date.now()<deadline;i++){
   const h=await p.waitForFunction(()=>window.__hudPlaceStopped(),null,{timeout:Math.max(1000,deadline-Date.now()),polling:200});
   const fixture=await h.jsonValue();await h.dispose();
   report.approaches.push(fixture);
   const until=Math.min(deadline,Date.now()+6000);
   let previous=null;
   while(Date.now()<until){
     const pt=await p.evaluate(id=>{
       const b=document.querySelector('#carjackBtn'),r=b?.getBoundingClientRect(),near=window.__carjack?.nearest(),stop=window.__hudNaturalStop(id,5);
       if(!stop||near?.kind!=='traffic'||near.id!==id||!b||b.hidden||b.disabled||!r||getComputedStyle(b).display==='none'||getComputedStyle(b).visibility!=='visible')return null;
       const x=r.x+r.width/2,y=r.y+r.height/2;
       return {x,y,w:r.width,h:r.height,hit:b.contains(document.elementFromPoint(x,y)),near,stop,pos:window.__city.P.pos.toArray()};
     },fixture.car.id),a=report.latestPose;
     if(pt&&pt.near.d<=.5&&pt.hit&&pt.w>=44&&pt.h>=44){
       if(previous&&pt.stop.lane===previous.stop.lane&&pt.stop.junction===previous.stop.junction&&pt.stop.wait>=previous.stop.wait+.049&&Math.hypot(pt.stop.x-previous.stop.x,pt.stop.z-previous.stop.z)<.10&&a?.md==='w'&&Math.hypot(a.x-pt.pos[0],a.z-pt.pos[2])<.35&&Date.now()-a.at<2000){
         report.fixture=fixture;report.near={prior:previous,native:pt,pose:a};
         if(mobile)await p.touchscreen.tap(pt.x,pt.y);else await p.keyboard.press('KeyJ');
         console.log('sustained natural red stop and immediate native input',JSON.stringify(report.near));
         return;
       }
       if(!previous||previous.stop.lane!==pt.stop.lane||previous.stop.junction!==pt.stop.junction||Math.hypot(pt.stop.x-previous.stop.x,pt.stop.z-previous.stop.z)>=.10)previous=pt;
     }else previous=null;
     await p.waitForTimeout(80);
   }
 }
 assert.fail('fresh ordinary presence and sustained natural red-light stop never overlapped before input');
}
try{
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',carjacktest:'1',traffichour:'17.5',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__carjack?.state()?.enabled&&window.__traffic.stats().streetFleet==='ready'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000,polling:100});
 await p.waitForTimeout(11000);
 await p.evaluate(mobile=>{
   window.__hudJackInputs=[];
   addEventListener(mobile?'pointerdown':'keydown',e=>{
     if(mobile?!e.target.closest?.('#carjackBtn'):e.code!=='KeyJ')return;
     window.__hudJackInputs.push({trusted:e.isTrusted,kind:mobile?e.pointerType:e.code,near:window.__carjack.nearest(),stop:window.__hudNaturalStop?.(window.__carjack.nearest()?.id,1),target:e.target?.tagName});
   },{capture:true});
 },mobile);
 // Start street crime on an actual NPC traffic car. No expensive screenshot
 // or stable-frame locator wait can stall the narrow live approach window.
 await initialJack();
 await p.waitForFunction(()=>window.__carjack.state().stats.jacks>=1,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>window.__traffic.loaners?.activeCar?.jack,null,{timeout:20000,polling:100});
 const controls=()=>p.evaluate(()=>{
   const panel=document.querySelector('.bc-wanted-panel'),list=[...panel.querySelectorAll('button')];
   const visible=e=>!e.hidden&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible';
   const detail=e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{name:e.textContent,disabled:e.disabled,rect:[r.x,r.y,r.width,r.height],hit:!!hit&&e.contains(hit)}};
   const r=panel.getBoundingClientRect();
   return {active:window.__cityWanted.active,driving:window.__traffic.loaners.active,chosen:window.__cityWanted.gearState().equipped,status:panel.querySelector('.bc-wanted-status').textContent,buttons:list.filter(visible).map(detail),panel:[r.x,r.y,r.width,r.height],aim:window.__cityWanted.combat.manualAds,vitals:[...panel.querySelectorAll('progress')].map(e=>[e.getAttribute('aria-label'),e.value,visible(e)]),use:(()=>{const e=document.querySelector('#tUse');return e?detail(e):null})()};
 });
 const shot=async name=>{report[name]=await controls();if(screenshotDir)await p.screenshot({path:dir+'/'+name+'.png',timeout:90000});console.log(name,JSON.stringify(report[name]));};
 await p.waitForFunction(()=>document.querySelector('.bc-wanted-panel').dataset.driving==='true',null,{timeout:15000});
 await shot('firstDrive');
 report.firstInput=await p.evaluate(()=>window.__hudJackInputs[0]);
 report.firstReceipt=ev.find(([d,m])=>d==='recv'&&m.t==='cj'&&m.op==='granted')?.[1];
 report.firstGrant=ev.find(([d,m])=>d==='recv'&&m.t==='cj'&&m.op==='jack'&&m.id===report.firstReceipt?.id)?.[1];
 const firstRequest=ev.filter(([d,m])=>d==='send'&&m.op==='jack');
 assert.ok(report.firstInput?.trusted&&report.firstInput.kind===(mobile?'touch':'KeyJ')&&report.firstInput.near?.kind==='traffic');
 assert.equal(report.firstInput.near.id,report.fixture.car.id,'initial native action reaches the real chosen traffic car');
 assert.ok(report.firstInput.stop?.id===report.fixture.car.id&&report.firstInput.stop.remaining>=1&&report.firstInput.stop.v<=.2,'same naturally stopped target remains red at genuine native input');
 assert.equal(firstRequest.length,1,'one real initial request, no input retry');
 assert.ok(mappedRoad(firstRequest[0][1]),'actual reported stop is accepted by the unchanged committed road predicate');
 assert.ok(report.firstInput.stop.mappedDistance<5.75,'genuine input is still on a supported mapped street');
 assert.equal(report.firstReceipt?.rq,firstRequest[0][1].rq,'matched authoritative grant for the real request');
 assert.ok(report.firstGrant?.id&&report.firstGrant.mode!=='empty','actual first theft of NPC traffic');
 if(mobile)await touchNow('#tUse');else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>!window.__traffic.loaners?.active&&!window.__carjack.state().exits,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>window.__cityWanted.active&&window.__carjack.nearest()?.kind==='parked'&&!document.querySelector('#carjackBtn').hidden,null,{timeout:20000,polling:100});
 // Actual gear wheel equip, wait for server receipt; no debug state mutation.
 await tap('.bc-wanted-gear');await tap('button:has-text("Pulse sidearm")');
 await p.waitForFunction(()=>window.__cityWanted.gearState().equipped==='city-pulse'&&!document.querySelector('.bc-wanted-aim')?.hidden,null,{timeout:20000,polling:100});
 await shot('armedFoot');
 await p.waitForFunction(()=>window.__carjack.nearest()?.kind==='parked'&&!document.querySelector('#carjackBtn').hidden&&!document.querySelector('dialog[open]'),null,{timeout:20000});
 // Re-enter the actual previously claimed now parked car with normal Jack.
 if(mobile)await touchNow('#carjackBtn');else await p.keyboard.press('KeyJ');
 await p.waitForFunction(()=>window.__traffic.loaners?.activeCar?.jack,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>document.querySelector('.bc-wanted-panel').dataset.driving==='true',null,{timeout:15000});
 await shot('armedDrive');
 if(mobile)await touchNow('#tUse');else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>!window.__traffic.loaners?.active&&!window.__carjack.state().exits,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>document.querySelector('.bc-wanted-panel').dataset.driving==='false'&&!document.querySelector('.bc-wanted-aim').hidden,null,{timeout:15000});
 await shot('returnedFoot');
 assert.ok(report.firstDrive.active && report.armedDrive.active && report.returnedFoot.active);
 assert.equal(report.armedDrive.chosen,report.armedFoot.chosen);assert.equal(report.returnedFoot.chosen,report.armedFoot.chosen);
 assert.equal(report.armedFoot.chosen,'city-pulse');
 for(const state of [report.armedFoot,report.returnedFoot]){
   for(const name of ['Gear','Fire','Aim','Iron','Reload','Stand down']){
     const b=state.buttons.find(b=>b.name===name);
     assert.ok(b?.hit,name+' restored as actual unobstructed foot control');
   }
 }
 {
   for(const a of [report.firstDrive,report.armedDrive]){
     assert.deepEqual(a.buttons.map(x=>x.name),['Stand down']);assert.ok(a.buttons[0].hit);if(mobile)assert.ok(a.buttons[0].rect[2]>=44&&a.buttons[0].rect[3]>=44);assert.ok(a.vitals.slice(0,2).every(x=>x[2]));assert.equal(a.aim,false);if(mobile)assert.ok(a.use.hit);
   }
   assert.ok(report.armedDrive.panel[3]<=report.armedFoot.panel[3]+1);
 }
 // The existing server releases an abandoned car when Wanted clears.
 // Third real parked re-entry tests the compact seated Stand down itself.
 {
   await p.waitForFunction(()=>window.__carjack.nearest()?.kind==='parked'&&!document.querySelector('#carjackBtn').hidden,null,{timeout:20000});
   if(mobile)await touchNow('#carjackBtn');else await p.keyboard.press('KeyJ');
   await p.waitForFunction(()=>window.__traffic.loaners?.activeCar?.jack&&document.querySelector('.bc-wanted-panel').dataset.driving==='true',null,{timeout:20000});
   await shot('beforeStandDown');assert.ok(report.beforeStandDown.buttons[0].hit);
 }
 await tap('.bc-wanted-drop');await p.waitForFunction(()=>!window.__cityWanted.active&&(document.querySelector('.bc-wanted-panel').dataset.active==='false'||document.querySelector('.bc-wanted-panel').hidden),null,{timeout:15000});
 await shot('passive');assert.equal(report.passive.active,false);assert.equal(err.length,0);
 report.jackInputs=await p.evaluate(()=>window.__hudJackInputs);
 const requests=ev.filter(([d,m])=>d==='send'&&m.op==='jack').map(([,m])=>m);
 const grants=ev.filter(([d,m])=>d==='recv'&&m.op==='granted').map(([,m])=>m);
 assert.equal(report.jackInputs.length,3);assert.ok(report.jackInputs.every(x=>x.trusted&&x.kind===(mobile?'touch':'KeyJ')));
 assert.ok(report.jackInputs.slice(1).every(x=>x.near?.kind==='parked'&&x.near.id===report.firstReceipt.id),'both real re-entries target the same parked car');
 assert.equal(requests.length,3);assert.equal(grants.length,3);
 assert.ok(requests.slice(1).every(x=>x.id===report.firstReceipt.id));
 assert.ok(requests.every(x=>grants.some(g=>g.rq===x.rq&&g.id===report.firstReceipt.id)),'each native action has its own matched server grant');
 assert.ok(!ev.some(([d,m])=>d==='recv'&&m.op==='denied'),'no denied request hidden by fixture retries');
 assert.ok(ev.some(([a,x])=>a==='recv'&&x.t==='wanted'&&x.why==='leave'&&x.active===false),'real server leave receipt');
 assert.ok(!report.passive.buttons.some(b=>['Gear','Fire','Aim','Reload','Stand down'].includes(b.name)),'passive controls clear');
}catch(e){report.error=e.stack;console.error(e);try{await capture('failure')}catch{}}
finally{await writeFile(dir+'/report.json',JSON.stringify(report,null,2));await browser.close();}
if(report.error)process.exitCode=1;
