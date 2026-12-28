// Guarded actual room protocol, two passive real native renderers, actual
// existing curb lease from certified real mounted road route.
import A from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import WebSocket from 'ws';import {chromium} from 'playwright';
import {NW_LAYOUT_V,NW_CURB,NW_FAR,NW_JUNCTION,NW_CROSS_ZONE as zone,nwCrossingRow,nwPoint} from '../client/js/city-officer-nw-crossing-core.mjs';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';import {LOANERS} from '../client/js/city-loaner-core.mjs';import {certifiedDrive} from './city-officer-nw-drive-route.mjs';
const require=createRequire(import.meta.url),{leaseFootprints,footprintsOverlap,clearCurbZoneSweep}=require('../server/city-traffic-occupancy'),{ensure}=require('../server/city-blockers');
const origin=new URL(process.argv[2]).origin,out=process.argv[3];A.equal(new URL(origin).hostname,'127.0.0.1');A.ok(out);
let route,points,holdIndex,entryIndex,clearIndex;const bay=CITY_CURB_FLEET.find(q=>q.id==='curb-5'),spec=LOANERS.find(q=>q.type===bay.type);
const officer=c=>c.s?.residents?.find(r=>r[0]==='rowan-hale')||c.w?.residents?.find(r=>r[0]==='rowan-hale'),nw=c=>nwCrossingRow(officer(c));const seenNW=[];
const wait=async(fn,label,ms=10000)=>{const due=Date.now()+ms;while(Date.now()<due){const v=fn();if(v)return v;await delay(20);}throw Error('timeout: '+label);},delay=ms=>new Promise(r=>setTimeout(r,ms)),stamp=()=>Math.round(performance.now()),sockets=[],accepted=[],marks=[],views=[];
const quant=n=>Math.round(n*100)/100,close=(a,b)=>Math.abs(a-b)<.011,pose=row=>({x:row[2],z:row[3],yaw:row[4]}),foot=row=>({...pose(row),len:spec.len,width:spec.width}),gate=rows=>{const f=leaseFootprints(rows);return !!f&&!f.some(p=>footprintsOverlap(p,zone,.35));};
function raw(name,city='xrpl'){
 const c={name,ws:new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+city),events:[],rows:[],w:null,s:null};sockets.push(c);
 c.ws.on('message',payload=>{const m=JSON.parse(payload);if(m.t==='w')c.w=m;if(m.t==='s'){c.s=m;if(c.name==='observer'&&nwCrossingRow(m.residents?.find(r=>r[0]==='rowan-hale'))){const o=m.residents.find(r=>r[0]==='rowan-hale');if(seenNW.at(-1)?.row[6]!==o[6])seenNW.push({at:stamp(),row:o,lease:m.cv?.find(r=>r[0]===bay.id)||null});}const row=m.cv?.find(q=>q[0]===bay.id);if(row)c.rows.push({ms:stamp(),row});}if(['cv','wanted','wanted-correct'].includes(m.t))c.events.push({ms:stamp(),...m});});return c;
}
const send=(c,m)=>c.ws.send(JSON.stringify(m)),row=c=>(c.s?.cv||c.w?.cv||[]).find(r=>r[0]===bay.id);
const same=(r,p,id)=>r&&r[1]===id&&close(r[2],quant(p.x))&&close(r[3],quant(p.z))&&close(r[4],quant(p.yaw));
const browsers=[],nativeViews=[];
async function openNative(touch){
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});browsers.push(b);
 const ctx=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.6,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 const p=await ctx.newPage(),v={touch,p,ctx,w:null,s:null,errors:[],rows:new Map()};nativeViews.push(v);p.on('pageerror',e=>v.errors.push(e.message));
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')v.w=m;if(m.t==='s')v.s=m;const r=m.residents?.find(q=>q[0]==='rowan-hale');if(nwCrossingRow(r))v.rows.set(r[6],r);}catch{}});});
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-44.685218037789,50.857853758088,-0.720882034365',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,traffic:'1',traffictest:''}),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityProps?.ready&&window.__traffic?.ready&&window.__traffic?.pedSignals&&window.__cityCurbCars?.enabled&&window.__cityCitizens?.ready&&window.__cityCitizens.agents.some(a=>a.named?.id==='rowan-hale'&&a.authorityBound)&&window.__cityWanted?.layoutV===1773016600&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 if(!route){route=certifiedDrive(await p.evaluate(()=>window.__traffic.sim().G.streets));({points,holdIndex,entryIndex,clearIndex}=route);}
 // Verify the actual mounted directed graph and entire genuine drive body
 // envelope on each observer; no invented road route or injected pose.
 const parked=CITY_CURB_FLEET.filter(b=>b.id!==bay.id).map(b=>({...b,s:LOANERS.find(s=>s.type===b.type)})),serverRoads=ensure().full.streets;
 const pre=await p.evaluate(async({route,parked,serverRoads})=>{
  const {poseClear,boxContact}=await import('/js/city-loaner-core.mjs'),{distToStreet}=await import('/js/traffic-core.mjs'),{nwRenderedGeometry,nwCrosswalk}=await import('/js/city-officer-nw-crossing-core.mjs'),c=window.__city,G=window.__traffic.sim().G;
  if(!nwRenderedGeometry(G)||!nwCrosswalk(G))return {fail:'exact native graph'};
  const match=[];for(const spec of route.lanes){const candidates=G.lanes.filter(l=>l.kind===spec.kind&&Math.abs(l.L-spec.L)<.02&&Math.hypot(l.xs[0]-spec.begin[0],l.zs[0]-spec.begin[1])<.02&&Math.hypot(l.xs.at(-1)-spec.end[0],l.zs.at(-1)-spec.end[1])<.02);
   if(candidates.length!==1)return {fail:'actual graph lane mismatch',spec};match.push(candidates[0]);}
  if(match.slice(1).some((q,i)=>!match[i].outs.includes(q)))return {fail:'actual graph adjacency'};
  let fail=null,ground=0,maxHeight=0,maxRoad=0,minCircle=Infinity;
  for(const [i,p] of route.points.entries()){if(fail)break;poseClear({spec:route.spec},p.x,p.z,p.yaw,(x,z,r)=>{
   for(const q of c.colliders){if(!q.r||q.h<=.22)continue;const d=Math.hypot(x-q.x,z-q.z)-q.r-r;minCircle=Math.min(minCircle,d);if(d<0){fail={reason:'actual chassis collider',i,x,z,r};return true;}}
   for(const q of parked)if(boxContact(x-q.x,z-q.z,Math.sin(q.yaw),Math.cos(q.yaw),q.s.width,q.s.len,r)){fail={reason:'actual chassis parked',i,x,z,r};return true;}
   const a=Math.min(...c.streets.map(s=>distToStreet(s,x,z))),b=Math.min(...serverRoads.map(s=>distToStreet(s,x,z)));maxRoad=Math.max(maxRoad,a,b);if(a>=5.9||b>=5.9){fail={reason:'actual chassis road',i,x,z,a,b};return true;}
   const y=c.groundAt(x,z,r),wet=c.isCitySurfaceWet(x,z);ground++;maxHeight=Math.max(maxHeight,Math.abs(y));if(!Number.isFinite(y)||Math.abs(y)>.3||wet){fail={reason:'actual chassis terrain',i,x,z,y,wet};return true;}return false;
  });}
  return {fail,matched:match.map(l=>l.id),ground,maxHeight,maxRoad,minCircle};
 },{route,parked,serverRoads});A.equal(pre.fail,null);A.ok(pre.ground>3000&&pre.maxHeight<=.3&&pre.minCircle>=0&&pre.maxRoad<5.9);
 // Real user-facing zoom keeps BOTH genuine sidewalk endpoints and
 // the full crossing inside the ordinary low near-rig radius.
 if(!touch){const pt=await p.evaluate(()=>{const x=Math.round(innerWidth*.5),y=Math.round(innerHeight*.44);return {x,y,canvas:document.elementFromPoint(x,y)===window.__city.R.domElement};});A.ok(pt.canvas);await p.mouse.move(pt.x,pt.y);for(let i=0;i<6;i++)await p.mouse.wheel(0,-180);}
 else{const dev=await ctx.newCDPSession(p);try{const y=await p.evaluate(()=>[380,420,460,500].find(y=>[40,155,195,355].every(x=>document.elementFromPoint(x,y)===window.__city.R.domElement)));A.ok(y);const send=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});await send('touchStart',[{x:155,y,id:1}]);await send('touchStart',[{x:155,y,id:1},{x:195,y,id:2}]);await send('touchMove',[{x:40,y,id:1},{x:355,y,id:2}]);await send('touchEnd',[]);}finally{await dev.detach();}}
 await p.waitForFunction(()=>{const c=window.__city,d=Math.hypot(c.C.position.x-c.P.pos.x,c.C.position.z-c.P.pos.z);return d>=2.25&&d<2.8},null,{timeout:15000});
 const framed=await p.waitForFunction(async points=>{const THREE=await import('three'),c=window.__city,cam=c.C,budget=window.__cityCitizens.stats?.budget;if(budget?.nearR!==14)return false;cam.updateMatrixWorld(true);const poses=points.map(({x,z})=>({x,z,d:Math.hypot(x-cam.position.x,z-cam.position.z),body:new THREE.Vector3(x,1.1,z).project(cam).toArray(),tag:new THREE.Vector3(x,2.15,z).project(cam).toArray()}));if(poses.some(q=>q.d>=budget.nearR-.15||[q.body,q.tag].some(n=>n.some(x=>!Number.isFinite(x))||Math.abs(n[0])>=.98||Math.abs(n[1])>=.98||Math.abs(n[2])>=1)))return false;return {poses,camera:cam.position.toArray(),player:c.P.pos.toArray(),budget};},[nwPoint(NW_CURB),nwPoint(NW_FAR)],{timeout:15000}).then(h=>h.jsonValue());
 A.ok(framed?.poses?.length===2);v.pre={...pre,framed};console.log('actual NW native preflight',JSON.stringify({touch,...v.pre}));
 // Read-only actual completed draw callbacks; couple genuine bound officer
 // receipt, visible rig, actual model pose, real local crossing yield and the
 // actual occupied curb car instance in the SAME native rendered frame.
 await p.evaluate(async({bayId,hold})=>{
  const {nwCrossingRow}=await import('/js/city-officer-nw-crossing-core.mjs'),c=window.__city,comp=c.comp,render=comp.render,trace=window.__nwTrace=[];
  comp.render=function(...args){
   const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='rowan-hale'),mesh=a?.slot?.root?.getObjectByProperty('isSkinnedMesh',true),bound=nwCrossingRow(a?.westReceipt?.row),receipt=window.__citySharedResidents?.find(r=>r[0]==='rowan-hale');
   const old=mesh?.onAfterRender;let rig=false;if(mesh)mesh.onAfterRender=function(...q){old?.apply(this,q);if(q[1]===c.S&&q[2]===c.C)rig=true;};
   const carRow=window.__cityCurbCars?.rows?.find(q=>q[0]===bayId),car=window.__traffic?.loaners?.cars?.find(q=>q.publicId===bayId);let carHits=[],carDraw=[],hooks=[];
   if(car&&carRow&&carRow[1]>0&&Math.hypot(carRow[2]-hold.x,carRow[3]-hold.z)<.08&&Math.hypot(car.x-carRow[2],car.z-carRow[3])<.025){
    for(const m of c.S.getObjectByName('traffic')?.children||[]){if(!m.isInstancedMesh||!m.visible||!(m.name==='traffic-vehicles'||m.name.startsWith('street-fleet-')))continue;const v=m.instanceMatrix.array;
     for(let i=0;i<m.count;i++){const j=i*16;if(Math.hypot(v[j+12]-carRow[2],v[j+14]-carRow[3])<.025&&Math.abs(v[j+8]-Math.sin(carRow[4]))<.025&&Math.abs(v[j+10]-Math.cos(carRow[4]))<.025){const q={mesh:m.name,slot:i,pose:[v[j+12],v[j+14]]};carHits.push(q);const o=m.onAfterRender;m.onAfterRender=function(...args){o?.apply(this,args);if(args[1]===c.S&&args[2]===c.C)carDraw.push(q);};hooks.push([m,o]);}}
    }
   }
   let result;try{result=render.apply(this,args);}finally{if(mesh)mesh.onAfterRender=old;for(const [m,o] of hooks)m.onAfterRender=o;}
   if(a?.authorityBound&&bound&&trace.length<4096)trace.push({at:performance.now(),bound:bound.slice(),raw:receipt?.slice(),revision:a.sharedResidentRevision,x:a.x,z:a.z,distance:a.westVisualDistance,gait:a.walkWeight||0,tag:a.tag?.textContent,rig:!!mesh&&rig&&a.slot.root.visible&&!a.hidden,root:a.slot?.root.position.toArray(),local:window.__traffic?.sharedNWCrossing||null,carRow:carRow?.slice(0,6),carDraw:carHits.length===1&&carDraw.length===1?carDraw[0]:null,active:!!window.__cityWanted?.active});
   return result;
  };
 },{bayId:bay.id,hold:points[holdIndex]});
 return v;
}
async function commonNative(stage,dir,ms=12000){
 const due=Date.now()+ms;let last=[];
 while(Date.now()<due){
  const traces=await Promise.all(nativeViews.map(v=>v.p.evaluate(({stage,dir,curb,far,center})=>window.__nwTrace?.filter(q=>{
   const r=q.bound;if(!q.rig||q.active||q.revision!==r[6]||r[9]!==(stage==='reverse-clear'?'walk':stage)||r[11]!==dir||!q.root||Math.hypot(q.root[0]-q.x,q.root[2]-q.z)>.12)return false;
   if(stage==='wait')return q.carDraw&&q.carRow?.[1]>0&&Math.abs(q.distance-curb)<.28&&q.gait<.2&&q.tag?.includes('Waiting at the northwest crossing')&&!q.local;
   if(stage==='cross')return q.local&&Math.hypot(q.local.junction[0]-center.x,q.local.junction[1]-center.z)<.2&&q.distance>curb+.12&&q.distance<far-.12&&q.gait>.18&&q.tag?.includes('Crossing the northwest ring road');
   if(stage==='reverse-clear')return q.distance<=curb+.01&&q.distance>curb-3&&!q.local&&q.gait>.18&&q.tag?.includes('Returning to plaza beat');
   return Math.abs(q.distance-far)<.02&&!q.local&&q.gait<.2&&q.tag?.includes('Checking the northwest sidewalk');
  })||[],{stage,dir,curb:NW_CURB,far:NW_FAR,center:NW_JUNCTION})));
  last=traces;
  // Both native clients must have actually drawn the same accepted row; a
  // wire-only receipt, stale model or unrelated local pedestrian is not proof.
  for(const a of traces[0]){const b=traces[1].find(q=>q.bound[6]===a.bound[6]&&JSON.stringify(q.bound)===JSON.stringify(a.bound));if(b&&nativeViews.every(v=>v.rows.has(a.bound[6]))){const proof={stage,dir,revision:a.bound[6],frames:[a,b]};views.push(proof);console.log('two genuine native NW observations',JSON.stringify(proof));return proof;}}
  await delay(100);
 }
 console.log('NW native stage failed',JSON.stringify({stage,dir,counts:last.map(v=>v.length),traces:await Promise.all(nativeViews.map(v=>v.p.evaluate(()=>window.__nwTrace.slice(-15))))}));throw Error('actual native common rendered NW '+stage+' '+dir);
}

