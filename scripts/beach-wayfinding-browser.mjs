// Native scene regression for realistic parking, unchanged road/vehicle routes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const out=process.env.BEACH_WAYFINDING_SHOTS;if(out)mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({...(process.env.BEACH_CHROMIUM?{executablePath:process.env.BEACH_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const med=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
try{
for(const [name,w,h,mobile,q] of [['desktop',960,640,false,'medium'],['phone',390,844,true,'low']]){
 let original;
 for(const enabled of [false,true]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 try{
 let requests=0;
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.endsWith('/assets/traffic/street-fleet.bin'))requests++;if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
 await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.72&embervista=1&emberharbor=1&emberpierrails=1&emberbeachfleet=1&emberparking=1&emberwayfinding='+(enabled?1:0),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(enabled=>{
   const c=window.__city,park=c?.S.getObjectByName('city-beach-parking');
   return window.__ready&&window.__estate?.beach?.placementFound&&window.__fishWorld&&window.__cityScene==='xrpl'&&
      window.__traffic?.ready&&c.S.getObjectByName('street-fleet-0')&&!!park?.getObjectByName('beach-fleet-preview')&&window.__estate.beach.parkingPreview&&Boolean(park.getObjectByName('beach-wayfinding-preview'))===enabled&&
      document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden';
 },enabled,{timeout:180000});
 const state=await page.evaluate(async mobile=>{
   const c=window.__city,e=window.__estate,park=c.S.getObjectByName('city-beach-parking');
   const p3=p=>p.toArray().map(v=>+v.toFixed(6));
   const dry=[],route=[];
   for(const x of [-2,-1,0,1,2])for(let z=2;z<=e.beach.walkEnd;z+=.5){
     const p=park.localToWorld(c.P.pos.clone().set(x,0,z));dry.push(!e.inLake(p.x,p.z)&&!e.inCityIsland(p.x,p.z)&&e.beach.contains(p.x,p.z));
   }
   const obstacles=c.colliders.filter(o=>o.r>0&&e.beach.contains(o.x,o.z,o.r+.5)).map(o=>[o.x,o.z,o.r]);
   for(const p of e.beach.route)route.push([+p.x.toFixed(6),+p.z.toFixed(6),!e.inLake(p.x,p.z)]);
   const junction=park.worldToLocal(c.P.pos.clone().set(e.beach.junction.x,0,e.beach.junction.z)).toArray();
   const roadO=park.worldToLocal(c.P.pos.clone().set(e.roadO.x,0,e.roadO.z)).toArray();
   const r0=e.beach.route[0];
   const routeStart=park.worldToLocal(c.P.pos.clone().set(r0.x,0,r0.z)).toArray();
   const {beachParkingPlan,beachApproachClearance}=await import('/js/beach-parking-plan.mjs');
   const meshLocal=p=>{const v=park.worldToLocal(c.P.pos.clone().set(p.x,0,p.z));return {x:v.x,z:v.z};};
   const clearance=beachApproachClearance(e.beach.route.map(meshLocal),beachParkingPlan(junction[0],e.beach.walkEnd));
   const fleet=park.getObjectByName('beach-fleet-preview');
   const a=fleet.geometry.attributes.position;const bounds=[];
   for(let j=0;j<a.count;j++)bounds.push([a.getX(j),a.getY(j),a.getZ(j)]);
   const meshes=park.children.filter(x=>x.isMesh).map(m=>[m.name,m.geometry.index.count/3]);
   const sign=park.getObjectByName('beach-wayfinding-preview');const signs=sign?{triangles:sign.geometry.index.count/3,position:[...sign.geometry.attributes.position.array],texture:[sign.material.map.image.width,sign.material.map.image.height]}:null;
   return {signs,sig:{park:p3(park.position),yaw:park.rotation.y,route,junction,roadO,routeStart,roadLen:e.roadLen,fleet:bounds},dry,obstacles,clearance,walkEnd:e.beach.walkEnd,meshes,q:c.TIER};
 },mobile);
 assert.equal(requests,1,'single shared licensed asset request');
 assert.equal(state.obstacles.length,0,'no solid props introduced on path');
 assert.ok(state.dry.every(Boolean),'entire crossing and full-width walkway stays dry and within beach footprint');
 assert.ok(state.sig.route.every(p=>p[2]));
 assert.ok(Math.abs(state.sig.routeStart[0]-state.sig.roadO[0])<.001&&state.sig.routeStart[2]>=state.sig.roadO[2]-.001&&state.sig.routeStart[2]<=state.sig.roadO[2]+state.sig.roadLen+.001,'access starts on actual existing highway');
 assert.equal(state.q,q);
 assert.ok(state.walkEnd>=26&&state.walkEnd<=34);
 if(enabled){assert.ok(state.clearance>=3.7);assert.deepEqual(state.sig,original.sig);assert.deepEqual(state.dry,original.dry);assert.equal(state.walkEnd,original.walkEnd);assert.equal(state.meshes.length,original.meshes.length+1);assert.equal(state.signs.triangles,4);assert.deepEqual(state.signs.texture,[512,512]);}
 else {assert.equal(state.signs,null);original=state;}
 for(const view of ['outbound','return']){
  await page.evaluate(({mobile,view})=>{
   const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
   const focus=park.localToWorld(c.P.pos.clone().set(0,.1,view==='outbound'?15:21));
   const eye=park.localToWorld(c.P.pos.clone().set(0,mobile?5:4,view==='outbound'?8:28));
   c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
  },{mobile,view});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.screenshot(out?{path:out+'/'+name+'-'+view+'-'+(enabled?'after':'before')+'.png'}:{});
  if(enabled){
   // Compare the actual final-compositor pixels in the projected decal
   // footprint with the *same* camera, time, scene and lighting. A second
   // independently booted world has moving people, traffic and transient
   // DOM notices (their warm borders used to be counted as floor paint).
   // The flag-off context above still proves geometry/route rollback.
   const paired=await page.evaluate(({view,save})=>{
    const {C,S,comp,R,P}=window.__city,park=S.getObjectByName('city-beach-parking');
    const sign=park.getObjectByName('beach-wayfinding-preview'),src=R.domElement;
    const sample=document.createElement('canvas');sample.width=src.width;sample.height=src.height;
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    const grab=()=>{ctx.drawImage(src,0,0);return {pixels:ctx.getImageData(0,0,sample.width,sample.height).data,png:save?sample.toDataURL('image/png'):null};};
    if(!sign.visible)throw Error('wayfinding not visible by default');
    // Synchronous renders in one native browser task: no game tick or DOM
    // transition is allowed between the real visible / hidden / restored frames.
    C.updateMatrixWorld(true);sign.updateWorldMatrix(true,false);
    const vertices=sign.geometry.attributes.position,offset=view==='outbound'?0:4;
    const projected=Array.from({length:4},(_,i)=>{
     const v=P.pos.clone().fromBufferAttribute(vertices,offset+i);
     sign.localToWorld(v);v.project(C);
     return [(v.x*.5+.5)*sample.width,(.5-v.y*.5)*sample.height,v.z];
    });
    const render=()=>{comp.render(0);return grab();};
    const visible=render();let hidden,restored;
    try{sign.visible=false;hidden=render();}
    finally{sign.visible=true;restored=render();}
    const tri=(x,y,a,b,c)=>{
     const edge=(p,q)=>(q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0]);
     const e=[edge(a,b),edge(b,c),edge(c,a)];
     return e.every(n=>n>=0)||e.every(n=>n<=0);
    };
    const [a,b,c,d]=projected;
    const x0=Math.max(0,Math.floor(Math.min(...projected.map(p=>p[0])))),x1=Math.min(sample.width,Math.ceil(Math.max(...projected.map(p=>p[0]))));
    const y0=Math.max(0,Math.floor(Math.min(...projected.map(p=>p[1])))),y1=Math.min(sample.height,Math.ceil(Math.max(...projected.map(p=>p[1]))));
    const warm=(r,g,b)=>r>g+1&&g>b+5&&r>125;
    let footprint=0,changed=0,warmChanged=0,stable=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
     if(!tri(x+.5,y+.5,a,b,c)&&!tri(x+.5,y+.5,b,c,d))continue;
     footprint++;
     const k=(y*sample.width+x)*4,v=visible.pixels,h=hidden.pixels,r=restored.pixels;
     if(Math.max(Math.abs(v[k]-r[k]),Math.abs(v[k+1]-r[k+1]),Math.abs(v[k+2]-r[k+2]))<=2)stable++;
     const delta=Math.max(Math.abs(v[k]-h[k]),Math.abs(v[k+1]-h[k+1]),Math.abs(v[k+2]-h[k+2]));
     if(delta>=10){changed++;if(warm(v[k],v[k+1],v[k+2])&&v[k]+v[k+1]+v[k+2]>h[k]+h[k+1]+h[k+2]+15)warmChanged++;}
    }
    return {footprint,changed,warmChanged,stable,projected,visible:visible.png,hidden:hidden.png,restored:restored.png};
   },{view,save:!!out});
   const {visible,hidden,restored,...metrics}=paired;
   if(out)for(const [kind,data] of Object.entries({visible,hidden,restored}))writeFileSync(out+'/'+name+'-'+view+'-paired-'+kind+'.png',Buffer.from(data.split(',')[1],'base64'));
   console.log(name,view,'paired actual projected paint',JSON.stringify(metrics));
   assert.ok(metrics.projected.every(p=>p[2]>-1&&p[2]<1)&&metrics.footprint>45,'actual decal is in view');
   assert.ok(metrics.stable>=metrics.footprint*.98,'restored render matches visible render in actual decal footprint');
   assert.ok(metrics.warmChanged>45,`actual projected warm paint visible on ${name} ${view} (${metrics.warmChanged} changed pixels)`);
  }
 }
 const stat=out?await page.evaluate(()=>new Promise(resolve=>{const hooks=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===10){hooks.splice(hooks.indexOf(sample),1);resolve({ms:ms.slice(3),render:{...window.__info}})}};hooks.push(sample);})):null;

 console.log(name,enabled,JSON.stringify({requests,walkEnd:state.walkEnd,clearance:state.clearance,drySamples:state.dry.length,meshes:state.meshes,signs:state.signs,obstacles:state.obstacles.length,routeLength:state.sig.route.length,junction:state.sig.junction,roadO:state.sig.roadO,routeStart:state.sig.routeStart,frameMedianMs:stat?med(stat.ms):null,render:stat?.render}));
 if(enabled){
   await page.evaluate(()=>{
     const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
     const p=park.localToWorld(c.P.pos.clone().set(0,0,2)),face=park.localToWorld(c.P.pos.clone().set(0,0,18));
     if(!window.__walkTo(p.x,p.z,face))throw Error('native park entry');
     c.input.yp.yaw=Math.atan2(p.x-face.x,p.z-face.z);
   });
   await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
   const reach=threshold=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone());return p.z>Math.min(threshold,window.__estate.beach.walkEnd-1)&&Math.abs(p.x)<1&&c.P.onGround};
   if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reach,15,{timeout:90000});await page.waitForFunction(reach,30,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   }else{await page.keyboard.down('w');try{await page.waitForFunction(reach,15,{timeout:90000});await page.waitForFunction(reach,30,{timeout:90000})}finally{await page.keyboard.up('w')}}
   console.log(name,"actual native parking-to-path walk passed");
   await page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=c.P.pos,face=park.localToWorld(p.clone().set(0,0,4));c.input.yp.yaw=Math.atan2(p.x-face.x,p.z-face.z);});
   const returned=()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone());return p.z<12&&Math.abs(p.x)<1&&c.P.onGround};
   if(mobile){const b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(returned,null,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
   else{await page.keyboard.down('w');try{await page.waitForFunction(returned,null,{timeout:90000});}finally{await page.keyboard.up('w');}}
   console.log(name,'native return to parking passed');

   // Actual adjacent waterfront gameplay remains reachable; no commerce triggered.
   await page.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;if(!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20}))throw Error('dock tip spawn failed')});
   const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});
   if(mobile)await fish.tap();else{await fish.focus();await page.keyboard.press('Enter');}
   const aim=page.locator('#fGo');await aim.waitFor({state:'visible',timeout:12000});
   if(mobile)await aim.tap();else{assert.equal(await page.evaluate(()=>document.activeElement.id),'fGo');await page.keyboard.press('Enter');}
   // The existing aim phase intentionally has no Stop fishing button. Cast
   // into the water, then use the actual pre-hook Reel in action to cancel.
   const cancel=page.locator('#fStop');await cancel.waitFor({state:'visible',timeout:12000});
   if(mobile)await cancel.tap();else{await cancel.focus();await page.keyboard.press('Enter');}
   await page.locator('#fUI').waitFor({state:'hidden',timeout:12000});
   console.log(name,'native parking-to-path walk and real fishing cast/cancel passed');
 }
 assert.deepEqual(errors,[]);
 }finally{await ctx.close();}
 }
}
}finally{await browser.close();}
