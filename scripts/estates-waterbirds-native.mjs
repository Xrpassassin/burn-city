// Actual loopback native renderer and input proof for original waterfront birds.
// Ordinary XRPL geometry only; no held raised bridge or promenade flags.
// No time/position override during bird animations: real world tick only.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]).origin,shots=process.env.WATERBIRD_SHOTS;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ESTATES_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const results=[],pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fingerprint(page){
 return page.evaluate(()=>{const e=__estate,c=__city,b=__cityBirds,frame=[e.bridgeStart.toArray(),e.dir.toArray(),e.side.toArray(),e.bridgeLength,e.islandEntrance.toArray()];
 const point=p=>p.toArray?p.toArray():[p.x,p.y||0,p.z];
 const decks=(window.__decks||[]).map(d=>[point(d.base),point(d.dir),point(d.side),d.v0,d.v1,d.hw,d.h]);
 const colliders=c.colliders.filter(o=>Number.isFinite(o.x)&&Number.isFinite(o.z)&&Number.isFinite(o.r)&&Number.isFinite(o.h)).map(o=>[o.x,o.z,o.r,o.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
 return {frame,decks,colliders,lots:__estatesIslandLive.manifest.lots.map(l=>[l.id,l.position.x,l.position.z]),boat:__boatWorld.privateDock.base.toArray(),gate:c.S.getObjectByName('estates-city-entry-sign').position.toArray(),raised:!!e.raisedBridge,promenade:!!e.promenade,oldBirds:b.count,water:b.waterbirds?{count:b.waterbirds.count,draws:b.waterbirds.draws,triangles:b.waterbirds.triangles}:null};});
}
async function boot(device,touch,q,enabled){
 const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await ctx.addInitScript(()=>{let s=0x936a77b1;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};});
 const writes=[];await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);return r.abort();}return r.continue();});await ctx.routeWebSocket('**/*',ws=>ws.close());
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|city birds optional pass/.test(m.text()))errors.push(m.text());});
 const flags=new URLSearchParams({q,synccompile:'1',noenv:'1',planetary:'1',city:'xrpl',traffic:'1',citysrv:base,mode:'explore',view:'street',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',notrack:'1',weather:'clear',tod:'.85'});
 if(!enabled)flags.set('estateswaterbirds','0');
 await page.goto(base+'/?'+flags,{waitUntil:'commit'});
 await page.waitForFunction(()=>window.__ready&&window.__estate&&window.__estatesIslandLive&&window.__boatWorld&&window.__cityProps?.ready&&window.__buildings2?.ready&&window.__cityBirds&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
 if(enabled)await page.waitForFunction(()=>__cityBirds.waterbirds?.ready,null,{timeout:90000});
 return {ctx,page,writes,errors};
}
async function weather(page,day,rain){
 await page.evaluate(({day,rain})=>{document.getElementById('todCycle').checked=false;const t=document.getElementById('tod');t.value=day;t.dispatchEvent(new Event('input',{bubbles:true}));const w=document.getElementById('weather');w.value=rain?'rain':'clear';w.dispatchEvent(new Event('change'));},{day,rain});
 await page.waitForFunction(({day,rain})=>Math.abs(__city.U.day.value-day)<.001&&(rain?(__city.U.storm.value>=.3&&__city.U.wet.value>=.85):__city.U.wet.value<.04),{day,rain},{timeout:120000});
}
async function actualState(page){
 return page.evaluate(async()=>{
  const T=await import('three'),api=__cityBirds.waterbirds,group=__city.S.getObjectByName('estates-waterfront-waterbirds'),states=api.states(),matrix=new T.Matrix4(),v=new T.Vector3(),receipts=[];
  for(const m of group.children){const kind=m.name.endsWith('gull')?'gull':'duck',s=states.filter(x=>x.kind===kind),pose=m.geometry.attributes.bcBirdPose;for(let i=0;i<s.length;i++){m.getMatrixAt(i,matrix);v.setFromMatrixPosition(matrix);receipts.push({id:s[i].id,pos:v.toArray(),fold:pose.getX(i),flap:pose.getY(i),error:v.distanceTo(new T.Vector3(s[i].x,s[i].y,s[i].z)),foldError:Math.abs(pose.getX(i)-s[i].fold),flapError:Math.abs(pose.getY(i)-s[i].flap)});}}
  return {time:api.time,states,receipts,frame:__city.R.info.render.frame,weather:[__city.U.day.value,__city.U.storm.value,__city.U.wet.value]};
 });
}
async function capture(page,view,mode=null){
 return page.evaluate(async({view,mode})=>{
  const T=await import('three'),c=__city,e=__estate,api=__cityBirds.waterbirds,group=c.S.getObjectByName('estates-waterfront-waterbirds'),states=api.states(),old={pos:c.C.position.clone(),q:c.C.quaternion.clone(),visible:group.visible};
  const world=(u,v,y)=>e.bridgeStart.clone().addScaledVector(e.side,u).addScaledVector(e.dir,v).setY(y);
  let bird=null,eye,focus;
  if(view==='shore'){eye=world(-12,4,3.5);focus=world(-19,20,2.0);}
  else{
   bird=states.filter(s=>view==='gull'?s.kind==='gull':s.kind==='duck').find(s=>mode==='flight'?s.flight>.80:mode==='water'?s.mode==='swimming':s.mode===mode);
   if(!bird)return {missing:true,states};
   const side=new T.Vector3(Math.cos(bird.yaw),0,-Math.sin(bird.yaw)),forward=new T.Vector3(Math.sin(bird.yaw),0,Math.cos(bird.yaw));
   focus=new T.Vector3(bird.x,bird.y,bird.z);eye=focus.clone().addScaledVector(side,bird.kind==='gull'?2.8:2.0).addScaledVector(forward,-.82);eye.y+=bird.mode==='swimming'?.54:.50;
  }
  c.C.position.copy(eye);c.C.lookAt(focus);c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);const gl=c.R.getContext();
  const draw=(visible,save=false)=>{group.visible=visible;c.R.info.reset();c.comp.render();return {draws:c.R.info.render.calls,triangles:c.R.info.render.triangles,textures:c.R.info.memory.textures,...(save?{png:c.R.domElement.toDataURL('image/png').split(',')[1]}:{})};};
  const raw=visible=>{group.visible=visible;c.R.info.reset();c.R.setRenderTarget(null);c.R.render(c.S,c.C);gl.finish();const buf=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,buf);return {buf,draws:c.R.info.render.calls,triangles:c.R.info.render.triangles};};
  try{
   draw(false);draw(true);const before=draw(false,true),after=draw(true,true),repeat=draw(true,true);
   const a=raw(false),b=raw(true),r=raw(true),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,boxes=[];
   // Conservative per-bird unit-radius bound encloses every flap/fold
   // extremity, and is projected against the actual current camera.
   for(const s of states){const R=s.scale*.9,center=new T.Vector3(s.x,s.y,s.z);let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,behind=0,front=0;for(const dx of [-R,R])for(const dy of [-R,R])for(const dz of [-R,R]){const p=center.clone().add(new T.Vector3(dx,dy,dz)),cam=p.clone().applyMatrix4(c.C.matrixWorldInverse);if(cam.z>=-.01)behind++;else front++;const n=p.project(c.C),x=(n.x+1)*W/2,y=(n.y+1)*H/2;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}if(front)boxes.push(behind?[-3,-3,W+3,H+3]:[x0-3,y0-3,x1+3,y1+3]);}
   let changed=0,outside=0,repeatDiff=0;for(let i=0;i<a.buf.length;i+=4){if(a.buf[i]!==b.buf[i]||a.buf[i+1]!==b.buf[i+1]||a.buf[i+2]!==b.buf[i+2]){changed++;const x=(i/4)%W,y=Math.floor(i/4/W);if(!boxes.some(([x0,y0,x1,y1])=>x>=x0&&x<=x1&&y>=y0&&y<=y1))outside++;}if(b.buf[i]!==r.buf[i]||b.buf[i+1]!==r.buf[i+1]||b.buf[i+2]!==r.buf[i+2])repeatDiff++;}
   return {view,bird,states,time:api.time,weather:[c.U.day.value,c.U.storm.value,c.U.wet.value],before,after,repeat:{draws:repeat.draws,triangles:repeat.triangles,identical:repeat.png===after.png},raw:{changed,outside,repeatDiff,draws:b.draws-a.draws,triangles:b.triangles-a.triangles,W,H,boxes}};
  }finally{group.visible=old.visible;c.C.position.copy(old.pos);c.C.quaternion.copy(old.q);c.C.updateMatrixWorld(true);}
 },{view,mode});
}
function savePair(prefix,row,budget){
 assert.ok(!row.missing);
 for(const [k,n] of [['before','rollback-visible-off'],['after','waterbirds']]){writeFileSync(shots+'/'+prefix+'-'+n+'.png',Buffer.from(row[k].png,'base64'));delete row[k].png;}
 assert.ok(row.raw.draws>=1&&row.raw.draws<=2,'actual waterfront renderer draws at most two species');assert.ok(row.raw.triangles>0&&row.raw.triangles<=budget.triangles);if(row.raw.draws===2)assert.equal(row.raw.triangles,budget.triangles);assert.equal(row.raw.outside,0);assert.equal(row.raw.repeatDiff,0);assert.equal(row.repeat.draws,row.after.draws);assert.equal(row.repeat.triangles,row.after.triangles);assert.equal(row.repeat.identical,true);
 assert.ok(row.raw.changed>0,prefix+' actual visible pixels');return row;
}
async function farCull(page){
 return page.evaluate(()=>{const c=__city,e=__estate,g=c.S.getObjectByName('estates-waterfront-waterbirds'),old={pos:c.C.position.clone(),q:c.C.quaternion.clone(),visible:g.visible};
  c.C.position.copy(e.bridgeStart).addScaledVector(e.dir,-150).setY(12);const focus=e.bridgeStart.clone().addScaledVector(e.dir,-220).setY(9);c.C.lookAt(focus);c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
  const render=on=>{g.visible=on;c.R.info.reset();c.R.setRenderTarget(null);c.R.render(c.S,c.C);return {draws:c.R.info.render.calls,triangles:c.R.info.render.triangles};};
  try{render(true);const on=render(true),off=render(false);return {on,off};}finally{g.visible=old.visible;c.C.position.copy(old.pos);c.C.quaternion.copy(old.q);c.C.updateMatrixWorld(true);}
 });
}
async function animationStrip(page,device){
 // Actual successive clear-day rendered frames, following one bird through
 // real landing and surface drift. No animation time sampling override.
 await page.waitForFunction(()=>__cityBirds.waterbirds.states().some(b=>b.kind==='gull'&&b.mode==='landing'&&b.progress<.30),null,{timeout:90000});
 const id=await page.evaluate(()=>__cityBirds.waterbirds.states().find(b=>b.kind==='gull'&&b.mode==='landing'&&b.progress<.45)?.id);assert.ok(id);
 const out=[];for(let i=0;i<13;i++){
  const row=await page.evaluate(async id=>{const T=await import('three'),c=__city,api=__cityBirds.waterbirds,s=api.states().find(x=>x.id===id),old={pos:c.C.position.clone(),q:c.C.quaternion.clone()};if(!s)return null;
   const p=new T.Vector3(s.x,s.y,s.z),side=new T.Vector3(Math.cos(s.yaw),0,-Math.sin(s.yaw)),forward=new T.Vector3(Math.sin(s.yaw),0,Math.cos(s.yaw));c.C.position.copy(p).addScaledVector(side,2.8).addScaledVector(forward,-.82);c.C.position.y+=.54;c.C.lookAt(p);c.C.updateMatrixWorld(true);
   try{c.comp.render();return {state:s,time:api.time,png:c.R.domElement.toDataURL('image/png').split(',')[1]};}finally{c.C.position.copy(old.pos);c.C.quaternion.copy(old.q);c.C.updateMatrixWorld(true);}
  },id);assert.ok(row);writeFileSync(shots+'/'+device+'-animation-'+String(i).padStart(2,'0')+'.png',Buffer.from(row.png,'base64'));delete row.png;out.push(row);await pause(450);
 }
 assert.ok(out.some(x=>x.state.mode==='landing')&&out.some(x=>x.state.mode==='swimming'),'actual animated landing reaches water');assert.ok(out.some((x,i)=>i&&Math.abs(x.state.flap-out[i-1].state.flap)>.08));assert.ok(out.at(-1).time-out[0].time>4);
 writeFileSync(shots+'/'+device+'-animation.json',JSON.stringify({id,out},null,2));return out.map(x=>({time:x.time,mode:x.state.mode,y:x.state.y,fold:x.state.fold,flap:x.state.flap}));
}
async function actualWalk(ctx,page,touch){
 // Initial scenario is dry near shore, followed only by genuine input.
 const start=await page.evaluate(()=>{const e=__estate,p=e.bridgeStart.clone().addScaledVector(e.side,-14).addScaledVector(e.dir,-5);if(!__walkTo(p.x,p.z,{x:p.x+e.dir.x*10,z:p.z+e.dir.z*10}))throw Error('dry approach fixture failed');return __city.P.pos.toArray();});
 let cdp=null;try{
  if(touch){const b=await page.locator('#joy').boundingBox();assert.ok(b);const p={x:b.x+b.width/2,y:b.y+b.height/2};cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y-28}]});}else await page.keyboard.down('KeyW');
  let out;const t0=Date.now();while(Date.now()-t0<60000){out=await page.evaluate(()=>({p:__city.P.pos.toArray(),onGround:__city.P.onGround,wet:__estate.inLake(__city.P.pos.x,__city.P.pos.z),boat:!!window.__boat?.active,estate:__estatesIslandLive.active}));assert.ok(out.onGround&&!out.wet&&!out.boat&&!out.estate);if(Math.hypot(out.p[0]-start[0],out.p[2]-start[2])>3.5)break;await pause(120);}
  assert.ok(Math.hypot(out.p[0]-start[0],out.p[2]-start[2])>3.5);return {start,end:out};
 }finally{if(touch&&cdp){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}else await page.keyboard.up('KeyW');}
}
try{
 const promenade=false;
 for(const [device,touch,q,expected] of [['desktop',false,'medium',6],['phone',true,'low',3]].filter(x=>!process.env.WATERBIRD_DEVICE||x[0]===process.env.WATERBIRD_DEVICE)){
  let prior;
  {const {ctx,page,writes,errors}=await boot(device,touch,q,false);try{prior=await fingerprint(page);assert.equal(prior.water,null);assert.equal(prior.raised,false);assert.equal(prior.promenade,false);assert.equal(prior.oldBirds,touch?0:8);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);writeFileSync(shots+'/'+device+'-ordinary-rollback.json',JSON.stringify(prior,null,2));console.log('PASS actual rollback',device);}finally{await ctx.close();}}
  const {ctx,page,writes,errors}=await boot(device,touch,q,true);
  try{
   const sig=await fingerprint(page);assert.equal(sig.water.count,expected);assert.equal(sig.water.draws,2);assert.equal(sig.oldBirds,touch?0:8);assert.equal(sig.raised,false);assert.equal(sig.promenade,false);
   assert.ok(prior);for(const key of ['frame','decks','lots','boat','gate','oldBirds'])assert.deepEqual(sig[key],prior[key]);assert.deepEqual(sig.colliders,prior.colliders,'actual fixed collider registry unchanged');
   const tracks=await page.evaluate(async()=>{const e=__estate,c=__city,api=__cityBirds.waterbirds,{waterbirdTrackClear}=await import('/js/city-waterbirds-plan.mjs');const frame={base:e.bridgeStart,side:e.side,dir:e.dir,waterY:c.S.getObjectByName('estates-city-lake-water').position.y};return api.tracks.map(b=>({track:b,clear:waterbirdTrackClear(b,frame,(x,z)=>e.inLake(x,z),(x,z)=>window.__deckAt?.(x,z)!=null||!!window.__cityProps.partyBarge?.blocksBoat(x,z)||!!window.__cityProps.chickenWaterfront?.blocksBoat(x,z)||c.colliders.some(a=>a.r>0&&Math.hypot(x-a.x,z-a.z)<a.r+1))}));});
   assert.ok(tracks.every(t=>t.clear));writeFileSync(shots+'/'+device+'-candidate-geometry.json',JSON.stringify({sig,tracks},null,2));
   const culling=await farCull(page);assert.deepEqual(culling.on,culling.off,'actual distant city camera culls both waterbird meshes');const modes=new Map(),samples=[],pairs=[];let animation=null;
   for(const [name,day,rain] of [['day',.85,false],['night',.04,false],['rain',.85,true]]){
    await weather(page,day,rain);
    // Capture actual close flight and swimming poses, not fabricated state.
    await page.waitForFunction(()=>{const s=__cityBirds.waterbirds.states();return s.some(x=>x.kind==='gull'&&x.flight>.8)&&s.some(x=>x.kind==='duck'&&x.mode==='swimming');},null,{timeout:90000});
    for(const [view,mode] of [['gull','flight'],['duck','water']]){
     let row=await capture(page,view,mode);if(row.missing){await page.waitForFunction(({view,mode})=>__cityBirds.waterbirds.states().some(x=>x.kind===view&&(mode==='flight'?x.flight>.8:x.mode==='swimming')),{view,mode},{timeout:90000});row=await capture(page,view,mode);}
     pairs.push(savePair(device+'-'+name+'-'+view,row,sig.water));
    }
    const scenic=await capture(page,'shore');if(!scenic.missing&&scenic.raw.changed>0)pairs.push(savePair(device+'-'+name+'-shore',scenic,sig.water));
    if(touch&&name==='day')animation=await animationStrip(page,device);
    const sample=await actualState(page);samples.push(sample);console.log('PASS WEATHER',device,name,JSON.stringify({budget:sig.water,visible:pairs.slice(-3).map(x=>[x.view,x.raw.changed,x.raw.outside])}));
   }
   // Real animation progression. Observe actual instance matrices, wing
   // attributes and stage changes over an actual world-tick interval.
   const start=await actualState(page),t0=Date.now();samples.push(start);let finish=start;
   while(Date.now()-t0<85000){
    const s=await actualState(page);finish=s;samples.push(s);for(const b of s.states){const key=b.kind;if(!modes.has(key))modes.set(key,new Set());modes.get(key).add(b.mode);}
    assert.ok(s.receipts.every(r=>r.error<.0001&&r.foldError<1e-6&&r.flapError<1e-6));
    const full=[...modes.values()].every(set=>['cruise','landing','swimming','takeoff'].every(m=>set.has(m)));
    if(full&&s.time-start.time>=10)break;
    await pause(850);
   }
   assert.ok(finish.time-start.time>=10&&[...modes.values()].every(set=>['cruise','landing','swimming','takeoff'].every(m=>set.has(m))),JSON.stringify([...modes].map(([k,s])=>[k,[...s]])));
   assert.ok(samples.some((s,i)=>i&&s.states.some((b,j)=>Math.hypot(b.x-samples[i-1].states[j].x,b.y-samples[i-1].states[j].y,b.z-samples[i-1].states[j].z)>.04)));
   const walk=await actualWalk(ctx,page,touch);await page.screenshot({path:shots+'/'+device+'-actual-walk.png'});assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
   const result={device,promenade,sig:{...sig,colliders:sig.colliders.length},tracks,samples,modes:[...modes].map(([k,s])=>[k,[...s]]),pairs,walk,animation,culling,writes,errors};results.push(result);writeFileSync(shots+'/'+device+'-native.json',JSON.stringify(result,null,2));console.log('PASS NATIVE',device,promenade,JSON.stringify({budget:sig.water,modes:result.modes,samples:samples.length,walk}));
  }catch(e){await page.screenshot({path:shots+'/'+device+'-failure.png'}).catch(()=>{});writeFileSync(shots+'/'+device+'-failure.json',JSON.stringify({errors,writes},null,2));throw e;}finally{await ctx.close();}
 }
}finally{writeFileSync(shots+'/summary.json',JSON.stringify(results.map(r=>({device:r.device,promenade:r.promenade,sig:r.sig,modes:r.modes,walk:r.walk,animation:r.animation,culling:r.culling,pairs:r.pairs.map(p=>({view:p.view,time:p.time,raw:p.raw,weather:p.weather}))})),null,2));await browser.close();}
