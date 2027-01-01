// Native original City cast-iron road cover A/B and same-frame render; actual unchanged
// world, actual rollback mesh, no live APIs or simulated navigation.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.MANHOLE_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
async function inspect(page,touch){
 return page.evaluate(async touch=>{
  const THREE=await import('three'),c=window.__city,grp=c.S.getObjectByName('citylife'),cover=grp.getObjectByName('manholes');
  if(!cover?.isInstancedMesh||!cover.count)throw Error('no actual city road covers');
  const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
  const point=p=>[p.x,p.y??0,p.z].map(n=>+n.toFixed(6)),matrix=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  const geom=g=>{g.computeBoundingBox();return{triangles:(g.index?.count??g.attributes.position.count)/3,bounds:[point(g.boundingBox.min),point(g.boundingBox.max)],attrs:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:g.index?hash(g.index.array):null};};
  const meshes=grp.children.filter(m=>['drains','manholes','sigpoles','sigheads','speedpoles','speed25','speed35','speed45','bbframes'].includes(m.name)).map(m=>({name:m.name,count:m.count??1,matrix:m.instanceMatrix?hash(m.instanceMatrix.array):point(m.position),geometry:geom(m.geometry),material:{type:m.material.type,color:m.material.color?.getHex()??null,vertexColors:m.material.vertexColors,roughness:m.material.roughness??null,metalness:m.material.metalness??null,transparent:m.material.transparent,depthWrite:m.material.depthWrite}}));
  const round=n=>Number.isFinite(n)?+n.toFixed(6):null,modelHeight=new Map();
  for(const l of window.__buildings2.lots||[]){
   const o=c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6);
   if(!o||!Number.isFinite(l.colH)||Math.abs(l.colH-l.s.h)>1e-6||Math.abs(o.h-l.h)>1e-6)throw Error('actual optional building height not verified');
   modelHeight.set(o,l.colH);
  }
  const colliders=c.colliders.map(o=>o.node?[round(o.x),round(o.z),o.node.name,round(o.node.w0??o.node.w),round(o.node.h0??o.node.h)]:[o.x,o.z,o.r,modelHeight.get(o)??o.h].map(round)).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||String(a[2]).localeCompare(String(b[2])));
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const skate=window.__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
  const rails=window.__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
  const safe=a=>!c.isCitySurfaceWet(a.x,a.z)&&Math.abs(c.groundAt(a.x,a.z,3))<.21&&
   !c.colliders.some(o=>o.r>0&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.54)&&!window.__onRoad(a.x,a.z,-1.8);
  const clearCamera=a=>!c.colliders.some(o=>o.r>0&&a.y<(o.h||0)+.1&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.3);
  // Locate the existing cover's closest real road centerline, then use its
  // tangent to find a dry sidewalk route on the same side as the cover.
  const choices=[],centers=[];
  for(let i=0;i<cover.count;i++){
   cover.getMatrixAt(i,matrix);matrix.decompose(p,q,s);centers.push(point(p));
   let best=null;
   for(const st of c.streets){
    let cx,cz,tx,tz;
    if(st.type==='ring'){
     const dx=p.x-st.c.x,dz=p.z-st.c.z,l=Math.hypot(dx,dz);if(l<1e-6)continue;
     cx=st.c.x+dx/l*st.r;cz=st.c.z+dz/l*st.r;tx=-dz/l;tz=dx/l;
    }else{
     const dx=st.b.x-st.a.x,dz=st.b.z-st.a.z,l=Math.hypot(dx,dz);if(l<1e-6)continue;
     const t=Math.max(0,Math.min(1,((p.x-st.a.x)*dx+(p.z-st.a.z)*dz)/(l*l)));
     cx=st.a.x+t*dx;cz=st.a.z+t*dz;tx=dx/l;tz=dz/l;
    }
    const d=Math.hypot(p.x-cx,p.z-cz);
    if(!best||d<best.d)best={cx,cz,tx,tz,d};
   }
   if(!best||Math.abs(best.d-1.25)>.08)continue;
   const {cx,cz,tx,tz,d}=best,nx=(p.x-cx)/d,nz=(p.z-cz)/d;
   for(const side of [1,-1]){
    const sidewalk=new THREE.Vector3(cx+nx*4.15,0,cz+nz*4.15);
    const start=sidewalk.clone().add(new THREE.Vector3(-side*1.4*tx,0,-side*1.4*tz));
    const end=sidewalk.clone().add(new THREE.Vector3(side*1.4*tx,0,side*1.4*tz));
    if(!Array.from({length:13},(_,k)=>start.clone().lerp(end,k/12)).every(safe))continue;
    const camera=new THREE.Vector3(p.x+nx*.95+tx*side*.9,touch?1.7:1.85,p.z+nz*.95+tz*side*.9);
    const target=new THREE.Vector3(p.x,p.y,p.z);
    if(!clearCamera(camera))continue;
    choices.push({i,p:p.clone(),q:q.clone(),start,end,camera,target,side});break;
   }
  }
  choices.sort((a,b)=>a.p.lengthSq()-b.p.lengthSq()||a.i-b.i);
  if(!choices.length)throw Error('no actual road cover with clear sidewalk route and camera');
  const a=choices[0];c.orbit.autoRotate=false;
  window.__coverOriginalOrbitMin=c.orbit.minDistance;c.orbit.minDistance=1;
  c.orbit.target.copy(a.target);c.C.position.copy(a.camera);c.orbit.update();c.C.updateMatrixWorld(true);
  if(c.C.position.distanceTo(a.camera)>.05)throw Error('actual ground camera clamped');
  const legacyGeometry=Object.fromEntries(Object.entries(cover.geometry.attributes).map(([k,v])=>[k,{array:Array.from(v.array),size:v.itemSize}]));
  return {coverCount:cover.count,meshes,colliders,streets,skate,rails,counts:window.__streetProps,centers,
   taken:window.__cityLife.taken.map(o=>[round(o.x),round(o.z),round(o.r)]),
   legacyGeometry,view:{i:a.i,p:point(a.p),q:a.q.toArray(),start:point(a.start),end:point(a.end),camera:point(c.C.position),target:point(c.orbit.target)}};
 },touch);
}
async function frozenPair(page,index,label,oldAttrs){
 const r=await page.evaluate(async({index,oldAttrs})=>{
  const THREE=await import('three'),c=window.__city,m=c.S.getObjectByName('manholes'),g=c.R.getContext(),actual=m.geometry,old=new THREE.BufferGeometry();
  for(const [k,v] of Object.entries(oldAttrs))old.setAttribute(k,new THREE.Float32BufferAttribute(v.array,v.size));
  const w=g.drawingBufferWidth,h=g.drawingBufferHeight,px=new Uint8Array(w*h*4),mat=new THREE.Matrix4();m.getMatrixAt(index,mat);
  m.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);
  const points=[];
  for(const x of [-.45,.45])for(const y of [-.0175,.0175])for(const z of [-.45,.45]){
   const v=new THREE.Vector3(x,y,z).applyMatrix4(mat).applyMatrix4(m.matrixWorld).project(c.C);
   points.push({x:(v.x+1)*w/2,y:(v.y+1)*h/2});
  }
  const region={x0:Math.max(0,Math.floor(Math.min(...points.map(p=>p.x)))-3),x1:Math.min(w,Math.ceil(Math.max(...points.map(p=>p.x)))+3),y0:Math.max(0,Math.floor(Math.min(...points.map(p=>p.y)))-3),y1:Math.min(h,Math.ceil(Math.max(...points.map(p=>p.y)))+3)};
  function draw(geo,save=false){
   m.geometry=geo;g.finish();c.R.info.reset();const t=performance.now();c.comp.render();g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,px);g.finish();
   const ms=performance.now()-t;let hash=2166136261;for(const v of px)hash=Math.imul(hash^v,16777619);
   return {hash:hash>>>0,ms,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?Array.from(px):null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};
  }
  try{
   draw(old);draw(actual);const legacy=draw(old,true),candidate=draw(actual,true),oldAgain=draw(old),newAgain=draw(actual),perf=[];
   for(const on of [false,true,true,false,true,false,false,true]){const d=draw(on?actual:old);perf.push({on,ms:d.ms,draws:d.draws,tris:d.tris});}
   let changed=0,coverChanged=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,err=Math.abs(legacy.pixels[i]-candidate.pixels[i])+Math.abs(legacy.pixels[i+1]-candidate.pixels[i+1])+Math.abs(legacy.pixels[i+2]-candidate.pixels[i+2]);
    if(err>6){changed++;if(x>=region.x0&&x<region.x1&&y>=region.y0&&y<region.y1)coverChanged++;}
   }
   delete legacy.pixels;delete candidate.pixels;
   return {legacy,candidate,oldAgain,newAgain,region,changed,coverChanged,perf,w,h,count:m.count};
  }finally{m.geometry=actual;old.dispose();}
 },{index,oldAttrs});
 for(const k of ['legacy','candidate']){if(shots)writeFileSync(shots+'/'+label+'-frozen-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 assert.equal(r.legacy.hash,r.oldAgain.hash,'actual frozen rollback stable');
 assert.equal(r.candidate.hash,r.newAgain.hash,'actual frozen candidate stable');
 assert.notEqual(r.legacy.hash,r.candidate.hash);
 assert.ok(r.coverChanged>=100,'visible different cover pixels '+JSON.stringify(r.region));
 for(const k of ['draws','geo','tex','progs'])assert.equal(r.legacy[k],r.candidate[k],k+' unchanged once both buffers warmed');
 assert.equal(r.candidate.tris-r.legacy.tris,96*r.count,'only 96 extra triangles per low-tier cover');
 const oldMs=median(r.perf.filter(x=>!x.on).map(x=>x.ms)),newMs=median(r.perf.filter(x=>x.on).map(x=>x.ms));
 console.log('frozen actual cover A/B',label,JSON.stringify({...r,oldMs,newMs}));
 assert.ok(newMs<=oldMs*1.25+20,'bounded actual render cost');
}
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.MANHOLE_DEVICE||process.env.MANHOLE_DEVICE===v[0])){
  let prior=null,oldAttrs=null;
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
    const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
    const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.70'});
    if(!enabled)flags.set('manholeart','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__streetProps&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
    const state=await inspect(page,touch),cover=state.meshes.find(m=>m.name==='manholes');assert.ok(cover&&cover.count>0);
    assert.equal(cover.geometry.triangles,enabled?224:128);
    assert.equal(cover.geometry.attrs.position[0],enabled?672:384);
    if(!enabled)oldAttrs=state.legacyGeometry;
    delete state.legacyGeometry;
    const signature={...state,meshes:state.meshes.map(m=>m.name==='manholes'?{...m,geometry:null}:m)};
    if(prior)assert.deepEqual(signature,prior,'actual existing cover positions, other props, colliders, skate, roads and camera identical');prior=signature;
    await page.waitForFunction(()=>window.__info?.calls>0);
    if(shots)await page.screenshot({path:shots+'/'+label+'-'+(enabled?'default':'rollback')+'.png'});
    console.log('actual cover model',label,enabled,JSON.stringify({count:state.coverCount,cover,view:state.view,total:state.counts.total,physics:state.colliders.length,skate:state.skate.length}));
    if(enabled){
     await frozenPair(page,state.view.i,label,oldAttrs);
     const {start,end}=state.view;
     await page.evaluate(({start,end})=>{window.__city.orbit.minDistance=window.__coverOriginalOrbitMin;if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('native road cover sidewalk approach failed');},{start,end});
     await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
     const initial=await page.evaluate(()=>window.__city.P.pos.toArray());
     if(touch){
      const joy=await page.locator('#joy').boundingBox();assert.ok(joy);
      const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy','real native joystick');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-30}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
     }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}finally{await page.keyboard.up('KeyW');}}
     const final=await page.evaluate(()=>({p:window.__city.P.pos.toArray(),wet:window.__city.isCitySurfaceWet(window.__city.P.pos.x,window.__city.P.pos.z)}));
     assert.ok(Math.abs(final.p[1])<=.21&&!final.wet);console.log('native cover sidewalk walk',label,JSON.stringify({initial,final}));
    }
    assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
