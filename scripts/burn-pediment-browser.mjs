// Actual public XRPL city, exact BURN temple relief and native entry.
// Cold original/preview contexts use the same token fixtures, camera and time.
// No mocked gameplay or deposited assets. One active WebGL context at a time;
// same-frame visible/hidden hero ABBA readbacks per cold context, software only.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.BURN_PEDIMENT_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium',false],['phone',390,844,true,'low',true]];
const configs=devices.filter(v=>!process.env.BURN_PEDIMENT_DEVICE||process.env.BURN_PEDIMENT_DEVICE.split(',').includes(v[0]));
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} != ${y}`);
async function boot(config,flags={}){
 const [name,w,h,mobile,q,byte]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[],assetRequests=[];p.on('request',r=>{if(r.url().includes('/assets/mausoleum/'))assetRequests.push(new URL(r.url()).pathname)});p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',imgmausoleum:'0',raccmausoleum:'0',fusemausoleum:'0',kyc3mausoleum:'0',immmausoleum:'0',pyromausoleum:'0',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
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
 const nodes=c.E.nodes.map(o=>[o.name,o.key,o.w,o.h,o.top,o.tier,o.grade,o.pencil,o.lockedShare,o.price_xrp,o.mc,o.tvl,o.vol24h,o.col.getHex(),point(o.pos),o.seg0,geo(o.hit),point(o.hit.position),c.pick.includes(o.hit)&&o.hit.userData.node===o]);const otherHero=c.E.nodes.filter(o=>o!==n).map(o=>[o.name,o.group?.children.filter(m=>m.userData.hero&&m.geometry).map(m=>[m.type,geo(m),m.material?.type,m.material?.color?.getHex(),m.material?.uniforms?.c?.value?.getHex(),point(m.position),point(m.scale)]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);const bridges=c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,b.act,b.actCol.getHex(),geo(b.solid),geo(b.core),b.solid.material.color.getHex(),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]);const masks=[];for(let i=0;i<16;i++)for(const r of [n.w*.8,n.w*1.1,n.w*1.85,n.distR]){const x=n.pos.x+Math.cos(i*Math.PI/8)*r,z=n.pos.z+Math.sin(i*Math.PI/8)*r;masks.push([c.groundAt(x,z,0),window.__onRoad(x,z),c.isCitySurfaceWet(x,z)]);}return {nodes,otherHero,bridges,masks,colliders:c.colliders.map(q=>[q.x,q.z,q.r,q.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),streets:c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]),passes:c.comp.passes.map(p=>p.constructor.name),tier:c.TIER,precision:c.RT_BYTE,bloom:[c.bloom.enabled,c.bloom.radius,c.bloom.strength,c.bloom.threshold],ground:c.S.children.filter(o=>o.material?.uniforms?.zones).map(geo)};}

// Exact generated triangle signatures, including the three existing
// marble material roles. Match transformed vertex triples, not just a
// height band (original columns also pass through that band).
async function artState(p){return p.evaluate(async()=>{
 const THREE=await import('/vendor/three/build/three.module.min.js'),{burnPedimentPlan,makeBurnPedimentParts}=await import('/js/civic-mausoleum.mjs');
 const {mergeGeometries}=await import('/vendor/three/examples/jsm/utils/BufferGeometryUtils.js');
 const c=window.__city,n=c.N.BURN,plan=burnPedimentPlan(n.seg0,n.seg0.sides),mat=n.mausoleumMat;
 if(!plan||!mat)throw Error('real BURN mausoleum and viable base required');
 const q=new THREE.Vector3(),key=(g,ids,matrix)=>ids.map(i=>{q.fromBufferAttribute(g.attributes.position,i);if(matrix)q.applyMatrix4(matrix);return q.toArray().map(v=>Math.round(v*10000)).join(',');}).sort().join('|');
 const roles={frame:0,recess:0,flame:0},expected={};let heroTriangles=0;
 const parts=makeBurnPedimentParts(THREE,plan,mergeGeometries);
 for(const [role,g] of Object.entries(parts)){const map=expected[role]=new Map();for(let i=0;i<g.attributes.position.count;i+=3){const k=key(g,[i,i+1,i+2]);map.set(k,(map.get(k)||0)+1);}g.dispose();}
 const roleOf=o=>o.material?.map===mat.uniforms.darkStone.value&&Math.abs(o.material.roughness-.58)<1e-6?'recess':o.material?.emissiveMap===mat.uniforms.whiteStone.value?(Math.abs(o.material.roughness-.56)<1e-6?'frame':Math.abs(o.material.roughness-.7)<1e-6?'flame':null):null;
 for(const o of n.group.children.filter(o=>o.userData.hero&&o.geometry)){
   const g=o.geometry,num=g.index?.count??g.attributes.position.count;
   heroTriangles+=num/(o.isLineSegments?2:3);
   const role=roleOf(o);if(!role)continue;o.updateMatrix();
   for(let i=0;i<num;i+=3){const ids=Array.from({length:3},(_,j)=>g.index?g.index.getX(i+j):i+j),k=key(g,ids,o.matrix),left=expected[role].get(k)||0;if(left){expected[role].set(k,left-1);roles[role]++;}}
 }
 return {plan,roles,reliefTriangles:Object.values(roles).reduce((n,v)=>n+v,0),heroTriangles,bodyCount:n.group.children.filter(o=>o.material===mat).length,art:[n.w,n.h,n.top,n.coll.r,n.coll.h],otherArt:c.E.nodes.filter(o=>o!==n&&o.mausoleumMat).length};
});}
// Readbacks are frozen in the browser immediately after each actual render.
// Score the identical sampled ROI and padded exterior in one pass here in
// Node. Repeated polymorphic in-page ROI calls once reported equal inside /
// outside luminance and zero differences despite visibly distinct PNGs and
// valid independent frame metrics. Never infer pixels from geometry alone.
function scoreReadbacks(proof){
 const {W,H,low,high}=proof.readbackBounds;
 const a=Buffer.from(proof.current.rgba,'base64'),b=proof.previous?Buffer.from(proof.previous.rgba,'base64'):null;
 assert.equal(a.length,W*H*4,'complete visible framebuffer readback');
 if(b)assert.equal(b.length,a.length,'complete hidden framebuffer readback');
 const region=()=>({n:0,sum:0,changed:0,warm:0,luma:0});
 const insideStats=region(),previousStats=region(),outsideStats=region();
 const addColor=(s,r,g,bl)=>{s.n++;s.warm+=r>65&&g>50&&bl>30&&r>=bl-8&&Math.abs(r-g)<70;s.luma+=.2126*r+.7152*g+.0722*bl;};
 const addDiff=(s,ar,ag,ab,br,bg,bb)=>{const d=Math.abs(ar-br)+Math.abs(ag-bg)+Math.abs(ab-bb);s.sum+=d/3;s.changed+=d>9;};
 for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){
  const inside=x>=low[0]&&x<=high[0]&&y>=low[1]&&y<=high[1];
  const padded=x>=low[0]-W*.06&&x<=high[0]+W*.06&&y>=low[1]-H*.06&&y<=high[1]+H*.06;
  if(!inside&&(!b||padded))continue;
  const i=(y*W+x)*4,r=a[i],g=a[i+1],bl=a[i+2],s=inside?insideStats:outsideStats;
  addColor(s,r,g,bl);
  if(b){addDiff(s,r,g,bl,b[i],b[i+1],b[i+2]);if(inside)addColor(previousStats,b[i],b[i+1],b[i+2]);}
 }
 const metrics=(s,compare=false)=>({n:s.n,mean:compare?s.sum/Math.max(1,s.n):0,fraction:compare?s.changed/Math.max(1,s.n):0,warm:s.warm/Math.max(1,s.n),luma:s.luma/Math.max(1,s.n)});
 proof.current.roi=metrics(insideStats);delete proof.current.rgba;
 if(b){assert.equal(previousStats.n,insideStats.n,'matched projected sample positions');proof.previous.roi=metrics(previousStats);delete proof.previous.rgba;proof.difference=metrics(insideStats,true);proof.outside=metrics(outsideStats,true);}
 delete proof.readbackBounds;
 return proof;
}

async function view(p,mobile,day,enabled,save){
 await p.bringToFront();await dayAt(p,day,cityBloomThreshold(day));
 const proof=await p.evaluate(async ({mobile,day,enabled,save})=>{
   const THREE=await import('/vendor/three/build/three.module.min.js'),{burnPedimentPlan,makeBurnPedimentParts}=await import('/js/civic-mausoleum.mjs');
   const {mergeGeometries}=await import('/vendor/three/examples/jsm/utils/BufferGeometryUtils.js');
   const c=window.__city,n=c.N.BURN,plan=burnPedimentPlan(n.seg0,n.seg0.sides);
   const [fx,fz]=plan.front,gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,images=[];
   // Ground-level player eye, aiming at the original entry and pediment
   // together, rather than a skyline-only view.
   c.orbit.autoRotate=false;c.orbit.target.set(n.pos.x,(plan.peakY+1)/2,n.pos.z);
   const range=n.w*(mobile?3.4:2.55);
   c.C.position.set(n.pos.x+fx*range,3.6,n.pos.z+fz*range);
   c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
   const corners=[];for(const u of [-plan.half,plan.half])for(const y of [plan.beamBottom,plan.peakY])for(const r of [plan.backR,plan.reliefR]){
     const v=n.group.localToWorld(new THREE.Vector3(u*fz+fx*r,y,-u*fx+fz*r)).project(c.C);corners.push([(v.x*.5+.5)*W,(v.y*.5+.5)*H]);
   }
   const low=[Math.max(0,Math.floor(Math.min(...corners.map(v=>v[0])))),Math.max(0,Math.floor(Math.min(...corners.map(v=>v[1]))))];
   const high=[Math.min(W-1,Math.ceil(Math.max(...corners.map(v=>v[0])))),Math.min(H-1,Math.ceil(Math.max(...corners.map(v=>v[1]))))];
   const read=label=>{
     gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();const pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();
     // Capture immutable bytes before changing geometry or rendering again.
     // Chunk string conversion to avoid argument-count and stack limits.
     const chunks=[];for(let i=0;i<pixels.length;i+=16384)chunks.push(String.fromCharCode(...pixels.subarray(i,i+16384)));
     const rgba=btoa(chunks.join(''));
     if(save)images.push([label,c.R.domElement.toDataURL('image/png').split(',')[1]]);
     return {pixels,rgba,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,ms:performance.now()-t};
   };
   const describe=r=>({draws:r.draws,tris:r.tris,ms:r.ms,rgba:r.rgba}),readbackBounds={W,H,low,high};
   const current=read('visible');const cam=c.C.position.toArray(),target=c.orbit.target.toArray();
   if(!enabled)return {cam,target,day,current:describe(current),readbackBounds,images};
   // Compare the actual visible light frame/dentils/flame and dark
   // recessed field/beam via projected front-surface pixels.
   const project=(u,y,r)=>{const v=n.group.localToWorld(new THREE.Vector3(u*fz+fx*r,y,-u*fx+fz*r)).project(c.C);return [(v.x*.5+.5)*W,(v.y*.5+.5)*H];};
   const sample=(points,radius=1)=>{
     const values=[],seen=new Set();
     for(const p of points){const [x,y]=project(...p).map(Math.round);for(let dx=-radius;dx<=radius;dx++)for(let dy=-radius;dy<=radius;dy++){const X=x+dx,Y=y+dy;if(X<0||X>=W||Y<0||Y>=H)continue;const i=4*(Y*W+X);if(seen.has(i))continue;seen.add(i);const r=current.pixels[i],g=current.pixels[i+1],b=current.pixels[i+2];values.push([r,g,b,.2126*r+.7152*g+.0722*b]);}}
     const med=j=>{const a=values.map(v=>v[j]).sort((a,b)=>a-b);return a[a.length>>1]??0;};return {count:values.length,rgb:[med(0),med(1),med(2)],luma:med(3)};
   };
   const {w:width,half,baseY,peakY,innerBase,innerPeak,innerHalf,frontR,insetR,reliefR,beamBottom}=plan;
   const frame=sample([[-half*.45,baseY+(peakY-baseY)*.55-width*.016,frontR],[0,peakY-width*.019,frontR],[half*.45,baseY+(peakY-baseY)*.55-width*.016,frontR]]);
   const recess=sample([-1,1].flatMap(side=>[.35,.51].map(f=>[side*innerHalf*f,innerBase+(innerPeak-innerBase)*.26,insetR])),2);
   const flame=sample([[0,baseY+width*.12,insetR+width*.022],[0,baseY+width*.145,insetR+width*.022]],1);
   const dentils=sample([-3,-2,-1,0,1,2,3].map(i=>[i*half*.24,beamBottom+width*.027,reliefR]),1);
   const beam=sample([-2,-1,0,1,2].map(i=>[(i+.5)*half*.24,beamBottom+width*.027,frontR-width*.010]),1);
   const contrast={frame,recess,flame,dentils,beam};
   // Remove exactly the authored triangle triples from existing marble
   // batches; do not remove any of the older columns in the same height band.
   const replacements=[],q=new THREE.Vector3(),expected={},roles={frame:0,recess:0,flame:0};let removed=0;
   const key=(g,ids,matrix)=>ids.map(i=>{q.fromBufferAttribute(g.attributes.position,i);if(matrix)q.applyMatrix4(matrix);return q.toArray().map(v=>Math.round(v*10000)).join(',');}).sort().join('|');
   const parts=makeBurnPedimentParts(THREE,plan,mergeGeometries);
   for(const [role,g] of Object.entries(parts)){const map=expected[role]=new Map();for(let i=0;i<g.attributes.position.count;i+=3){const k=key(g,[i,i+1,i+2]);map.set(k,(map.get(k)||0)+1);}g.dispose();}
   const mat=n.mausoleumMat,roleOf=o=>o.material?.map===mat.uniforms.darkStone.value&&Math.abs(o.material.roughness-.58)<1e-6?'recess':o.material?.emissiveMap===mat.uniforms.whiteStone.value?(Math.abs(o.material.roughness-.56)<1e-6?'frame':Math.abs(o.material.roughness-.7)<1e-6?'flame':null):null;
   try{
     for(const o of n.group.children){
       const role=roleOf(o);if(!o.geometry||!role)continue;
       const g=o.geometry,num=g.index?.count??g.attributes.position.count,keep=[];let count=0;o.updateMatrix();
       for(let i=0;i<num;i+=3){const ids=Array.from({length:3},(_,j)=>g.index?g.index.getX(i+j):i+j);const k=key(g,ids,o.matrix),left=expected[role].get(k)||0;if(left){expected[role].set(k,left-1);count++;roles[role]++;}else keep.push(...ids);}
       if(count){const copy=g.clone();copy.setIndex(keep);copy.setDrawRange(0,keep.length);replacements.push({o,g,copy});o.geometry=copy;removed+=count;}
     }
     if(removed!==168)throw Error('actual relief triangle isolation '+removed);
     const previous=read('relief-hidden');
     return {cam,target,day,removed,roles,contrast,current:describe(current),previous:describe(previous),readbackBounds,images};
   }finally{for(const {o,g,copy} of replacements){o.geometry=g;copy.dispose();}c.comp.render();}
 },{mobile,day,enabled,save});
 return scoreReadbacks(proof);
}
async function nativeWalk(p,ctx,mobile,w,h,test,arg){
 if(mobile){
   const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=w&&joy.y+joy.height<=h);
   const x=joy.x+joy.width/2,y=joy.y+joy.height/2,cdp=await ctx.newCDPSession(p);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(test,arg,{timeout:90000});}
   finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 }else{await p.keyboard.down('KeyW');try{await p.waitForFunction(test,arg,{timeout:90000});}finally{await p.keyboard.up('KeyW');}}
}
async function nativeLookUp(p,ctx,mobile,w,h){
 const target=.18,rate=mobile?.005:.0028;
 for(let i=0;i<3;i++){
   const current=await p.evaluate(()=>window.__city.input.yp.pitch);
   const delta=Math.max(-180,Math.min(180,Math.round((current-target)/rate)));
   if(Math.abs(delta)<3)break;
   const spot=await p.evaluate(({delta,w,h})=>{
     const canvas=window.__city.R.domElement;
     for(const X of [.50,.60,.40,.68,.32])for(const Y of [.58,.48,.68,.38,.78]){
       const x=Math.round(w*X),y=Math.round(h*Y);
       if(y+delta>15&&y+delta<h-15&&document.elementFromPoint(x,y)===canvas&&document.elementFromPoint(x,y+delta)===canvas)return {x,y};
     }return null;
   },{delta,w,h});
   if(!spot)throw Error('no clear native canvas drag for the walk-up camera');
   if(mobile){
     const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[spot]});
     try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:spot.x,y:spot.y+delta}]});}
     finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   }else{await p.mouse.move(spot.x,spot.y);await p.mouse.down({button:'right'});try{await p.mouse.move(spot.x,spot.y+delta,{steps:5});}finally{await p.mouse.up({button:'right'});}}
 }
 await p.waitForFunction(()=>Math.abs(window.__city.input.yp.pitch-.18)<.04,null,{timeout:30000});
}
// Portrait has a narrower horizontal frustum than desktop. Use the city's
// existing two-finger zoom rather than manipulating its camera or moving the
// player. The two contacts must both hit the real interactive canvas.
async function nativePortraitZoom(p,ctx,w,h){
 const before=await p.evaluate(()=>{const {P,C}=window.__city;return {pos:P.pos.toArray(),distance:Math.hypot(C.position.x-P.pos.x,C.position.z-P.pos.z)}});
 const a=Math.round(w*.11),b=Math.round(w*.91),c=Math.round(w*.46),d=Math.round(w*.54);
 const y=await p.evaluate(({a,b,c,d,h})=>[.44,.5,.38,.56,.62].map(f=>Math.round(h*f)).find(y=>[a,b,c,d].every(x=>document.elementFromPoint(x,y)===window.__city.R.domElement)),{a,b,c,d,h});
 assert.ok(y,'portrait camera zoom contacts must hit actual canvas');
 const cdp=await ctx.newCDPSession(p);
 const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 try{
   // Match the already-proven native city pinch sequence: each finger is
   // started separately so the existing handler sees both canvas contacts.
   await touch('touchStart',[{x:a,y,id:1}]);
   await touch('touchStart',[{x:a,y,id:1},{x:b,y,id:2}]);
   await touch('touchMove',[{x:c,y,id:1},{x:d,y,id:2}]);
 }finally{await touch('touchEnd',[]);await cdp.detach();}
 // Default 6.5 m + (312-32)*.025 => approximately 13.5 m at this
 // viewport, still within the normal 14 m limit and with the avatar present.
 await p.waitForFunction(()=>{const {P,C}=window.__city;return Math.hypot(C.position.x-P.pos.x,C.position.z-P.pos.z)>12.5;},null,{timeout:45000});
 const after=await p.evaluate(()=>{const {P,C}=window.__city;return {pos:P.pos.toArray(),distance:Math.hypot(C.position.x-P.pos.x,C.position.z-P.pos.z)}});
 assert.ok(Math.hypot(after.pos[0]-before.pos[0],after.pos[2]-before.pos[2])<.3,'native zoom must not move the player');
 console.log('native portrait walk-up zoom',JSON.stringify({before,after}));
}
async function enter(p,ctx,mobile,w,h,shot){
 await p.bringToFront();
 const start=await p.evaluate(()=>{
   const c=window.__city,n=c.N.BURN,a=Math.PI*3/8,dx=Math.cos(a),dz=Math.sin(a);
   const clear=r=>{const x=n.pos.x+dx*r,z=n.pos.z+dz*r;return !c.isCitySurfaceWet(x,z)&&!c.colliders.some(q=>q.h>0&&Math.hypot(q.x-x,q.z-z)<q.r+.8);};
   // Use a genuinely clear stretch of the same original approach. Several
   // metres farther than the proven old start; never skip walking by teleport.
   const far=[2.75,2.6,2.45,2.35].map(v=>n.w*v).find(r=>Array.from({length:Math.ceil((r-(n.w*1.85-3.5))/.25)+1},(_,i)=>Math.max(n.w*1.85-3.5,r-i*.25)).every(clear));
   if(!far||!window.__walkTo(n.pos.x+dx*far,n.pos.z+dz*far,n.pos))throw Error('native extended BURN approach not clear');
   return c.P.pos.toArray();
 });
 await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());
 await nativeWalk(p,ctx,mobile,w,h,a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>.9,start);
 await nativeLookUp(p,ctx,mobile,w,h);
 if(mobile)await nativePortraitZoom(p,ctx,w,h);
 // The actual explore camera, with the player present, must contain the
 // existing doorway/ground and all geometry of the high ceremonial relief.
 // Use the actual authored surface coordinates (including depth), not a
 // larger fictitious planar rectangle that is farther forward than the relief.
 const plan=await p.evaluate(async()=>{const n=window.__city.N.BURN,{burnPedimentPlan}=await import('/js/civic-mausoleum.mjs');return burnPedimentPlan(n.seg0,n.seg0.sides);});
 const framing=plan=>{const c=window.__city,n=c.N.BURN,[fx,fz]=plan.front;
   const points=[];for(const u of [-plan.half,plan.half])for(const y of [.15,plan.peakY])for(const r of [plan.backR,plan.reliefR]){const v=n.group.localToWorld(c.P.pos.clone().set(u*fz+fx*r,y,-u*fx+fz*r)).project(c.C);points.push(v.toArray());}
   return {points,pass:points.every(p=>Math.abs(p[0])<.97&&Math.abs(p[1])<.97&&p[2]<1)&&!c.P.fp&&c.P.onGround,player:c.P.pos.toArray(),camera:c.C.position.toArray(),pitch:c.input.yp.pitch,yaw:c.input.yp.yaw,aspect:c.C.aspect};
 };
 // Poll the same strict full-frame predicate while the actual camera settles.
 // Emit full coordinates on failure, so a future regression is actionable.
 const frameDeadline=Date.now()+45000;let frame;
 do{frame=await p.evaluate(framing,plan);if(frame.pass)break;await p.waitForTimeout(300);}while(Date.now()<frameDeadline);
 assert.ok(frame.pass,'native walk-up must contain ground and whole relief: '+JSON.stringify(frame));
 console.log('native walk-up framing',JSON.stringify(frame));
 const walkUp=await p.evaluate(()=>({player:window.__city.P.pos.toArray(),camera:window.__city.C.position.toArray(),pitch:window.__city.input.yp.pitch,radius:Math.hypot(window.__city.P.pos.x-window.__city.N.BURN.pos.x,window.__city.P.pos.z-window.__city.N.BURN.pos.z)}));
 assert.ok(walkUp.radius>await p.evaluate(()=>window.__city.N.BURN.w*1.85+2));
 if(shot)await p.screenshot({path:shot});
 const near=a=>{const c=window.__city,n=c.N.BURN,p=c.P.pos,r=Math.hypot(p.x-n.pos.x,p.z-n.pos.z);return Math.hypot(p.x-a[0],p.z-a[2])>2.2&&r<=n.w*1.85-1.2&&r>n.coll.r+.3&&c.P.near?.label==='Enter PYRETHEUM';};
 await nativeWalk(p,ctx,mobile,w,h,near,start);
 await p.waitForFunction(()=>window.__city.P.near?.label==='Enter PYRETHEUM');
 const entry=await p.evaluate(()=>window.__city.P.pos.toArray());
 if(shot)await p.screenshot({path:shot.replace('.png','-entrance.png')});
 if(mobile){assert.ok(await p.locator('#tUse').isVisible());await p.locator('#tUse').tap();}else await p.keyboard.press('KeyE');
 await p.waitForFunction(()=>window.__burnTowerOpen&&window.__interiorVenue==='tower'&&window.__city.comp.passes[0].scene!==window.__city.S,null,{timeout:120000});
 assert.ok(await p.locator('#burnTowerInterior').getByText('BURN TOWER · PYRETHEUM',{exact:true}).isVisible());
 await p.locator('#burnTowerInterior').getByRole('button',{name:'← EXIT TO CITY'}).click();
 await p.waitForFunction(()=>!window.__burnTowerOpen&&window.__city.comp.passes[0].scene===window.__city.S,null,{timeout:30000});
 const exit=await p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(exit[0]-entry[0],exit[2]-entry[2])<.6,'existing entry returns to same exterior');
 return {start,walkUp,entry,exit};
}
try{for(const config of configs){
 const [name,w,h,mobile]=config;let prior,dayProof;const views=new Map();
 for(const enabled of [false,true]){
  const {p,ctx,faults,assetRequests}=await boot(config,{civicground:'1',burnashlar:'0',...(enabled?{}:{burnpediment:'0'})});
  try{
    const state=await p.evaluate(worldSig),art=await artState(p);
    assert.deepEqual([...assetRequests].sort(),['/assets/mausoleum/marble003-color.webp','/assets/mausoleum/marble006-color.webp']);
    assert.equal(art.bodyCount,4);assert.equal(art.otherArt,0);assert.equal(art.reliefTriangles,enabled?168:0);if(enabled)assert.ok(Object.values(art.roles).every(v=>v>0));
    if(enabled){assert.deepEqual(state,prior.state,'all real token data, other towers, rails, roads, ground and collision exact');assert.deepEqual(art.art,prior.art.art);assert.deepEqual(art.plan,prior.art.plan);assert.equal(art.heroTriangles-prior.art.heroTriangles,168);}
    else prior={state,art};
    console.log(name,enabled,'actual BURN geometry',JSON.stringify(art));
    for(const day of [1,0]){
      const proof=await view(p,mobile,day,enabled,!!shots);
      for(const [label,data] of proof.images)writeFileSync(shots+'/'+name+'-'+day+'-'+(enabled?'after':'before')+'-'+label+'.png',Buffer.from(data,'base64'));
      delete proof.images;console.log(name,enabled,day,'ground-level actual relief proof',JSON.stringify(proof));
      if(enabled){
        const old=views.get(day);assert.deepEqual(proof.cam,old.cam);assert.deepEqual(proof.target,old.target);
        assert.equal(proof.removed,168);assert.ok(proof.current.draws<=proof.previous.draws+1);
        assert.ok(proof.current.tris-proof.previous.tris>=168&&proof.current.tris-proof.previous.tris<=336);
        assert.ok(proof.difference.n>100&&proof.difference.mean>2&&proof.difference.fraction>.06,'actual relief visible at walk-up camera');
        assert.ok(proof.outside.n>100&&proof.outside.mean<.5&&proof.outside.fraction<.015,'no light spill into surrounding city');
        if(day===1){
          const {frame,recess,flame,dentils,beam}=proof.contrast;
          assert.ok([frame,recess,flame,dentils,beam].every(p=>p.count>=8),'actual projected surfaces visible');
          assert.ok(frame.luma>=recess.luma+20&&flame.luma>=recess.luma+18&&dentils.luma>=beam.luma+15,'real visible relief contrast across trim, dark recess, flame and dentils');
          assert.ok(frame.luma>65&&frame.rgb[0]>=frame.rgb[2]-16,'warm/neutral pale stone frame');
          dayProof=proof;
        }
        else assert.ok(proof.current.roi.luma<dayProof.current.roi.luma*.93,'new relief darkens naturally at night');
      }else views.set(day,proof);
    }
    // Real native player walk and existing entry/exit from same exterior spot.
    await dayAt(p,1,cityBloomThreshold(1));
    console.log(name,enabled,'native PYRETHEUM entry',JSON.stringify(await enter(p,ctx,mobile,w,h,shots?shots+'/'+name+'-'+(enabled?'after':'before')+'-actual-walk-up.png':null)));
    assert.deepEqual(faults,[]);
  }finally{await ctx.close();}
 }
}}finally{await browser.close();}
