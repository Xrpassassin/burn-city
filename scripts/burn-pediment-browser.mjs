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
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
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

// Inspect the real cornice batch; the newly authored relief has a unique
// base-height band. Existing cornices begin above this band.
async function artState(p){return p.evaluate(async()=>{
 const THREE=await import('/vendor/three/build/three.module.min.js'),{burnPedimentPlan}=await import('/js/civic-mausoleum.mjs');
 const c=window.__city,n=c.N.BURN,plan=burnPedimentPlan(n.seg0,n.seg0.sides),mat=n.mausoleumMat;
 if(!plan||!mat)throw Error('real BURN mausoleum and viable base required');
 const q=new THREE.Vector3();let reliefTriangles=0,heroTriangles=0;
 const [fx,fz]=plan.front;
 const inside=(o,idx)=>{
   q.fromBufferAttribute(o.geometry.attributes.position,idx).applyMatrix4(o.matrix);
   const u=q.x*fz-q.z*fx,r=q.x*fx+q.z*fz;
   return q.y>=plan.beamBottom-1e-4&&q.y<=plan.peakY+1e-4&&Math.abs(u)<=plan.half+1e-4&&r>=plan.backR-1e-4&&r<=plan.reliefR+1e-4;
 };
 for(const o of n.group.children.filter(o=>o.userData.hero&&o.geometry)){
   const g=o.geometry,num=g.index?.count??g.attributes.position.count;
   heroTriangles+=num/(o.isLineSegments?2:3);
   if(o.material?.emissiveMap!==mat.uniforms.whiteStone.value||Math.abs(o.material.roughness-.56)>1e-6)continue;
   o.updateMatrix();
   for(let i=0;i<num;i+=3){const ids=Array.from({length:3},(_,j)=>g.index?g.index.getX(i+j):i+j);if(ids.every(j=>inside(o,j)))reliefTriangles++;}
 }
 return {plan,reliefTriangles,heroTriangles,bodyCount:n.group.children.filter(o=>o.material===mat).length,art:[n.w,n.h,n.top,n.coll.r,n.coll.h],otherArt:c.E.nodes.filter(o=>o!==n&&o.mausoleumMat).length};
});}
async function view(p,mobile,day,enabled,save){
 await p.bringToFront();await dayAt(p,day,cityBloomThreshold(day));
 return p.evaluate(async ({mobile,day,enabled,save})=>{
   const THREE=await import('/vendor/three/build/three.module.min.js'),{burnPedimentPlan}=await import('/js/civic-mausoleum.mjs');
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
     if(save)images.push([label,c.R.domElement.toDataURL('image/png').split(',')[1]]);
     return {pixels,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,ms:performance.now()-t};
   };
   const roi=(a,b,outside=false)=>{
     let sum=0,changed=0,n=0,warm=0,totalL=0;
     for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){
       const inside=x>=low[0]&&x<=high[0]&&y>=low[1]&&y<=high[1];
       const padded=x>=low[0]-W*.06&&x<=high[0]+W*.06&&y>=low[1]-H*.06&&y<=high[1]+H*.06;
       if(outside?padded:!inside)continue;
       const i=(y*W+x)*4,r=a[i],g=a[i+1],bl=a[i+2];warm+=r>65&&g>50&&bl>30&&r>=bl-8&&Math.abs(r-g)<70;
       totalL+=.2126*r+.7152*g+.0722*bl;
       if(b){const d=Math.abs(r-b[i])+Math.abs(g-b[i+1])+Math.abs(bl-b[i+2]);sum+=d/3;changed+=d>9;}n++;
     }
     return {n,mean:sum/Math.max(1,n),fraction:changed/Math.max(1,n),warm:warm/Math.max(1,n),luma:totalL/Math.max(1,n)};
   };
   const current=read('visible');const cam=c.C.position.toArray(),target=c.orbit.target.toArray();
   if(!enabled)return {cam,target,day,current:{draws:current.draws,tris:current.tris,ms:current.ms,roi:roi(current.pixels)},images};
   // Keep the actual static cornice batch, remove only verified new relief
   // triangles from a temporary render copy, restore immediately. This
   // isolates visible dimensional geometry from moving NPCs and bloom.
   const replacements=[],q=new THREE.Vector3();let removed=0;
   const inside=(o,idx)=>{
     q.fromBufferAttribute(o.geometry.attributes.position,idx).applyMatrix4(o.matrix);
     const u=q.x*fz-q.z*fx,r=q.x*fx+q.z*fz;
     return q.y>=plan.beamBottom-1e-4&&q.y<=plan.peakY+1e-4&&Math.abs(u)<=plan.half+1e-4&&r>=plan.backR-1e-4&&r<=plan.reliefR+1e-4;
   };
   try{
     for(const o of n.group.children){
       if(!o.geometry||o.material?.emissiveMap!==n.mausoleumMat.uniforms.whiteStone.value||Math.abs(o.material.roughness-.56)>1e-6)continue;
       const g=o.geometry,num=g.index?.count??g.attributes.position.count,keep=[];let count=0;o.updateMatrix();
       for(let i=0;i<num;i+=3){const ids=Array.from({length:3},(_,j)=>g.index?g.index.getX(i+j):i+j);if(ids.every(j=>inside(o,j)))count++;else keep.push(...ids);}
       if(count){const copy=g.clone();copy.setIndex(keep);copy.setDrawRange(0,keep.length);replacements.push({o,g,copy});o.geometry=copy;removed+=count;}
     }
     if(removed!==168)throw Error('actual relief triangle isolation '+removed);
     const previous=read('relief-hidden');
     return {cam,target,day,removed,current:{draws:current.draws,tris:current.tris,ms:current.ms,roi:roi(current.pixels)},previous:{draws:previous.draws,tris:previous.tris,ms:previous.ms,roi:roi(previous.pixels)},difference:roi(current.pixels,previous.pixels),outside:roi(current.pixels,previous.pixels,true),images};
   }finally{for(const {o,g,copy} of replacements){o.geometry=g;copy.dispose();}c.comp.render();}
 },{mobile,day,enabled,save});
}
async function enter(p,ctx,mobile,w,h,shot){await p.bringToFront();const start=await p.evaluate(()=>{const c=window.__city,n=c.N.BURN,a=Math.PI*3/8,dx=Math.cos(a),dz=Math.sin(a),r=n.w*1.85,x=n.pos.x+dx*r,z=n.pos.z+dz*r;const ok=Array.from({length:8},(_,i)=>({x:x-dx*i*.5,z:z-dz*i*.5})).every(p=>!c.isCitySurfaceWet(p.x,p.z)&&!c.colliders.some(q=>q.h>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.8));if(!ok||!window.__walkTo(x,z,n.pos))throw Error('native BURN approach not clear');return c.P.pos.toArray();});await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());const near=a=>{const c=window.__city,n=c.N.BURN,p=c.P.pos;return Math.hypot(p.x-a[0],p.z-a[2])>2.2&&Math.hypot(p.x-n.pos.x,p.z-n.pos.z)>n.coll.r+.3&&c.P.near?.label==='Enter PYRETHEUM';};if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.x+joy.width<=w&&joy.y>=0&&joy.y+joy.height<=h);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(near,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await p.waitForFunction(near,start,{timeout:30000});}finally{await p.keyboard.up('KeyW');}}await p.waitForFunction(()=>window.__city.P.near?.label==='Enter PYRETHEUM');const entry=await p.evaluate(()=>window.__city.P.pos.toArray());if(shot)await p.screenshot({path:shot});if(mobile){assert.ok(await p.locator('#tUse').isVisible());await p.locator('#tUse').tap();}else await p.keyboard.press('KeyE');await p.waitForFunction(()=>window.__burnTowerOpen&&window.__interiorVenue==='tower'&&window.__city.comp.passes[0].scene!==window.__city.S,null,{timeout:120000});assert.ok(await p.locator('#burnTowerInterior').getByText('BURN TOWER · PYRETHEUM',{exact:true}).isVisible());await p.locator('#burnTowerInterior').getByRole('button',{name:'← EXIT TO CITY'}).click();await p.waitForFunction(()=>!window.__burnTowerOpen&&window.__city.comp.passes[0].scene===window.__city.S,null,{timeout:30000});const exit=await p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(exit[0]-entry[0],exit[2]-entry[2])<.6,'existing entry returns to same exterior');return {start,entry,exit};}

try{for(const config of configs){
 const [name,w,h,mobile]=config;let prior,dayProof;const views=new Map();
 for(const enabled of [false,true]){
  const {p,ctx,faults,assetRequests}=await boot(config,{civicground:'1',mausoleum:'1',...(enabled||mobile?{burnpediment:enabled?'1':'0'}:{})});
  try{
    const state=await p.evaluate(worldSig),art=await artState(p);
    assert.deepEqual([...assetRequests].sort(),['/assets/mausoleum/marble003-color.webp','/assets/mausoleum/marble006-color.webp']);
    assert.equal(art.bodyCount,4);assert.equal(art.otherArt,0);assert.equal(art.reliefTriangles,enabled?168:0);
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
        if(day===1){assert.ok(proof.current.roi.warm>=proof.previous.roi.warm+.06,'visible warm marble rather than cobalt geometry');dayProof=proof;}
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
