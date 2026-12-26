// Native scene regression: actual decorative waterfront fleet, not a second
// traffic system. The licensed asset is fetched once and reused by road cars.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const out=process.env.BEACH_FLEET_SHOTS;if(out)mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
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
 await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.4&embervista=1&emberharbor=1&emberpierrails=1&emberbeachfleet='+(enabled?1:0),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(enabled=>{
   const c=window.__city,park=c?.S.getObjectByName('city-beach-parking');
   return window.__ready&&window.__estate?.beach?.placementFound&&window.__fishWorld&&window.__cityScene==='xrpl'&&
      window.__traffic?.ready&&c.S.getObjectByName('street-fleet-0')&&Boolean(park?.getObjectByName('beach-fleet-preview'))===enabled&&
      document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden';
 },enabled,{timeout:180000});
 const state=await page.evaluate(mobile=>{
   const c=window.__city,e=window.__estate,park=c.S.getObjectByName('city-beach-parking');
   const focus=park.localToWorld(c.P.pos.clone().set(0,.1,9));
   const eye=park.localToWorld(c.P.pos.clone().set(mobile?11:18,mobile?7:9,-19));
   c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
   const p3=p=>p.toArray().map(v=>+v.toFixed(6));
   const dry=[],paths=[];
   for(const x of [-21,-10,0,10,21])for(const z of [-10.5,0,10.5,26]){
     const p=park.localToWorld(c.P.pos.clone().set(x,.1,z));
     dry.push([!e.inLake(p.x,p.z),!e.inCityIsland(p.x,p.z),e.beach.contains(p.x,p.z),c.groundAt(p.x,p.z,99)]);
   }
   const obstacles=c.colliders.filter(o=>o.r>0&&e.beach.contains(o.x,o.z,o.r+.5)).map(o=>[o.x,o.z,o.r]);
   for(const p of e.beach.route)paths.push([+p.x.toFixed(6),+p.z.toFixed(6),!e.inLake(p.x,p.z)]);
   const meshes=park.children.filter(x=>x.isMesh).map(m=>[m.name,m.material.color.getHex(),m.geometry.index.count/3]);
   const fleet=park.getObjectByName('beach-fleet-preview');
   let fleetInfo=null;
   if(fleet){
     const a=fleet.geometry.attributes.position;fleet.geometry.computeBoundingBox();
     const buckets=Array.from({length:6},()=>({n:0,low:[Infinity,Infinity,Infinity],high:[-Infinity,-Infinity,-Infinity]}));
     for(let j=0;j<a.count;j++){
       const x=a.getX(j),y=a.getY(j),z=a.getZ(j),i=Math.round(x/6.2+2.5),b=buckets[i];
       if(!b)throw Error('vertex escaped parking lot');
       b.n++;for(const [k,v] of [x,y,z].entries()){b.low[k]=Math.min(b.low[k],v);b.high[k]=Math.max(b.high[k],v);}
     }
     fleetInfo={triangles:fleet.geometry.index.count/3,buckets,vertexColors:fleet.material.vertexColors,networkOwned:fleet.userData.traffic??false};
   }
   const moving=c.S.getObjectByName('beach-arrival-preview');
   return {sig:{park:p3(park.position),yaw:park.rotation.y,camera:p3(c.C.position),target:p3(focus),route:paths,dry,obstacles},meshes,fleetInfo,moving:!!moving,q:c.TIER};
 },mobile);
 assert.equal(requests,1,'single shared licensed asset request in either flag state');
 assert.equal(state.sig.obstacles.length,0,'no solid props introduced into park or beach path');
 assert.ok(state.sig.route.every(p=>p[2]));
 assert.equal(state.q,q);
 if(enabled){
   assert.deepEqual(state.sig,original.sig,'matched camera, route, parking coordinates, deck/terrain samples and all collision constraints');
   assert.equal(state.meshes.length,original.meshes.length-2,'three paint batches replaced by one static fleet draw');
   assert.ok(state.fleetInfo?.vertexColors&&!state.fleetInfo.networkOwned);
   assert.ok(state.fleetInfo.triangles<9000);
   assert.equal(state.fleetInfo.buckets[2].n,0,'existing free bay remains clear');
   for(const [i,b] of state.fleetInfo.buckets.entries())if(i!==2){
     const x=(i-2.5)*6.2;
     assert.ok(b.n>100);
     assert.ok(b.low[0]>=x-1.25-1e-5&&b.high[0]<=x+1.25+1e-5&&b.low[2]>=-6.2-1e-5&&b.high[2]<=-1.8+1e-5,'no new vehicle footprint');
     assert.ok(Math.abs(b.low[1]-.085)<1e-5&&b.high[1]<=1.545+1e-5,'grounded tyres and bounded height');
   }
   assert.equal(state.moving,!mobile,'existing medium-quality arrival retained, not added to low');
 }else{assert.equal(state.fleetInfo,null);assert.equal(state.moving,false);original=state;}
 const stat=out?await page.evaluate(()=>new Promise(resolve=>{const hooks=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===10){hooks.splice(hooks.indexOf(sample),1);resolve({ms:ms.slice(3),render:{...window.__info}})}};hooks.push(sample);})):null;
 if(out)await page.screenshot({path:out+'/'+name+'-'+(enabled?'after':'before')+'.png'});
 console.log(name,enabled,JSON.stringify({requests,meshes:state.meshes,fleetInfo:state.fleetInfo,moving:state.moving,frameMedianMs:stat?med(stat.ms):null,render:stat?.render,sig:state.sig}));
 if(enabled){
   await page.evaluate(()=>{
     const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
     const p=park.localToWorld(c.P.pos.clone().set(0,0,2)),face=park.localToWorld(c.P.pos.clone().set(0,0,18));
     if(!window.__walkTo(p.x,p.z,face))throw Error('native park entry');
     c.input.yp.yaw=Math.atan2(p.x-face.x,p.z-face.z);
   });
   await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
   const reach=()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone());return p.z>14&&Math.abs(p.x)<1&&c.P.onGround};
   if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reach,null,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   }else{await page.keyboard.down('w');try{await page.waitForFunction(reach,null,{timeout:90000})}finally{await page.keyboard.up('w')}}
   console.log(name,"actual native parking-to-path walk passed");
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
