import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
// Native loopback shared citizen overlays: never synthesize a resident row, actor pose, or projected tag.
// Only trusted camera drags after the existing passive player approach.
const origin=new URL(process.argv[2]).origin,view=process.argv[3]||'desktop',touch=view!=='desktop',shots=process.env.EDGE_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(shots&&process.env.DRY_RUN==='true');mkdirSync(shots,{recursive:true});
const expectFit=process.env.EDGE_EXPECT_FIT!=='0';
// The existing dry-run social fixture sets only its authored daily minute
// (1272, both residents' genuine plaza social period). The actual room and
// renderer independently execute the real route, admission and held meeting.
// This avoids depending on unrelated offline A* queue throughput on CI GPUs.
const ids=['resident-19','resident-123'],fixtureId=ids[0],fixtureName='Morgan Gray';
const wsOrigin=origin.replace(/^http/,'ws');
const viewport=view==='portrait'?{width:390,height:844}:touch?{width:568,height:320}:{width:960,height:640};
const pan=view==='portrait'?-20:touch?25:32;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
const blockedWrites=[];await ctx.routeWebSocket(url=>url.origin!==wsOrigin,socket=>socket.close());await ctx.route('**/*',r=>{const req=r.request();if(new URL(req.url()).origin!==origin)return r.abort();if(!['GET','HEAD'].includes(req.method())){blockedWrites.push({method:req.method(),url:new URL(req.url()).pathname});return r.abort();}return r.continue();});
const p=await ctx.newPage(),errors=[],rows=[],native=[],report={view,viewport,fixtureId,scheduleMinute:1272,errors,rows,native,blockedWrites,frames:[],compositions:[]};
p.on('pageerror',e=>errors.push(e.message));
p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')==='city')ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),pair=ids.map(id=>m.residents?.find(r=>r[0]===id));if(pair.every(Boolean)&&m.room==='xrpl'&&m.residentSocial===true&&rows.length<100){const old=rows.at(-1);if(!old||JSON.stringify(old.pair)!==JSON.stringify(pair)||m.t==='w')rows.push({type:m.t,pair});}}catch{}})});
await ctx.addInitScript(()=>{window.__edgeNative=[];for(const type of ['pointerdown','pointerup','mousemove','touchstart','touchmove','touchend','wheel'])addEventListener(type,e=>{if(window.__edgeNative.length<200)window.__edgeNative.push({type,trusted:e.isTrusted,target:e.target?.tagName,button:e.button,x:e.clientX,y:e.clientY,touches:e.touches?.length,deltaY:e.deltaY});},{capture:true,passive:true});});
const cdp=touch?await ctx.newCDPSession(p):null;
const read=()=>p.evaluate(async id=>{const T=await import('three'),a=window.__cityCitizens.agents.find(a=>a.sharedSocialId===id),c=window.__city,v=new T.Vector3(a.x,a.y+2.15,a.z).project(c.C);const rect=e=>{const r=e.getBoundingClientRect();let s=getComputedStyle(e);return{text:e.textContent,left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height,display:s.display,visibility:s.visibility,opacity:+s.opacity};};return {time:window.__cityCitizens.socialFrameAt,actor:[a.x,a.y,a.z],identity:a.sharedSocialId,revision:a.sharedResidentRevision,shared:a.sharedLifeActivity,meeting:a.sharedSocialMeeting,auth:a.authorityBound,hidden:a.hidden,rig:a.slot?.root.visible||false,projection:{x:v.x,y:v.y,z:v.z,sx:(v.x+1)*innerWidth/2,sy:(1-v.y)*innerHeight/2},tag:rect(a.tag),bubble:rect(a.bub),pos:c.P.pos.toArray(),yaw:c.input.yp.yaw,near:c.P.near?.label,overflow:document.documentElement.scrollWidth>innerWidth};},fixtureId);
const readAll=()=>p.evaluate(async()=>{const T=await import('three'),c=window.__city;
 const boxes=window.__cityCitizens.agents.filter(a=>a.tag).map(a=>{const v=new T.Vector3(a.x,a.y+2.15,a.z).project(c.C),r=a.tag.getBoundingClientRect(),st=getComputedStyle(a.tag),br=a.bub.getBoundingClientRect(),bs=getComputedStyle(a.bub);return {id:a.sharedSocialId||a.named?.id||a.mind?.profile.id,text:a.tag.textContent,actor:[a.x,a.y,a.z],depth:new T.Vector3(a.x,a.y,a.z).distanceTo(c.C.position),projection:{x:v.x,y:v.y,z:v.z,sx:(v.x+1)*innerWidth/2,sy:(1-v.y)*innerHeight/2},tag:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height},bubble:{text:a.bub.textContent,left:br.left,top:br.top,right:br.right,bottom:br.bottom,opacity:+bs.opacity,display:bs.display,visibility:bs.visibility},display:st.display,visibility:st.visibility,auth:a.authorityBound,rig:!!a.slot?.root.visible};}).filter(a=>a.display!=='none'&&a.visibility==='visible'&&a.tag.w>0);
 const collisions=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j],w=Math.min(a.tag.right,b.tag.right)-Math.max(a.tag.left,b.tag.left),h=Math.min(a.tag.bottom,b.tag.bottom)-Math.max(a.tag.top,b.tag.top);if(w>0&&h>0)collisions.push({a:a.id,b:b.id,w,h,area:w*h});} return {boxes,collisions,pos:c.P.pos.toArray(),camera:c.C.position.toArray(),yaw:c.input.yp.yaw};});

