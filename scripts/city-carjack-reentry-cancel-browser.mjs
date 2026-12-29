import {chromium} from 'playwright';
import WebSocket from 'ws';
import {once} from 'node:events';
import {resolve,join} from 'node:path';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
// Actual isolated city, ordinary native Jack/USE input, a real guest socket
// observing server authority, and a real owner disconnect/rejoin mid-door.
// The existing debug-only slow/freeze is used solely to capture visual beats.
// No synthetic server packets, wallet credentials, or external calls.
const origin=process.env.BURN_CITY_TEST_ORIGIN || 'http://127.0.0.1:8382', label=process.argv[2]||'candidate', view=process.argv[3]||'landscape';
if (!['desktop','portrait','landscape'].includes(view)||!/^[a-z0-9-]{1,40}$/i.test(label)) throw Error('Expected simple label and desktop/portrait/landscape');
if (new URL(origin).hostname !== '127.0.0.1') throw new Error('Loopback fixture only');
const mobile=view!=='desktop', viewport=mobile?(view==='portrait'?{width:390,height:844}:{width:568,height:320}):{width:960,height:640};
const browser=await chromium.launch({...(process.env.CITY_CHROME ? {executablePath:process.env.CITY_CHROME} : {}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const dir=join(resolve(process.env.CARJACK_SHOTS||'carjack-native-proof'),label+'-'+view); await mkdir(dir,{recursive:true});
const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),ev=[],err=[],report={label,view,viewport,ev,err};
let observer; const observation={welcome:null,events:[],snapshots:[]};
async function passivePeer(){
 const url=await p.evaluate(()=>window.__cityNet.ws.url); const plain=new URL(url);plain.searchParams.delete('token');
 observer=new WebSocket(plain,{origin});observer.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='w')observation.welcome=m;if(m.t==='cj')observation.events.push(m);if(m.t==='s'){observation.snapshots.push(m);if(observation.snapshots.length>100)observation.snapshots.shift();}});
 let timer;try{await Promise.race([once(observer,'open'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('guest socket open timeout')),15000)})]);}finally{clearTimeout(timer);}
 await poll(()=>observation.welcome,'peer welcome');
 assert.equal(observation.welcome.guest,true);assert.equal(observation.welcome.room,'xrpl');
}
async function poll(fn,label){const end=Date.now()+15000;while(Date.now()<end){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,75));}throw Error(label+' timeout');}

