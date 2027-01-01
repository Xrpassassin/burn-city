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
import {FIELD_LOCKER} from '../client/js/city-aion-field-locker-core.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8395').origin;A.equal(new URL(base).hostname,'127.0.0.1');
const native=process.env.MART_LOCKER_NATIVE==='1',shots=process.env.MART_LOCKER_SHOTS;
A.ok(native&&shots,'actual locker preview requires native proof');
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
 if(m.aionMartLocker){if(c.locker?.stored===0&&m.aionMartLocker.stored===1)c.awaitStorage=true;c.locker=m.aionMartLocker;}
 const r=officer(m);if(r){c.rows.set(r[6],r);if(c.awaitCounter&&m.t==='s'){c.firstStockRow=r;c.awaitCounter=false;}if(c.awaitStorage&&m.t==='s'){c.firstStorageRow=r;c.awaitStorage=false;}}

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
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const p=await ctx.newPage(),v={p,ctx,touch,rows:new Map(),events:[],errors:[]};views.push(v);p.on('pageerror',e=>v.errors.push(e.message));p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{packet(v,JSON.parse(payload));}catch{}});});
 const pos=touch?'-1.1,64,.10':'-1,62,.10';
 await p.goto(base+'/?'+new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,traffic:'1',traffictest:''}),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityLife.aionMartLocation?.()?.id==='mart'&&window.__cityLife.aionFieldLockerLocation?.()?.id==='precinct-1-field-locker'&&window.__cityCitizens?.ready&&window.__cityAionMartLocker?.stored===0&&window.__city.S.getObjectByName('aion-field-supply-locker')?.visible&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 // Exact real mounted locker and actual final return aisle, no actor/camera changes.
 await p.evaluate(async()=>{const T=await import('three');window.__lockerAim=({endpoint,center})=>{const c=window.__city,budget=window.__cityCitizens.stats?.budget;if(budget?.nearR!==14)return false;c.C.updateMatrixWorld(true);const points=[{...center,y:.38},{...endpoint,y:1.1},...[1,2,3,4].map(x=>({x:endpoint.x+x,y:1.1,z:endpoint.z-.03*x}))];const projected=points.map(p=>({p,ndc:new T.Vector3(p.x,p.y,p.z).project(c.C).toArray(),d:Math.hypot(p.x-c.C.position.x,p.z-c.C.position.z)}));if(projected.some(q=>q.d>=13.85||!q.ndc.every(Number.isFinite)||Math.abs(q.ndc[0])>=.98||Math.abs(q.ndc[1])>=.98||Math.abs(q.ndc[2])>=1))return false;return {projected,camera:c.C.position.toArray(),player:c.P.pos.toArray(),nearR:budget.nearR};};});
 let aim;try{aim=await p.waitForFunction(q=>window.__lockerAim(q),{endpoint:FIELD_LOCKER.endpoint,center:FIELD_LOCKER.center},{timeout:15000}).then(h=>h.jsonValue());}catch(e){console.log('locker framing diagnostic',JSON.stringify(await p.evaluate(async()=>{const T=await import('three'),c=window.__city;return {camera:c.C.position.toArray(),player:c.P.pos.toArray(),ndc:[-3,-2,-1,0,1].map(x=>new T.Vector3(x,1.1,59).project(c.C).toArray()),center:new T.Vector3(-3.85,.38,58.5).project(c.C).toArray()};})));throw e;}
 A.equal(aim.projected.length,6);A.equal(aim.nearR,14);console.log('actual locker camera and four-meter final aisle preflight',JSON.stringify({touch,...aim}));await p.evaluate(()=>delete window.__lockerAim);
 await p.evaluate(async endpoint=>{
  const T=await import('three'),city=window.__city,composer=city.comp,render=composer.render,trace=window.__lockerTrace=[],captures=new Map();
  const empty=q=>q.cabinetDrawn&&q.locker?.stored===0&&!q.contentsVisible&&!q.contentsDrawn&&q.stock?.owned===0&&!q.handDrawn;
  const carrying=q=>q.rig&&q.handDrawn&&!q.contentsVisible&&q.cabinetDrawn&&q.locker?.carried===1&&q.locker.stored===0&&q.boundReceipt?.[6]===q.revision&&q.boundReceipt[8]==='aion-north-mart'&&q.boundReceipt[9]==='walk'&&q.boundReceipt[11]===-1&&q.distance>.35&&q.distance<4.0&&q.gait>.1&&!q.active&&q.handReceipt?.visitSeq===q.economy?.state.accounts['rowan-hale'].lastVisit?.visitSeq;
  // The exact home revision is captured on each native city socket, independently
  // of render cadence. A slow renderer can skip the transient home row.
  // The same exact visible home endpoint can be captured on the next ordinary beat;
  // allow a full return cycle even on slow hosted software rendering.
  const stored=(q,rev)=>q.cabinetDrawn&&q.contentsDrawn&&q.contentsVisible&&!q.handPresent&&q.locker?.stored===1&&q.locker.carried===0&&q.revision>=rev&&q.rig&&Math.hypot(q.x-endpoint.x,q.z-endpoint.z)<.5&&q.root&&Math.hypot(q.root[0]-q.x,q.root[2]-q.z)<.1&&!q.active;
  window.__lockerRead=(kind,rev=0)=>trace.find(q=>kind==='empty'?empty(q):kind==='carry'?carrying(q):stored(q,rev))||null;window.__lockerCapture=k=>captures.get(k)||null;
  composer.render=function(...args){const a=window.__cityCitizens?.agents.find(a=>a.named?.id==='rowan-hale'),rig=a?.slot?.root?.getObjectByProperty('isSkinnedMesh',true),hand=a?.slot?.bones?.handR?.getObjectByName('aion-owned-mart-supplies'),handBody=hand?.getObjectByName('mart-paper-sack'),locker=city.S.getObjectByName('aion-field-supply-locker'),cabinet=locker?.getObjectByName('aion-field-locker-cabinet'),contents=locker?.getObjectByName('aion-stored-mart-supplies'),storedBody=contents?.getObjectByName('mart-paper-sack');
   const drawn={rig:false,hand:false,cabinet:false,contents:false},hooks=[[rig,'rig'],[handBody,'hand'],[cabinet,'cabinet'],[storedBody,'contents']].filter(([m])=>m).map(([m,k])=>{const old=m.onAfterRender;m.onAfterRender=function(...a){drawn[k]=true;old?.apply(this,a);};return [m,old];});let out;try{out=render.apply(this,args);}finally{for(const [m,old] of hooks)m.onAfterRender=old;}
   if(trace.length<4096){const row=window.__citySharedResidents?.find(r=>r[0]==='rowan-hale'),q={at:performance.now(),revision:a?.sharedResidentRevision,x:a?.x,z:a?.z,distance:a?.westVisualDistance,gait:a?.walkWeight,root:a?.slot?.root.position.toArray(),rig:!!rig&&drawn.rig,active:!!window.__cityWanted?.active,receipt:row?.slice()||null,boundReceipt:a?.westReceipt?.row.slice()||null,handPresent:!!hand,handDrawn:drawn.hand,handReceipt:hand?.userData.receipt||null,cabinetDrawn:drawn.cabinet,contentsVisible:!!contents?.visible,contentsDrawn:drawn.contents,contentsReceipt:contents?.userData.receipt||null,locker:window.__cityAionMartLocker?structuredClone(window.__cityAionMartLocker):null,stock:window.__cityAionMartStock?structuredClone(window.__cityAionMartStock):null,economy:window.__cityAionEconomy?structuredClone(window.__cityAionEconomy):null};trace.push(q);
    const key=empty(q)?'empty':carrying(q)?'carry':stored(q,0)?'stored':null;if(key&&!captures.has(key)){const actual=city.R.domElement;captures.set(key,createImageBitmap(actual).then(b=>{const cv=document.createElement('canvas');cv.width=b.width;cv.height=b.height;cv.getContext('2d').drawImage(b,0,0);b.close();return {png:cv.toDataURL('image/png'),at:q.at,revision:q.revision};}));}}
   return out;};
 },FIELD_LOCKER.endpoint);
 const empty=await p.waitForFunction(()=>window.__lockerRead?.('empty'),null,{timeout:15000}).then(h=>h.jsonValue());A.equal(empty.locker.stored,0);A.equal(empty.stock.owned,0);A.ok(empty.cabinetDrawn&&!empty.contentsDrawn&&!empty.handPresent);const img=await p.evaluate(()=>window.__lockerCapture('empty'));A.equal(img.at,empty.at);writeFileSync(shots+'/'+(touch?'phone':'desktop')+'-locker-empty.png',Buffer.from(img.png.split(',')[1],'base64'));
 console.log('actual empty receipt field locker drawn',JSON.stringify({touch,locker:empty.locker}));return v;
}