const group=new Set(['resident-19','resident-123','dex']);
const natural=b=>({left:Math.max(4,Math.min(viewport.width-4-b.tag.w,b.projection.sx-b.tag.w/2)),top:b.projection.sy-b.tag.h,right:Math.max(4,Math.min(viewport.width-4-b.tag.w,b.projection.sx-b.tag.w/2))+b.tag.w,bottom:b.projection.sy});
const close=(a,b,pad=5)=>a.left<b.right+pad&&a.right+pad>b.left&&a.top<b.bottom+pad&&a.bottom+pad>b.top;
function assertLayout(all,meeting=false){
 if(meeting){const tags=all.boxes.filter(b=>group.has(b.id));assert.equal(tags.length,3,'all three canonical tags visible');assert.ok(tags.every(t=>t.auth));assert.ok(tags.some(t=>t.id==='resident-19'&&t.text==='Morgan Gray\nMeeting Rowan')&&tags.some(t=>t.id==='resident-123'&&t.text==='Rowan Gray\nMeeting Morgan')&&tags.some(t=>t.id==='dex'&&t.text.startsWith('Dex')));assert.ok(!all.collisions.some(c=>group.has(c.a)&&group.has(c.b)),'three genuine shared labels are distinct '+JSON.stringify(all.collisions));}
 for(const box of all.boxes){const base=natural(box),dx=box.tag.left-base.left,dy=box.tag.bottom-base.bottom;
 assert.ok(box.tag.left>=3.5&&box.tag.right<=viewport.width-3.5,'intrinsic horizontal inset retained');
 assert.ok(Math.abs(dx)<=41.2&&dy>=-65.2&&dy<=1.2,'bounded label displacement');
 if(Math.abs(dx)>1.3||Math.abs(dy)>1.3){assert.ok(all.boxes.some(other=>other.id!==box.id&&(close(base,natural(other))||close(base,other.tag)||(other.bubble.text&&other.bubble.opacity>.01&&other.bubble.display!=='none'&&close(base,other.bubble)))),'only a genuine local collision may displace a head anchor');}
 }
}
async function settleProjection(){
 const result=await p.evaluate(async id=>{const T=await import('three'),a=window.__cityCitizens.agents.find(a=>a.sharedSocialId===id),c=window.__city;let stable=0,last=null;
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
 const convergence=await settleProjection();const f=await read();f.all=await readAll();f.convergence=convergence;if(touch){const actual=f.yaw-beforeTouchYaw,expected=-dx*.005;assert.ok(Math.abs(Math.atan2(Math.sin(actual-expected),Math.cos(actual-expected)))<.012,'trusted touch drag reached intended real camera yaw '+JSON.stringify({dx,actual,expected}));f.touchYaw={dx,actual,expected};}return f;
}
try{
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',notrack:'1',pos:'10,47,3.141592653589793',q:'low',noguide:'1',noenv:'1',live:'0',noaegis:'1',planetary:'1',skybox:'0',space:'0',debug:'1',civicsim:'1',weather:'clear',tod:'.85',citysrv:origin}),{waitUntil:'commit'});
 await p.bringToFront();
 // Genuine server rows, canonical visual identity and actual body arrival at
 // both authored meeting points; no local position/schedule/authority writes.
 const held=await p.waitForFunction(ids=>{
  const cc=window.__cityCitizens,c=window.__city;
  if(!window.__ready||!cc?.ready||window.__citySharedSocialEnabled!==true||window.__citySharedSocialAwaitWelcome!==false||getComputedStyle(document.querySelector('#loader')).visibility!=='hidden')return false;
  const pair=ids.map(id=>window.__citySharedResidents?.find(r=>r[0]===id));
  if(pair.some((r,i)=>!r||r[5]!==0||r[8]!=='social'||r[9]!=='meeting'||r[1]!==[10,11.6][i]||r[2]!==0||r[3]!==54))return false;
  const actors=ids.map(id=>cc.agents.filter(a=>a.sharedSocialId===id));
  if(actors.some((items,i)=>items.length!==1||!items[0].authorityBound||items[0].hidden||!items[0].sharedSocialMeeting||items[0].sharedResidentRevision!==pair[i][6]||Math.hypot(items[0].x-pair[i][1],items[0].z-pair[i][3])>.06||items[0].v>=.08))return false;
  return {pair,actors:actors.map(([a])=>({id:a.sharedSocialId,name:a.sharedSocialProfile.name,model:a.model,x:a.x,z:a.z,v:a.v,meeting:a.sharedSocialMeeting,revision:a.sharedResidentRevision,slot:a.i,rig:!!a.slot?.root.visible})),player:c.P.pos.toArray(),mode:c.getMode(),navigation:cc.stats.navigation};
 },ids,{timeout:150000}).then(h=>h.jsonValue());
 report.held=held;assert.deepEqual(held.actors.map(a=>[a.id,a.name,a.model]),[['resident-19','Morgan Gray','inked-warrior'],['resident-123','Rowan Gray','trekker']]);
 assert.equal(held.mode,'explore');
 assert.ok(rows.some(w=>w.type==='w'),'native room welcome captured');
 assert.ok(rows.some(w=>JSON.stringify(w.pair)===JSON.stringify(held.pair)),'held meeting matches the actual received server rows');
 // Preserve the old 7m camera geometry without assuming a remote plot is
 // available. Inspect real colliders and water, then use the established
 // passive test approach only; the actor remains server-owned.
 const result=await p.evaluate(id=>{const city=window.__city,a=window.__cityCitizens.agents.find(a=>a.sharedSocialId===id),options=[];for(const r of [7,6.7,7.2])for(let j=0;j<24;j++){const t=j*Math.PI/12,x=a.x+Math.cos(t)*r,z=a.z+Math.sin(t)*r,wet=city.isCitySurfaceWet(x,z),hit=city.colliders.filter(v=>v.h>.05&&Math.hypot(v.x-x,v.z-z)<v.r+.5).map(v=>({x:v.x,z:v.z,h:v.h,r:v.r})).slice(0,3);options.push({x,z,r,wet,hit});}
  const safe=options.find(o=>!o.wet&&!o.hit.length);return{options,approach:safe&&window.__walkTo(safe.x,safe.z,a)?{x:safe.x,z:safe.z,r:safe.r}:null};},fixtureId);
 assert.ok(result.approach,'actual safe mapped approach to held named resident');report.approach=result.approach;report.approachCandidates=result.options;console.log('held',JSON.stringify(held));console.log('approach',JSON.stringify(report.approach));
 await p.waitForFunction(id=>{const a=window.__cityCitizens.agents.find(a=>a.sharedSocialId===id);const r=a.tag.getBoundingClientRect();return a.slot?.root.visible&&!!a.slot.root.getObjectByProperty('isSkinnedMesh',true)&&a.tag.style.display!=='none'&&r.width>1;},fixtureId,{timeout:30000});
 report.centerConvergence=await settleProjection();report.center=await read();report.center.all=await readAll();assert.equal(report.center.tag.text,'Morgan Gray\nMeeting Rowan');assert.ok(report.center.rig&&report.center.auth&&report.center.meeting,'genuine held canonical near rig');
 if(expectFit){const f=report.center;assert.ok(f.tag.text.startsWith(fixtureName),'actual named citizen label');assert.equal(f.tag.display,'block');assertLayout(f.all,view!=='landscape');if(process.env.EDGE_BASE_REPORT){const old=JSON.parse(readFileSync(process.env.EDGE_BASE_REPORT,'utf8')).center;assert.equal(f.tag.text,old.tag.text);assert.ok(Math.abs(f.tag.w-old.tag.w)<.5&&Math.abs(f.tag.h-old.tag.h)<.5,'center label measured dimensions unchanged');}}
 await shot('center');console.log('center',JSON.stringify(report.center));
 if(expectFit&&view!=='landscape'){
 const capture=async name=>{await settleProjection();const sample=await readAll();report.compositions.push({name,all:sample});assertLayout(sample,true);await shot(name);return sample;};
 await drag(touch?25:32);await capture('pan-right');await drag(touch?-25:-32);await capture('pan-back');
 const changeZoom=async(wider)=>{
  if(touch){
   const y=await p.evaluate(()=>[innerHeight*.44,innerHeight*.49,innerHeight*.54,innerHeight*.58].find(y=>[.13,.47,.53,.87].every(f=>document.elementFromPoint(innerWidth*f,y)===window.__city.R.domElement)));assert.ok(y,'real unobstructed canvas for zoom');
   const width=viewport.width, fingers=(spread)=>[{x:width*(.5-spread),y,id:1},{x:width*(.5+spread),y,id:2}];const start=wider?.37:.045,end=wider?.045:.37;
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[fingers(start)[0]]});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:fingers(start)});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(end)});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else {const hit=await p.evaluate(()=>{for(let y=innerHeight*.4;y<innerHeight*.72;y+=9)for(let x=innerWidth*.35;x<innerWidth*.64;x+=9)if(document.elementFromPoint(x,y)===window.__city.R.domElement)return{x,y};return null;});assert.ok(hit);await p.mouse.move(hit.x,hit.y);for(let i=0;i<4;i++)await p.mouse.wheel(0,wider?100:-100);}
 };
 await changeZoom(true);const wide=await capture('zoom-out');await changeZoom(false);const tight=await capture('zoom-in');
 assert.ok(Math.hypot(...wide.camera.map((v,i)=>v-tight.camera[i]))>.5,'actual camera zoom changed');assert.ok(Math.hypot(...wide.pos.map((v,i)=>v-tight.pos[i]))<.05,'zoom never moves player');
 }

 let edge=null, outside=null;
 for(let i=0;i<48;i++){
  const prev=report.frames.at(-1)||report.center;const f=await drag(Math.abs(prev.projection.x)>.65?Math.sign(pan)*Math.floor(Math.abs(pan)/2):pan);assert.ok(f.identity===fixtureId&&f.auth&&f.meeting&&f.revision===held.pair[0][6]&&Math.hypot(f.actor[0]-held.pair[0][1],f.actor[2]-held.pair[0][3])<.06,'same actual held server resident in every camera sample');report.frames.push(f);console.log('frame',i,JSON.stringify(f));
  const inside=Math.abs(f.projection.x)<1&&Math.abs(f.projection.y)<1&&f.projection.z<1;
  const clipped=f.tag.left<-.5||f.tag.right>viewport.width+.5;
  const wouldCrop=f.projection.sx-f.tag.w/2<0||f.projection.sx+f.tag.w/2>viewport.width;
  const painted=f.tag.display!=='none';
  if(expectFit&&inside&&painted){
   assert.ok(!clipped&&!f.overflow,'visible tag clipped '+JSON.stringify(f));
   assertLayout(f.all);
   if(f.bubble.opacity>.01&&f.bubble.text){assert.ok(f.bubble.left>=-.5&&f.bubble.right<=viewport.width+.5,'visible ambient bubble fits');}
  }
  if(!edge&&inside&&Math.abs(f.projection.x)>.7&&painted&&(expectFit?wouldCrop:clipped)){edge=f;await shot('edge');}
  if(expectFit&&!inside){assert.equal(f.tag.display,'none','genuinely offscreen anchor');assert.equal(f.bubble.display,'none','genuinely offscreen bubble');}
  if(!outside&&Math.abs(f.projection.x)>1&&Math.abs(f.projection.x)<1.1&&f.projection.z<1){outside=f;await shot('outside');}
  if(f.tag.display==='none'&&edge&&!inside){report.hidden=f;break;}
 }
 report.edge=edge;report.outside=outside;
 if(expectFit){assert.ok(report.hidden,'actor leaves native view');assert.ok(outside,'actual horizontal near-frustum outside sampled');assert.equal(report.hidden.tag.display,'none');assert.equal(report.hidden.bubble.display,'none');for(let i=0;i<48;i++){const f=await drag(-pan);assert.ok(f.identity===fixtureId&&f.auth&&f.meeting&&f.revision===held.pair[0][6]&&Math.hypot(f.actor[0]-held.pair[0][1],f.actor[2]-held.pair[0][3])<.06,'same actual held server resident through return');report.frames.push(f);console.log('return',i,JSON.stringify(f));if(Math.abs(f.projection.x)<.65&&f.projection.z<1&&f.tag.display!=='none'&&f.projection.sx-f.tag.w/2>=4&&f.projection.sx+f.tag.w/2<=viewport.width-4){report.returned=f;await shot('returned');break;}}assert.ok(report.returned,'return pan restores real actor label');assert.ok(report.returned.tag.text.startsWith(fixtureName)&&report.returned.rig&&report.returned.auth&&report.returned.meeting,'same named citizen and real rig return');assert.equal(report.returned.tag.text,report.center.tag.text);assertLayout(report.returned.all);assert.ok(Math.hypot(report.returned.pos[0]-report.center.pos[0],report.returned.pos[2]-report.center.pos[2])<.05,'camera input never moves player');}native.push(...await p.evaluate(()=>window.__edgeNative));assert.ok(native.some(e=>e.trusted&&e.type===(touch?'touchmove':'mousemove')),'native trusted pan observed');assert.ok(edge,expectFit?'native edge fit not observed':'native visible actor edge crop not reproduced');console.log('edge',JSON.stringify(edge));console.log('outside',JSON.stringify(outside));assert.deepEqual(errors,[]);assert.deepEqual(blockedWrites,[]);
}catch(e){console.log('diagnostic',JSON.stringify(await p.evaluate(()=>({ready:window.__ready,citizens:window.__cityCitizens?.ready,error:window.__cityCitizens?.error,mode:window.__city?.getMode(),navigation:window.__cityCitizens?.stats?.navigation,shared:window.__citySharedResidents,actors:window.__cityCitizens?.agents?.filter(a=>a.sharedSocialId).map(a=>({id:a.sharedSocialId,actor:[a.x,a.z],arrival:a.navigation?.status,arrived:a.arrived,still:a.still,tag:a.tag?.outerHTML})),loader:document.querySelector('#loader')?.className})).catch(()=>null)));throw e;}finally{writeFileSync(shots+'/report.json',JSON.stringify(report,null,2));await ctx.close();await browser.close();}
