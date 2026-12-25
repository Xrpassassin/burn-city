// Actual desktop and touch game, cold baseline versus optional one-plaza finish.
// No network assets or real wallet actions. Preserve every authored position,
// road and skate piece; prove actual day/night screenshots and native walking.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.COURTYARD_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({...(process.env.COURTYARD_CHROMIUM?{executablePath:process.env.COURTYARD_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const configs=[['desktop',960,640,false,'medium'],['phone',390,844,true,'low']];
try{for(const [name,w,h,mobile,q] of configs){
 let before;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|^streetprops\s/.test(m.text()))errors.push(m.text())});
   const url=new URL(base);url.search=new URLSearchParams({q,synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',embervista:'1',emberfurniture:'1'});
   if(enabled||mobile)url.searchParams.set('embercourtyard',enabled?'1':'0');
   await page.goto(url.href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__streetProps?.total&&window.__cityLife?.ready&&window.__cityProps?.ready&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   const state=await page.evaluate(async enabled=>{
    const {pocketCourtyardIndex,pocketCourtyardApproach,pocketCourtyardApproachCandidates,COURTYARD_ROAD_PAD}=await import('/js/street-prop-art.mjs');
    const {layoutShops,shopPropFootprints}=await import('/js/cityprops-core.mjs');
    const THREE=await import('/vendor/three/build/three.module.min.js'),c=window.__city,grp=c.S.getObjectByName('streetprops');
    const court=grp.getObjectByName('streetprop-pocket-courtyard'),plaza=grp.getObjectByName('streetprop-plaza');
    const rounded=n=>Math.round(n*1000)/1000,point=p=>[p.x,p.y??0,p.z].map(rounded);
    const shopProps=shopPropFootprints(layoutShops(window.__cityLife?.shops));
    const block=(x,z)=>{
     if(window.__onRoad(x,z,COURTYARD_ROAD_PAD))return 'asphalt-margin';
     if(c.isCitySurfaceWet(x,z))return 'wet';
     if(Math.abs(c.groundAt(x,z,3))>.15)return 'raised-ground';
     const coll=c.colliders.find(o=>o.r>0&&Math.hypot(x-o.x,z-o.z)<o.r+.55);if(coll)return 'collider:'+JSON.stringify([rounded(coll.x),rounded(coll.z),rounded(coll.r)]);
     if(shopProps.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+.55))return 'shop-prop';
     return null;
    };
    const clear=(x,z)=>!block(x,z);
    const list=[],m=new THREE.Matrix4();
    for(let i=0;i<(plaza?.count??0);i++){plaza.getMatrixAt(i,m);const a=m.elements;list.push({x:a[12],z:a[14],yaw:Math.atan2(a[8],a[10])});}
    const selected=court?{x:court.position.x,z:court.position.z,yaw:court.rotation.y}:list[pocketCourtyardIndex(list,p=>pocketCourtyardApproach(p,clear))];
    if(!selected){
      const diagnostic=list.map(p=>({plaza:[rounded(p.x),rounded(p.z),rounded(p.yaw)],routes:pocketCourtyardApproachCandidates(p).map(({start,end})=>{
        const causes=[];for(let i=0;i<=18;i++){const x=start.x+(end.x-start.x)*i/18,z=start.z+(end.z-start.z)*i/18,b=block(x,z);if(b&&!causes.includes(b))causes.push(b);}
        return {start:point(start),end:point(end),causes};
      })}));
      throw Error('no existing accessible pocket plaza: '+JSON.stringify({tier:c.TIER,counts:window.__streetProps.counts,diagnostic}));
    }
    if(court)list.push(selected);
    const approach=pocketCourtyardApproach(selected,clear);
    if(!approach)throw Error('existing sidewalk approach not clear');
    const placements=list.map(p=>[rounded(p.x),rounded(p.z),rounded(Math.sin(p.yaw)),rounded(Math.cos(p.yaw))]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const {x,z,yaw}=selected,cs=Math.cos(yaw),sn=Math.sin(yaw);
    const world=(lx,y,lz)=>new THREE.Vector3(x+lx*cs+lz*sn,y,z-lx*sn+lz*cs);
    const focus=world(0,.72,.45),eye=world(4,3.6,-6.2);
    c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
    const trimesh=g=>(g.index?g.index.count:g.attributes.position.count)/3;
    const meshSig=grp.children.filter(o=>o!==court&&o!==plaza).map(o=>[o.name,o.count,[...o.instanceMatrix.array],trimesh(o.geometry)]);
    let bounds=null;if(court){court.geometry.computeBoundingBox();bounds=[court.geometry.boundingBox.min.toArray(),court.geometry.boundingBox.max.toArray()];}
    const colliders=c.colliders.map(o=>[o.x,o.z,o.r,o.h].map(n=>Number.isFinite(n)?rounded(n):null)).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
    const streets=c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]);
    const pieces=window.__skate.pieces.map(({kind,type,x,z,yaw,w,d,h,grind})=>({kind,type,x,z,yaw,w,d,h,grind})).sort((a,b)=>a.x-b.x||a.z-b.z||String(a.kind).localeCompare(String(b.kind)));
    const rails=window.__skate.rails.map(({kind,ax,az,bx,bz,y,y2})=>({kind,ax,az,bx,bz,y,y2})).sort((a,b)=>a.ax-b.ax||a.az-b.az||String(a.kind).localeCompare(String(b.kind)));
    const probes=[];for(const lx of [-3,-1.3,0,1.3,3])for(const lz of [-2.3,-1.1,0,1,2.9]){const p=world(lx,0,lz);probes.push([rounded(c.groundAt(p.x,p.z,2)),window.__onRoad(p.x,p.z),c.isCitySurfaceWet(p.x,p.z)]);}
    return {enabled:!!court,placements,selected:[rounded(x),rounded(z),rounded(sn),rounded(cs)],approach:{start:point(approach.start),end:point(approach.end)},camera:point(c.C.position),target:point(c.orbit.target),meshSig,colliders,streets,pieces,rails,probes,counts:window.__streetProps.counts,total:window.__streetProps.total,draws:grp.children.length,triangles:grp.children.reduce((n,o)=>n+trimesh(o.geometry)*(o.count??1),0),bound:bounds,courtTriangles:court?trimesh(court.geometry):0};
   },enabled);
   assert.equal(state.enabled,enabled,'one preview only when explicitly enabled');
   assert.ok(state.counts.plaza>0);
   if(enabled){
     const sig=o=>{const {enabled,draws,triangles,bound,courtTriangles,...keep}=o;return keep;};
     assert.deepEqual(sig(state),sig(before),'all authored transforms, original placements, geometry probes, roads, street furniture, physics and skate pieces remain unchanged');
     assert.ok(state.draws>=before.draws&&state.draws<=before.draws+1);
     assert.ok(state.courtTriangles<3000&&state.triangles-before.triangles<2500);
     assert.ok(state.bound[0][0]>=-3.02&&state.bound[1][0]<=3.02&&state.bound[0][2]>=-2.45&&state.bound[1][2]<=2.91&&state.bound[0][1]>=-.001&&state.bound[1][1]<=1.49);
   }else before=state;
   for(const [label,day] of [['day',1],['night',0]]){
     await page.evaluate(day=>document.getElementById('tod').value=day,day);
     await page.waitForFunction(day=>window.__city.U.day.value===day,day,{timeout:30000});
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     if(shots)await page.screenshot({path:shots+'/'+name+'-'+label+'-'+(enabled?'after':'before')+'.png'});
     const render=await page.evaluate(()=>{const c=window.__city,gl=c.R.getContext(),ms=[];for(let i=0;i<3;i++){gl.finish();const t=performance.now();c.comp.render();gl.finish();ms.push(performance.now()-t)}return {samples:ms,render:{...window.__info}}});
     console.log(name,label,enabled,JSON.stringify({scene:state.selected,approach:state.approach,draws:state.draws,triangles:state.triangles,courtTriangles:state.courtTriangles,bounds:state.bound,frameMedianMs:median(render.samples),render:render.render}));
   }
   if(enabled){
     // Approach starts on the existing dry ground; actual keyboard/touch
     // input then traverses the sampled route, without teleporting.
     const {start,end}=state.approach;
     await page.evaluate(({start,end})=>{if(!window.__walkTo(start[0],start[2],{x:end[0],z:end[2]}))throw Error('native approach setup');},{start,end});
     await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
     const origin=await page.evaluate(()=>window.__city.P.pos.toArray());
     const reached=({origin,end})=>{const p=window.__city.P.pos,dx=end[0]-origin[0],dz=end[2]-origin[2],L=Math.hypot(dx,dz);return ((p.x-origin[0])*dx+(p.z-origin[2])*dz)/L>2.4&&Math.abs((p.x-origin[0])*dz-(p.z-origin[2])*dx)/L<.8&&window.__city.P.onGround&&!window.__onRoad(p.x,p.z,-1.8)&&!window.__city.isCitySurfaceWet(p.x,p.z);};
     if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b&&b.x>=0&&b.y>=0&&b.x+b.width<=w&&b.y+b.height<=h);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reached,{origin,end},{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
     }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(reached,{origin,end},{timeout:90000});}finally{await page.keyboard.up('KeyW');}}
     const final=await page.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.abs(final[1])<.2);
     console.log(name,'native existing courtyard approach walk passed',origin,final);
   }
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}}finally{await browser.close();}
