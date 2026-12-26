// Actual trusted curb Use/confirmation, current server lease, ordinary same
// socket pose packets, and deliberately missing renderer callbacks while
// the real browser event loop continues. No fake pose/lease/clock/server.
import A from 'node:assert/strict';
import {chromium} from 'playwright';
import WebSocket from 'ws';
import {CITY_CURB_FLEET,nearCityVehicle} from '../client/js/city-curb-fleet.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8793').origin,wsBase=base.replace(/^http/,'ws');
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const observer=new WebSocket(wsBase+'/?mode=city'),history=[];let snap,observerId;
observer.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='w')observerId=m.id;if(m.t==='s'){snap=m;history.push({at:performance.now(),cv:m.cv});}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,why,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await sleep(75);}A.fail(why);}
const lease=id=>snap?.cv?.find(r=>r[0]===id);
try{
 await until(()=>observerId,'real passive observer');
 for(const [touch,id,disconnect] of [[false,'curb-21',false],[true,'curb-27',true]]){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  try{
   await c.routeWebSocket(url=>url.origin!==wsBase,s=>s.close());await c.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await c.addInitScript(()=>{
    const raf=requestAnimationFrame.bind(window),caf=cancelAnimationFrame.bind(window),ids=new Map();let next=0;
    window.__heartbeatRaf={hold:false,frames:0};
    window.requestAnimationFrame=cb=>{const id=++next;const run=t=>{if(!ids.has(id))return;if(window.__heartbeatRaf.hold){ids.set(id,raf(run));return;}ids.delete(id);window.__heartbeatRaf.frames++;cb(t);};ids.set(id,raf(run));return id;};
    window.cancelAnimationFrame=id=>{const v=ids.get(id);if(v!=null){caf(v);ids.delete(id);}};
    document.addEventListener('visibilitychange',()=>console.log('HEARTBEAT_VISIBILITY '+document.visibilityState));
    addEventListener('pagehide',()=>console.log('HEARTBEAT_VISIBILITY '+document.visibilityState));
   });
   const p=await c.newPage(),poses=[],claims=[],visibility=[],errors=[];let closed=0;
   p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.text().startsWith('HEARTBEAT_VISIBILITY '))visibility.push(m.text());});
   p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('close',()=>closed=performance.now());ws.on('framesent',({payload})=>{const m=JSON.parse(payload);if(m.t==='p'&&m.cv)poses.push({at:performance.now(),pose:m.cv,md:m.md});if(m.t==='cv')claims.push(m);});});
   await p.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city=xrpl&traffic=1&traffictest&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__cityWanted?.citywide&&window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(v=>v.publicId&&v.on),null,{timeout:90000});
   const self=await p.evaluate(()=>window.__cityCurbCars.self),bay=CITY_CURB_FLEET.find(b=>b.id===id);
   // Same adjacent on-foot initial fixture as the original native curb test.
   await p.evaluate(id=>{const c=window.__city,q=window.__traffic.loaners.cars.find(v=>v.publicId===id);c.P.pos.set(q.x+Math.cos(q.yaw)*2.15,0,q.z-Math.sin(q.yaw)*2.15);c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;},id);
   await p.waitForFunction(()=>window.__city?.P?.near?.label?.startsWith('Take ')&&document.getElementById('prompt').textContent.includes('Take '),null,{timeout:30000});
   await until(()=>snap?.p?.some(r=>r[0]===self&&r[9]==='w'&&nearCityVehicle({x:r[3],y:r[4],z:r[5]},bay)),'actual observer walking approach');
   async function use(){if(!touch){await p.keyboard.press('e');return;}const hit=await p.locator('#tUse').boundingBox();A.ok(hit&&hit.width>=44&&hit.height>=44);const x=hit.x+hit.width/2,y=hit.y+hit.height/2;A.ok(await p.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#tUse'),{x,y}));await p.touchscreen.tap(x,y);}
   await use();await p.waitForFunction(()=>window.__city?.P?.near?.label==='Confirm take · enters INFAMOUS'&&document.getElementById('prompt').textContent.endsWith('Confirm take · enters INFAMOUS')&&getComputedStyle(document.getElementById('prompt')).visibility==='visible',null,{timeout:30000});
   A.equal(await p.evaluate(()=>window.__cityWanted.active),false);A.equal(claims.length,0);
   await use();
   await p.waitForFunction(id=>window.__cityWanted?.active&&window.__traffic?.loaners?.publicHeartbeatId===id&&window.__traffic.loaners.publicDrive?.length===3,id,{timeout:30000});
   await until(()=>{const v=lease(id),p=snap?.p?.find(r=>r[0]===self);return v?.[1]===self&&poses.length&&p&&Math.hypot(p[3]-v[2],p[5]-v[3])<.05;},'actual first accepted server drive pose at same exclusive car, after the original curb approach');
   // Verify at least one authoritative accepted actual pose matches local
   // seated pose. Freeze only renderer callbacks, not wall clock or socket.
   const begin=await p.evaluate(()=>{window.__heartbeatRaf.hold=true;return{frames:window.__heartbeatRaf.frames,pose:window.__traffic.loaners.publicDrive,visible:document.visibilityState,id:window.__traffic.loaners.publicHeartbeatId};});
   const started=performance.now(),before=lease(id).slice(0,6);A.equal(begin.visible,'visible');A.equal(begin.id,id);
   await sleep(5400);
   const end=await p.evaluate(()=>({frames:window.__heartbeatRaf.frames,pose:window.__traffic.loaners.publicDrive,visible:document.visibilityState,id:window.__traffic.loaners.publicHeartbeatId}));
   const stopped=performance.now(),sent=poses.filter(v=>v.at>started+100&&v.at<stopped);
   A.ok(stopped-started>5000,'real wall gap exceeds original lease expiry');A.equal(end.frames,begin.frames,'no real render callbacks during >3.5s wall gap');
   A.deepEqual(end.pose,begin.pose,'no physics movement manufactured during missing render');
   A.equal(end.visible,'visible');A.equal(end.id,id);A.ok(sent.length>=3,'actual same-socket truthful heartbeat packets while renderer paused');
   for(const v of sent){A.deepEqual(v.pose,begin.pose);A.equal(v.md,'w');}
   A.ok(sent.slice(1).every((v,i)=>v.at-sent[i].at<3500),'actual normal pose receipts stay inside existing server inactivity limit');
   A.equal(lease(id)?.[1],self);A.ok(history.filter(s=>s.at>started&&s.at<stopped).every(s=>s.cv?.some(v=>v[0]===id&&v[1]===self)),'no lease gap/duplicate during sparse RAF');
   A.ok(Math.hypot(lease(id)[2]-begin.pose[0],lease(id)[3]-begin.pose[1])<.035,'actual server pose matches stationary current car');
   A.deepEqual(claims,[{t:'cv',op:'claim',id}]);console.log('Actual sparse RAF retained real foreground lease',JSON.stringify({touch,id,self,before,after:lease(id),elapsed:stopped-started,frames:begin.frames,pose:begin.pose,packets:sent.map(v=>v.at-started)}));
   await p.evaluate(()=>{window.__heartbeatRaf.hold=false;});
   if(disconnect){
    // Real navigation away is actual browser document visibility/close,
    // never override document.hidden or set a synthetic socket state.
    const cover=await c.newPage();await cover.goto('about:blank');await cover.bringToFront();
    const actualHidden=await p.evaluate(()=>document.hidden);
    if(!actualHidden)await p.goto('about:blank',{waitUntil:'domcontentloaded'});
    await until(()=>closed&&lease(id)?.[1]!==self,'actual old socket/lease closed');
    const n=poses.length;await sleep(2200);A.equal(poses.length,n,'no heartbeat after actual hidden/disconnected page');
    A.ok(visibility.includes('HEARTBEAT_VISIBILITY hidden'),'actual browser visibility transitioned hidden before navigation');
    console.log('Actual hidden navigation cancels heartbeat and releases seat',JSON.stringify({actualHidden,visibility,closed,lease:lease(id),packets:n}));
   }else{
    const start=lease(id).slice(2,4);await p.keyboard.down('w');try{await until(()=>lease(id)?.[1]===self&&Math.hypot(lease(id)[2]-start[0],lease(id)[3]-start[1])>.5,'actual ordinary W drives same lease',20000);}finally{await p.keyboard.up('w');}
    // Actual gameplay will refuse Exit while speed exceeds 1 m/s. Wait for
    // real friction/braking after trusted W release, not a synthetic speed.
    const brakeState=()=>p.evaluate(id=>{const L=window.__traffic.loaners,q=L.cars.find(v=>v.publicId===id),prompt=document.getElementById('prompt');return {speed:q?.speed,id:L.publicHeartbeatId,label:L.label,prompt:prompt?.textContent,visible:!!prompt&&getComputedStyle(prompt).visibility==='visible',hud:document.getElementById('city-loaner-status')?.textContent,rows:window.__cityCurbCars?.rows?.filter(v=>v[0]===id)};},id);
    await p.waitForFunction(id=>{const L=window.__traffic.loaners,q=L.cars.find(v=>v.publicId===id),prompt=document.getElementById('prompt');return L.publicHeartbeatId===id&&Math.abs(q?.speed)<=1&&L.label?.startsWith('Exit ')&&prompt?.textContent.includes('Exit ')&&getComputedStyle(prompt).visibility==='visible';},id,{timeout:30000});
    const braking=await brakeState();console.log('Actual brake before native Exit',JSON.stringify(braking));A.equal(lease(id)?.[1],self);
    await use();try{await until(()=>lease(id)?.[1]===0,'actual native release observed');}catch(e){console.error('CURB_HEARTBEAT_RELEASE_DIAGNOSTIC',JSON.stringify({braking,after:await brakeState(),lease:lease(id),claims,poses:poses.slice(-12)}));throw e;}
    await p.waitForFunction(()=>!window.__traffic.loaners.publicDrive,null,{timeout:30000});
    const n=poses.length;await sleep(2200);A.equal(poses.length,n,'no driver pose heartbeat after release');A.deepEqual(claims,[{t:'cv',op:'claim',id},{t:'cv',op:'release',id}]);
    console.log('Actual same lease moved and released; heartbeat ended',JSON.stringify({start,lease:lease(id),packets:n,claims}));
   }
   A.deepEqual(errors,[]);
  }finally{await c.close();}
 }
}finally{observer.close();await browser.close();}
