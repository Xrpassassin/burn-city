// Actual motorboat pier art, old rollback and native board/exit.
// Uses the committed public snapshot and never contacts outside services.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.MOTORBOAT_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
async function inspect(page,touch){
 return page.evaluate(async touch=>{
  const THREE=await import('three'),c=window.__city,d=window.__fishWorld.dock,boat=window.__boatWorld.privateDock;
  const pier=c.S.getObjectByName('city-fishing-pier'),motor=c.S.getObjectByName('city-motorboat-pier');
  const round=n=>Number.isFinite(n)?+n.toFixed(6):null,point=p=>[p.x,p.y??0,p.z].map(round),hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;},sort=(a,b)=>a[0]-b[0]||a[1]-b[1]||String(a[2]).localeCompare(String(b[2]));
  const describe=m=>{const g=m.geometry;g.computeBoundingBox();return{name:m.name,pos:point(m.position),rotation:m.rotation.y,triangles:g.index.count/3,bounds:[point(g.boundingBox.min),point(g.boundingBox.max)],attrs:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:hash(g.index.array),material:{type:m.material.type,color:m.material.color.getHex(),vertexColors:m.material.vertexColors,side:m.material.side,roughness:m.material.roughness??null,metalness:m.material.metalness??null},cast:m.castShadow,receive:m.receiveShadow};};
  const dck=o=>({base:point(o.base),dir:point(o.dir),side:point(o.side),yaw:o.yaw,...(o.tip?{tip:point(o.tip)}:{})});
  const decks=window.__decks.map(({base,dir,side,...r})=>({base:point(base),dir:point(dir),side:point(side),...r})).sort((a,b)=>a.base[0]-b.base[0]||a.base[2]-b.base[2]||a.h-b.h);
  const samples=[];for(const dock of [d,boat])for(let z=-3;z<=22;z+=.6)for(const x of [-2.15,-2.1,-1,0,1,2.1,2.15,3]){
   const p=dock.base.clone().addScaledVector(dock.dir,z).addScaledVector(dock.side,x);
   samples.push([window.__deckAt(p.x,p.z,99)??null,c.isCitySurfaceWet(p.x,p.z),round(c.groundAt(p.x,p.z,3))]);
  }
  const modelHeight=new Map(),modelDiagnostics=[];
  for(const l of window.__buildings2.lots||[]){
   const o=c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6);
   if(!o||!Number.isFinite(l.colH)||Math.abs(l.colH-l.s.h)>1e-6||Math.abs(o.h-l.h)>1e-6)throw Error('actual optional building fit/source height mismatch');
   modelHeight.set(o,l.colH);modelDiagnostics.push([l.model,round(l.x),round(l.z),round(l.colH),round(l.h)]);
  }
  const fixed=c.colliders.filter(o=>!o.node).map(o=>[o.x,o.z,o.r,modelHeight.get(o)??o.h].map(round)).sort(sort);
  const tower=c.colliders.filter(o=>o.node).map(o=>{const n=o.node;if(Math.abs(o.r-n.w*1.05)>1e-6||Math.abs(o.h-n.h*.42)>1e-6)throw Error('actual tower collision formula drift');return[round(o.x),round(o.z),n.name,round(n.w0??n.w),round(n.h0??n.h)];}).sort(sort);
  const streets=c.streets.map(o=>[o.type,o.tag||null,o.c?point(o.c):point(o.a),o.c?o.r:point(o.b)]);
  const skate=window.__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
  const rails=window.__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
  const local=(x,y,z)=>boat.base.clone().addScaledVector(boat.dir,z).addScaledVector(boat.side,x).setY(y);
  const views={normal:{camera:point(local(touch?5.6:6.7,5.0,-7.0)),target:point(local(0,1.12,6.5))}};
  for(const {camera,target} of Object.values(views)){
   const polar=Math.atan2(Math.hypot(camera[0]-target[0],camera[2]-target[2]),camera[1]-target[1]);
   if(polar>c.orbit.maxPolarAngle)throw Error('test camera exceeds actual orbit polar limit');
   if(c.colliders.some(o=>o.r>0&&camera[1]<(o.h||0)&&Math.hypot(camera[0]-o.x,camera[2]-o.z)<o.r+.12))throw Error('actual pier viewpoint obstructed');
  }
  const old={attrs:Object.fromEntries(Object.entries(motor.geometry.attributes).map(([k,a])=>[k,{array:Array.from(a.array),size:a.itemSize}])),index:Array.from(motor.geometry.index.array)};
  const boatFleet=window.__boat.boats.map(b=>({id:b.id,x:round(b.m.position.x),z:round(b.m.position.z),h:round(b.h)}));
  return {pier:describe(pier),motor:describe(motor),dock:dck(d),boatDock:dck(boat),shop:point(window.__fishWorld.shopPos),boatFleet,decks,samples,fixed,tower,modelDiagnostics,modelFailures:window.__buildings2.failed,streets,skate,rails,roadAudit:window.__roadAudit,views,old};
 },touch);
}
async function setView(page,view){
 await page.evaluate(({camera,target})=>{const c=window.__city;if(!window.__pierOriginalOrbitMin)window.__pierOriginalOrbitMin=c.orbit.minDistance;c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.fromArray(target);c.C.position.fromArray(camera);c.orbit.update();c.C.updateMatrixWorld(true);
  if(Math.hypot(...c.C.position.toArray().map((v,i)=>v-camera[i]))>.06)throw Error('actual pier camera clamped');},view);
}
async function frozen(page,label,old){
 const r=await page.evaluate(async old=>{
  const THREE=await import('three'),c=window.__city,m=c.S.getObjectByName('city-motorboat-pier'),gl=c.R.getContext(),actual=m.geometry,actualMat=m.material;
  const legacy=new THREE.BufferGeometry();for(const [k,a] of Object.entries(old.attrs))legacy.setAttribute(k,new THREE.Float32BufferAttribute(a.array,a.size));legacy.setIndex(old.index);legacy.computeBoundingSphere();
  const oldMat=new THREE.MeshLambertMaterial({color:0x7a5636});
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,px=new Uint8Array(w*h*4),pts=[];
  m.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);
  for(const x of [-1.8,1.8])for(const y of [-.8,1.4])for(const z of [-2.45,16.05]){
   const v=new THREE.Vector3(x,y,z).applyMatrix4(m.matrixWorld).project(c.C);pts.push({x:(v.x+1)*w/2,y:(v.y+1)*h/2});
  }
  const region={x0:Math.max(0,Math.floor(Math.min(...pts.map(p=>p.x)))-4),x1:Math.min(w,Math.ceil(Math.max(...pts.map(p=>p.x)))+4),y0:Math.max(0,Math.floor(Math.min(...pts.map(p=>p.y)))-4),y1:Math.min(h,Math.ceil(Math.max(...pts.map(p=>p.y)))+4)};
  const physics=()=>JSON.stringify(c.colliders.map(o=>[o.x,o.z,o.r,o.h]));const initial=physics();
  function draw(on,save=false,raw=false){m.geometry=on?actual:legacy;m.material=on?actualMat:oldMat;gl.finish();c.R.info.reset();const t=performance.now();raw?c.R.render(c.S,c.C):c.comp.render();gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.finish();const ms=performance.now()-t;let hash=2166136261;for(const v of px)hash=Math.imul(hash^v,16777619);
   return{hash:hash>>>0,ms,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?Array.from(px):null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};}
  try{
   draw(false);draw(true);const legacyShot=draw(false,true),candidate=draw(true,true),oldAgain=draw(false),newAgain=draw(true),perf=[];
   for(const on of [false,true,true,false,true,false,false,true]){const d=draw(on);perf.push({on,ms:d.ms,draws:d.draws,tris:d.tris});}
   const rawOld=draw(false,true,true),rawNew=draw(true,true,true);
   let changed=0,insideChanged=0,rawChanged=0,rawOutside=0,outside=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,err=Math.abs(legacyShot.pixels[i]-candidate.pixels[i])+Math.abs(legacyShot.pixels[i+1]-candidate.pixels[i+1])+Math.abs(legacyShot.pixels[i+2]-candidate.pixels[i+2]),inside=x>=region.x0&&x<region.x1&&y>=region.y0&&y<region.y1;
    if(err){changed++;if(inside)insideChanged++;else outside++;}
    const rawErr=Math.abs(rawOld.pixels[i]-rawNew.pixels[i])+Math.abs(rawOld.pixels[i+1]-rawNew.pixels[i+1])+Math.abs(rawOld.pixels[i+2]-rawNew.pixels[i+2]);if(rawErr){rawChanged++;if(!inside)rawOutside++;}
   }
   if(physics()!==initial)throw Error('actual frozen swap changed collision');
   for(const a of [legacyShot,candidate,rawOld,rawNew])delete a.pixels;
   return{legacy:legacyShot,candidate,oldAgain,newAgain,region,changed,insideChanged,outside,rawChanged,rawOutside,rawOld,rawNew,perf,w,h};
  }finally{m.geometry=actual;m.material=actualMat;legacy.dispose();oldMat.dispose();}
 },old);
 for(const k of ['legacy','candidate','rawOld','rawNew']){if(shots)writeFileSync(shots+'/'+label+'-frozen-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 assert.equal(r.legacy.hash,r.oldAgain.hash);assert.equal(r.candidate.hash,r.newAgain.hash);assert.notEqual(r.legacy.hash,r.candidate.hash);
 assert.equal(r.rawOutside,0,'raw world outside motorboat pier unchanged');assert.equal(r.outside,0,'compositor outside motorboat pier unchanged');assert.ok(r.insideChanged>=1000&&r.rawChanged>=1000);
 for(const k of ['draws','geo','tex','progs'])assert.equal(r.legacy[k],r.candidate[k],k+' unchanged after both warmed');
 assert.equal(r.candidate.tris-r.legacy.tris,1244);
 const oldMs=median(r.perf.filter(x=>!x.on).map(x=>x.ms)),newMs=median(r.perf.filter(x=>x.on).map(x=>x.ms));
 console.log('frozen actual motorboat pier A/B',label,JSON.stringify({...r,oldMs,newMs}));
 assert.ok(newMs<=oldMs*1.25+20,'bounded synchronized renderer cost');
}
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.MOTORBOAT_DEVICE||v[0]===process.env.MOTORBOAT_DEVICE)){
  let prior=null,old=null,oldMotor=null;
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
    const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
    const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.70'});
    if(!enabled)flags.set('motorboatpier','0');await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__fishWorld&&window.__boatWorld&&window.__cityProps?.ready&&window.__cityProps.partyBarge&&window.__cityProps.chickenWaterfront&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
    const state=await inspect(page,touch);
    assert.equal(state.motor.triangles,enabled?1544:300);assert.equal(state.motor.material.vertexColors,enabled);assert.equal(state.motor.material.color,enabled?0xffffff:0x7a5636);assert.equal(state.motor.material.type,'MeshLambertMaterial');
    if(!enabled){old=state.old;oldMotor=state.motor;}else{assert.deepEqual(state.motor.bounds,oldMotor.bounds,'old dock art bounds exact');assert.deepEqual([state.motor.pos,state.motor.rotation],[oldMotor.pos,oldMotor.rotation]);}
    const {old:raw,motor,modelDiagnostics,modelFailures,...signature}=state;
    if(prior)assert.deepEqual(signature,prior,'public pier, all canonical colliders, dock transforms, occupied fleet, deck registry and sampled ground/wetness, roads/skate same');prior=signature;
    console.log('actual motorboat pier',label,enabled,JSON.stringify({motor,publicPier:state.pier,views:state.views,dock:state.boatDock,boatFleet:state.boatFleet,decks:state.decks.length,samples:state.samples.length,fixed:state.fixed.length,towers:state.tower.length}));
    await setView(page,state.views.normal);await page.waitForFunction(()=>window.__info?.calls>0);
    if(shots)await page.screenshot({path:shots+'/'+label+'-'+(enabled?'default':'rollback')+'.png'});
    if(enabled){
     await frozen(page,label,old);
     await page.evaluate(()=>{const {base,dir}=window.__boatWorld.privateDock,p=base.clone().addScaledVector(dir,2.8);window.__city.orbit.minDistance=window.__pierOriginalOrbitMin;if(!window.__walkTo(p.x,p.z,{x:p.x+dir.x*10,z:p.z+dir.z*10}))throw Error('actual private dock start failed');});
     await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
     const initial=await page.evaluate(()=>window.__city.P.pos.toArray());
     if(touch){const joy=await page.locator('#joy').boundingBox();assert.ok(joy);const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
     }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,initial,{timeout:30000});}finally{await page.keyboard.up('KeyW');}}
     const moved=await page.evaluate(()=>({p:window.__city.P.pos.toArray(),deck:window.__deckAt(window.__city.P.pos.x,window.__city.P.pos.z,3)}));assert.equal(moved.deck,1.2);assert.ok(moved.p[1]>1.05&&moved.p[1]<1.35);
     const board=page.getByRole('button',{name:/Board boat/});await board.waitFor({timeout:15000});if(touch)await board.tap();else await board.click();await page.waitForFunction(()=>window.__boat.active===true);
     const exit=page.getByRole('button',{name:/Exit boat/});await exit.waitFor();if(touch)await exit.tap();else await exit.click();await page.waitForFunction(()=>!window.__boat.active);
     const final=await page.evaluate(()=>({p:window.__city.P.pos.toArray(),deck:window.__deckAt(window.__city.P.pos.x,window.__city.P.pos.z,3)}));assert.equal(final.deck,1.2);console.log('native private motorboat pier walk, board, exit',label,JSON.stringify({initial,moved,final}));
    }
    assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
