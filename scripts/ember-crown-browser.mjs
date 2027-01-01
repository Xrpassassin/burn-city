// Actual XRPL city; paired, deterministic committed inputs plus native controls.
// Preview changes only selected rooftop geometry, not districts or economics.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const shots=process.env.CROWN_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
// Preserve the original glowing-roof / amber-ledge comparison explicitly.
// The separate no-flag mode audits the same roof on the adopted BURN marble.
const adoptedBurn=process.env.EMBER_BURN_MARBLE_DEFAULT==='1';
const sha=b=>createHash('sha256').update(b).digest('hex');
const snapshots=new Map(['/data.js','/launchpad.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [name,width,height,mobile] of [['desktop',1024,680,false],['phone',390,844,true]].filter(a=>!process.env.CROWN_DEVICE||a[0]===process.env.CROWN_DEVICE)){
 let prior;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
   const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
   const loaded=[...snapshots].map(async([p,body])=>assert.equal(sha(await(await page.waitForResponse(r=>new URL(r.url()).origin===base&&new URL(r.url()).pathname===p)).body()),sha(body)));
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.32&embervista=1&immmausoleum=0&pyromausoleum=0&imgmausoleum=0&raccmausoleum=0&fusemausoleum=0&kyc3mausoleum=0&embercrown='+(enabled?1:0)+(adoptedBurn?'':'&mausoleum=0'),{waitUntil:'domcontentloaded'});
   await Promise.all(loaded);
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   // City props' ready flag is published before its deferred lake() tick.
   // Both variants must include the actually mounted barge (its eleven
   // furniture and two mast colliders) before taking an invariant snapshot.
   // Do not filter or ignore any world colliders: the comparator below must
   // still catch geometry changes, including accidental changes at the lake.
   await page.waitForFunction(()=>window.__cityProps?.partyBarge?.root?.parent&&
     window.__cityProps.partyBarge.berth&&window.__cityProps.partyBarge.root.parent.parent,
     null,{timeout:180000});
   const state=await page.evaluate(async enabled=>{
    const c=window.__city;const point=p=>p.toArray().map(x=>+x.toFixed(6));
    const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
    const geo=o=>o.geometry?[hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null,(o.geometry.index?.count??o.geometry.attributes.position.count)/3]:null;
    const nodes=c.E.nodes.map(n=>({name:n.name,h:n.h,w:n.w,tier:n.tier,grade:n.grade,pencil:n.pencil,minor:!!n.minor,position:point(n.pos),top:n.top,roof:n.roofY,spH:n.spH,price:n.price_xrp,tvl:n.tvl,mc:n.mc,hit:geo(n.hit),hitPos:point(n.hit.position),pick:c.pick.includes(n.hit)&&n.hit.userData.node===n}));
    const colliders=c.colliders.map(o=>[o.x,o.z,o.r,o.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
    const streets=c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]);
    const pools=c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,geo(b.solid),geo(b.core),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]);
    const art=c.E.nodes.map(n=>{const meshes=n.group.children.filter(o=>o.userData.hero&&o.isMesh&&o.material.visible!==false).map(o=>({geo:geo(o),material:[o.material.type,o.material.color?.getHex(),o.material.emissiveIntensity??null,o.material.emissive?.getHex()??null],position:point(o.position),scale:point(o.scale)}));return {name:n.name,meshes,triangles:meshes.reduce((a,o)=>a+o.geo[2],0)};});
    const fire=c.E.nodes.filter(n=>n.th.fire).map(n=>{
     const get=name=>n.group.getObjectByName("District fire "+name),plume=get("plume"),embers=get("embers"),light=get("light"),shell=get("sheath");
     const points=o=>[o.geometry.attributes.position.count,o.material.size,o.material.color.getHex(),o.material.opacity,o.material.blending];
     return [n.name,n.th.fire,points(plume),points(embers),[light.color.getHex(),light.distance,light.decay,point(light.position)],shell?[geo(shell),shell.material.uniforms.fireOpacity.value]:null];
    });
    const burn=c.N.BURN,marble=burn.mausoleumMat;
    const burnMarble={active:!!marble,ashlar:!!marble&&Object.hasOwn(marble.defines,'BURN_ASHLAR'),
      accent:marble?.uniforms.accent.value.getHexString()??null,
      warmStone:!!marble&&burn.group.children.some(o=>o.material?.emissiveMap===marble.uniforms.whiteStone.value&&o.material.emissiveIntensity>0&&o.material.emissive.r>o.material.emissive.b),
      cornices:marble?burn.group.children.filter(o=>o.geometry&&o.material?.map===marble.uniforms.whiteStone.value&&Math.abs(o.material.roughness-.56)<1e-6).map(o=>({geo:geo(o),position:point(o.position),scale:point(o.scale),emissive:o.material.emissiveIntensity})):[]};
    // Inspect actual hero triangles, including merged batches. The BURN
    // option must replace exactly one main spire and five signature pinnacles,
    // never overlay them on the previous roof. Count multiplicity, and check
    // the alternate shape's exclusive triangles are absent.
    const THREE=await import('/vendor/three/build/three.module.min.js'),{emberCrownProfile}=await import('/js/ember-vista.mjs');
    function crownAudit(THREE,emberCrownProfile,n,selected){
      const tally=(geometry,matrix,map)=>{
        const g=geometry.index?geometry.toNonIndexed():geometry.clone(),p=g.attributes.position;
        g.applyMatrix4(matrix);const q=new THREE.Vector3();
        for(let i=0;i<p.count;i+=3){
          const key=[0,1,2].map(j=>{q.fromBufferAttribute(p,i+j);return q.toArray().map(v=>Math.round(v*10000)).join(',');}).sort().join('|');
          map.set(key,(map.get(key)||0)+1);
        }
        g.dispose();
      };
      const authored=stepped=>{
        const map=new Map(),cw=n.roofCw,y=n.roofY,sh=n.spH;
        const add=(r,h,sides,x,py,z,rx=0,rz=0)=>{
          const g=stepped?new THREE.LatheGeometry(emberCrownProfile(r,h).map(([r,h])=>new THREE.Vector2(r,h)),sides):new THREE.ConeGeometry(r,h,sides);
          const transform=new THREE.Object3D();transform.position.set(x,py,z);transform.rotation.set(rx,0,rz);transform.updateMatrix();
          tally(g,transform.matrix,map);g.dispose();
        };
        add(cw*(n.pencil?.98:.55),sh,n.seg0.sides,0,y+sh/2,0);
        for(let i=0;i<5;i++){const a=i/5*6.283;add(cw*.32,sh*(.55+.25*(i%2)),5,Math.cos(a)*cw*.55,y+sh*.3,Math.sin(a)*cw*.55,Math.sin(a)*.25,-Math.cos(a)*.25);}
        return map;
      };
      const actual=new Map();for(const o of n.group.children)if(o.userData.hero&&o.isMesh&&o.geometry&&o.material.visible!==false){o.updateMatrix();tally(o.geometry,o.matrix,actual);}
      const desired=authored(selected),alternate=authored(!selected);let expected=0,found=0,duplicate=0,wrong=0;
      for(const [key,count] of desired){const got=actual.get(key)||0;expected+=count;found+=Math.min(count,got);duplicate+=Math.max(0,got-count);}
      for(const key of alternate.keys())if(!desired.has(key))wrong+=actual.get(key)||0;
      return {expected,found,duplicate,wrong};
    }
    const crown=crownAudit(THREE,emberCrownProfile,burn,enabled);
    return {world:{nodes,colliders,streets,pools,fire,passes:c.comp.passes.length,lights:c.S.children.filter(o=>o.isLight).length},art,burnMarble,crown};
   },enabled);
   const eligible=state.world.nodes.filter(n=>['BURN','XRPyro'].includes(n.name)&&n.tier>=2&&n.grade!=='plain'&&!n.pencil&&!n.minor).map(n=>n.name);
   assert.ok(eligible.includes('BURN'),'committed BURN is eligible for geometry comparison');
   assert.ok(state.world.nodes.every(n=>n.pick));
   assert.equal(new URL(page.url()).searchParams.get('mausoleum'),adoptedBurn?null:'0');
   const {cornices,...marble}=state.burnMarble;
   assert.deepEqual(marble,adoptedBurn?{active:true,ashlar:true,accent:'ff8a35',warmStone:true}:{active:false,ashlar:false,accent:null,warmStone:false});
   if(adoptedBurn)assert.ok(cornices.length>0&&cornices.every(o=>o.emissive>0),'actual warm marble cornices present');
   assert.ok(state.crown.expected>0);
   assert.deepEqual(state.crown,{expected:state.crown.expected,found:state.crown.expected,duplicate:0,wrong:0},'exactly one selected authored BURN roof and no alternate or duplicate');
   console.log('BURN crown identity',name,enabled,JSON.stringify({marble,cornices:cornices.length,crown:state.crown}));
   if(prior){
    assert.deepEqual(state.world,prior.world,'exact metric dimensions, roofs, colliders, pick, road/pool geometry and lighting');
    let tri=0,draws=0,darkTri=0;
    for(const a of state.art){const old=prior.art.find(x=>x.name===a.name);if(!eligible.includes(a.name))assert.deepEqual(a,old,'unrelated tower '+a.name);else{
      assert.notDeepEqual(a.meshes,old.meshes,a.name+' crown geometry changed');
      const dark=m=>m.meshes.filter(x=>x.material[1]===0x10182c&&x.material[3]===0).reduce((sum,x)=>sum+x.geo[2],0);
      const darkDelta=dark(a)-dark(old);assert.ok(darkDelta>0,a.name+" dark shared structural metal replaces glowing crown");darkTri+=darkDelta;
      if(adoptedBurn&&a.name==='BURN')assert.deepEqual(cornices,prior.burnMarble.cornices,'adopted BURN marble cornice geometry and warm emissive material unchanged');
      else{
       const oldAmber=old.meshes.filter(m=>m.material[2]===.22);
       assert.ok(oldAmber.length>0,a.name+" original amber ledge comparison is not vacuous");
       assert.deepEqual(a.meshes.filter(m=>m.material[2]===.22),oldAmber,a.name+" keeps amber ledge accents");
      }
      const delta=a.triangles-old.triangles;assert.ok(delta>0&&delta<=1200,'bounded extra geometry '+a.name);tri+=delta;draws+=a.meshes.length-old.meshes.length;
    }}
    console.log('shape delta',name,{eligible,tri,draws,darkTri});
    assert.ok(tri<=1800&&draws<=2,'bounded total rooftop additions');
   }
   prior=state;
   for(const distance of ['near','mid','far'].filter(d=>shots||d==='mid')){
    const camera=await page.evaluate(({distance,mobile})=>{
     const c=window.__city,n=c.N.BURN;const dist=n.h*({near:.50,mid:1.00,far:2.1}[distance])*(mobile?1.17:1);
     c.orbit.autoRotate=false;c.orbit.target.copy(n.pos);c.orbit.target.y=n.roofY+(distance==='near'?n.spH*.30:-n.h*.14);c.C.position.copy(c.orbit.target);c.C.position.x-=dist*.85;c.C.position.z+=dist*.52;c.C.position.y+=n.h*(distance==='near'?.02:-.13);c.orbit.update();c.C.updateMatrixWorld(true);
     return {camera:c.C.position.toArray(),target:c.orbit.target.toArray()};
    },{distance,mobile});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    if(shots)await page.screenshot({path:shots+'/'+name+'-'+distance+'-'+(enabled?'after':'before')+'.png'});
    console.log('view',name,enabled,distance,JSON.stringify(camera));
   }
   const stats=await page.evaluate(()=>new Promise(resolve=>{const hook=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const now=performance.now();ms.push(now-prev);prev=now;if(ms.length===15){hook.splice(hook.indexOf(sample),1);resolve({ms:ms.slice(5),render:{...window.__info},memory:{...window.__city.R.info.memory}})}};hook.push(sample)}));
   console.log('render',name,enabled,JSON.stringify(stats));
   if(enabled){
    // Real tower click via verified unobstructed ray, no showInfo helper.
    const found=await page.evaluate(async()=>{
     const THREE=await import('/vendor/three/build/three.module.min.js'),c=window.__city,n=c.N.BURN,ray=new THREE.Raycaster();c.orbit.autoRotate=false;
     for(const frac of [.24,.32,.4,.52])for(let a=0;a<2*Math.PI;a+=Math.PI/4){
      const p=n.pos.clone();p.y=n.h*frac;c.orbit.target.copy(p);c.C.position.copy(p).add(new THREE.Vector3(Math.cos(a)*n.w*4,2,Math.sin(a)*n.w*4));
      c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2(0,0),c.C);
      if(ray.intersectObjects(c.pick.filter(o=>o.parent.visible!==false),false)[0]?.object===n.hit)return true;
     }return false;
    });assert.ok(found);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await page.waitForFunction(()=>document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName==='CANVAS',null,{timeout:15000});
    if(mobile)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
    await page.waitForFunction(()=>window.__infoU?.node?.name==='BURN'&&getComputedStyle(document.getElementById('info')).display!=='none',null,{timeout:15000});
    console.log('native tower inspection',name,'BURN');await page.locator('#info .x').click();
    await page.evaluate(()=>window.__setBurnMode('explore'));await page.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());
    const start=await page.evaluate(()=>window.__city.P.pos.toArray());
    if(mobile){const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=width&&joy.y+joy.height<=height);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;
     assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
     const cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}finally{await page.keyboard.up('KeyW')}}
    console.log('native walk',name,start,await page.evaluate(()=>window.__city.P.pos.toArray()));
   }
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 }
}}finally{await browser.close()}
