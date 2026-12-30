// Native proof using the existing accepted fictional room cue. Two passive
// viewers; no actor position, route, threat, memory or authority injection.
import A from 'node:assert/strict';
import {chromium} from 'playwright';
import WebSocket from 'ws';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const base=new URL(process.argv[2]).origin;A.equal(new URL(base).hostname,'127.0.0.1');
const mode=process.env.NAMED_STARTLE_AION||'default';A.ok(['default','2'].includes(mode));
const shots=resolve(process.env.NAMED_STARTLE_SHOTS||'/tmp/named-startle-shots');mkdirSync(shots,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,why,ms=90000)=>{const due=Date.now()+ms;while(Date.now()<due){const v=fn();if(v)return v;await delay(60);}throw Error(why)};
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const views=[],rawClients=[];
const rawClient=()=>{const r={events:[],ws:new WebSocket(base.replace(/^http/,'ws')+'/?mode=city&city=xrpl')};rawClients.push(r);r.ws.on('message',p=>{const m=JSON.parse(p);if(m.t==='w')r.w=m;if(m.t==='s')r.s=m;if(['wanted','wanted-shot'].includes(m.t))r.events.push(m);});return r};
const raw=rawClient(),send=m=>raw.ws.send(JSON.stringify(m));
const pose=(x,z)=>({t:'p',x,y:0,z,r:0,md:'w',layoutV:raw.w.fightLayout.v});
async function open(touch){
 const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.6,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),w=>w.close());
 const p=await ctx.newPage(),v={ctx,p,touch,events:[],errors:[]};views.push(v);
 p.on('pageerror',e=>v.errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/.test(m.text()))v.errors.push(m.text());});
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w')v.w=m;if(['wanted','wanted-shot'].includes(m.t))v.events.push(m);}catch{}});});
 const q={mode:'explore',pos:'3,56,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,weather:'clear'};
 if(mode==='2')q.aion='2';
 await p.goto(base+'/?'+new URLSearchParams(q),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__cityCitizens?.ready&&window.__city.P.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 const scout=await p.evaluate(()=>{const c=window.__city;return window.__cityCitizens.agents.filter(a=>a.named).map(a=>({id:a.named.id,x:a.x,z:a.z,y:a.y,near:!!a.slot?.root.visible,hidden:a.hidden,bound:!!a.authorityBound,place:a.place,target:a.tgt,nav:a.n,arrived:a.arrived,life:a.lifeTarget,v:a.v,dist:Math.hypot(a.x-c.P.pos.x,a.z-c.P.pos.z)}));});
 console.log('native scout',touch,JSON.stringify(scout));A.ok(!await p.evaluate(()=>window.__cityWanted.active),'observer passive');
 return v;
}
const sampleNative=async v=>v.p.evaluate(()=>{const c=window.__city;return window.__cityCitizens.agents.filter(a=>a.named&&!a.hidden).map(a=>({id:a.named.id,x:a.x,z:a.z,near:!!a.slot?.root.visible,bound:!!a.authorityBound,road:!!window.__onRoad?.(a.x,a.z,.2),dist:Math.hypot(a.x-c.P.pos.x,a.z-c.P.pos.z),place:a.place,target:a.tgt&&[a.tgt.x,a.tgt.z],n:a.n&&[a.n.x,a.n.z],v:a.v}));});
async function install(v,id){
 await v.p.evaluate(async(id)=>{
  window.__namedProofId=id;const c=window.__city,cc=window.__cityCitizens,{namedCivilianEligible}=await import('/js/infamous-crowd-core.mjs');
  window.__namedFrames=[];const orig=c.comp.render;let last=0;
  c.comp.render=function(...args){
   // Observe actual renderer completion, not just a visible scene flag.
   const hooks=[],drawn=new Set();
   for(const a of cc.agents){if(!namedCivilianEligible(a))continue;
    const mesh=a.slot?.root?.getObjectByProperty('isSkinnedMesh',true);if(!mesh)continue;
    const old=mesh.onAfterRender;hooks.push([mesh,old]);mesh.onAfterRender=function(...x){drawn.add(a.named.id);old?.apply(this,x);};
   }
   let res;try{res=orig.apply(this,args);}finally{for(const [mesh,old] of hooks)mesh.onAfterRender=old;}
   const now=performance.now();if(now-last<65)return res;last=now;
   const threats=(window.__cityThreats||[]).filter(t=>t.kind==='shot'||t.kind==='blast');
   const sample=cc.agents.filter(a=>a.named).map(a=>{const s=a.slot,p=a.crowdPanicPose,arm=s?.protectedArm==='L'?'R':'L',b=s?.bones?.['forearm'+arm],rest=b&&s?.saved?.get(b);return {id:a.named.id,eligible:namedCivilianEligible(a),bound:!!a.authorityBound,road:!!window.__onRoad?.(a.x,a.z,.2),hidden:a.hidden,x:a.x,z:a.z,place:a.place,entry:a.entry?.activity,nav:a.n&&[a.n.x,a.n.z],target:a.tgt&&[a.tgt.x,a.tgt.z],v:a.v,incident:!!p?.burst,hurry:p?.hurry||0,hasHold:Object.hasOwn(a,'namedIncident'),flinch:p?.flinch||0,poseRoot:p?.root||0,near:!!s?.root.visible,drawn:drawn.has(a.named.id),root:s?.root.rotation.x,arm:b&&rest?b.quaternion.angleTo(rest):null,bursts:threats.map(t=>({kind:t.kind,d:Math.hypot(t.x-a.x,t.z-a.z),r:t.r,until:t.until}))};});
   const actual=sample.find(s=>s.id===window.__namedProofId&&s.eligible&&s.drawn&&s.near&&s.incident&&s.flinch>.10&&s.arm>.06&&Math.abs(s.poseRoot)>.005);
   if(actual&&!window.__namedCapture){
    window.__namedCapture=createImageBitmap(c.R.domElement).then(bitmap=>{const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;try{canvas.getContext('2d').drawImage(bitmap,0,0);return {png:canvas.toDataURL('image/png'),at:now,actor:actual};}finally{bitmap.close();}}).catch(()=>null);
   }
   window.__namedFrames.push({at:now,passive:!window.__cityWanted.active,sample});if(window.__namedFrames.length>300)window.__namedFrames.shift();return res;
  };
 },id);
}
try{
 await wait(()=>raw.w&&raw.s,'raw room ready');await Promise.all([open(false),open(true)]);
 // Choose actual nearby named bodies observed on each native client. A
 // non-injected fixture participant uses ordinary verified ground presence.
 let snapshots=await Promise.all(views.map(sampleNative));console.log('native current',JSON.stringify(snapshots));
 const common=['skye','maya'].map(id=>snapshots.map(s=>s.find(a=>a.id===id))).filter(pair=>pair.every(a=>a&&!a.bound&&Number.isFinite(a.x)&&Number.isFinite(a.z))&&Math.hypot(pair[0].x-pair[1].x,pair[0].z-pair[1].z)<20);
 A.ok(common.length,'real local named actor present on both clients');
 const chosen=common[0],id=chosen[0].id;
 // Only passive QA observer staging, on checked existing ground. No actor
 // transform, routine or threat is touched; local routes may diverge.
 for(const v of views){
  const staged=await v.p.evaluate(async({id,rawLayout})=>{
   const {isMapped,indexBoxes,segmentBlocked}=await import('/js/city-layout-core.mjs'),layout={...rawLayout,index:indexBoxes(rawLayout.boxes)},c=window.__city;
   const a=window.__cityCitizens.agents.find(a=>a.named?.id===id&&!a.authorityBound&&!a.hidden);if(!a)return null;
   for(const r of [3.6,4.5,5.5])for(let i=0;i<16;i++){
    const x=a.x+Math.cos(i*Math.PI/8)*r,z=a.z+Math.sin(i*Math.PI/8)*r,p={x,y:0,z};
    if(!isMapped(layout,p)||segmentBlocked(layout.index,p,{x:a.x,y:0,z:a.z})||c.groundAt(x,z,.45)>.25||c.isCitySurfaceWet(x,z)||c.colliders.some(o=>o.h>.05&&Math.hypot(x-o.x,z-o.z)<o.r+.65))continue;
    c.P.pos.set(x,0,z);c.P.vel.set(0,0,0);c.avatar.position.copy(c.P.pos);c.input.yp.yaw=Math.atan2(x-a.x,z-a.z);c.input.yp.pitch=.03;c.C.position.set(x,2.5,z);
    return {player:[x,z],actor:[a.x,a.z],id};
   }return null;
  },{id,rawLayout:raw.w.fightLayout});
  A.ok(staged,'passive viewer has valid mapped ground near real named actor');
  console.log('passive viewer fixture',v.touch,JSON.stringify(staged));
  await v.p.waitForFunction(id=>window.__cityCitizens.agents.some(a=>a.named?.id===id&&!a.authorityBound&&!a.hidden&&a.slot?.root.visible),id,{timeout:60000});
 }
 snapshots=await Promise.all(views.map(sampleNative));
 const pair=snapshots.map(s=>s.find(a=>a.id===id));
 A.ok(pair.every(a=>a&&a.near&&!a.bound)&&Math.hypot(pair[0].x-pair[1].x,pair[0].z-pair[1].z)<25,'actual local named bodies visible without assuming position equality');
 const point=await views[0].p.evaluate(async({pair,rawLayout})=>{
  const {isMapped,indexBoxes,segmentBlocked}=await import('/js/city-layout-core.mjs'),layout={...rawLayout,index:indexBoxes(rawLayout.boxes)},c=window.__city;
  const x0=(pair[0].x+pair[1].x)/2,z0=(pair[0].z+pair[1].z)/2;
  for(const r of [5,7,9,11])for(let i=0;i<16;i++){const x=x0+Math.cos(i*Math.PI/8)*r,z=z0+Math.sin(i*Math.PI/8)*r,p={x,y:0,z};if(!isMapped(layout,p)||segmentBlocked(layout.index,p,p)||c.groundAt(x,z,.45)>.25||c.isCitySurfaceWet(x,z)||c.colliders.some(o=>o.h>.05&&Math.hypot(x-o.x,z-o.z)<o.r+.65))continue;if(pair.every(a=>Math.hypot(a.x-x,a.z-z)<18))return {x,z};}
  return null;
 },{pair,rawLayout:raw.w.fightLayout});A.ok(point,'valid ordinary mapped ground for fixture');
 await Promise.all(views.map(v=>install(v,id)));await delay(1000);
 const pp=pose(point.x,point.z);send(pp);await delay(550);send({t:'wanted',op:'street-start',origin:{x:pp.x,y:0,z:pp.z},layoutV:pp.layoutV});
 await wait(()=>raw.events.some(m=>m.t==='wanted'&&m.active&&m.id===raw.w.id),'accepted ordinary opt-in');send(pp);await delay(600);
 send({t:'wanted',op:'shots-fired',yaw:0,layoutV:pp.layoutV});
 const shot=await wait(()=>raw.events.find(m=>m.t==='wanted-shot'&&m.id===raw.w.id),'actual accepted shared incident cue');
 await wait(()=>views.every(v=>v.events.some(m=>m.t==='wanted-shot'&&m.id===raw.w.id)),'same accepted cue reaches both natives');
 for(const v of views)A.deepEqual(v.events.find(m=>m.t==='wanted-shot'&&m.id===raw.w.id),shot);
 console.log('shared accepted event, passive observers',JSON.stringify({id,shot}));
 await delay(11000);
 for(const v of views){
  const trace=await v.p.evaluate(()=>window.__namedFrames);
  const samples=trace.flatMap(f=>f.sample.map(s=>({...s,at:f.at,passive:f.passive}))),local=samples.filter(s=>s.id===id);
  const reaction=local.filter(s=>s.incident&&s.near&&s.drawn&&s.eligible&&s.bursts.some(b=>b.d<b.r));
  const flinch=reaction.filter(s=>s.flinch>.10&&s.arm>.06&&Math.abs(s.poseRoot)>.005);
  const first=reaction[0],last=reaction.at(-1),settled=local.filter(s=>last&&s.at>last.at&&!s.incident);
  console.log('native named trace',JSON.stringify({touch:v.touch,mode,id,reaction:reaction.length,flinch:flinch.length,settled:settled.length,local,errors:v.errors}));
  writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-trace.json',JSON.stringify({shot,id,mode,frames:trace},null,2));
  A.ok(reaction.length&&flinch.length&&settled.length,'actual nearby local named civilian visibly flinches and clears');
  A.ok(reaction.every(s=>s.passive&&!s.bound&&s.hurry===0&&!s.hasHold&&s.entry===first.entry&&JSON.stringify(s.target)===JSON.stringify(first.target)),'gesture only, no hurry/hold or schedule mutation, observer passive');
  A.ok(settled.some(s=>s.entry===first.entry&&JSON.stringify(s.target)===JSON.stringify(first.target)),'same actual scheduled target after event clears');
  A.ok(samples.every(s=>!s.hasHold&&(s.eligible||!s.incident)),'no hold machinery or ineligible/authority actor reaction');
  A.ok(samples.filter(s=>s.eligible&&s.bursts.length&&s.bursts.every(b=>b.d>=b.r)).every(s=>!s.incident),'distant local named actors ignore same event');
  A.ok(!v.events.some(m=>m.t==='wanted'&&m.active&&m.id===v.w.id),'passive viewer not opted in');
  A.deepEqual(v.errors,[]);const capture=await v.p.evaluate(()=>window.__namedCapture||null);
  if(capture?.png&&capture.actor.id===id&&flinch.some(f=>f.at===capture.at)){writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-matched-flinch.png',Buffer.from(capture.png.split(',')[1],'base64'));console.log('matching compositor pose frame',JSON.stringify({touch:v.touch,actor:capture.actor.id,at:capture.at}));}
  await v.p.screenshot({path:shots+'/'+(v.touch?'phone':'desktop')+'-context.png'});
 }
 // A second actual accepted cue in distant checked city ground provides a
 // non-vacuous native negative even when Maya and Skye happen to share a
 // nearby scheduled destination. Neither observer moves or opts in.
 const negative=rawClient();await wait(()=>negative.w&&negative.s,'distant raw room participant ready');
 const current=(await Promise.all(views.map(sampleNative))).flat().filter(a=>['maya','skye'].includes(a.id));
 const distant=await views[0].p.evaluate(async({current,rawLayout})=>{
  const {isMapped,indexBoxes,segmentBlocked}=await import('/js/city-layout-core.mjs'),layout={...rawLayout,index:indexBoxes(rawLayout.boxes)},c=window.__city;
  for(const r of [55,72,90])for(let i=0;i<24;i++){
   const x=Math.cos(i*Math.PI/12)*r,z=Math.sin(i*Math.PI/12)*r,p={x,y:0,z};
   if(!isMapped(layout,p)||segmentBlocked(layout.index,p,p)||c.groundAt(x,z,.45)>.25||c.isCitySurfaceWet(x,z)||c.colliders.some(o=>o.h>.05&&Math.hypot(x-o.x,z-o.z)<o.r+.65))continue;
   if(current.every(a=>Math.hypot(a.x-x,a.z-z)>40))return {x,z};
  }return null;
 },{current,rawLayout:negative.w.fightLayout});A.ok(distant,'valid distant ground');
 for(const v of views)await v.p.evaluate(()=>{window.__namedFrames.length=0;});
 const dp={t:'p',x:distant.x,y:0,z:distant.z,r:0,md:'w',layoutV:negative.w.fightLayout.v};negative.ws.send(JSON.stringify(dp));await delay(600);
 negative.ws.send(JSON.stringify({t:'wanted',op:'street-start',origin:{x:dp.x,y:0,z:dp.z},layoutV:dp.layoutV}));await wait(()=>negative.events.some(m=>m.t==='wanted'&&m.active&&m.id===negative.w.id),'distant accepted opt-in');
 negative.ws.send(JSON.stringify(dp));await delay(650);
 negative.ws.send(JSON.stringify({t:'wanted',op:'shots-fired',yaw:0,layoutV:dp.layoutV}));const distantShot=await wait(()=>negative.events.find(m=>m.t==='wanted-shot'&&m.id===negative.w.id),'actual distant shared cue');
 await wait(()=>views.every(v=>v.events.some(m=>m.t==='wanted-shot'&&m.id===negative.w.id)),'same distant cue reaches both observers');
 for(const v of views)A.deepEqual(v.events.find(m=>m.t==='wanted-shot'&&m.id===negative.w.id),distantShot);
 await delay(5000);
 for(const v of views){
  const trace=await v.p.evaluate(()=>window.__namedFrames),rows=trace.flatMap(f=>f.sample.filter(s=>s.eligible&&s.bursts.length&&s.bursts.every(b=>b.d>b.r)));
  A.ok(rows.length>0&&rows.every(s=>!s.incident&&!s.hasHold&&s.flinch<.08),'actual distant shared incident has no local named response');
  A.deepEqual(v.errors,[]);writeFileSync(shots+'/'+(v.touch?'phone':'desktop')+'-distant.json',JSON.stringify({distantShot,frames:trace},null,2));
  console.log('native distant rejected',JSON.stringify({touch:v.touch,rows:rows.length,minDistance:Math.min(...rows.flatMap(s=>s.bursts.map(b=>b.d))),distantShot}));
 }

}finally{for(const r of rawClients)r.ws.close();await browser.close();}
