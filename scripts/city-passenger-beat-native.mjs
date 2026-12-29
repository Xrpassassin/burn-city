// Dedicated native passenger-beat continuity proof; separate from the unchanged generic held-occupants regression.
// Usage: node scripts/city-passenger-beat-native.mjs http://127.0.0.1:8382 landscape candidate
// Set HELD_OCCUPANT_PROOF_DIR for screenshots. An actual passenger car is
// always required; camera-culled runner extras still retain exact identity.
// The browser-to-server boundary delays one otherwise unchanged actual Jack
// request by 1500 ms; every other message is forwarded without modification.
// All subsequent actions are genuine keyboard/touch UI controls. No mocked grant.
import {chromium} from 'playwright';
import {writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildFightLayout } from '../client/js/city-layout-core.mjs';
const require=createRequire(import.meta.url),{roadTest}=require('../server/city-carjack.js');
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin, label=process.argv[4]||'candidate', view=process.argv[3]||'desktop';
assert.equal(new URL(origin).hostname,'127.0.0.1','isolated local server only');
assert.ok(['desktop','portrait','landscape'].includes(view),'known viewport');
assert.ok(['baseline','candidate'].includes(label),'known experiment');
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
const screenshotDir=process.env.HELD_OCCUPANT_PROOF_DIR;
const dir=screenshotDir?join(screenshotDir,label+'-'+view):await mkdtemp(join(tmpdir(),'traffic-held-occupants-'));
await mkdir(dir,{recursive:true});
const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
const ev=[],err=[],report={label,view,viewport,ev,err}; let delayed=0, sentAt=0, forwardedAt=0;
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
// Bound a real local transport latency, forwarding every original message unchanged.
// The test never invents a grant, response, road, car or authority state.
await ctx.routeWebSocket(url=>url.origin===origin.replace(/^http/,'ws')&&url.searchParams.get('mode')==='city',socket=>{
 const server=socket.connectToServer();
 socket.onMessage(raw=>{
   let m;try{m=JSON.parse(raw.toString());}catch{}
   if(m?.t==='cj')ev.push(['send',m]);
   else if(m?.t==='p')report.latestPose={x:m.x,y:m.y,z:m.z,md:m.md,at:Date.now()};
   if(m?.t==='cj'&&m.op==='jack'&&!m.id&&delayed++===0){sentAt=Date.now();setTimeout(()=>{forwardedAt=Date.now();server.send(raw);},1500);}
   else server.send(raw);
 });
 server.onMessage(raw=>{try{const m=JSON.parse(raw.toString());if(m.t==='cj'||m.t==='wanted')ev.push(['recv',m]);}catch{}socket.send(raw);});
});
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage();
p.on('pageerror',e=>err.push(e.message));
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
 await p.evaluate(async ({streets,preferPassenger})=>{
   const K=await import('/js/carjack-core.mjs'),TC=await import('/js/traffic-core.mjs');
   const c=window.__city;
   const O=await import('/js/traffic-occupants-core.mjs'),TA=await import('/js/traffic-art.mjs');
   window.__heldOccupantsSample=id=>{
     const car=window.__traffic.sim().cars.find(a=>a.i===id),oc=window.__trafficOccupants;
     if(!car?.on||!car.occupants||!oc?.ready)return null;
     const style=TA.streetFleetStyle(car),seats=O.occupantSeats(car.occupants,style),yaw=Math.atan2(car.hx,car.hz);
     const hits=seats.map(seat=>{
       const x=car.x+seat.x*Math.cos(yaw)+seat.z*Math.sin(yaw),z=car.z-seat.x*Math.sin(yaw)+seat.z*Math.cos(yaw),y=.02+seat.y,need=seat.model%oc.models;
       const found=[];
       for(const mesh of oc.meshes||[])if(mesh.visible)for(let i=0;i<mesh.count;i++){
         const a=mesh.instanceMatrix.array,k=i*16,m=mesh.name==='traffic-occupants-far'?mesh.geometry.getAttribute('iOccModel').array[i]:O.OCCUPANT_MODELS.indexOf(mesh.name.replace('traffic-occupants-near-',''));
         if(m===need&&Math.hypot(a[k+12]-x,a[k+13]-y,a[k+14]-z)<.10)found.push({mesh:mesh.name,i,model:m});
       }
       return {role:seat.role,model:need,found};
     });
     return {on:car.on,held:!!car.jackHeld,x:car.x,z:car.z,style,hits,drawn:oc.stats().drawn,cap:oc.stats().budget.cap,pending:!!window.__carjack.state().pending};
   };
   window.__heldOccupantTrace=[];
   window.__passengerBeatTrace=[];
   window.__preRender.push(()=>{
     const st=window.__carjack.state(),sc=st.scenes.find(s=>s.mine&&!s.done&&s.mode!=='empty');
     if(!sc||!sc.occ.pax.length||window.__passengerBeatTrace.length>=35)return;
     const car=window.__carjack.cars.get(sc.id),oc=window.__trafficOccupants;
     if(!car?.on||!oc?.ready)return;
     const seats=O.occupantSeats(sc.occ,sc.style);
     const hits=seats.map(seat=>{
       const x=car.x+seat.x*Math.cos(car.yaw)+seat.z*Math.sin(car.yaw),z=car.z-seat.x*Math.sin(car.yaw)+seat.z*Math.cos(car.yaw),y=.02+seat.y,need=seat.model%oc.models;
       const found=[];
       for(const mesh of oc.meshes||[])if(mesh.visible)for(let i=0;i<mesh.count;i++){
         const a=mesh.instanceMatrix.array,k=i*16,m=mesh.name==='traffic-occupants-far'?mesh.geometry.getAttribute('iOccModel').array[i]:O.OCCUPANT_MODELS.indexOf(mesh.name.replace('traffic-occupants-near-',''));
         if(m===need&&Math.hypot(a[k+12]-x,a[k+13]-y,a[k+14]-z)<.10)found.push({mesh:mesh.name,model:m});
       }
       return {role:seat.role,model:need,found};
     });
     const extras=[...(window.__cityCitizens?.extras||[])].filter(a=>!a.hidden&&Math.hypot(a.x-car.x,a.z-car.z)<12).map(a=>{
       const mesh=window.__cityCitizens.far?.[a.model]?.mesh,far=[];
       if(mesh?.visible)for(let i=0;i<mesh.count;i++){const m=mesh.instanceMatrix.array,k=i*16;if(Math.hypot(m[k+12]-a.px,m[k+14]-a.pz)<.12)far.push(i);}
       return {model:a.model,x:a.x,z:a.z,near:!!a.slot?.root?.visible,far};
     });
     window.__passengerBeatTrace.push({id:sc.id,t:sc.t,mode:sc.mode,actor:sc.actor,runners:st.runners,driver:hits[0],passengers:hits.slice(1),extras,drawn:oc.stats().drawn,cap:oc.stats().budget.cap});
   });
   window.__preRender.push(()=>{
     const id=window.__heldTargetId;if(id==null||window.__heldOccupantTrace.length>250)return;
     const s=window.__heldOccupantsSample(id);if(s)window.__heldOccupantTrace.push(s);
   });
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
     const S=window.__traffic.sim();
     const pax=q=>{const car=S.cars.find(a=>a.i===q.id);return O.occupantPlan(car,TA.streetFleetStyle(car),window.__trafficOccupants.models).pax.length;};
     const valid=S.cars.map(a=>window.__hudNaturalStop(a.i,9)).filter(Boolean).filter(a=>!preferPassenger||pax(a)>0).sort((a,b)=>(preferPassenger?pax(b)-pax(a):0)||b.remaining-a.remaining||b.wait-a.wait);
     if(!valid.length)return null;
     const car=valid[0],d=car.door,p=c.P.pos;
     // Existing passive fixture relocation only; no simulated car or server
     // state edits. The actual ordinary presence update is still required.
     p.set(d.x,0,d.z);c.P.vel.set(0,0,0);c.avatar.position.copy(p);c.input.yp.yaw=Math.atan2(d.x-car.x,d.z-car.z);c.input.yp.pitch=.05;c.C.position.set(d.x,3,d.z);
     return {count:valid.length,car,door:d};
   };
 },{streets:layout.streets,preferPassenger:true});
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
         const occ=await p.evaluate(id=>window.__heldOccupantsSample(id),fixture.car.id);
         if(!occ?.hits?.length||!occ.hits.every(x=>x.found.length===1)){previous=pt;continue;}
         report.occupantsBefore=occ;
         await p.evaluate(id=>{window.__heldTargetId=id;},fixture.car.id);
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

 // Sample actual rendered instance matrices while the unchanged request is in transit.
 await p.waitForFunction(()=>window.__heldOccupantTrace.some(s=>s.held&&s.pending),null,{timeout:15000,polling:25});
 await capture('pending');
 await p.waitForFunction(()=>window.__carjack.state().stats.jacks>=1,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>window.__traffic.loaners?.activeCar?.jack,null,{timeout:20000,polling:100});
 await capture('firstDrive');
 report.trace=await p.evaluate(()=>window.__heldOccupantTrace);
 report.passengerBeat=await p.evaluate(()=>window.__passengerBeatTrace);console.log('actual postgrant passenger beat',JSON.stringify(report.passengerBeat));
 report.pendingFrames=report.trace.filter(s=>s.held&&s.pending);
 assert.ok(report.pendingFrames.length,'actual render sampled while local hold awaits server');
 assert.ok(report.pendingFrames.every(s=>s.drawn<=s.cap),'existing budget preserved');
 assert.ok(report.pendingFrames.every(s=>s.hits.length===report.occupantsBefore.hits.length),'same stable seat plan');
 const retained=report.pendingFrames.every(s=>s.hits.every(h=>h.found.length===1));
 const missing=report.pendingFrames.every(s=>s.hits.every(h=>h.found.length===0));
 report.retained=retained;report.missing=missing;report.delayMs=forwardedAt-sentAt;
 if(label==='baseline'){assert.equal(missing,true,'baseline drops held occupants');assert.equal(retained,false);}
 else{assert.equal(retained,true,'every pregrant seat still appears exactly once');assert.ok(!missing);}
 report.firstInput=await p.evaluate(()=>window.__hudJackInputs[0]);
 assert.ok(report.firstInput?.trusted&&report.firstInput.kind===(mobile?'touch':'KeyJ')&&report.firstInput.near?.kind==='traffic');
 assert.equal(report.firstInput.near.id,report.fixture.car.id);
 if(process.env.HELD_PREFER_PASSENGER==='1')assert.ok(report.occupantsBefore.hits.length>1,'actual passenger seat included in this requested case');
 report.firstRequest=ev.find(([d,m])=>d==='send'&&m.t==='cj'&&m.op==='jack')?.[1];
 report.firstGrant=ev.find(([d,m])=>d==='recv'&&m.t==='cj'&&m.op==='jack')?.[1];
 assert.ok(report.firstGrant?.oc.length>1,'real passenger required');
 const pre=report.passengerBeat.filter(f=>f.t<.35&&f.runners===0),post=report.passengerBeat.filter(f=>f.t>=.35&&f.runners>=report.firstGrant.oc.length-1);
 assert.ok(pre.length&&post.length,'sample both actual rendered passenger beats');
 assert.ok(pre.every(f=>f.actor&&f.driver.found.length===0&&f.passengers.length===report.firstGrant.oc.length-1&&f.passengers.every(h=>h.found.length===1)&&f.drawn<=f.cap),'driver rig and each exact passenger seat drawn once before bail');
 assert.ok(post.every(f=>f.driver.found.length===0&&f.passengers.every(h=>h.found.length===0)&&f.runners===report.firstGrant.oc.length-1&&report.firstGrant.oc.slice(1).every((m,i,a)=>f.extras.filter(x=>x.model===['casual-m-b','casual-w','exec-navy','blonde-black'][m]).length>=a.filter(k=>k===m).length)&&f.drawn<=f.cap),'after bail each exact passenger extra exists without its old seat or duplicate driver');

 assert.ok(report.firstRequest&&report.firstGrant?.id&&report.firstGrant.mode!=='empty','actual server grants original request');
 assert.deepEqual(report.firstGrant.oc,report.occupantsBefore.hits.map(h=>h.model),'actual server handoff carries the exact rendered occupant identities');
 assert.equal(report.firstDrive.state.stats.removedLocal,1,'ambient car removed once at grant');
 assert.ok(report.delayMs>=1300&&report.delayMs<2800,'bounded local transport delay observed');
 assert.equal(report.firstDrive.state.stats.granted,1);assert.equal(report.firstDrive.state.stats.denied,0);
 assert.ok(report.firstDrive.active&&report.firstDrive.wanted);
 assert.ok(await p.evaluate(id=>!window.__traffic.sim().cars.find(a=>a.i===id)?.jackHeld,report.fixture.car.id),'old ambient hold removed at committed handoff');
 if(mobile)await touchNow('#tUse');else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>!window.__traffic.loaners.active&&!window.__carjack.state().exits,null,{timeout:20000,polling:100});
 await capture('recovered');
 assert.equal(err.length,0);
 await tap('.bc-wanted-drop'); await p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:15000}); await capture('passive');
 assert.ok(!report.passive.active&&!report.passive.wanted);
 console.log('pending occupant evidence',JSON.stringify({label,view,delay:report.delayMs,before:report.occupantsBefore,frames:report.pendingFrames,grant:report.firstGrant,retained,missing}));

}catch(e){report.error=e.stack;console.error(e);try{await capture('failure')}catch{}}
finally{await writeFile(dir+'/report.json',JSON.stringify(report,null,2));await browser.close();}
if(report.error)process.exitCode=1;
