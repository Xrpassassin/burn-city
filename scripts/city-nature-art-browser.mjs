// Actual committed city world and WebGL, matched rollback/default meadow site.
// No mocked models, no traffic/economy/authority changes. Read-only snapshot
// routes; native keyboard/joystick movement from supported QA staging pose.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import sharp from 'sharp';
const base=new URL(process.argv[2]||'http://127.0.0.1:8583').origin;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.NATURE_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const names=['city-nature-grass','city-nature-flowers'],browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
async function inspect(page,touch){
 return page.evaluate(async({names,touch})=>{
  const T=await import('three'),c=window.__city,meshes=names.map(n=>c.S.getObjectByName(n)).filter(Boolean);
  if(!meshes.length||meshes.some(m=>!m.isInstancedMesh||m.count<1))throw Error('actual city nature absent');
  const hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;};
  const round=n=>Number.isFinite(n)?+n.toFixed(6):null,point=p=>[p.x,p.y??0,p.z].map(round);
  const describe=m=>({name:m.name,count:m.count,matrix:hash(m.instanceMatrix.array),triangles:(m.geometry.index?.count??m.geometry.attributes.position.count)/3,material:{type:m.material.type,color:m.material.color.getHex(),vertexColors:m.material.vertexColors,side:m.material.side,emissive:m.material.emissive.getHex()},cast:m.castShadow,receive:m.receiveShadow});
  const legacyGeometry=meshes.map(m=>({name:m.name,count:m.count,matrix:Array.from(m.instanceMatrix.array),attrs:Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,v])=>[k,{array:Array.from(v.array),size:v.itemSize,type:v.array.constructor.name}])),index:m.geometry.index?{array:Array.from(m.geometry.index.array),type:m.geometry.index.array.constructor.name}:null,material:describe(m).material}));
  const models=meshes.map(describe),all=[],matrix=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),v=new T.Vector3();
  for(const m of meshes)for(let i=0;i<m.count;i++){m.getMatrixAt(i,matrix);matrix.decompose(p,q,v);all.push({p:p.clone(),h:v.y,name:m.name,i});}
  const grass=c.S.getObjectByName('shore-park-grass'),e=window.__estate,authored=[];
  if(!grass?.isInstancedMesh)throw Error('actual turf missing');grass.updateWorldMatrix(true,false);
  for(let i=0;i<grass.count;i++){grass.getMatrixAt(i,matrix);matrix.premultiply(grass.matrixWorld);matrix.decompose(p,q,v);authored.push({i,center:p.toArray(),scale:v.toArray(),matrix:matrix.toArray(),inverse:matrix.clone().invert()});}
  const {planTurfNature}=await import('/js/city-nature-render.mjs');
  const placements=planTurfNature({scene:c.S,onRoad:(x,z,r)=>window.__onRoad(x,z,r)||e.beach.contains(x,z,r),colliders:c.colliders,tier:c.TIER,estate:e,props:window.__props,world:c});
  const supported=all.map(a=>{const t=authored.find(o=>{const v=a.p.clone().applyMatrix4(o.inverse);return Math.hypot(v.x,v.z)<=.401;});return {x:round(a.p.x),z:round(a.p.z),y:round(a.p.y),h:round(a.h),turf:t?.i??null};});
  if(all.some(({p})=>window.__onRoad(p.x,p.z,2.5)))throw Error('actual nature violates original road exclusion');
  if(models[0].material.vertexColors){
   if(supported.some(o=>o.turf===null)||supported.length!==placements.length)throw Error('actual planted clump missing verified final turf or final clearance');
   for(const a of all)if(!placements.some(o=>Math.hypot(a.p.x-o.x,a.p.z-o.z)<.0001&&Math.abs(a.p.y-(o.height*.5+o.y-.018))<.0001))throw Error('actual instance fails independent post-load final clearance recomputation');
  }
  const safe=(a,omit=null)=>!c.isCitySurfaceWet(a.x,a.z)&&Math.abs(c.groundAt(a.x,a.z,3))<.15&&!c.colliders.some(o=>o!==omit&&o.r>0&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.54)&&!window.__onRoad(a.x,a.z,-1.8);
  const viewSafe=a=>!c.colliders.some(o=>o.r>0&&a.y<(o.h||0)+.1&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.25);
  const choices=[];
  for(const a of placements){
   const p=new T.Vector3(a.x,0,a.z);const nearby=placements.filter(b=>b.turf===a.turf).length;
   for(let k=0;k<8;k++){
    const angle=k*Math.PI/4,dir=new T.Vector3(Math.cos(angle),0,Math.sin(angle)),side=new T.Vector3(-dir.z,0,dir.x);
    const start=p.clone().addScaledVector(dir,1.2).addScaledVector(side,-1.7),end=p.clone().addScaledVector(dir,1.2).addScaledVector(side,1.7);
    if(!Array.from({length:19},(_,i)=>start.clone().lerp(end,i/18)).every(a=>safe(a)))continue;
    const target=p.clone().add(new T.Vector3(0,.3,0)),normal=p.clone().addScaledVector(dir,touch?4.8:5.4).add(new T.Vector3(0,1.7,0)),close=p.clone().addScaledVector(dir,1.6).add(new T.Vector3(0,.75,0));
    if(!viewSafe(normal)||!viewSafe(close))continue;
    if(Math.atan2(Math.hypot(normal.x-target.x,normal.z-target.z),normal.y-target.y)>c.orbit.maxPolarAngle)continue;
    choices.push({p,nearby,i:a.turf,start,end,views:{normal:{camera:point(normal),target:point(target)},close:{camera:point(close),target:point(target)}}});break;
   }
  }
  choices.sort((a,b)=>b.nearby-a.nearby||a.p.lengthSq()-b.p.lengthSq());if(!choices.length)throw Error('no actual dry accessible nature tuft');
  const a=choices[0],collisions=[];
  for(const o of c.colliders){
   if(o.node||!Number.isFinite(o.r)||o.r<.20||o.r>4||o.h<1.0||Math.hypot(o.x-a.p.x,o.z-a.p.z)>75)continue;
   for(let k=0;k<16;k++){
    const angle=k*Math.PI/8,center=new T.Vector3(o.x,0,o.z),dir=new T.Vector3(Math.cos(angle),0,Math.sin(angle)),start=center.clone().addScaledVector(dir,o.r+2.6),stop=center.clone().addScaledVector(dir,o.r+.40);
    if(!Array.from({length:13},(_,i)=>start.clone().lerp(stop,i/12)).every(p=>safe(p,o)))continue;
    collisions.push({center:point(center),start:point(start),stop:point(stop),r:round(o.r),distance:Math.hypot(o.x-a.p.x,o.z-a.p.z)});break;
   }
  }
  collisions.sort((a,b)=>a.distance-b.distance);if(!collisions.length)throw Error('no actual nearby collider dry approach');
  const modelLots=window.__buildings2?.lots||[],modelHeight=new Map();
  for(const l of modelLots){const o=c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6);if(!o||!Number.isFinite(l.colH)||Math.abs(l.colH-l.s.h)>1e-6||Math.abs(o.h-l.h)>1e-6)throw Error('actual optional building height not verified');modelHeight.set(o,l.colH);}
  const fixed=c.colliders.filter(o=>!o.node).map(o=>[o.x,o.z,o.r,modelHeight.get(o)??o.h].map(round)).sort();
  const tower=c.colliders.filter(o=>o.node).map(o=>{const n=o.node;if(Math.abs(o.r-n.w*1.05)>1e-6||Math.abs(o.h-n.h*.42)>1e-6)throw Error('actual tower collider equation');return [round(o.x),round(o.z),n.name,round(n.w0??n.w),round(n.h0??n.h)];}).sort();
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const turfArt={geometry:{attributes:Object.fromEntries(Object.entries(grass.geometry.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:hash(grass.geometry.index.array),instanceColor:grass.instanceColor?hash(grass.instanceColor.array):null},material:{type:grass.material.type,color:grass.material.color.getHex(),emissive:grass.material.emissive.toArray(),emissiveIntensity:grass.material.emissiveIntensity,side:grass.material.side,transparent:grass.material.transparent,depthWrite:grass.material.depthWrite,map:grass.material.map?{width:grass.material.map.image.width,height:grass.material.map.image.height,bytes:grass.material.map.image.data?.length??null,hash:hash(grass.material.map.image.data),mipmaps:grass.material.map.generateMipmaps,minFilter:grass.material.map.minFilter}:null}};
  return {models,legacyGeometry,supported,placements,turfArt,authored:authored.map(({inverse,...rest})=>rest),fixed,tower,streets,roadAudit:window.__roadAudit,props:window.__props,site:{i:a.i,p:point(a.p),nearby:a.nearby,start:point(a.start),end:point(a.end),views:a.views,collider:collisions[0]},count:__cityNature.count,draws:__cityNature.draws};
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
async function frozen(page,legacy,legacyTurf,perfEnabled){
 return page.evaluate(async({legacy,legacyTurf,perfEnabled})=>{
  const T=await import('three'),c=window.__city,gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const meshes=legacy.map(o=>c.S.getObjectByName(o.name)),turf=c.S.getObjectByName('shore-park-grass'),currentTurf=turf.material;
  const oldTurf=new T.MeshLambertMaterial({color:legacyTurf.color,emissive:new T.Color().fromArray(legacyTurf.emissive),emissiveIntensity:legacyTurf.emissiveIntensity,side:legacyTurf.side,transparent:legacyTurf.transparent,depthWrite:legacyTurf.depthWrite});
  const old=legacy.map(o=>{
   const g=new T.BufferGeometry();for(const [k,a] of Object.entries(o.attrs))g.setAttribute(k,new T.BufferAttribute(new globalThis[a.type](a.array),a.size));
   if(o.index)g.setIndex(new T.BufferAttribute(new globalThis[o.index.type](o.index.array),1));g.computeBoundingBox();g.computeBoundingSphere();
   const mat=new T.MeshLambertMaterial({color:o.material.color,vertexColors:o.material.vertexColors,side:o.material.side});
   const mesh=new T.InstancedMesh(g,mat,o.count);mesh.instanceMatrix.array.set(o.matrix);mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.visible=false;c.S.add(mesh);
   return {g,mat,mesh};
  });
  function hash(a){let h=2166136261;for(const v of a)h=Math.imul(h^v,16777619);return h>>>0;}
  function draw(on){
   meshes.forEach(m=>m.visible=on);old.forEach(o=>o.mesh.visible=!on);turf.material=on?currentTurf:oldTurf;
   gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();gl.finish();
   const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   return {pixels,hash:hash(pixels),ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length};
  }
  try{
   draw(false);draw(true);const before=draw(false),after=draw(true),before2=draw(false),after2=draw(true),perf=[];
   for(const on of perfEnabled?[false,true,true,false,true,false,false,true]:[]){const a=draw(on);perf.push({on,ms:a.ms,draws:a.draws,tris:a.tris});}
   let changed=0;for(let i=0;i<before.pixels.length;i+=4)if(Math.abs(before.pixels[i]-after.pixels[i])+Math.abs(before.pixels[i+1]-after.pixels[i+1])+Math.abs(before.pixels[i+2]-after.pixels[i+2])>6)changed++;
   for(const a of [before,after,before2,after2])delete a.pixels;
   const maxNewTris=meshes.reduce((n,m)=>n+m.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0),oldTris=old.reduce((n,o)=>n+o.mesh.count*(o.g.index?.count??o.g.attributes.position.count)/3,0);
   // Conservative projected union of only actual authored turf and old/new
   // decorative instance envelopes. Strict direct-scene and compositor
   // isolation are measured on the same frozen normal-distance camera.
   let isolation=null;
   if(perfEnabled){
    c.C.updateMatrixWorld(true);const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.C.projectionMatrix,c.C.matrixWorldInverse)),boxes=[],mx=new T.Matrix4();
    for(const mesh of [turf,...meshes,...old.map(o=>o.mesh)]){
     mesh.updateWorldMatrix(true,false);mesh.geometry.computeBoundingBox();const bb=mesh.geometry.boundingBox;
     for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,mx);mx.premultiply(mesh.matrixWorld);const wb=bb.clone().applyMatrix4(mx);if(!frustum.intersectsBox(wb))continue;
      const xy=[];for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){
       const v=new T.Vector3(x,y,z).applyMatrix4(mx),eye=v.clone().applyMatrix4(c.C.matrixWorldInverse);if(eye.z>=-c.C.near)throw Error('visible authored turf crosses near plane in normal isolation view');v.project(c.C);xy.push([(v.x+1)*w/2,(v.y+1)*h/2]);
      }
      const b={x0:Math.max(0,Math.floor(Math.min(...xy.map(o=>o[0])))-16),x1:Math.min(w,Math.ceil(Math.max(...xy.map(o=>o[0])))+16),y0:Math.max(0,Math.floor(Math.min(...xy.map(o=>o[1])))-16),y1:Math.min(h,Math.ceil(Math.max(...xy.map(o=>o[1])))+16)};
      if(b.x1>b.x0&&b.y1>b.y0)boxes.push(b);
     }
    }
    const mask=new Uint8Array(w*h);for(const b of boxes)for(let y=b.y0;y<b.y1;y++)mask.fill(1,y*w+b.x0,y*w+b.x1);
    const cmp=(a,b)=>{let insideChanged=0,outsideChanged=0,outsideMax=0,outsideGt1=0,offTargetPixels=0;for(let i=0;i<mask.length;i++){const p=i*4,d=Math.max(Math.abs(a[p]-b[p]),Math.abs(a[p+1]-b[p+1]),Math.abs(a[p+2]-b[p+2]));if(!mask[i])offTargetPixels++;if(d){if(mask[i])insideChanged++;else{outsideChanged++;outsideMax=Math.max(outsideMax,d);if(d>1)outsideGt1++;}}}return {insideChanged,outsideChanged,outsideMax,outsideGt1,offTargetPixels};};
    const off=draw(false),on=draw(true),repeat=draw(true);if(on.hash!==repeat.hash)throw Error('actual repeated turf compositor unstable');
    const rt=new T.WebGLRenderTarget(w,h,{format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true}),previous=c.R.getRenderTarget();
    const raw=on=>{meshes.forEach(m=>m.visible=on);old.forEach(o=>o.mesh.visible=!on);turf.material=on?currentTurf:oldTurf;c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const a=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(rt,0,0,w,h,a);c.R.setRenderTarget(previous);return a;};
    try{const a=raw(false),b=raw(true),again=raw(true);if(hash(b)!==hash(again))throw Error('actual repeated direct turf scene unstable');isolation={w,h,boxes,compositor:cmp(off.pixels,on.pixels),raw:cmp(a,b)};}finally{c.R.setRenderTarget(previous);rt.dispose();}
   }
   return {before,after,before2,after2,changed,maxNewTris,oldTris,perf,w,h,isolation};
  }finally{meshes.forEach(m=>m.visible=true);turf.material=currentTurf;oldTurf.dispose();for(const o of old){c.S.remove(o.mesh);o.mesh.dispose();o.g.dispose();o.mat.dispose();}c.comp.render();}
 },{legacy,legacyTurf,perfEnabled});
}
// Independent grade-only isolation on the actual two Lambert materials.
// Unlike the whole old/new art comparison this leaves the texture, geometry,
// placement and all scene objects unchanged and toggles only one shared uniform.
async function isolateNatureGrade(page){
 return page.evaluate(async()=>{
  const T=await import('three'),{natureDaylightMix}=await import('/js/city-nature-render.mjs'),c=window.__city,turf=c.S.getObjectByName('shore-park-grass'),blades=c.S.getObjectByName('city-nature-grass'),grade=turf?.material?.userData?.natureDaylightGrade,gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,ratio=c.R.getPixelRatio();
  if(!grade||grade.value!==1||blades?.material?.userData?.natureDaylightGrade!==grade)throw Error('actual target-only shared daylight uniform absent');
  c.C.updateMatrixWorld(true);const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.C.projectionMatrix,c.C.matrixWorldInverse)),mask=new Uint8Array(w*h),boxes=[],mx=new T.Matrix4();
  for(const mesh of [turf,blades]){
   mesh.updateWorldMatrix(true,false);mesh.geometry.computeBoundingBox();const bb=mesh.geometry.boundingBox;
   for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,mx);mx.premultiply(mesh.matrixWorld);if(!frustum.intersectsBox(bb.clone().applyMatrix4(mx)))continue;
    const xy=[];for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){
     const v=new T.Vector3(x,y,z).applyMatrix4(mx),eye=v.clone().applyMatrix4(c.C.matrixWorldInverse);if(eye.z>=-c.C.near)throw Error('actual visible turf crosses near plane in grade isolation');v.project(c.C);xy.push([(v.x+1)*w/2,(v.y+1)*h/2]);
    }
    const box={x0:Math.max(0,Math.floor(Math.min(...xy.map(o=>o[0])))-16),x1:Math.min(w,Math.ceil(Math.max(...xy.map(o=>o[0])))+16),y0:Math.max(0,Math.floor(Math.min(...xy.map(o=>o[1])))-16),y1:Math.min(h,Math.ceil(Math.max(...xy.map(o=>o[1])))+16)};
    if(box.x1>box.x0&&box.y1>box.y0){boxes.push(box);for(let y=box.y0;y<box.y1;y++)mask.fill(1,y*w+box.x0,y*w+box.x1);}
   }
  }
  if(!boxes.length)throw Error('no actual projected turf target');
  const equal=(a,b)=>a.every((v,i)=>v===b[i]);
  const cmp=(a,b)=>{let insideChanged=0,outsideChanged=0,outsideMax=0,outsideGt1=0,offTargetPixels=0;for(let i=0;i<mask.length;i++){const p=i*4,d=Math.max(Math.abs(a[p]-b[p]),Math.abs(a[p+1]-b[p+1]),Math.abs(a[p+2]-b[p+2]));if(!mask[i])offTargetPixels++;if(d){if(mask[i])insideChanged++;else{outsideChanged++;outsideMax=Math.max(outsideMax,d);if(d>1)outsideGt1++;}}}return {insideChanged,outsideChanged,outsideMax,outsideGt1,offTargetPixels,totalChanged:insideChanged+outsideChanged};};
  function render(){gl.finish();c.R.info.reset();c.comp.render();gl.finish();const p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return {p,stats:{draws:c.R.info.render.calls,triangles:c.R.info.render.triangles}};}
  const previous=c.R.getRenderTarget(),target=new T.WebGLRenderTarget(w,h,{format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true});
  function raw(){c.R.setRenderTarget(target);c.R.render(c.S,c.C);const p=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(target,0,0,w,h,p);c.R.setRenderTarget(previous);return p;}
  try{
   const on=render();grade.value=0;const off=render();grade.value=1;const again=render();
   if(!equal(on.p,again.p))throw Error('same actual turf grade compositor unstable');
   const a=raw();grade.value=0;const b=raw();grade.value=1;const repeat=raw();if(!equal(a,repeat))throw Error('same actual turf grade direct scene unstable');
   if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h||c.R.getPixelRatio()!==ratio)throw Error('actual frozen buffer dimensions drifted');
   const day=c.U.day.value,storm=c.U.storm.value,wet=c.U.wet.value;
   return {w,h,ratio,boxes,raw:cmp(a,b),compositor:cmp(on.p,off.p),on:on.stats,off:off.stats,day,storm,wet,gain:natureDaylightMix(day,storm)};
  }finally{grade.value=1;c.R.setRenderTarget(previous);target.dispose();c.comp.render();}
 });
}
function gradeGate(g,night=false){
 assert.ok(g.raw.offTargetPixels>g.w*g.h*.30,'projected actual turf mask retains meaningful off-target area');assert.deepEqual(g.on,g.off);
 if(night){assert.equal(g.gain,0);assert.equal(g.raw.totalChanged,0);assert.equal(g.compositor.totalChanged,0);return;}
 assert.ok(g.raw.insideChanged>100&&g.compositor.insideChanged>100);assert.equal(g.raw.outsideChanged,0);
 assert.ok(g.compositor.outsideMax<=1&&g.compositor.outsideGt1===0&&g.compositor.outsideChanged<=g.w*g.h*.001,'strict actual grade off-target compositor cap');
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
// Verify actual settled browser screenshots rather than accepting a
// transient black canvas during an adaptive backing-buffer reallocation.
// Only natural requestAnimationFrame frames; no forced renderer draw.
async function visibleScreenshot(page,file){
 const samples=[];
 for(let attempt=0;attempt<6;attempt++){
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const png=await page.screenshot(),info=await sharp(png).metadata(),left=Math.floor(info.width*.25),top=Math.floor(info.height*.38),width=Math.floor(info.width*.5),height=Math.floor(info.height*.29);
  const {data,info:small}=await sharp(png).extract({left,top,width,height}).resize(32,32).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let lit=0,min=255,max=0;for(let i=0;i<data.length;i+=small.channels){const v=Math.max(data[i],data[i+1],data[i+2]);if(v>30)lit++;min=Math.min(min,v);max=Math.max(max,v);}
  const result={attempt:attempt+1,litFraction:lit/(32*32),range:max-min,viewport:[info.width,info.height]};samples.push(result);
  if(result.litFraction>.20&&result.range>25){if(file)writeFileSync(file,png);return {samples,visible:true};}
  await page.waitForTimeout(200);
 }
 throw Error('actual settled native scene stayed visually blank: '+JSON.stringify(samples));
}
async function nativeRoute(page,ctx,touch,site,streetShot){
 const {start,end,collider}=site;
 await page.evaluate(({start,end})=>{const c=window.__city;c.orbit.minDistance=window.__parkOriginalMin;if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('actual nature walk staging failed');c.input.yp.pitch=.1;},{start,end});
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
 const capture=await visibleScreenshot(page,streetShot);const street=await page.evaluate(()=>({p:__city.P.pos.toArray(),c:__city.C.position.toArray(),yaw:__city.input.yp.yaw,pitch:__city.input.yp.pitch,mode:__city.getMode()}));assert.equal(street.mode,'explore');street.capture=capture;
 await page.evaluate(({start,center})=>{if(!window.__walkTo(start[0],start[2],{x:center[0],z:center[2]}))throw Error('actual collider walk staging failed');},collider);
 await page.waitForFunction(()=>__city.P.onGround);
 const blocked=await hold(page,ctx,touch,'w',({center,r})=>Math.hypot(__city.P.pos.x-center[0],__city.P.pos.z-center[2])<r+.65,collider,1200);
 const distance=Math.hypot(blocked.p[0]-collider.center[0],blocked.p[2]-collider.center[2]);assert.ok(Math.abs(distance-(collider.r+.38))<.1&&blocked.ground&&!blocked.wet);
 return {initial,final,back,street,blocked,distance};
}
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(a=>!process.env.NATURE_DEVICE||a[0]===process.env.NATURE_DEVICE)){
  let prior=null,legacy=null,oldModels=null,oldTurf=null;const records=[];
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};localStorage.setItem('bc_f_realtime','0');});
    const page=await ctx.newPage(),errors=[],bad=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});page.on('response',r=>{if(r.status()>=400&&/city-nature-render/.test(r.url()))bad.push(r.url());});
    const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.70'});
    if(!enabled)flags.set('natureart','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityNature&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
    const state=await inspect(page,touch),models=state.models,label2=enabled?'new':'old';
    assert.equal(state.count,models.reduce((n,m)=>n+m.count,0));assert.ok(state.count<=(enabled?24:140)&&state.draws<=(enabled?1:2));assert.equal(state.authored.length,20);
    for(const m of models){assert.equal(m.triangles,enabled?15:9);assert.equal(m.material.vertexColors,enabled);assert.equal(m.material.emissive,0);}
    if(!enabled){legacy=state.legacyGeometry;oldModels=models;oldTurf=state.turfArt.material;assert.equal(oldTurf.map,null);}else{const m=state.turfArt.material;assert.equal(m.type,oldTurf.type);assert.equal(m.transparent,oldTurf.transparent);assert.equal(m.emissiveIntensity,oldTurf.emissiveIntensity);assert.ok(m.emissive.every((v,i)=>v<=oldTurf.emissive[i]));assert.equal(m.map.width,128);assert.equal(m.map.height,128);assert.equal(m.map.bytes,65536);assert.equal(m.map.mipmaps,true);}
    const {legacyGeometry,supported,models:omitModels,count,draws,turfArt,...signature}=state;signature.turfGeometry=turfArt.geometry;assert.equal(supported.every(o=>o.turf!==null),enabled);
    if(prior)assert.deepEqual(signature,prior,'actual canonical turf matrices, planned clearances, roads, canonical colliders and prop footprints identical');prior=signature;
    console.log(label,label2,'actual site',JSON.stringify({models,site:state.site}));
    const frames={},grades={};
    for(const view of ['normal','close']){
     await setView(page,state.site.views[view]);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-'+view+'.png'});
     if(enabled){
      const f=await frozen(page,legacy,oldTurf,view==='normal');frames[view]=f;
      assert.equal(f.before.hash,f.before2.hash);assert.equal(f.after.hash,f.after2.hash);assert.notEqual(f.before.hash,f.after.hash);assert.ok(f.changed>=20);
      for(const k of ['geo','tex','progs'])assert.equal(f.before[k],f.after[k],k+' unchanged in warmed actual city renderer');
      assert.ok(f.maxNewTris<=24*15);const drawDelta=f.after.draws-f.before.draws;assert.ok(drawDelta===0||drawDelta===1);assert.equal(f.after.tris-f.before.tris,f.maxNewTris-(drawDelta===0?f.oldTris:0),'exact drawn instanced triangle growth, old far batch culled or fully drawn');
      if(view==='normal'){const g=f.isolation;console.log(label,'strict turf isolation',JSON.stringify(g));if(shots)writeFileSync(shots+'/'+label+'-isolation.json',JSON.stringify(g,null,2));assert.ok(g.raw.offTargetPixels>g.w*g.h*.30&&g.raw.insideChanged>100&&g.compositor.insideChanged>100);assert.equal(g.raw.outsideChanged,0);assert.ok(g.compositor.outsideMax<=1&&g.compositor.outsideGt1===0&&g.compositor.outsideChanged<=g.w*g.h*.001,'strict actual off-target compositor cap');const old=median(f.perf.filter(a=>!a.on).map(a=>a.ms)),now=median(f.perf.filter(a=>a.on).map(a=>a.ms));assert.ok(now<=old*1.25+20,'bounded actual paired software renderer');console.log(label,'frozen native perf',JSON.stringify({old,now,draws:f.before.draws,delta:f.after.tris-f.before.tris,changed:f.changed}));const grade=await isolateNatureGrade(page);grades.day=grade;console.log(label,'grade daylight isolation',JSON.stringify(grade));if(shots)writeFileSync(shots+'/'+label+'-grade-day.json',JSON.stringify(grade,null,2));gradeGate(grade);assert.ok(Math.abs(grade.day-.70)<.001);}
     }
    }
    const route=await nativeRoute(page,ctx,touch,state.site,shots?shots+'/'+label+'-'+label2+'-player-street.png':null);route.capture=await visibleScreenshot(page,shots?shots+'/'+label+'-'+label2+'-native-route.png':null);
    if(enabled){
     await setView(page,state.site.views.normal);await setDay(page,.04);if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-night.png'});const night=await isolateNatureGrade(page);grades.night=night;console.log(label,'grade night isolation',JSON.stringify(night));if(shots)writeFileSync(shots+'/'+label+'-grade-night.json',JSON.stringify(night,null,2));gradeGate(night,true);assert.ok(Math.abs(night.day-.04)<.001);
     await setDay(page,.7);await page.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});
     await page.waitForFunction(()=>__city.U.storm.value>=.30&&__city.U.wet.value>=.85,null,{timeout:120000});await setDay(page,.7);if(shots)await page.screenshot({path:shots+'/'+label+'-'+label2+'-rain.png'});const rain=await isolateNatureGrade(page);grades.rain=rain;console.log(label,'grade rain isolation',JSON.stringify(rain));if(shots)writeFileSync(shots+'/'+label+'-grade-rain.json',JSON.stringify(rain,null,2));gradeGate(rain);assert.ok(Math.abs(rain.day-.70)<.001&&rain.storm>=.30&&rain.wet>=.85&&rain.gain>0&&rain.gain<grades.day.gain);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
    const record={enabled,models,turfArt:state.turfArt,site:state.site,route,frames,grades,signature,errors,bad};records.push(record);
    if(shots)writeFileSync(shots+'/'+label+'-'+label2+'.json',JSON.stringify(record,null,2));console.log(label,label2,'native route',JSON.stringify(route));
   }finally{await ctx.close();}
  }
  assert.ok(Math.abs(records[0].route.distance-records[1].route.distance)<.07,'actual original/candidate collider stop unchanged');
  assert.ok(Math.hypot(...records[0].route.street.p.map((x,i)=>x-records[1].route.street.p[i]))<.05&&Math.hypot(...records[0].route.street.c.map((x,i)=>x-records[1].route.street.c[i]))<.08,'matched actual third-person player street camera');
  if(shots)writeFileSync(shots+'/'+label+'.json',JSON.stringify(records,null,2));console.log('PASS genuine matched native',label,'meadow geometry, route and existing collision');
 }
}finally{await browser.close();}
