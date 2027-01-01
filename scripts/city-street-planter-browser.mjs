// Actual whole civic planter site: exact rollback model and same-frame A/B,
// genuine existing sidewalk travel, no external APIs or writes.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.PLANTER_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const named=['streetprop-planter','street-planter-tree-oak','street-planter-tree-willow'];
async function inspect(page,touch){
 return page.evaluate(async({touch,named})=>{
  const THREE=await import('three'),c=window.__city,grp=c.S.getObjectByName('streetprops'),planter=grp.getObjectByName(named[0]),trees=named.slice(1).map(n=>grp.getObjectByName(n));
  if(!planter?.count||trees.some(m=>!m?.count)||trees.reduce((n,m)=>n+m.count,0)!==planter.count)throw Error('actual planter/tree pairing absent');
  const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
  const point=p=>[p.x,p.y??0,p.z].map(n=>+n.toFixed(6)),matrix=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  const geom=g=>{g.computeBoundingBox();return{triangles:(g.index?.count??g.attributes.position.count)/3,bounds:[point(g.boundingBox.min),point(g.boundingBox.max)],attrs:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:g.index?hash(g.index.array):null};};
  const describe=m=>({name:m.name,count:m.count??1,matrix:m.instanceMatrix?hash(m.instanceMatrix.array):point(m.position),geometry:geom(m.geometry),material:{type:m.material.type,color:m.material.color?.getHex()??null,vertexColors:m.material.vertexColors,roughness:m.material.roughness??null,metalness:m.material.metalness??null,transparent:m.material.transparent,depthWrite:m.material.depthWrite},cast:m.castShadow,receive:m.receiveShadow});
  const meshes=grp.children.map(describe);
  const park=['park-shade-tree-oak','park-shade-tree-willow'].map(n=>c.S.getObjectByName(n)).filter(Boolean).map(describe);
  const round=n=>Number.isFinite(n)?+n.toFixed(6):null,sort=(a,b)=>a[0]-b[0]||a[1]-b[1]||String(a[2]).localeCompare(String(b[2]));
  // Tower sizes can grow asynchronously in app.js (coll.r=w*1.05,
  // coll.h=h*.42 each frame). Compare actual fixed collision bodies exactly;
  // compare every tower's canonical identity/position/base dimensions and
  // independently verify its current runtime collider equation on each page.
  // The independent optional model loader may use a lower model-fit
  // collider height or retain the procedural one (existing citybuildings2).
  // Its public actual lot records preserve the original height: verify the
  // adopted model equation and compare the original canonical bodies.
  const modelLots=window.__buildings2.lots||[],modelHeight=new Map(),modelDiagnostics=[];
  for(const l of modelLots){
   const o=c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6);
   if(!o||!Number.isFinite(l.colH)||Math.abs(l.colH-l.s.h)>1e-6||Math.abs(o.h-l.h)>1e-6)throw Error('actual optional building height not verified');
   modelHeight.set(o,l.colH);modelDiagnostics.push([l.model,round(l.x),round(l.z),round(l.colH),round(l.h)]);
  }
  const fixed=c.colliders.filter(o=>!o.node).map(o=>[o.x,o.z,o.r,modelHeight.get(o)??o.h].map(round)).sort(sort);
  const tower=c.colliders.filter(o=>o.node).map(o=>{
   const n=o.node;if(Math.abs(o.r-n.w*1.05)>1e-6||Math.abs(o.h-n.h*.42)>1e-6)throw Error('actual tower collision formula drift');
   return [round(o.x),round(o.z),n.name,round(n.w0??n.w),round(n.h0??n.h)];
  }).sort(sort);
  const liveTower=c.colliders.filter(o=>o.node).map(o=>[o.node.name,round(o.r),round(o.h)]);
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const skate=window.__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
  const rails=window.__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
  const safe=a=>!c.isCitySurfaceWet(a.x,a.z)&&Math.abs(c.groundAt(a.x,a.z,3))<.15&&!c.colliders.some(o=>o.r>0&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.54)&&!window.__onRoad(a.x,a.z,-1.8);
  const viewSafe=a=>!c.colliders.some(o=>o.r>0&&a.y<(o.h||0)+.1&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.25);
  const world=(v,p,q)=>new THREE.Vector3(...v).applyQuaternion(q).add(p),choices=[],tm=new THREE.Matrix4(),tp=new THREE.Vector3();
  for(let i=0;i<planter.count;i++){
   planter.getMatrixAt(i,matrix);matrix.decompose(p,q,s);
   const matches=[];for(const m of trees)for(let j=0;j<m.count;j++){m.getMatrixAt(j,tm);tp.setFromMatrixPosition(tm);if(Math.hypot(tp.x-p.x,tp.z-p.z)<1e-5)matches.push({name:m.name,j,y:tp.y});}
   if(matches.length!==1||Math.abs(matches[0].y-.56)>1e-5)throw Error('actual authored tree no longer paired to tray');
   for(const sign of [1,-1]){
    const start=world([-sign*1.5,0,-1.30],p,q),end=world([sign*1.5,0,-1.30],p,q);
    if(!Array.from({length:19},(_,i)=>start.clone().lerp(end,i/18)).every(safe))continue;
    const closeCamera=world([sign*.90,1.55,-2.35],p,q),closeTarget=world([0,.55,0],p,q);
    const normalCamera=world([sign*4.2,touch?3.25:3.15,-5.6],p,q),normalTarget=world([0,touch?2.65:2.55,0],p,q);
    if(!viewSafe(closeCamera)||!viewSafe(normalCamera))continue;
    const polar=Math.atan2(Math.hypot(normalCamera.x-normalTarget.x,normalCamera.z-normalTarget.z),normalCamera.y-normalTarget.y);
    if(polar>c.orbit.maxPolarAngle)continue;
    choices.push({i,p:p.clone(),q:q.clone(),start,end,views:{close:{camera:point(closeCamera),target:point(closeTarget)},normal:{camera:point(normalCamera),target:point(normalTarget)}},tree:matches[0]});break;
   }
  }
  choices.sort((a,b)=>a.p.lengthSq()-b.p.lengthSq()||a.i-b.i);
  if(!choices.length)throw Error('no actual planter with clear existing sidewalk');
  const a=choices[0];
  const legacyGeometry=[planter,...trees].map(m=>({name:m.name,attrs:Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,v])=>[k,{array:Array.from(v.array),size:v.itemSize}])),index:m.geometry.index?Array.from(m.geometry.index.array):null}));
  const {treeTris,...counts}=window.__streetProps;
  return {count:planter.count,meshes,park,fixed,tower,liveTower,modelDiagnostics,streets,skate,rails,counts,treeTris,roadAudit:window.__roadAudit,legacyGeometry,site:{i:a.i,p:point(a.p),q:a.q.toArray(),start:point(a.start),end:point(a.end),views:a.views,tree:a.tree}};
 },{touch,named});
}
async function setView(page,view){
 return page.evaluate(({camera,target})=>{
  const c=window.__city;if(!window.__planterOriginalOrbitMin)window.__planterOriginalOrbitMin=c.orbit.minDistance;
  c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.fromArray(target);c.C.position.fromArray(camera);c.orbit.update();c.C.updateMatrixWorld(true);
  if(Math.hypot(...c.C.position.toArray().map((n,i)=>n-camera[i]))>.06)throw Error('actual camera clamped');
 },view);
}
async function frozen(page,site,label,oldData,perfEnabled){
 const r=await page.evaluate(async({site,oldData,perfEnabled})=>{
  const THREE=await import('three'),c=window.__city,g=c.R.getContext(),meshes=oldData.map(o=>c.S.getObjectByName(o.name)),actual=meshes.map(m=>m.geometry),actualMat=meshes[0].material;
  const oldMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.35,envMapIntensity:1});
  const olds=oldData.map(o=>{
   const geo=new THREE.BufferGeometry();for(const [k,a] of Object.entries(o.attrs))geo.setAttribute(k,new THREE.Float32BufferAttribute(a.array,a.size));if(o.index)geo.setIndex(o.index);geo.computeBoundingSphere();return geo;
  });
  const w=g.drawingBufferWidth,h=g.drawingBufferHeight,px=new Uint8Array(w*h*4),mat=new THREE.Matrix4(),pts=[];
  // Project the exact prior site visual envelope; selected normal view
  // proves the whole planter and actual matched species at player distance.
  const selected=meshes[0];selected.getMatrixAt(site.i,mat);selected.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);
  const project=(xyz,mesh,matrix)=>{
   const v=new THREE.Vector3(...xyz).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld).project(c.C);pts.push({x:(v.x+1)*w/2,y:(v.y+1)*h/2});
  };
  for(const x of [-1.21,1.21])for(const y of [0,.67])for(const z of [-.615,.615])project([x,y,z],selected,mat);
  // Preserve a separate tray-only rectangle so a canopy-only visual
  // cannot make a deficient planter pass the evidence.
  const bounds=ps=>({x0:Math.max(0,Math.floor(Math.min(...ps.map(p=>p.x)))-3),x1:Math.min(w,Math.ceil(Math.max(...ps.map(p=>p.x)))+3),y0:Math.max(0,Math.floor(Math.min(...ps.map(p=>p.y)))-3),y1:Math.min(h,Math.ceil(Math.max(...ps.map(p=>p.y)))+3)});
  const trayRegion=bounds(pts.slice());
  const tree=meshes.find(m=>m.name===site.tree.name);tree.getMatrixAt(site.tree.j,mat);tree.updateWorldMatrix(true,false);tree.geometry.computeBoundingBox();
  const b=tree.geometry.boundingBox;
  if(labelSafeNormal())for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])project([x,y,z],tree,mat);
  function labelSafeNormal(){return perfEnabled;}
  const region=bounds(pts);
  const collisions=()=>JSON.stringify(c.colliders.map(o=>[o.x,o.z,o.r,o.h]));
  const fixedBefore=collisions();
  function draw(on,save=false){
   meshes.forEach((m,i)=>{m.geometry=on?actual[i]:olds[i]});meshes[0].material=on?actualMat:oldMat;
   g.finish();c.R.info.reset();const t=performance.now();c.comp.render();g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,px);g.finish();
   const ms=performance.now()-t;let hash=2166136261;for(const v of px)hash=Math.imul(hash^v,16777619);
   return {hash:hash>>>0,ms,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?Array.from(px):null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};
  }
  try{
   draw(false);draw(true);const before=draw(false,true),after=draw(true,true),oldAgain=draw(false),newAgain=draw(true),perf=[];
   if(perfEnabled)for(const on of [false,true,true,false,true,false,false,true]){const d=draw(on);perf.push({on,ms:d.ms,draws:d.draws,tris:d.tris});}
   if(collisions()!==fixedBefore)throw Error('actual complete world collider values changed during synchronous art-only switch');
   const inBox=(x,y,b)=>x>=b.x0&&x<b.x1&&y>=b.y0&&y<b.y1;
   let changed=0,siteChanged=0,trayChanged=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,err=Math.abs(before.pixels[i]-after.pixels[i])+Math.abs(before.pixels[i+1]-after.pixels[i+1])+Math.abs(before.pixels[i+2]-after.pixels[i+2]);if(err>6){changed++;if(inBox(x,y,region))siteChanged++;if(inBox(x,y,trayRegion))trayChanged++;}}
   delete before.pixels;delete after.pixels;
   const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.C.projectionMatrix,c.C.matrixWorldInverse));
   const expected=meshes.reduce((n,m,i)=>n+(m.visible&&(!m.frustumCulled||frustum.intersectsObject(m))?m.count*((actual[i].index?.count??actual[i].attributes.position.count)-(olds[i].index?.count??olds[i].attributes.position.count))/3:0),0);
   return {before,after,oldAgain,newAgain,region,trayRegion,changed,siteChanged,trayChanged,perf,w,h,expected};
  }finally{meshes.forEach((m,i)=>{m.geometry=actual[i]});meshes[0].material=actualMat;olds.forEach(x=>x.dispose());oldMat.dispose();}
 },{site,oldData,perfEnabled});
 for(const k of ['before','after']){if(shots)writeFileSync(shots+'/'+label+'-frozen-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 assert.equal(r.before.hash,r.oldAgain.hash,'actual matched old frozen renderer stable');
 assert.equal(r.after.hash,r.newAgain.hash,'actual matched candidate frozen renderer stable');
 assert.notEqual(r.before.hash,r.after.hash);assert.ok(r.trayChanged>=100,'whole tray clearly visibly changed');
 for(const k of ['draws','geo','tex','progs'])assert.equal(r.before[k],r.after[k],k+' unchanged after warming both meshes/materials');
 assert.equal(r.after.tris-r.before.tris,r.expected,'only intended instanced tray/tree geometry triangles change');
 const oldMs=perfEnabled?median(r.perf.filter(x=>!x.on).map(x=>x.ms)):null,newMs=perfEnabled?median(r.perf.filter(x=>x.on).map(x=>x.ms)):null;
 console.log('frozen actual civic planter A/B',label,JSON.stringify({...r,oldMs,newMs}));
 if(perfEnabled)assert.ok(newMs<=oldMs*1.25+20,'bounded actual paired software renderer');
}
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.PLANTER_DEVICE||v[0]===process.env.PLANTER_DEVICE)){
  let prior=null,oldAttrs=null,legacyMeshes=null;
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
    const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
    const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.70'});
    if(!enabled)flags.set('emberplanter','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__parks&&window.__streetProps&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
    const state=await inspect(page,touch),m=state.meshes.filter(x=>named.includes(x.name));
    assert.equal(m.length,3);assert.equal(m[0].geometry.triangles,enabled?446:48);
    assert.ok(m.slice(1).every(x=>x.geometry.triangles===(enabled?340:308)));
    if(!enabled){oldAttrs=state.legacyGeometry;legacyMeshes=m;}
    else for(const [i,x] of m.entries())for(let d=0;d<3;d++){
     if(i===0&&d===1)continue; // decor foliage may rise within coping; CPU bounds prove safe.
     assert.ok(x.geometry.bounds[0][d]>=legacyMeshes[i].geometry.bounds[0][d]-1e-6&&x.geometry.bounds[1][d]<=legacyMeshes[i].geometry.bounds[1][d]+1e-6,'site visual envelope does not expand horizontally');
    }
    const {legacyGeometry,liveTower,modelDiagnostics,treeTris,...logical}=state;
    const signature={...logical,meshes:state.meshes.map(o=>named.includes(o.name)?{...o,geometry:null,material:null}:o)};
    if(prior)assert.deepEqual(signature,prior,'actual transforms, all fixed colliders, canonical towers, other props, park trees, skate, rails and roads exact');prior=signature;
    console.log('actual civic planter',label,enabled,JSON.stringify({count:state.count,models:m,site:state.site,fixed:state.fixed.length,towers:state.tower.length,liveTower,modelDiagnostics,modelFailures:await page.evaluate(()=>window.__buildings2.failed),skate:state.skate.length,total:state.counts.total,roadAudit:state.roadAudit}));
    for(const viewName of ['normal','close']){
     await setView(page,state.site.views[viewName]);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     if(shots)await page.screenshot({path:shots+'/'+label+'-'+viewName+'-'+(enabled?'default':'rollback')+'.png'});
     if(enabled)await frozen(page,state.site,label+'-'+viewName,oldAttrs,viewName==='normal');
    }
    if(enabled){
     const {start,end}=state.site;
     await page.evaluate(({start,end})=>{window.__city.orbit.minDistance=window.__planterOriginalOrbitMin;if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('native planter sidewalk staging failed');},{start,end});
     await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
     const initial=await page.evaluate(()=>window.__city.P.pos.toArray());
     if(touch){
      const joy=await page.locator('#joy').boundingBox();assert.ok(joy);
      const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-30}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
     }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}finally{await page.keyboard.up('KeyW');}}
     const final=await page.evaluate(()=>({p:window.__city.P.pos.toArray(),wet:window.__city.isCitySurfaceWet(window.__city.P.pos.x,window.__city.P.pos.z)}));
     assert.ok(Math.abs(final.p[1])<.2&&!final.wet);console.log('native civic planter sidewalk walk',label,JSON.stringify({initial,final}));
    }
    assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
