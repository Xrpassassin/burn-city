// Original BURN MART art: exact matched world views, native entrance/exit,
// opaque front wall, and unchanged city placement/batch. Local fixture only.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {martFrontageBoxes} from '../client/js/mart-frontage-art.mjs';
const origin=new URL(process.argv[2]).origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.MART_SHOTS;assert.ok(shots);mkdirSync(shots,{recursive:true});
const fixtures=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const timeout={timeout:90000,polling:100};
try{
for(const [name,mobile,viewport] of [['desktop',false,{width:960,height:640}],['phone',true,{width:390,height:844}]]){
 let previous,previousPng;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  try {
   const writes=[],faults=[];
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname.startsWith('/api/')&&r.request().method()!=='GET'){writes.push(u.pathname);return r.abort();}
    if(fixtures.has(u.pathname))return r.fulfill({contentType:'application/javascript',body:fixtures.get(u.pathname)});
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
   const page=await ctx.newPage();page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|^citylife /i.test(m.text()))faults.push(m.text());});
   const flags={q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.42',city:'xrpl'};
   if(!enabled)flags.martfrontage='0';
   await page.goto(origin+'/?'+new URLSearchParams(flags),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityLife?.counts?.shops===5&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__info?.calls>0&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
   const state=await page.evaluate(()=>{
    const c=window.__city,L=window.__cityLife,grp=c.S.getObjectByName('citylife');
    // One original building batch, not an extra frontage mesh.
    const bld=grp.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&m.geometry.attributes.color&&m.name!=='main-street-interiors'&&m.geometry.attributes.position.count>5000).sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count)[0];
    if(!bld)throw Error('missing building mesh');
    const rows=L.shops.map(s=>({id:s.id,x:s.x,z:s.z,yaw:s.yaw,door:s.door,layout:s.layout}));
    return {shops:rows,taken:L.taken,police:{x:L.police.x,z:L.police.z,yaw:L.police.yaw},fire:{x:L.fire.x,z:L.fire.z,yaw:L.fire.yaw},draws:L.counts.drawCalls,vertices:bld.geometry.attributes.position.count,meshes:grp.children.map(m=>[m.name,m.type,m.geometry?.attributes.position.count??0]),layoutMesh:bld.uuid,day:c.U.day.value};
   });
   if(previous){
    for(const key of ['shops','taken','police','fire','draws'])assert.deepEqual(state[key],previous[key],key+' unchanged');
    assert.equal(state.vertices-previous.vertices,martFrontageBoxes().length*36,'only original merged building geometry gains detail');
    assert.deepEqual(state.meshes.map((x,i)=>[x[0],x[1],x[2]-previous.meshes[i][2]]),previous.meshes.map((x,i)=>[x[0],x[1],x[2]===previous.vertices?martFrontageBoxes().length*36:0]),'no separate render objects or other geometry changed');
   }else previous=state;
   const view=await page.evaluate(async mobile=>{
    const T=await import('three'),h=await import('/js/walk-in-shop-core.mjs'),c=window.__city,{layout}=window.__cityLife.shops.find(s=>s.id==='mart');
    const local=(x,y,z)=>{const p=h.worldShopPoint(layout,x,y,z);return new T.Vector3(p.x,p.y,p.z);};
    const target=local(0,3.18,-.08),camera=local(mobile?0:1.7,mobile?4.5:4.2,mobile?-24:-16.5);
    c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(camera);c.orbit.update();c.C.updateMatrixWorld(true);
    const bld=c.S.getObjectByName('citylife').children.filter(m=>m.isMesh&&!m.isInstancedMesh&&m.geometry.attributes.color&&m.name!=='main-street-interiors'&&m.geometry.attributes.position.count>5000).sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count)[0];
    let drawn=false;const before=bld.onAfterRender;bld.onAfterRender=function(...a){drawn=true;before?.apply(this,a);};
    await new Promise(resolve=>{let n=0;const hooks=window.__preRender||(window.__preRender=[]),sample=()=>{if(++n>=5){hooks.splice(hooks.indexOf(sample),1);resolve();}};hooks.push(sample);});
    bld.onAfterRender=before;
    const C=c.C,canvas=c.R.domElement;
    const project=(x,y,z)=>{const v=local(x,y,z).project(C);return [(v.x+1)*canvas.width/2,(1-v.y)*canvas.height/2,v.z];};
    const corners=[project(-5.2,0,-.03),project(5.2,0,-.03),project(-5.2,6.4,-.03),project(5.2,6.4,-.03)];
    const sample=document.createElement('canvas');sample.width=canvas.width;sample.height=canvas.height;
    // Use the actual compositor frame, avoiding unrelated HUD popups.
    c.comp.render(0);sample.getContext('2d').drawImage(canvas,0,0);
    return {drawn,corners,camera:C.position.toArray(),target:c.orbit.target.toArray(),day:c.U.day.value,png:sample.toDataURL('image/png')};
   },mobile);
   assert.ok(view.drawn&&view.corners.every(p=>p[2]>-1&&p[2]<1),'actual building draws in matched camera');
   const suffix=enabled?'after':'before';
   await page.screenshot({path:`${shots}/${name}-${suffix}.png`});
   writeFileSync(`${shots}/${name}-${suffix}-canvas.png`,Buffer.from(view.png.split(',')[1],'base64'));
   if(!enabled){previousPng=view;}
   else {
    assert.deepEqual(view.camera,previousPng.camera,'same actual camera');assert.deepEqual(view.target,previousPng.target,'same actual target');
    assert.ok(Math.abs(view.day-previousPng.day)<1e-6,'same actual daylight');
    const diff=await page.evaluate(async ({old,next,corners})=>{
      const decode=async src=>{const b=await createImageBitmap(await(await fetch(src)).blob()),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const g=c.getContext('2d');g.drawImage(b,0,0);return {width:c.width,height:c.height,pixels:g.getImageData(0,0,c.width,c.height).data};};
      const a=await decode(old),b=await decode(next);if(a.width!==b.width||a.height!==b.height)throw Error('same pixel viewport required');
      const [u,v,w,z]=corners,tri=(x,y,a,b,c)=>{const edge=(p,q)=>(q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0]);const e=[edge(a,b),edge(b,c),edge(c,a)];return e.every(n=>n>=0)||e.every(n=>n<=0);};
      let footprint=0,changed=0;
      for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
       if(!tri(x+.5,y+.5,u,v,w)&&!tri(x+.5,y+.5,v,w,z))continue;
       footprint++;const i=(y*a.width+x)*4;
       if(Math.max(...[0,1,2].map(j=>Math.abs(a.pixels[i+j]-b.pixels[i+j])))>=15)changed++;
      }
      return {footprint,changed};
    },{old:previousPng.png,next:view.png,corners:view.corners});
    assert.ok(diff.footprint>5000&&diff.changed>diff.footprint*.12,'real architecture should visibly change the projected facade '+JSON.stringify(diff));
    console.log('actual projected facade pixel change',name,JSON.stringify(diff));
   }
   // Also capture the existing brighter day setting at exactly the same
   // camera via the real time-of-day slider, then restore the dusk setting.
   const timeView=await page.evaluate(async()=>{
      const e=document.getElementById('tod');document.getElementById('todCycle').checked=false;
      e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(resolve=>{let n=0;function tick(){if(++n>=8)resolve();else requestAnimationFrame(tick)}requestAnimationFrame(tick)});
      const c=window.__city;return {day:c.U.day.value,camera:c.C.position.toArray(),target:c.orbit.target.toArray()};
   });
   assert.equal(timeView.day,.85);assert.deepEqual(timeView.camera,view.camera);assert.deepEqual(timeView.target,view.target);
   await page.screenshot({path:`${shots}/${name}-${suffix}-day.png`});
   await page.evaluate(()=>{const e=document.getElementById('tod');e.value='.42';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForFunction(()=>window.__city.U.day.value===.42,null,timeout);
   console.log('actual static building batch',name,enabled,JSON.stringify({draws:state.draws,vertices:state.vertices,camera:view.camera,target:view.target,day:view.day,door:state.shops[0].door}));
   // Real keyboard/joystick entry and exit, and front-wall block. Use same
   // canonical pose helper as existing Main Street native walk-in regression.
   await page.evaluate(async()=>{
     const h=await import('/js/walk-in-shop-core.mjs'); const c=window.__city,{layout}=window.__cityLife.shops.find(s=>s.id==='mart');
     window.storeFixture=(x,z)=>{window.__setBurnMode('explore');const p=h.worldShopPoint(layout,x,0,z);c.P.pos.set(p.x,p.y,p.z);c.P.vel.set(0,0,0);c.P.spawned=1;c.P.onGround=true;c.input.yp.yaw=Math.atan2(layout.s,layout.c)+Math.PI;c.input.yp.pitch=0;};
     window.storeLocal=()=>h.localShopPoint(layout,c.P.pos);
   });
   const cdp=mobile?await ctx.newCDPSession(page):null;
   async function move(key,done,ms){
     if(!mobile)await page.keyboard.down(key);
     else{const r=await page.locator('#joy').boundingBox();assert.ok(r);const x=r.x+r.width/2,y=r.y+r.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy','joystick not obstructed');
       await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(key==='w'?-34:34),id:1}]});
     }
     try{if(done)await page.waitForFunction(done,null,timeout);else await page.waitForTimeout(ms);}
     finally{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up(key);}
   }
   await page.evaluate(()=>window.storeFixture(2.6,-1.45));
   await move('w',()=>window.storeLocal().z>1.1);
   const inside=await page.evaluate(()=>window.storeLocal());
   assert.ok(Math.abs(inside.x-2.6)<.3&&inside.z>1.1);
   await page.screenshot({path:`${shots}/${name}-${suffix}-inside.png`});
   await move('s',()=>window.storeLocal().z<-.75);
   const exited=await page.evaluate(()=>window.storeLocal());
   await page.evaluate(()=>window.storeFixture(-.5,-1.25));await move('w',null,1200);
   assert.ok(await page.evaluate(()=>window.storeLocal().z<-.30),'existing solid front still blocks entry through window');
   assert.deepEqual(faults,[]);assert.deepEqual(writes,[]);
   console.log('native entry, exit and opaque wall passed',name,enabled,JSON.stringify({inside,exited,wall:await page.evaluate(()=>window.storeLocal())}));
  }finally{await ctx.close();}
 }
}
}finally{await browser.close();}
