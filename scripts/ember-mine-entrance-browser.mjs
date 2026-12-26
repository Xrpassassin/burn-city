import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {MINE_TRIP} from '../client/mine/city-return.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shots=process.env.MINE_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const query='q=low&noguide=1&citysrv='+encodeURIComponent(base)+'&debug=1&mode=explore&pos=104,5,.4&tod=0.03';
let canonicalSite=null;
try{for(const [name,w,h,mobile] of [['desktop',960,700,false],['phone',390,844,true]]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const page=await ctx.newPage(),faults=[];
 page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
 const ready=()=>page.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityWanted.canLeaveForPractice,null,{timeout:120000});
 if(!mobile){for(const rollback of ['&mineportal=0','&mine=0&mineportal=1']){await page.goto(base+'/?'+query.replace('q=low','q=medium')+rollback,{waitUntil:'domcontentloaded'});await ready();assert.equal(await page.evaluate(()=>!!window.__city.S.getObjectByName('ember-mine-entrance')||window.__city.colliders.some(c=>c.mineRock)),false,'explicit rollback clears mesh and collider');assert.equal(await page.evaluate(()=>!!window.__burnExperienceRegistry.get('ember-mine')?.available),rollback.includes('mineportal=0'));}}

 await page.goto(base+'/?'+query.replace('q=low',mobile?'q=low':'q=medium'),{waitUntil:'domcontentloaded'});await ready();
 const site=await page.evaluate(()=>window.__mineEntranceSite);assert.ok(site,'actual connected dry site found');
 assert.equal(await page.evaluate(()=>window.__city.TIER),mobile?'low':'medium');
 if(canonicalSite)assert.deepEqual(site,canonicalSite,'same site on desktop medium and touch low');else canonicalSite=site;
 const state=await page.evaluate(async()=>{const THREE=await import('/vendor/three/build/three.module.min.js');const s=window.__mineEntranceSite,c=window.__city,root=c.S.getObjectByName('ember-mine-entrance');
 const rock=root?.getObjectByName('ember-mine-mountain'),material=rock?.material,attr=rock?.geometry.attributes;
 const co=c.colliders.find(o=>o.mineRock&&o.x===s.center.x&&o.z===s.center.z),ray=new THREE.Raycaster();
 const rays=[];root.updateMatrixWorld(true);
 for(let i=0;i<48;i++)for(const f of [.22,.55,.86]){
  const a=i*Math.PI/24,p=root.localToWorld(new THREE.Vector3(Math.sin(a)*s.radius*f,40,Math.cos(a)*s.radius*f));
  ray.set(p,new THREE.Vector3(0,-1,0));const hit=ray.intersectObject(rock)[0],h=co.mineRock.heightAt(p.x,p.z);
  rays.push({h,mesh:hit?.point.y,error:hit?Math.abs(hit.point.y-h):null});
 }
 const h=(x,z)=>{const p=root.localToWorld(new THREE.Vector3(x,0,z));return co.mineRock.heightAt(p.x,p.z)};
 let triangles=0,meshes=0;root?.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);}});
 return {triangleCollisionSamples:rays.length,triangleCollisionError:Math.max(...rays.map(r=>r.error??Infinity)),asymmetry:Math.abs(h(s.radius*.55,0)-h(-s.radius*.55,0)),triangles,meshes,rockTriangles:rock?.geometry.index.count/3,normals:attr?.normal.count===attr?.position.count,uvs:attr?.uv.count===attr?.position.count,
 texture:material?.map?.image.width,oneTile:material?.map===material?.bumpMap&&material?.map===material?.emissiveMap,emissive:material?.emissiveIntensity,
 visible:root?.visible,children:root?.children.length,road:window.__onRoad(s.road.x,s.road.z),collisions:c.colliders.filter(o=>o.x===s.center.x&&o.z===s.center.z&&o.h>0).map(o=>({r:o.r,h:o.h})),
 roadClear:!window.__onRoad(s.center.x,s.center.z,s.radius),pathClear:s.path.every(p=>!window.__onRoad(p.x,p.z,p.r))};});
 assert.ok(state.visible&&state.children>=7&&state.road&&state.roadClear&&state.pathClear);
 assert.equal(state.collisions.length,1);
 assert.deepEqual(state.collisions,[{r:site.radius,h:16.5}]);
 assert.equal(state.meshes,7);assert.equal(state.triangles,1298);assert.equal(state.rockTriangles,960);
 assert.equal(state.triangleCollisionSamples,144);assert.ok(state.triangleCollisionError<.0001&&state.asymmetry>4.5,'actual mesh rays match collider and asymmetric shoulders');
 assert.ok(state.normals&&state.uvs&&state.oneTile&&state.texture===256&&state.emissive===.27);
 // Matching actual view from the opposite side of the connected road, in
 // night and daylight. Pure visual camera fixture; native walking below
 // still starts on the original connected street edge.
 await page.evaluate(()=>{const s=window.__mineEntranceSite,c=window.__city;const x=s.road.x+s.front.x*4.3,z=s.road.z+s.front.z*4.3;
 if(!window.__walkTo(x,z,s.center))throw Error('street view fixture');c.input.yp.pitch=.12;});
 // The actual explore camera eases toward its new pose after __walkTo. Do
 // not compare two different points along that easing curve under slow WebGL.
 // Wait for measured camera position and orientation to settle, without
 // resetting the game camera or changing the rendering path.
 const settleCamera=async()=>{
  await page.evaluate(()=>{window.__mineCameraSettled=null;});
  await page.waitForFunction(()=>{
   const c=window.__city;if(!c?.P?.onGround||window.__exploreLock?.())return false;
   const pose=[...c.C.position.toArray(),...c.C.quaternion.toArray(),...c.P.pos.toArray()];
   const prev=window.__mineCameraSettled,delta=prev?Math.hypot(...pose.map((v,i)=>v-prev.pose[i])):Infinity;
   const streak=Number.isFinite(delta)&&delta<.002?(prev?.streak||0)+1:0;
   window.__mineCameraSettled={pose,streak};return streak>=6;
  },null,{timeout:60000,polling:'raf'});
 };
 const sample=()=>page.evaluate(()=>new Promise(resolve=>{const hooks=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();
 const f=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===10){hooks.splice(hooks.indexOf(f),1);const c=window.__city,s=window.__mineEntranceSite;
 const v=c.P.pos.clone().set(s.center.x,7,s.center.z).project(c.C);resolve({ms:ms.slice(3).sort((a,b)=>a-b)[3],render:{...window.__info},day:c.U.day.value,projection:v.toArray(),camera:c.C.position.toArray(),orientation:c.C.quaternion.toArray(),player:c.P.pos.toArray()});}};hooks.push(f);}));
 await settleCamera();const night=await sample();assert.ok(Math.abs(night.day-.03)<.001&&Number.isFinite(night.ms)&&night.ms>0&&night.render.calls>0);assert.ok(night.projection.every(Number.isFinite)&&Math.abs(night.projection[0])<.9&&Math.abs(night.projection[1])<.95,'facade is actually visible in road view');
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-road-night.png'});
 await page.evaluate(()=>{document.querySelector('#tod').value='0.65';});await settleCamera();const day=await sample();assert.ok(Math.abs(day.day-.65)<.001&&Number.isFinite(day.ms)&&day.ms>0&&day.render.calls>0);assert.ok(Math.hypot(...night.camera.map((v,i)=>v-day.camera[i]))<.15&&Math.min(Math.hypot(...night.orientation.map((v,i)=>v-day.orientation[i])),Math.hypot(...night.orientation.map((v,i)=>v+day.orientation[i])))<.005&&Math.hypot(...night.player.map((v,i)=>v-day.player[i]))<.02,'matched actual night and day camera/pose: '+JSON.stringify({night,day}));
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-road-day.png'});
 await page.evaluate(()=>{document.querySelector('#tod').value='0.03';window.__city.input.yp.pitch=0;});
 console.log(name,'matched road facade night/day',JSON.stringify({night,day,state}));
 // Native walking starts on the connected street edge, never at the entrance.
 await page.evaluate(()=>{const s=window.__mineEntranceSite;if(!window.__walkTo(s.walkStart.x,s.walkStart.z,s.approach))throw Error('street starting fixture');});
 await page.waitForFunction(()=>window.__city.P.onGround&&!window.__exploreLock?.());
 const near=()=>window.__city.P.near?.label==='Enter Ember Mine · free practice';
 assert.equal(await page.evaluate(near),false);
 let cdp,touch;
 const down=async(reverse=false)=>{if(!mobile)return page.keyboard.down(reverse?'s':'w');const b=await page.locator('#joy').boundingBox();assert.ok(b);touch={x:b.x+b.width/2,y:b.y+b.height/2};cdp=await ctx.newCDPSession(page);
 assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,touch),'joy');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touch.x,y:touch.y+(reverse?34:-34)}]});};
 const up=async(reverse=false)=>mobile?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):page.keyboard.up(reverse?'s':'w');
 await down();try{await page.waitForFunction(near,null,{timeout:90000});}finally{await up();}
 await page.waitForFunction(near);
 assert.equal(new URL(page.url()).pathname,'/','walking did not enter');
 assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
 // Real collision: walk into the rock boundary, then back away to use the portal.
 const radial=()=>{const s=window.__mineEntranceSite,p=window.__city.P.pos;return Math.hypot(p.x-s.center.x,p.z-s.center.z);};
 await down();try{await page.waitForFunction(()=>{const s=window.__mineEntranceSite,p=window.__city.P.pos;return Math.hypot(p.x-s.center.x,p.z-s.center.z)<=s.radius+.36&&Math.abs(p.y)<.1;},null,{timeout:90000});}finally{await up();}
 assert.ok(await page.evaluate(radial)>=site.radius+.345,'real movement stopped at visible quarry face plus .38m avatar clearance');
 assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
 await down(true);try{await page.waitForFunction(near,null,{timeout:90000});}finally{await up(true);}
 await page.waitForFunction(near);
 const capture=()=>page.evaluate(()=>({pos:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch}));
 const before=await capture();assert.ok(Math.hypot(before.pos[0]-site.walkStart.x,before.pos[2]-site.walkStart.z)>2);
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-walk-up.png'});
 if(mobile){const box=await page.locator('#tUse').boundingBox();assert.ok(box);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#tUse')?.id,{x:box.x+box.width/2,y:box.y+box.height/2}),'tUse');}
 await Promise.all([page.waitForURL(u=>u.pathname==='/mine/'&&u.searchParams.has('trip'),{timeout:30000}),mobile?page.locator('#tUse').tap():page.keyboard.press('e')]);
 await page.waitForFunction(()=>window.__mineDebug?.snapshot().draws>0,null,{timeout:30000});
 const saved=await page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),MINE_TRIP);
 assert.ok(Math.hypot(...before.pos.map((n,i)=>n-saved.pose.pos[i]))<.15,'captured actual walking pose');
 const mine=await page.evaluate(()=>window.__mineDebug.snapshot());assert.equal(mine.bag,0);assert.equal(mine.credits,0);assert.equal(mine.tier,0);assert.deepEqual(mine.visuals,{stone:true,pickaxe:true,hubfit:true});assert.equal(mine.pickaxe?.tier,0);assert.equal(mine.renderTextures,1);
 for(const key of ['stone','pickaxe','hubfit'])assert.equal(new URL(page.url()).searchParams.has(key),false,'ordinary physical launch needs no visual flags');
 await Promise.all([page.waitForURL(u=>u.pathname==='/'&&!u.searchParams.has('mineportal')&&!u.searchParams.has('mine'),{timeout:30000}),mobile?page.locator('#city-return').tap():page.locator('#city-return').click()]);
 await ready();const after=await capture();assert.ok(Math.hypot(...saved.pose.pos.map((n,i)=>n-after.pos[i]))<.12);assert.ok(Math.abs(Math.atan2(Math.sin(saved.pose.yaw-after.yaw),Math.cos(saved.pose.yaw-after.yaw)))<.01);
 assert.ok(Math.abs(saved.pose.pitch-after.pitch)<.01);assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);assert.equal(new URL(page.url()).searchParams.has('mineReturn'),false);
 assert.deepEqual(await page.evaluate(()=>window.__mineEntranceSite),site,'same deterministic location after return');
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-walk-return.png'});
 // Native movement across the other exposed slope: start on flat ground
 // (a visual fixture in reserved land), then climb under genuine controls
 // and descend again. No teleport to a simulated surface or synthetic mesh.
 await page.evaluate(()=>{const s=window.__mineEntranceSite,a=-.8,r=s.radius+.55,lx=Math.sin(a)*r,lz=Math.cos(a)*r;
  const x=s.center.x+lx*Math.cos(s.yaw)+lz*Math.sin(s.yaw),z=s.center.z-lx*Math.sin(s.yaw)+lz*Math.cos(s.yaw);
  if(!window.__walkTo(x,z,s.center))throw Error('dry side slope fixture');
 });
 await page.waitForFunction(()=>window.__city.P.onGround&&Math.abs(window.__city.P.pos.y)<.05&&!window.__exploreLock?.());
 await down();try{await page.waitForFunction(()=>window.__city.P.pos.y>1.1&&window.__city.P.onGround,null,{timeout:90000});}finally{await up();}
 await page.waitForFunction(()=>window.__city.P.onGround);
 const climbed=await page.evaluate(()=>{const c=window.__city,o=c.colliders.find(o=>o.mineRock),p=c.P.pos,cam=c.C.position;
  return {player:p.toArray(),surface:o.mineRock.heightAt(p.x,p.z),camera:cam.toArray(),cameraSurface:o.mineRock.heightAt(cam.x,cam.z)};
 });
 assert.ok(climbed.player[1]>1.1&&Math.abs(climbed.player[1]-climbed.surface)<.055,'native walking feet follow actual slope triangles');
 assert.ok(climbed.cameraSurface===null||climbed.camera[1]>=climbed.cameraSurface+.15,'camera stays outside actual rock');
 await page.evaluate(()=>{document.querySelector('#tod').value='0.65';});await settleCamera();
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-slope-day.png'});
 await down(true);try{await page.waitForFunction(()=>{const c=window.__city,o=c.colliders.find(o=>o.mineRock),p=c.P.pos;return o.mineRock.heightAt(p.x,p.z)===null&&p.y<.05&&c.P.onGround;},null,{timeout:90000});}finally{await up(true);}
 const descended=await capture();assert.ok(descended.pos[1]<.05,'native descent to actual ground');
 assert.deepEqual(faults,[]);console.log(name,'native sidewalk walk, explicit USE, no progress on entry, grounded exact one-use return, side-slope ascent and descent',JSON.stringify({site,state,before,after,climbed,descended}));await ctx.close();
}}finally{await browser.close();}
