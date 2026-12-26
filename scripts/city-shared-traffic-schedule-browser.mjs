// Two actual city clients observe the same opt-in service-loop stop without
// input, injected server clocks, claims or teleports. Not a parking test.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {SHARED_COURIER_DRIVER,SHARED_TRAFFIC} from '../client/js/city-shared-traffic-core.mjs';
const origin=process.argv[2],browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const clients=[];
async function open(touch){
 const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.65,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),rows=new Map(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('websocket',s=>s.on('framereceived',({payload})=>{try{const r=JSON.parse(payload).movingTraffic?.[0];if(r)rows.set(r[4],r)}catch{}}));
 p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text())});
 clients.push({c,p,rows,errors});
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__traffic?.sharedMoving?.()?.on&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 await p.evaluate(()=>{
  window.__serviceAudit={initial:window.__city.P.pos.toArray(),rows:[]};
  window.__serviceShots={};
  const seen=new Set();
  window.__preRender.push(()=>{
   const s=window.__traffic.sharedMoving(),d=s?.driver,r=s?.row;
   if(!s?.on||!s.draw||!d||!r||seen.has(r[4]))return;
   const mesh=window.__city.S.getObjectByName(s.draw.mesh),i=s.draw.slot*16,a=mesh?.instanceMatrix?.array;
   const city=window.__city,g=city.S.getObjectByName(d.group),rig=g?.getObjectByProperty('isSkinnedMesh',true),groups=[];
   city.S.traverse(o=>{if(o.name===d.group&&o.visible)groups.push(o)});
   if(!mesh?.visible||!a||Math.hypot(a[i+12]-r[1],a[i+14]-r[2])>.2||
      !g?.visible||!rig?.visible||!rig.skeleton||groups.length!==1||mesh.geometry.attributes.iCourierWindow?.getX(s.draw.slot)!==1)return;
   g.updateMatrixWorld(true);rig.skeleton.update();
   seen.add(r[4]);
   const data={r,brake:s.brake,draw:s.draw,driver:d.id,ambient:s.ambientOnReserved,pose:window.__city.P.pos.toArray(),active:window.__cityWanted.active,drawn:false,rigDrawn:false,groups:groups.length,
    driverPosition:g.position.toArray(),viewport:[innerWidth,innerHeight],buffer:[city.R.domElement.width,city.R.domElement.height]};
   const before=rig.onAfterRender;
   rig.onAfterRender=function(...args){before?.apply(this,args);data.rigDrawn=true;rig.onAfterRender=before;};
   const old=mesh.onAfterRender;mesh.onAfterRender=function(...args){old?.apply(this,args);data.drawn=true;mesh.onAfterRender=old;};
   window.__serviceAudit.rows.push(data);
   if(r[5]==='service-stop')queueMicrotask(()=>{
    if(!data.drawn||!data.rigDrawn)return;
    window.__serviceShots[r[4]]=createImageBitmap(city.R.domElement).then(b=>{
     const f=document.createElement('canvas');f.width=b.width;f.height=b.height;
     const small=document.createElement('canvas');small.width=32;small.height=32;
     try{
      f.getContext('2d').drawImage(b,0,0);const ctx=small.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(b,0,0,32,32);const px=ctx.getImageData(0,0,32,32).data,colors=new Set();
      for(let i=0;i<px.length;i+=4)if(px[i+3])colors.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));
      data.colors=colors.size;
     } finally {b.close();}
     return new Promise(resolve=>f.toBlob(blob=>{if(!blob)return resolve(null);const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(blob)},'image/png'));
    }).catch(()=>null);
   });
  });
 });
}
try{
 await open(true);await open(false);
 const state=async()=>Promise.all(clients.map(({p})=>p.evaluate(()=>window.__serviceAudit)));
 const deadline=Date.now()+145000;let chosen;
 while(Date.now()<deadline){
  const a=await state();
  for(const x of a[0].rows.filter(s=>s.drawn&&s.rigDrawn&&s.r[5]==='service-stop')){
   const y=a[1].rows.find(s=>s.drawn&&s.rigDrawn&&s.r[4]===x.r[4]&&s.r[5]==='service-stop');
   if(!y||!a.every(c=>c.rows.some(s=>s.drawn&&s.rigDrawn&&s.r[4]>x.r[4]&&s.r[5]==='rolling')))continue;
   chosen={a,x,y};break;
  }
  if(chosen)break;
  await new Promise(r=>setTimeout(r,200));
 }
 assert.ok(chosen,'both live WebGL clients must draw the same actual scheduled stop and see a later rolling car');
 for(const [i,s] of [chosen.x,chosen.y].entries()){
  assert.deepEqual(s.r,clients[i].rows.get(s.r[4]));assert.equal(s.r[0],SHARED_TRAFFIC.id);
  assert.equal(s.driver,SHARED_COURIER_DRIVER.id);assert.equal(s.r[6],s.driver);assert.equal(s.brake,1);
  assert.equal(s.groups,1);assert.equal(s.rigDrawn,true);
  assert.ok(Math.hypot(s.driverPosition[0]-s.r[1],s.driverPosition[2]-s.r[2])<.2);
  assert.deepEqual(s.viewport,i===0?[390,844]:[960,640]);
  assert.ok(s.buffer[0]>=s.viewport[0]*.59&&s.buffer[0]<=s.viewport[0]&&s.buffer[1]>=s.viewport[1]*.59&&s.buffer[1]<=s.viewport[1]);
  const artifact=await clients[i].p.evaluate(async rev=>{const uri=await window.__serviceShots[rev];return {uri,colors:window.__serviceAudit.rows.find(x=>x.r[4]===rev)?.colors};},s.r[4]);
  assert.ok(artifact.uri&&artifact.colors>8,'nonblank actual stop frame with one seated rig drawn');
  if(process.env.COURIER_SHOTS){await mkdir(process.env.COURIER_SHOTS,{recursive:true});await writeFile(process.env.COURIER_SHOTS+'/'+(i===0?'phone':'desktop')+'-stop-'+s.r[4]+'.png',Buffer.from(artifact.uri.split(',')[1],'base64'));}
  assert.equal(s.ambient,0);assert.equal(s.active,false);assert.deepEqual(s.pose,chosen.a[i].initial);
  assert.ok(Math.hypot(s.r[1],s.r[2]-SHARED_TRAFFIC.radius)<.15);assert.deepEqual(clients[i].errors,[]);
 }
 console.log('Two actual city clients saw the same scheduled service stop and resumed sedan',JSON.stringify([chosen.x.r,chosen.y.r]));
}finally{await browser.close();}
