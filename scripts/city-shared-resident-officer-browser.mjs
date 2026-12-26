// Optional civic beat: actual native city interactions in two browser contexts.
// No test-issued Wanted messages or synthetic citizen meshes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import WebSocket from 'ws';
import {SHARED_OFFICER} from '../client/js/citizens-core.mjs';
const origin=process.argv[2]||'http://127.0.0.1:8382',id=SHARED_OFFICER.id;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const players=[], timeout=60000;
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
const use=({p,touch})=>touch?p.locator('#tUse').tap():p.keyboard.press('KeyE');
const press=({touch},locator)=>touch?locator.tap():locator.click();
async function otherRoom(city){
 const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+city);
 try{await new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('no welcome '+city)),8000);
  ws.on('error',reject);ws.on('message',raw=>{try{const m=JSON.parse(raw);if(m.t!=='w')return;
   assert.equal(m.room,city);assert.equal(Object.hasOwn(m,'residents'),false);clearTimeout(t);resolve();}catch(e){clearTimeout(t);reject(e);}});
 });}finally{ws.close();}
}
async function open(touch){
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),events=[],requests=[],rows=new Map(),welcomes=[],errors=[];
 const client={p,c,touch,events,requests,rows,welcomes,errors};players.push(client);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('websocket',ws=>{
  if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
  ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),r=m.residents?.find(r=>r[0]===id);if(r)rows.set(r[6],r);if(m.t==='wanted')events.push(m);if(m.t==='w')welcomes.push(m);}catch{}});
  ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);}catch{}});
 });
 // Native camera spawn URL points toward the civic beat while within Dex's
 // native interaction range. No runtime player/camera translation is injected.
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'2.8,55.8,2.25',q:'low',noguide:'1',noenv:'1',live:'0',noaegis:'1',planetary:'1',skybox:'0',space:'0',citysrv:origin}),{waitUntil:'commit',timeout:120000});
 await p.bringToFront();
 try{await p.waitForFunction(id=>window.__cityCitizens?.ready&&window.__citySharedResidents?.some(r=>r[0]===id)&&window.__cityCitizens.agents.some(a=>a.named?.id===id&&a.authorityBound)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',id,{timeout:120000});}catch(e){console.log('officer boot diagnostic',JSON.stringify({touch,errors,welcomes:welcomes.length,state:await p.evaluate(()=>({ready:window.__ready,citizens:window.__cityCitizens?.ready,error:window.__cityCitizens?.error,officerError:window.__cityCitizens?.officerError,rows:window.__citySharedResidents,hidden:document.hidden,loader:document.getElementById('loader')&&getComputedStyle(document.getElementById('loader')).visibility,life:window.__cityLife?.ready,agents:window.__cityCitizens?.agents?.length}))}));throw e;}
 console.log('officer boot',JSON.stringify({touch,welcomes:welcomes.length,row:await p.evaluate(id=>window.__citySharedResidents.find(r=>r[0]===id),id)}));
 return client;
}
async function sample(client,state='normal',after=0){
 const {p}=client;
 return p.waitForFunction(({id,state,after})=>{
  const cc=window.__cityCitizens,all=cc?.agents.filter(a=>a.named?.id===id)||[],a=all[0],r=window.__citySharedResidents?.find(r=>r[0]===id);
  const s=a?.slot;
  if(!r||r[7]!==state||r[6]<=after||a?.sharedResidentRevision!==r[6]||!s?.root.visible||a.hidden||!a.authorityBound||Math.hypot(a.x-r[1],a.z-r[3])>.45)return false;
  const arm=s.bones?.forearmL,neck=s.bones?.neck;
  const armDelta=arm&&s.saved?.has(arm)?arm.quaternion.angleTo(s.saved.get(arm)):0;
  const neckDelta=neck&&s.saved?.has(neck)?neck.quaternion.angleTo(s.saved.get(neck)):0;
  const yawError=Math.abs(Math.atan2(Math.sin(s.root.rotation.y-r[4]),Math.cos(s.root.rotation.y-r[4])));
  if(state==='acknowledging'&&(a.sharedDutyW<.3||armDelta<.24||neckDelta<.025||yawError>.4))return false;
  if(state==='normal'&&a.sharedDutyW>.1)return false;
  const mesh=s.root.getObjectByProperty('isSkinnedMesh',true);
  return {count:all.length,roe:cc.agents.filter(a=>a.named?.id==='roe').length,revision:r[6],row:r,xyz:[a.x,a.y,a.z],root:s.root.position.toArray(),yawError,active:window.__cityWanted.active,player:window.__city.P.pos.toArray(),model:a.model,mesh:!!mesh,armDelta,neckDelta,duty:a.sharedDutyW,tag:a.tag?.textContent,tagVisible:a.tag?.style.display!=='none',live:a.sharedLifeActivity};
 },{id,state,after},{timeout}).then(h=>h.jsonValue());
}
async function activate(client){
 const {p}=client;
 await p.bringToFront();
 const settings=p.getByRole('button',{name:'Settings',exact:true});
 if(await settings.isVisible()){await press(client,settings);await press(client,p.getByRole('tab',{name:'Destinations',exact:true}));}
 else await press(client,p.getByRole('button',{name:'Movement and games',exact:true}));
 await press(client,p.locator('[data-city-action="infamous"]'));
 await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 await press(client,p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});
 await p.waitForFunction(()=>window.__city.P.near?.label==='Confront Dex',null,{timeout});
}
function assertRig(s){
 assert.equal(s.count,1);assert.equal(s.roe,1,'local officer Roe remains a separate district actor');
 assert.equal(s.model,'patrol-officer');assert.equal(s.mesh,true);assert.ok(dist(s.root,s.xyz)<.1);
 assert.match(s.tag,/Officer Rowan Hale · Precinct 1/);
}
async function run(actor,observer){
 const p=actor.p,q=observer.p;
 const [beforeA,beforeB]=await Promise.all([sample(actor),sample(observer)]);
 assertRig(beforeA);assertRig(beforeB);assert.equal(beforeA.active,false);assert.equal(beforeB.active,false);
 if(process.env.OFFICER_SHOTS)await p.screenshot({path:process.env.OFFICER_SHOTS+'/'+(actor.touch?'phone':'desktop')+'-before.png'});
 await activate(actor);
 assert.ok(dist((await sample(actor)).player,beforeA.player)<.25);
 const prior=Math.max(beforeA.revision,beforeB.revision), sent=actor.requests.filter(r=>r.op==='resident-confront').length,observerEvents=observer.events.length;
 await Promise.all([p,q].map(page=>page.evaluate(id=>{
  window.__officerAudit=[];const auditUntil=performance.now()+20000;
  function audit(){
   const a=window.__cityCitizens.agents.find(a=>a.named?.id===id),r=window.__citySharedResidents?.find(r=>r[0]===id),s=a?.slot,arm=s?.bones?.forearmL,neck=s?.bones?.neck;
   if(r?.[7]==='acknowledging'&&window.__officerAudit.length<100)window.__officerAudit.push({at:performance.now(),r,revision:a?.sharedResidentRevision,root:s?.root.visible,dist:Math.hypot(a.x-r[1],a.z-r[3]),yaw:Math.abs(Math.atan2(Math.sin(a.yaw-r[4]),Math.cos(a.yaw-r[4]))),duty:a.sharedDutyW,arm:arm&&s.saved?.has(arm)?arm.quaternion.angleTo(s.saved.get(arm)):0,neck:neck&&s.saved?.has(neck)?neck.quaternion.angleTo(s.saved.get(neck)):0});
   if(window.__officerAudit.length<100&&performance.now()<auditUntil)requestAnimationFrame(audit);
  }requestAnimationFrame(audit);
 },id)));
 const both=Promise.all([sample(actor,'acknowledging',prior),sample(observer,'acknowledging',prior)]);
 await use(actor);
 let ackA,ackB;try{[ackA,ackB]=await both;}catch(e){console.log('officer wire',JSON.stringify({actor:actor.requests.slice(-6),ack:actor.events.filter(m=>m.why==='resident-confront').slice(-2),rowsA:[...actor.rows.values()].filter(r=>r[7]==='acknowledging').slice(-3),rowsB:[...observer.rows.values()].filter(r=>r[7]==='acknowledging').slice(-3)}));console.log('officer diagnostic',JSON.stringify(await Promise.all([p,q].map(page=>page.evaluate(id=>{const a=window.__cityCitizens?.agents.find(a=>a.named?.id===id),r=window.__citySharedResidents?.find(r=>r[0]===id);return {a:{x:a?.x,z:a?.z,yaw:a?.yaw,slot:!!a?.slot,duty:a?.sharedDutyW,tag:a?.tag?.textContent,hidden:a?.hidden,root:a?.slot?.root.rotation.y},r,player:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),near:window.__city.P.near?.label,active:window.__cityWanted.active,error:window.__cityCitizens.officerError,audit:window.__officerAudit};},id)))));throw e;}
 assertRig(ackA);assertRig(ackB);assert.equal(ackA.revision,ackB.revision);assert.deepEqual(ackA.row,ackB.row);
 assert.equal(ackA.active,true);assert.equal(ackB.active,false);assert.equal(ackA.row[5],0);assert.ok(dist(ackA.xyz,ackB.xyz)<.5);
 assert.match(ackA.live,/Checking on citizen/);assert.match(ackB.live,/Checking on citizen/);
 assert.equal(actor.requests.filter(r=>r.op==='resident-confront').length,sent+1);
 assert.equal(actor.requests.findLast(r=>r.op==='resident-confront')?.npc,'dex');
 assert.equal(actor.events.findLast(r=>r.why==='resident-confront'&&r.id===actor.welcomes.at(-1).id)?.heat,2);
 assert.ok(!observer.events.slice(observerEvents).some(r=>r.active&&r.id===observer.welcomes.at(-1).id),'no passive activation during this incident');
 if(process.env.OFFICER_SHOTS)await p.screenshot({path:process.env.OFFICER_SHOTS+'/'+(actor.touch?'phone':'desktop')+'-ack.png'});
 const [recoverA,recoverB]=await Promise.all([sample(actor,'normal',ackA.revision),sample(observer,'normal',ackA.revision)]);
 assertRig(recoverA);assertRig(recoverB);assert.ok(dist(recoverA.player,beforeA.player)<.25);assert.ok(dist(recoverB.player,beforeB.player)<.25);
 assert.equal(recoverB.active,false);assert.ok(Math.abs(recoverA.row[3]-ackA.row[3])<.01,'same beat resumed');
 for(const c of [actor,observer]){
  const first=[...c.rows.values()].find(r=>r[6]>ackA.revision&&r[7]==='normal');
  assert.ok(first&&Math.abs(first[1]-ackA.row[1])<=.4&&first[3]===ackA.row[3],'first actual normal row resumes the stopped position, not a jump across the beat');
 }
 await press(actor,p.getByRole('button',{name:'Stand down',exact:true}));
 await p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:30000});
 console.log('native civic acknowledgement',JSON.stringify({actor:actor.touch?'phone':'desktop',ackA,ackB,recoverA,recoverB}));
}
async function reconnect(client,observer){
 const {p,c,welcomes}=client;
 await p.bringToFront();const before=await sample(client),old=welcomes.length;
 await p.evaluate(id=>window.__officerOriginal=window.__cityCitizens.agents.find(a=>a.named?.id===id),id);
 try{
  await c.setOffline(true);
  await p.waitForFunction(id=>{const a=window.__officerOriginal;return !navigator.onLine&&window.__citySharedResidents===null&&a?.hidden&&!a.authorityBound&&a.sharedResidentRevision===undefined&&!a.slot?.root.visible&&window.__cityCitizens.agents.filter(a=>a.named?.id===id).length===1;},id,{timeout});
  assert.equal((await sample(observer)).active,false);
 }finally{await c.setOffline(false);}
 // Browser offline may leave its native socket open; explicitly close only
 // that existing socket to observe the actual game's fresh room receipt.
 await p.evaluate(()=>window.__cityNet?.ws?.close(1000,'local officer reconnect'));
 await p.waitForFunction(id=>window.__citySharedResidents?.some(r=>r[0]===id)&&window.__officerOriginal?.authorityBound,id,{timeout});
 const after=await sample(client,'normal',before.revision);
 assert.ok(welcomes.length>old,'fresh native welcome');
 assert.equal(await p.evaluate(id=>window.__cityCitizens.agents.find(a=>a.named?.id===id)===window.__officerOriginal,id),true);
 assert.equal(after.count,1);assert.equal(after.active,false);assert.ok(dist(before.player,after.player)<.25);
 console.log('native officer identity and absence/reconnect',JSON.stringify({before:before.revision,after:after.revision,original:true,welcome:welcomes.at(-1).id}));
}
try{
 await otherRoom('solana');await otherRoom('sui');
 // Boot one actual renderer at a time on shared software-rendering CI.
 // Both contexts are resumed and connected before any gameplay sample.
 const phone=await open(true),bootPause=await phone.c.newCDPSession(phone.p);
 let desktop;
 await bootPause.send('Page.setWebLifecycleState',{state:'frozen'});
 try{desktop=await open(false);}finally{await bootPause.send('Page.setWebLifecycleState',{state:'active'});await bootPause.detach();}
 await phone.p.bringToFront();
 await phone.p.waitForFunction(id=>window.__citySharedResidents?.some(r=>r[0]===id)&&window.__cityCitizens.agents.some(a=>a.named?.id===id&&a.authorityBound),id,{timeout});
 await run(desktop,phone);await run(phone,desktop);
 await reconnect(phone,desktop);
 assert.deepEqual(desktop.errors,[]);assert.deepEqual(phone.errors,[]);
}finally{await browser.close();}
