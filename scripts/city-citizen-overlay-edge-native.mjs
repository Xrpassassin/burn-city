import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
// Native local static actual citizen overlays: never synthesize a resident row, actor pose, or projected tag.
// Only trusted camera drags after the existing passive player approach.
const origin=new URL(process.argv[2]).origin,view=process.argv[3]||'desktop',touch=view!=='desktop',shots=process.env.EDGE_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(shots&&process.env.DRY_RUN==='true');mkdirSync(shots,{recursive:true});
const expectFit=process.env.EDGE_EXPECT_FIT!=='0';
// Offline authored routines read real browser local time, not visual lighting tod.
// Pick a native IANA timezone that gives the authored daytime window enough room
// for the whole bounded test, without mocking Date, timers, or animation frames.
const now=new Date(),minute=now.getUTCMinutes(),night=process.env.EDGE_FIXTURE_HOUR==='21';
assert.ok(!process.env.EDGE_FIXTURE_HOUR||['13','21'].includes(process.env.EDGE_FIXTURE_HOUR));
const routineHour=night?21:minute<23?13:minute<30?11:12;
let timezoneOffset=routineHour-now.getUTCHours();if(timezoneOffset>12)timezoneOffset-=24;if(timezoneOffset<-12)timezoneOffset+=24;
const timezoneId=timezoneOffset===0?'UTC':'Etc/GMT'+(timezoneOffset>0?'-':'+')+Math.abs(timezoneOffset);
const viewport=view==='portrait'?{width:390,height:844}:touch?{width:568,height:320}:{width:960,height:640};
const pan=view==='portrait'?-20:touch?25:32;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block',timezoneId});
await ctx.routeWebSocket('**/*',ws=>ws.close());await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
const p=await ctx.newPage(),errors=[],rows=[],native=[],report={view,viewport,routineHour,timezoneId,errors,rows,native,frames:[]};
p.on('pageerror',e=>errors.push(e.message));
p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')==='city')ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),row=m.residents?.find(r=>r[0]==='dex');if(row&&rows.at(-1)?.[6]!==row[6]&&rows.length<100)rows.push(row)}catch{}})});
await ctx.addInitScript(()=>{window.__edgeNative=[];for(const type of ['pointerdown','pointerup','mousemove','touchstart','touchmove','touchend'])addEventListener(type,e=>{if(window.__edgeNative.length<200)window.__edgeNative.push({type,trusted:e.isTrusted,target:e.target?.tagName,button:e.button,x:e.clientX,y:e.clientY});},{capture:true,passive:true});});
const cdp=touch?await ctx.newCDPSession(p):null;
let fixtureId='dex',fixtureName='Dex';
const read=()=>p.evaluate(async id=>{const T=await import('three'),a=window.__cityCitizens.agents.find(a=>a.named?.id===id),c=window.__city,v=new T.Vector3(a.x,a.y+2.15,a.z).project(c.C);const rect=e=>{const r=e.getBoundingClientRect();let s=getComputedStyle(e);return{text:e.textContent,left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height,display:s.display,visibility:s.visibility,opacity:+s.opacity};};return {time:window.__cityCitizens.socialFrameAt,actor:[a.x,a.y,a.z],shared:a.sharedLifeActivity,auth:a.authorityBound,hidden:a.hidden,rig:a.slot?.root.visible||false,projection:{x:v.x,y:v.y,z:v.z,sx:(v.x+1)*innerWidth/2,sy:(1-v.y)*innerHeight/2},tag:rect(a.tag),bubble:rect(a.bub),pos:c.P.pos.toArray(),yaw:c.input.yp.yaw,near:c.P.near?.label,overflow:document.documentElement.scrollWidth>innerWidth};},fixtureId);
const settle=async()=>{await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));};
async function settleProjection(){
 const result=await p.evaluate(async id=>{const T=await import('three'),a=window.__cityCitizens.agents.find(a=>a.named?.id===id),c=window.__city;let stable=0,last=null;
   for(let i=0;i<60;i++){await new Promise(requestAnimationFrame);const v=new T.Vector3(a.x,a.y+2.15,a.z).project(c.C),p=c.C.position.toArray(),sample={sx:v.x*innerWidth/2,sy:v.y*innerHeight/2,p,frame:window.__cityCitizens.socialFrameAt};
    if(last&&sample.frame!==last.frame&&Math.hypot(sample.sx-last.sx,sample.sy-last.sy)<.25&&Math.hypot(...p.map((x,j)=>x-last.p[j]))<.02)stable++;else stable=0;
    if(stable>=3)return {stable,frames:i+1,first:last,last:sample};last=sample;
   }return {stable,last,frames:60};},fixtureId);
 assert.ok(result.stable>=3,'actual camera projection settles without moving player '+JSON.stringify(result));return result;
}
const shot=name=>p.screenshot({path:shots+'/'+name+'.png',timeout:90000});
async function drag(dx){
 const hit=await p.evaluate(()=>{const c=window.__city.R.domElement;for(let y=innerHeight*.40;y<innerHeight*.72;y+=9){for(let x=innerWidth*.35;x<innerWidth*.64;x+=9){if(document.elementFromPoint(x,y)===c)return{x,y};}}return null;});assert.ok(hit,'real unobstructed canvas hit');
 const beforeTouchYaw=touch?await p.evaluate(()=>window.__city.input.yp.yaw):null;
 if(touch){const id=1;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...hit,id}]});
  // Chromium drops fresh sub-slop swipes. Establish one continuous native drag,
  // then retract the SAME finger to the intended final displacement before lift.
  if(Math.abs(dx)<20){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:hit.x+Math.sign(dx)*25,y:hit.y,id}]});await p.evaluate(()=>new Promise(requestAnimationFrame));}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:hit.x+dx,y:hit.y,id}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}else {await p.mouse.move(hit.x,hit.y);await p.mouse.down({button:'right'});await p.mouse.move(hit.x+dx,hit.y,{steps:2});await p.mouse.up({button:'right'});}
 const convergence=await settleProjection();const f=await read();f.convergence=convergence;if(touch){const actual=f.yaw-beforeTouchYaw,expected=-dx*.005;assert.ok(Math.abs(Math.atan2(Math.sin(actual-expected),Math.cos(actual-expected)))<.012,'trusted touch drag reached intended real camera yaw '+JSON.stringify({dx,actual,expected}));f.touchYaw={dx,actual,expected};}return f;
}
try{
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',debug:'1',weather:'clear',tod:'.85',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__cityCitizens.agents.some(a=>a.named?.id==='dex'&&!a.hidden)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 console.log('ready',JSON.stringify(await p.evaluate(()=>({shared:window.__citySharedResidentEnabled,local:window.__cityCitizens.agents.filter(a=>a.named).map(a=>({id:a.named.id,x:a.x,z:a.z,hidden:a.hidden,target:a.lifeState})).slice(0,12)}))));
 // Select an authored, naturally settled named citizen. Never inject an actor or
 // freeze locomotion; observe actual rendered positions and real path status.
 // Dex's evening home route may be much longer than the visible plaza walk.
 const observed=new Map();let fixture=null;const fixtureDeadline=Date.now()+120000;
 for(let i=0;i<100&&!fixture&&Date.now()<fixtureDeadline;i++){
  await settle();
  const candidates=await p.evaluate(()=>window.__cityCitizens.agents.filter(a=>['dex','calloway','airport-officer'].includes(a.named?.id)&&!a.hidden).map(a=>({id:a.named.id,name:a.named.name,actor:[a.x,a.z],entry:a.entry?.activity,activity:a.lifeTarget?.activity,target:a.lifeTarget?.id,goal:a.lifeTarget?[a.lifeTarget.x,a.lifeTarget.z]:null,arrival:a.navigation?.status,arrived:!!a.arrived,still:a.still||0,velocity:a.v||0,frame:window.__cityCitizens.socialFrameAt,hour:new Date().getHours()})));
  for(const a of candidates.sort((a,b)=>['dex','calloway','airport-officer'].indexOf(a.id)-['dex','calloway','airport-officer'].indexOf(b.id))){
    const prior=[...(observed.get(a.id)||[]),a].slice(-3);observed.set(a.id,prior);
    const goalGap=a.goal?Math.hypot(a.actor[0]-a.goal[0],a.actor[1]-a.goal[1]):Infinity;
    const checks={samples:prior.length===3&&prior.every((b,j)=>!j||b.frame>prior[j-1].frame),velocity:a.velocity<.08,entry:!!a.entry,activity:!!a.activity,arrived:a.arrived&&a.arrival==='arrived',goalGap:goalGap<1.1,position:prior.every(b=>b.entry===a.entry&&Math.hypot(b.actor[0]-a.actor[0],b.actor[1]-a.actor[1])<.12)};
    if(a.arrived||a.velocity<.08)console.log('eligibility',JSON.stringify({id:a.id,checks,stability:prior.map(v=>({frame:v.frame,actor:v.actor,velocity:v.velocity,activity:v.activity})),goalGap}));
    if(Object.values(checks).every(Boolean)){
      const result=await p.evaluate(id=>{const city=window.__city,a=window.__cityCitizens.agents.find(a=>a.named?.id===id),options=[];for(const r of [7,6.7,7.2])for(let j=0;j<24;j++){const t=j*Math.PI/12,x=a.x+Math.cos(t)*r,z=a.z+Math.sin(t)*r,wet=city.isCitySurfaceWet(x,z),hit=city.colliders.filter(v=>v.h>.05&&Math.hypot(v.x-x,v.z-z)<v.r+.5).map(v=>({x:v.x,z:v.z,h:v.h,r:v.r})).slice(0,3);options.push({x,z,r,wet,hit});}
       const safe=options.find(o=>!o.wet&&!o.hit.length);return{options,approach:safe&&window.__walkTo(safe.x,safe.z,a)?{x:safe.x,z:safe.z,r:safe.r}:null};},a.id);
      console.log('approach candidates',JSON.stringify({id:a.id,...result}));if(result.approach){fixture=a;report.stability=prior;report.approach=result.approach;report.approachCandidates=result.options;break;}
    }
  }
  console.log('fixture sample',i,JSON.stringify(candidates.map(({id,actor,arrival,arrived,still,goal,entry})=>({id,actor,arrival,arrived,still,goal,entry}))));
 }
 assert.ok(fixture,'naturally settled named fixture with safe approach');fixtureId=fixture.id;fixtureName=fixture.name;report.routine=fixture;assert.ok(fixture.hour===routineHour||fixture.hour===(routineHour+1)%24,'native timezone schedule hour');console.log('routine',JSON.stringify(fixture));console.log('approach',JSON.stringify(report.approach));
 await p.waitForFunction(id=>{const a=window.__cityCitizens.agents.find(a=>a.named?.id===id);const r=a.tag.getBoundingClientRect();return a.slot?.root.visible&&a.tag.style.display!=='none'&&r.width>1;},fixtureId,{timeout:30000});
 report.centerConvergence=await settleProjection();report.center=await read();
 if(expectFit){const f=report.center;assert.ok(f.tag.text.startsWith(fixtureName),'actual named citizen label');assert.equal(f.tag.display,'block');assert.ok(Math.abs(f.tag.left-(f.projection.sx-f.tag.w/2))<1.1,'center anchor unchanged');assert.ok(Math.abs(f.tag.bottom-f.projection.sy)<1.1,'vertical anchor unchanged');if(process.env.EDGE_BASE_REPORT){const old=JSON.parse(readFileSync(process.env.EDGE_BASE_REPORT,'utf8')).center;assert.equal(f.tag.text,old.tag.text);assert.ok(Math.abs(f.tag.w-old.tag.w)<.5&&Math.abs(f.tag.h-old.tag.h)<.5,'center label measured dimensions unchanged');}}
 await shot('center');console.log('center',JSON.stringify(report.center));
 let edge=null, outside=null;
 for(let i=0;i<48;i++){
  const prev=report.frames.at(-1)||report.center;const f=await drag(Math.abs(prev.projection.x)>.65?Math.sign(pan)*Math.floor(Math.abs(pan)/2):pan);report.frames.push(f);console.log('frame',i,JSON.stringify(f));
  const inside=Math.abs(f.projection.x)<1&&Math.abs(f.projection.y)<1&&f.projection.z<1;
  const clipped=f.tag.left<-.5||f.tag.right>viewport.width+.5;
  const wouldCrop=f.projection.sx-f.tag.w/2<0||f.projection.sx+f.tag.w/2>viewport.width;
  const painted=f.tag.display!=='none';
  if(expectFit&&inside&&painted){
   assert.ok(!clipped&&!f.overflow,'visible tag clipped '+JSON.stringify(f));
   const expectedLeft=Math.max(4,Math.min(viewport.width-4-f.tag.w,f.projection.sx-f.tag.w/2));
   assert.ok(Math.abs(f.tag.left-expectedLeft)<1.2,'only minimal horizontal clamp');
   assert.ok(Math.abs(f.tag.bottom-f.projection.sy)<1.2,'same vertical head anchor');
   if(f.bubble.opacity>.01&&f.bubble.text){assert.ok(f.bubble.left>=-.5&&f.bubble.right<=viewport.width+.5,'visible ambient bubble fits');}
  }
  if(!edge&&inside&&Math.abs(f.projection.x)>.7&&painted&&(expectFit?wouldCrop:clipped)){edge=f;await shot('edge');}
  if(expectFit&&!inside){assert.equal(f.tag.display,'none','genuinely offscreen anchor');assert.equal(f.bubble.display,'none','genuinely offscreen bubble');}
  if(!outside&&Math.abs(f.projection.x)>1&&Math.abs(f.projection.x)<1.1&&f.projection.z<1){outside=f;await shot('outside');}
  if(f.tag.display==='none'&&edge&&!inside){report.hidden=f;break;}
 }
 report.edge=edge;report.outside=outside;
 if(expectFit){assert.ok(report.hidden,'actor leaves native view');assert.ok(outside,'actual horizontal near-frustum outside sampled');assert.equal(report.hidden.tag.display,'none');assert.equal(report.hidden.bubble.display,'none');for(let i=0;i<48;i++){const f=await drag(-pan);report.frames.push(f);console.log('return',i,JSON.stringify(f));if(Math.abs(f.projection.x)<.65&&f.projection.z<1&&f.tag.display!=='none'&&f.projection.sx-f.tag.w/2>=4&&f.projection.sx+f.tag.w/2<=viewport.width-4){report.returned=f;await shot('returned');break;}}assert.ok(report.returned,'return pan restores real actor label');assert.ok(report.returned.tag.text.startsWith(fixtureName),'same named citizen returns');assert.equal(report.returned.tag.text,report.center.tag.text);assert.ok(Math.abs(report.returned.tag.left-(report.returned.projection.sx-report.returned.tag.w/2))<1.2,'center anchor restored');assert.ok(Math.hypot(report.returned.pos[0]-report.center.pos[0],report.returned.pos[2]-report.center.pos[2])<.05,'camera input never moves player');}native.push(...await p.evaluate(()=>window.__edgeNative));assert.ok(native.some(e=>e.trusted&&e.type===(touch?'touchmove':'mousemove')),'native trusted pan observed');assert.ok(edge,expectFit?'native edge fit not observed':'native visible actor edge crop not reproduced');console.log('edge',JSON.stringify(edge));console.log('outside',JSON.stringify(outside));assert.deepEqual(errors,[]);
}catch(e){console.log('diagnostic',JSON.stringify(await p.evaluate(()=>({ready:window.__ready,citizens:window.__cityCitizens?.ready,error:window.__cityCitizens?.error,mode:window.__city?.getMode(),actors:window.__cityCitizens?.agents?.filter(a=>a.named).map(a=>({id:a.named.id,actor:[a.x,a.z],arrival:a.navigation?.status,arrived:a.arrived,still:a.still,tag:a.tag?.outerHTML})),loader:document.querySelector('#loader')?.className})).catch(()=>null)));throw e;}finally{writeFileSync(shots+'/report.json',JSON.stringify(report,null,2));await ctx.close();await browser.close();}