let reason=null;
try{
 const driver=raw('driver'),observer=raw('observer');
 await wait(()=>driver.w&&observer.w,'actual two socket welcomes');A.equal(driver.w.fightLayout.v,1773016600);A.equal(observer.w.room,driver.w.room);const desktop=await openNative(false),phone=await openNative(true);
 await wait(()=>{const r=officer(observer);return r?.[5]===1&&r[7]==='normal'&&r[1]>-2.95&&r[1]<-2.35&&r[3]===59&&Math.sin(r[4])>.9;},'actual officer departing on original ordinary plaza beat (outbound +X heading)',20000);
 const position={t:'p',x:bay.x+2.15*Math.cos(bay.yaw),y:0,z:bay.z-2.15*Math.sin(bay.yaw),r:bay.yaw,md:'w',layoutV:driver.w.fightLayout.v};
 send(driver,position);await delay(350);send(driver,{t:'wanted',op:'street-start',origin:{x:position.x,y:0,z:position.z},layoutV:position.layoutV});
 await wait(()=>driver.events.some(e=>e.t==='wanted'&&e.active&&e.id===driver.w.id),'active official gameplay lease driver');send(driver,position);await delay(350);send(driver,{t:'cv',op:'claim-active',id:bay.id});
 await wait(()=>driver.events.some(e=>e.t==='cv'&&e.op==='granted'&&e.id===bay.id),'real registered Comet curb-5 grant');await delay(1400);
 const sendPose=p=>send(driver,{...position,x:p.x,z:p.z,r:p.yaw,cv:[p.x,p.z,p.yaw]});
 let prev=null,lastIndex=0,lastSent=0;
 async function moveIndex(i,label='drive'){
   const p=points[i],targetAt=lastSent+245;if(lastSent&&stamp()<targetAt)await delay(targetAt-stamp());
   const now=stamp();sendPose(p);lastSent=now;
   const rr=await wait(()=>{if(driver.events.some(e=>e.ms>=now&&((e.t==='cv'&&e.op==='correct')||e.t==='wanted-correct')))throw Error('server correction for '+label+' at '+i+'; '+JSON.stringify(driver.events.slice(-2)));const a=row(observer),b=row(driver);return same(a,p,driver.w.id)&&same(b,p,driver.w.id)?a:null;},'accepted actual both snapshots '+i,5000);
   const g=gate(observer.s.cv),item={i,s:p.s,ms:now,rx:stamp(),row:rr.slice(0,6),gate:g};if(prev){item.distance=Math.hypot(rr[2]-prev.row[2],rr[3]-prev.row[3]);item.sweepIfReserved=clearCurbZoneSweep(bay.id,pose(prev.row),pose(rr),zone,.35);const dt=(item.ms-prev.ms)/1000,dyaw=Math.abs(Math.atan2(Math.sin(rr[4]-prev.row[4]),Math.cos(rr[4]-prev.row[4])));item.dt=dt;item.speed=item.distance/dt;item.yawRate=dyaw/dt;item.acceleration=(item.speed-(prev.speed||0))/dt;item.originalReach=(spec.max+.5)*Math.min(.65,dt)+.35;item.originalYawReach=2.6*Math.min(.65,dt)+.2;A.ok(item.distance<1.65&&item.distance<=item.originalReach&&dyaw<=item.originalYawReach&&item.speed<=6.9&&item.yawRate<=spec.turn+.05&&item.acceleration<=spec.accel+.05&&item.acceleration>=-17.05,'bounded real interval and physical car motion');}
   accepted.push(item);prev=item;lastIndex=i;return item;
 }
 async function advance(end){let step=0;while(lastIndex<end){const remaining=end-lastIndex;step=Math.min(8,step+1,remaining);while(step>1&&remaining<step*(step+1)/2)step--;await moveIndex(lastIndex+step);}}
 async function hold(index,fn){await moveIndex(index,'hold');let stop=false,error=null;const pulse=(async()=>{while(!stop){await delay(350);if(!stop)try{await moveIndex(index,'same accepted heartbeat');}catch(e){error=e;stop=true;}}})();try{await fn();if(error)throw error;}finally{stop=true;await pulse;}if(error)throw error;}
 await moveIndex(0,'original bay receipt');
 marks.push({phase:'original-bay',...accepted.at(-1)});A.ok(gate(observer.s.cv));
 await advance(entryIndex-8);
 A.ok(gate(observer.s.cv));marks.push({phase:'before-candidate',...accepted.at(-1)});
 await advance(holdIndex);
 A.equal(gate(observer.s.cv),false);const entered=accepted.find((r,i)=>i&&accepted[i-1].gate&&!r.gate);A.ok(entered&&!entered.sweepIfReserved,'same genuinely accepted entering move would be denied by explicit candidate reservation');marks.push({phase:'occupied',...accepted.at(-1),firstBlockedSweep:entered});
 await hold(holdIndex,async()=>{
   const waited=await wait(()=>{const r=nw(observer);return r?.[9]==='wait'&&r[11]===1?r:null;},'actual officer waits while real lease occupies NW zebra',16000);A.equal(waited[10],NW_CURB);await wait(()=>JSON.stringify(nw(driver))===JSON.stringify(waited),'both actual raw wait receipts');await commonNative('wait',1);marks.push({phase:'actual-npc-wait',row:waited,gate:false,lease:row(observer).slice(0,6)});
   const late=raw('late-join');await wait(()=>late.w&&row(late),'late socket welcome with actual occupied lease');A.equal(late.w.room,driver.w.room);A.ok(same(row(late),points[holdIndex],driver.w.id));A.equal(gate(late.s?.cv||late.w.cv),false);await wait(()=>JSON.stringify(nw(late))===JSON.stringify(waited),'actual late join same wait row');marks.push({phase:'late-join-occupied',ms:stamp(),row:row(late).slice(0,6),gate:false,id:late.w.id});
   await delay(1800);A.equal(gate(observer.s.cv),false);A.equal(gate(driver.s.cv),false);
 });
 await advance(clearIndex+3);A.ok(gate(observer.s.cv));const cleared=await wait(()=>{const r=nw(observer);return r?.[9]==='cross'&&r[11]===1?r:null;},'real NW reservation after genuine lease clears',5000);marks.push({phase:'actual-npc-grant',row:cleared,lease:row(observer).slice(0,6),gate:true});
 // Genuine real API reentry, no forged state: ordinary reverse from
 // accepted clear pose into the proposed footprint while officer crosses.
 await delay(350);const correctionAt=stamp(),before=row(observer).slice(0,6),attempt=points[clearIndex-2];sendPose(attempt);
 const correction=await wait(()=>driver.events.find(e=>e.ms>=correctionAt&&e.t==='cv'&&e.op==='correct'&&e.id===bay.id),'actual server rejects swept reentry',5000);
 A.deepEqual(row(observer).slice(0,6),before);A.ok(close(correction.pose[0],before[2])&&close(correction.pose[1],before[3])&&close(correction.pose[2],before[4]));marks.push({phase:'actual-denied-reentry',row:nw(observer),attempt,lease:before,correction,gate:true});
 driver.expectedCorrectionAt=correction.ms;
 // Resume clear forward movement from the unchanged accepted pose.
 lastSent=stamp();await advance(points.length-1);A.ok(gate(observer.s.cv));marks.push({phase:'driven-clear',...accepted.at(-1)});
 send(driver,{t:'cv',op:'release',id:bay.id});const released=await wait(()=>{const r=row(observer);return r&&r[1]===0?r:null;},'actual lease release after driving clear');A.ok(gate(observer.s.cv));marks.push({phase:'released',ms:stamp(),row:released.slice(0,6),gate:true});
 A.equal(driver.events.filter(e=>e.t==='cv'&&e.op==='correct').length,1);A.ok(!driver.events.some(e=>e.t==='wanted-correct'||e.t==='wanted'&&e.why==='caught'));
 const far=await wait(()=>{const r=nw(observer);return r?.[9]==='far-rest'?r:null;},'real completed forward crossing',15000);A.equal(far[10],NW_FAR);marks.push({phase:'actual-far',row:far});await commonNative('cross',1);await commonNative('far-rest',1);
 const rev=await wait(()=>{const r=nw(observer);return r?.[9]==='cross'&&r[11]===-1?r:null;},'real reverse crossing',12000);marks.push({phase:'actual-reverse',row:rev});await commonNative('cross',-1);await commonNative('reverse-clear',-1);
 const home=await wait(()=>{const r=nw(observer);return r?.[9]==='home'?r:null;},'actual reverse returns to original beat',60000);A.equal(home[10],0);marks.push({phase:'actual-home',row:home});
 await wait(()=>officer(observer)?.length===8,'ordinary beat restored',5000);
 A.equal(views.length,5);A.ok(nativeViews.every(v=>v.errors.length===0));A.equal(accepted[0].i,0);A.equal(accepted.at(-1).i,points.length-1);A.ok(accepted.slice(1).every((q,i)=>q.i>=accepted[i].i&&q.i-accepted[i].i<=8));const actualDistance=accepted.reduce((n,q)=>n+(q.distance||0),0);A.ok(Math.abs(actualDistance-route.distance)<.2,'complete genuine cumulative route without teleport');const sol=raw('solana','solana'),sui=raw('sui','sui');await wait(()=>sol.w&&sui.w,'other-chain actual welcome');A.ok(!sol.w.residents&&!sui.w.residents&&!sol.w.curbVehicles&&!sui.w.curbVehicles);
 // Real empty-room cleanup, not a fake reset command. The independent
 // canonical courier may persist, but NW must have no stale lease or row.
 for(const b of browsers)await b.close();for(const c of sockets)c.ws.close();await wait(()=>sockets.every(c=>c.ws.readyState===WebSocket.CLOSED),'actual sockets close');await delay(600);
 const fresh=raw('fresh-room');await wait(()=>fresh.w,'new actual XRPL welcome');A.ok(!fresh.w.cv?.length&&!fresh.w.residents?.some(nwCrossingRow));marks.push({phase:'clean-new-room',residents:fresh.w.residents,leases:fresh.w.cv});
 console.log('genuine accepted curb lease path',JSON.stringify({room:driver.w.room,id:driver.w.id,accepted:accepted.length,pathMeters:route.distance,marks,corrections:1}));
}catch(e){reason=String(e.stack||e);console.error(reason);for(const v of nativeViews){try{console.log('native failure last completed rows',JSON.stringify({touch:v.touch,rows:await v.p.evaluate(()=>window.__nwTrace?.slice(-15)||[])}));}catch{}}throw e;}finally{
 const data={scope:'actual guarded local server, explicitly enabled NW preview, real accepted curb lease and actual reservation veto, no production activation',reason,routeDistance:route?.distance,accepted,marks,seenNW,sockets:sockets.map(c=>({name:c.name,w:c.w&&{id:c.w.id,room:c.w.room,layoutV:c.w.fightLayout?.v},events:c.events,rows:c.rows.length})),views};
 fs.writeFileSync(out,JSON.stringify(data,null,2));sockets.forEach(c=>c.ws.close());for(const b of browsers)await b.close().catch(()=>{});
}
