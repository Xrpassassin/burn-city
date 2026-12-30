import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]).origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.STATION_SHOTS;assert.ok(shots);mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const touch of [false,true]){
  const label=touch?'phone':'desktop';let prior;const priorPixels=new Map();
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1024,height:680},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',s=>s.close());
    await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;}});
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|^citylife |^cityevents /i.test(m.text()))errors.push(m.text());});
    const flags={q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.42'};
    if(!enabled)flags.stationbays='0';
    await p.goto(origin+'/?'+new URLSearchParams(flags),{waitUntil:'domcontentloaded',timeout:120000});
    await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityLife.fire&&window.__cityLife.ems&&window.__cityEvents?.trigger&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
    const state=await p.evaluate(()=>{
     const c=window.__city,L=window.__cityLife,g=c.S.getObjectByName('citylife'),ev=c.S.getObjectByName('cityevents');
     const station=s=>({x:s.x,z:s.z,w:s.w,d:s.d,yaw:s.yaw,u:s.u,door:s.door,bays:s.bays});
     const park=Object.fromEntries(['fire','ems'].map(k=>[k,L[k].bays.map(b=>ev.children.filter(v=>v.isGroup&&Math.hypot(v.position.x-b.x,v.position.z-b.z)<.01&&Math.abs(v.rotation.y-b.yaw)<.01).length)]));
     return {layout:{fire:station(L.fire),ems:station(L.ems),police:station(L.police),taken:L.taken,draws:L.counts.drawCalls},park,overlay:g.getObjectByName('station-bay-paint')?.geometry.attributes.position.count??0,vertices:g.children.filter(m=>m.isMesh&&m.name!=='station-bay-paint').map(m=>m.geometry.attributes.position.count)};
    });
    assert.deepEqual(state.park,{fire:[1,0],ems:[1,1]},'real fire truck and both ambulances parked');
    if(prior){assert.deepEqual(state.layout,{...prior.layout,draws:prior.layout.draws+1});assert.deepEqual(state.park,prior.park);assert.deepEqual(state.vertices.map((n,i)=>n-prior.vertices[i]).filter(Boolean),[2016]);}
    assert.equal(state.overlay,enabled?96:0);prior=state;console.log('native station geometry and real vehicle parking',label,enabled,JSON.stringify({layout:{fire:state.layout.fire,ems:state.layout.ems,draws:state.layout.draws},park:state.park,vertices:state.vertices}));
    for(const kind of ['fire','ems']){
     const view=await p.evaluate(async ({kind,touch})=>{
      const T=await import('three'),c=window.__city,L=window.__cityLife,s=L[kind],g=c.S.getObjectByName('citylife'),ev=c.S.getObjectByName('cityevents');
      const local=(x,y,z)=>new T.Vector3(x,y,z).applyAxisAngle(new T.Vector3(0,1,0),s.yaw).add(new T.Vector3(s.x,0,s.z));
      const target=local(0,2.4,-s.d/2-2.3),cam=local(touch?1:4.2,touch?8.5:7,-s.d/2-(touch?24:18));
      c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(cam);c.orbit.update();c.C.updateMatrixWorld(true);
      const meshes=g.children.filter(m=>m.isMesh).sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count),building=meshes.find(m=>!m.isInstancedMesh&&m.name!=='main-street-interiors'&&m.geometry.attributes.color&&m.geometry.attributes.position.count>5000);
      if(!building)throw Error('missing merged civic building mesh');
      const units=s.bays.flatMap(b=>ev.children.filter(v=>v.isGroup&&Math.hypot(v.position.x-b.x,v.position.z-b.z)<.01).map(v=>v.children[0]));
      const flags={building:false,vehicles:0,paint:false};let old=building.onAfterRender;building.onAfterRender=function(...a){flags.building=true;old?.apply(this,a);};
      const overlay=g.getObjectByName('station-bay-paint');const prevPaint=overlay?.onAfterRender;if(overlay)overlay.onAfterRender=function(...a){flags.paint=true;prevPaint?.apply(this,a);};
      const hooks=units.map(m=>{const old=m.onAfterRender;m.onAfterRender=function(...a){flags.vehicles++;old?.apply(this,a);};return [m,old];});
      await new Promise(resolve=>{let frames=0;const pre=window.__preRender||(window.__preRender=[]);const sample=()=>{if(++frames>4){pre.splice(pre.indexOf(sample),1);resolve();}};pre.push(sample);});
      building.onAfterRender=old;if(overlay)overlay.onAfterRender=prevPaint;for(const [m,h] of hooks)m.onAfterRender=h;
      const ndc=local(0,1.5,-s.d/2-3).project(c.C).toArray();
      const canvas=c.R.domElement,rect=canvas.getBoundingClientRect(),points=[];
      const w=s.w*(kind==='fire'?.38:.36);
      for(const gx of [-s.w/4,s.w/4])for(const side of [-1,1])for(const f of [-2.5,-1.5,-.5,.5,1.5,2.5]){
       const x=gx+side*(w/2-.28),z=-s.d/2-4.5+f;
       const coords=(dx=0)=>{const v=local(x+dx,.07,z).project(c.C);return [(v.x+1)*rect.width/2+rect.left,(1-v.y)*rect.height/2+rect.top];};
       points.push({x,z,at:coords(),near:coords(.30)});
      }
      return {flags,ndc,points,camera:c.C.position.toArray(),target:c.orbit.target.toArray()};
     },{kind,touch});
     assert.ok(view.flags.building&&view.flags.vehicles>0,JSON.stringify(view));assert.equal(view.flags.paint,enabled);assert.ok(Math.abs(view.ndc[0])<1&&Math.abs(view.ndc[1])<1,JSON.stringify(view));
     const png=await p.screenshot({path:shots+'/'+label+'-'+kind+'-'+(enabled?'after':'before')+'.png'});
     // Read the actual captured browser pixels at projected existing bay edges,
     // not material metadata. The adjacent sample is clear of the paint width.
     const pixels=await p.evaluate(async ({base64,points})=>{
      const raw=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),bmp=await createImageBitmap(new Blob([raw],{type:'image/png'})),cv=document.createElement('canvas');
      cv.width=bmp.width;cv.height=bmp.height;const g=cv.getContext('2d');g.drawImage(bmp,0,0);bmp.close();
      const color=([x,y])=>{x=Math.round(x);y=Math.round(y);return x>3&&x<cv.width-3&&y>3&&y<cv.height-3?[...g.getImageData(x,y,1,1).data].slice(0,3):null;};
      return points.map(q=>({at:color(q.at),near:color(q.near)}));
     },{base64:png.toString('base64'),points:view.points});
     if(!enabled)priorPixels.set(kind,pixels);
     else{const old=priorPixels.get(kind),diff=(a,b)=>a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0);
      let count=0,considered=0;
      for(let i=0;i<pixels.length;i++){const q=pixels[i],o=old[i];if(!q.at||!q.near||!o.at)continue;considered++;if(diff(q.at,o.at)>15&&diff(q.at,q.near)>15)count++;}
      console.log('actual visible bay stripe pixel contrast',label,kind,count,considered);
      assert.ok(considered>=(touch?10:20)&&count>=(touch?6:9),'paint must be visible over pavement at projected edges: '+count+'/'+considered);
     }
     console.log('actual rendered station and vehicles',label,enabled,kind,JSON.stringify(view));
    }
    if(enabled){
     // Native movement in the empty fire bay's apron, avoiding all existing colliders.
     const walk=await p.evaluate(()=>{const c=window.__city,s=window.__cityLife.fire,b=s.bays[1],forward={x:Math.sin(b.yaw),z:Math.cos(b.yaw)},a={x:b.x-forward.x*1.2,z:b.z-forward.z*1.2},e={x:b.x+forward.x*1.5,z:b.z+forward.z*1.5};if(!window.__walkTo(a.x,a.z,e))throw Error('spawn');return {a,e};});
     await p.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore',null,{timeout:30000});
     const initial=await p.evaluate(()=>window.__city.P.pos.toArray());
     if(touch){const j=await p.locator('#joy').boundingBox();assert.ok(j);const cdp=await ctx.newCDPSession(p),x=j.x+j.width/2,y=j.y+j.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>1.25,initial,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
     else{await p.keyboard.down('KeyW');try{await p.waitForFunction(a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>1.25,initial,{timeout:30000});}finally{await p.keyboard.up('KeyW');}}
     const final=await p.evaluate(()=>window.__city.P.pos.toArray());
     assert.ok(Math.abs(final[1])<.2);console.log('real native input across open apron',label,JSON.stringify({walk,initial,final}));
    }
    // The existing local incident trigger dispatches the same actual fire and EMS units, not a fabricated path.
    const old=p;
    const dispatch=await old.evaluate(()=>{const e=window.__cityEvents;const fire=e.trigger('fire','XRP'),med=e.trigger('medical');return {fire,med,units:e.active.filter(a=>['fire','medical'].includes(a.type)).map(a=>({type:a.type,home:[a.v.home.x,a.v.home.z],path:a.v.path?.length??0,state:a.v.state}))};});
    assert.ok(dispatch.fire&&dispatch.med&&dispatch.units.length===2&&dispatch.units.every(a=>a.path>1),JSON.stringify(dispatch));
    await p.waitForFunction(()=>window.__cityEvents.active.filter(a=>['fire','medical'].includes(a.type)).length===2&&window.__cityEvents.active.filter(a=>['fire','medical'].includes(a.type)).every(a=>Math.hypot(a.v.g.position.x-a.v.home.x,a.v.g.position.z-a.v.home.z)>1),null,{timeout:30000});
    console.log('real local emergency dispatch departure',label,enabled,JSON.stringify(dispatch));
    assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
