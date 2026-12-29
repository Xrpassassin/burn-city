// Actual committed city world and WebGL, matched rollback/default park site.
// No mocked models, no traffic/economy/authority changes. Read-only snapshot
// routes; native keyboard/joystick movement from supported QA staging pose.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8583').origin;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.PARK_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const names=['public-park-benches','public-park-lanterns'],browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
async function inspect(page,touch){
 return page.evaluate(async({names,touch})=>{
  const THREE=await import('three'),c=window.__city,meshes=names.map(n=>c.S.getObjectByName(n)),glow=c.S.getObjectByName('public-park-lamp-glow');
  if(meshes.some(m=>!m?.isInstancedMesh||m.count<1)||!glow?.isPoints)throw Error('actual park seating/lighting absent');
  const hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;};
  const round=n=>Number.isFinite(n)?+n.toFixed(6):null,point=p=>[p.x,p.y??0,p.z].map(round),sort=(a,b)=>a[0]-b[0]||a[1]-b[1]||String(a[2]).localeCompare(String(b[2]));
  const geom=g=>{g.computeBoundingBox();return{triangles:(g.index?.count??g.attributes.position.count)/3,bounds:[point(g.boundingBox.min),point(g.boundingBox.max)],attrs:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:g.index?hash(g.index.array):null};};
  const describe=m=>({name:m.name,count:m.count??1,matrix:m.instanceMatrix?hash(m.instanceMatrix.array):point(m.position),geometry:geom(m.geometry),instanceColor:m.instanceColor?hash(m.instanceColor.array):null,material:{type:m.material.type,color:m.material.color?.getHex()??null,vertexColors:m.material.vertexColors,roughness:m.material.roughness??null,metalness:m.material.metalness??null,transparent:m.material.transparent,depthWrite:m.material.depthWrite,emissive:m.material.emissive?.getHex()??null,emissiveIntensity:m.material.emissiveIntensity??null,size:m.material.size??null,blending:m.material.blending,sizeAttenuation:m.material.sizeAttenuation??null,map:m.material.map?.image?[m.material.map.image.width,m.material.map.image.height]:null},cast:m.castShadow,receive:m.receiveShadow});
  const other=['district-park-trunks','district-park-canopies','shore-park-grass','shore-park-trunks','shore-park-canopies','park-shade-tree-oak','park-shade-tree-willow'].map(n=>c.S.getObjectByName(n)).filter(Boolean).map(describe);
  const modelLots=window.__buildings2?.lots||[],modelHeight=new Map();
  for(const l of modelLots){const o=c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6);if(!o||!Number.isFinite(l.colH)||Math.abs(l.colH-l.s.h)>1e-6||Math.abs(o.h-l.h)>1e-6)throw Error('actual optional building height not verified');modelHeight.set(o,l.colH);}
  const fixed=c.colliders.filter(o=>!o.node).map(o=>[o.x,o.z,o.r,modelHeight.get(o)??o.h].map(round)).sort(sort);
  const tower=c.colliders.filter(o=>o.node).map(o=>{const n=o.node;if(Math.abs(o.r-n.w*1.05)>1e-6||Math.abs(o.h-n.h*.42)>1e-6)throw Error('actual tower collider equation');return [round(o.x),round(o.z),n.name,round(n.w0??n.w),round(n.h0??n.h)];}).sort(sort);
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const safe=(a,omit=null)=>!c.isCitySurfaceWet(a.x,a.z)&&Math.abs(c.groundAt(a.x,a.z,3))<.15&&!c.colliders.some(o=>o!==omit&&o.r>0&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.54)&&!window.__onRoad(a.x,a.z,-1.8);
  const viewSafe=a=>!c.colliders.some(o=>o.r>0&&a.y<(o.h||0)+.1&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.25);
  const matrix=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),lp=new THREE.Vector3(),world=(v,p,q)=>new THREE.Vector3(...v).applyQuaternion(q).add(p),choices=[];
  const bench=meshes[0],lamp=meshes[1];
  for(let i=0;i<bench.count;i++){
   bench.getMatrixAt(i,matrix);matrix.decompose(p,q,s);
   let li=-1,dist=Infinity,light=null;
   for(let j=0;j<lamp.count;j++){lamp.getMatrixAt(j,matrix);lp.setFromMatrixPosition(matrix);const d=Math.hypot(lp.x-p.x,lp.z-p.z);if(d<dist){dist=d;li=j;light=lp.clone();}}
   if(li<0||dist>4.5)continue;
   const localLight=light.clone().sub(p).applyQuaternion(q.clone().invert());
   for(const side of [-1,1]){
    const start=world([-side*1.6,0,1.15],p,q),end=world([side*1.6,0,1.15],p,q);
    if(!Array.from({length:19},(_,i)=>start.clone().lerp(end,i/18)).every(a=>safe(a)))continue;
    const target=world([localLight.x*.25,1.10,localLight.z*.32],p,q);
    const normalCamera=world([side*(touch?1.8:3.1),2.95,touch?7.3:6.3],p,q);
    const closeCamera=world([side*1.5,1.65,3.25],p,q),closeTarget=world([0,.60,0],p,q);
    if(!viewSafe(normalCamera)||!viewSafe(closeCamera))continue;
    const polar=Math.atan2(Math.hypot(normalCamera.x-target.x,normalCamera.z-target.z),normalCamera.y-target.y);
    if(polar>c.orbit.maxPolarAngle)continue;
    choices.push({i,li,p:p.clone(),q:q.clone(),light:light.clone(),start,end,views:{close:{camera:point(closeCamera),target:point(closeTarget)},normal:{camera:point(normalCamera),target:point(target)}}});break;
   }
  }
  choices.sort((a,b)=>a.p.lengthSq()-b.p.lengthSq()||a.i-b.i);if(!choices.length)throw Error('no actual park bench+lamp with safe clear approach');
  const a=choices[0],collisions=[];
  for(const o of c.colliders){
   if(o.node||!Number.isFinite(o.r)||o.r<.20||o.r>4||o.h<1.0||Math.hypot(o.x-a.p.x,o.z-a.p.z)>36)continue;
   for(let k=0;k<16;k++){
    const angle=k*Math.PI/8,center=new THREE.Vector3(o.x,0,o.z),dir=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),start=center.clone().addScaledVector(dir,o.r+2.6),stop=center.clone().addScaledVector(dir,o.r+.40);
    if(!Array.from({length:13},(_,i)=>start.clone().lerp(stop,i/12)).every(p=>safe(p,o)))continue;
    collisions.push({center:point(center),start:point(start),stop:point(stop),r:round(o.r),h:round(o.h),distance:Math.hypot(o.x-a.p.x,o.z-a.p.z)});break;
   }
  }
  collisions.sort((a,b)=>a.distance-b.distance);if(!collisions.length)throw Error('no actual nearby fixed collider with dry clear walk-up');
  const legacyGeometry=meshes.map(m=>({name:m.name,attrs:Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,v])=>[k,{array:Array.from(v.array),size:v.itemSize,type:v.array.constructor.name}])),index:m.geometry.index?{array:Array.from(m.geometry.index.array),type:m.geometry.index.array.constructor.name}:null,material:describe(m).material}));
  return {models:meshes.map(describe),glow:describe(glow),other,fixed,tower,streets,parks:window.__parks,props:window.__props,roadAudit:window.__roadAudit,legacyGeometry,site:{i:a.i,li:a.li,p:point(a.p),q:a.q.toArray(),light:point(a.light),start:point(a.start),end:point(a.end),views:a.views,collider:collisions[0]}};
 },{names,touch});
}
async function setView(page,view){
 return page.evaluate(({camera,target})=>{
  const c=window.__city;if(!window.__parkOriginalMin)window.__parkOriginalMin=c.orbit.minDistance;
  c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.fromArray(target);c.C.position.fromArray(camera);c.orbit.update();c.C.updateMatrixWorld(true);
  if(Math.hypot(...c.C.position.toArray().map((n,i)=>n-camera[i]))>.06)throw Error('actual camera clamped');
 },view);
}
async function setDay(page,day){
 await page.evaluate(d=>{document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value=String(d);e.dispatchEvent(new Event('input',{bubbles:true}));},day);
 await page.waitForFunction(d=>Math.abs(window.__city.U.day.value-d)<.001,day);
}
async function frozen(page,legacy,perfEnabled){
 return page.evaluate(async({legacy,perfEnabled})=>{
  const T=await import('three'),c=window.__city,gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const meshes=legacy.map(o=>c.S.getObjectByName(o.name)),current=meshes.map(m=>({g:m.geometry,mat:m.material}));
  const old=legacy.map(o=>{
   const g=new T.BufferGeometry();for(const [k,a] of Object.entries(o.attrs))g.setAttribute(k,new T.BufferAttribute(new globalThis[a.type](a.array),a.size));
   if(o.index)g.setIndex(new T.BufferAttribute(new globalThis[o.index.type](o.index.array),1));g.computeBoundingBox();g.computeBoundingSphere();
   const mat=o.material.type==='MeshLambertMaterial'?new T.MeshLambertMaterial({color:o.material.color,vertexColors:o.material.vertexColors}):new T.MeshStandardMaterial({color:o.material.color,vertexColors:o.material.vertexColors,roughness:o.material.roughness,metalness:o.material.metalness});
   return {g,mat};
  });
  function hash(a){let h=2166136261;for(const v of a)h=Math.imul(h^v,16777619);return h>>>0;}
  function draw(on){
   meshes.forEach((m,i)=>{const o=(on?current:old)[i];m.geometry=o.g;m.material=o.mat;m.computeBoundingSphere();});
   gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();gl.finish();
   const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   return {pixels,hash:hash(pixels),ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length};
  }
  try{
   draw(false);draw(true);const before=draw(false),after=draw(true),before2=draw(false),after2=draw(true),perf=[];
   for(const on of perfEnabled?[false,true,true,false,true,false,false,true]:[]){const a=draw(on);perf.push({on,ms:a.ms,draws:a.draws,tris:a.tris});}
   let changed=0;for(let i=0;i<before.pixels.length;i+=4)if(Math.abs(before.pixels[i]-after.pixels[i])+Math.abs(before.pixels[i+1]-after.pixels[i+1])+Math.abs(before.pixels[i+2]-after.pixels[i+2])>6)changed++;
   for(const a of [before,after,before2,after2])delete a.pixels;
   const expected=meshes.reduce((n,m,i)=>n+m.count*((current[i].g.index?.count??current[i].g.attributes.position.count)-(old[i].g.index?.count??old[i].g.attributes.position.count))/3,0);
   return {before,after,before2,after2,changed,expected,perf,w,h};
  }finally{meshes.forEach((m,i)=>{m.geometry=current[i].g;m.material=current[i].mat;m.computeBoundingSphere()});for(const o of old){o.g.dispose();o.mat.dispose();}c.comp.render();}
 },{legacy,perfEnabled});
}
// Frozen actual renderer: toggle only the bench-local Lambert uniform,
// then compare both full compositor and direct raw scene. Project each
// visible actual bench instance envelope separately to keep off-target
// checks meaningful, including other distant benches in the same draw.
async function isolateBenchGrade(page){
 return page.evaluate(async()=>{
  const T=await import('three'),{parkBenchDaylightMix}=await import('/js/park-furniture-art.mjs'),c=window.__city,m=c.S.getObjectByName('public-park-benches'),grade=m.material.userData.parkBenchGrade,gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,ratio=c.R.getPixelRatio();
  if(!grade||grade.value!==1)throw Error('actual bench local grade absent');
  c.C.updateMatrixWorld(true);m.updateWorldMatrix(true,false);m.geometry.computeBoundingBox();
  const f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.C.projectionMatrix,c.C.matrixWorldInverse)),bb=m.geometry.boundingBox,matrix=new T.Matrix4(),boxes=[];
  for(let i=0;i<m.count;i++){
   m.getMatrixAt(i,matrix);matrix.premultiply(m.matrixWorld);const worldBB=bb.clone().applyMatrix4(matrix);
   if(!f.intersectsBox(worldBB))continue;
   const xy=[];for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){
    const v=new T.Vector3(x,y,z).applyMatrix4(matrix),eye=v.clone().applyMatrix4(c.C.matrixWorldInverse);if(eye.z>=-c.C.near)throw Error('visible bench bounds cross near plane; choose a valid comparison view');v.project(c.C);xy.push([(v.x+1)*w/2,(v.y+1)*h/2]);
   }
   const box={x0:Math.max(0,Math.floor(Math.min(...xy.map(x=>x[0])))-16),x1:Math.min(w,Math.ceil(Math.max(...xy.map(x=>x[0])))+16),y0:Math.max(0,Math.floor(Math.min(...xy.map(x=>x[1])))-16),y1:Math.min(h,Math.ceil(Math.max(...xy.map(x=>x[1])))+16)};
   if(box.x1>box.x0&&box.y1>box.y0)boxes.push(box);
  }
  if(!boxes.length)throw Error('no actual projected bench envelope');
  const inBox=(x,y)=>boxes.some(b=>x>=b.x0&&x<b.x1&&y>=b.y0&&y<b.y1);
  const equal=(a,b)=>a.every((v,i)=>v===b[i]);
  function compare(a,b){
   let totalChanged=0,insideChanged=0,outsideChanged=0,outsideMax=0,outsideGt1=0,offTargetPixels=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const idx=(y*w+x)*4,d=Math.max(Math.abs(a[idx]-b[idx]),Math.abs(a[idx+1]-b[idx+1]),Math.abs(a[idx+2]-b[idx+2])),inside=inBox(x,y);if(!inside)offTargetPixels++;if(d){totalChanged++;if(inside)insideChanged++;else{outsideChanged++;outsideMax=Math.max(outsideMax,d);if(d>1)outsideGt1++;}}}
   return {totalChanged,insideChanged,outsideChanged,outsideMax,outsideGt1,offTargetPixels};
  }
  function render(){gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return {pixels,stats:{draws:c.R.info.render.calls,triangles:c.R.info.render.triangles}};}
  const previous=c.R.getRenderTarget(),rawTarget=new T.WebGLRenderTarget(w,h,{format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true});
  function raw(){const p=new Uint8Array(w*h*4);c.R.setRenderTarget(rawTarget);c.R.render(c.S,c.C);c.R.readRenderTargetPixels(rawTarget,0,0,w,h,p);c.R.setRenderTarget(previous);return p;}
  try{
   const graded=render();grade.value=0;const ungraded=render();grade.value=1;const again=render();
   if(!equal(graded.pixels,again.pixels))throw Error('same actual scene/bench compositor not stable');
   const rawOn=raw();grade.value=0;const rawOff=raw();grade.value=1;const rawAgain=raw();
   if(!equal(rawOn,rawAgain))throw Error('same actual direct scene not stable');
   if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h||c.R.getPixelRatio()!==ratio)throw Error('actual frozen render dimensions drifted');
   const day=c.U.day.value,storm=c.U.storm.value,wet=c.U.wet.value;
   return {width:w,height:h,ratio,boxes,...compare(graded.pixels,ungraded.pixels),raw:compare(rawOn,rawOff),graded:graded.stats,ungraded:ungraded.stats,day,storm,wet,gain:parkBenchDaylightMix(day,storm)};
  }finally{grade.value=1;c.R.setRenderTarget(previous);rawTarget.dispose();c.comp.render();}
 });
}
function gradeGate(g,night=false){
 assert.ok(g.offTargetPixels>g.width*g.height*.5,'conservative projected boxes retain meaningful off-target area');
 assert.deepEqual(g.graded,g.ungraded);
 if(night){assert.equal(g.raw.totalChanged,0);assert.equal(g.totalChanged,0);assert.equal(g.gain,0);return;}
 assert.ok(g.raw.insideChanged>100&&g.insideChanged>100);assert.equal(g.raw.outsideChanged,0);
 assert.equal(g.totalChanged,g.insideChanged+g.outsideChanged);
 assert.ok(g.outsideMax<=1&&g.outsideGt1===0&&g.outsideChanged<=g.width*g.height*.001,'strict actual off-target compositor cap');
}
async function hold(page,ctx,touch,dir,check,args,after=0){
 if(touch){
  const b=await page.locator('#joy').boundingBox();assert.ok(b&&b.width>60&&b.height>60);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);
  assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(dir==='w'?-34:34),id:1}]});await page.waitForFunction(check,args,{timeout:60000});if(after)await page.waitForTimeout(after);}
  finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 }else{await page.keyboard.down(dir);try{await page.waitForFunction(check,args,{timeout:60000});if(after)await page.waitForTimeout(after);}finally{await page.keyboard.up(dir);}}
 await page.waitForTimeout(200);return page.evaluate(()=>({p:__city.P.pos.toArray(),ground:__city.P.onGround,wet:__city.isCitySurfaceWet(__city.P.pos.x,__city.P.pos.z)}));
}
async function nativeRoute(page,ctx,touch,site,streetShot){
 const {start,end,collider}=site;
 await page.evaluate(({start,end})=>{const c=window.__city;c.orbit.minDistance=window.__parkOriginalMin;if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('actual park walk staging failed');c.input.yp.pitch=.1;},{start,end});
 await page.waitForFunction(()=>window.__city.P.onGround&&window.__city.getMode()==='explore'&&!window.__exploreLock?.());
 const initial=await page.evaluate(()=>__city.P.pos.toArray());
 const final=await hold(page,ctx,touch,'w',({a,b})=>{const p=__city.P.pos,dx=b[0]-a[0],dz=b[2]-a[2];return ((p.x-a[0])*dx+(p.z-a[2])*dz)/(dx*dx+dz*dz)>.74},{a:initial,b:end});
 const along=(p,a,b)=>{const dx=b[0]-a[0],dz=b[2]-a[2];return Math.abs((p[0]-a[0])*dz-(p[2]-a[2])*dx)/Math.hypot(dx,dz);};
 assert.ok(Math.hypot(final.p[0]-initial[0],final.p[2]-initial[2])>2.0&&along(final.p,initial,end)<.45&&final.ground&&!final.wet);
 const back=await hold(page,ctx,touch,'s',a=>Math.hypot(__city.P.pos.x-a[0],__city.P.pos.z-a[2])<.7,initial);assert.ok(back.ground&&!back.wet);
 // Supported fixture pose at the already walked dry frontage, then the
 // genuine third-person player camera looks toward the bench, not orbit.
 await page.evaluate(({start,p})=>{if(!window.__walkTo(start[0],start[2],{x:p[0],z:p[2]}))throw Error('actual player camera staging failed');__city.input.yp.pitch=.1;},{start,p:site.p});
 await page.waitForFunction(()=>{const c=__city,p=c.P.pos,a=c.input.yp.yaw,t=c.input.yp.pitch,x=p.x+Math.sin(a)*Math.cos(t)*6.5,z=p.z+Math.cos(a)*Math.cos(t)*6.5,y=Math.max(p.y+2.3-Math.sin(t)*6.5,p.y+.6,.6);return c.P.onGround&&Math.hypot(c.C.position.x-x,c.C.position.y-y,c.C.position.z-z)<.055;},null,{timeout:60000});
 const street=await page.evaluate(()=>({p:__city.P.pos.toArray(),c:__city.C.position.toArray(),yaw:__city.input.yp.yaw,pitch:__city.input.yp.pitch,mode:__city.getMode()}));assert.equal(street.mode,'explore');
 if(streetShot)await page.screenshot({path:streetShot});
 await page.evaluate(({start,center})=>{if(!window.__walkTo(start[0],start[2],{x:center[0],z:center[2]}))throw Error('actual collider walk staging failed');},collider);
 await page.waitForFunction(()=>__city.P.onGround);
 const blocked=await hold(page,ctx,touch,'w',({center,r})=>Math.hypot(__city.P.pos.x-center[0],__city.P.pos.z-center[2])<r+.65,collider,1200);
 const distance=Math.hypot(blocked.p[0]-collider.center[0],blocked.p[2]-collider.center[2]);assert.ok(Math.abs(distance-(collider.r+.38))<.1&&blocked.ground&&!blocked.wet);
 return {initial,final,back,street,blocked,distance};
}
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(a=>!process.env.PARK_DEVICE||a[0]===process.env.PARK_DEVICE)){
  let prior=null,legacy=null,oldModels=null;const records=[];
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};localStorage.setItem('bc_f_realtime','0');});
    const page=await ctx.newPage(),errors=[],bad=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});page.on('response',r=>{if(r.status()>=400&&/\/js\/park-furniture-art\.mjs/.test(r.url()))bad.push(r.url());});
    const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.70'});
    if(!enabled)flags.set('parkfurniture','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__parks&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
    const state=await inspect(page,touch),models=state.models,label2=enabled?'new':'old';
    assert.deepEqual(models.map(m=>m.geometry.triangles),enabled?[240,216]:[48,20]);
    assert.equal(models[0].count,state.parks.benches);assert.equal(models[1].count,state.parks.lamps);
    assert.equal(state.glow.geometry.attrs.position[0],state.parks.lamps);assert.equal(state.glow.material.size,1.8);
    if(!enabled){legacy=state.legacyGeometry;oldModels=models;}else{
     assert.equal(models[0].material.vertexColors,true);assert.equal(models[1].material.vertexColors,true);assert.ok(models.every(m=>m.material.emissive===0||m.material.emissive===null));
     for(let d=0;d<3;d++)assert.ok(models[0].geometry.bounds[0][d]>=oldModels[0].geometry.bounds[0][d]-1e-6&&models[0].geometry.bounds[1][d]<=oldModels[0].geometry.bounds[1][d]+1e-6);
     assert.ok(Math.abs(models[1].geometry.bounds[0][0])<=.2&&Math.abs(models[1].geometry.bounds[1][0])<=.2&&models[1].geometry.bounds[1][1]===oldModels[1].geometry.bounds[1][1]);
    }
    const {legacyGeometry,...logical}=state,signature={...logical,models:models.map(o=>({...o,geometry:null,material:null}))};
    if(prior)assert.deepEqual(signature,prior,'actual park/world transforms, roads, canonical colliders, other park models, prop footprints and existing glow identical');prior=signature;
    console.log(label,label2,'actual site',JSON.stringify({models:models.map(m=>({name:m.name,count:m.count,triangles:m.geometry.triangles})),site:state.site,road:state.roadAudit}));
    const frames={},isolation={};
    for(const view of ['normal','close']){
     await setView(page,state.site.views[view]);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-'+view+'.png'});
     if(enabled){
      const f=await frozen(page,legacy,view==='normal');frames[view]=f;
      if(view==='normal'){
       const g=await isolateBenchGrade(page);isolation.day=g;console.log(label,'bench daylight isolation',JSON.stringify(g));if(shots)writeFileSync(shots+'/'+label+'-daylight-isolation.json',JSON.stringify(g,null,2));gradeGate(g);assert.ok(Math.abs(g.day-.70)<.001);
      }
      assert.equal(f.before.hash,f.before2.hash);assert.equal(f.after.hash,f.after2.hash);assert.notEqual(f.before.hash,f.after.hash);assert.ok(f.changed>=100);
      for(const k of ['draws','geo','tex','progs'])assert.equal(f.before[k],f.after[k],k+' unchanged in actual warmed city renderer');
      assert.equal(f.after.tris-f.before.tris,f.expected);if(view==='normal'){const old=median(f.perf.filter(a=>!a.on).map(a=>a.ms)),now=median(f.perf.filter(a=>a.on).map(a=>a.ms));assert.ok(now<=old*1.25+20,'bounded actual paired software renderer');console.log(label,'frozen native perf',JSON.stringify({old,now,draws:f.before.draws,delta:f.expected,changed:f.changed}));}
     }
    }
    if(!touch){
     await setView(page,state.site.views.normal);await setDay(page,.04);if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-night.png'});
     if(enabled){const g=await isolateBenchGrade(page);isolation.night=g;console.log(label,'bench night isolation',JSON.stringify(g));if(shots)writeFileSync(shots+'/'+label+'-night-isolation.json',JSON.stringify(g,null,2));gradeGate(g,true);assert.ok(Math.abs(g.day-.04)<.001);}
     await setDay(page,.7);await page.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});
     await page.waitForFunction(()=>__city.U.storm.value>=.30&&__city.U.wet.value>=.85,null,{timeout:120000});await setDay(page,.7);if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-rain.png'});
     if(enabled){const g=await isolateBenchGrade(page);isolation.rain=g;console.log(label,'bench rain isolation',JSON.stringify(g));if(shots)writeFileSync(shots+'/'+label+'-rain-isolation.json',JSON.stringify(g,null,2));gradeGate(g);assert.ok(Math.abs(g.day-.70)<.001&&g.storm>=.30&&g.wet>=.85&&g.gain>0&&g.gain<isolation.day.gain);}
     await page.evaluate(()=>{const e=document.getElementById('weather');e.value='clear';e.dispatchEvent(new Event('change'));});await page.waitForFunction(()=>__city.U.storm.value<.025&&__city.U.wet.value<.08,null,{timeout:120000});
    }
    const route=await nativeRoute(page,ctx,touch,state.site,shots?shots+'/'+label+'-'+label2+'-player-street.png':null);if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-native-route.png'});
    assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
    const record={enabled,models,site:state.site,route,frames,isolation,signature,errors,bad};records.push(record);
    if(shots)writeFileSync(shots+'/'+label+'-'+label2+'.json',JSON.stringify(record,null,2));console.log(label,label2,'native route',JSON.stringify(route));
   }finally{await ctx.close();}
  }
  assert.ok(Math.abs(records[0].route.distance-records[1].route.distance)<.07,'actual original/candidate collider stop unchanged');
  assert.ok(Math.hypot(...records[0].route.street.p.map((x,i)=>x-records[1].route.street.p[i]))<.05&&Math.hypot(...records[0].route.street.c.map((x,i)=>x-records[1].route.street.c[i]))<.08,'matched actual third-person player street camera');
  if(shots)writeFileSync(shots+'/'+label+'.json',JSON.stringify(records,null,2));console.log('PASS genuine matched native',label,'park bench and lantern, route and existing collision');
 }
}finally{await browser.close();}
