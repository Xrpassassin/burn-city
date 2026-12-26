// Actual paired wanted admission, world rendering, passive observation and
// stand-down. Rendering A/B changes only the existing decorative instance's
// material/geometry in a single frozen scene draw, then restores it.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8389').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const baseline=process.env.PATROL_BASELINE==='1',rollback=process.env.PATROL_ROLLBACK==='1',shots=process.env.PATROL_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const clients=[],browsers=[],delay=ms=>new Promise(r=>setTimeout(r,ms)),wait=120000;
const press=({touch},e)=>touch?e.tap():e.click();
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
async function open(touch){
 const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});browsers.push(browser);
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});
 await c.routeWebSocket(u=>u.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),events=[],requests=[],poses=[],welcomes=[],errors=[],rosters=[];
 const o={p,c,touch,events,requests,poses,welcomes,errors,rosters};clients.push(o);
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text())});
 p.on('websocket',ws=>{
  if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
  ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')events.push(m);if(m.t==='w')welcomes.push(m);if(m.t==='s'&&m.room==='xrpl'){rosters.push({at:Date.now(),wanted:m.wanted||[],peers:(m.p||[]).map(r=>[r[0],r[3],r[4],r[5]])});if(rosters.length>200)rosters.shift()}}catch{}});
  ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')requests.push(m);if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift()}}catch{}});
 });
 const query=new URLSearchParams({mode:'explore',pos:touch?'-7.5,55.2,0':'-7.5,58,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',shot:'1',citysrv:origin});
 if(rollback)query.set('patrolart','0');
 await p.goto(origin+'/?'+query,{waitUntil:'domcontentloaded',timeout:wait});
 await p.bringToFront();
 await p.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
 assert.equal(welcomes.at(-1)?.room,'xrpl');
 o.before=await p.evaluate(()=>({pos:window.__city.P.pos.toArray(),mode:window.__burnMode(),active:!!window.__cityWanted.active,dpr:window.__city.R.getPixelRatio()}));
 assert.equal(o.before.active,false);assert.ok(o.before.dpr>=.59&&o.before.dpr<=.61);
 return o;
}
async function activate(o){
 const p=o.p;await p.bringToFront();
 const settings=p.getByRole('button',{name:'Settings',exact:true});
 if(await settings.isVisible()){await press(o,settings);await press(o,p.getByRole('tab',{name:'Destinations',exact:true}))}
 else await press(o,p.getByRole('button',{name:'Movement and games',exact:true}));
 await press(o,p.locator('[data-city-action="infamous"]'));
 await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 const deadline=Date.now()+15000;while(Date.now()<deadline&&(!o.poses.length||Date.now()-o.poses.at(-1).at>1200||o.poses.at(-1).md!=='w'))await delay(100);
 assert.ok(o.poses.at(-1)?.md==='w'&&Date.now()-o.poses.at(-1).at<=1200);
 await press(o,p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30000});
}
async function auditControls(o){
 const r=await o.p.evaluate(()=>{
  const vis=e=>e&&!e.hidden&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).pointerEvents!=='none';
  const nodes=['#joy','#tUse','.bc-wanted-strike','.bc-wanted-gear','.bc-wanted-drop','#bcMenuGear','#gearBtn'].map(s=>[s,document.querySelector(s)]).filter(([,e])=>vis(e));
  return nodes.map(([id,e])=>{const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,hit=document.elementFromPoint(x,y);return {id,hit:!!hit&&e.contains(hit),box:[b.x,b.y,b.width,b.height]};});
 });
 if(o.touch){assert.ok(r.some(a=>a.id==='#joy')&&r.some(a=>a.id==='#tUse')&&r.some(a=>a.id==='.bc-wanted-strike'));assert.ok(r.every(a=>a.hit),'native touch controls unobstructed '+JSON.stringify(r));}
 return r;
}
async function capture(o,actorId){
 const p=o.p;
 await p.evaluate(async id=>{
  const THREE=await import('three');
  window.__patrolView=()=>{
   const c=window.__city,m=c.S.getObjectByName('wanted-patrol-drones');if(!m||m.count!==1)return null;
   const mat=new THREE.Matrix4();m.getMatrixAt(0,mat);
   const center=new THREE.Vector3().setFromMatrixPosition(mat),peer=window.__peers?.get(id)?.g,mob=window.__cityWanted.active?c.P.pos:peer?.position;
   if(!mob)return null;
   const project=center.clone().project(c.C);return {center:center.toArray(),mob:mob.toArray(),matrix:mat.toArray(),camera:c.C.position.toArray(),project:project.toArray(),count:m.count,cull:m.frustumCulled};
  };
 },actorId);
 // Real orbit naturally brings the existing scout into the camera. Do not
 // move the actor, camera, or patrol for the capture.
 const r=await p.evaluate(async({baseline,rollback})=>{
  const THREE=await import('three'),c=window.__city;
  // Admit the real projected view and draw within the same JS turn, not
  // a later renderer round-trip after the actual marker has orbited away.
  const pose=await new Promise((resolve,reject)=>{
   const until=performance.now()+12000;
   function frame(){const v=window.__patrolView();if(v&&v.project[2]>-1&&v.project[2]<1&&Math.abs(v.project[0])<.65&&Math.abs(v.project[1])<.65)return resolve(v);
    if(performance.now()>=until)return reject(Error('no actual in-view patrol orbit sample'));requestAnimationFrame(frame);}
   frame();
  });
  const m=c.S.getObjectByName('wanted-patrol-drones'),gl=c.R.getContext(),actual=m.geometry,actualMat=m.material;
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,buf=new Uint8Array(w*h*4),matrix=new THREE.Matrix4();m.getMatrixAt(0,matrix);m.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);
  const points=[];
  for(const x of [-.46,.46])for(const y of [-.46,.46])for(const z of [-.46,.46]){
   const q=new THREE.Vector3(x,y,z).applyMatrix4(matrix).applyMatrix4(m.matrixWorld).project(c.C);points.push([(q.x+1)*w/2,(q.y+1)*h/2]);
  }
  const roi={x0:Math.max(0,Math.floor(Math.min(...points.map(p=>p[0])))-3),x1:Math.min(w,Math.ceil(Math.max(...points.map(p=>p[0])))+3),
   y0:Math.max(0,Math.floor(Math.min(...points.map(p=>p[1])))-3),y1:Math.min(h,Math.ceil(Math.max(...points.map(p=>p[1])))+3)};
  let drawn=0;const oldHook=m.onAfterRender,visible=m.visible;
  m.onAfterRender=function(...a){if(a[1]===c.S&&a[2]===c.C)drawn++;return oldHook.apply(this,a)};
  const old=baseline||rollback?actual:new THREE.OctahedronGeometry(.46);
  const oldMat=baseline||rollback?actualMat:new THREE.MeshBasicMaterial({color:0xff754d});
  // The real five-mip bloom can legitimately spread the diamond's glow
  // outside its projected geometry. Read that same frame immediately
  // before bloom using the composer's own final OutputPass into a byte
  // buffer, not by re-rendering or advancing the city. Preserve all pass
  // state and exclude its diagnostic fullscreen copy from draw counts;
  // time only uninstrumented full scene draws. No gameplay input/heartbeat is held for extra scenes.
  const bloom=c.comp.passes.find(p=>p.renderTargetBright&&Array.isArray(p.separableBlurMaterials)),
   output=c.comp.passes.at(-1),bloomRender=bloom?.render,
   rawTarget=new THREE.WebGLRenderTarget(w,h,{depthBuffer:false,stencilBuffer:false,type:THREE.UnsignedByteType});
  const bloomFlag=bloom?.enabled;
  if(!bloom||!output?.uniforms?.tDiffuse||c.comp.passes.slice(c.comp.passes.indexOf(bloom)+1,-1).some(p=>p.enabled))throw Error('unexpected native compositor after bloom');
  let rawCapture=false,rawFrame=null,rawRepeat=null,rawCalls=0,rawTris=0;
  const hashPixels=pixels=>{let hash=2166136261;for(const v of pixels)hash=Math.imul(hash^v,16777619);return hash>>>0;};
  bloom.render=function(renderer,write,read,...args){
   if(rawCapture){
    const calls=renderer.info.render.calls,tris=renderer.info.render.triangles;
    const target=renderer.getRenderTarget(),screen=output.renderToScreen,source=output.uniforms.tDiffuse.value,exposure=output.uniforms.toneMappingExposure.value;
    try{
     output.renderToScreen=false;output.render(renderer,rawTarget,read);rawFrame=new Uint8Array(w*h*4);
     renderer.readRenderTargetPixels(rawTarget,0,0,w,h,rawFrame);
     output.render(renderer,rawTarget,read);rawRepeat=new Uint8Array(w*h*4);renderer.readRenderTargetPixels(rawTarget,0,0,w,h,rawRepeat);
    }finally{output.renderToScreen=screen;output.uniforms.tDiffuse.value=source;output.uniforms.toneMappingExposure.value=exposure;renderer.setRenderTarget(target);}
    rawCalls+=renderer.info.render.calls-calls;rawTris+=renderer.info.render.triangles-tris;
   }
   return bloomRender.call(this,renderer,write,read,...args);
  };
  function draw(g,mat,on=true,copy=false,diagnose=true){
   m.geometry=g;m.material=mat;m.visible=on;drawn=0;rawFrame=rawRepeat=null;rawCalls=rawTris=0;
   rawCapture=diagnose;gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);gl.finish();
   const ms=performance.now()-t;
   if(diagnose&&!rawFrame){if(bloom.enabled)throw Error('no actual pre-bloom frame');rawFrame=rawRepeat=buf.slice();}
   rawCapture=false;
   return {hash:hashPixels(buf),rawHash:rawFrame?hashPixels(rawFrame):null,rawRepeatHash:rawRepeat?hashPixels(rawRepeat):null,ms,calls:c.R.info.render.calls-rawCalls,tris:c.R.info.render.triangles-rawTris,drawn,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,
    programs:c.R.info.programs.length,pixels:copy?buf.slice():null,rawPixels:copy?rawFrame:null,png:copy?c.R.domElement.toDataURL('image/png').split(',')[1]:null};
  }
  const difference=(a,b)=>{
   let changed=0,inRoi=0,brightOrange=0,brightInRoi=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;
    const diff=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
    if(diff>9){changed++;const inside=x>=roi.x0&&x<roi.x1&&y>=roi.y0&&y<roi.y1;if(inside)inRoi++;if(a[i]>180&&a[i]>a[i+1]*1.25&&a[i+1]>a[i+2]*1.1&&a[i+2]<145){brightOrange++;if(inside)brightInRoi++;}}
   }
   return {changed,inRoi,brightOrange,brightInRoi};
  };
  try{
   const unmodified=draw(old,oldMat,true,false,false),unmodifiedNew=old===actual?unmodified:draw(actual,actualMat,true,false,false);
   const hidden=draw(actual,actualMat,false,true),legacy=draw(old,oldMat,true,true),candidate=old===actual?{...legacy}:draw(actual,actualMat,true,true);
   const repeatNew=draw(actual,actualMat,true,false,false),repeatOld=old===actual?repeatNew:draw(old,oldMat,true,false,false),repeatHidden=draw(actual,actualMat,false,false,false);
   const a=difference(legacy.pixels,hidden.pixels),b=difference(candidate.pixels,hidden.pixels),diff=difference(candidate.pixels,legacy.pixels);
   const perf=[{on:false,ms:unmodified.ms},{on:true,ms:unmodifiedNew.ms},{on:true,ms:repeatNew.ms},{on:false,ms:repeatOld.ms}];
   // Only the passive browser can do extra frozen measurements; keep the
   // active player's normal real heartbeat free for the actual stand-down.
   if(!baseline&&!rollback&&!window.__cityWanted.active)for(const on of [false,true,true,false]){
    const d=draw(on?actual:old,on?actualMat:oldMat,true,false,false);perf.push({on,ms:d.ms,calls:d.calls,tris:d.tris});
   }
   const geometryOnly={a:difference(legacy.rawPixels,hidden.rawPixels),b:difference(candidate.rawPixels,hidden.rawPixels),
    hashes:[hidden.rawHash,hidden.rawRepeatHash,legacy.rawHash,legacy.rawRepeatHash,candidate.rawHash,candidate.rawRepeatHash],bloomBefore:bloomFlag,bloomAfter:bloom.enabled};
   for(const d of [legacy,candidate,hidden,repeatNew,repeatOld,repeatHidden]){delete d.pixels;delete d.rawPixels;}
   return {pose,roi,w,h,geometryOnly,repeatHidden,unmodified,unmodifiedNew,actualTriangles:(actual.index?.count??actual.attributes.position.count)/3,oldTriangles:(old.index?.count??old.attributes.position.count)/3,legacy,candidate,hidden,repeatOld,repeatNew,a,b,diff,perf};
  }finally{bloom.render=bloomRender;rawTarget.dispose();m.geometry=actual;m.material=actualMat;m.visible=visible;m.onAfterRender=oldHook;if(old!==actual)old.dispose();if(oldMat!==actualMat)oldMat.dispose();}
 },{baseline,rollback});
 for(const k of ['legacy','candidate','hidden']){if(shots)writeFileSync(shots+'/'+(o.touch?'phone':'desktop')+'-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 const radius=Math.hypot(r.pose.center[0]-r.pose.mob[0],r.pose.center[2]-r.pose.mob[2]),height=r.pose.center[1]-r.pose.mob[1];
 assert.ok(Math.abs(radius-1.6)<.02&&height>=3.27&&height<=3.73,'actual original patrol orbit');
 assert.equal(r.pose.count,1);assert.equal(r.pose.cull,false);
 assert.equal(r.legacy.drawn,1);assert.equal(r.candidate.drawn,1);assert.equal(r.hidden.drawn,0);
 assert.equal(r.legacy.hash,r.repeatOld.hash);assert.equal(r.candidate.hash,r.repeatNew.hash);
 console.log('actual patrol frozen metrics',JSON.stringify({touch:o.touch,rollback,pose:r.pose,roi:r.roi,a:r.a,b:r.b,geometryOnly:r.geometryOnly}));
 assert.equal(r.hidden.hash,r.repeatHidden.hash,'exact full hidden frame repeat');assert.equal(r.unmodified.hash,r.legacy.hash,'diagnostic read leaves actual old composer pixels identical');assert.equal(r.unmodifiedNew.hash,r.candidate.hash,'diagnostic read leaves actual new composer pixels identical');
 const g=r.geometryOnly;assert.equal(g.bloomBefore,g.bloomAfter,'original actual bloom unchanged');for(let i=0;i<g.hashes.length;i+=2){assert.notEqual(g.hashes[i],null);assert.equal(g.hashes[i],g.hashes[i+1],'exact same-frame pre-bloom output repeat');}
 assert.ok(r.a.changed>=30&&r.a.brightOrange>=20&&r.a.brightInRoi/r.a.brightOrange>.95,'actual composed bright obstruction anchored to projected mesh '+JSON.stringify(r.a));
 assert.ok(g.a.changed>=30&&g.a.inRoi/g.a.changed>.95&&g.a.brightOrange>=20,'old orange obstruction proven actual mesh pixels '+JSON.stringify(g.a));
 if(baseline||rollback){assert.equal(r.actualTriangles,8);assert.equal(r.legacy.hash,r.candidate.hash);}
 else{
  assert.ok(r.b.changed>=20&&g.b.changed>=20&&g.b.inRoi/g.b.changed>.95,'new actual visible decorative silhouette');
  assert.ok(r.b.changed<=r.a.changed*.75&&r.b.brightOrange<=r.a.brightOrange*.25,'less screen obstruction and restrained contrast '+JSON.stringify([r.a,r.b]));
  assert.ok(r.actualTriangles<=180);assert.equal(r.legacy.calls,r.candidate.calls);assert.equal(r.candidate.tris-r.legacy.tris,r.actualTriangles-r.oldTriangles);
  assert.equal(r.legacy.tex,r.candidate.tex);assert.equal(r.legacy.geo,r.candidate.geo);
  const oldMs=median(r.perf.filter(x=>!x.on).map(x=>x.ms)),newMs=median(r.perf.filter(x=>x.on).map(x=>x.ms));
  assert.ok(newMs<=oldMs*1.25+20,'bounded actual frozen software renderer cost '+JSON.stringify({oldMs,newMs}));
  // Ignore the first, potentially cold, true draws as a second budget
  // check; these warmed uninstrumented captures cannot hide a regression
  // behind either diagnostic readback or first-material upload.
  const warmed=r.perf.slice(2),warmOldMs=median(warmed.filter(x=>!x.on).map(x=>x.ms)),warmNewMs=median(warmed.filter(x=>x.on).map(x=>x.ms));
  assert.ok(warmNewMs<=warmOldMs*1.25+20,'bounded warmed actual renderer cost '+JSON.stringify({warmOldMs,warmNewMs}));
  r.oldMs=oldMs;r.newMs=newMs;r.warmOldMs=warmOldMs;r.warmNewMs=warmNewMs;
 }
 console.log('actual patrol visual',JSON.stringify({touch:o.touch,baseline,rollback,...r}));
 return r;
}
try{
 const actor=await open(true),observer=await open(false);
 const actorId=actor.welcomes.at(-1).id,observerId=observer.welcomes.at(-1).id;
 // Require real shared position receipts before opting in. The passive
 // native client must already see the actual mobile peer, not a test actor.
 await Promise.all([actor.p.waitForFunction(id=>window.__peers?.has(id),observerId,{timeout:30000}),
  observer.p.waitForFunction(id=>window.__peers?.has(id),actorId,{timeout:30000})]);
 await activate(actor);
 assert.ok(actor.events.some(m=>m.id===actorId&&m.active&&m.why==='street-start'));
 await Promise.all(clients.map(c=>c.p.waitForFunction(()=>window.__city.S.getObjectByName('wanted-patrol-drones')?.count===1,null,{timeout:12000})));
 console.log('real paired patrol receipt',JSON.stringify({actorId,observerId,actorRoster:actor.rosters.at(-1),observerRoster:observer.rosters.at(-1)}));
 assert.ok(actor.rosters.some(r=>r.wanted.some(w=>w[0]===actorId))||actor.events.some(m=>m.id===actorId&&m.active));
 assert.ok(observer.rosters.some(r=>r.wanted.some(w=>w[0]===actorId))||observer.events.some(m=>m.id===actorId&&m.active));
 console.log('active native controls',JSON.stringify(await auditControls(actor)));
 // Draw the passive comparison first while the real actor continues its
 // normal ground heartbeats. The active phone's frozen ABBA then gets
 // immediate native Stand down; don't block it with a second screenshot.
 await capture(observer,actorId);
 if(shots)await observer.p.screenshot({path:shots+'/desktop-live.png'});
 assert.equal(await actor.p.evaluate(()=>window.__cityWanted.active),true);
 await capture(actor,actorId);
 const leave=actor.p.getByRole('button',{name:'Stand down',exact:true});await press(actor,leave);
 await Promise.all(clients.map(c=>c.p.waitForFunction(()=>!window.__cityWanted.active&&window.__city.S.getObjectByName('wanted-patrol-drones')?.count===0,null,{timeout:30000})));
 assert.equal(actor.requests.filter(m=>m.op==='street-start').length,1);assert.equal(actor.requests.filter(m=>m.op==='leave').length,1);
 assert.ok(actor.events.some(m=>m.id===actorId&&!m.active&&m.why==='leave'));
 assert.ok(!observer.events.some(m=>m.id===observer.welcomes.at(-1).id&&m.active));assert.equal(observer.requests.filter(m=>m.op==='street-start').length,0);
 for(const c of clients){const after=await c.p.evaluate(()=>({pos:window.__city.P.pos.toArray(),mode:window.__burnMode(),active:!!window.__cityWanted.active}));assert.ok(Math.hypot(after.pos[0]-c.before.pos[0],after.pos[2]-c.before.pos[2])<.25);assert.equal(after.mode,c.before.mode);assert.equal(after.active,false);assert.deepEqual(c.errors,[]);}
 console.log('actual admission and standdown paired',JSON.stringify({actorId,oneAdmitted:true,oneLeave:true,passive:true}));
}catch(e){for(const c of clients){console.log('patrol native diagnostics',JSON.stringify({touch:c.touch,errors:c.errors,events:c.events.slice(-8),rosters:c.rosters.filter(r=>r.wanted?.length).slice(-12),lastRoster:c.rosters.at(-1),requests:c.requests,view:await c.p.evaluate(()=>({patrol:window.__patrolView?.(),mesh:window.__city?.S.getObjectByName('wanted-patrol-drones')?.count,peers:[...(window.__peers?.entries()||[])].map(([id,p])=>[id,p.g.position.toArray()]),active:window.__cityWanted?.active})).catch(()=>null)}));if(shots)await c.p.screenshot({path:shots+'/'+(c.touch?'phone':'desktop')+'-failed.png'}).catch(()=>{})}throw e}
finally{for(const c of clients)await c.c.close();for(const b of browsers)await b.close()}
