// Actual public Estates visitor-landmark native A/B. No ownership/auth,
// payment, mocked admission, collision overrides or position fabrication.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import sharp from 'sharp';
const base=new URL(process.argv[2]||'http://127.0.0.1:8591').origin;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.KIOSK_SHOTS||'estates-gameplay-preview-output/kiosk';mkdirSync(out,{recursive:true});
const diagnosticBaseline=process.env.KIOSK_DIAGNOSTIC_BASELINE?JSON.parse(readFileSync(process.env.KIOSK_DIAGNOSTIC_BASELINE,'utf8')):null;
if(diagnosticBaseline){assert.ok(!process.env.CI,'diagnostic-only mode is forbidden in hosted CI');assert.equal(process.env.KIOSK_DEVICE,'desktop');assert.equal(diagnosticBaseline.models?.length,7);assert.ok(diagnosticBaseline.models.every(m=>m.triangles===12));console.log('DIAGNOSTIC candidate-only, uses prior actual rollback signature; not a full paired release proof');}
const med=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage']});
async function visible(page,path){
 const samples=[];for(let i=0;i<6;i++){await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const png=await page.screenshot(),d=await sharp(png).metadata(),{data,info}=await sharp(png).extract({left:Math.floor(d.width*.25),top:Math.floor(d.height*.38),width:Math.floor(d.width*.5),height:Math.floor(d.height*.29)}).resize(32,32).removeAlpha().raw().toBuffer({resolveWithObject:true});let lit=0,min=255,max=0;for(let j=0;j<data.length;j+=info.channels){const v=Math.max(...data.subarray(j,j+3));if(v>30)lit++;min=Math.min(min,v);max=Math.max(max,v);}const sample={attempt:i+1,lit:lit/1024,range:max-min};samples.push(sample);if(sample.lit>.2&&sample.range>25){writeFileSync(path,png);return samples;}await page.waitForTimeout(200);}throw Error('actual scene stayed blank '+JSON.stringify(samples));
}
async function inspect(page){
 return page.evaluate(async()=>{
  const T=await import('three'),{createEstatesIslandNavigation}=await import('/js/estates-island-navigation.mjs'),root=__city.S.getObjectByName('burn-city-estates-island'),m=__estatesIslandLive.manifest,n=createEstatesIslandNavigation({manifest:m}),item=m.landmarks.find(o=>o.id==='welcome-kiosk');
  const {x,y,z}=item.position,d=item.dimensions,solids=[];
  const put=(name,x,y,z,w,h,l,color)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,l),new T.MeshStandardMaterial({color,roughness:.86,metalness:0,side:T.DoubleSide}));o.position.set(x,y,z);o.name=name;o.updateMatrix();solids.push(o);};
  put('welcome-kiosk-counter',x,y+.55,z,d.width,.25,d.depth,0x755238);
  for(const sx of [-1,1])for(const sz of [-1,1])put('welcome-kiosk-post-'+sx+'-'+sz,x+sx*(d.width/2-.2),y+d.height/2,z+sz*(d.depth/2-.2),.22,d.height,.22,0x354750);
  put('welcome-kiosk-roof',x,y+d.height,z,d.width+.65,.28,d.depth+.65,0x2a7d8b);put('welcome-kiosk-sign',x,y+d.height+.32,z-d.depth/2+.2,d.width*.72,.55,.16,0x29dfff);
  const row=o=>({name:o.name,pos:o.position.toArray(),params:o.geometry.parameters??null,color:o.material.color.getHex(),type:o.material.type,roughness:o.material.roughness,metalness:o.material.metalness,side:o.material.side,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3,bounds:(o.geometry.computeBoundingBox(),[o.geometry.boundingBox.min.toArray(),o.geometry.boundingBox.max.toArray()]),vertexColors:o.material.vertexColors,grade:o.material.userData?.pocketCourtGrade?.value??null,emissive:o.material.emissive?.getHex()??null,receive:o.receiveShadow,cast:o.castShadow});
  const pavilion=root.getObjectByName('welcome-kiosk-pavilion');let models,batched=false;
  if(pavilion)models=[row(pavilion)];
  else {
   const actual=solids.map(o=>root.getObjectByName(o.name));
   if(actual.every(Boolean))models=actual.map(row);
   else{
    // Actual low-tier startup may have merged old static materials. Verify
    // each genuine original old triangle exists in the rendered local batch.
    const key=(c,...v)=>c+':'+v.map(p=>p.toArray().map(k=>Math.round(k*10000)).join(',')).sort().join(';'),needed=new Map(),v=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
    function walk(o,cb){o.updateMatrix();const g=o.geometry,a=g.attributes.position,ix=g.index;for(let i=0;i<(ix?.count??a.count);i+=3){for(let j=0;j<3;j++)v[j].fromBufferAttribute(a,ix?ix.getX(i+j):i+j).applyMatrix4(o.matrix);cb(key(o.material.color.getHex(),...v));}}
    for(const o of solids)walk(o,k=>needed.set(k,(needed.get(k)||0)+1));
    let hits=0;const palette=[0x755238,0x354750,0x2a7d8b,0x29dfff];for(const o of root.children)if(o.isMesh&&!o.isInstancedMesh&&o.geometry?.attributes.position&&palette.includes(o.material?.color?.getHex()))walk(o,k=>{const count=needed.get(k)||0;if(count>0){needed.set(k,count-1);hits++;}});
    if(hits!==84)throw Error('actual rollback kiosk triangle fingerprints missing '+hits);
    models=solids.map(row);batched=true;
   }
  }
  for(const o of solids){o.geometry.dispose();o.material.dispose();}
  const samples=[];for(let xx=-8;xx<=8;xx+=.25)for(let zz=94;zz<=112;zz+=.25)samples.push(n.isWalkable({x:xx,y:0,z:zz}));
  // Existing in-game public property travel to the closest genuinely safe
  // exterior approach, followed by actual native input for every step.
  const choices=[],safe=(a,b)=>Array.from({length:Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)*4)+1},(_,i)=>{const f=i/Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)*4));return {x:a.x+(b.x-a.x)*f,y:0,z:a.z+(b.z-a.z)*f};}).every(p=>n.isWalkable(p));
  for(const lot of m.lots.filter(l=>l.propertyId)){const start=n.propertyApproach(lot.propertyId);if(!start)continue;for(const zz of [106.8,108.5,110,112]){const points=[start,{x:start.x,y:0,z:zz},{x:0,y:0,z:zz},{x:0,y:0,z:106.8}];if(points.slice(1).every((p,i)=>safe(points[i],p)))choices.push({id:lot.propertyId,start,points:points.slice(1),length:points.slice(1).reduce((d,p,i)=>d+Math.hypot(p.x-points[i].x,p.z-points[i].z),0)});}}
  choices.sort((a,b)=>a.length-b.length||a.id.localeCompare(b.id));if(!choices.length)throw Error('no actual safe kiosk path from public property approach');
  return {models,batched,signature:{manifest:JSON.stringify(m),lots:m.lots.length,collisions:n.collisionCount,landmarks:n.landmarkColliderCount,samples,route:choices[0]}};
 });
}
async function frozen(page,legacy,normal){
 return page.evaluate(async({legacy,normal})=>{
  const T=await import('three'),c=__city,root=c.S.getObjectByName('burn-city-estates-island'),actual=root.getObjectByName('welcome-kiosk-pavilion'),old=new T.Group();
  for(const r of legacy){const p=r.params,o=new T.Mesh(new T.BoxGeometry(p.width,p.height,p.depth),new T.MeshStandardMaterial({color:r.color,roughness:r.roughness,metalness:r.metalness,side:r.side,transparent:false,opacity:1}));o.position.fromArray(r.pos);o.receiveShadow=r.receive;o.castShadow=r.cast;old.add(o);}
  root.add(old);old.updateMatrixWorld(true);const gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,pose=c.P.pos.toArray();
  function draw(on){actual.visible=on;old.visible=!on;gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();gl.finish();const bytes=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);let hash=2166136261;for(const b of bytes)hash=Math.imul(hash^b,16777619);return {bytes,hash:hash>>>0,ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length};}
  try{draw(false);draw(true);const before=draw(false),after=draw(true),againOld=draw(false),againNew=draw(true),perf=[];if(normal)for(const on of [false,true,true,false,true,false,false,true]){const a=draw(on);perf.push({on,ms:a.ms});}let changed=0;for(let i=0;i<before.bytes.length;i+=4)if(Math.abs(before.bytes[i]-after.bytes[i])+Math.abs(before.bytes[i+1]-after.bytes[i+1])+Math.abs(before.bytes[i+2]-after.bytes[i+2])>6)changed++;for(const a of [before,after,againOld,againNew])delete a.bytes;return {before,after,againOld,againNew,changed,perf,poseSame:pose.every((v,i)=>v===c.P.pos.toArray()[i])};}
  finally{actual.visible=true;root.remove(old);old.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});c.comp.render();}
 },{legacy,normal});
}
async function grade(page){
 return page.evaluate(async()=>{
  const T=await import('three'),c=__city,mesh=c.S.getObjectByName('welcome-kiosk-pavilion'),original=mesh?.material,gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,ratio=c.R.getPixelRatio();
  if(!original?.isMeshStandardMaterial||original.userData.pocketCourtGrade!==undefined||original.emissive.getHex()!==0||mesh.userData.noBatch!==1)throw Error('actual independent neutral pavilion material missing');
  const reference=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.04,envMapIntensity:1});if(original.onBeforeCompile!==reference.onBeforeCompile||original.customProgramCacheKey()!==reference.customProgramCacheKey()||original.color.getHex()!==reference.color.getHex()||original.roughness!==reference.roughness||original.metalness!==reference.metalness||original.envMapIntensity!==reference.envMapIntensity)throw Error('unexpected material hook or property');
  mesh.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);mesh.geometry.computeBoundingBox();const bb=mesh.geometry.boundingBox,xy=[];
  for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){const v=new T.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld),eye=v.clone().applyMatrix4(c.C.matrixWorldInverse);if(eye.z>=-c.C.near)throw Error('pavilion bounds cross near plane');v.project(c.C);xy.push([(v.x+1)*w/2,(v.y+1)*h/2]);}
  const box={x0:Math.max(0,Math.floor(Math.min(...xy.map(o=>o[0])))-16),x1:Math.min(w,Math.ceil(Math.max(...xy.map(o=>o[0])))+16),y0:Math.max(0,Math.floor(Math.min(...xy.map(o=>o[1])))-16),y1:Math.min(h,Math.ceil(Math.max(...xy.map(o=>o[1])))+16)};
  const cmp=(a,b)=>{let insideChanged=0,outsideChanged=0,outsideMax=0,outsideGt1=0,offTargetPixels=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2])),inside=x>=box.x0&&x<box.x1&&y>=box.y0&&y<box.y1;if(!inside)offTargetPixels++;if(d){if(inside)insideChanged++;else{outsideChanged++;outsideMax=Math.max(outsideMax,d);if(d>1)outsideGt1++;}}}return{insideChanged,outsideChanged,outsideMax,outsideGt1,offTargetPixels,totalChanged:insideChanged+outsideChanged};};
  const equal=(a,b)=>a.every((v,i)=>v===b[i]),render=()=>{gl.finish();c.R.info.reset();c.comp.render();gl.finish();const p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return {p,stats:{draws:c.R.info.render.calls,tris:c.R.info.render.triangles}};};
  const previous=c.R.getRenderTarget(),target=new T.WebGLRenderTarget(w,h,{format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true}),raw=()=>{c.R.setRenderTarget(target);c.R.render(c.S,c.C);const p=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(target,0,0,w,h,p);c.R.setRenderTarget(previous);return p;};
  try{const on=render();mesh.material=reference;const off=render();mesh.material=original;const again=render();if(!equal(on.p,again.p))throw Error('actual pavilion grade compositor unstable');const a=raw();mesh.material=reference;const b=raw();mesh.material=original;const repeat=raw();if(!equal(a,repeat))throw Error('actual pavilion raw unstable');const day=c.U.day.value,storm=c.U.storm.value,wet=c.U.wet.value;if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h||c.R.getPixelRatio()!==ratio)throw Error('actual buffer changed');return {w,h,ratio,box,raw:cmp(a,b),compositor:cmp(on.p,off.p),on:on.stats,off:off.stats,day,storm,wet,gain:0,reference:'fresh ordinary MeshStandardMaterial, independently authored exact parameters'};}
  finally{mesh.material=original;reference.dispose();c.R.setRenderTarget(previous);target.dispose();c.comp.render();}
 });
}
function gradeGate(g){assert.ok(g.raw.offTargetPixels>g.w*g.h*.3);assert.deepEqual(g.on,g.off);assert.equal(g.gain,0);assert.equal(g.raw.totalChanged,0,'neutral material differs from independent ordinary raw shader');assert.equal(g.compositor.totalChanged,0,'neutral material differs from independent ordinary compositor');}
try{
 for(const [device,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(a=>!process.env.KIOSK_DEVICE||a[0]===process.env.KIOSK_DEVICE)){
  let prior=diagnosticBaseline?.signature??null,legacy=diagnosticBaseline?.models??null,oldRoute=null;
  for(const enabled of diagnosticBaseline?[true]:[false,true]){
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'}),page=await ctx.newPage(),errors=[],writes=[],leaseErrors=[],label=enabled?'new':'old';
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});page.on('response',r=>{if(new URL(r.url()).pathname.startsWith('/api/estates/instance/')&&r.status()>=400)leaseErrors.push([new URL(r.url()).pathname,r.status()]);});
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(r.request().method()!=='GET'&&!/^\/api\/estates\/instance\/(enter|leave|heartbeat)$/.test(u.pathname)){writes.push([r.request().method(),u.pathname]);return r.abort();}return r.continue();});await ctx.routeWebSocket(u=>u.host!==new URL(base).host,ws=>ws.close());
   await ctx.addInitScript(()=>localStorage.setItem('bc_f_realtime','0'));
   const wait=(fn,arg=null,t=90000)=>page.waitForFunction(fn,arg,{timeout:t,polling:100}),get=()=>page.evaluate(()=>{const c=__city,r=c.S.getObjectByName('burn-city-estates-island');return {p:c.P.pos.toArray().map((v,i)=>i===0?v-650:v),cam:c.C.position.toArray(),yaw:c.input.yp.yaw,frame:c.R.info.render.frame,active:__estatesIslandLive.active,root:r.visible,burn:c.N.BURN.group.visible,ground:c.P.onGround,mode:c.getMode()};}),snap=n=>visible(page,out+'/'+device+'-'+label+'-'+n+'.png');
   async function hold(key,predicate,arg,timeout=90000,strength=.7){if(!touch){await page.keyboard.down(key);try{await wait(predicate,arg,timeout);}finally{await page.keyboard.up(key);}return;}const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+strength*(key==='w'?-42:42)}]});await wait(predicate,arg,timeout);}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
   async function moveTo(goal){for(let i=0;i<3;i++){const p=(await get()).p,len=Math.hypot(goal.x-p[0],goal.z-p[2]);if(len<.65)return;const yaw=Math.atan2(p[0]-goal.x,p[2]-goal.z);await page.evaluate(y=>{__city.input.yp.yaw=y;__city.input.yp.pitch=0;},yaw);await hold('w',({x,z,dx,dz,length})=>{const p=__city.P.pos;return ((p.x-650-x)*dx+(p.z-z)*dz)/length>=length-.35;},{x:p[0],z:p[2],dx:goal.x-p[0],dz:goal.z-p[2],length:len});}const p=(await get()).p;assert.ok(Math.hypot(goal.x-p[0],goal.z-p[2])<.85,'actual native route endpoint');}
   const face=()=>page.evaluate(()=>{__city.input.yp.yaw=0;__city.input.yp.pitch=0;});
   const settle=()=>wait(()=>{const c=__city,p=c.P.pos,o=c.C.position;return c.P.onGround&&Math.abs(o.x-(p.x+Math.sin(c.input.yp.yaw)*7))<.22&&Math.abs(o.z-(p.z+Math.cos(c.input.yp.yaw)*7))<.22;},null,30000);
   const setDay=async d=>{await page.evaluate(d=>{document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value=String(d);e.dispatchEvent(new Event('input',{bubbles:true}));},d);await wait(d=>Math.abs(__city.U.day.value-d)<.001,d,30000);};
   try{
    const flags=new URLSearchParams({noguide:'1',live:'0',q:'low',view:'street',noaegis:'1',synccompile:'1',weather:'clear',tod:'.85',debug:'1'});if(!enabled)flags.set('estatekiosk','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded',timeout:120000});await wait(()=>window.__ready&&window.__city?.R&&window.__estatesIslandLive?.manifest&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,180000);
    const origin=await get();assert.equal(origin.active,false);
    const prelim=await page.evaluate(async()=>{const {createEstatesIslandNavigation}=await import('/js/estates-island-navigation.mjs'),m=__estatesIslandLive.manifest,n=createEstatesIslandNavigation({manifest:m}),lot=m.lots.filter(l=>l.propertyId).map(l=>({id:l.propertyId,p:n.propertyApproach(l.propertyId)})).filter(o=>o.p).sort((a,b)=>Math.hypot(a.p.x,a.p.z-107)-Math.hypot(b.p.x,b.p.z-107));return lot[0];});
    // Inspect after actual public lease entry; nearest safe itinerary was computed
    // from canonical navigation. Retarget via existing public action if necessary.
    assert.equal(await page.evaluate(id=>__estatesIslandLive.teleportToProperty(id),prelim.id),true);await wait(()=>__estatesIslandLive.active&&__city.P.onGround&&__city.S.getObjectByName('burn-city-estates-island').visible);
    const actual=await inspect(page);if(!enabled){assert.equal(actual.models.length,7);assert.ok(actual.models.every(m=>m.triangles===12));legacy=actual.models;prior=actual.signature;}else{assert.deepEqual(actual.signature,prior);assert.equal(actual.models.length,1);assert.equal(actual.models[0].triangles,1172);assert.equal(actual.models[0].grade,null);assert.equal(actual.models[0].emissive,0);}
    assert.equal(actual.signature.lots,33);assert.equal(actual.signature.landmarks,11);writeFileSync(out+'/'+device+'-'+label+'-signature.json',JSON.stringify(actual,null,2));console.log(device,label,'actual model/path',JSON.stringify({models:actual.models,batched:actual.batched,route:actual.signature.route,lots:33}));
    if(prelim.id!==actual.signature.route.id)assert.equal(await page.evaluate(id=>__estatesIslandLive.teleportToProperty(id),actual.signature.route.id),true);
    const start=await get(),route=actual.signature.route;assert.ok(Math.hypot(start.p[0]-route.start.x,start.p[2]-route.start.z)<.02);assert.equal(start.burn,false);await setDay(.85);
    for(const p of route.points)await moveTo(p);const approach=await get();assert.ok(Math.abs(approach.p[0])<.85&&Math.abs(approach.p[2]-106.8)<.85);await face();await settle();
    const prompt=page.locator('#bcEstatesLivePrompt');await prompt.getByRole('button',{name:'Explore landmark',exact:true}).waitFor({timeout:20000});
    const explore=prompt.getByRole('button',{name:'Explore landmark',exact:true});if(touch)await explore.tap();else await explore.click();const details=prompt.getByRole('button',{name:'Back to exploring',exact:true});await details.waitFor({state:'visible'});const heading=await prompt.locator('h3').textContent(),disclaimer=await prompt.locator('p.muted').textContent();console.log(device,label,'actual public landmark detail',JSON.stringify({heading,disclaimer,approach:approach.p}));assert.equal(heading,'Estates Welcome Kiosk');assert.equal(disclaimer,'Public landmark · informational interaction only · no ownership or transaction is implied.');await snap('landmark');if(touch)await details.tap();else await details.click();
    await settle();const captures={approach:await snap('normal')},frames={},grades={},gradeFailures=[];
    const checkGrade=(kind,g,night=false)=>{const metric={...g,threshold:{max:1,count:g.w*g.h*.001},outsideFraction:g.compositor.outsideChanged/(g.w*g.h)};writeFileSync(out+'/'+device+'-'+label+'-grade-'+kind+'.json',JSON.stringify(metric,null,2));console.log(device,label,'strict grade metric',kind,JSON.stringify(metric));try{gradeGate(g,night);}catch(error){if(!diagnosticBaseline)throw error;gradeFailures.push({kind,message:error.message});console.log('DIAGNOSTIC strict gate failed; continuing only to collect evidence, never a pass',kind,error.message);}};
    if(enabled){frames.normal=await frozen(page,legacy,true);const f=frames.normal;assert.equal(f.before.hash,f.againOld.hash);assert.equal(f.after.hash,f.againNew.hash);assert.notEqual(f.before.hash,f.after.hash);assert.ok(f.changed>=1000&&f.poseSame&&f.after.draws<=f.before.draws&&f.after.tris-f.before.tris<=1172);for(const k of ['geo','tex','progs'])assert.equal(f.before[k],f.after[k]);const old=med(f.perf.filter(o=>!o.on).map(o=>o.ms)),now=med(f.perf.filter(o=>o.on).map(o=>o.ms));assert.ok(now<=old*1.25+20);console.log(device,'native paired art',JSON.stringify({old,now,deltaDraw:f.after.draws-f.before.draws,deltaTri:f.after.tris-f.before.tris,changed:f.changed}));grades.day=await grade(page);checkGrade('day',grades.day);assert.ok(Math.abs(grades.day.day-.85)<.001);}
    // Real continued movement into unchanged original counter collider.
    await hold('w',z=>__city.P.pos.z<=z,103.8,90000,.60);const near=await get();await hold('w',f=>__city.R.info.render.frame>=f+35,near.frame,40000,.60);const stopped=await get();await hold('w',f=>__city.R.info.render.frame>=f+25,stopped.frame,40000,.60);const blocked=await get();
    const collision=await page.evaluate(async({p})=>{const {createEstatesIslandNavigation}=await import('/js/estates-island-navigation.mjs'),m=__estatesIslandLive.manifest,n=createEstatesIslandNavigation({manifest:m}),k=m.landmarks.find(o=>o.id==='welcome-kiosk');const x=p[0],z=p[2],step=.65*.6;let boundary=null;for(let i=0;i<=1500;i++){const q=k.position.z+k.dimensions.depth/2+1.5-i*.001;if(!n.isWalkable({x,y:0,z:q})){boundary=q;break;}}const predicted=n.move({x,y:0,z},{x:0,y:0,z:-step});return{boundary,maxNativeSubdivision:step,actualWalkable:n.isWalkable({x,y:0,z}),nextBlocked:predicted.blockedZ,nextPosition:predicted.position};},{p:blocked.p});
    console.log(device,label,'actual sustained kiosk collision',JSON.stringify({near:near.p,stopped:stopped.p,blocked:blocked.p,collision}));
    // The unchanged navigation resolves steps up to playerRadius*.6=.39m;
    // different real frame/touch phases can stop anywhere in that final
    // subdivision. Derive the bound from the actual canonical nav, verify
    // the actual point is walkable and the next full permitted step blocks.
    assert.ok(collision.boundary!==null&&Math.abs(collision.boundary-103.2)<.002);
    assert.ok(collision.actualWalkable&&collision.nextBlocked&&blocked.p[2]>=collision.boundary-.001&&blocked.p[2]<=collision.boundary+collision.maxNativeSubdivision+.002&&Math.abs(blocked.p[2]-stopped.p[2])<.10);
    await settle();captures.close=await snap('close');
    if(enabled){frames.close=await frozen(page,legacy,false);assert.equal(frames.close.before.hash,frames.close.againOld.hash);assert.equal(frames.close.after.hash,frames.close.againNew.hash);assert.ok(frames.close.changed>=1000);}
    await hold('s',z=>__city.P.pos.z>=z,106.6,90000,.65);const retreat=await get();await settle();captures.retreat=await snap('retreat');
    if(enabled){await setDay(.04);captures.night=await snap('night');grades.night=await grade(page);checkGrade('night',grades.night,true);await setDay(.85);await page.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});await wait(()=>__city.U.storm.value>=.30&&__city.U.wet.value>=.85,null,120000);await setDay(.85);captures.rain=await snap('rain');grades.rain=await grade(page);checkGrade('rain',grades.rain);assert.ok(grades.rain.storm>=.30&&grades.rain.wet>=.85&&grades.rain.gain===0&&grades.day.gain===0);console.log(device,'actual ordinary material exact parity',JSON.stringify(grades));}
    const exit=page.locator('#bcEstatesExit');if(touch)await exit.tap();else await exit.click();await wait(()=>!__estatesIslandLive.active&&__city.N.BURN.group.visible&&window.__estatesCityPresencePaused===false);const returned=await get();assert.ok(returned.p.every((v,i)=>Math.abs(v-origin.p[i])<.05));captures.return=await snap('return');
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(leaseErrors,[]);
    if(oldRoute)assert.ok(Math.abs(collision.boundary-oldRoute.collision.boundary)<.002&&Math.abs(blocked.p[2]-oldRoute.blocked.p[2])<=collision.maxNativeSubdivision+.003&&Math.hypot(approach.p[0]-oldRoute.approach.p[0],approach.p[2]-oldRoute.approach.p[2])<1);
    const record={enabled,diagnosticOnly:!!diagnosticBaseline,actual,start,approach,blocked,collision,retreat,returned,origin,captures,frames,grades,gradeFailures,errors,writes,leaseErrors};oldRoute=record;writeFileSync(out+'/'+device+'-'+label+'.json',JSON.stringify(record,null,2));console.log(diagnosticBaseline?'DIAGNOSTIC candidate native measurements complete (paired release proof incomplete)':'PASS',device,label,'native kiosk walk, collision/read-only interaction and visible return',JSON.stringify({approach:approach.p,blocked:blocked.p,retreat:retreat.p,returned:returned.p,captures}));if(diagnosticBaseline)assert.deepEqual(gradeFailures,[],'DIAGNOSTIC strict grade gates failed; HOLD, no release');
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
