// Native WebGL A/B for the one existing Market Boulevard gateway. The city
// runs from local checked-in snapshots; Circle fixture is deliberately offline.
// Optional GATEWAY_MEMES_SNAPSHOT pins an independently observed public read
// to prove the same artwork against a representative real 150-token scene.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8596').origin;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.GATEWAY_SHOTS||'gateway-output';mkdirSync(out,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
// No real financial data invented. This labelled deterministic local-only
// synthetic scene is the existing geometry-test pattern, never client data.
let rank=0;const tokens=Array.from({length:150},(_,i)=>{const q=i<60?(i%5===4?'degens':'kings'):i<125?'grinders':'watchline';return {key:'fixture-'+i,name:'FIXTURE '+i,label:'FIXTURE '+i,q,ms:100-i*.5,hh:60,mom:50,alpha:90-i*.4,rank:q==='watchline'?null:++rank,mcap:1e4*(151-i),tvl:100*(151-i),holders:100,flags:[],pro24h:0,pro7d:0,top10:null,lp_burned:null};});
const synthetic={ok:true,enabled:true,tokens,counts:{},source:'synthetic geometry fixture (local native test only)'};
const circle=process.env.GATEWAY_MEMES_SNAPSHOT?JSON.parse(readFileSync(process.env.GATEWAY_MEMES_SNAPSHOT)):synthetic;
assert.ok(circle.enabled&&circle.tokens?.length===150);
const fixture=process.env.GATEWAY_MEMES_SNAPSHOT?'pinned public read, offline replay':'synthetic local-only fixture';
const med=a=>[...a].sort((a,b)=>a-b)[a.length>>1];
async function inspect(page,touch){return page.evaluate(async touch=>{
 const T=await import('three'),c=__city,b=__boulevard,arch=b.grp?.getObjectByName('circle-of-memes-arch');if(!arch||arch.children.length!==2)throw Error('actual Market Boulevard missing '+JSON.stringify({plan:b.plan,error:b.error,why:b.why}));
 const frame=arch.getObjectByName('market-gateway-frame'),sign=arch.getObjectByName('market-gateway-sign');if(!frame?.isMesh||!sign?.isMesh)throw Error('missing actual gateway render objects');arch.updateWorldMatrix(true,true);
 const loc=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(arch.matrixWorld),inv=arch.matrixWorld.clone().invert(),arr=p=>p.toArray(),pos=o=>[...o.position.toArray(),...o.rotation.toArray().slice(0,3)],hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;};
 const geo=g=>({triangles:(g.index?.count??g.attributes.position.count)/3,bounds:(g.computeBoundingBox(),[g.boundingBox.min.toArray(),g.boundingBox.max.toArray()]),attributes:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,[a.count,hash(a.array)]])),index:g.index?hash(g.index.array):null});
 const mat=m=>({type:m.type,roughness:m.roughness??null,metalness:m.metalness??null,vertexColors:m.vertexColors,transparent:m.transparent,opacity:m.opacity,side:m.side,depthWrite:m.depthWrite,env:m.envMapIntensity??null,grade:m.userData?.pocketCourtGrade?.value??null,emissive:m.emissive?.getHex()??null,map:!!m.map});
 const describe=m=>({name:m.name,count:m.count??1,matrix:m.instanceMatrix?hash(m.instanceMatrix.array):pos(m),geometry:geo(m.geometry),material:mat(m.material),cast:m.castShadow,receive:m.receiveShadow});
 const sib=b.grp.children.filter(o=>o!==arch).map(describe),fixed=b.colliders.map(o=>[o.x,o.z,o.r,o.h]),piers=fixed.filter(o=>o[2]===.7&&o[3]===10.2).map(o=>loc(0,0,0).set(o[0],0,o[1]).applyMatrix4(inv).toArray());
 if(piers.length!==3)throw Error('actual 3 piers missing');
 const sample=(side,z)=>{const p=loc(side*7.8,0,z);return {p:arr(p),dry:!c.isCitySurfaceWet(p.x,p.z),h:c.groundAt(p.x,p.z,3),road:__onRoad(p.x,p.z),clear:!c.colliders.some(o=>o.r>0&&Math.hypot(o.x-p.x,o.z-p.z)<o.r+.65)};};
 const choices=[-1,1].map(side=>({side,points:Array.from({length:49},(_,i)=>sample(side,6-i*.25))}));
 const path=choices.find(o=>o.points.every(p=>p.dry&&Math.abs(p.h)<.15&&p.clear));if(!path)throw Error('no actual clear gateway sidewalk');
 const start=path.points[0].p,end=path.points.at(-1).p,route={side:path.side,start,end,points:path.points};
 const views={normal:{camera:arr(loc(touch?0:4,touch?10:9,touch?43:29)),target:arr(loc(0,6,0))},detail:{camera:arr(loc(path.side*7,4.4,9)),target:arr(loc(path.side*9.2,3.3,0))}};
 // Actual geometry against true authored boulevard planner and all three
 // collider placements, road/graph, tree/lamp instances and sibling meshes.
 const graph=b.graph(1000),story={plan:b.plan,ring:b.ring,roads:b.roads(),graph,colliders:fixed,piers,signatureRoads:c.streets.map(s=>s.type==='ring'?[s.type,s.c.x,s.c.z,s.r]:[s.type,s.a.x,s.a.z,s.b.x,s.b.z]),archPose:pos(arch),route,siblings:sib,signGeo:geo(sign.geometry),signMat:mat(sign.material)};
 const oldGeo={attrs:Object.fromEntries(Object.entries(frame.geometry.attributes).map(([k,a])=>[k,{array:Array.from(a.array),size:a.itemSize}])),index:frame.geometry.index?Array.from(frame.geometry.index.array):null};
 return {story,views,frame:describe(frame),sign:describe(sign),oldGeo,texture:sign.material.map.image.toDataURL()};
 },touch);}
