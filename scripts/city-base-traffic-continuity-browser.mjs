// Actual browser navigation out of both city clients, then ordinary re-entry.
// No room/debug state, generated network packet, renderer visibility setting
// or player control injected. Actual base actor remains process-owned.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {SHARED_TRAFFIC,SHARED_COURIER_DRIVER,sharedTrafficRow} from '../client/js/city-shared-traffic-core.mjs';
const origin=process.argv[2],browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const clients=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const angle=r=>Math.atan2(r[2],r[1]);
async function wait(fn,why,ms=12000){const until=Date.now()+ms;while(Date.now()<until){const v=fn();if(v)return v;await sleep(75);}assert.fail(why);}
function validRow(m){const r=sharedTrafficRow(m.movingTraffic);assert.ok(r);assert.equal(r[0],SHARED_TRAFFIC.id);assert.equal(r[6],SHARED_COURIER_DRIVER.id);assert.equal(r[5],'rolling-passive','no lease/interaction in ordinary no-Wanted city');return r;}
async function context(touch){
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.65,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),client={c,p,touch,epochs:[],errors:[],invalid:[]};clients.push(client);
 p.on('pageerror',e=>client.errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))client.errors.push(m.text())});
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
   const e={rows:new Map(),welcome:null,snapshot:null,closed:null,requests:[]};client.epochs.push(e);
   ws.on('close',()=>{e.closed=Date.now()});
   ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w'||m.t==='s'){
      assert.equal(m.room,'xrpl');assert.equal(Object.hasOwn(m,'wantedPreview'),false);assert.equal(Object.hasOwn(m,'wanted'),false);assert.equal(Object.hasOwn(m,'cv'),false);
      const r=validRow(m),at=Date.now(),rowAt=m.movingTrafficAt;
      assert.ok(Number.isSafeInteger(rowAt)&&rowAt>0,'actual server generation time on exact base revision');
      const prior=e.rows.get(r[4]),latest=[...e.rows.values()].at(-1);
      if(prior){assert.deepEqual(prior.r,r);assert.equal(prior.rowAt,rowAt,'duplicate revision retains its first generation clock');}
      else{if(latest){assert.ok(r[4]>latest.r[4]);assert.ok(rowAt>=latest.rowAt,'generation clock does not go backward');}e.rows.set(r[4],{r,at,rowAt});}
      if(m.t==='w')e.welcome={row:r,id:m.id,at,rowAt};else e.snapshot=m;
    }else if(m.t==='wanted')assert.fail('ordinary base traffic activated Wanted');}catch(error){client.invalid.push(String(error));}});
   ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted'||m.t==='cv')e.requests.push(m);}catch{}});
 });return client;
}
async function enter(client){
 const {p,touch}=client;
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__traffic?.sharedMoving?.()?.on&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 const e=client.epochs.at(-1);assert.ok(e?.welcome&&!e.closed);assert.deepEqual(client.invalid,[]);
 console.log('Actual ordinary native entry',JSON.stringify({touch,welcome:e.welcome}));return e;
}
async function arm(client,minRevision){
 await client.p.evaluate(({id,minRevision})=>{
  const city=window.__city,t=window.__traffic,original=t.sharedMovingActor;
  window.__continuityAudit={sample:null,shot:null,counts:{candidate:0,rig:0,car:0,paired:0,blank:0}};
  const audit=window.__continuityAudit,hooked=new WeakSet();let pending=null;
  function hook(object,kind){if(hooked.has(object))return;hooked.add(object);const old=object.onAfterRender;
    object.onAfterRender=function(...args){old?.apply(this,args);const f=pending;if(!f||f[kind]!==object||args[1]!==city.S||args[2]!==city.C)return;audit.counts[kind]++;f[kind==='rig'?'rigDrawn':'carDrawn']=true;};
  }
  window.__preRender.push(()=>{
   pending=null;if(audit.sample)return;
   const s=t.sharedMoving(),r=s?.row,d=s?.driver;if(!s?.on||!s.draw||!d||!r||r[5]!=='rolling-passive'||d.id!==id||r[4]<=minRevision)return;
   const car=city.S.getObjectByName(s.draw.mesh),g=city.S.getObjectByName(d.group),rig=g?.getObjectByProperty('isSkinnedMesh',true),i=s.draw.slot*16,a=car?.instanceMatrix?.array;
   if(!car?.visible||!a||!g?.visible||!rig?.visible||!rig.skeleton||car.geometry.attributes.iCourierWindow?.getX(s.draw.slot)!==1)return;
   if(Math.hypot(a[i+12]-s.x,a[i+14]-s.z)>.03||Math.hypot(a[i+12]-r[1],a[i+14]-r[2])>2.3)return;
   let groups=0;city.S.traverse(o=>{if(o.name===d.group&&o.visible)groups++;});if(groups!==1)return;
   const data={r,slot:s.draw.slot,mesh:s.draw.mesh,driver:d.id,groups,driverPosition:g.position.toArray(),car:[s.x,s.z],actualMatrix:[a[i+12],a[i+14]],routeOK:s.routeOK,ambient:s.ambientOnReserved,ambientTotal:t.stats().active,
    original:original===t.sharedMovingActor,simHas:t.sim().cars.some(v=>v.id===s.id),loanerHas:t.loaners?.cars?.some(v=>v.id===s.id)||false,pedestrian:(window.__cityCitizens?.agents||[]).filter(v=>v.named?.id===id||v.sharedSocialId===id).length,
    active:window.__cityWanted.active,pose:city.P.pos.toArray(),viewport:[innerWidth,innerHeight],buffer:[city.R.domElement.width,city.R.domElement.height]};
   hook(rig,'rig');hook(car,'car');audit.counts.candidate++;pending={data,rig,car,rigDrawn:false,carDrawn:false};
  });
  // Same real composer observation as legacy named-driver CI. Original render
  // runs once; sample completed actual canvas before default buffer clears.
  const render=city.comp.render;
  city.comp.render=function(...args){const f=pending;let result;try{result=render.apply(this,args);}finally{pending=null;}
    if(audit.sample||!f?.rigDrawn||!f.carDrawn)return result;audit.counts.paired++;
    const source=city.R.domElement,frame=document.createElement('canvas');frame.width=source.width;frame.height=source.height;frame.getContext('2d').drawImage(source,0,0);
    const c=document.createElement('canvas');c.width=c.height=32;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(frame,0,0,32,32);const px=ctx.getImageData(0,0,32,32).data,colors=new Set();for(let i=0;i<px.length;i+=4)if(px[i+3])colors.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));
    if(colors.size<=8){audit.counts.blank++;return result;}
    audit.sample={...f.data,rigDrawn:true,carDrawn:true,colors:colors.size};audit.shot=new Promise(resolve=>frame.toBlob(blob=>{if(!blob)return resolve(null);const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(blob)},'image/png'));return result;
  };
 },{id:SHARED_COURIER_DRIVER.id,minRevision});
}
async function paired(label){
 const common=await wait(()=>{const a=clients[0].epochs.at(-1),b=clients[1].epochs.at(-1);return [...a.rows.keys()].filter(k=>b.rows.has(k)).at(-1);},'both current sockets receive common row before real draw sampling');
 await Promise.all(clients.map(c=>arm(c,common)));
 const state=()=>Promise.all(clients.map(v=>v.p.evaluate(()=>({sample:window.__continuityAudit.sample,counts:window.__continuityAudit.counts}))));
 let data;
 const deadline=Date.now()+90000;while(Date.now()<deadline){data=await state();if(data.every(c=>c.sample))break;await sleep(200);}
 assert.ok(data?.every(c=>c.sample),'both actual city clients rendered seated named actor: '+JSON.stringify(data));
 for(const [i,{sample:s}] of data.entries()){
  const a=clients[i],b=clients[1-i],e=a.epochs.at(-1),other=b.epochs.at(-1);
  assert.deepEqual(e.rows.get(s.r[4])?.r,s.r);await wait(()=>other.rows.has(s.r[4]),'other actual room socket saw same exact rendered row');assert.deepEqual(other.rows.get(s.r[4]).r,s.r);assert.equal(other.rows.get(s.r[4]).rowAt,e.rows.get(s.r[4]).rowAt,'both actual sockets agree on exact generation clock');
  assert.equal(s.driver,SHARED_COURIER_DRIVER.id);assert.equal(s.groups,1);assert.equal(s.pedestrian,0);assert.equal(s.simHas,false);assert.equal(s.loanerHas,false);assert.equal(s.original,true);assert.equal(s.ambient,0);assert.ok(s.ambientTotal>0);assert.equal(s.routeOK,true);assert.equal(s.active,false);assert.equal(s.mesh,'street-fleet-0');
  assert.ok(Math.hypot(s.driverPosition[0]-s.car[0],s.driverPosition[2]-s.car[1])<.2);assert.deepEqual(s.pose,[0,0,42]);assert.ok(s.colors>8);
  assert.deepEqual(a.invalid,[]);assert.deepEqual(a.errors,[]);assert.deepEqual(e.requests,[]);
  const uri=await a.p.evaluate(()=>window.__continuityAudit.shot);assert.ok(uri);const png=Buffer.from(uri.split(',')[1],'base64');assert.ok(png.length>10000);
  if(process.env.COURIER_SHOTS){await mkdir(process.env.COURIER_SHOTS,{recursive:true});await writeFile(process.env.COURIER_SHOTS+'/'+label+'-'+(a.touch?'phone':'desktop')+'-'+s.r[4]+'.png',png);}
 }
 console.log('Actual paired city actor renders '+label,JSON.stringify(data.map(c=>c.sample)));return data.map(c=>c.sample);
}
try{
 const a=await context(true),b=await context(false);await enter(a);await enter(b);
 const before=await paired('before'),old=clients.map(c=>c.epochs.at(-1));
 // Actual user browser navigation away from the city; pagehide and socket
 // closure, not test-created WebSocket messages or a fabricated visibility.
 await Promise.all(clients.map(c=>c.p.goto('about:blank',{waitUntil:'domcontentloaded'})));
 await wait(()=>old.every(e=>e.closed),'both original real browser sockets closed');
 const last=old.flatMap(e=>[...e.rows.values()]).sort((a,b)=>b.r[4]-a.r[4])[0];assert.ok(last&&last.r[4]>=Math.max(...before.map(r=>r.r[4])));
 for(const [rev,receipt] of old[0].rows)if(old[1].rows.has(rev)){assert.deepEqual(old[1].rows.get(rev).r,receipt.r);assert.equal(old[1].rows.get(rev).rowAt,receipt.rowAt);}
 const emptyAt=Date.now();await sleep(3000);assert.ok(clients.every(c=>c.p.url()==='about:blank'));
 const first=await enter(a);assert.ok(first.welcome.at>emptyAt+2000);assert.ok(first.welcome.row[4]>last.r[4],'process-local courier revision advanced rather than reinitialized');
 assert.ok(first.welcome.rowAt>last.rowAt);
 const receiptDt=(first.welcome.at-last.at)/1000,dt=(first.welcome.rowAt-last.rowAt)/1000,expected=angle(last.r)+dt*SHARED_TRAFFIC.speed/SHARED_TRAFFIC.radius;
 const error=Math.abs(Math.atan2(Math.sin(angle(first.welcome.row)-expected),Math.cos(angle(first.welcome.row)-expected)))*SHARED_TRAFFIC.radius;
 // Each row quantizes x/z to 0.1m, so two independent angular errors are
 // bounded below 0.15m; 0.20m stays tighter than the old 4m receipt test.
 assert.ok(error<.20,'actual authoritative elapsed-catchup route distance, not a teleport/reset: '+JSON.stringify({dt,receiptDt,error,last:last.r,lastAt:last.rowAt,fresh:first.welcome.row,freshAt:first.welcome.rowAt}));
 await wait(()=>first.snapshot?.p?.some(r=>r[0]===first.welcome.id),'first ordinary guest in fresh room');assert.deepEqual(first.snapshot.p.map(r=>r[0]),[first.welcome.id],'old room no ghost players');
 const second=await enter(b);assert.ok(second.welcome.row[4]>=first.welcome.row[4]);assert.ok(second.welcome.rowAt>=first.welcome.rowAt);assert.ok(!old.some(e=>e.welcome.id===first.welcome.id||e.welcome.id===second.welcome.id));
 await wait(()=>[first,second].every(e=>e.snapshot?.p?.length===2),'only two fresh guests in XRPL after actual navigation');
 for(const e of [first,second])assert.deepEqual(e.snapshot.p.map(r=>r[0]).sort((x,y)=>x-y),[first.welcome.id,second.welcome.id].sort((x,y)=>x-y));
 const after=await paired('after');for(const s of after)assert.ok(s.r[4]>last.r[4]);
 for(const [rev,receipt] of first.rows)if(second.rows.has(rev)){assert.deepEqual(second.rows.get(rev).r,receipt.r);assert.equal(second.rows.get(rev).rowAt,receipt.rowAt);}
 assert.ok(clients.every(c=>c.epochs.length===2),'one original and one real fresh socket per browser');
 console.log('Native empty-room base courier continuity: actual two-browser page navigation, one advancing actor, no ghost peers/driver/leases, exact elapsed route',JSON.stringify({last:last.r,fresh:first.welcome.row,dt,receiptDt,error,lastAt:last.rowAt,freshAt:first.welcome.rowAt,oldIds:old.map(e=>e.welcome.id),freshIds:[first.welcome.id,second.welcome.id]}));
}finally{await browser.close();}
