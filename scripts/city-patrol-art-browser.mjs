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
// Keep the real active lifecycle short and the actual renderer benchmark
// independent. The benchmark phone is passive; the genuine desktop actor
// continues normal movement heartbeats and ordinary patrol damage.
async function freshWalkingReceipt(o,id,after){
 const until=Date.now()+6000;
 while(Date.now()<until){
  const pose=o.poses.findLast(p=>p.at>after&&p.md==='w'),roster=o.rosters.findLast(r=>r.at>after&&r.wanted.some(w=>w[0]===id));
  if(pose&&roster)return {poseAt:pose.at,rosterAt:roster.at};
  await delay(50);
 }
 throw Error('no fresh actual active walking and wanted receipt between renderer pairs');
}
async function freshPeerReceipt(driver,phone,id,after){
 const receipt=await freshWalkingReceipt(driver,id,after),until=Date.now()+6000;
 while(Date.now()<until){
  const roster=phone.rosters.findLast(r=>r.at>after&&r.wanted.some(w=>w[0]===id));
  if(roster)return {...receipt,passiveRosterAt:roster.at};
  await delay(50);
 }
 throw Error('no actual passive wanted receipt between renderer pairs');
}
async function passiveRendererCost(o,driver,id,first){
 const p=o.p;
 await p.evaluate(async()=>{
  const THREE=await import('three'),c=window.__city,m=c.S.getObjectByName('wanted-patrol-drones');
  if(window.__cityWanted.active||m?.count!==1)throw Error('passive renderer cost requires real visible peer patrol');
  window.__patrolCost={THREE,m,actual:m.geometry,actualMat:m.material,
   old:new THREE.OctahedronGeometry(.46),oldMat:new THREE.MeshBasicMaterial({color:0xff754d})};
 });
 const samples=[],receipts=[];
 try{
  receipts.push(await freshPeerReceipt(driver,o,id,Date.now()));
  // Each real admission warms once, then measures three pairs. Across
  // two admissions both orders occur exactly three times. No discarded
  // measured samples, retries or artificial health/clock changes.
  for(let i=-1;i<3;i++){
   const order=i<0||(first+i)%2===0?[false,true]:[true,false];
   const pair=await p.evaluate(async order=>{
    const {THREE,m,actual,actualMat,old,oldMat}=window.__patrolCost,c=window.__city,gl=c.R.getContext(),
     mat=new THREE.Matrix4(),buf=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    const view=()=>{if(window.__cityWanted.active||m.count!==1||!m.visible||m.geometry!==actual||m.material!==actualMat)return null;
     m.getMatrixAt(0,mat);const q=new THREE.Vector3().setFromMatrixPosition(mat).project(c.C);
     if(q.z<=-1||q.z>=1||Math.abs(q.x)>=.65||Math.abs(q.y)>=.65)return null;
     return {project:q.toArray(),matrix:mat.toArray(),camera:c.C.matrixWorld.toArray(),projection:c.C.projectionMatrix.toArray()};};
    const pose=await new Promise((resolve,reject)=>{const until=performance.now()+12000;function frame(){const v=view();if(v)return resolve(v);if(performance.now()>=until)return reject(Error('no actual in-view orbit for renderer pair'));requestAnimationFrame(frame);}frame();});
    const hook=m.onAfterRender;let drawn=0;
    m.onAfterRender=function(...a){if(a[1]===c.S&&a[2]===c.C)drawn++;return hook.apply(this,a)};
    const results=[],started=performance.now();
    function draw(on){
     m.geometry=on?actual:old;m.material=on?actualMat:oldMat;drawn=0;
     const pre=performance.now();gl.finish();const t=performance.now();c.R.info.reset();
     c.comp.render();const submitted=performance.now();
     gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,buf);
     const read=performance.now();gl.finish();const end=performance.now();
     return {on,ms:end-t,preFinishMs:t-pre,submitMs:submitted-t,readbackMs:read-submitted,postFinishMs:end-read,
      drawn,calls:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures};
    }
    let completion;
    try{
     // A real, fully read-back frame of the existing live candidate
     // drains work queued by the ordinary game loop before timing either
     // label. gl.finish alone did not drain that queue in our identical
     // A/A diagnostic. Always do this once per pair, before its order;
     // log the completion separately, never discard measured samples.
     completion=draw(true);
     for(const on of order)results.push(draw(on));
    }finally{m.geometry=actual;m.material=actualMat;m.onAfterRender=hook;}
    const duration=performance.now()-started,after=view();
    if(!after||JSON.stringify(after)!==JSON.stringify(pose))throw Error('actual frozen renderer pair changed view');
    return {order,completion,results,duration,pose};
   },order);
   assert.deepEqual(pair.results.map(r=>r.on),order);assert.ok([pair.completion,...pair.results].every(r=>r.drawn===1&&Number.isFinite(r.ms)&&r.ms>0));
   assert.equal(pair.completion.on,true);
   if(i>=0){
    const a=pair.results.find(r=>!r.on),b=pair.results.find(r=>r.on),drain=pair.completion;
    assert.equal(a.calls,b.calls);assert.equal(b.tris-a.tris,154);assert.equal(a.geo,b.geo);assert.equal(a.tex,b.tex);
    for(const key of ['calls','tris','geo','tex'])assert.equal(drain[key],b[key],'completed live candidate frame parity');
    samples.push(pair);
   }else console.log('passive native renderer warmup and completion',JSON.stringify({touch:o.touch,first,pair}));
   receipts.push(await freshPeerReceipt(driver,o,id,Date.now()));
  }
 }finally{await p.evaluate(()=>{const s=window.__patrolCost;if(s){s.m.geometry=s.actual;s.m.material=s.actualMat;s.old.dispose();s.oldMat.dispose();delete window.__patrolCost;} });}
 assert.equal(samples.length,3);assert.equal(receipts.length,5);
 return {samples,receipts};
}
// Capture the real active phone's next ordinarily rendered composed frame.
// Never force an extra scene render or hold its simulation for A/B draws.
async function captureLiveActive(o){
 await o.p.bringToFront();
 const r=await o.p.evaluate(async()=>{
  const THREE=await import('three'),c=window.__city,m=c.S.getObjectByName('wanted-patrol-drones');
  if(!window.__cityWanted.active||m?.count!==1)throw Error('ordinary active capture requires actual visible scout');
  return new Promise((resolve,reject)=>{
   const comp=c.comp,render=comp.render,hook=m.onAfterRender,mat=new THREE.Matrix4();
   let drawn=0,finished=false,timer;
   function cleanup(){if(finished)return;finished=true;clearTimeout(timer);comp.render=render;m.onAfterRender=hook;}
   m.onAfterRender=function(...a){if(a[1]===c.S&&a[2]===c.C)drawn++;return hook.apply(this,a);};
   comp.render=function(...a){
    drawn=0;const result=render.apply(this,a);
    if(finished||drawn!==1||!window.__cityWanted.active||m.count!==1||!m.visible)return result;
    m.getMatrixAt(0,mat);const center=new THREE.Vector3().setFromMatrixPosition(mat),project=center.clone().project(c.C);
    if(project.z<=-1||project.z>=1||Math.abs(project.x)>=.65||Math.abs(project.y)>=.65)return result;
    try{const actual={drawn,center:center.toArray(),mob:c.P.pos.toArray(),project:project.toArray(),count:m.count,cull:m.frustumCulled,
     triangles:(m.geometry.index?.count??m.geometry.attributes.position.count)/3,w:c.R.domElement.width,h:c.R.domElement.height,
     png:c.R.domElement.toDataURL('image/png').split(',')[1]};
     cleanup();resolve(actual);
    }catch(e){cleanup();reject(e);}
    return result;
   };
   timer=setTimeout(()=>{cleanup();reject(Error('no ordinary composed active patrol frame'));},12000);
  });
 });
 if(shots)writeFileSync(shots+'/phone-live-active.png',Buffer.from(r.png,'base64'));delete r.png;
 const radius=Math.hypot(r.center[0]-r.mob[0],r.center[2]-r.mob[2]),height=r.center[1]-r.mob[1];
 assert.ok(Math.abs(radius-1.6)<.02&&height>=3.27&&height<=3.73,'actual ordinary live patrol orbit');
 assert.equal(r.drawn,1);assert.equal(r.count,1);assert.equal(r.cull,false);assert.equal(r.triangles,baseline||rollback?8:162);
 assert.ok(r.w>0&&r.h>0);
 console.log('actual active phone ordinary composed frame',JSON.stringify(r));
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
  // Timing from this frozen image includes cold upload and GPU queue
  // noise. Both viewports must separately pass the mandatory balanced
  // uninstrumented warmed benchmark below, with the unchanged margin.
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
 // Passive desktop A/B, then the active phone's ordinary live composed
 // frame and immediate trusted Stand down. No active frozen render batch.
 await capture(observer,actorId);
 if(shots)await observer.p.screenshot({path:shots+'/desktop-live.png'});
 assert.equal(await actor.p.evaluate(()=>window.__cityWanted.active),true);
 await freshWalkingReceipt(actor,actorId,Date.now());
 await captureLiveActive(actor);
 const leave=actor.p.getByRole('button',{name:'Stand down',exact:true});await press(actor,leave);
 await Promise.all(clients.map(c=>c.p.waitForFunction(()=>!window.__cityWanted.active&&window.__city.S.getObjectByName('wanted-patrol-drones')?.count===0,null,{timeout:30000})));
 assert.equal(actor.requests.filter(m=>m.op==='street-start').length,1);assert.equal(actor.requests.filter(m=>m.op==='leave').length,1);
 assert.ok(actor.events.some(m=>m.id===actorId&&!m.active&&m.why==='leave'));
 assert.ok(!observer.events.some(m=>m.id===observer.welcomes.at(-1).id&&m.active));assert.equal(observer.requests.filter(m=>m.op==='street-start').length,0);
 for(const c of clients){const after=await c.p.evaluate(()=>({pos:window.__city.P.pos.toArray(),mode:window.__burnMode(),active:!!window.__cityWanted.active}));assert.ok(Math.hypot(after.pos[0]-c.before.pos[0],after.pos[2]-c.before.pos[2])<.25);assert.equal(after.mode,c.before.mode);assert.equal(after.active,false);assert.deepEqual(c.errors,[]);}
 console.log('actual admission and standdown paired',JSON.stringify({actorId,oneAdmitted:true,oneLeave:true,passive:true}));
 // The completed primary lifecycle above is independent of this benchmark.
 // Reverse roles using genuine native desktop admissions. The now-passive
 // phone renders the same real scout at the same quality and viewport.
 const beginRun=async(driver,viewer,id)=>{
  const count=driver.events.filter(m=>m.id===id&&m.active&&m.why==='street-start').length;
  await activate(driver);
  await Promise.all(clients.map(c=>c.p.waitForFunction(()=>window.__city.S.getObjectByName('wanted-patrol-drones')?.count===1,null,{timeout:12000})));
  assert.equal(driver.events.filter(m=>m.id===id&&m.active&&m.why==='street-start').length,count+1);
  assert.equal(await viewer.p.evaluate(()=>window.__cityWanted.active),false);
  await freshPeerReceipt(driver,viewer,id,Date.now());
 };
 const endRun=async(driver,id)=>{
  const count=driver.events.filter(m=>m.id===id&&!m.active&&m.why==='leave').length;
  await driver.p.bringToFront();await press(driver,driver.p.getByRole('button',{name:'Stand down',exact:true}));
  await Promise.all(clients.map(c=>c.p.waitForFunction(()=>!window.__cityWanted.active&&window.__city.S.getObjectByName('wanted-patrol-drones')?.count===0,null,{timeout:30000})));
  assert.equal(driver.events.filter(m=>m.id===id&&!m.active&&m.why==='leave').length,count+1);
 };
 await beginRun(observer,actor,observerId);
 await actor.p.bringToFront();
 await capture(actor,observerId); // full native phone A/B, actual passive peer
 await endRun(observer,observerId);
 if(!baseline&&!rollback){
  for(const [viewer,driver,id] of [[actor,observer,observerId],[observer,actor,actorId]]){
   const groups=[];
   for(const first of [0,3]){
    await beginRun(driver,viewer,id);await viewer.p.bringToFront();
    groups.push(await passiveRendererCost(viewer,driver,id,first));
    await endRun(driver,id);
   }
   const samples=groups.flatMap(g=>g.samples),costs=samples.flatMap(p=>p.results),receipts=groups.flatMap(g=>g.receipts);
   const warmOldMs=median(costs.filter(x=>!x.on).map(x=>x.ms)),warmNewMs=median(costs.filter(x=>x.on).map(x=>x.ms));
   assert.equal(samples.length,6);assert.deepEqual(samples.map(p=>p.order),[[false,true],[true,false],[false,true],[true,false],[false,true],[true,false]]);
   assert.equal(receipts.length,10);
   console.log('passive native true renderer pairs',JSON.stringify({touch:viewer.touch,samples,receipts,warmOldMs,warmNewMs}));
   assert.ok(warmNewMs<=warmOldMs*1.25+20,'bounded warmed actual renderer cost '+JSON.stringify({touch:viewer.touch,warmOldMs,warmNewMs}));
  }
 }
 const desktopRuns=baseline||rollback?1:3,phoneRuns=baseline||rollback?1:3;
 for(const [c,id,runs] of [[observer,observerId,desktopRuns],[actor,actorId,phoneRuns]]){
  assert.equal(c.requests.filter(m=>m.op==='street-start').length,runs);assert.equal(c.requests.filter(m=>m.op==='leave').length,runs);
  assert.equal(c.events.filter(m=>m.id===id&&m.active&&m.why==='street-start').length,runs);
  assert.equal(c.events.filter(m=>m.id===id&&!m.active&&m.why==='leave').length,runs);
 }
 for(const c of clients){const after=await c.p.evaluate(()=>({pos:window.__city.P.pos.toArray(),mode:window.__burnMode(),active:!!window.__cityWanted.active}));assert.ok(Math.hypot(after.pos[0]-c.before.pos[0],after.pos[2]-c.before.pos[2])<.25);assert.equal(after.mode,c.before.mode);assert.equal(after.active,false);assert.deepEqual(c.errors,[]);}
 console.log('actual independent passive renderer proof complete',JSON.stringify({desktopRuns,phoneRuns,primarySingleAdmission:true}));
}catch(e){for(const c of clients){console.log('patrol native diagnostics',JSON.stringify({touch:c.touch,errors:c.errors,events:c.events.slice(-8),rosters:c.rosters.filter(r=>r.wanted?.length).slice(-12),lastRoster:c.rosters.at(-1),requests:c.requests,view:await c.p.evaluate(()=>({patrol:window.__patrolView?.(),mesh:window.__city?.S.getObjectByName('wanted-patrol-drones')?.count,peers:[...(window.__peers?.entries()||[])].map(([id,p])=>[id,p.g.position.toArray()]),active:window.__cityWanted?.active})).catch(()=>null)}));if(shots)await c.p.screenshot({path:shots+'/'+(c.touch?'phone':'desktop')+'-failed.png'}).catch(()=>{})}throw e}
finally{for(const c of clients)await c.c.close();for(const b of browsers)await b.close()}
