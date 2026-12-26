// Actual INFAMOUS public city, native input and actual compositor rendering.
// Only read-only visual probes on existing city geometry; no injected position,
// camera, aim, target, authority, or attack state.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import WebSocket from 'ws';
import sharp from 'sharp';
import {indexBoxes,isMapped,segmentBlocked} from '../client/js/city-layout-core.mjs';
import {CITY_PULSE} from '../client/js/city-pulse-spec.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.OPTICS_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const delay=ms=>new Promise(r=>setTimeout(r,ms)),wait=120000;
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
const near=(a,b,e=.001)=>assert.ok(Math.abs(a-b)<=e,`${a} vs ${b}`);
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await delay(35);}assert.fail('actual room receipt missing');}
const fixtures=[['portrait',390,844,true],['landscape',844,390,true],['desktop',960,700,false]];
const rawFrame=({at,frame,zoom,eff,raw,amount,width,body,prop,pose,cam,q,id})=>({at,frame,zoom,eff,raw,amount,width,body,prop,pose,cam,q,id});
async function settle(p){
 await p.evaluate(()=>window.__opticSettle={n:0,last:null});
 return p.waitForFunction(()=>{
  const c=window.__city,v=window.__opticSettle,now={p:c.C.position.toArray(),q:c.C.quaternion.toArray(),frame:c.R.info.render.frame};
  if(v.last&&now.frame!==v.last.frame){
   const d=Math.hypot(...now.p.map((x,i)=>x-v.last.p[i])),q=Math.hypot(...now.q.map((x,i)=>x-v.last.q[i]));v.n=d<.005&&q<.001?v.n+1:0;
  }
  v.last=now;return v.n>=3?now:false;
 },null,{timeout:30000}).then(h=>h.jsonValue());
}
// Real panel layout during both ordinary and scoped combat. DOM hitboxes
// must remain usable, and the readout must not cover the actual aim centre.
async function fieldHUD(p,scoped,touch){
 const d=await p.evaluate(({scoped,touch})=>{
  const panel=document.querySelector('.bc-wanted-panel'),r=panel.getBoundingClientRect();
  const ring=document.querySelector('#infamousScope .is-ring'),lens=ring?.getBoundingClientRect();
  const visible=e=>!e.hidden&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible';
  const actions=[...panel.querySelectorAll('button')].filter(visible);
  const rect=e=>{const a=e.getBoundingClientRect();return [a.x,a.y,a.width,a.height];};
  const cover=[],overlaps=[];
  for(const a of actions){
   const b=a.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
   if(!a.contains(hit)||b.x<0||b.y<0||b.right>innerWidth+.5||b.bottom>innerHeight+.5||(touch&&(b.width<44||b.height<44)))cover.push([a.textContent,rect(a),hit?.id||hit?.className||null]);
   for(const other of actions){if(a===other)continue;const c=other.getBoundingClientRect();
    if(b.left<c.right-.5&&b.right>c.left+.5&&b.top<c.bottom-.5&&b.bottom>c.top+.5)overlaps.push([a.textContent,other.textContent]);
   }
  }
  const context=document.querySelector('#prompt'),promptVisible=context&&visible(context),promptBox=promptVisible?context.getBoundingClientRect():null;
  const promptHit=promptBox?context.contains(document.elementFromPoint(promptBox.x+promptBox.width/2,promptBox.y+promptBox.height/2)):true;
  const contextOverlap=promptBox?[panel,...actions].some(e=>{const a=e.getBoundingClientRect();return a.left<promptBox.right-.5&&a.right>promptBox.left+.5&&a.top<promptBox.bottom-.5&&a.bottom>promptBox.top+.5;}):false;
  const centre=[innerWidth/2,innerHeight/2],clear=![panel,...actions].some(e=>{const a=e.getBoundingClientRect();return a.left<centre[0]+12&&a.right>centre[0]-12&&a.top<centre[1]+12&&a.bottom>centre[1]-12;});
  const style=getComputedStyle(panel),wideDesktop=!touch&&innerWidth>=900&&innerHeight>=620&&innerWidth/innerHeight>=4/3;
  return {panel:rect(panel),area:r.width*r.height/(innerWidth*innerHeight),edge:parseFloat(style.borderInlineStartWidth),shadow:style.boxShadow,
    lens:scoped&&lens?rect(ring):null,gutter:!scoped||!wideDesktop||!!lens&&r.right<=lens.left-4,clear,cover,overlaps,promptHit,contextOverlap,
    names:actions.map(a=>a.getAttribute('aria-label')||a.textContent),width:innerWidth,height:innerHeight};
 },{scoped,touch});
 assert.ok(d.clear&&d.gutter&&d.promptHit&&!d.contextOverlap&&d.area<(touch ? .18 : .09)&&d.edge===2&&d.shadow==='none','unobstructed compact field HUD '+JSON.stringify(d));
 assert.deepEqual(d.cover,[],'actual controls are reachable '+JSON.stringify(d));assert.deepEqual(d.overlaps,[]);
 assert.ok(['Gear','Fire','Aim','Reload','Stand down'].every(n=>d.names.includes(n)),'all combat controls remain present '+JSON.stringify(d));
 console.log('actual field HUD',scoped?'scoped':'normal',JSON.stringify(d));
}
async function center(p,selector){
 const b=await p.locator(selector).boundingBox();assert.ok(b,selector+' visible');
 const pt={x:b.x+b.width/2,y:b.y+b.height/2};
 assert.ok(await p.evaluate(({selector,...pt})=>document.elementFromPoint(pt.x,pt.y)?.closest(selector)!=null,{selector,...pt}),selector+' actual hit target');
 return pt;
}
async function nativeLook(p,ctx,touch){
 const before=await settle(p);
 if(touch){
  const dev=await ctx.newCDPSession(p);
  try{
   const pinch=await p.evaluate(()=>{
    const can=window.__city.R.domElement;
    for(let y=innerHeight*.60;y>innerHeight*.24;y-=18)for(const x of [innerWidth*.5,innerWidth*.36,innerWidth*.64]){
     const a=x-65,b=x+65;
     if([a,a+15,a+30,b-30,b-15,b].every(x=>document.elementFromPoint(x,y)===can))return {a,b,y};
    }
   });
   assert.ok(pinch,'two real unobstructed canvas contacts');
   const pts=d=>[{id:10,x:pinch.a+d,y:pinch.y},{id:11,x:pinch.b-d,y:pinch.y}];
   await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pts(0)});
   for(const d of [10,20,30])await dev.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pts(d)});
   await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   const pinched=await settle(p);
   assert.ok(distance(pinched.p,before.p)>.3,'actual pinch changed camera distance preference');
   const look=await p.evaluate(()=>{const can=window.__city.R.domElement;for(let y=innerHeight*.60;y>innerHeight*.24;y-=15)for(const x of [innerWidth*.5,innerWidth*.35,innerWidth*.65])if([y,y-30,y-60].every(v=>document.elementFromPoint(x,v)===can))return {x,y};});
   assert.ok(look,'actual canvas drag path');
   const pitch=await p.evaluate(()=>window.__city.input.yp.pitch);
   await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:12,...look}]});
   for(const d of [20,40,60])await dev.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:12,x:look.x,y:look.y-d}]});
   await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   assert.ok(await p.evaluate(p=>window.__city.input.yp.pitch>p+.15,pitch),'trusted look-up turns actual view');
  }finally{await dev.detach();}
 }else{
  const look=await p.evaluate(()=>{const can=window.__city.R.domElement;for(let y=innerHeight*.65;y>innerHeight*.3;y-=20)for(const x of [innerWidth*.5,innerWidth*.35,innerWidth*.65])if([y,y-50,y-108].every(v=>document.elementFromPoint(x,v)===can))return {x,y};});
  assert.ok(look);
  await p.mouse.move(look.x,look.y);await p.mouse.wheel(0,130);const zoomed=await settle(p);
  assert.ok(distance(zoomed.p,before.p)>.3,'actual desktop wheel changed camera distance preference');
  const pitch=await p.evaluate(()=>window.__city.input.yp.pitch);
  await p.mouse.down({button:'right'});await p.mouse.move(look.x,look.y-108,{steps:6});await p.mouse.up({button:'right'});
  assert.ok(await p.evaluate(p=>window.__city.input.yp.pitch>p+.15,pitch),'trusted mouse look-up turns actual view');
 }
 return settle(p);
}
async function probe(p){
 return p.evaluate(async()=>{
  const THREE=await import('three'),c=window.__city,cam=c.C,root=c.N.XRP.group,targets=[],frames=[],v=new THREE.Vector3();
  // Actual unchanged XRP facade that the native player has looked toward.
  root.traverse(m=>{
   if(!m.isMesh||!m.visible||!m.geometry||!m.material?.visible||Array.isArray(m.material))return;
   m.geometry.computeBoundingBox();const b=m.geometry.boundingBox;if(!b)return;
   const corners=[];for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])corners.push(new THREE.Vector3(x,y,z));
   const project=()=>{
    const points=corners.map(v0=>v.copy(v0).applyMatrix4(m.matrixWorld).project(cam).toArray());
    return {minx:Math.min(...points.map(p=>p[0])),maxx:Math.max(...points.map(p=>p[0])),
     miny:Math.min(...points.map(p=>p[1])),maxy:Math.max(...points.map(p=>p[1])),depth:points.every(p=>p[2]>-1&&p[2]<1)};
   };
   const q=project();
   if(!q.depth||q.minx>.14||q.maxx<-.14||q.miny>.14||q.maxy<-.14)return;
   targets.push({m,project});
  });
  for(const {m,project} of targets.slice(0,8)){
   const old=m.onAfterRender;
   m.onAfterRender=function(renderer,scene,camera,...args){
    old?.call(this,renderer,scene,camera,...args);
    if(camera!==cam||scene!==c.S||frames.length>=2400)return;
    const cs=window.__cityWanted.combat.state(),q=project(),prop=c.S.getObjectByName('infamous-pulse-view');
    frames.push({id:m.uuid,at:performance.now(),frame:renderer.info.render.frame,zoom:cam.zoom,eff:cam.getEffectiveFOV(),raw:cam.fov,amount:cs.adsAmount,
     width:(q.maxx-q.minx)*innerWidth/2,body:c.avatar.visible,prop:prop?.visible,pose:c.P.pos.toArray(),cam:cam.position.toArray(),q:cam.quaternion.toArray()});
   };
  }
  window.__opticProof=frames;
  window.__opticInputs=[];
  for(const type of ['pointerdown','pointerup','pointercancel'])document.addEventListener(type,e=>{
   if(e.target.closest?.('.bc-wanted-strike')||e.target.closest?.('#joy'))window.__opticInputs.push({type,id:e.pointerId,trusted:e.isTrusted,at:performance.now(),fire:!!e.target.closest?.('.bc-wanted-strike')});
  },true);
  return targets.slice(0,8).map(({m})=>m.uuid);
 });
}
async function capture(p,label){const png=await p.screenshot({scale:'css',timeout:30000});if(shots)writeFileSync(shots+'/'+label+'.png',png);return png;}
// Matched before/after image evidence with the actual same camera, wanted
// state and scene. Disable ONLY the new presentation sheet temporarily;
// the original city renderer and combat state continue unmodified.
async function captureLegacy(p,label){
 if(!shots)return;
 const pose=()=>p.evaluate(()=>({camera:window.__city.C.position.toArray(),q:window.__city.C.quaternion.toArray(),zoom:window.__city.C.zoom,pos:window.__city.P.pos.toArray(),active:window.__cityWanted.active}));
 const before=await pose();
 await p.evaluate(()=>{document.querySelector('link[href$="/city-wanted-hud.css"]').disabled=true;});
 try{
  await p.waitForFunction(()=>getComputedStyle(document.querySelector('.bc-wanted-panel')).display!=='grid');
  await capture(p,label+'-before');
 }finally{await p.evaluate(()=>{document.querySelector('link[href$="/city-wanted-hud.css"]').disabled=false;});}
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.bc-wanted-panel')).display==='grid');
 const after=await pose();
 assert.equal(after.active,before.active);near(after.zoom,before.zoom,1e-6);
 assert.ok(distance(before.camera,after.camera)<.05&&distance(before.q,after.q)<.005&&distance(before.pos,after.pos)<.05,'comparison preserves actual native camera and pose');
}
// Actual screenshots: the unchanged scene inside the scope should resemble
// the corresponding enlarged central portion of the wide frame, not the
// original unzoomed patch. Exclude scope crossbars, outer mask and low body.
// All viewports use the same predeclared two bands around the crosshair.
// Exclude pixels occluded by the real DOM HUD in either frame or at the
// source of the enlarged view. Do not select pixels based on color/error.
function samplePositions(w,h,ratio){
 const s=Math.min(w,h),cx=(w-1)/2,cy=(h-1)/2,pts=[];
 for(const [lo,hi] of [[-.28,-.08],[.04,.15]])for(let y=Math.ceil(cy+lo*s);y<cy+hi*s;y+=2)
  for(let x=Math.ceil(cx-.28*s);x<cx+.28*s;x+=2){
   if(Math.abs(x-cx)<.08*s||Math.hypot(x-cx,y-cy)>.34*s)continue;
   pts.push([x,y,cx+(x-cx)/ratio,cy+(y-cy)/ratio]);
  }
 return pts;
}
async function hudMask(p,pts,wide){
 return p.evaluate(({pts,wide})=>{
  const canvas=window.__city.R.domElement;
  return pts.map(([x,y,sx,sy])=>document.elementFromPoint(x,y)===canvas&&
   (!wide||document.elementFromPoint(sx,sy)===canvas));
 },{pts,wide});
}
async function pixelScale(wide,scoped,pts,wideMask,scopeMask){
 const a=await sharp(wide).removeAlpha().raw().toBuffer({resolveWithObject:true});
 const b=await sharp(scoped).removeAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(a.info.width,b.info.width);assert.equal(a.info.height,b.info.height);
 const w=a.info.width;
 const px=(im,x,y,k)=>{const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0,at=(a,b)=>im.data[(b*w+a)*3+k];return (at(x0,y0)*(1-fx)+at(x0+1,y0)*fx)*(1-fy)+(at(x0,y0+1)*(1-fx)+at(x0+1,y0+1)*fx)*fy;};
 let zoom=0,wideErr=0,n=0;
 for(const [i,[x,y,sx,sy]] of pts.entries()){
  if(!wideMask[i]||!scopeMask[i])continue;
  for(let k=0;k<3;k++){const value=px(b,x,y,k);zoom+=Math.abs(value-px(a,sx,sy,k));wideErr+=Math.abs(value-px(a,x,y,k));n++;}
 }
 return {samples:n,scaledError:zoom/n,unscaledError:wideErr/n};
}
async function rawRival(view,position){
 const map={...view,index:indexBoxes(view.boxes)},candidates=[[-1,55.8],[2.8,60],[6,55.8],[2.8,51.8]];
 const target=candidates.map(([x,z])=>({x,y:0,z})).find(p=>Math.hypot(position[0]-p.x,position[2]-p.z)<CITY_PULSE.range-1&&isMapped(map,p)&&!segmentBlocked(map.index,{x:position[0],y:position[1],z:position[2]},p));
 assert.ok(target,'existing checked nearby street lane');
 const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city'),events=[];let id=null;
 const pose=()=>{if(ws.readyState===1)ws.send(JSON.stringify({t:'p',...target,r:0,md:'w',layoutV:view.v}));};
 ws.on('message',data=>{const m=JSON.parse(data);if(m.t==='w'){id=m.id;pose();}if(m.t==='wanted'||m.t==='wanted-kit')events.push(m);});
 await until(()=>id!==null);const hb=setInterval(pose,300);
 return {get id(){return id;},events,enter:()=>{pose();ws.send(JSON.stringify({t:'wanted',op:'street-start',origin:target,layoutV:view.v}));},close(){clearInterval(hb);ws.close();}};
}
try{
 for(const [label,width,height,touch] of fixtures){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});
  await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[],out=[],received=[];let view=null,ownId=null,rival=null;
  p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(/Shader Error|VALIDATE_STATUS/.test(e.text()))errors.push(e.text());});
  p.on('websocket',ws=>{ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')out.push(m);}catch{}});ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='w'&&m.fightLayout){view=m.fightLayout;ownId=m.id;}if(m.t==='wanted'||m.t==='wanted-kit')received.push(m);}catch{}});});
  const press=loc=>touch?loc.tap():loc.click(),btn=name=>p.getByRole('button',{name,exact:true}),fire=p.locator('.bc-wanted-strike'),aim=p.locator('.bc-wanted-aim'),sight=p.locator('.bc-wanted-sight');
  const state=()=>p.evaluate(()=>({combat:window.__cityWanted.combat.state(),pos:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch,camera:window.__city.C.position.toArray(),body:window.__city.avatar.visible,overlay:document.getElementById('infamousScope')?.hidden,joy:{...window.__city.input.joy},use:document.querySelector('#tUse').className}));
  const scopeUp=()=>p.waitForFunction(()=>window.__cityWanted.combat.adsAmount>.999&&window.__city.C.getEffectiveFOV()<8.1&&!document.getElementById('infamousScope').hidden,null,{timeout:15000});
  const scopeDown=z=>p.waitForFunction(z=>window.__cityWanted.combat.adsAmount===0&&Math.abs(window.__city.C.zoom-z)<1e-6&&document.getElementById('infamousScope').hidden,z,{timeout:15000});
  const shotsSent=()=>out.filter(m=>m.op==='pulse-fire').length;
  try{
   const q=new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',citysrv:origin,noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0'});
   await p.goto(origin+'/?'+q,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:wait});
   assert.ok(view&&ownId);const start=await state();
   await nativeLook(p,ctx,touch);const looked=await state();assert.ok(distance(looked.pos,start.pos)<.05);
   await press(btn('Speak to Marshal Vale'));await press(btn('Defy the marshal · opt into PvP'));await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:20000});
   await press(btn('Gear'));await press(btn('Pulse sidearm'));
   await p.waitForFunction(()=>window.__cityWanted.gearState().equipped==='city-pulse'&&window.__city.S.getObjectByName('infamous-pulse-view')?.visible&&!document.querySelector('.bc-wanted-strike').hidden,null,{timeout:20000});
   for(const id of ['dot','acog']){await press(sight);await p.waitForFunction(id=>window.__cityWanted.combat.sight===id,id);}
   // Existing lower-powered explicit optic; the next sight is the existing high-zoom scope.
   await press(aim);await p.waitForFunction(()=>window.__cityWanted.combat.adsAmount>.999&&Math.abs(window.__city.C.getEffectiveFOV()-18)<.1,null,{timeout:15000});
   await press(aim);await scopeDown(start.combat.zoom);await press(sight);await p.waitForFunction(()=>window.__cityWanted.combat.sight==='scope');
   await settle(p);const targets=await probe(p);assert.ok(targets.length,'real existing facade overlaps the aimed region');
   await p.waitForFunction(()=>window.__opticProof.some(f=>f.amount===0&&f.width>0),null,{timeout:15000});
   const baseline=await state(),expectedRatio=Math.tan(baseline.combat.fov*Math.PI/360)/Math.tan(8*Math.PI/360);
   await fieldHUD(p,false,touch);await captureLegacy(p,label+'-wide');
   const pts=samplePositions(width,height,expectedRatio),wideMask=await hudMask(p,pts,true),wide=await capture(p,label+'-wide');
   assert.equal(baseline.combat.zoom,start.combat.zoom);assert.equal(baseline.body,true);
   rival=await rawRival(view,baseline.pos);await p.waitForFunction(id=>window.__peers?.has(id),rival.id,{timeout:15000});assert.equal(await fire.getAttribute('data-ready'),'false','passive rival is not a target');
   const firePt=await center(p,'.bc-wanted-strike');if(touch){assert.ok((await state()).use.includes('hot'));await center(p,'#tUse');}
   const dev=touch?await ctx.newCDPSession(p):null;
   try{
    const point={id:1,...firePt},send=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
    if(touch)await send('touchStart',[point]);else await press(aim);
    await scopeUp();await p.waitForFunction(()=>window.__opticProof.some(f=>f.amount>.999&&f.zoom>7&&f.body===false&&f.prop===false),null,{timeout:15000});
    const scoped=await state();near(scoped.combat.fov,8,.05);near(scoped.combat.rawFov,baseline.combat.rawFov);assert.equal(scoped.body,true,'local cosmetic restores outside draw task');
    assert.equal(scoped.combat.manualAds,!touch);assert.equal(scoped.combat.fireAds,touch);assert.ok(distance(scoped.pos,baseline.pos)<.05);near(scoped.yaw,baseline.yaw,.001);near(scoped.pitch,baseline.pitch,.001);
    await delay(900);await fieldHUD(p,true,touch);await captureLegacy(p,label+'-scope');const scopeMask=await hudMask(p,pts,false),scopedPng=await capture(p,label+'-scope');
    const ratio=scoped.combat.zoom/baseline.combat.zoom;
    const frames=await p.evaluate(()=>window.__opticProof);
    const match=frames.filter(f=>f.amount>.999&&f.body===false&&f.prop===false).find(f=>frames.some(a=>a.id===f.id&&a.amount===0&&a.body&&distanceSafe(a.cam,f.cam)));
    function distanceSafe(a,b){return distance(a,b)<.05;}
    assert.ok(match,'same real facade mesh drawn through both actual camera projections');
    const drawnWide=frames.find(a=>a.id===match.id&&a.amount===0&&a.body&&distanceSafe(a.cam,match.cam));
    near(match.width/drawnWide.width,ratio,.12);assert.ok(match.width>drawnWide.width*5);assert.ok(match.frame>drawnWide.frame);
    near(ratio,expectedRatio,.001);const pixels=await pixelScale(wide,scopedPng,pts,wideMask,scopeMask);
    console.log('actual existing facade magnification',label,JSON.stringify({wide:rawFrame(drawnWide),scoped:rawFrame(match),ratio,pixels}));
    assert.ok(pixels.samples>1000&&pixels.scaledError+3<pixels.unscaledError,'actual screen pixels fit magnified facade better than original wide view: '+JSON.stringify(pixels));
    if(touch){
     // Same thumb camera-look drag remains a camera-only action; no auto target.
     const beforeDrag=await state();const moved={id:1,x:point.x+14,y:point.y-8};
     await send('touchMove',[moved]);const afterDrag=await state();
     assert.ok(afterDrag.yaw<beforeDrag.yaw-.001&&afterDrag.pitch>beforeDrag.pitch+.001&&Math.abs(afterDrag.yaw-beforeDrag.yaw)<.04,'scoped native Fire drag is usable and restrained');
     assert.ok(distance(afterDrag.pos,beforeDrag.pos)<.05);
     await send('touchEnd',[]);await scopeDown(baseline.combat.zoom);
    }else{await press(aim);await scopeDown(baseline.combat.zoom);}
    assert.equal(shotsSent(),0,'scope hold never hits a passive peer');
    rival.enter();await until(()=>received.some(m=>m.id===rival.id&&m.why==='street-start'&&m.active));
    await p.waitForFunction(()=>document.querySelector('.bc-wanted-strike').dataset.ready==='true',null,{timeout:10000});
    // Explicit Aim persists independently of a Fire hold/drag/release.
    await press(aim);await scopeUp();
    const count=shotsSent(),startMove=await state();
    if(touch){
     const f=await center(p,'.bc-wanted-strike'),j=await center(p,'#joy');
     const fp={id:21,...f},jp={id:22,...j};
     await send('touchStart',[fp]);await send('touchStart',[fp,jp]);
     await send('touchMove',[fp,{...jp,x:jp.x-22,y:jp.y}]);
     await p.waitForFunction(()=>window.__city.input.joy.id===22&&window.__city.input.joy.x<-.25&&window.__cityWanted.combat.fireAds,null,{timeout:5000});
     await p.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>.15,startMove.pos,{timeout:5000});
     await send('touchMove',[fp,jp]);await delay(1000);await send('touchEnd',[]);
     await p.waitForFunction(()=>window.__city.input.joy.id===null&&!window.__cityWanted.combat.fireAds&&window.__cityWanted.combat.manualAds&&window.__cityWanted.combat.adsAmount>.99,null,{timeout:10000});
    }else{const f=await center(p,'.bc-wanted-strike');await p.mouse.move(f.x,f.y);await p.mouse.down();await delay(1000);await p.mouse.up();}
    await until(()=>received.some(m=>m.t==='wanted-kit'&&m.event==='fired'&&m.rounds===5));
    await delay(700);assert.equal(shotsSent(),count+1,'one real server action across long press and release');
    assert.equal((await state()).combat.manualAds,true,'manual scope persists after Fire release');
    await press(aim);await scopeDown(baseline.combat.zoom);
    if(touch){
     // Native cancellation restores auto aim without affecting the released thumb.
     const f=await center(p,'.bc-wanted-strike');await send('touchStart',[{id:31,...f}]);await scopeUp();
     await send('touchCancel',[]);await scopeDown(baseline.combat.zoom);
     assert.equal((await state()).combat.fireAds,false);
    }else{
     await press(aim);await scopeUp();await press(btn('Gear'));await scopeDown(baseline.combat.zoom);
     const d=p.getByRole('dialog');await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
    }
   }finally{await dev?.detach();}
   // The same visible Reload target must now be usable after the real fired
   // charge; observe server reload receipt and actual displayed ammunition.
   await center(p,'.bc-wanted-reload');assert.ok(await btn('Reload').isEnabled());
   const reloadAt=received.length;await press(btn('Reload'));
   const reloadStart=await until(()=>received.slice(reloadAt).find(m=>m.t==='wanted-kit'&&m.event==='reloading'));
   // The native touch-cancel exercise can itself fire another valid press.
   // Use the authoritative pre-reload magazine, never assume only one shot.
   assert.ok(reloadStart.rounds<CITY_PULSE.capacity&&reloadStart.reserve>0);
   const n=Math.min(CITY_PULSE.capacity-reloadStart.rounds,reloadStart.reserve);
   const want={rounds:reloadStart.rounds+n,reserve:reloadStart.reserve-n};
   const reloadEnd=await until(()=>received.slice(reloadAt).find(m=>m.t==='wanted-kit'&&m.event==='loaded'));
   assert.equal(reloadEnd.rounds,want.rounds);assert.equal(reloadEnd.reserve,want.reserve);
   await p.waitForFunction(text=>document.querySelector('.bc-wanted-ammo').textContent===text,want.rounds+' / '+want.reserve);
   console.log('actual native HUD reload',label,JSON.stringify({start:[reloadStart.rounds,reloadStart.reserve],end:[reloadEnd.rounds,reloadEnd.reserve]}));
   await press(btn('Stand down'));await p.waitForFunction(()=>!window.__cityWanted.active&&window.__cityWanted.combat.adsAmount===0&&document.getElementById('infamousScope').hidden);
   assert.equal((await state()).combat.zoom,baseline.combat.zoom);assert.deepEqual(errors,[]);assert.ok(!received.some(m=>m.id===rival.id&&m.why==='strike'&&!m.active));
   console.log('real optics pass',label,JSON.stringify({shotsSent:shotsSent(),final:await state(),nativeInputs:await p.evaluate(()=>window.__opticInputs)}));
  }finally{rival?.close();await ctx.close();}
 }
}finally{await browser.close();}
