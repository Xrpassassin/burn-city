// Actual XRPL forecourts and spaces between towers, not road texture.
// Same-frame define toggle isolates the ground shader from live scene motion.
// Cold no-param production default and explicit rollback preserve world data, masks and navigation.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.GROUND_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium',false],['phone',390,844,true,'low',true]];
const configs=devices.filter(v=>!process.env.GROUND_DEVICE||process.env.GROUND_DEVICE.split(',').includes(v[0]));
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} != ${y}`);
async function boot(config,flags={}){
 const [name,w,h,mobile,q,byte]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
 const url=base+'/?'+params;
 const ready=()=>p.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 await p.goto(url,{waitUntil:'domcontentloaded'});await ready();
 return {p,ctx,faults,ready,url};
}
async function dayAt(p,d,expected){
 await p.evaluate(d=>document.getElementById('tod').value=d,d);
 await p.waitForFunction(({d,expected})=>{const c=window.__city,b=c.bloom;return c.U.day.value===d&&Math.abs(b.threshold-expected)<1e-7&&Math.abs(b.highPassUniforms.luminosityThreshold.value-expected)<1e-7&&c.U.storm.value===0},{d,expected},{timeout:30000});
}

const views=[{label:'XRP-forecourt',x:39.20199994898219,z:39.201999948982184,tx:38.178467125458255,tz:27.2457304405122},{label:'IMM-XRPyro-gap',x:157.52325631209132,z:-63.0975990754895,tx:152.93105512371025,tz:-74.18415346562495},{label:'XRPyro-IMM-gap',x:155.46674611042394,z:-68.06245389551354,tx:160.058947298805,tz:-56.9758995053781}];
function sig(){const c=window.__city,g=c.S.children.find(o=>o.isMesh&&o.material?.uniforms?.zones&&o.material?.uniforms?.refl);const vec=p=>p.toArray(),hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};const geo=o=>[hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null];const points=[...Array.from({length:16},(_,i)=>[30+i*1.1,35+i*.35]),...Array.from({length:16},(_,i)=>[151+i*.65,-69+i*.7]),...Array.from({length:16},(_,i)=>[76+i*.6,5]),...Array.from({length:16},(_,i)=>[500+i*12,500]),...Array.from({length:16},(_,i)=>[0,-175+i*2]),...Array.from({length:16},(_,i)=>[175,i*2])];return {ground:{geo:geo(g),pos:vec(g.position),rot:g.rotation.toArray(),order:g.renderOrder,transparent:g.material.transparent,depthWrite:g.material.depthWrite,offset:g.material.polygonOffset,zone:g.material.uniforms.zones.value.map(vec)},nodes:c.E.nodes.map(n=>[n.name,n.h,n.w,n.price_xrp,n.mc,n.tvl,n.vol24h,n.col.getHex(),vec(n.pos),geo(n.hit),c.pick.includes(n.hit)&&n.hit.userData.node===n]),bridges:c.bridges.map(b=>[b.p.amm,b.p.tvl_xrp,b.p.locked_pct,b.act,b.r,b.actCol.getHex(),geo(b.solid),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]),colliders:c.colliders.map(q=>[q.x,q.z,q.r,q.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),streets:c.streets.map(s=>[s.type,s.tag||null,s.c?vec(s.c):vec(s.a),s.c?s.r:vec(s.b)]),mask:points.map(([x,z])=>[c.groundAt(x,z,0),window.__onRoad(x,z),c.isCitySurfaceWet(x,z)]),passes:c.comp.passes.map(p=>p.constructor.name),flag:'CIVIC_GROUND' in g.material.defines};}
async function capture(p,v,save,perf=false){return p.evaluate(({v,save,perf})=>{const c=window.__city,g=c.S.children.find(o=>o.isMesh&&o.material?.uniforms?.zones&&o.material?.uniforms?.refl),m=g.material,gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,canvas=c.R.domElement,images=[];c.orbit.target.set(v.tx,1.2,v.tz);c.C.position.set(v.x,2.4,v.z);c.orbit.autoRotate=false;c.orbit.update();c.C.updateMatrixWorld(true);const zones=m.uniforms.zones.value,original=zones.map(z=>z.w),wet=m.uniforms.wet.value;
function set(flag){if(('CIVIC_GROUND' in m.defines)===flag)return;if(flag)m.defines.CIVIC_GROUND='';else delete m.defines.CIVIC_GROUND;m.needsUpdate=true;}
function read(flag,label,image=false,full=true){set(flag);gl.finish();c.R.info.reset();const start=performance.now();c.comp.render();const a=new Uint8Array(full?W*H*4:4);gl.readPixels(0,0,full?W:1,full?H:1,gl.RGBA,gl.UNSIGNED_BYTE,a);gl.finish();const ms=performance.now()-start;if(image)images.push([label,canvas.toDataURL('image/jpeg',.85).split(',')[1]]);let hash=2166136261;for(const x of a)hash=Math.imul(hash^x,16777619);return {label,ms,hash:hash>>>0,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,pixels:a};}
function roiDiff(a,b){let n=0,total=0,changed=0;for(let y=0;y<H*.30;y+=2)for(let x=W*.25;x<W*.90;x+=2){const i=4*(Math.floor(y)*W+Math.floor(x)),d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);n++;total+=d/3;changed+=d>9;}return {mean:total/n,fraction:changed/n};}
try{const old=read(false,'old',save),candidate=read(true,'new',save),restore=read(false,'restore'),again=read(true,'again');const diff=roiDiff(old.pixels,candidate.pixels);const effects={};if(v.label.includes('gap')&&wet<.1){for(const z of zones)z.w=0;const oldOff=read(false,'old-no-thermal'),newOff=read(true,'new-no-thermal');effects.thermalOld=roiDiff(old.pixels,oldOff.pixels);effects.thermalNew=roiDiff(candidate.pixels,newOff.pixels);zones.forEach((z,i)=>z.w=original[i]);}if(wet>.8){m.uniforms.wet.value=0;const oldOff=read(false,'old-dry'),newOff=read(true,'new-dry');effects.wetOld=roiDiff(old.pixels,oldOff.pixels);effects.wetNew=roiDiff(candidate.pixels,newOff.pixels);m.uniforms.wet.value=wet;}const samples=[];if(perf){for(const flag of [false,true,true,false,true,false,false,true]){read(flag,'warm',false,false);for(let i=0;i<2;i++){const t=read(flag,'perf',false,false);delete t.pixels;samples.push({flag,...t});}}}for(const k of [old,candidate,restore,again])delete k.pixels;return {old,candidate,restore,again,diff,effects,samples,images,wet,camera:c.C.position.toArray(),target:c.orbit.target.toArray()};}finally{zones.forEach((z,i)=>z.w=original[i]);m.uniforms.wet.value=wet;set(true);c.comp.render();}}, {v,save,perf});}
async function walk(p,ctx,mobile,w,h){const v=views[0],start=await p.evaluate(v=>{if(!window.__walkTo(v.x,v.z,{x:v.tx,z:v.tz}))throw Error('native forecourt walk setup');return window.__city.P.pos.toArray()},v);await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());const predicate=a=>{const c=window.__city,x=c.P.pos.x,z=c.P.pos.z;return Math.hypot(x-a[0],z-a[2])>3&&!window.__onRoad(x,z)&&!c.isCitySurfaceWet(x,z)&&c.groundAt(x,z,0)===a[1];};if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=w&&joy.y+joy.height<=h);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(predicate,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await p.waitForFunction(predicate,start,{timeout:30000});}finally{await p.keyboard.up('KeyW');}}return {start,end:await p.evaluate(()=>window.__city.P.pos.toArray())};}
// The live weather interpolation is deliberately tied to the capped simulation
// step (dt <= .05, rate .5). From clear, >80% needs at least 64 rendered
// frames, which can exceed 60s at <1fps on hosted SwiftShader. Test actual
// manual selection and onset separately from the steady-state shader proof.
async function openSettings(p,mobile){
 const opener=await p.waitForFunction(()=>{
  const gear=document.getElementById('bcMenuGear'),chip=document.getElementById('wchip'),view=document.getElementById('vExit');
  const button=[gear,chip,view].find(b=>{const r=b?.getBoundingClientRect();return r&&r.width>0&&r.height>0&&!b.hidden&&!b.classList.contains('gm-tucked')&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&!b.getAnimations().some(a=>a.playState==='running')});
  if(!button){window.__civicWeatherOpener=null;return false}
  const r=button.getBoundingClientRect(),key=[button.id,r.x,r.y,r.width,r.height].join(),now=performance.now(),old=window.__civicWeatherOpener;
  if(!old||old.key!==key){window.__civicWeatherOpener={key,at:now};return false}
  return now-old.at>=400?button.id:false;
 },null,{timeout:30000}).then(h=>h.jsonValue());
 const press=l=>mobile?l.tap():l.click();
 await press(p.locator('#'+opener));if(opener==='vExit'){await p.locator('#vMenu.on').waitFor();await press(p.locator('#vMenu [data-gm="1"]'));}await p.waitForFunction(()=>window.__bcMenu?.isOpen()&&document.getElementById('bcGameMenu')?.classList.contains('vis'));
 return {opener,press};
}
async function verifyShare(p,mobile,enabled){
 const previous='bc-civic-native-copy-pending';await p.evaluate(s=>navigator.clipboard.writeText(s),previous);assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),previous);
 const {press}=await openSettings(p,mobile);
 await press(p.locator('#gmTab-help'));
 await press(p.locator('#bcGameMenu [data-proxy="copyLink"]'));
 // Await the actual clipboard read on the host: Playwright's waitForFunction
 // may return the truthy Promise before a delayed native copy resolves.
 let copied;const deadline=Date.now()+30000;
 do{copied=await p.evaluate(()=>navigator.clipboard.readText());if(typeof copied==='string'&&copied&&copied!==previous)break;await new Promise(r=>setTimeout(r,100));}while(Date.now()<deadline);
 assert.ok(typeof copied==='string'&&copied&&copied!==previous,'native copy action changed the browser clipboard');
 const url=new URL(copied);assert.equal(url.origin,base);assert.equal(url.pathname,'/');assert.equal(url.searchParams.get('civicground'),enabled?null:'0');
 await p.waitForFunction(()=>!window.__bcMenu.isOpen());
 console.log('share link',mobile?'phone':'desktop',enabled?'default':'rollback',url.searchParams.get('civicground'));
}
async function manualRain(p,mobile){
 const before=await p.evaluate(()=>({mode:window.__weatherMode(),wet:window.__city.U.wet.value,at:performance.now(),t:window.__city.U.t.value}));
 assert.equal(before.mode,'clear');assert.equal(before.wet,0);
 const {opener,press}=await openSettings(p,mobile);
 if(await p.evaluate(()=>window.__bcMenu.tab())!=='game')await press(p.getByRole('tab',{name:'Game',exact:true}));
 const weather=p.locator('#weather');await weather.waitFor({state:'visible'});assert.equal(await weather.inputValue(),'clear');
 const selectedAt=await p.evaluate(()=>performance.now());await weather.selectOption('rain');
 // Actual browser select, not a uniform write or fake weather mode.
 await p.waitForFunction(()=>window.__weatherMode()==='rain'&&window.__city.U.wet.value>0,null,{timeout:60000});
 const first=await p.evaluate(()=>({mode:window.__weatherMode(),wet:window.__city.U.wet.value,storm:window.__city.U.storm.value,at:performance.now(),t:window.__city.U.t.value,visible:document.getElementById('weather').getClientRects().length>0}));
 assert.equal(first.mode,'rain');assert.ok(first.wet>before.wet&&first.wet<=1&&first.storm>0);assert.equal(first.visible,true);
 await press(p.getByRole('button',{name:'Close settings'}));await p.waitForFunction(()=>!window.__bcMenu.isOpen());
 return {opener,before,first,selectionToObservationMs:first.at-selectedAt,minimumFramesTo80:Math.floor(Math.log(.2)/Math.log(.975))+1};
}
try{for(const config of configs){const [name,w,h,mobile]=config;let prior;for(const enabled of [false,true]){const {p,ctx,faults,ready,url}=await boot(config,enabled?{}:{civicground:'0'});try{const state=await p.evaluate(sig);assert.equal(state.flag,enabled);assert.equal(new URL(url).searchParams.get('civicground'),enabled?null:'0');await verifyShare(p,mobile,enabled);delete state.flag;if(!enabled){prior=state;}else{assert.deepEqual(state,prior,'exact existing district/road/rail/collision/wet geometry');for(const v of views){const r=await capture(p,v,!!shots,v===views[0]);assert.equal(r.old.hash,r.restore.hash);assert.equal(r.candidate.hash,r.again.hash);assert.equal(r.old.draws,r.candidate.draws);assert.equal(r.old.tris,r.candidate.tris);assert.ok(r.diff.mean>.5&&r.diff.fraction>.02,'visible actual ground material difference');if(r.effects.thermalOld){assert.ok(r.effects.thermalOld.mean>.25&&r.effects.thermalNew.mean>=r.effects.thermalOld.mean*.65,'actual thermal visibility preserved');}for(const [label,data] of r.images)writeFileSync(shots+'/'+name+'-'+v.label+'-'+label+'.jpg',Buffer.from(data,'base64'));delete r.images;console.log('ground',name,v.label,JSON.stringify(r));}console.log('walk',name,JSON.stringify(await walk(p,ctx,mobile,w,h)));console.log('manual rain',name,JSON.stringify(await manualRain(p,mobile)));const wetURL=new URL(url);wetURL.searchParams.set('weather','rain');await p.goto(wetURL.href,{waitUntil:'domcontentloaded'});await ready();await p.waitForFunction(()=>window.__weatherMode()==='rain'&&window.__city.U.wet.value>.8,null,{timeout:60000});const wetState=await p.evaluate(sig);assert.equal(wetState.flag,true);delete wetState.flag;assert.deepEqual(wetState,prior,'exact same district/road/rail/collision/wet geometry in actual rain');console.log('rain ready',name,JSON.stringify(await p.evaluate(()=>({mode:window.__weatherMode(),wet:window.__city.U.wet.value,storm:window.__city.U.storm.value,t:window.__city.U.t.value}))));const rain=await capture(p,views[0],!!shots);assert.equal(rain.old.hash,rain.restore.hash);assert.equal(rain.candidate.hash,rain.again.hash);assert.ok(rain.effects.wetOld.mean>.15&&rain.effects.wetNew.mean>=rain.effects.wetOld.mean*.55,'actual puddle visibility preserved');assert.equal(rain.old.draws,rain.candidate.draws);assert.equal(rain.old.tris,rain.candidate.tris);for(const [label,data] of rain.images)writeFileSync(shots+'/'+name+'-rain-'+label+'.jpg',Buffer.from(data,'base64'));delete rain.images;console.log('rain',name,JSON.stringify(rain));}assert.deepEqual(faults,[]);}finally{await ctx.close();}}}}finally{await browser.close();}