let keep;
try{
 const observers=[raw(),raw()],actor=raw(),driver=raw(),sol=raw('solana'),sui=raw('sui');
 await wait(()=>[...observers,actor,driver,sol,sui].every(c=>c.w&&c.s),'actual rooms welcome/snapshot');
 for(const c of observers){
  A.equal(c.economy.state.revision,0);A.equal(c.economy.state.accounts['rowan-hale'].cash,0);A.equal(c.economy.shopAuthority,false);
  A.equal(c.stock.schema,'burn-city-aion-mart-stock/1');A.equal(c.stock.sku,'mart-supplies-pack');A.equal(c.stock.stock,8);A.equal(c.stock.owned,0);A.equal(c.stock.publicPurchaseAuthority,false);A.equal(c.locker.stored,0);A.equal(c.locker.carried,0);
 }
 // There is no game-client public purchase action. An invented local packet
 // cannot change finite stock, ownership or fictional balances.
 send(observers[0],{t:'aion-purchase',npc:'rowan-hale',sku:'mart-supplies-pack',price:6,quantity:1});
 await delay(500);A.equal(observers[0].stock.owned,0);A.equal(observers[0].economy.state.revision,0);
 A.ok(!officer(sol.w)&&!officer(sui.w));A.equal(sol.economy,undefined);A.equal(sui.economy,undefined);A.equal(sol.stock,undefined);A.equal(sui.stock,undefined);A.equal(sol.locker,undefined);A.equal(sui.locker,undefined);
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
 A.equal(bought.state.accounts['rowan-hale'].cash,0);A.equal(bought.state.accounts['rowan-hale'].bank,24);A.equal(bought.state.accounts['rowan-hale'].spent,6);A.equal(bought.state.businesses.mart,6);A.equal(bought.shopAuthority,false);A.equal(inventory.stock,7);A.equal(inventory.owned,1);A.equal(inventory.publicPurchaseAuthority,false);A.equal(observers[0].locker.carried,1);A.equal(observers[0].locker.stored,0);A.deepEqual(observers[1].locker,observers[0].locker);
 console.log('actual atomic fictional counter acquisition',JSON.stringify({arrived,account:bought.state.accounts['rowan-hale'],business:bought.state.businesses.mart,inventory}));

 for(const v of views){await v.p.waitForFunction(()=>window.__cityAionMartLocker?.carried===1&&window.__cityAionMartLocker?.stored===0,null,{timeout:8000});A.deepEqual(await v.p.evaluate(()=>({stock:window.__cityAionMartStock,economy:window.__cityAionEconomy,locker:window.__cityAionMartLocker})),{stock:inventory,economy:bought,locker:observers[0].locker});}

 send(observers[0],{t:'aion-store',npc:'rowan-hale',sku:'mart-supplies-pack',location:FIELD_LOCKER.id});await delay(200);A.equal(observers[0].locker.stored,0);A.equal(observers[0].locker.carried,1);clearInterval(keep);keep=null;driver.ws.close();await wait(()=>driver.closed,'actual lease-holder disconnect');
 const crossedBack=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='cross'&&r[11]===-1?r:null;},'actual reverse crossing',50000);
 const home=await wait(()=>{const r=martVisitRow(officer(observers[0].s));return r?.[9]==='home'?r:null;},'actual returned original beat endpoint',50000);A.equal(home[10],0);A.deepEqual(home.slice(1,4),[-3,0,59]);
 await wait(()=>observers[1].rows.has(home[6]),'second observer same return');A.deepEqual(observers[1].rows.get(home[6]),home);
 let prev=null,common=0;for(const r of observers[0].rows.values()){if(!martVisitRow(r))continue;if(prev)A.ok(Math.abs(r[10]-prev[10])<=.6);prev=r;if(observers[1].rows.has(r[6])){A.deepEqual(observers[1].rows.get(r[6]),r);common++;}}A.ok(common>50);
 for(const c of [...observers,...views]){A.deepEqual(c.economy,bought,'exact single purchase, no return debit');A.deepEqual(c.stock,inventory);A.ok(!c.events.some(e=>e.active&&e.id===c.w.id),'passive observers remain passive');}
 A.ok(!officer(sol.s)&&!officer(sui.s));A.equal(sol.economy,undefined);A.equal(sui.economy,undefined);A.equal(sol.stock,undefined);A.equal(sui.stock,undefined);A.equal(sol.locker,undefined);A.equal(sui.locker,undefined);
 const stored=await wait(()=>observers[0].locker?.stored===1?observers[0].locker:null,'actual authentic home endpoint accepted field storage',8000);await wait(()=>observers[1].locker?.stored===1,'second exact field storage receipt',8000);
 for(const c of observers){A.deepEqual(c.locker,stored);A.deepEqual(c.firstStorageRow,home);A.deepEqual(c.economy,bought);A.deepEqual(c.stock,inventory);}A.equal(stored.owned,1);A.equal(stored.carried,0);A.equal(stored.revision,1);A.equal(stored.lastVisitSeq,bought.state.accounts['rowan-hale'].lastVisit.visitSeq);A.equal(stored.lastArrivedAt,bought.state.accounts['rowan-hale'].lastVisit.arrivedAt);A.ok(stored.lastReturnedAt>stored.lastArrivedAt);A.equal(stored.publicStorageAuthority,false);
 for(const v of views){
  await v.p.waitForFunction(()=>window.__cityAionMartLocker?.stored===1,null,{timeout:8000});A.deepEqual(await v.p.evaluate(()=>({stock:window.__cityAionMartStock,economy:window.__cityAionEconomy,locker:window.__cityAionMartLocker})),{stock:inventory,economy:bought,locker:stored});A.deepEqual(v.rows.get(home[6]),home);A.deepEqual(v.firstStorageRow,home);A.equal(v.firstStorageRow[9],'home');A.equal(v.firstStorageRow[11],-1);
  let carry,done;try{carry=await v.p.waitForFunction(()=>window.__lockerRead?.('carry'),null,{timeout:12000}).then(h=>h.jsonValue());done=await v.p.waitForFunction(rev=>window.__lockerRead?.('stored',rev),home[6],{timeout:30000}).then(h=>h.jsonValue());}catch(e){console.log('locker native actual frame diagnostic',JSON.stringify({touch:v.touch,trace:await v.p.evaluate(()=>window.__lockerTrace.filter(q=>q.distance<5||q.locker?.stored===1).slice(-35))}));throw e;}
  A.ok(carry.handDrawn&&carry.locker.carried===1&&carry.locker.stored===0&&!carry.contentsVisible);A.deepEqual(v.rows.get(carry.revision),carry.boundReceipt);A.ok(done.contentsDrawn&&done.cabinetDrawn&&!done.handPresent&&done.locker.stored===1&&done.rig);A.deepEqual(done.locker,stored);A.deepEqual(done.economy,bought);A.deepEqual(done.stock,inventory);A.deepEqual(done.contentsReceipt,{sku:stored.sku,visitSeq:stored.lastVisitSeq,arrivedAt:stored.lastArrivedAt,returnedAt:stored.lastReturnedAt});A.ok(done.at>carry.at);
  for(const [key,q] of [['carry',carry],['stored',done]]){const img=await v.p.evaluate(k=>window.__lockerCapture(k),key);A.ok(img?.png?.startsWith('data:image/png;base64,'));A.equal(img.at,q.at);writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-locker-'+key+'.png',Buffer.from(img.png.split(',')[1],'base64'));}
  A.deepEqual(v.errors,[]);console.log('actual native one carried bag to one visible stored pack',JSON.stringify({touch:v.touch,carry:{revision:carry.revision,distance:carry.distance,hand:carry.handReceipt},stored:{authoritativeHome:v.firstStorageRow,revision:done.revision,root:done.root,receipt:done.contentsReceipt,locker:done.locker}}));
 }
 // Fresh actual reconnect observes the same persisted distribution, not a
 // newly generated purchase. Visual rollback must not resurrect hand bag.
 const v=views.find(q=>!q.touch);await v.p.reload({waitUntil:'commit',timeout:120000});await v.p.waitForFunction(()=>window.__ready&&window.__cityAionMartLocker?.stored===1&&window.__city.S.getObjectByName('aion-stored-mart-supplies')?.visible,null,{timeout:120000});A.deepEqual(await v.p.evaluate(()=>({stock:window.__cityAionMartStock,economy:window.__cityAionEconomy,locker:window.__cityAionMartLocker,count:window.__city.S.getObjectsByProperty('name','aion-stored-mart-supplies').filter(x=>x.visible).length,hand:window.__city.S.getObjectsByProperty('name','aion-owned-mart-supplies').length})),{stock:inventory,economy:bought,locker:stored,count:1,hand:0});
 const url=new URL(v.p.url());url.searchParams.set('aionlocker','0');await v.p.goto(url.href,{waitUntil:'commit',timeout:120000});await v.p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__cityAionMartLocker?.stored===1,null,{timeout:120000});A.deepEqual(await v.p.evaluate(()=>({stock:window.__cityAionMartStock,economy:window.__cityAionEconomy,locker:window.__cityAionMartLocker,prop:window.__city.S.getObjectsByProperty('name','aion-field-supply-locker').length,hand:window.__city.S.getObjectsByProperty('name','aion-owned-mart-supplies').length})),{stock:inventory,economy:bought,locker:stored,prop:0,hand:0});console.log('actual native reconnect exactly one stored pack, visual rollback hides locker without resurrecting hand or changing stock');
 console.log('actual north visit and return, one finite SKU owned with conserved fictional credits only',JSON.stringify({admitted,arrived,crossedBack,home,common,native}));
}finally{if(keep)clearInterval(keep);for(const s of sockets)s.ws.close();for(const b of browsers)await b.close();}