p.on('pageerror',e=>err.push(e.message));p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload); if(m.t==='cj'||m.t==='wanted')ev.push(['recv',m]);}catch{}});ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cj')ev.push(['send',m]);else if(m.t==='p'){report.latestPose={x:m.x,y:m.y,z:m.z,md:m.md,at:Date.now()}};}catch{}})});
const scan=()=>p.evaluate(()=>{const c=window.__city, a=window.__carjack,b=document.querySelector('#carjackBtn');const box=b?.getBoundingClientRect();return{state:a?.state(),near:a?.nearest(),pos:c.P.pos.toArray(),onGround:c.P.onGround,active:window.__traffic?.loaners?.active,car:window.__traffic?.loaners?.activeCar?.publicId,menu:window.__bcMenu?.isOpen(),paused:window.__cityPaused,travel:window.__exploreLock?.(),btn:b?{hidden:b.hidden,disabled:b.disabled,display:getComputedStyle(b).display,txt:b.textContent,x:box.x,y:box.y,w:box.width,h:box.height}:null,wanted:window.__cityWanted?.active};});
const controls=()=>p.evaluate(()=>{
 const panel=document.querySelector('.bc-wanted-panel'),list=[...panel.querySelectorAll('button')];
 const visible=e=>!e.hidden&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible';
 const detail=e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{name:e.textContent,disabled:e.disabled,rect:[r.x,r.y,r.width,r.height],hit:!!hit&&e.contains(hit)}};
 const r=panel.getBoundingClientRect();
 return {active:window.__cityWanted.active,driving:window.__traffic.loaners.active,chosen:window.__cityWanted.gearState().equipped,status:panel.querySelector('.bc-wanted-status').textContent,buttons:list.filter(visible).map(detail),panel:[r.x,r.y,r.width,r.height],aim:window.__cityWanted.combat.manualAds,vitals:[...panel.querySelectorAll('progress')].map(e=>[e.getAttribute('aria-label'),e.value,visible(e)]),use:(()=>{const e=document.querySelector('#tUse');return e?detail(e):null})()};
});
const capture=async(name)=>{report[name]=await scan();report[name].hud=await controls();await p.screenshot({path:dir+'/'+name+'.png',timeout:90000});console.log(name,JSON.stringify(report[name]));};
const tap=async(selector)=>{const b=p.locator(selector);if(mobile)await b.tap({timeout:20000});else await b.click({timeout:20000});};
const touchNow=async selector=>{const pt=await p.locator(selector).boundingBox();if(!pt)throw Error('no control '+selector);const wt=await ctx.newCDPSession(p);try{await wt.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pt.x+pt.width/2,y:pt.y+pt.height/2,id:11}]});await wt.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}finally{await wt.detach();}};
async function placeNear(){
 // Test-fixture relocation only: choose an actual native idle-ish public ambient car in the real simulation,
 // from its current rendered position, with legal road and walkable ground. No synthetic car/server action.
 const out=await p.evaluate(async()=>{const K=await import('/js/carjack-core.mjs'),c=window.__city,S=window.__traffic.sim(),p=c.P.pos;
    const valid=S.cars.filter(a=>a.on&&a.v<=6.8&&S.holdPlan(a)&&a.lane?.kind==='road'&&!a.commit&&!a.lc&&!a.jackHeld).map(a=>({a,d:K.doorPoint(a)})).filter(({d})=>c.groundAt(d.x,d.z,.45)<.3&&Math.hypot(d.x,d.z)<300&&!c.colliders.some(o=>o.h>.05&&Math.hypot(d.x-o.x,d.z-o.z)<o.r+.45)).sort((x,y)=>x.a.v-y.a.v);
    if(!valid.length)return {count:0,available:S.cars.filter(a=>a.on).map(a=>({v:a.v,x:a.x,z:a.z,l:a.lane?.kind})).slice(0,10)};
    const {a,d}=valid[0];const lead=Math.min(1.8,a.v*.30);p.set(d.x+Math.sin(d.yaw)*lead,0,d.z+Math.cos(d.yaw)*lead);c.P.vel.set(0,0,0);c.avatar.position.copy(p);c.input.yp.yaw=Math.atan2(d.x-a.x,d.z-a.z);c.input.yp.pitch=.05;c.C.position.set(d.x,3,d.z);
    return {count:valid.length,car:{x:a.x,z:a.z,v:a.v,yaw:a.yaw,i:a.i,type:a.type},door:d};});
 if(!out.count)throw Error('no native car '+JSON.stringify(out));
 await p.waitForFunction(()=>window.__carjack?.nearest()&&document.querySelector('#carjackBtn')&&!document.querySelector('#carjackBtn').hidden,null,{timeout:30000,polling:50});
 console.log('Placed near native car',JSON.stringify(out));return out;
}
try{
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',carjacktest:'1',cjslow:'3',traffichour:'17.5',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__carjack?.state()?.enabled&&window.__traffic.stats().streetFleet==='ready'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000,polling:100});
 await p.waitForTimeout(11000); await passivePeer(); report.fixture=await placeNear();
 await capture('near');
 // Start street crime with normal action on an actual NPC traffic car.
 await p.waitForTimeout(300);
 if(!(await scan()).near) await placeNear();
 if(mobile)await touchNow('#carjackBtn');else await p.keyboard.press('KeyJ');
 await p.waitForFunction(()=>window.__carjack.state().stats.jacks>=1,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>window.__traffic.loaners?.activeCar?.jack,null,{timeout:20000,polling:100});
 await capture('firstDrive');
 assert.ok(report.firstDrive.car && report.firstDrive.wanted);
 const firstId=report.firstDrive.car;const firstRow=await poll(()=>observation.snapshots.at(-1)?.cj?.find(r=>r[0]===firstId&&r[1]!==0),'peer first occupancy');assert.equal(firstRow[7],0);report.peerFirst=firstRow;
 // Exit with ordinary controls then wait for the original server cooldown.
 if(mobile)await touchNow('#tUse');else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>!window.__traffic.loaners?.active&&!window.__carjack.state().exits,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>window.__carjack.nearest()?.kind==='parked'&&!document.querySelector('#carjackBtn').hidden,null,{timeout:20000,polling:100});
 await p.waitForTimeout(1000);
 await tap('.bc-wanted-gear');await tap('button:has-text("Pulse sidearm")');
 await p.waitForFunction(()=>window.__cityWanted.gearState().equipped==='city-pulse'&&!document.querySelector('.bc-wanted-aim')?.hidden,null,{timeout:20000,polling:100});
 await capture('parked');
 assert.equal(report.parked.hud.chosen,'city-pulse');
 const parkedRow=await poll(()=>observation.snapshots.at(-1)?.cj?.find(r=>r[0]===firstId&&r[1]===0&&r[7]===1),'peer parked');report.peerParked=parkedRow;
 assert.ok(report.parked.hud.buttons.some(b=>b.name==='Aim'&&b.hit));
 const id=report.firstDrive.car;
 // Observe real pre-rendered frames of the empty re-entry. Debug slow motion is an existing
 // local-only feature; it changes presentation speed but never server event/ownership rules.
 await p.evaluate(()=>{window.__entryTrace=[];window.__preRender.push(()=>{
   const c=window.__city,a=window.__carjack.state(),s=a.scenes.findLast(q=>q.mode==='empty');
   if(!s||s.done||window.__entryTrace.length>=100)return;
   const car=a.cars.find(q=>q.id===s.id);
   const doors=c.S.children.filter(g=>g.name==='Carjack actor'&&g.visible).map(g=>({
     hinge:g.children[1]?.visible,body:g.children[0]?.visible,angle:g.children[1]?.rotation.y,
     distance:Math.hypot(g.position.x-car.x,g.position.z-car.z)}));
   window.__entryTrace.push({t:s.t/3,car,pos:c.P.pos.toArray(),buttons:!document.querySelector('#carjackBtn').hidden,actor:s.actor,doors,runners:a.runners});
 });});
 if(mobile)await touchNow('#carjackBtn');else await p.keyboard.press('KeyJ');
 await p.waitForFunction(()=>window.__carjack.state().scenes.some(s=>s.mode==='empty'&&!s.done),null,{timeout:20000,polling:25});
 // Freeze the existing presentation at a true server-endorsed mid-entry beat for
 // paired visual evidence; unfreeze immediately after the screenshot.
 await p.evaluate(()=>window.__carjack.freeze(.22));
 await p.waitForFunction(()=>window.__entryTrace.some(f=>f.t>=.18&&f.t<=.27),null,{timeout:20000,polling:25});
 await capture('midEntry');
 const observerEmpty=await poll(()=>observation.events.find(m=>m.op==='jack'&&m.id===id&&m.mode==='empty'),'peer actual empty grant');
 assert.equal(observerEmpty.pa,0);assert.equal(observerEmpty.by,firstRow[1]);assert.equal(observerEmpty.oc,undefined);
 const retakeRow=await poll(()=>observation.snapshots.at(-1)?.cj?.find(r=>r[0]===id&&r[1]===observerEmpty.by&&r[7]===0),'peer retake occupancy');
 assert.equal(observation.snapshots.at(-1).cj.filter(r=>r[0]===id).length,1);report.peerRetake={event:observerEmpty,row:retakeRow};
 // A genuine driver from the FIRST theft may still be fleeing. Retaking
 // a parked empty car must not create another occupant or runner.
 assert.ok(report.midEntry.state.runners<=report.parked.state.runners,'no new empty-retake runners');
 const emptyScene=report.midEntry.state.scenes.find(s=>s.mode==='empty');
 assert.equal(emptyScene.actor,true);assert.deepEqual(emptyScene.occ.pax,[]);
 report.entryTrace=await p.evaluate(()=>window.__entryTrace);
 const mid=report.entryTrace.filter(f=>f.t>=.18&&f.t<=.27);
 assert.ok(mid.length,'actual midpoint sampled before entering');
 assert.ok(mid.every(f=>!f.buttons),'no new Jack prompt during animation');
 assert.ok(mid.every(f=>f.runners<=report.parked.state.runners),'no added runner in any sampled empty-retake frame');
 assert.ok(mid.some(f=>Math.hypot(f.pos[0]-report.parked.pos[0],f.pos[2]-report.parked.pos[2])>.25),'actual visible avatar approach');
 assert.ok(mid.some(f=>f.doors.some(d=>d.distance<.1&&d.hinge&&d.body===false&&Math.abs(d.angle)>.1)),'actual open moving door, no phantom body');
 for(const n of ['firstDrive']){const h=report[n].hud;assert.deepEqual(h.buttons.map(b=>b.name),['Stand down']);assert.ok(h.buttons[0].hit&&(!mobile||h.use.hit)&&h.vitals.slice(0,2).every(v=>v[2]));}
 // Actual native WebSocket disconnect while the door is open. The observer
 // remains connected, so server parking and owner cleanup are both measured.
 await p.evaluate(()=>{window.__cityNet.ws.close(1000,'native cancellation fixture');});
 await p.waitForFunction(()=>!window.__carjack.state().scenes.some(s=>s.mode==='empty'&&!s.done)&&!window.__traffic.loaners.active&&window.__city.avatar.visible,null,{timeout:20000,polling:50});
 const released=await poll(()=>observation.snapshots.at(-1)?.cj?.find(r=>r[0]===id&&r[1]===0&&r[7]===1),'peer owner release');
 report.peerReleased=released;report.peerWelcome={id:observation.welcome.id,room:observation.welcome.room};
 await p.evaluate(()=>window.__carjack.freeze(null));
 await capture('cancelled');
 const restored=report.cancelled;assert.ok(Math.hypot(restored.pos[0]-report.parked.pos[0],restored.pos[2]-report.parked.pos[2])<.16,'original ground pose restored');
 assert.equal(restored.state.scenes.filter(s=>s.mode==='empty'&&s.actor).length,0);assert.equal(restored.state.rigs.busy,0);assert.equal(restored.active,false);assert.deepEqual(err,[]);
 const oldDriver=observerEmpty.by;
 await p.waitForFunction(old=>window.__cityNet.ws?.readyState===1&&window.__cityCarjack?.enabled&&window.__cityCurbCars?.self!==old&&window.__carjack.nearest()?.kind==='parked'&&!document.querySelector('#carjackBtn').hidden,oldDriver,{timeout:45000,polling:100});
 report.rejoinId=await p.evaluate(()=>window.__cityCurbCars.self);
 assert.notEqual(report.rejoinId,oldDriver);assert.notEqual(report.rejoinId,observation.welcome.id);
 await capture('rejoined');
 assert.ok(!report.rejoined.active&&!report.rejoined.wanted&&report.rejoined.state.rigs.busy===0);
 // Ordinary native touch/keyboard action after the fresh welcome plus normal
 // reentry and exit proves that no invisible scene or input lock survives.
 if(mobile)await touchNow('#carjackBtn');else await p.keyboard.press('KeyJ');
 await p.waitForFunction(()=>window.__traffic.loaners?.activeCar?.jack&&window.__cityWanted.active,null,{timeout:20000,polling:100});
 await p.waitForFunction(()=>document.querySelector('.bc-wanted-panel').dataset.driving==='true',null,{timeout:15000,polling:100});
 await capture('freshDrive');assert.equal(report.freshDrive.car,id);assert.deepEqual(report.freshDrive.hud.buttons.map(b=>b.name),['Stand down']);assert.ok(report.freshDrive.hud.buttons[0].hit&&(!mobile||report.freshDrive.hud.use.hit));
 const fresh=await poll(()=>observation.snapshots.at(-1)?.cj?.find(r=>r[0]===id&&r[1]===report.rejoinId&&r[7]===0),'peer fresh driver');report.peerFreshDriver=fresh;
 if(mobile)await touchNow('#tUse');else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>!window.__traffic.loaners?.active&&!window.__carjack.state().exits&&document.querySelector('.bc-wanted-panel').dataset.driving==='false',null,{timeout:20000,polling:100});
 await capture('freshExit');assert.ok(report.freshExit.hud.buttons.some(b=>b.name==='Gear'&&b.hit));assert.ok(report.freshExit.state.rigs.busy===0);
 report.peerFreshExit=await poll(()=>observation.snapshots.at(-1)?.cj?.find(r=>r[0]===id&&r[1]===0&&r[7]===1),'peer fresh exit');assert.deepEqual(err,[]);
 console.log('Peer server evidence and actual socket cancellation',JSON.stringify({first:firstRow,parked:parkedRow,retake:retakeRow,released,empty:observerEmpty,restored:restored.pos,actor:restored.state.rigs}));

}catch(e){report.error=e.stack;console.error(e);try{await capture('failure')}catch{}}
finally{if(observer){if(observer.readyState===WebSocket.OPEN)observer.close();else if(observer.readyState===WebSocket.CONNECTING)observer.terminate();}await writeFile(dir+'/report.json',JSON.stringify(report,null,2));await browser.close();}
if(report.error)process.exitCode=1;
