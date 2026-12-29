// Existing city shelter art: real rollback, exact shared scene signatures,
// native sidewalk route, and frozen actual pair, with no external services.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.SHELTER_SHOTS||'shelter-output';mkdirSync(out,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const names=['streetprop-shelter','streetprop-shelterGlass'],med=a=>[...a].sort((a,b)=>a-b)[a.length>>1];
async function inspect(page,touch){
 return page.evaluate(async({names,touch})=>{
  const THREE=await import('three'),{streetPorticoApproach,COURTYARD_ROAD_PAD}=await import('./js/street-portico-art.mjs'),{layoutShops,shopPropFootprints}=await import('./js/cityprops-core.mjs'),c=__city,grp=c.S.getObjectByName('streetprops'),ms=names.map(n=>grp.getObjectByName(n));
  if(ms.some(m=>!m?.isInstancedMesh||!m.count)||ms[0].count!==ms[1].count)throw Error('no ordinary real shelter pair '+JSON.stringify(__streetProps.counts));
  const hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;};
  const geom=g=>({triangles:(g.index?.count??g.attributes.position.count)/3,bounds:(g.computeBoundingBox(),[g.boundingBox.min.toArray(),g.boundingBox.max.toArray()]),attributes:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:g.index?hash(g.index.array):null});
  const material=m=>({type:m.type,roughness:m.roughness??null,metalness:m.metalness??null,vertexColors:m.vertexColors,transparent:m.transparent,opacity:m.opacity,side:m.side,depthWrite:m.depthWrite,grade:m.userData?.pocketCourtGrade?.value??null,emissive:m.emissive?.getHex()??null});
  const describe=m=>({name:m.name,count:m.count??1,matrix:m.instanceMatrix?Array.from(m.instanceMatrix.array):[...m.position.toArray(),...m.rotation.toArray().slice(0,3)],geometry:geom(m.geometry),material:material(m.material),cast:m.castShadow,receive:m.receiveShadow});
  const round=n=>Number.isFinite(n)?+n.toFixed(6):null,point=p=>[p.x,p.y??0,p.z].map(round),sort=(a,b)=>a[0]-b[0]||a[1]-b[1]||String(a[2]).localeCompare(String(b[2]));
  // Existing optional fit can change asynchronously; check live fit and
  // tower formula, compare original canonical collider dimensions exactly.
  const mh=new Map(),modelFits=[];
  for(const l of __buildings2.lots||[]){const o=c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6);if(!o||!Number.isFinite(l.colH)||Math.abs(l.colH-l.s.h)>1e-6||Math.abs(o.h-l.h)>1e-6)throw Error('actual optional building fit mismatch');mh.set(o,l.colH);modelFits.push([l.model,round(l.x),round(l.z),round(l.colH),round(l.h)]);}
  const fixed=c.colliders.filter(o=>!o.node).map(o=>[o.x,o.z,o.r,mh.get(o)??o.h].map(round)).sort(sort);
  const towers=c.colliders.filter(o=>o.node).map(o=>{const n=o.node;if(Math.abs(o.r-n.w*1.05)>1e-6||Math.abs(o.h-n.h*.42)>1e-6)throw Error('actual tower collider formula drift');return[round(o.x),round(o.z),n.name,round(n.w0??n.w),round(n.h0??n.h)];}).sort(sort);
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const skate=__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
  const rails=__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
  const shopProps=shopPropFootprints(layoutShops(__cityLife?.shops)),clear=(x,z)=>!__onRoad(x,z,COURTYARD_ROAD_PAD)&&!c.isCitySurfaceWet(x,z)&&Math.abs(c.groundAt(x,z,3))<=.15&&!c.colliders.some(o=>o.r>0&&Math.hypot(x-o.x,z-o.z)<o.r+.55)&&!shopProps.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+.55);
  const mat=new THREE.Matrix4(),pos=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3(),choices=[];
  for(let i=0;i<ms[0].count;i++){
   ms[0].getMatrixAt(i,mat);mat.decompose(pos,q,scale);const yaw=Math.atan2(mat.elements[8],mat.elements[10]),p={x:pos.x,z:pos.z,yaw},route=streetPorticoApproach(p,clear);if(!route)continue;
   const world=(x,y,z)=>new THREE.Vector3(x,y,z).applyQuaternion(q).add(pos);
   for(const sign of [1,-1]){
    const views={normal:{camera:world(sign*(touch?3.6:3.3),touch?3.5:3.2,touch?-8.5:-6.2),target:world(0,1.55,.2)},close:{camera:world(sign*1.9,2.8,touch?-5.1:-4.5),target:world(0,1.45,.2)}};
    if(Object.values(views).some(({camera,target})=>Math.atan2(Math.hypot(camera.x-target.x,camera.z-target.z),camera.y-target.y)>c.orbit.maxPolarAngle||c.colliders.some(o=>o.r>0&&camera.y<(o.h||0)&&Math.hypot(camera.x-o.x,camera.z-o.z)<o.r+.12)))continue;
    choices.push({i,p,q:q.toArray(),route:{start:point(route.start),end:point(route.end)},views:Object.fromEntries(Object.entries(views).map(([k,o])=>[k,{camera:point(o.camera),target:point(o.target)}]))});break;
   }
  }
  choices.sort((a,b)=>a.p.x*a.p.x+a.p.z*a.p.z-b.p.x*b.p.x-b.p.z*b.p.z||a.i-b.i);if(!choices.length)throw Error('no actual ordinary shelter with clear sidewalk route '+JSON.stringify(__streetProps.counts));
  const site=choices[0],p=site.p,world=(x,z)=>[p.x+x*Math.cos(p.yaw)+z*Math.sin(p.yaw),p.z-x*Math.sin(p.yaw)+z*Math.cos(p.yaw)],sample=[];
  for(let x=-2.2;x<=2.201;x+=.2)for(let z=-2.3;z<=1.101;z+=.2){const [xx,zz]=world(x,z);sample.push([clear(xx,zz),round(c.groundAt(xx,zz,3)),__onRoad(xx,zz),c.isCitySurfaceWet(xx,zz)]);}
  const model=ms.map(describe),others=grp.children.filter(m=>!ms.includes(m)).map(describe);
  const raw=ms.map(m=>({attrs:Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,a])=>[k,{array:Array.from(a.array),size:a.itemSize}])),index:m.geometry.index?Array.from(m.geometry.index.array):null}));
  return{model,raw,site,modelFits,signature:{site,counts:__streetProps.counts,total:__streetProps.total,draws:grp.children.length,transitBoards:__streetProps.transitBoards,matrices:model.map(m=>m.matrix),others,fixed,towers,streets,skate,rails,sample,roadAudit:__roadAudit}};
 },{names,touch});
}
async function setView(page,view){
 await page.evaluate(({camera,target})=>{const c=__city;if(!window.__shelterOldOrbitMin)window.__shelterOldOrbitMin=c.orbit.minDistance;c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.fromArray(target);c.C.position.fromArray(camera);c.orbit.update();c.C.updateMatrixWorld(true);if(Math.hypot(...c.C.position.toArray().map((v,i)=>v-camera[i]))>.06)throw Error('native camera clamped');},view);
}
async function frozen(page,old,site,label,perfEnabled){
 const r=await page.evaluate(async({old,site,names,perfEnabled})=>{
  const THREE=await import('three'),c=__city,ms=names.map(n=>c.S.getObjectByName(n)),actual=ms.map(m=>m.geometry),material=ms[0].material,oldMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.35,envMapIntensity:1}),legacy=old.map(o=>{const g=new THREE.BufferGeometry();for(const [k,a] of Object.entries(o.attrs))g.setAttribute(k,new THREE.Float32BufferAttribute(a.array,a.size));if(o.index)g.setIndex(o.index);g.computeBoundingSphere();return g;});
  const gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,buf=new Uint8Array(w*h*4),matrix=new THREE.Matrix4(),points=[];
  ms[0].getMatrixAt(site.i,matrix);ms[0].updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);
  for(const x of [-2.2,2.2])for(const y of [0,3.21])for(const z of [-.85,1.25]){const p=new THREE.Vector3(x,y,z).applyMatrix4(matrix).applyMatrix4(ms[0].matrixWorld).project(c.C);points.push([(p.x+1)*w/2,(p.y+1)*h/2]);}
  const roi={x0:Math.max(0,Math.floor(Math.min(...points.map(p=>p[0])))-3),x1:Math.min(w,Math.ceil(Math.max(...points.map(p=>p[0])))+3),y0:Math.max(0,Math.floor(Math.min(...points.map(p=>p[1])))-3),y1:Math.min(h,Math.ceil(Math.max(...points.map(p=>p[1])))+3)};
  const collision=()=>JSON.stringify(c.colliders.map(o=>[o.x,o.z,o.r,o.h])),initial=collision();
  function draw(on,save=false){ms.forEach((m,i)=>m.geometry=on?actual[i]:legacy[i]);ms[0].material=on?material:oldMat;gl.finish();c.R.info.reset();const start=performance.now();c.comp.render();gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);gl.finish();const elapsed=performance.now()-start;let hash=2166136261;for(const x of buf)hash=Math.imul(hash^x,16777619);
   return{hash:hash>>>0,ms:elapsed,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?buf.slice():null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};
  }
  try{
   draw(false);draw(true);const before=draw(false,true),after=draw(true,true),oldAgain=draw(false),newAgain=draw(true),perf=[];
   if(perfEnabled)for(const on of [false,true,true,false,true,false,false,true])perf.push({on,...draw(on)});
   let changed=0,siteChanged=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,delta=Math.abs(before.pixels[i]-after.pixels[i])+Math.abs(before.pixels[i+1]-after.pixels[i+1])+Math.abs(before.pixels[i+2]-after.pixels[i+2]);if(delta>6){changed++;if(x>=roi.x0&&x<roi.x1&&y>=roi.y0&&y<roi.y1)siteChanged++;}}
   delete before.pixels;delete after.pixels;
   if(collision()!==initial)throw Error('art-only frozen collider changed');
   const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.C.projectionMatrix,c.C.matrixWorldInverse)),expected=ms.reduce((d,m,i)=>d+(m.visible&&(!m.frustumCulled||frustum.intersectsObject(m))?m.count*((actual[i].index?.count??actual[i].attributes.position.count)-(legacy[i].index?.count??legacy[i].attributes.position.count))/3:0),0);
   return{before,after,oldAgain,newAgain,perf,changed,siteChanged,roi,expected,w,h};
  }finally{ms.forEach((m,i)=>m.geometry=actual[i]);ms[0].material=material;legacy.forEach(g=>g.dispose());oldMat.dispose();}
 },{old,site,names,perfEnabled});
 for(const k of ['before','after']){writeFileSync(out+'/'+label+'-frozen-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 assert.equal(r.before.hash,r.oldAgain.hash);assert.equal(r.after.hash,r.newAgain.hash);assert.notEqual(r.before.hash,r.after.hash);assert.ok(r.siteChanged>=100,'real visible shelter change');
 for(const k of ['draws','geo','tex','progs'])assert.equal(r.before[k],r.after[k],k+' warmed unchanged');assert.equal(r.after.tris-r.before.tris,r.expected);
 const oldMs=perfEnabled?med(r.perf.filter(v=>!v.on).map(v=>v.ms)):null,newMs=perfEnabled?med(r.perf.filter(v=>v.on).map(v=>v.ms)):null;
 console.log(label,'frozen actual shelter',JSON.stringify({...r,oldMs,newMs}));
 if(perfEnabled)assert.ok(newMs<=oldMs*1.25+20,'bounded same-frame software cost');
}
for(const [label,w,h,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.SHELTER_DEVICE||v[0]===process.env.SHELTER_DEVICE)){
 let prior,old;
 for(const enabled of [false,true]){
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox','--disable-dev-shm-usage']});
  try{
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85'});if(!enabled)flags.set('streetshelter','0');
   await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__streetProps?.total&&window.__cityLife?.ready&&window.__cityProps?.ready&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   const state=await inspect(page,touch);
   if(!enabled){prior=state.signature;old=state.raw;assert.equal(state.model[0].geometry.triangles,84);assert.equal(state.model[0].material.grade,null);}
   else{assert.deepEqual(state.signature,prior,'entire actual street layout, other meshes, portico, transit boards, collision and route exact');assert.equal(state.model[1].geometry.triangles,12);assert.equal(state.model[0].material.grade,.58);assert.equal(state.model[0].material.emissive,0);assert.ok(state.model[0].geometry.triangles<=360);}
   writeFileSync(out+'/'+label+'-'+(enabled?'candidate':'rollback')+'-signature.json',JSON.stringify({model:state.model,signature:state.signature}));
   console.log(label,enabled?'candidate':'rollback','actual shelter site',JSON.stringify({model:state.model.map(({matrix,...m})=>m),site:state.site,counts:state.signature.counts,fixed:state.signature.fixed.length,towers:state.signature.towers.length,sample:state.signature.sample.length}));
   for(const view of ['normal','close']){await setView(page,state.site.views[view]);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.screenshot({path:out+'/'+label+'-'+view+'-'+(enabled?'candidate':'rollback')+'.png'});if(enabled)await frozen(page,old,state.site,label+'-'+view,view==='normal');}
   const {start,end}=state.site.route;
   await page.evaluate(({start,end})=>{__city.orbit.minDistance=window.__shelterOldOrbitMin;if(!__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('actual existing public sidewalk staging');},{start,end});await page.waitForFunction(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.());
   const origin=await page.evaluate(()=>__city.P.pos.toArray());await page.screenshot({path:out+'/'+label+'-walk-start-'+(enabled?'candidate':'rollback')+'.png'});const reached=({origin,end})=>{const p=__city.P.pos,dx=end[0]-origin[0],dz=end[2]-origin[2],L=Math.hypot(dx,dz);return((p.x-origin[0])*dx+(p.z-origin[2])*dz)/L>2.4&&Math.abs((p.x-origin[0])*dz-(p.z-origin[2])*dx)/L<.8&&__city.P.onGround&&!__onRoad(p.x,p.z,-1.8)&&!__city.isCitySurfaceWet(p.x,p.z)};
   if(touch){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reached,{origin,end},{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
   else{await page.keyboard.down('KeyW');try{await page.waitForFunction(reached,{origin,end},{timeout:90000});}finally{await page.keyboard.up('KeyW');}}
   const final=await page.evaluate(()=>__city.P.pos.toArray());assert.ok(Math.abs(final[1])<.2);console.log(label,enabled?'candidate':'rollback','actual native public shelter sidewalk passed',JSON.stringify({origin,final}));await page.evaluate(p=>{const c=__city;c.input.yp.yaw=Math.atan2(c.P.pos.x-p.x,c.P.pos.z-p.z);c.input.yp.pitch=0;},state.site.p);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.screenshot({path:out+'/'+label+'-walk-arrival-'+(enabled?'candidate':'rollback')+'.png'});assert.deepEqual(errors,[]);await ctx.close();
  }finally{await browser.close();}
 }
}
