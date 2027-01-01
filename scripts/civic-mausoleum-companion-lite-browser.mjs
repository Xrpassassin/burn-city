// Actual public XRPL city, exact IMM and XRPyro identity and native inspect.
// Cold original/preview contexts use the same token fixtures, camera and time.
// No mocked gameplay or deposited assets. One active WebGL context at a time;
// same-frame visible/hidden hero ABBA readbacks per cold context, software only.
// BURN stays at its ordinary default in every phase. The two companions
// adopt their tested art by default; explicit rollback and original full trim
// still compare against the real unflagged low/default selection.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.COMPANION_LITE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium',false],['phone',390,844,true,'low',true]];
const configs=devices.filter(v=>!process.env.COMPANION_LITE_DEVICE||process.env.COMPANION_LITE_DEVICE.split(',').includes(v[0]));
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} != ${y}`);
async function boot(config,flags={}){
 const [name,w,h,mobile,q,byte]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[],assetRequests=[];p.on('request',r=>{if(r.url().includes('/assets/mausoleum/'))assetRequests.push(new URL(r.url()).pathname)});p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',imgmausoleum:'0',raccmausoleum:'0',fusemausoleum:'0',kyc3mausoleum:'0',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
 const url=base+'/?'+params;
 const ready=()=>p.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 await p.goto(url,{waitUntil:'domcontentloaded',timeout:180000});await ready();
 return {p,ctx,faults,ready,url,assetRequests};
}
async function dayAt(p,d,expected){
 await p.evaluate(d=>document.getElementById('tod').value=d,d);
 await p.waitForFunction(({d,expected})=>{const c=window.__city,b=c.bloom;return c.U.day.value===d&&Math.abs(b.threshold-expected)<1e-7&&Math.abs(b.highPassUniforms.luminosityThreshold.value-expected)<1e-7&&c.U.storm.value===0},{d,expected},{timeout:30000});
}

function worldSig(){const c=window.__city,point=p=>p.toArray();const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};const geo=o=>o?.geometry?[hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null,o.geometry.index?.count??o.geometry.attributes.position.count]:null;const n=c.N.BURN;
 const nodes=c.E.nodes.map(o=>[o.name,o.key,o.w,o.h,o.top,o.tier,o.grade,o.pencil,o.lockedShare,o.price_xrp,o.mc,o.tvl,o.vol24h,o.col.getHex(),point(o.pos),o.seg0,geo(o.hit),point(o.hit.position),c.pick.includes(o.hit)&&o.hit.userData.node===o]);const otherHero=c.E.nodes.filter(o=>!['IMM','XRPyro'].includes(o.name)).map(o=>[o.name,o.group?.children.filter(m=>m.userData.hero&&m.geometry).map(m=>[m.type,geo(m),m.material?.type,m.material?.color?.getHex(),m.material?.uniforms?.c?.value?.getHex(),point(m.position),point(m.scale)]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);const bridges=c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,b.act,b.actCol.getHex(),geo(b.solid),geo(b.core),b.solid.material.color.getHex(),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]);const masks=[];for(const t of [c.N.BURN,c.N.IMM,c.N.XRPyro])for(let i=0;i<16;i++)for(const r of [t.w*.8,t.w*1.1,t.w*1.85,t.distR]){const x=t.pos.x+Math.cos(i*Math.PI/8)*r,z=t.pos.z+Math.sin(i*Math.PI/8)*r;masks.push([c.groundAt(x,z,0),window.__onRoad(x,z),c.isCitySurfaceWet(x,z)]);}const gold=c.S.getObjectByName('AMM verified permanent LP gold core'),goldCore=gold?Object.fromEntries(Object.entries(gold.geometry.attributes).map(([k,a])=>[k,hash(a.array)])):null,goldShares=gold?[...new Set(gold.geometry.attributes.gShare.array)]:[];
 const fire=c.E.nodes.filter(o=>o.th.fire).map(o=>{const get=name=>o.group.getObjectByName('District fire '+name),plume=get('plume'),embers=get('embers'),light=get('light'),shell=get('sheath');const particle=m=>[m.geometry.attributes.position.count,point(m.position),m.material.size,m.material.color.getHex(),m.material.blending,m.material.opacity];return [o.name,o.th.fire,particle(plume),particle(embers),[point(light.position),light.color.getHex(),light.distance,light.decay],shell?[geo(shell),point(shell.position),shell.material.uniforms.fireOpacity.value]:null];});return {nodes,otherHero,bridges,goldCore,goldShares,fire,masks,colliders:c.colliders.map(q=>[q.x,q.z,q.r,q.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),streets:c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]),passes:c.comp.passes.map(p=>p.constructor.name),tier:c.TIER,precision:c.RT_BYTE,bloom:[c.bloom.enabled,c.bloom.radius,c.bloom.strength,c.bloom.threshold],ground:c.S.children.filter(o=>o.material?.uniforms?.zones).map(geo)};}
async function artState(p,token){return p.evaluate(token=>{const c=window.__city,n=c.N[token],m=n.mausoleumMat,body=m?n.group.children.filter(o=>o.material===m):[],columns=m?n.group.children.find(o=>o.material?.emissiveMap===(token==='IMM'?m.uniforms.whiteStone.value:m.uniforms.darkStone.value)&&o.userData.batched===n.seg0.sides):null;let cr=0,cy=[Infinity,-Infinity];if(columns){const q=columns.geometry.attributes.position;for(let i=0;i<q.count;i++){cr=Math.max(cr,Math.hypot(q.getX(i),q.getZ(i)));cy[0]=Math.min(cy[0],q.getY(i));cy[1]=Math.max(cy[1],q.getY(i));}}const tex=m?[m.uniforms.whiteStone.value,m.uniforms.darkStone.value,m.uniforms.plaque.value].map(t=>[t.image?.width,t.image?.height]):null;const count=o=>o.group.children.filter(x=>x.userData.hero&&x.geometry).reduce((v,x)=>v+(x.geometry.index?.count??x.geometry.attributes.position.count)/(x.isLineSegments?2:3),0);const burn=c.N.BURN.mausoleumMat,ionic=token==='IMM';
 const shared=!!m&&!!burn&&m.uniforms.whiteStone.value===burn.uniforms.whiteStone.value&&m.uniforms.darkStone.value===burn.uniforms.darkStone.value&&m.uniforms.plaque.value!==burn.uniforms.plaque.value;
 const tone=!!m&&n.group.children.some(o=>o.material?.emissiveMap===(ionic?m.uniforms.whiteStone.value:m.uniforms.darkStone.value)&&o.material.emissiveIntensity>0&&(ionic?o.material.emissive.b>o.material.emissive.r:o.material.emissive.r>o.material.emissive.b));
 const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
 const geometrySig=n.group.children.filter(o=>o.userData.hero&&o.geometry).map(o=>[o.type,hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null,o.material?.type,o.material?.color?.getHex(),o.position.toArray(),o.scale.toArray()]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const trim=n.group.children.filter(o=>o.userData.hero&&o.material&&m&&(o.material.map===m.uniforms.whiteStone.value||o.material.map===m.uniforms.darkStone.value)&&(o.material.isMeshStandardMaterial||o.material.isMeshLambertMaterial)).map(o=>({type:o.material.type,color:o.material.color.getHex(),map:o.material.map===m?.uniforms.whiteStone.value?'white':o.material.map===m?.uniforms.darkStone.value?'dark':'other',count:(o.geometry.index?.count??o.geometry.attributes.position.count)/3,body:o.userData.batched||0})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 return {trim,shared,tone,accent:m?.uniforms.accent.value.getHexString()??null,geometrySig,enabled:!!m,body:body.length,columns:columns?.userData.batched||0,colRadius:cr,colY:cy,collision:[n.coll.r,n.coll.h],textures:tex,heroTriangles:count(n),otherArt:c.E.nodes.filter(o=>o!==n&&o.mausoleumMat).map(o=>o.name).sort(),style:m?.defines,front:m?.uniforms.entranceDir.value.toArray(),pedimentBatch:m?n.group.children.some(o=>o.userData.batched===5&&o.material?.map===m.uniforms.whiteStone.value):false,bodyMaterials:body.map(o=>o.material===m),facets:m?.uniforms.facets.value,sign:m?.uniforms.plaque.value.image?.width,bodyBounds:[n.w,n.h,n.top],col:n.col.getHex(),name:n.name};},token);}
async function view(p,{token,name,day,save=false,perf=0,phaseCheck=false}){await p.bringToFront();await dayAt(p,day,cityBloomThreshold(day));return p.evaluate(({token,name,save,perf,phaseCheck})=>{const c=window.__city,n=c.N[token],oldRatio=c.R.getPixelRatio(),oldComposerRatio=c.comp._pixelRatio,gl=c.R.getContext(),oldBuffer=[gl.drawingBufferWidth,gl.drawingBufferHeight],match=name==='facade',fixedRatio=1,changeMatched=match&&(oldRatio!==fixedRatio||oldComposerRatio!==fixedRatio);
 // In the genuine cold city contexts the emergency low-FPS fallback may
 // independently reduce render resolution. The facade comparison is a
 // same-camera, same-size optical readback, not a test of adaptive quality.
 // Pin only its synchronous draws to the requested 1× device buffer and
 // restore the live renderer/composer ratio before movement/perf testing.
 if(changeMatched){c.R.setPixelRatio(fixedRatio);c.comp.setPixelRatio(fixedRatio);}
 try{
 const g=c.R.getContext(),canvas=c.R.domElement,w=g.drawingBufferWidth,h=g.drawingBufferHeight;const step=Math.PI*2/n.seg0.sides,offset=n.seg0.sides===4?Math.PI/4:0,bearing=Math.atan2(-n.pos.x,-n.pos.z),faceIndex=Math.round((bearing-offset)/step-.5),face=(faceIndex+.5)*step+offset,dx=Math.sin(face),dz=Math.cos(face);let cam,tgt;if(name==='near'){cam=[n.pos.x+dx*n.w*2.08,3.3,n.pos.z+dz*n.w*2.08];tgt=[n.pos.x,4.9,n.pos.z];}else if(name==='facade'){const range=n.w*(h>w?3.2:2.5);cam=[n.pos.x+dx*range,3.4,n.pos.z+dz*range];tgt=[n.pos.x,5.4,n.pos.z];}else if(name==='mid'){cam=[n.pos.x+dx*n.w*5.9,n.h*.27,n.pos.z+dz*n.w*5.9];tgt=[n.pos.x,n.h*.30,n.pos.z];}else{cam=[n.pos.x+dx*n.w*15,n.h*.78,n.pos.z+dz*n.w*15];tgt=[n.pos.x,n.top*.52,n.pos.z];}c.orbit.target.set(...tgt);c.C.position.set(...cam);c.orbit.autoRotate=false;c.orbit.update();c.C.updateMatrixWorld(true);const stats=[],hiddenStats=[];function read(full){g.finish();c.R.info.reset();const t=performance.now();c.comp.render();const pixels=new Uint8Array(full?w*h*4:4);g.readPixels(0,0,full?w:1,full?h:1,g.RGBA,g.UNSIGNED_BYTE,pixels);g.finish();return {ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,pixels};}const a=read(true),image=save?canvas.toDataURL('image/jpeg',.87).split(',')[1]:null;const hero=n.group.children.filter(o=>o.userData.hero),oldVisible=hero.map(o=>o.visible);let hidden;try{hero.forEach(o=>o.visible=false);hidden=read(false);}finally{hero.forEach((o,i)=>o.visible=oldVisible[i]);}let hash=2166136261;for(const x of a.pixels)hash=Math.imul(hash^x,16777619);let sum=0,sq=0,k=0;for(let y=Math.floor(h*.16);y<h*.87;y+=2)for(let x=Math.floor(w*.20);x<w*.80;x+=2){const i=4*(y*w+x),v=.213*a.pixels[i]+.715*a.pixels[i+1]+.072*a.pixels[i+2];sum+=v;sq+=v*v;k++;}const faceCorners=[];for(const u of [-n.w*.27,n.w*.27])for(const y of [.9,Math.min(9.0,n.seg0.sh*.70)]){const radius=(n.seg0.cw+(n.seg0.top-n.seg0.cw)*y/n.seg0.sh)*Math.cos(Math.PI/n.seg0.sides)+.01;const q=n.group.localToWorld(n.pos.clone().set(u*dz+dx*radius,y,-u*dx+dz*radius)).project(c.C);faceCorners.push([(q.x*.5+.5)*w,(q.y*.5+.5)*h]);}
 const box=[Math.max(0,Math.floor(Math.min(...faceCorners.map(p=>p[0])))),Math.max(0,Math.floor(Math.min(...faceCorners.map(p=>p[1])))),Math.min(w-1,Math.ceil(Math.max(...faceCorners.map(p=>p[0])))),Math.min(h-1,Math.ceil(Math.max(...faceCorners.map(p=>p[1]))))];let rn=0,rsum=0,rhash=2166136261;
 for(let y=box[1];y<=box[3];y+=2)for(let x=box[0];x<=box[2];x+=2){const i=4*(y*w+x);for(let j=0;j<3;j++)rhash=Math.imul(rhash^a.pixels[i+j],16777619);rsum+=.213*a.pixels[i]+.715*a.pixels[i+1]+.072*a.pixels[i+2];rn++;}
 const facade={box,n:rn,mean:rsum/Math.max(1,rn),hash:rhash>>>0};
 // Keep the native live read above. At the matched low-quality night view,
 // sample the same framebuffer across deliberately different fire phases,
 // with no changes to geometry, weather or camera. Restore the live clock.
 const phaseLuminance=[];
 if(phaseCheck){const oldT=c.U.t.value;try{
  for(const t of [0,.22,.28,.34,3,4]){
   c.U.t.value=t;const r=read(true);let sum=0,sq=0,n=0;
   for(let y=box[1];y<=box[3];y+=2)for(let x=box[0];x<=box[2];x+=2){const i=4*(y*w+x);const v=.213*r.pixels[i]+.715*r.pixels[i+1]+.072*r.pixels[i+2];sum+=v;sq+=v*v;n++;}
   phaseLuminance.push({t,mean:sum/n,contrast:Math.sqrt(Math.max(0,sq/n-(sum/n)**2)),draws:r.draws,tris:r.tris});
  }
 }finally{c.U.t.value=oldT;}}
 if(perf){try{for(const visible of [true,false,false,true,false,true,true,false]){hero.forEach((o,i)=>o.visible=visible&&oldVisible[i]);read(false);for(let i=0;i<2;i++){const r=read(false);delete r.pixels;(visible?stats:hiddenStats).push(r);}}}finally{hero.forEach((o,i)=>o.visible=oldVisible[i]);}}return {hash:hash>>>0,mean:sum/k,contrast:Math.sqrt(Math.max(0,sq/k-(sum/k)**2)),draws:a.draws,tris:a.tris,heroDraws:a.draws-hidden.draws,heroTris:a.tris-hidden.tris,withoutHero:[hidden.draws,hidden.tris],camera:c.C.position.toArray(),target:c.orbit.target.toArray(),day:c.U.day.value,threshold:c.bloom.threshold,precision:c.RT_BYTE,framebuffer:[w,h],priorFramebuffer:oldBuffer,priorRatio:oldRatio,measurementRatio:c.R.getPixelRatio(),facade,phaseLuminance,stats,hiddenStats,image};}finally{if(changeMatched){c.R.setPixelRatio(oldRatio);c.comp.setPixelRatio(oldComposerRatio);}if(c.R.getPixelRatio()!==oldRatio||c.comp._pixelRatio!==oldComposerRatio||gl.drawingBufferWidth!==oldBuffer[0]||gl.drawingBufferHeight!==oldBuffer[1])throw Error("native render ratio/buffer was not restored");}},{token,name,save,perf,phaseCheck});}
async function inspect(p,ctx,mobile,w,h,token,shot=null){await p.bringToFront();const start=await p.evaluate(token=>{const c=window.__city,n=c.N[token],step=Math.PI*2/n.seg0.sides,offset=n.seg0.sides===4?Math.PI/4:0,bearing=Math.atan2(-n.pos.x,-n.pos.z),faceIndex=Math.round((bearing-offset)/step-.5),face=(faceIndex+.5)*step+offset,dx=Math.sin(face),dz=Math.cos(face),r=n.w*1.85,x=n.pos.x+dx*r,z=n.pos.z+dz*r;const ok=Array.from({length:8},(_,i)=>({x:x-dx*i*.5,z:z-dz*i*.5})).every(p=>!c.isCitySurfaceWet(p.x,p.z)&&!c.colliders.some(q=>q.h>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.8));if(!ok||!window.__walkTo(x,z,n.pos))throw Error('native companion approach not clear '+token);return c.P.pos.toArray();},token);await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());const near=({a,t})=>{const c=window.__city,n=c.N[t],p=c.P.pos;return Math.hypot(p.x-a[0],p.z-a[2])>2.2&&Math.hypot(p.x-n.pos.x,p.z-n.pos.z)>n.coll.r+.3&&c.P.near?.label==='Inspect '+t+' tower';};if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.x+joy.width<=w&&joy.y>=0&&joy.y+joy.height<=h);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(near,{a:start,t:token},{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await p.waitForFunction(near,{a:start,t:token},{timeout:30000});}finally{await p.keyboard.up('KeyW');}}await p.waitForFunction(t=>window.__city.P.near?.label==='Inspect '+t+' tower',token);const pos=await p.evaluate(()=>window.__city.P.pos.toArray());if(shot)await p.screenshot({path:shot+'-approach.png'});if(mobile){assert.ok(await p.locator('#tUse').isVisible());await p.locator('#tUse').tap();}else await p.keyboard.press('KeyE');await p.waitForFunction(t=>{const e=document.getElementById('info');return getComputedStyle(e).display==='block'&&e.innerText.includes(t)&&/TVL/i.test(e.innerText)&&!window.__burnTowerOpen;},token,{timeout:30000});const label=await p.locator('#info').innerText();assert.ok(label.includes(token));if(shot)await p.screenshot({path:shot+'-inspect.png'});await p.locator('#info .x').click();await p.waitForFunction(()=>getComputedStyle(document.getElementById('info')).display==='none');const exit=await p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(exit[0]-pos[0],exit[2]-pos[2])<.6,'existing inspector returns to same exterior');return {start,pos,exit};}

const tokens=['IMM','XRPyro'];
const marbleAssets=['/assets/mausoleum/marble003-color.webp','/assets/mausoleum/marble006-color.webp'];
const scopeFlags={legacy:{immmausoleum:'0',pyromausoleum:'0'},full:{immmausoleum:'1',pyromausoleum:'1',companionlite:'0'},lite:{}};
const medReal=a=>{const b=[...a].sort((x,y)=>x-y),i=b.length>>1;return (b.length%2)?b[i]:(b[i-1]+b[i])/2;};
const medianStats=r=>({visible:medReal(r.stats.map(s=>s.ms)),hidden:medReal(r.hiddenStats.map(s=>s.ms)),visibleSamples:r.stats,hiddenSamples:r.hiddenStats});
try{
 for(const config of configs){
  const [name,w,h,mobile]=config,states=new Map(),views=new Map(),data=[];
  // Cold contexts in alternate order with both unchanged companions and BURN
  // rendered, then a second opposite-order phone repeat on the exact camera.
  const modes=mobile?['legacy','full','lite','lite','full']:['full','lite'];
  for(let i=0;i<modes.length;i++){
   const mode=modes[i],repeat=mobile&&i>=3,{p,ctx,faults,assetRequests}=await boot(config,scopeFlags[mode]);
   try{
    const state=await p.evaluate(worldSig),art=Object.fromEntries(await Promise.all(tokens.map(async t=>[t,await artState(p,t)]))),first=!states.has(mode);
    const admission=await p.evaluate(()=>window.__city.E.nodes.filter(n=>n.mausoleumMat).map(n=>n.name).sort());
    assert.deepEqual(admission,mode==='legacy'?['BURN']:['BURN','IMM','XRPyro']);
    assert.deepEqual([...assetRequests].sort(),marbleAssets);
    assert.ok(state.fire.some(f=>f[0]==='BURN')&&state.fire.some(f=>f[0]==='XRPyro'));assert.deepEqual(state.goldShares,[0]);
    if(states.size)assert.deepEqual(state,[...states.values()][0].state,'all other geometry, token/rail/fire/lock data, collisions, roads, ground and passes unchanged');
    if(first)states.set(mode,{art,state});else assert.deepEqual(art,states.get(mode).art,'cold repeated render uses same actual hero geometry and textures');
    if(!repeat&&shots)await p.screenshot({path:shots+'/'+name+'-'+mode+'-ordinary.png'});
    for(const t of tokens){
     const a=art[t];
     if(mode!=='legacy'){
      assert.ok(a.enabled&&a.shared&&a.tone&&a.pedimentBatch);assert.equal(a.body,4);assert.equal(a.columns,a.facets);
      assert.ok(a.colRadius<=a.collision[0]&&a.colY[0]>=0&&a.colY[1]<=a.collision[1]);
      assert.deepEqual(a.textures,[[512,512],[512,512],[512,128]]);
      assert.equal(a.accent,t==='IMM'?'74bfff':'ff471d');assert.deepEqual(a.style,t==='IMM'?{IMM_IONIC:''}:{PYRO_DORIC:''});
      assert.ok(a.trim.some(x=>x.type===(mobile&&mode==='lite'?'MeshLambertMaterial':'MeshStandardMaterial')&&x.body===a.facets));
      assert.ok(!a.trim.some(x=>x.type===(mobile&&mode==='lite'?'MeshStandardMaterial':'MeshLambertMaterial')));
      if(mode==='lite'){
       const full=states.get('full').art[t];
       assert.deepEqual(a.bodyBounds,full.bodyBounds);assert.deepEqual(a.style,full.style);assert.deepEqual(a.front,full.front);assert.deepEqual(a.collision,full.collision);assert.deepEqual(a.colY,full.colY);
       if(mobile){assert.equal(full.heroTriangles-a.heroTriangles,a.facets*6*(t==='IMM'?16:12),'only chosen low column-ring triangles removed');}
       else assert.deepEqual(a,full,'medium ignores low-cost flag: exact material and geometry identity');
      }
     }else assert.equal(a.enabled,false);
     if(!repeat){
      for(const [day,v] of [[1,'facade'],[0,'facade']]){
       const phaseCheck=mobile&&mode==='lite'&&t==='XRPyro'&&day===0;
       const r=await view(p,{token:t,name:v,day,save:!!shots,phaseCheck});assert.equal(r.measurementRatio,1);assert.deepEqual(r.framebuffer,[w,h],'exact matched native framebuffer');
       if(phaseCheck){assert.equal(r.phaseLuminance.length,6);for(const phase of r.phaseLuminance){assert.ok(phase.mean>20,'volcanic facade visible at every sampled fire phase '+JSON.stringify(phase));assert.ok(phase.contrast>10,'volcanic stone relief retains contrast');assert.equal(phase.draws,r.draws);assert.equal(phase.tris,r.tris);}}
       assert.ok(r.facade.n>200&&r.contrast>10,'actual projected facade and contrast remain visible');
       const id=t+day+v;if(mode==='lite'){const x=views.get('full'+id);for(const k of ['camera','target','precision','threshold','framebuffer'])assert.deepEqual(x[k],r[k]);assert.deepEqual(x.facade.box,r.facade.box);assert.ok(r.heroDraws<=x.heroDraws);assert.ok(r.heroTris<=x.heroTris);if(mobile){assert.ok(Math.abs(r.facade.mean-x.facade.mean)<18,'retained stone facade luminance');assert.ok(r.facade.mean>20,'visible at night');}}
       if(mode!=='legacy'&&mobile){const x=views.get('legacy'+id);assert.ok(r.heroDraws<=x.heroDraws+5);assert.ok(r.heroTris<=x.heroTris+7500);}
       if(r.image&&shots)writeFileSync(shots+'/'+name+'-'+mode+'-'+t+'-'+day+'-'+v+'.jpg',Buffer.from(r.image,'base64'));delete r.image;views.set(mode+id,r);console.log('view',name,mode,t,day,JSON.stringify(r));
      }
      if(mode!=='legacy')console.log('inspect',name,mode,t,JSON.stringify(await inspect(p,ctx,mobile,w,h,t,shots?shots+'/'+name+'-'+mode+'-'+t:null)));
     }
     const pr=await view(p,{token:t,name:'near',day:1,perf:16});assert.equal(pr.measurementRatio,pr.priorRatio,'ABBA samples use live adaptive ratio, not facade pin');assert.deepEqual(pr.framebuffer,pr.priorFramebuffer);assert.equal(pr.stats.length,8);assert.equal(pr.hiddenStats.length,8);
     data.push({mode,token:t,repeat,...medianStats(pr)});console.log('render',name,mode,t,repeat,JSON.stringify(data.at(-1)));
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  }
  console.log('render study',name,JSON.stringify(data.map(({visibleSamples,hiddenSamples,...r})=>r)));
 }
}finally{await browser.close();}
