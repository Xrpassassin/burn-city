// Real City entry, same authored mailbox/route, exact old/new geometry
// envelopes and same-frame rendered near-ground detail, desktop and phone.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const shots=process.env.MAILBOX_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(path=>[path,readFileSync(new URL('../client'+path,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
async function mailboxView(page,touch){
 return page.evaluate(async touch=>{
  const THREE=await import('three'),c=window.__city,grp=c.S.getObjectByName('streetprops'),mail=grp.getObjectByName('streetprop-mail');
  if(!mail?.count)throw Error('no authored street mailboxes on actual city');
  const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
  const point=p=>[p.x,p.y??0,p.z].map(n=>+n.toFixed(6)),matrix=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  const geom=g=>{g.computeBoundingBox();return{triangles:(g.index?.count??g.attributes.position.count)/3,bounds:[point(g.boundingBox.min),point(g.boundingBox.max)],attrs:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:g.index?hash(g.index.array):null};};
  const meshes=grp.children.map(m=>({name:m.name,count:m.count??1,matrix:m.instanceMatrix?hash(m.instanceMatrix.array):point(m.position),geometry:geom(m.geometry),material:{type:m.material.type,color:m.material.color?.getHex()??null,vertexColors:m.material.vertexColors,roughness:m.material.roughness??null,metalness:m.material.metalness??null,transparent:m.material.transparent,depthWrite:m.material.depthWrite}}));
  const colliders=c.colliders.map(o=>[o.x,o.z,o.r,o.h].map(n=>Number.isFinite(n)?+n.toFixed(6):null)).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const skate=window.__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
  const rails=window.__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
  const safe=a=>!c.isCitySurfaceWet(a.x,a.z)&&Math.abs(c.groundAt(a.x,a.z,3))<.15&&!c.colliders.some(o=>o.r>0&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.54)
   &&!window.__onRoad(a.x,a.z,-1.8);
  const world=(v,p,q)=>new THREE.Vector3(...v).applyQuaternion(q).add(p),choices=[];
  for(let i=0;i<mail.count;i++){
   mail.getMatrixAt(i,matrix);matrix.decompose(p,q,s);
   // Existing sidewalk side only; no new placement or synthetic route.
   for(const side of [1,-1]){
    const start=world([-side*1.45,0,-1.15],p,q),end=world([side*1.35,0,-1.15],p,q);
    if(!Array.from({length:13},(_,i)=>start.clone().lerp(end,i/12)).every(safe))continue;
    const camera=world([side*1.20,touch?1.55:1.65,-1.68],p,q),target=world([0,.66,0],p,q);
    if(!safe(camera))continue;
    choices.push({i,p:p.clone(),q:q.clone(),start,end,camera,target,side});break;
   }
  }
  choices.sort((a,b)=>a.p.lengthSq()-b.p.lengthSq()||a.i-b.i);
  if(!choices.length)throw Error('no actual mailbox with clear sidewalk camera/route');
  const a=choices[0];c.orbit.autoRotate=false;
  // Debug visual framing only: the overview orbit clamp is eight metres,
  // which would turn a one-metre street prop into a distant rooftop shot.
  // Restore its original clamp before the real native on-foot interaction.
  window.__mailboxOriginalOrbitMin=c.orbit.minDistance;c.orbit.minDistance=1;
  c.orbit.target.copy(a.target);c.C.position.copy(a.camera);c.orbit.update();c.C.updateMatrixWorld(true);
  if(c.C.position.distanceTo(a.camera)>.05)throw Error('actual near-ground visual camera was clamped');
  return {mailCount:mail.count,meshes,colliders,streets,skate,rails,counts:window.__streetProps,view:{i:a.i,p:point(a.p),q:a.q.toArray(),start:point(a.start),end:point(a.end),camera:point(c.C.position),target:point(c.orbit.target)}};
 },touch);
}
async function frozenPair(page,index,label){
 const r=await page.evaluate(async index=>{
  const THREE=await import('three'),{mergeGeometries}=await import('three/addons/utils/BufferGeometryUtils.js'),{buildStreetMailbox,MAILBOX_CAP}=await import('/js/street-mailbox-art.mjs');
  const c=window.__city,m=c.S.getObjectByName('streetprop-mail'),g=c.R.getContext(),actual=m.geometry;
  const old=buildStreetMailbox(THREE,mergeGeometries,false),w=g.drawingBufferWidth,h=g.drawingBufferHeight,px=new Uint8Array(w*h*4);
  const mat=new THREE.Matrix4();m.getMatrixAt(index,mat);
  const {width,depth,baseY,height}=MAILBOX_CAP,points=[];
  m.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);
  for(const x of [-width/2,width/2])for(const y of [baseY,baseY+height])for(const z of [-depth/2,depth/2]){
   const v=new THREE.Vector3(x,y,z).applyMatrix4(mat).applyMatrix4(m.matrixWorld).project(c.C);
   points.push({x:(v.x+1)*w/2,y:(v.y+1)*h/2});
  }
  const region={x0:Math.max(0,Math.floor(Math.min(...points.map(p=>p.x)))-3),x1:Math.min(w,Math.ceil(Math.max(...points.map(p=>p.x)))+3),
   y0:Math.max(0,Math.floor(Math.min(...points.map(p=>p.y)))-3),y1:Math.min(h,Math.ceil(Math.max(...points.map(p=>p.y)))+3)};
  function draw(geo,save=false){
   m.geometry=geo;g.finish();c.R.info.reset();const t=performance.now();c.comp.render();g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,px);g.finish();const ms=performance.now()-t;
   let hash=2166136261;for(const v of px)hash=Math.imul(hash^v,16777619);
   return {hash:hash>>>0,ms,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?Array.from(px):null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};
  }
  try{
   // Warm both actual existing instanced model buffers before measurement.
   draw(old);draw(actual);
   const legacy=draw(old,true),candidate=draw(actual,true),oldAgain=draw(old),newAgain=draw(actual);
   const perf=[];
   for(const on of [false,true,true,false,true,false,false,true]){draw(on?actual:old);for(let i=0;i<2;i++){const d=draw(on?actual:old);perf.push({on,ms:d.ms,draws:d.draws,tris:d.tris});}}
   let changed=0,capChanged=0,capError=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,err=Math.abs(legacy.pixels[i]-candidate.pixels[i])+Math.abs(legacy.pixels[i+1]-candidate.pixels[i+1])+Math.abs(legacy.pixels[i+2]-candidate.pixels[i+2]);
    if(err>6){changed++;if(x>=region.x0&&x<region.x1&&y>=region.y0&&y<region.y1){capChanged++;capError+=err;}}
   }
   delete legacy.pixels;delete candidate.pixels;
   return {legacy,candidate,oldAgain,newAgain,region,changed,capChanged,capError,perf,w,h,count:m.count,cam:c.C.position.toArray(),target:c.orbit.target.toArray()};
  }finally{m.geometry=actual;old.dispose();}
 },index);
 for(const k of ['legacy','candidate']){if(shots)writeFileSync(shots+'/'+label+'-frozen-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 assert.equal(r.legacy.hash,r.oldAgain.hash,'exact same frozen rollback pixels');
 assert.equal(r.candidate.hash,r.newAgain.hash,'exact candidate restored pixels');
 assert.notEqual(r.legacy.hash,r.candidate.hash,'curvature is actually visible');
 assert.ok(r.region.x1>r.region.x0&&r.region.y1>r.region.y0&&r.capChanged>=30,'actual new cap silhouette/detail pixels '+JSON.stringify({region:r.region,changed:r.capChanged}));
 for(const k of ['draws','geo','tex','progs'])assert.equal(r.legacy[k],r.candidate[k],k+' unchanged after warming both models');
 assert.equal(r.candidate.tris-r.legacy.tris,22*r.count,'only 22 extra tris per existing rendered mailbox');
 const oldMs=median(r.perf.filter(x=>!x.on).map(x=>x.ms)),newMs=median(r.perf.filter(x=>x.on).map(x=>x.ms));
 assert.ok(newMs<=oldMs*1.25+20,'bounded actual scoped-independent City render cost');
 console.log('actual same-frame mailbox A/B',label,JSON.stringify({...r,oldMs,newMs}));
 return r;
}
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.MAILBOX_DEVICE||process.env.MAILBOX_DEVICE===v[0])){
  let prior=null;
  for(const enabled of [false,true].filter(v=>!process.env.MAILBOX_VARIANT||process.env.MAILBOX_VARIANT===(v?'default':'rollback'))){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
    const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
    const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.70'});
    if(!enabled)flags.set('mailcap','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__streetProps&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
    const state=await mailboxView(page,touch),mail=state.meshes.find(m=>m.name==='streetprop-mail');assert.ok(mail&&mail.count>0);
    assert.equal(mail.geometry.triangles,enabled?94:72);
    const signature={...state,meshes:state.meshes.map(m=>m.name==='streetprop-mail'?{...m,geometry:{bounds:m.geometry.bounds}}:m)};
    if(prior)assert.deepEqual(signature,prior,'exact authored poses, other prop models, physics, skate and real route/camera invariant');prior=signature;
    await page.waitForFunction(()=>window.__info?.calls>0);
    if(shots)await page.screenshot({path:shots+'/'+label+'-'+(enabled?'default':'rollback')+'.png'});
    console.log('actual mailbox model',label,enabled,JSON.stringify({mailCount:state.mailCount,mail,view:state.view,total:state.counts.total,physics:state.colliders.length,skate:state.skate.length}));
    if(enabled){
     await frozenPair(page,state.view.i,label);
     const {start,end}=state.view;
     await page.evaluate(({start,end})=>{window.__city.orbit.minDistance=window.__mailboxOriginalOrbitMin;if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('native mailbox sidewalk approach failed');},{start,end});
     await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
     const initial=await page.evaluate(()=>window.__city.P.pos.toArray());
     if(touch){
      const joy=await page.locator('#joy').boundingBox();assert.ok(joy);
      const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy','real native joystick target');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-30}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
     }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}finally{await page.keyboard.up('KeyW');}}
     const final=await page.evaluate(()=>({p:window.__city.P.pos.toArray(),wet:window.__city.isCitySurfaceWet(window.__city.P.pos.x,window.__city.P.pos.z)}));
     assert.ok(Math.abs(final.p[1])<.2&&!final.wet);console.log('native mailbox sidewalk walk',label,JSON.stringify({initial,final}));
    }
    assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
