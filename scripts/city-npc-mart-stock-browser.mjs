// Actual XRPL room authority, real salary/duty, known occupied curb lease and
// two observers. Optional native observations use the real browser renderer.
// No NPC position injection, clock speed-up or balance seed. One actual
// server-only finite fictional SKU acquisition at the accepted counter.
import A from 'node:assert/strict';
import WebSocket from 'ws';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';
import {MART_CURB,MART_FAR,MART_END,martVisitRow,martPoint} from '../client/js/city-officer-mart-visit-core.mjs';
import {MART_LOCATION} from '../client/js/city-aion-mart-core.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8395').origin;A.equal(new URL(base).hostname,'127.0.0.1');
const native=process.env.MART_STOCK_NATIVE==='1',shots=process.env.MART_STOCK_SHOTS;
const bagProof=process.env.MART_BAG_PROOF==='1';if(bagProof)A.ok(native&&shots,'bag proof requires actual native renderer and captures');
if(shots)mkdirSync(shots,{recursive:true});
const sockets=[],browsers=[],views=[],delay=ms=>new Promise(r=>setTimeout(r,ms));
const send=(c,m)=>c.ws.send(JSON.stringify(m)),officer=m=>m?.residents?.find(r=>r[0]==='rowan-hale');
async function wait(fn,why,ms=120000){const due=Date.now()+ms;while(Date.now()<due){const v=fn();if(v)return v;await delay(40);}A.fail(why);}
function packet(c,m){
 if(m.t==='w')c.w=m;if(m.t==='s')c.s=m;
 if(m.aionEconomy)c.economy=m.aionEconomy;
 if(m.aionMartStock){
  if(c.stock?.owned===0&&m.aionMartStock.owned===1)c.awaitCounter=true;
  c.stock=m.aionMartStock;
 }
 const r=officer(m);if(r){c.rows.set(r[6],r);if(c.awaitCounter&&m.t==='s'){c.firstStockRow=r;c.awaitCounter=false;}}

 if(m.civic)c.civic=m.civic;
 if(['wanted','cv','wanted-correct'].includes(m.t))c.events.push(m);
}
function raw(city='xrpl'){
 const c={ws:new WebSocket(base.replace(/^http/,'ws')+'/?mode=city&city='+city),closed:false,rows:new Map(),events:[]};sockets.push(c);
 c.ws.on('close',()=>c.closed=true);c.ws.on('message',payload=>packet(c,JSON.parse(payload)));return c;
}
const ground=(c,x,z)=>({t:'p',x,y:0,z,r:0,md:'w',layoutV:c.w.fightLayout.v});
const lease=c=>c.s?.cv?.find(r=>r[0]==='curb-2');
async function open(touch){
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});browsers.push(b);
 const ctx=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.6,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const p=await ctx.newPage(),v={p,ctx,touch,rows:new Map(),events:[],errors:[]};views.push(v);
 p.on('pageerror',e=>v.errors.push(e.message));
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{packet(v,JSON.parse(payload));}catch{}});});
 // Two passive observers on either side of the actual open mart aisle,
 // looking along the final route, rather than only at its endpoint across
 // the room. Their ordinary follow cameras must see the approach before
 // a potentially slow renderer tests it; no actor/camera mutation.
 const yaw=MART_LOCATION.anchor.yaw,x=touch?1.82:3.2,z=3.4;
 const pos=[MART_LOCATION.anchor.x+x*Math.cos(yaw)+z*Math.sin(yaw),MART_LOCATION.anchor.z-x*Math.sin(yaw)+z*Math.cos(yaw),yaw-Math.PI+(touch?-.12:.12)].join(',');
 await p.goto(base+'/?'+new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,traffic:'1',traffictest:''}),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityCitizens?.ready&&window.__traffic?.ready&&window.__cityCitizens.agents.some(a=>a.named?.id==='rowan-hale'&&a.authorityBound)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 A.ok(await p.evaluate(()=>window.__cityLife.aionMartLocation?.()?.id==='mart'),'actual native canonical store geometry binds before trip');
 A.deepEqual(await p.evaluate(()=>window.__cityAionMartStock),v.stock,'actual game receipt consumer exposes only validated read-only stock');
 A.equal(v.stock.owned,0);
 if(bagProof)A.equal(await p.evaluate(()=>window.__city.S.getObjectsByProperty('name','aion-owned-mart-supplies').length),0,'actual no owned bag before purchase');
 // Certify a contiguous 5.5m of the actual final aisle (about 4.8s at
 // the real walking pace) and endpoint, not just a narrow camera glimpse
 // that a software-rendered frame could entirely miss. Use the actual
 // mounted shop's solid boxes, honest native camera and normal low rig budget.
 const approachPoints=Array.from({length:23},(_,i)=>martPoint(MART_END-5.5+i*.25));
 // Playwright polls the immediate return value, not an async predicate's
 // resolved truthiness. Import once and keep the actual geometry test sync;
 // a transient false must keep polling, never become a false JSHandle.
 await p.evaluate(async()=>{
   const T=await import('three'),{shopOccludes}=await import('/js/walk-in-shop-core.mjs');
   window.__martAimProof=({counter,points})=>{
     const c=window.__city,layout=window.__cityLife?.shops?.find(s=>s.id==='mart')?.layout,budget=window.__cityCitizens?.stats?.budget;
     if(!layout||budget?.nearR!==14||!c?.C||!c?.P?.pos||!Array.isArray(points)||points.length!==23)return false;
     c.C.updateMatrixWorld(true);
     const cam=c.C.position,player=c.P.pos.toArray(),camera=cam.toArray(),yaw=c.input?.yp?.yaw;
     const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
     const within=ndc=>finite3(ndc)&&Math.abs(ndc[0])<.95&&Math.abs(ndc[1])<.95&&Math.abs(ndc[2])<1;
     if(!finite3(player)||!finite3(camera)||!Number.isFinite(yaw)||![counter.x,counter.z,...points.flatMap(p=>[p.x,p.z])].every(Number.isFinite))return false;
     const q=new T.Vector3(counter.x,1.4,counter.z).project(c.C).toArray();
     const summary=points.map(p=>{
       const body=[1.1,1.7].map(y=>new T.Vector3(p.x,y,p.z)),ndc=body.map(v=>v.clone().project(c.C).toArray());
       return {x:p.x,z:p.z,distance:Math.hypot(p.x-cam.x,p.z-cam.z),visible:body.every(v=>!shopOccludes(layout,cam,v)),ndc};
     });
     if(!within(q)||summary.some(p=>!p.visible||!Number.isFinite(p.distance)||p.distance>=budget.nearR-.15||p.ndc.some(n=>!within(n))))return false;
     return {ndc:q,player,camera,yaw,nearR:budget.nearR,points:summary.length,maxRadius:Math.max(...summary.map(p=>p.distance)),maxNdcX:Math.max(...summary.flatMap(p=>p.ndc.map(n=>Math.abs(n[0])))),summary};
   };
 });
 const aimArgs={counter:MART_LOCATION.counter,points:approachPoints};
 const aim=await p.waitForFunction(args=>window.__martAimProof?.(args)||false,aimArgs,{timeout:15000}).then(h=>h.jsonValue());
 const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
 const within=ndc=>finite3(ndc)&&Math.abs(ndc[0])<.95&&Math.abs(ndc[1])<.95&&Math.abs(ndc[2])<1;
 A.ok(aim&&typeof aim==='object'&&within(aim.ndc)&&finite3(aim.player)&&finite3(aim.camera)&&Number.isFinite(aim.yaw)&&aim.nearR===14&&aim.points===23&&Array.isArray(aim.summary)&&aim.summary.length===23,'structured actual 5.5m approach aisle and counter proof');
 for(const [i,point] of aim.summary.entries()){
   A.equal(point.x,approachPoints[i].x);A.equal(point.z,approachPoints[i].z);
   A.ok(point.visible===true&&Number.isFinite(point.distance)&&point.distance>=0&&point.distance<aim.nearR-.15&&Array.isArray(point.ndc)&&point.ndc.length===2&&point.ndc.every(within),'actual unobstructed body projection and native radius at aisle point '+i);
 }
 A.equal(aim.maxRadius,Math.max(...aim.summary.map(p=>p.distance)));A.equal(aim.maxNdcX,Math.max(...aim.summary.flatMap(p=>p.ndc.map(n=>Math.abs(n[0])))));
 console.log('actual counter and contiguous aisle camera preflight',JSON.stringify({touch,...aim}));
 await p.evaluate(()=>{delete window.__martAimProof;});

 await p.evaluate(async ({counter,end,far,capture,bagProof})=>{
  const T=await import('three'),{shopOccludes}=await import('/js/walk-in-shop-core.mjs'),layout=window.__cityLife.shops.find(s=>s.id==='mart').layout;
  const trace=window.__martTrace=[],city=window.__city,composer=city.comp,render=composer.render,captures=new Map();
  const bodyVisible=q=>{
   const cam=city.C.position,budget=window.__cityCitizens.stats?.budget;
   if(budget?.nearR!==14||Math.hypot(q.x-cam.x,q.z-cam.z)>=budget.nearR)return false;
   return [1.1,1.7].every(y=>{const p=new T.Vector3(q.x,y,q.z),n=p.clone().project(city.C);return !shopOccludes(layout,cam,p)&&n.toArray().every(Number.isFinite)&&Math.abs(n.x)<.98&&Math.abs(n.y)<.98&&Math.abs(n.z)<1;});
  };
  // The compositor can draw the previously bound row after the socket has
  // received a newer route row, including the real counter arrival while
  // the most recent bound simulation pose is still walking. Both receipts
  // must advance monotonically on the same trip, never a reverse or stale row.
  const walking=q=>q?.rig&&q.approachVisible&&q.gait>.1&&q.distance>far&&q.distance<end-.3&&!q.active&&q.root&&Math.hypot(q.root[0]-q.x,q.root[2]-q.z)<.1&&q.tag?.includes('Walking to the mart')&&q.boundReceipt?.[6]===q.revision&&q.boundReceipt[8]==='aion-north-mart'&&q.boundReceipt[9]==='walk'&&q.boundReceipt[11]===1&&q.receipt?.[6]>=q.revision&&q.receipt[8]==='aion-north-mart'&&q.receipt[11]===1&&q.receipt[10]>=q.boundReceipt[10]&&((q.receipt[9]==='walk'&&q.receipt[5]===1)||(q.receipt[9]==='counter'&&q.receipt[5]===0&&q.receipt[6]>q.revision&&q.receipt[10]===end))&&q.distance<=q.boundReceipt[10]+.01;
  // A server arrival receipt changes the activity label before a slow
  // renderer's bounded walking pose reaches the destination. Only the same
  // completed frame that proves receipt, rig, actual position and passive
  // state can satisfy the native arrival assertion.
  const qualified=(q,rev)=>q.revision===rev&&q.rig&&q.tag?.includes('At the mart counter')&&(!bagProof||(q.bag?.drawn&&q.bag.anchorGap<.02&&q.bag.receipt.visitSeq===q.economy?.state.accounts['rowan-hale'].lastVisit?.visitSeq))&&
   q.receipt?.[6]===rev&&q.receipt[8]==='aion-north-mart'&&q.receipt[9]==='counter'&&q.receipt[5]===0&&q.receipt[10]===end&&q.receipt[11]===1&&
   q.stock?.owned===1&&q.economy?.state.revision===2&&Math.hypot(q.x-counter.x,q.z-counter.z)<.5&&q.root&&Math.hypot(q.root[0]-q.x,q.root[2]-q.z)<.1&&!q.active;
  window.__martReadCounter=rev=>{
   const frame=trace.find(q=>qualified(q,rev));
   return frame?{counter:frame,trace:trace.slice()}:null;
  };
  window.__martCounterCapture=rev=>captures.get(rev)||null;
  const returning=q=>q?.rig&&q.approachVisible&&q.gait>.1&&q.tag?.includes('Returning to plaza beat')&&q.boundReceipt?.[6]===q.revision&&q.boundReceipt[11]===-1&&q.boundReceipt[9]==='walk'&&q.bag?.drawn&&q.bag.visible&&q.bag.anchorGap<.02&&q.stock?.owned===1&&q.distance>end-5.5&&q.distance<end-.8;
  window.__martBagReturn=()=>trace.find(returning)||null;
  composer.render=function(...args){
   const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='rowan-hale'),mesh=a?.slot?.root?.getObjectByProperty('isSkinnedMesh',true),old=mesh?.onAfterRender;let drawn=false;
   if(mesh)mesh.onAfterRender=function(...args){drawn=true;old?.apply(this,args);};
   const hand=bagProof?a?.slot?.bones?.handR:null,bag=hand?.getObjectByName('aion-owned-mart-supplies'),bagBody=bag?.getObjectByName('mart-paper-sack'),bagOld=bagBody?.onAfterRender;let bagDrawn=false;
   if(bagBody)bagBody.onAfterRender=function(...args){bagDrawn=true;bagOld?.apply(this,args);};
   let result;try{result=render.apply(this,args);}finally{if(mesh)mesh.onAfterRender=old;if(bagBody)bagBody.onAfterRender=bagOld;}
   if(a?.authorityBound&&trace.length<4096){
    const receipt=window.__citySharedResidents?.find(r=>r[0]==='rowan-hale');
    const q={at:window.__cityCitizens.socialFrameAt,completedAt:performance.now(),revision:a.sharedResidentRevision,x:a.x,z:a.z,distance:a.westVisualDistance,gait:a.walkWeight||0,tag:a.tag?.textContent,rig:!!mesh&&drawn&&a.slot.root.visible,root:a.slot?.root.position.toArray(),active:!!window.__cityWanted?.active,localCross:window.__traffic?.sharedNorthCrossing||null,receipt:receipt?.slice()||null,boundReceipt:a.westReceipt?.row.slice()||null,stock:window.__cityAionMartStock?structuredClone(window.__cityAionMartStock):null,economy:window.__cityAionEconomy?structuredClone(window.__cityAionEconomy):null};
    if(bagProof&&bag){const pos=bag.getWorldPosition(new T.Vector3()),anchor=hand.localToWorld(new T.Vector3(0,.055,0)),center=bagBody.localToWorld(new T.Vector3(0,-.17,0)),ndc=center.clone().project(city.C).toArray();q.bag={drawn:bagDrawn,attached:bag.parent===hand,anchorGap:pos.distanceTo(anchor),receipt:structuredClone(bag.userData.receipt),visible:!shopOccludes(layout,city.C.position,center)&&ndc.every(Number.isFinite)&&Math.abs(ndc[0])<.98&&Math.abs(ndc[1])<.98&&Math.abs(ndc[2])<1,ndc};}
    if(q.rig&&q.distance>far&&q.distance<end-.3)q.approachVisible=bodyVisible(q);
    const previous=trace.at(-1);trace.push(q);
    // Save the actual matching compositor frame, not a later screenshot
    // after the fixed server-side counter pause has ended. Asynchronous
    // bitmap copy keeps the gameplay frame and authority clock untouched.
    const approachFrame=walking(previous)&&walking(q)&&q.completedAt>previous.completedAt&&q.distance>previous.distance+.02;
    const captureKey=qualified(q,q.revision)?q.revision:approachFrame?'approach':bagProof&&returning(q)?'bag-return':null;
    if(capture&&captureKey!==null&&!captures.has(captureKey)){
     const source=city.R.domElement;
     captures.set(captureKey,createImageBitmap(source).then(bitmap=>{
      const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
      const sample=document.createElement('canvas');sample.width=32;sample.height=32;
      const ctx=sample.getContext('2d',{willReadFrequently:true});
      try{
       canvas.getContext('2d').drawImage(bitmap,0,0);ctx.drawImage(bitmap,0,0,32,32);
       const px=ctx.getImageData(0,0,32,32).data,colors=new Set();
       for(let i=0;i<px.length;i+=4)if(px[i+3])colors.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));
       return {png:canvas.toDataURL('image/png'),gpuColors:colors.size,completedAt:q.completedAt,revision:q.revision};
      }finally{bitmap.close();}
     }).catch(()=>null));
    }
   }
   return result;
  };
 },{counter:MART_LOCATION.counter,end:MART_END,far:MART_FAR,capture:!!shots,bagProof});
 console.log('native passive actual mart view ready',JSON.stringify({touch,row:officer(v.w)}));return v;
}
let keep;
try{
 const observers=[raw(),raw()],actor=raw(),driver=raw(),sol=raw('solana'),sui=raw('sui');
 await wait(()=>[...observers,actor,driver,sol,sui].every(c=>c.w&&c.s),'actual rooms welcome/snapshot');
 for(const c of observers){
  A.equal(c.economy.state.revision,0);A.equal(c.economy.state.accounts['rowan-hale'].cash,0);A.equal(c.economy.shopAuthority,false);
  A.equal(c.stock.schema,'burn-city-aion-mart-stock/1');A.equal(c.stock.sku,'mart-supplies-pack');A.equal(c.stock.stock,8);A.equal(c.stock.owned,0);A.equal(c.stock.publicPurchaseAuthority,false);
 }
 // There is no game-client public purchase action. An invented local packet
 // cannot change finite stock, ownership or fictional balances.
 send(observers[0],{t:'aion-purchase',npc:'rowan-hale',sku:'mart-supplies-pack',price:6,quantity:1});
 await delay(500);A.equal(observers[0].stock.owned,0);A.equal(observers[0].economy.state.revision,0);
 A.ok(!officer(sol.w)&&!officer(sui.w));A.equal(sol.economy,undefined);A.equal(sui.economy,undefined);A.equal(sol.stock,undefined);A.equal(sui.stock,undefined);
 if(native)await Promise.all([open(false),open(true)]);
 const bay=CITY_CURB_FLEET[2],p=ground(driver,bay.x+2.15*Math.cos(bay.yaw),bay.z-2.15*Math.sin(bay.yaw));
 send(driver,p);await delay(500);send(driver,{t:'wanted',op:'street-start',origin:{x:p.x,y:p.y,z:p.z},layoutV:p.layoutV});
 await wait(()=>driver.events.some(e=>e.t==='wanted'&&e.active&&e.id===driver.w.id),'actual active lease driver');console.log('actual active lease driver ready');
 send(driver,p);await delay(500);send(driver,{t:'cv',op:'claim-active',id:bay.id});await wait(()=>driver.events.some(e=>e.t==='cv'&&e.op==='granted'&&e.id===bay.id),'actual occupied north sedan lease');console.log('actual north curb lease granted');
 await delay(1400);
 const drive=(x,z)=>send(driver,{...p,x,z,cv:[x,z,bay.yaw]});
 drive(4.1,67.5);await delay(650);await wait(()=>Math.abs(lease(observers[0])?.[3]-67.5)<.05,'first actual accepted lease move');
 drive(4.1,62);await delay(650);await wait(()=>Math.abs(lease(observers[0])?.[3]-62)<.05,'actual lease occupies north zebra');
 keep=setInterval(()=>drive(4.1,62),350);
 // Real active resident confrontation with genuine fresh accepted walk pose.
 const foot=ground(actor,2.8,55.8);send(actor,foot);await delay(500);send(actor,{t:'wanted',op:'street-start',origin:{x:foot.x,y:foot.y,z:foot.z},layoutV:foot.layoutV});
 await wait(()=>actor.events.some(e=>e.t==='wanted'&&e.active&&e.id===actor.w.id),'actual active civic actor');
 send(actor,foot);await delay(700);send(actor,{t:'wanted',op:'resident-confront',npc:'dex',layoutV:foot.layoutV});
 await wait(()=>actor.events.some(e=>e.t==='wanted'&&e.why==='resident-confront'),'actual accepted resident event');console.log('actual civic confrontation accepted');
 const earned=await wait(()=>{const a=observers[0].economy;return a?.state.revision===1?a:null;},'actual existing accepted completed duty salary',30000);
 A.equal(earned.state.accounts['rowan-hale'].bank,24);A.equal(earned.state.accounts['rowan-hale'].cash,6);A.equal(earned.state.businesses.mart,0);
 await wait(()=>observers[1].economy?.state.revision===1,'second actual observer salary');A.deepEqual(observers[1].economy,earned);A.equal(observers[0].stock.owned,0);A.equal(observers[1].stock.owned,0);
 const waited=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='wait'&&r[11]===1?r:null;},'actual shared officer waits at north curb',30000);
 A.equal(waited[10],MART_CURB);A.equal(waited[5],0);
 await wait(()=>observers[1].rows.has(waited[6]),'same wait revision');A.deepEqual(observers[1].rows.get(waited[6]),waited);
 await delay(1200);A.deepEqual(officer(observers[0].s),waited);for(const c of observers){A.deepEqual(c.economy,earned);A.equal(c.stock.owned,0);}
 console.log('actual earned salary and same occupied wait',JSON.stringify({earned:earned.state.accounts['rowan-hale'],waited,lease:lease(observers[0])}));
 clearInterval(keep);keep=null;await delay(600);drive(9.2,62);await wait(()=>Math.abs(lease(observers[0])?.[2]-9.2)<.05,'actual lease clears north zebra',5000);
 const admitted=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='cross'&&r[11]===1?r:null;},'real north crossing admitted');
 const grant=lease(observers[0]).slice(0,6),events=driver.events.length;await delay(500);drive(4.1,62);
 await wait(()=>driver.events.slice(events).some(e=>e.t==='cv'&&e.op==='correct'&&e.id===bay.id),'north reservation rejects actual conflicting lease');
 A.deepEqual(lease(observers[0]).slice(0,6),grant);keep=setInterval(()=>drive(9.2,62),350);
 const arrived=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='counter'?r:null;},'actual same officer reaches existing mart counter',50000);
 A.equal(arrived[10],MART_END);A.equal(arrived[5],0);A.ok(Math.hypot(arrived[1]-MART_LOCATION.counter.x,arrived[3]-MART_LOCATION.counter.z)<.02);
 await wait(()=>observers[1].rows.has(arrived[6]),'actual second peer same counter');A.deepEqual(observers[1].rows.get(arrived[6]),arrived);
 const bought=await wait(()=>{const a=observers[0].economy;return a?.state.revision===2&&observers[0].stock?.owned===1?a:null;},'actual durable counter settlement and ownership',8000);
 await wait(()=>observers[1].economy?.state.revision===2&&observers[1].stock?.owned===1,'second identical stock and credit receipt',8000);
 const inventory=observers[0].stock;
 for(const c of observers){A.deepEqual(c.economy,bought);A.deepEqual(c.stock,inventory);A.deepEqual(c.firstStockRow,arrived,'first authoritative row after settlement is exact stationary counter');}
 A.equal(bought.state.accounts['rowan-hale'].cash,0);A.equal(bought.state.accounts['rowan-hale'].bank,24);A.equal(bought.state.accounts['rowan-hale'].spent,6);A.equal(bought.state.businesses.mart,6);A.equal(bought.shopAuthority,false);A.equal(inventory.stock,7);A.equal(inventory.owned,1);A.equal(inventory.publicPurchaseAuthority,false);
 console.log('actual atomic fictional counter acquisition',JSON.stringify({arrived,account:bought.state.accounts['rowan-hale'],business:bought.state.businesses.mart,inventory}));

 if(native){
  await Promise.all(views.map(async v=>{
   let snapshot;
   try{
    snapshot=await v.p.waitForFunction(rev=>window.__martReadCounter?.(rev),arrived[6],{timeout:12000}).then(h=>h.jsonValue());
   }catch(e){console.log('counter native diagnostic',JSON.stringify({touch:v.touch,trace:await v.p.evaluate(()=>({player:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),rows:window.__martTrace.slice(-80)}))}));if(shots)await v.p.screenshot({path:shots+'/'+(v.touch?'phone':'desktop')+'-counter-failed.png'}).catch(()=>{});throw e;}
   const {trace,counter}=snapshot;
   const firstTagged=trace.find(q=>q.revision===arrived[6]&&q.rig&&q.tag?.includes('At the mart counter'));
   const gap=q=>Math.hypot(q.x-MART_LOCATION.counter.x,q.z-MART_LOCATION.counter.z);
   A.ok(firstTagged&&trace.every((q,i)=>!i||q.completedAt>=trace[i-1].completedAt),'actual completed native trace chronological');
   A.ok(gap(counter)<.5);A.ok(counter.root&&Math.hypot(counter.root[0]-counter.x,counter.root[2]-counter.z)<.1);A.ok(!counter.active);
   A.deepEqual(counter.receipt,arrived,'exact authority still at counter in the matching rendered frame');
   A.deepEqual(counter.stock,inventory,'actual rendered counter frame has exact owned SKU receipt');A.deepEqual(counter.economy,bought,'actual rendered counter frame has exact settled fictional credits');
   if(bagProof){A.ok(trace.filter(q=>q.stock?.owned===0).length>0&&trace.filter(q=>q.stock?.owned===0).every(q=>!q.bag),'no visual ownership before accepted stock frame');A.ok(counter.bag?.drawn&&counter.bag.attached&&counter.bag.anchorGap<.02);A.deepEqual(counter.bag.receipt,{sku:inventory.sku,owned:inventory.owned,visitSeq:bought.state.accounts['rowan-hale'].lastVisit.visitSeq,arrivedAt:bought.state.accounts['rowan-hale'].lastVisit.arrivedAt});console.log('actual receipt-bound bag counter draw',JSON.stringify({touch:v.touch,bag:counter.bag}));}
   await v.p.waitForFunction(()=>window.__cityAionMartStock?.owned===1&&window.__cityAionEconomy?.state.revision===2,null,{timeout:8000});
   const visibleStock=await v.p.evaluate(()=>({stock:window.__cityAionMartStock,economy:window.__cityAionEconomy}));
   A.deepEqual(visibleStock.stock,inventory);A.deepEqual(visibleStock.economy,bought);
   console.log('actual counter visual arrival gap',JSON.stringify({touch:v.touch,first:gap(firstTagged),matched:gap(counter),firstAt:firstTagged.completedAt,matchedAt:counter.completedAt,revision:counter.revision}));
   A.deepEqual(v.rows.get(arrived[6]),arrived);
   const visibleApproach=q=>q?.rig&&q.approachVisible&&q.gait>.1&&q.distance>MART_FAR&&q.distance<MART_END-.3&&!q.active&&q.root&&Math.hypot(q.root[0]-q.x,q.root[2]-q.z)<.1&&q.tag?.includes('Walking to the mart')&&q.boundReceipt?.[6]===q.revision&&q.boundReceipt[8]==='aion-north-mart'&&q.boundReceipt[9]==='walk'&&q.boundReceipt[11]===1&&q.receipt?.[6]>=q.revision&&q.receipt[8]==='aion-north-mart'&&q.receipt[11]===1&&q.receipt[10]>=q.boundReceipt[10]&&((q.receipt[9]==='walk'&&q.receipt[5]===1)||(q.receipt[9]==='counter'&&q.receipt[5]===0&&q.receipt[6]>q.revision&&q.receipt[10]===MART_END))&&q.distance<=q.boundReceipt[10]+.01&&q.completedAt<counter.completedAt;
   const approaches=trace.filter(visibleApproach);
   const consecutive=trace.findIndex((q,i)=>i>0&&visibleApproach(trace[i-1])&&visibleApproach(q)&&q.completedAt>trace[i-1].completedAt&&q.distance>trace[i-1].distance+.02);
   console.log('actual native approach frame evidence',JSON.stringify({touch:v.touch,qualifying:approaches.map(q=>({revision:q.revision,latestRevision:q.receipt[6],latestPhase:q.receipt[9],distance:q.distance,gait:q.gait,completedAt:q.completedAt})),consecutive,near:trace.filter(q=>q.distance>MART_END-6&&q.distance<MART_END).map(q=>({distance:q.distance,revision:q.revision,rig:q.rig,visible:q.approachVisible,tag:q.tag,gait:q.gait,receipt:q.receipt,boundReceipt:q.boundReceipt,active:q.active,root:q.root,x:q.x,z:q.z,rootGap:q.root&&Math.hypot(q.root[0]-q.x,q.root[2]-q.z)}))}));
   A.ok(trace.some(q=>q.rig&&q.gait>.1&&q.distance>MART_FAR&&q.distance<MART_END-.3),'actual rig visible approaching mart');
   A.ok(consecutive>0,'at least two consecutive completed drawn, unobstructed native approach frames moving along actual route');
   for(const q of approaches){
     A.deepEqual(v.rows.get(q.revision),q.boundReceipt);A.deepEqual(observers[0].rows.get(q.revision),q.boundReceipt);
     A.deepEqual(v.rows.get(q.receipt[6]),q.receipt);A.deepEqual(observers[0].rows.get(q.receipt[6]),q.receipt);
     A.ok(martVisitRow(q.boundReceipt)&&martVisitRow(q.receipt)&&q.receipt[10]>=q.boundReceipt[10]&&q.boundReceipt[6]<=q.receipt[6]&&q.completedAt<counter.completedAt,'both exact route receipts monotonic before actual completed counter frame');
     const pt=martPoint(q.distance,1);A.ok(Math.hypot(q.x-pt.x,q.z-pt.z)<.1,'actual drawn rig follows canonical route');
   }
   if(shots){
    const walkFrame=trace[consecutive],walkImage=await v.p.evaluate(()=>window.__martCounterCapture('approach'));
    A.ok(walkImage?.png?.startsWith('data:image/png;base64,')&&walkImage.gpuColors>8,'actual matching GPU approach image');A.equal(walkImage.revision,walkFrame.revision);A.equal(walkImage.completedAt,walkFrame.completedAt);
    writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-approach.png',Buffer.from(walkImage.png.split(',')[1],'base64'));
   }
   A.ok(trace.some(q=>q.localCross&&Math.hypot(q.localCross.junction[0],q.localCross.junction[1]-62)<.2&&v.rows.get(q.localCross.revision)?.[9]==='cross'),'same actual north crossing reaches each local native traffic graph');
   A.deepEqual(v.errors,[]);console.log('actual native counter',JSON.stringify({touch:v.touch,counter}));
   if(shots){
    const frame=await v.p.evaluate(rev=>window.__martCounterCapture(rev),counter.revision);
    A.ok(frame?.png?.startsWith('data:image/png;base64,')&&frame.gpuColors>8,'actual matching GPU counter frame is nonblank');
    A.equal(frame.revision,counter.revision);A.equal(frame.completedAt,counter.completedAt);
    writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-counter.png',Buffer.from(frame.png.split(',')[1],'base64'));
    console.log('actual matched compositor counter image',JSON.stringify({touch:v.touch,revision:frame.revision,gpuColors:frame.gpuColors,completedAt:frame.completedAt}));
   }
  }));
 }
 clearInterval(keep);keep=null;driver.ws.close();await wait(()=>driver.closed,'actual lease-holder disconnect');
 const crossedBack=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='cross'&&r[11]===-1?r:null;},'actual reverse crossing',50000);
 const home=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='home'?r:null;},'actual returned original beat endpoint',50000);A.equal(home[10],0);A.deepEqual(home.slice(1,4),[-3,0,59]);
 await wait(()=>observers[1].rows.has(home[6]),'second observer same return');A.deepEqual(observers[1].rows.get(home[6]),home);
 let prev=null,common=0;for(const r of observers[0].rows.values()){if(!martVisitRow(r))continue;if(prev)A.ok(Math.abs(r[10]-prev[10])<=.6);prev=r;if(observers[1].rows.has(r[6])){A.deepEqual(observers[1].rows.get(r[6]),r);common++;}}A.ok(common>50);
 for(const c of [...observers,...views]){A.deepEqual(c.economy,bought,'exact single purchase, no return debit');A.deepEqual(c.stock,inventory);A.ok(!c.events.some(e=>e.active&&e.id===c.w.id),'passive observers remain passive');}
 A.ok(!officer(sol.s)&&!officer(sui.s));A.equal(sol.economy,undefined);A.equal(sui.economy,undefined);A.equal(sol.stock,undefined);A.equal(sui.stock,undefined);
 if(native)for(const v of views){const current=await v.p.evaluate(()=>({economy:window.__cityAionEconomy,stock:window.__cityAionMartStock}));A.deepEqual(current.economy,bought);A.deepEqual(current.stock,inventory);}
 if(bagProof)for(const v of views){const frame=await v.p.waitForFunction(()=>window.__martBagReturn?.(),null,{timeout:8000}).then(h=>h.jsonValue());A.ok(frame.bag.drawn&&frame.bag.attached&&frame.bag.visible&&frame.bag.anchorGap<.02);A.deepEqual(v.rows.get(frame.revision),frame.boundReceipt);A.deepEqual(frame.stock,inventory);A.deepEqual(frame.economy,bought);const png=await v.p.evaluate(()=>window.__martCounterCapture('bag-return'));A.ok(png?.png&&png.gpuColors>8);A.equal(png.revision,frame.revision);A.equal(png.completedAt,frame.completedAt);writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-bag-return.png',Buffer.from(png.png.split(',')[1],'base64'));await v.p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='rowan-hale');return !a?.slot&&window.__city.S.getObjectsByProperty('name','aion-owned-mart-supplies').length===0;},null,{timeout:12000});A.deepEqual(await v.p.evaluate(()=>window.__cityAionMartStock),inventory);console.log('actual owned bag return and natural LOD detach',JSON.stringify({touch:v.touch,revision:frame.revision,bag:frame.bag,owned:inventory.owned}));}
 if(bagProof){
  const v=views.find(v=>!v.touch),url=new URL(v.p.url());url.searchParams.set('pos','-2.8,57,-3.14');
  await v.p.goto(url.href,{waitUntil:'commit',timeout:120000});
  await v.p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__cityAionMartStock?.owned===1&&window.__cityCitizens.agents.some(a=>a.named?.id==='rowan-hale'&&a.authorityBound&&a.slot?.bones?.handR?.getObjectByName('aion-owned-mart-supplies')),null,{timeout:120000});
  A.deepEqual(await v.p.evaluate(()=>({economy:window.__cityAionEconomy,stock:window.__cityAionMartStock})),{economy:bought,stock:inventory});
  await v.p.evaluate(async()=>{const T=await import('three'),city=window.__city,composer=city.comp,render=composer.render;window.__martBagReconnect=null;composer.render=function(...args){const a=window.__cityCitizens.agents.find(q=>q.named?.id==='rowan-hale'),hand=a?.slot?.bones?.handR,bag=hand?.getObjectByName('aion-owned-mart-supplies'),body=bag?.getObjectByName('mart-paper-sack'),old=body?.onAfterRender;let drawn=false;if(body)body.onAfterRender=function(...a){drawn=true;old?.apply(this,a);};let result;try{result=render.apply(this,args);}finally{if(body)body.onAfterRender=old;}
    if(drawn&&bag?.parent===hand&&!window.__martBagReconnect){const center=body.localToWorld(new T.Vector3(0,-.17,0)),ndc=center.project(city.C).toArray(),count=city.S.getObjectsByProperty('name','aion-owned-mart-supplies').length; if(ndc.every(Number.isFinite)&&Math.abs(ndc[0])<.9&&Math.abs(ndc[1])<.9&&Math.abs(ndc[2])<1&&count===1){const receipt=structuredClone(bag.userData.receipt),at=performance.now();window.__martBagReconnect=createImageBitmap(city.R.domElement).then(bitmap=>{const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();return {png:canvas.toDataURL('image/png'),receipt,count,ndc,at};});}}
    return result;};});
  await v.p.waitForFunction(()=>!!window.__martBagReconnect,null,{timeout:15000});const result=await v.p.evaluate(()=>window.__martBagReconnect);A.equal(result.count,1);A.deepEqual(result.receipt,{sku:inventory.sku,owned:inventory.owned,visitSeq:bought.state.accounts['rowan-hale'].lastVisit.visitSeq,arrivedAt:bought.state.accounts['rowan-hale'].lastVisit.arrivedAt});A.ok(result.png.startsWith('data:image/png;base64,'));writeFileSync(shots+'/desktop-bag-reconnect.png',Buffer.from(result.png.split(',')[1],'base64'));console.log('actual native reconnect same owned receipt and one drawn hand bag',JSON.stringify({count:result.count,receipt:result.receipt,ndc:result.ndc}));
  url.searchParams.set('aionbag','0');await v.p.goto(url.href,{waitUntil:'commit',timeout:120000});await v.p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__cityAionMartStock?.owned===1&&window.__cityCitizens.agents.some(a=>a.named?.id==='rowan-hale'&&a.slot&&a.authorityBound),null,{timeout:120000});A.equal(await v.p.evaluate(()=>window.__city.S.getObjectsByProperty('name','aion-owned-mart-supplies').length),0);A.deepEqual(await v.p.evaluate(()=>({economy:window.__cityAionEconomy,stock:window.__cityAionMartStock})),{economy:bought,stock:inventory});console.log('actual presentation rollback leaves exact owned stock and credits, zero bag');
 }
 console.log('actual north visit and return, one finite SKU owned with conserved fictional credits only',JSON.stringify({admitted,arrived,crossedBack,home,common,native}));
}finally{if(keep)clearInterval(keep);for(const s of sockets)s.ws.close();for(const b of browsers)await b.close();}
