// Actual city scene, actual Marshal opt-in and server accepted fictional shot.
// No synthetic threat or NPC pose injection. One passive fixture positions the
// player near an actual ambient actor on checked open ground; both query modes use
// existing real shared authority; rollback disables only the new cosmetic pose.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8512').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const view=process.argv[3]||'desktop',rollback=process.argv[4]==='rollback';
assert.ok(['desktop','landscape','portrait'].includes(view));
const touch=view!=='desktop',viewport=touch?(view==='landscape'?{width:568,height:320}:{width:390,height:844}):{width:960,height:640};
const out=join(resolve(process.env.CROWD_SHOTS||'crowd-panic-proof'),view+'-'+(rollback?'rollback':'candidate'));await mkdir(out,{recursive:true});
const browser=await chromium.launch({...(process.env.CITY_CHROME?{executablePath:process.env.CITY_CHROME}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
await context.routeWebSocket(u=>u.origin!==origin.replace(/^http/,'ws'),s=>s.close());
const page=await context.newPage(),errors=[],wire=[],report={view,viewport,rollback,errors,wire};let self,layout;
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/^(citizens: falling back|citylife )|Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
page.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w'){self=m.id;layout=m.fightLayout;}if(m.t==='wanted-shot'||(m.t==='wanted'&&m.id===self))wire.push(m);}catch{}})});
const press=l=>touch?l.tap({timeout:20000}):l.click({timeout:20000});
const capture=async name=>{await page.screenshot({path:join(out,name+'.png'),timeout:30000});};
try{
 await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'3,56,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin,crowdreaction:rollback?'0':'1'}),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityCitizens?.ready&&window.__cityCitizens.agents.some(a=>!a.named&&!a.beach&&!a.hidden)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
 const scout=()=>page.evaluate(()=>{const p=window.__city.P.pos,cc=window.__cityCitizens;return cc.agents.filter(a=>!a.named&&!a.beach&&!a.hidden).map(a=>({slot:a.crowdSlot,model:a.model,d:Math.hypot(a.x-p.x,a.z-p.z),near:!!a.slot,x:a.x,z:a.z,auth:a.authorityBound||false})).sort((a,b)=>a.d-b.d).slice(0,12);});
 report.scout=await scout(); console.log('Actual citizen scout',JSON.stringify(report.scout));
 assert.ok(layout?.boxes,'actual room layout receipt');
 report.fixture=await page.evaluate(async raw=>{
  const {isMapped,indexBoxes,segmentBlocked}=await import('/js/city-layout-core.mjs'); const layout={...raw,index:indexBoxes(raw.boxes)};
  const c=window.__city,cc=window.__cityCitizens,P=c.P.pos;
  const usable=cc.agents.filter(a=>!a.named&&!a.beach&&!a.hidden&&!a.authorityBound&&!a.scuffling&&!a.ko&&Math.hypot(a.x,a.z)<250).sort((a,b)=>Math.hypot(a.x-P.x,a.z-P.z)-Math.hypot(b.x-P.x,b.z-P.z));
  for(const a of usable)for(const theta of [a.yaw+Math.PI,a.yaw+1.3,a.yaw-1.3,0,Math.PI/2,Math.PI,3*Math.PI/2]){
   const x=a.x+Math.sin(theta)*3.4,z=a.z+Math.cos(theta)*3.4;
   if(!isMapped(layout,{x,y:0,z})||segmentBlocked(layout.index,{x,y:0,z},{x:a.x,y:0,z:a.z})||c.groundAt(x,z,.45)>.25||c.colliders.some(o=>o.h>.05&&Math.hypot(x-o.x,z-o.z)<o.r+.65))continue;
   // Only the passive test player is initially staged. The actual citizen,
   // route, movement, shared threat and all subsequent controls are untouched.
   P.set(x,0,z);c.P.vel.set(0,0,0);c.avatar.position.copy(P);c.input.yp.yaw=Math.atan2(x-a.x,z-a.z);c.input.yp.pitch=.03;c.C.position.set(x,2.5,z);
   return {slot:a.crowdSlot,model:a.model,point:[x,z],citizen:[a.x,a.z],yaw:c.input.yp.yaw};
  }throw Error('No actual ambient citizen on checked reachable ground');
 },layout);
 console.log('Passive fixture near real citizen',JSON.stringify(report.fixture));
 await page.waitForFunction(()=>window.__cityCitizens.agents.some(a=>!a.named&&!a.beach&&!a.authorityBound&&!a.hidden&&a.slot?.root.visible&&Math.hypot(a.x-window.__city.P.pos.x,a.z-window.__city.P.pos.z)<12),null,{timeout:60000});
 await capture('calm');
 const settings=page.getByRole('button',{name:'Settings',exact:true});
 if(await settings.isVisible()){await press(settings);await press(page.getByRole('tab',{name:'Destinations',exact:true}));}else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
 await press(page.locator('[data-city-action="infamous"]'));await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await page.getByRole('progressbar',{name:'Shield'}).waitFor({state:'visible',timeout:30000});assert.ok(wire.some(m=>m.t==='wanted'&&m.active));
 const entered=await page.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(entered[0]-report.fixture.point[0],entered[2]-report.fixture.point[1])<.3,'real opt-in remains at same ground point');
 await press(page.getByRole('button',{name:'Gear',exact:true}));await press(page.getByRole('button',{name:'Pulse sidearm',exact:true}));await page.getByRole('button',{name:'Fire',exact:true}).waitFor({state:'visible',timeout:20000});
 // Read actual live model transforms and prior authored bone quaternions (the
 // existing life-layer saved map), never write a citizen transform or threat.
 await page.evaluate(async qaCloseup=>{const {fleeTarget,namedCivilianEligible}=await import('/js/infamous-crowd-core.mjs');const THREE=await import('three'); const matrix=new THREE.Matrix4(),pos=new THREE.Vector3(),rot=new THREE.Quaternion(),scale=new THREE.Vector3(),euler=new THREE.Euler(0,0,0,'YXZ');
  const frames=window.__crowdPoseFrames=[];let last=performance.now();let active=true;window.__endCrowdSampling=()=>active=false;
  // QA-only matched close-up of the actual animated rig and same authored
  // gait without cosmetic additions. Never modify route, camera controls or
  // persisted actor data; restore every sampled visual transform immediately.
  function closeup(c,a){
   const slot=a.slot,p=a.crowdPanicPose,r=c.R,canvas=r.domElement;if(!slot?.root.visible||!p||!slot.saved?.size||window.__crowdCloseup)return;
   const camera=c.C.clone();camera.fov=42;camera.zoom=1;camera.near=.08;camera.far=90;camera.aspect=canvas.width/canvas.height;camera.updateProjectionMatrix();
   let chosen=null;for(const turn of [1.15,-1.15,.7,-.7,0,Math.PI]){const angle=a.yaw+turn,x=a.x+Math.sin(angle)*3.1,z=a.z+Math.cos(angle)*3.1;if(!c.colliders.some(o=>o.h>1.6&&Math.hypot(x-o.x,z-o.z)<o.r+.25)){chosen={x,z};break;}}
   if(!chosen)return;
   camera.position.set(chosen.x,a.y+1.55,chosen.z);camera.lookAt(a.x,a.y+1.03,a.z);camera.updateMatrixWorld(true);
   const saved=[...slot.saved].map(([b,rest])=>({b,rest,actual:b.quaternion.clone()}));const actualPitch=slot.root.rotation.x,oldTarget=r.getRenderTarget();
   try{r.setRenderTarget(null);const startDraw=r.info.render.calls,startTri=r.info.render.triangles;r.render(c.S,camera);const after=canvas.toDataURL('image/png'),afterRender={draws:r.info.render.calls-startDraw,triangles:r.info.render.triangles-startTri};
    for(const x of saved)x.b.quaternion.copy(x.rest);slot.root.rotation.x=actualPitch-p.root;slot.root.updateMatrixWorld(true);const midDraw=r.info.render.calls,midTri=r.info.render.triangles;r.render(c.S,camera);const before=canvas.toDataURL('image/png'),beforeRender={draws:r.info.render.calls-midDraw,triangles:r.info.render.triangles-midTri};
    if(before!==after)window.__crowdCloseup={before,after,beforeRender,afterRender,slot:a.crowdSlot,model:a.model,flinch:p.flinch,root:p.root,position:[a.x,a.y,a.z],camera:camera.position.toArray()};
   }finally{for(const x of saved)x.b.quaternion.copy(x.actual);slot.root.rotation.x=actualPitch;slot.root.updateMatrixWorld(true);r.setRenderTarget(oldTarget);}
  }
  function frame(at){if(!active||frames.length>=160)return;requestAnimationFrame(frame);const c=window.__city,cc=window.__cityCitizens,n=performance.now();const ts=window.__cityThreats||[];const shots=ts.filter(t=>t.kind==='shot');const samples=[];
   if(shots.length){for(const a of cc.agents){if(a.named||a.beach||a.hidden||a.authorityBound||a.ko||a.scuffling)continue;const f=fleeTarget(a.x,a.z,ts,n,{});if(f?.kind!=='shot')continue;const d=Math.hypot(a.x-c.C.position.x,a.z-c.C.position.z);if(d>65)continue;
    const p=a.crowdPanicPose,s=a.slot;let arm=null,root=null,far=null;const weights={flinch:p?.flinch||0,hurry:p?.hurry||0,root:p?.root||0};
    if(s?.root.visible){root=s.root.rotation.x;const free=s.protectedArm==='L'?'R':'L',b=s.bones['forearm'+free],rest=s.saved?.get(b);arm=b&&rest?b.quaternion.angleTo(rest):0;}
    else{const mesh=cc.far[a.model]?.mesh;if(mesh?.visible){for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,matrix);matrix.decompose(pos,rot,scale);if(Math.hypot(pos.x-a.x,pos.z-a.z)<.035){far=euler.setFromQuaternion(rot,'YXZ').x;break;}}}}
    samples.push({slot:a.crowdSlot,model:a.model,x:a.x,z:a.z,y:a.y,v:a.v,walk:a.walkWeight,kind:f.kind,panic:f.panic,near:root!==null,root,far,arm,handsBusy:s?.handsBusy||false,protectedArm:s?.protectedArm||null,weights});
   }}
   frames.push({at,delta:at-last,time:n,shots:shots.length,samples,stats:{near:cc.stats.near,far:cc.stats.far,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,objects:c.S.children.length},excluded:cc.agents.filter(a=>((a.named&&!namedCivilianEligible(a))||a.beach||a.authorityBound)&&a.crowdPanicPose).length});last=at;
   if(qaCloseup&&shots.length&&!window.__crowdCloseup){const a=cc.agents.find(a=>a.slot?.root.visible&&!a.named&&!a.beach&&!a.authorityBound&&a.crowdPanicPose?.flinch>.43&&!a.slot.handsBusy);if(a)try{closeup(c,a);}catch(e){window.__crowdCloseupError=String(e);}}
  }requestAnimationFrame(frame);
 },process.env.CROWD_MATCHED_CLOSEUP==='1');
 await press(page.getByRole('button',{name:'Fire',exact:true}));
 await page.waitForFunction(()=>window.__cityThreats?.some(t=>t.kind==='shot'),null,{timeout:20000});
 await page.waitForFunction(()=>{const fs=window.__crowdPoseFrames||[];return fs.some(f=>f.shots&&f.samples.some(a=>a.near&&a.arm!==null));},null,{timeout:15000});
 if(!rollback)await page.waitForFunction(()=>window.__crowdPoseFrames?.some(f=>f.samples.some(a=>a.near&&a.weights.flinch>.25)),null,{timeout:12000});
 await capture('reaction');
 await page.waitForFunction(()=>window.__crowdPoseFrames?.filter(f=>f.shots).length>=4,null,{timeout:16000});
 const samples=await page.evaluate(()=>{window.__endCrowdSampling();return window.__crowdPoseFrames;});report.frames=samples;
 const close=await page.evaluate(()=>window.__crowdCloseup||null);if(close){const {before,after,...meta}=close;report.closeup=meta;assert.deepEqual(meta.beforeRender,meta.afterRender,'same actor/scene camera adds no draws or triangles');await writeFile(join(out,'authored-same-frame.png'),Buffer.from(before.split(',')[1],'base64'));await writeFile(join(out,'panic-same-frame.png'),Buffer.from(after.split(',')[1],'base64'));}
 assert.ok(wire.some(m=>m.t==='wanted-shot'&&m.id===self),'actual server shared shot, not synthesized');
 const rows=samples.flatMap(f=>f.samples),near=rows.filter(a=>a.near),far=rows.filter(a=>a.far!==null);assert.ok(rows.length>=4&&near.length>0,'actual city NPC reactions in view');assert.ok(samples.every(f=>f.excluded===0),'shared, ineligible named and beach actors never affected by ambient presentation');
 const strongest=rows.reduce((a,b)=>a.weights.flinch>b.weights.flinch?a:b);
 if(rollback){assert.ok(rows.every(a=>a.weights.root===0&&a.weights.flinch===0&&a.weights.hurry===0));}
 else{
  assert.ok(near.some(a=>a.weights.flinch>.25&&!a.handsBusy&&a.arm>.15),'actual nearby rig flexed on real burst');
  assert.ok(near.some(a=>Math.abs(a.weights.root)>.015&&Math.abs(a.root-a.weights.root)<.018),'actual near root tilt tracks bounded pose');
  assert.ok(rows.some(a=>a.weights.hurry>.10),'actual fleeing speed appears in presentation');
  assert.ok(rows.every(a=>a.weights.root>=-.05&&a.weights.root<=.075));
  if(far.length)assert.ok(far.some(a=>Math.abs(a.weights.root)>.01&&Math.abs(a.far-a.weights.root)<.025),'actual far mesh root tilt parity');
 }
 assert.deepEqual(errors,[]);await press(page.getByRole('button',{name:'Stand down',exact:true}));await page.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:20000});
 report.summary={frames:samples.length,near:near.length,far:far.length,actors:new Set(rows.map(a=>a.slot)).size,strongest,armPeak:Math.max(...near.map(a=>a.arm||0)),rootPeak:Math.max(...rows.map(a=>Math.abs(a.weights.root))),hurryPeak:Math.max(...rows.map(a=>a.weights.hurry)),draws:samples.map(f=>f.stats.draws),tris:samples.map(f=>f.stats.tris),frameMs:samples.map(f=>f.delta)};
 console.log('Actual crowd reaction',JSON.stringify({...report.summary,draws:report.summary.draws.slice(-15),tris:report.summary.tris.slice(-15),frameMs:report.summary.frameMs.slice(-15)}));
}catch(e){report.error=e.stack;console.error(e);try{report.diagnostic=await page.evaluate(()=>({ready:window.__ready,agentCount:window.__cityCitizens?.agents?.length,position:window.__city?.P?.pos?.toArray(),agents:window.__cityCitizens?.agents?.filter(a=>!a.named&&!a.beach&&!a.hidden).map(a=>({slot:a.crowdSlot,x:a.x,z:a.z,near:!!a.slot})),threats:window.__cityThreats,frames:window.__crowdPoseFrames,active:window.__cityWanted?.active}));await capture('failure');}catch{}}
finally{await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();}if(report.error)process.exitCode=1;
