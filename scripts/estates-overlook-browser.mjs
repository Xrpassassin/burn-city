// Actual public Estates native walk/render proof. No synthetic admission,
// ownership, wallet, presence, state writes, or test-only collision overrides.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.OVERLOOK_SHOTS||'estates-gameplay-preview-output/overlook';
mkdirSync(out,{recursive:true});
const launch=()=>chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage']});
const med=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(const [name,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(r=>!process.env.OVERLOOK_DEVICE||r[0]===process.env.OVERLOOK_DEVICE)){
  let legacy=null;
  for(const enabled of [false,true]){
   const browser=await launch();
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
   const page=await ctx.newPage(),errors=[],writes=[],leaseErrors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();
    if(req.method()!=='GET'&&!/^\/api\/estates\/instance\/(enter|leave|heartbeat)$/.test(u.pathname)){writes.push([req.method(),u.pathname]);return r.abort();}
    return r.continue();
   });
   await page.routeWebSocket(u=>u.host!==new URL(base).host,ws=>ws.close());
   page.on('response',r=>{if(new URL(r.url()).pathname.startsWith('/api/estates/instance/')&&r.status()>=400)leaseErrors.push([new URL(r.url()).pathname,r.status()])});
   const wait=(fn,arg=null,timeout=120000)=>page.waitForFunction(fn,arg,{timeout,polling:100});
   const get=()=>page.evaluate(()=>{const c=__city,a=__estatesIslandLive,r=c.S.getObjectByName('burn-city-estates-island');return{
    p:c.P.pos.toArray().map((v,i)=>i===0?v-650:v),camera:c.C.position.toArray(),yaw:c.input.yp.yaw,pitch:c.input.yp.pitch,active:a.active,root:r.visible,burn:c.N.BURN.group.visible,
    mode:c.getMode(),ground:c.P.onGround,frame:c.R.info.render.frame,manifest:JSON.stringify(a.manifest)
   }});
   const snap=n=>page.screenshot({path:out+'/'+name+'-'+n+'.png'});
   try{
    const flags=new URLSearchParams({noguide:'1',live:'0',q:'low',view:'street',noaegis:'1',synccompile:'1',weather:'clear',tod:'.85',debug:'1'});
    if(!enabled)flags.set('estateoverlook','0');
    await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded',timeout:120000});
    await wait(()=>window.__ready&&window.__city?.R&&window.__estatesIslandLive?.manifest&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,180000);
    const origin=await get();assert.equal(origin.active,false);
    assert.equal(await page.evaluate(()=>__estatesIslandLive.teleportToProperty('family-06')),true);
    await wait(()=>__estatesIslandLive.active&&__city.P.onGround&&__city.S.getObjectByName('burn-city-estates-island').visible);
    const start=await get();assert.ok(Math.abs(start.p[0]-79)<.001&&Math.abs(start.p[2]-58.3)<.001);
    assert.equal(start.burn,false);assert.equal(start.manifest,origin.manifest);
    const actual=await page.evaluate(async()=>{
     const THREE=await import('three'),{createEstatesIslandNavigation}=await import('./js/estates-island-navigation.mjs'),r=__city.S.getObjectByName('burn-city-estates-island'),m=__estatesIslandLive.manifest,n=createEstatesIslandNavigation({manifest:m});
     const old=['lake-overlook-deck','lake-overlook-rail--1','lake-overlook-rail-front--1','lake-overlook-rail-1','lake-overlook-rail-front-1'];
     const row=o=>({name:o.name,pos:o.position.toArray(),type:o.material.type,params:o.geometry.parameters??null,color:o.material.color.getHex(),roughness:o.material.roughness,metalness:o.material.metalness,side:o.material.side,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3,bounds:(o.geometry.computeBoundingBox(),[o.geometry.boundingBox.min.toArray(),o.geometry.boundingBox.max.toArray()]),vertexColors:o.material.vertexColors,daylightGrade:o.material.userData?.pocketCourtGrade?.value??null,emissive:o.material.emissive?.getHex()??null,receive:o.receiveShadow,cast:o.castShadow});
     const terrace=r.getObjectByName('lake-overlook-terrace');let models,batched=false;
     if(terrace)models=[row(terrace)];
     else if(old.every(id=>r.getObjectByName(id)))models=old.map(id=>row(r.getObjectByName(id)));
     else{
      // Mobile may create the island before the actual city static batch pass.
      // Verify the exact old triangle multiset in the actual batched meshes,
      // rather than disabling batching or inventing a different baseline.
      const item=m.landmarks.find(o=>o.id==='lake-overlook'),{x,y,z}=item.position,d=item.dimensions,solids=[];
      const put=(name,x,y,z,w,h,l,color)=>{const g=new THREE.BoxGeometry(w,h,l),mat=new THREE.MeshStandardMaterial({color,roughness:.86,metalness:0,side:THREE.DoubleSide}),mesh=new THREE.Mesh(g,mat);mesh.position.set(x,y,z);mesh.name=name;mesh.updateMatrix();solids.push(mesh);};
      put(old[0],x,y+.1,z,d.width,d.height,d.depth,0x77766e);
      for(const side of [-1,1]){
       put(item.id+'-rail-'+side,x+side*(d.width/2-.15),y+1,z,.18,1.5,d.depth,0x52636a);
       put(item.id+'-rail-front-'+side,x+side*d.width*.25,y+1,z+d.depth/2-.12,d.width*.5,.12,.18,0x52636a);
      }
      const key=(c,a,b,e)=>c+':'+[a,b,e].map(v=>v.toArray().map(k=>Math.round(k*10000)).join(',')).sort().join(';');
      const needed=new Map(),point=new THREE.Vector3(),v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
      function walk(mesh,cb){mesh.updateMatrix();const g=mesh.geometry,a=g.attributes.position,ix=g.index,nn=ix?.count??a.count;for(let i=0;i<nn;i+=3){
       for(let j=0;j<3;j++)v[j].fromBufferAttribute(a,ix?ix.getX(i+j):i+j).applyMatrix4(mesh.matrix);
       cb(key(mesh.material.color.getHex(),...v));
      }}
      for(const o of solids)walk(o,k=>needed.set(k,(needed.get(k)||0)+1));
      let hits=0,containers=0;
      for(const o of r.children){
       if(!o.isMesh||o.isInstancedMesh||!o.geometry?.attributes.position||!o.material?.color||!([0x77766e,0x52636a].includes(o.material.color.getHex())))continue;
       if(o.userData.batched)containers++;
       walk(o,k=>{const n=needed.get(k)||0;if(n>0){needed.set(k,n-1);hits++;}});
      }
      if(hits!==60)throw Error('actual rollback legacy geometry fingerprints missing: '+JSON.stringify({hits,containers,children:r.children.filter(o=>o.material?.color&&[0x77766e,0x52636a].includes(o.material.color.getHex())).map(o=>[o.name,o.userData?.batched,o.geometry?.attributes?.position?.count])}));
      models=solids.map(row);for(const o of solids){o.geometry.dispose();o.material.dispose();}batched=true;
     }
     const samples=[];for(let x=69;x<=81;x+=.25)for(let z=88;z<=100;z+=.25)samples.push(n.isWalkable({x,y:0,z}));
     return {models,batched,signature:{manifest:JSON.stringify(m),lots:m.lots.length,collisions:n.collisionCount,landmarks:n.landmarkColliderCount,samples,route:n.propertyApproach('family-06')}};
    });
    if(!enabled){assert.equal(actual.models.length,5);assert.ok(actual.models.every(x=>x.triangles===12));legacy=actual.models;}
    else{const previous=JSON.parse(readFileSync(out+'/'+name+'-rollback-signature.json','utf8'));assert.deepEqual(actual.signature,previous.signature);assert.deepEqual(legacy,previous.models);assert.equal(actual.models.length,1);assert.equal(actual.models[0].triangles,1488);assert.ok(actual.models[0].vertexColors);assert.equal(actual.models[0].daylightGrade,.62);assert.equal(actual.models[0].emissive,0);}
    const actualFile=out+'/'+name+'-'+(enabled?'candidate':'rollback')+'-signature.json';
    writeFileSync(actualFile,JSON.stringify(actual));
    console.log(name,enabled?'candidate':'rollback','actual manifest SHA256',createHash('sha256').update(actual.signature.manifest).digest('hex'),'signature SHA256',createHash('sha256').update(JSON.stringify(actual.signature)).digest('hex'));
    assert.equal(actual.signature.lots,33);assert.equal(actual.signature.landmarks,11);
    console.log(name,enabled?'candidate':'rollback','actual surface geometry',JSON.stringify({models:actual.models,batched:actual.batched,lots:actual.signature.lots,collisions:actual.signature.collisions,landmarks:actual.signature.landmarks,samples:actual.signature.samples.length,route:actual.signature.route}));
    // Public property arrival is an existing game action; set camera facing
    // south once, then every traversal position is actual key/touch input.
    await page.evaluate(()=>{__city.input.yp.yaw=Math.PI;__city.input.yp.pitch=0;});
    async function hold(key,predicate,target,timeout=90000,strength=1){
     if(!touch){await page.keyboard.down(key);try{if(predicate)await wait(predicate,target,timeout);else await page.waitForTimeout(target);}finally{await page.keyboard.up(key);}return;}
     const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+strength*(key==='d'?34:key==='a'?-34:0),y:y+strength*(key==='w'?-42:key==='s'?42:0)}]});
      if(predicate)await wait(predicate,target,timeout);else await page.waitForTimeout(target);
     }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
    }
    await wait(()=>Math.abs(__city.U.day.value-.85)<.001,null,10000);
    await hold('w',z=>__city.P.pos.z>=z,88.15);
    await hold('d',x=>__city.P.pos.x-650<=x,75.08);
    let approach=await get();console.log(name,'raw native approach',JSON.stringify(approach.p));
    // Polling/render speed can advance a touch by another native frame.
    // Correct from the actual player position using touch/key input, inside
    // the already surveyed unblocked rear-access rectangle.
    if(approach.p[0]<74.25)await hold('a',x=>__city.P.pos.x-650>=x,74.65,90000,.55);
    else if(approach.p[0]>75.75)await hold('d',x=>__city.P.pos.x-650<=x,75.35,90000,.55);
    approach=await get();
    if(approach.p[2]>89.35)await hold('s',z=>__city.P.pos.z<=z,88.70,90000,.55);
    else if(approach.p[2]<87.85)await hold('w',z=>__city.P.pos.z>=z,88.20,90000,.55);
    approach=await get();
    assert.ok(approach.p[0]>=74&&approach.p[0]<=76&&approach.p[2]>=87.5&&approach.p[2]<=89.75,JSON.stringify(approach.p));
    console.log(name,enabled?'candidate':'rollback','native approach',JSON.stringify({start:start.p,approach:approach.p}));
    await snap((enabled?'candidate':'rollback')+'-approach');
    async function frozen(label,normal){
     const result=await page.evaluate(async({legacy,normal})=>{
      const THREE=await import('three'),c=__city,root=c.S.getObjectByName('burn-city-estates-island'),actual=root.getObjectByName('lake-overlook-terrace'),old=new THREE.Group();
      for(const r of legacy){const p=r.params,g=new THREE.BoxGeometry(p.width,p.height,p.depth),m=new THREE.MeshStandardMaterial({color:r.color,roughness:r.roughness,metalness:r.metalness,side:r.side,transparent:false,opacity:1});
       const o=new THREE.Mesh(g,m);o.position.fromArray(r.pos);o.name=r.name;o.receiveShadow=r.receive;o.castShadow=r.cast;old.add(o);}
      root.add(old);old.updateMatrixWorld(true);
      const gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,buf=new Uint8Array(w*h*4),beforePose=c.P.pos.toArray();
      function draw(on,save=false){actual.visible=on;old.visible=!on;gl.finish();c.R.info.reset();const start=performance.now();c.comp.render();gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);gl.finish();const ms=performance.now()-start;let hash=2166136261;for(const b of buf)hash=Math.imul(hash^b,16777619);
       return{hash:hash>>>0,ms,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,progs:c.R.info.programs.length,pixels:save?Array.from(buf):null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};}
      try{
       draw(false);draw(true);const before=draw(false,true),after=draw(true,true),oldAgain=draw(false),newAgain=draw(true),perf=[];
       if(normal)for(const on of [false,true,true,false,true,false,false,true]){const d=draw(on);perf.push({on,ms:d.ms,draws:d.draws,tris:d.tris});}
       let changed=0;for(let i=0;i<before.pixels.length;i+=4)if(Math.abs(before.pixels[i]-after.pixels[i])+Math.abs(before.pixels[i+1]-after.pixels[i+1])+Math.abs(before.pixels[i+2]-after.pixels[i+2])>6)changed++;
       delete before.pixels;delete after.pixels;return {before,after,oldAgain,newAgain,perf,changed,w,h,poseSame:beforePose.every((v,i)=>v===c.P.pos.toArray()[i])};
      }finally{actual.visible=true;root.remove(old);old.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});}
     },{legacy,normal});
     for(const k of ['before','after']){writeFileSync(out+'/'+name+'-'+label+'-frozen-'+k+'.png',Buffer.from(result[k].png,'base64'));delete result[k].png;}
     assert.equal(result.before.hash,result.oldAgain.hash);assert.equal(result.after.hash,result.newAgain.hash);assert.notEqual(result.before.hash,result.after.hash);
     assert.ok(result.changed>=3000,'the actual site must be visibly changed in this viewpoint');
     assert.ok(result.poseSame);assert.ok(result.after.draws<=result.before.draws);assert.ok(result.after.tris-result.before.tris<=1488);
     for(const k of ['geo','tex','progs'])assert.equal(result.before[k],result.after[k],k+' unchanged after both warmed');
     const oldMs=normal?med(result.perf.filter(x=>!x.on).map(x=>x.ms)):null,newMs=normal?med(result.perf.filter(x=>x.on).map(x=>x.ms)):null;
     console.log(name,'frozen actual overlook',label,JSON.stringify({...result,oldMs,newMs}));
     if(normal)assert.ok(newMs<=oldMs*1.25+20,'bounded synchronized renderer cost');
    }
    if(enabled)await frozen('approach',true);
    await hold('w',z=>__city.P.pos.z>=z,94,90000,.65);
    const center=await get();assert.ok(center.p[2]>=94&&center.p[2]<95.1);assert.ok(Math.abs(center.p[1]-approach.p[1])<.02);
    await snap((enabled?'candidate':'rollback')+'-center');
    if(enabled)await frozen('center',false);
    // A second genuine player-follow camera angle from the already walked
    // center, with no pose/terrain change; use same shader/time for the A/B.
    if(enabled&&name==='desktop'){
     await page.evaluate(()=>{__city.input.yp.yaw=Math.PI*.80;__city.input.yp.pitch=0;});
     await wait(()=>{const c=__city,p=c.P.pos,o=c.C.position;return Math.abs(o.x-(p.x+Math.sin(c.input.yp.yaw)*7))<.2&&Math.abs(o.z-(p.z+Math.cos(c.input.yp.yaw)*7))<.2},null,20000);
     await frozen('side',false);
     // Actual time slider drives the shared environment. Check the darker
     // same walked view without creating any synthetic light or scene.
     await page.evaluate(()=>{document.getElementById('todCycle').checked=false;document.getElementById('tod').value='0';});
     await wait(()=>__city.U.day.value===0,null,10000);
     await frozen('night-side',false);
     await page.evaluate(()=>{document.getElementById('tod').value='.85';__city.input.yp.yaw=Math.PI;});
     await wait(()=>Math.abs(__city.U.day.value-.85)<.001,null,10000);
    }

    // Existing public landmark action, no purchase/ownership implication.
    const explore=page.getByRole('button',{name:'Explore landmark',exact:true});
    await explore.waitFor({state:'visible',timeout:15000});
    if(touch)await explore.tap();else await explore.click();
    const details=page.getByRole('button',{name:'Back to exploring',exact:true});
    await details.waitFor({state:'visible'});assert.ok((await page.locator('body').innerText()).includes('Public landmark · informational interaction only'));
    await snap((enabled?'candidate':'rollback')+'-landmark');
    if(touch)await details.tap();else await details.click();
    await hold('w',z=>__city.P.pos.z>=z,95.45);
    const nearRail=await get();
    await hold('w',f=>__city.R.info.render.frame>=f+60,nearRail.frame,30000);
    const atRail=await get();
    await hold('w',f=>__city.R.info.render.frame>=f+60,atRail.frame,30000);
    const blocked=await get();
    assert.ok(blocked.p[2]>=95.45&&blocked.p[2]<96.2,'actual front rail collision remains');
    assert.ok(Math.abs(blocked.p[2]-atRail.p[2])<.10,'continued actual forward input stays stopped by original rail');
    await hold('s',z=>__city.P.pos.z<=z,88.5);
    const exited=await get();assert.ok(exited.p[2]<=88.5);
    const exit=page.locator('#bcEstatesExit');if(touch)await exit.tap();else await exit.click();
    await wait(()=>!__estatesIslandLive.active&&__city.N.BURN.group.visible&&window.__estatesCityPresencePaused===false);
    const back=await get();assert.ok(back.p.every((v,i)=>Math.abs(v-origin.p[i])<.05));
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(leaseErrors,[]);
    console.log(name,enabled?'candidate':'rollback','actual walk landmark rail return',JSON.stringify({center:center.p,blocked:blocked.p,exit:exited.p,return:back.p,origin:origin.p,errors,writes,leaseErrors}));
   }finally{await ctx.close();await browser.close();}
  }
 }
