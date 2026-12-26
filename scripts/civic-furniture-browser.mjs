// Paired actual city renderer and native walk; static offline fixtures only.
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const sha256=body=>createHash('sha256').update(body).digest('hex');
// The HTTP server overrides these JS URLs with independently refreshed XRPL
// and Launchpad snapshots. Match the exact committed inputs on both pages,
// not merely the random seed; all other city renderer and native inputs are real.
const snapshots=new Map(['/data.js','/launchpad.js'].map(path=>[path,readFileSync(new URL('../client'+path,import.meta.url))]));
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const shots=process.env.FURNITURE_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
try{
for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
 let prior,priorColors,priorPhysical;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   let delayedVending=false;
   await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});if(!enabled&&u.pathname.endsWith('/assets/props/vending.gltf')){await r.request().frame().page().waitForFunction(()=>window.__streetProps,null,{timeout:90000,polling:100});delayedVending=true;}return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;}});
   // Force both real static-prop startup orders: base page stalls only the
   // vending asset until street furniture exists; art page holds furniture
   // until the original shop prop renderer commits. No fake colliders.
   // Also force the previously failing tavern startup order: on the art page, the
   // tavern's existing 500 ms boot poll resumes after the base scene is ready.
   // Do not replace any module or layout: production citylife must wait for
   // this real tavern's collider claim before allocating civic lots.
   if(enabled)await ctx.addInitScript(()=>{
     const later=window.setTimeout.bind(window);window.__civicBarDelayed=false;
     window.setTimeout=function(fn,ms,...args){
       if(ms===400&&!window.__civicFurnitureDelayed&&new Error().stack.includes('/js/streetprops.js:')){
         window.__civicFurnitureDelayed=true;
         const afterProps=()=>window.__cityProps?.ready?later(fn,0,...args):later(afterProps,100);
         return later(afterProps,100);
       }
       if(ms===500&&!window.__civicBarDelayed&&new Error().stack.includes('/js/ember-bar-building.mjs:')){
         window.__civicBarDelayed=true;
         const afterReady=()=>window.__ready?later(fn,750,...args):later(afterReady,100);
         return later(afterReady,100);
       }
       return later(fn,ms,...args);
     };
   });
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   const loadedSnapshots=[...snapshots].map(async ([path,body])=>{
     const response=await page.waitForResponse(r=>new URL(r.url()).origin===base&&new URL(r.url()).pathname===path);
     assert.equal(response.status(),200);
     const actual=sha256(await response.body()),expected=sha256(body);
     assert.equal(actual,expected,'exact committed snapshot '+path);
     return [path,actual];
   });
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.42&embervista=1&emberharbor=1&emberfurniture='+(enabled?1:0),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__streetProps&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   console.log('committed world snapshots',label,enabled,JSON.stringify(await Promise.all(loadedSnapshots)));
   if(enabled)assert.equal(await page.evaluate(()=>window.__civicBarDelayed),true,'exercised deferred tavern boot');
   if(enabled)assert.equal(await page.evaluate(()=>window.__civicFurnitureDelayed),true,'exercised props-first furniture boot');
   else assert.ok(delayedVending,'exercised furniture-first delayed vending asset');
   assert.equal(await page.evaluate(()=>window.__emberBarBuilding?.ready),true,'real tavern constructed before civic placement');
   const state=await page.evaluate(async touch=>{
    const THREE=await import('/vendor/three/build/three.module.min.js'),c=window.__city,grp=c.S.getObjectByName('streetprops');
    const point=p=>[p.x,p.y??0,p.z].map(v=>+v.toFixed(6));
    const meshes=grp.children.map(m=>{const g=m.geometry;
      // The adopted single portico is a bounded standalone Mesh instead of
      // a batch instance. Preserve every original transform/geometry check.
      m.updateMatrix();return{
      name:m.name,count:m.count??1,matrix:m.isInstancedMesh?[...m.instanceMatrix.array]:m.matrix.toArray(),index:g.index?[...g.index.array]:null,
      position:[...g.attributes.position.array],normal:g.attributes.normal?[...g.attributes.normal.array]:null,uv:g.attributes.uv?[...g.attributes.uv.array]:null,
      color:g.attributes.color?[...g.attributes.color.array]:null,triangles:(g.index?g.index.count:g.attributes.position.count)/3,
      physical:{roughness:m.material.roughness??null,metalness:m.material.metalness??null,envMapIntensity:m.material.envMapIntensity??null},vertexColors:m.material.vertexColors,mat:m.material.type,depthWrite:m.material.depthWrite,blend:m.material.blending
    }});
    const colliders=c.colliders.map(p=>[p.x,p.z,p.r,p.h].map(n=>Number.isFinite(n)?+n.toFixed(6):null)).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
    const streets=c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]);
    const skate=window.__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
    const rails=window.__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
    const tree=grp.getObjectByName('streetprop-planter');if(!tree?.count)throw Error('no street planter visible');
    const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
    function world(local,p,q){return new THREE.Vector3(...local).applyQuaternion(q).add(p)}
    const candidates=[];
    for(let i=0;i<tree.count;i++){
      tree.getMatrixAt(i,m);m.decompose(p,q,s);
      const start=world([-2.4,0,-2.25],p,q),end=world([.6,0,-2.25],p,q);
      let safe=true;
      for(let k=0;k<7;k++){const a=start.clone().lerp(end,k/6);if(c.isCitySurfaceWet(a.x,a.z)||Math.abs(c.groundAt(a.x,a.z,3))>.15||c.colliders.some(o=>o.r>0&&Math.hypot(a.x-o.x,a.z-o.z)<o.r+.55)){safe=false;break;}}
      if(safe)candidates.push({i,p:p.clone(),q:q.clone(),start,end});
    }
    candidates.sort((a,b)=>a.p.lengthSq()-b.p.lengthSq()||a.i-b.i);
    if(!candidates.length)throw Error('no original planter with a walkable sidewalk');
    const a=candidates[0],target=world([0,1.35,0],a.p,a.q),camera=world(touch?[2.8,2.4,-4.4]:[3.6,2.7,-5.3],a.p,a.q);
    c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(camera);c.orbit.update();c.C.updateMatrixWorld(true);
    return {meshes,colliders,streets,skate,rails,counts:window.__streetProps,view:{i:a.i,start:point(a.start),end:point(a.end),camera:point(c.C.position),target:point(c.orbit.target)}};
   },touch);
   assert.ok(state.counts.total>0&&state.counts.counts.planter>0);
   const colors=state.meshes.map(m=>[m.name,m.color]);
   const physical=state.meshes.map(m=>[m.name,m.physical]);
   for(const [name,p] of physical){if(/streetprop-(?:planter|bench|plaza)$/.test(name))assert.deepEqual(p,enabled?{roughness:.90,metalness:.06,envMapIntensity:.68}:{roughness:.55,metalness:.35,envMapIntensity:1});}
   const signature={...state,meshes:state.meshes.map(({color,physical,...m})=>m)};
   if(prior){
    assert.deepEqual(signature,prior,'all street prop geometry, transforms, counts, physics, skate pieces/rails, road geometry and view remain exact');
    const get=(arr,name)=>arr.find(m=>m[0]===name)[1];
    for(const type of ['planter','bench','lamp'])if(colors.some(m=>m[0]==='streetprop-'+type))assert.notDeepEqual(get(colors,'streetprop-'+type),get(priorColors,'streetprop-'+type));
    for(const type of ['shelterGlass','flames'])if(colors.some(m=>m[0]==='streetprop-'+type))assert.deepEqual(get(colors,'streetprop-'+type),get(priorColors,'streetprop-'+type));
    for(const [name,p] of physical)if(!/streetprop-(?:planter|bench|plaza)$/.test(name))assert.deepEqual(p,get(priorPhysical,name));
   }
   prior=signature;priorColors=colors;priorPhysical=physical;
   const stats=await page.evaluate(()=>new Promise(resolve=>{const hook=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===19){hook.splice(hook.indexOf(sample),1);resolve({ms:ms.slice(6),render:{...window.__info},memory:{...window.__city.R.info.memory}})}};hook.push(sample)}));
   if(shots)await page.screenshot({path:shots+'/'+label+'-'+(enabled?'after':'before')+'.png'});
   console.log(JSON.stringify({label,enabled,count:state.counts,view:state.view,modelTri:state.meshes.map(m=>[m.name,m.triangles,m.count]),colliders:state.colliders.length,skatePieces:state.skate.length,skateRails:state.rails.length,frameMedianMs:median(stats.ms),render:stats.render,memory:stats.memory}));
   if(enabled){
    const {start,end}=state.view;
    await page.evaluate(({start,end})=>{if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('native sidewalk spawn failed')},{start,end});
    await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
    const initial=await page.evaluate(()=>window.__city.P.pos.toArray());
    if(touch){
      const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=width&&joy.y+joy.height<=height);
      const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,initial,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,initial,{timeout:30000});}finally{await page.keyboard.up('KeyW')}}
    const final=await page.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.abs(final[1])<.2);console.log('native sidewalk walk',label,initial,final);
   }
   assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
 }
}
}finally{await browser.close()}
