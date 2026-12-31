// Actual native client proof of one physical survey on the accepted shared
// resident route. No injected resident rows/clock, no synthetic movement,
// no external provider or player economy commands. A read-only rollback view
// of the same shared state demonstrates the pose difference.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8596').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const dir=process.env.SURVEY_SHOTS;if(dir)mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const clients=[],wait=120000;
const same=(a,b)=>a&&b&&a[6]===b[6]&&JSON.stringify(a)===JSON.stringify(b);
async function open(name,touch,rollback){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  const blocked=[];
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();if(!['GET','HEAD','OPTIONS'].includes(r.request().method()))blocked.push([r.request().method(),u.origin,u.pathname]);return r.abort();});
  const p=await c.newPage(),rows=new Map(),errors=[],welcomes=[],writes=[];
  const v={name,c,p,touch,rollback,rows,errors,welcomes,writes,blocked};clients.push(v);
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
  p.on('request',r=>{const u=new URL(r.url());if(u.origin===origin&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push([r.method(),u.pathname]);});
  p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);for(const row of m.residents||[])if(row[0]==='dex')rows.set(row[6],row);if(m.t==='w')welcomes.push(m);}catch{}})});
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'5.2,58.5,1.12',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,civicsim:'1',...(rollback?{dexsurvey:'0'}:{})}),{waitUntil:'domcontentloaded',timeout:wait});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__citySharedResidents?.length===2&&window.__citySharedResidents.every(r=>r[8]==='aion-routine')&&window.__citySharedResidents.every(r=>window.__cityCitizens.agents.some(a=>a.named?.id===r[0]&&a.authorityBound))&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
  assert.equal(welcomes.at(-1)?.room,'xrpl');
  // Existing visual-only time-of-day setting is matched for both views. It
  // neither fabricates nor changes the authoritative route or room clock.
  await p.evaluate(()=>{document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value='0.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await p.waitForFunction(()=>Math.abs(window.__city.U.day.value-.85)<.001,null,{timeout:30000});
  if(!touch){
    // Ordinary first-person key and right-drag remove the local player's own
    // body from the visual pair; exact same pose and controls on rollback.
    await p.keyboard.press('KeyV');await p.waitForFunction(()=>window.__city.P.fp&&!window.__city.avatar.visible,null,{timeout:15000});
    await p.mouse.move(470,310);await p.mouse.down({button:'right'});await p.mouse.move(470,365,{steps:8});await p.mouse.up({button:'right'});
  }

  console.log('boot',name,JSON.stringify(await p.evaluate(()=>({player:window.__city.P.pos.toArray(),row:window.__citySharedResidents.find(r=>r[0]==='dex'),near:window.__city.P.near?.label,agents:window.__cityCitizens.agents.filter(a=>a.named?.id==='dex').length}))));return v;
}
async function sample(client,kind,onReady){
 // A role-preference hold may end naturally in the time between a slow
 // renderer's snapshot and its trusted input. Chat must start in a newly
 // observed authoritative hold, not an arbitrary late frame of an old one.
 // Inspect and return the actual sample in one browser round trip.
 const res=await client.p.evaluate(kind=>new Promise((resolve,reject)=>{
  let sawOutside=false,freshRevision=null,freshAt=0,timedOut=false;
  const timeout=setTimeout(()=>{timedOut=true;reject(new Error('Timed out observing '+kind+' survey state'));},80000);
  const inspect=()=>{const row=window.__citySharedResidents?.find(r=>r[0]==='dex'),ag=window.__cityCitizens?.agents.filter(a=>a.named?.id==='dex');if(!row||ag?.length!==1)return false;const a=ag[0],s=a.slot,root=s?.root;
  if(kind==='chat-ready'){
   const hold=row[5]===0&&row[3]===57.5&&row[7]==='normal'&&row[8]==='aion-routine'&&row[9]===1&&row[10]==='role-preference';
   if(!hold){sawOutside=true;freshRevision=null;}
   else if(sawOutside){sawOutside=false;freshRevision=row[6];freshAt=performance.now();}
   if(freshRevision!==row[6]||performance.now()-freshAt>1800)return false;
  }
  if(!root?.visible||!root.getObjectByProperty('isSkinnedMesh',true)||!a.authorityBound||a.hidden||a.sharedResidentRevision!==row[6]||window.__cityWanted.active||document.hidden)return false;
  const settled=row[5]===0&&row[3]===57.5&&row[7]==='normal'&&row[8]==='aion-routine'&&row[9]===1&&row[10]==='role-preference'&&Math.hypot(a.x-row[1],a.z-row[3])<.18&&a.v<.25&&a.walkWeight<.25;
  const map=root.getObjectByName('dex-field-map'),w=a.dexSurveyW||0;
  if(kind==='survey'&&(!settled||w<.6||!map?.visible||map.parent!==s.bones.handL||map.scale.x<.95))return false;
  if(kind==='rollback'&&(!settled||w!==0||map))return false;
  if(kind==='walk'&&!(row[5]===1&&w<.03&&!map&&a.v>.20&&a.walkWeight>.2))return false;
  const use=document.getElementById('tUse'),box=use?.getBoundingClientRect(),button=box?{x:box.x+box.width/2,y:box.y+box.height/2}:null;
  if(kind==='chat-ready'&&(!settled||w<.55||!map?.visible||window.__city.P.near?.label!=='Talk to Dex'||!button||!use.classList.contains('hot')||!use.contains(document.elementFromPoint(button.x,button.y))))return false;
  const vp=b=>b.getWorldPosition(root.position.clone()).toArray(),meshCount=[];root.traverse(o=>{if(o.name==='dex-field-map')meshCount.push(o)});
  const worldPoint=b=>{const p=b.getWorldPosition(root.position.clone());p.project(window.__city.C);return p.toArray();};
  return {kind,row,weight:w,map:map?{parent:map.parent.name,visible:map.visible,scale:map.scale.x,position:vp(map),screen:worldPoint(map),triangles:map.geometry.attributes.position.count/3,count:meshCount.length}:null,hand:vp(s.bones.handL),head:vp(s.bones.head),root:root.position.toArray(),player:window.__city.P.pos.toArray(),fp:window.__city.P.fp,near:window.__city.P.near?.label,rig:true,button:kind==='chat-ready'?button:null,...(kind==='chat-ready'?{freshAge:performance.now()-freshAt}: {})};
  };
  const frame=()=>{if(timedOut)return;try{const value=inspect();if(value){clearTimeout(timeout);resolve(value);}else requestAnimationFrame(frame);}catch(e){clearTimeout(timeout);reject(e);}};
  frame();
 }),kind);
 // Native CDP dispatch precedes Node-side sample assertions/logging. The
 // independent capture listener below still requires the exact same row,
 // genuine target, and actual visible map at the instant of trusted touch.
 if(onReady)await onReady(res);
 assert.deepEqual(client.rows.get(res.row[6]),res.row,'actual network row');assert.ok(Math.hypot(res.root[0]-res.row[1],res.root[2]-res.row[3])<.45);
 console.log('native sample',client.name,JSON.stringify(res));
 if(res.map){assert.equal(res.map.count,1);assert.equal(res.map.triangles,164);assert.ok(Math.hypot(...res.map.position.map((p,i)=>p-res.hand[i]))<.09);assert.ok(Math.abs(res.map.screen[0])<=1&&Math.abs(res.map.screen[1])<=1&&Math.abs(res.map.screen[2])<=1,'map in actual camera frustum');}
 if(dir&&kind!=='chat-ready')await client.p.screenshot({path:dir+'/'+client.name+'-'+kind+'.png'});return res;
}
try{
 // First get a real rollback pose with the same state. This solo view has
 // no new art and uses exactly the same server route/identity.
 const baseline=await open('desktop-rollback',false,true);const before=await sample(baseline,'rollback');
 await baseline.c.close();
 const desktop=await open('desktop',false,false);const after=await sample(desktop,'survey');
 assert.ok(Math.abs(before.hand[1]-after.hand[1])>.12,'actual raised free hand relative to rollback');
 const phone=await open('phone',true,false);
 // Both independently observe the same actual resident stream; no synthetic
 // row sent or client-owned route. Seek each native view of the stopped row.
 const [d,p]=await Promise.all([sample(desktop,'survey'),sample(phone,'survey')]);
 assert.ok([...desktop.rows.values()].some(r=>same(r,phone.rows.get(r[6]))&&r[5]===0&&r[3]===57.5&&r[10]==='role-preference'),'same exact stopped server receipt reached both peers');
 if(!same(d.row,p.row)){
   // Slow renderers may sample different hold windows; collect actual frame
   // receipts instead of reducing the shared-render assertion to packets.
   await Promise.all([desktop,phone].map(c=>c.p.evaluate(()=>{
    window.__dexSurveyFrames=[];const end=performance.now()+22000;
    function frame(){const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex'),r=window.__citySharedResidents?.find(r=>r[0]==='dex'),map=a?.slot?.root.getObjectByName('dex-field-map');
      if(a?.authorityBound&&r&&a.sharedResidentRevision===r[6]&&r[5]===0&&r[3]===57.5&&r[7]==='normal'&&r[10]==='role-preference'&&map?.visible&&a.dexSurveyW>.6&&!window.__dexSurveyFrames.some(x=>x[6]===r[6]))window.__dexSurveyFrames.push(r);
      if(performance.now()<end)requestAnimationFrame(frame);}
    requestAnimationFrame(frame);
   })));
   await new Promise(r=>setTimeout(r,22500));const [da,pa]=await Promise.all([desktop,phone].map(c=>c.p.evaluate(()=>window.__dexSurveyFrames)));
   assert.ok(da.some(r=>pa.some(q=>same(r,q))),'both actual near rigs rendered same accepted hold revision');
   console.log('same accepted rendered stop',JSON.stringify({desktop:da,phone:pa}));
 }
 await desktop.p.bringToFront();await sample(desktop,'walk');
 // Actual normal chat entry at the real NPC (open only, no model request).
 await phone.p.bringToFront();const dev=await phone.c.newCDPSession(phone.p);
 await phone.p.evaluate(()=>{window.__surveyTouches=[];document.addEventListener('touchstart',e=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex'),row=window.__citySharedResidents?.find(r=>r[0]==='dex'),map=a?.slot?.root.getObjectByName('dex-field-map'),touch=e.changedTouches[0],use=e.target.closest('#tUse');if(use)window.__surveyTouches.push({row,weight:a?.dexSurveyW||0,trusted:e.isTrusted,visible:!!map?.visible,hit:!!touch&&use.contains(document.elementFromPoint(touch.clientX,touch.clientY)),renderRevision:a?.sharedResidentRevision});},{capture:true,passive:true});});
 let chat,touchReceipt;const sheet=phone.p.getByRole('dialog',{name:'Chat with a citizen'});
 try{for(let attempt=0;attempt<2;attempt++){
  chat=await sample(phone,'chat-ready',async ready=>{await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...ready.button,id:1}]});await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});});
  await sheet.waitFor({state:'visible',timeout:10000});assert.match(await sheet.innerText(),/Dex/);
  touchReceipt=await phone.p.evaluate(()=>window.__surveyTouches.at(-1));console.log('native survey chat input',JSON.stringify(touchReceipt));
  if(touchReceipt?.trusted&&touchReceipt.visible&&touchReceipt.hit&&touchReceipt.renderRevision===chat.row[6]&&touchReceipt.weight>.06&&same(touchReceipt.row,chat.row))break;
  await sheet.getByRole('button',{name:'Close chat'}).tap();await sheet.waitFor({state:'hidden'});
 }}finally{await dev.detach();}
 assert.ok(touchReceipt?.trusted&&touchReceipt.visible&&touchReceipt.hit&&touchReceipt.renderRevision===chat.row[6]&&touchReceipt.weight>.06&&same(touchReceipt.row,chat.row),'trusted native touch while actual survey is rendered');
 await phone.p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return window.__npcChatOpen&&(a.dexSurveyW||0)===0&&!a.slot?.root.getObjectByName('dex-field-map')},null,{timeout:10000});
 if(dir)await phone.p.screenshot({path:dir+'/phone-chat-interrupted.png'});
 await sheet.getByRole('button',{name:'Close chat'}).tap();await sheet.waitFor({state:'hidden'});
 await phone.p.bringToFront();await sample(phone,'survey');await sample(phone,'walk');
 const beforeDisconnect=await sample(phone,'survey');await phone.p.evaluate(()=>window.__cityNet.setPaused(true));
 await phone.p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id==='dex');return window.__citySharedResidents===null&&a.hidden&&!a.authorityBound&&(a.dexSurveyW||0)===0&&!a.slot?.root.getObjectByName('dex-field-map')},null,{timeout:15000});
 await phone.p.evaluate(()=>window.__cityNet.setPaused(false));await sample(phone,'survey');
 for(const c of clients){assert.deepEqual(c.errors,[]);const bad=c.writes.filter(([m,path])=>!(m==='POST'&&['/api/stats/visit','/api/npc/world/observe'].includes(path)));console.log('actual local writes and blocked external attempts',c.name,JSON.stringify({writes:c.writes,blocked:c.blocked}));assert.deepEqual(bad,[],c.name+' no unexpected local writes');}
 const proof={before,after,d,p,chat,touchReceipt,beforeDisconnect,clients:clients.map(c=>({name:c.name,rows:[...c.rows.values()],errors:c.errors,writes:c.writes,blockedExternal:c.blocked,welcomes:c.welcomes.map(x=>({id:x.id,room:x.room}))}))};
 if(dir)writeFileSync(dir+'/survey-native.json',JSON.stringify(proof,null,2));console.log('PASS real same-room survey/rollback/walk/chat/disconnect');
}catch(e){for(const c of clients){try{console.log('diagnostic',c.name,JSON.stringify(await c.p.evaluate(()=>{const a=window.__cityCitizens?.agents?.find(a=>a.named?.id==='dex');return {row:window.__citySharedResidents?.find(r=>r[0]==='dex'),w:a?.dexSurveyW,hidden:a?.hidden,slot:!!a?.slot,pos:window.__city?.P.pos.toArray(),near:window.__city?.P.near?.label,doc:document.hidden,map:!!a?.slot?.root.getObjectByName('dex-field-map')}})));if(dir)await c.p.screenshot({path:dir+'/'+c.name+'-failure.png'});}catch{}}throw e;}finally{await browser.close();}