async function setView(page,view){await page.evaluate(({camera,target})=>{const c=__city;c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.fromArray(target);c.C.position.fromArray(camera);c.orbit.update();c.C.updateMatrixWorld(true);if(Math.hypot(...c.C.position.toArray().map((v,i)=>v-camera[i]))>.12)throw Error('native camera clamped');},view);await page.waitForFunction(()=>__boulevard.grp.visible&&__boulevard.grp.getObjectByName('circle-of-memes-arch').visible,null,{timeout:30000});}
async function frozen(page,legacy,label,perfEnabled){
 const r=await page.evaluate(async({legacy,perfEnabled})=>{
  const T=await import('three'),c=__city,a=__boulevard.grp.getObjectByName('circle-of-memes-arch'),f=a.getObjectByName('market-gateway-frame'),s=a.getObjectByName('market-gateway-sign'),candidate=f.geometry,material=f.material,map=s.material.map;
  const g=new T.BufferGeometry();for(const [k,v] of Object.entries(legacy.oldGeo.attrs))g.setAttribute(k,new T.Float32BufferAttribute(v.array,v.size));if(legacy.oldGeo.index)g.setIndex(legacy.oldGeo.index);g.computeBoundingSphere();
  const m=new T.MeshStandardMaterial({color:0x737a88,roughness:.5,metalness:.35});const image=new Image();image.src=legacy.texture;await image.decode();const tex=new T.Texture(image);tex.needsUpdate=true;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  const gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,points=[];a.updateWorldMatrix(true,true);c.C.updateMatrixWorld(true);
  for(const x of [-9.8,9.8])for(const y of [0,13.2])for(const z of [-.53,.53]){const p=new T.Vector3(x,y,z).applyMatrix4(a.matrixWorld).project(c.C);points.push([(p.x+1)*w/2,(p.y+1)*h/2]);}
  const roi={x0:Math.max(0,Math.floor(Math.min(...points.map(p=>p[0])))-3),x1:Math.min(w,Math.ceil(Math.max(...points.map(p=>p[0])))+3),y0:Math.max(0,Math.floor(Math.min(...points.map(p=>p[1])))-3),y1:Math.min(h,Math.ceil(Math.max(...points.map(p=>p[1])))+3)};
  const select=on=>{f.geometry=on?candidate:g;f.material=on?material:m;s.material.map=on?map:tex;};
  const hash=b=>{let h=2166136261;for(const x of b)h=Math.imul(h^x,16777619);return h>>>0;};
  const previous=c.R.getRenderTarget(),rt=new T.WebGLRenderTarget(w,h,{format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true});
  const cmp=(a,b)=>{let changed=0,outside=0,max=0,outsideMax=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,d=Math.max(...[0,1,2].map(k=>Math.abs(a[i+k]-b[i+k])));if(d>0){changed++;max=Math.max(max,d);if(x<roi.x0||x>=roi.x1||y<roi.y0||y>=roi.y1){outside++;outsideMax=Math.max(outsideMax,d);}}}return{changed,outside,max,outsideMax};};
  const draw=(on,save=false)=>{select(on);gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();return{hash:hash(pixels),ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};};
  const raw=on=>{select(on);c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const pixels=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(rt,0,0,w,h,pixels);c.R.setRenderTarget(previous);return pixels;};
  const signature=()=>JSON.stringify({pose:c.C.position.toArray(),target:c.orbit.target.toArray(),colliders:__boulevard.colliders.map(o=>[o.x,o.z,o.r,o.h])}),original=signature();
  try{draw(false);draw(true);const before=draw(false,true),after=draw(true,true),oldAgain=draw(false),newAgain=draw(true),perf=[];if(perfEnabled)for(const on of [false,true,true,false,false,true])perf.push({on,...draw(on)});
   const final=cmp(before.pixels,after.pixels);delete before.pixels;delete after.pixels;const x=raw(false),y=raw(true),z=raw(false);if(hash(x)!==hash(z))throw Error('raw A/B unstable');if(signature()!==original)throw Error('camera/collision mutated');return{before,after,oldAgain,newAgain,perf,final,raw:cmp(x,y),roi,w,h,day:c.U.day.value,storm:c.U.storm.value,wet:c.U.wet.value};
  }finally{select(true);c.R.setRenderTarget(previous);rt.dispose();g.dispose();m.dispose();tex.dispose();c.comp.render();}
 },{legacy,perfEnabled});
 for(const k of ['before','after']){writeFileSync(`${out}/${label}-${k}.png`,Buffer.from(r[k].png,'base64'));delete r[k].png;}
 assert.equal(r.before.hash,r.oldAgain.hash,'same legacy frame stable');assert.equal(r.after.hash,r.newAgain.hash,'same candidate frame stable');assert.notEqual(r.before.hash,r.after.hash);assert.ok(r.raw.changed>=100,'real visible frame difference');assert.equal(r.raw.outside,0,'raw off-target pixels untouched');
 for(const k of ['draws','geo','tex','progs'])assert.equal(r.before[k],r.after[k],k+' warmed unchanged');assert.ok(r.after.tris-r.before.tris>=0&&r.after.tris-r.before.tris<=960);
 if(perfEnabled){assert.ok((r.roi.x1-r.roi.x0)*(r.roi.y1-r.roi.y0)<r.w*r.h*.95,'actual non-gateway screen region tested');const oldMs=med(r.perf.filter(p=>!p.on).map(p=>p.ms)),newMs=med(r.perf.filter(p=>p.on).map(p=>p.ms));assert.ok(newMs<=oldMs*1.25+20,'bounded native warmed software cost');Object.assign(r,{oldMs,newMs});}
 writeFileSync(`${out}/${label}-metrics.json`,JSON.stringify(r,null,2));console.log(label,'actual frozen A/B',JSON.stringify(r));return r;
}
for(const [device,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.GATEWAY_DEVICE||process.env.GATEWAY_DEVICE===v[0])){
 let legacy;
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox','--disable-dev-shm-usage']});
 try{for(const enabled of [false,true]){const label=device+'-'+(enabled?'candidate':'rollback');const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});const page=await ctx.newPage(),errors=[],writes=[];
  try{await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push([req.method(),u.pathname]);return r.abort();}if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname==='/api/memes-circle')return r.fulfill({status:200,json:circle});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
   const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85'});if(!enabled)flags.set('marketgateway','0');
   const wait=(fn,arg=null,t=90000)=>page.waitForFunction(fn,arg,{timeout:t,polling:100});await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded',timeout:120000});
   await wait(()=>window.__ready&&window.__boulevard?.ready&&window.__cityLife?.ready&&window.__cityProps?.ready&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,180000);
   const a=await inspect(page,touch);assert.equal(a.sign.geometry.triangles,4);assert.equal(a.story.piers.length,3);assert.equal(a.story.colliders.filter(o=>o[2]===.7&&o[3]===10.2).length,3);
   if(!enabled){legacy=a;assert.equal(a.frame.geometry.triangles,48);}else{assert.deepEqual(a.story,legacy.story,'actual same road/graph/piers, other meshes and native route');assert.ok(a.frame.geometry.bounds.flat().every((v,i)=>Math.abs(v-legacy.frame.geometry.bounds.flat()[i])<1e-5),'exact original frame envelope within float32');assert.ok(a.frame.geometry.triangles>48&&a.frame.geometry.triangles<=960);assert.ok(a.frame.material.vertexColors);assert.equal(a.frame.material.emissive,0);assert.equal(a.frame.material.grade,null);assert.equal(a.frame.material.map,false);}
   writeFileSync(`${out}/${label}-signature.json`,JSON.stringify({fixture,frame:a.frame,sign:a.sign,story:a.story,views:a.views},null,2));
   const day=async d=>{await page.evaluate(d=>{document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value=String(d);e.dispatchEvent(new Event('input',{bubbles:true}));},d);await wait(d=>Math.abs(__city.U.day.value-d)<.001,d,30000);};
   const snap=async n=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.screenshot({path:`${out}/${label}-${n}.png`});};
   await day(.85);await setView(page,a.views.normal);await snap('normal');if(enabled)await frozen(page,legacy,label+'-day',true);
   await setView(page,a.views.detail);await snap('detail');if(enabled)await frozen(page,legacy,label+'-detail',false);
   if(enabled){await setView(page,a.views.normal);await day(.04);await snap('night');await frozen(page,legacy,label+'-night',false);await day(.85);await page.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});await wait(()=>__city.U.storm.value>=.30&&__city.U.wet.value>=.85,null,120000);await snap('rain');await frozen(page,legacy,label+'-rain',false);}
   // Stage using the existing public walk-to entry. From there, actual
   // pointer/touch or keyboard movement crosses the entire gateway sidewalk.
   const {start,end}=a.story.route;assert.ok(await page.evaluate(({start,end})=>__walkTo(start[0],start[2],{x:end[0],z:end[2]}),{start,end}));await wait(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.());
   const origin=await page.evaluate(()=>__city.P.pos.toArray());await snap('walk-start');
   const reached=({origin,end})=>{const p=__city.P.pos,dx=end[0]-origin[0],dz=end[2]-origin[2],L=Math.hypot(dx,dz);return ((p.x-origin[0])*dx+(p.z-origin[2])*dz)/L>=L-.6&&Math.abs((p.x-origin[0])*dz-(p.z-origin[2])*dx)/L<.45&&__city.P.onGround&&!__city.isCitySurfaceWet(p.x,p.z);};
   async function hold(predicate,arg){if(touch){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-30}]});await wait(predicate,arg,90000);}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await page.keyboard.down('KeyW');try{await wait(predicate,arg,90000);}finally{await page.keyboard.up('KeyW');}}}
   await hold(reached,{origin,end});
   const final=await page.evaluate(()=>__city.P.pos.toArray());assert.ok(Math.abs(final[1])<.2);await snap('walk-arrival');
   // Then deliberately approach the actual outer pier from a short, clear
   // sidewalk staging point. Existing collide() uses r+.38 for the avatar.
   const pier=await page.evaluate(async side=>{const T=await import('three'),arch=__boulevard.grp.getObjectByName('circle-of-memes-arch'),p=(z)=>new T.Vector3(side*9.2,0,z).applyMatrix4(arch.matrixWorld).toArray(),origin=p(3.8),center=p(0),target=p(-1),clear=!__city.colliders.some(o=>o.r>0&&Math.hypot(o.x-origin[0],o.z-origin[2])<o.r+.65);if(!clear)throw Error('unclear actual approach stage');return {center,origin,target};},a.story.route.side);
   assert.ok(await page.evaluate(p=>__walkTo(p.origin[0],p.origin[2],{x:p.target[0],z:p.target[2]}),pier));await wait(()=>__city.P.onGround);
   await hold(p=>{const a=__city.P.pos;return Math.hypot(a.x-p.center[0],a.z-p.center[2])<=1.09&&a.y<.2;},pier);
   const contact=await page.evaluate(p=>{const a=__city.P.pos;return {p:a.toArray(),distance:Math.hypot(a.x-p.center[0],a.z-p.center[2]),ground:a.y};},pier);assert.ok(Math.abs(contact.distance-1.08)<.035&&Math.abs(contact.ground)<.2,'actual unchanged pier collider contact');await snap('pier-contact');
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log('PASS',label,fixture,'native 12m gateway sidewalk and pier contact',JSON.stringify({origin,final,target:end,contact,triangles:a.frame.geometry.triangles,draws:2,piers:a.story.piers,errors,writes}));
  }finally{await ctx.close();}}
 }finally{await browser.close();}
}
