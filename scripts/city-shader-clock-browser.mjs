// Actual shared city uniform, not a synthetic shader clock. A fixed shot
// camera isolates visual phase without pausing the ordinary frame loop.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin;
const shots=process.env.CLOCK_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const configs=[['desktop',960,640,false,'medium'],['phone',390,844,true,'low']].filter(c=>!process.env.CLOCK_DEVICE||process.env.CLOCK_DEVICE===c[0]);
assert.ok(configs.length>0,'requested native profile exists');
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
async function boot([name,width,height,mobile,q]){
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',s=>s.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram/i.test(m.text()))faults.push(m.text())});
 const query=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'rain',tod:'1',q,...(mobile?{rt:'byte'}:{})});
 await p.goto(base+'/?'+query,{waitUntil:'domcontentloaded',timeout:180000});
 await p.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 return {p,ctx,faults};
}
async function clock(p){return p.evaluate(async()=>{
 const {Clock}=await import('three'),original=Clock.prototype.getDelta,clockReads=[];
 const c=window.__city,el=document.getElementById('fps');let writes=0;const obs=new MutationObserver(m=>writes+=m.length);obs.observe(el,{childList:true,subtree:true,characterData:true});Clock.prototype.getDelta=function(){const before=performance.now(),delta=original.call(this),after=performance.now();clockReads.push({elapsed:this.elapsedTime,before,after});if(clockReads.length>24)clockReads.shift();return delta;};
 const samples=[],hooks=window.__preRender||(window.__preRender=[]);let observed;const hook=(dt,world)=>{const clock=clockReads.findLast(x=>x.elapsed===world);observed={dt,world,t:c.U.t.value,clock};};hooks.push(hook);try{for(let i=0;i<17;i++){await new Promise(r=>requestAnimationFrame(r));samples.push({...observed,at:performance.now(),frame:c.R.info.render.frame,calls:c.R.info.render.calls,tris:c.R.info.render.triangles});}await Promise.resolve();return {writes,samples};}finally{Clock.prototype.getDelta=original;hooks.splice(hooks.indexOf(hook),1);obs.disconnect();}
 });}
async function scene(p,view,day){
 await p.evaluate(d=>document.getElementById('tod').value=d,day);
 await p.waitForFunction(d=>window.__city.U.day.value===d&&window.__city.U.wet.value>.8,day,{timeout:60000});
 return p.evaluate(async({view,day})=>{
 const c=window.__city,gl=c.R.getContext(),canvas=c.R.domElement,W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;
 const water=c.S.getObjectByName('estates-city-lake-water'),river=c.S.children.find(o=>o.geometry?.type==='RingGeometry'&&o.material?.uniforms?.brd);
 const ember=c.S.children.find(o=>o.isPoints&&o.material?.uniforms?.t===c.U.t&&o.geometry?.attributes?.aBase),rain=c.S.children.find(o=>o.material?.uniforms?.t===c.U.t&&o.material?.uniforms?.amt),rail=c.bridges.find(b=>b.core?.material?.uniforms?.t===c.U.t&&!b.minor&&!b.p.promoted&&b.core.visible&&b.group.visible);
 if(!water||!river||!ember||!rain||!rail)throw Error('actual animation targets missing');
 const place=(x,y,z,tx,ty,tz)=>{c.orbit.target.set(tx,ty,tz);c.C.position.set(x,y,z);c.orbit.autoRotate=false;c.orbit.update();c.C.updateMatrixWorld(true);};
 let focus;
 if(view==='river'){place(46,16,56,57,0,57);focus=river;}
 else if(view==='lake'){const v=window.__estate.lakeC;place(v.x+18,24,v.z+30,v.x,0,v.z);focus=water;}
 else if(view==='rail'){const m=rail.curve.getPointAt(.5),d=rail.curve.getTangentAt(.5);place(m.x+d.z*12,m.y+3,m.z-d.x*12,m.x,m.y,m.z);focus=rail.core;}
 else if(view==='ember'){const n=c.E.nodes.find(n=>n.name==='BURN');const m=n.markIdx[0];place(m[0]+12,m[1]+3,m[2]+12,m[0],m[1],m[2]);focus=ember;}
 else{place(46,16,56,57,0,57);focus=rain;}
 await new Promise(r=>requestAnimationFrame(r));
 function read(label,phase,save=false){const prior=c.U.t.value;c.U.t.value=phase;try{gl.finish();c.R.info.reset();const start=performance.now();c.comp.render();const a=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,a);gl.finish();let hash=2166136261;for(const x of a)hash=Math.imul(hash^x,16777619);return {label,phase,hash:hash>>>0,ms:performance.now()-start,calls:c.R.info.render.calls,tris:c.R.info.render.triangles,pixels:a,image:save?canvas.toDataURL('image/png').split(',')[1]:null};}finally{c.U.t.value=prior;}}
 function delta(a,b){let n=0,sum=0,changed=0;for(let i=0;i<a.length;i+=16){const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);sum+=d/3;changed+=d>6;n++;}return {mean:sum/n,fraction:changed/n};}
 const phase=c.U.t.value,cam=c.C.position.toArray(),target=c.orbit.target.toArray();
 // Real whole-world scene at the actual current clock, then a phase-only
 // comparison while all transforms/material states remain in this render turn.
 const actual=read('actual',phase,true),zero=read('zero',0,true),future=read('phase',1.37,true),again=read('zero-again',0);
 // Independently prove the existing individual actual visible mesh moves
 // under the same shared uniform. No geometry, material or data replacement.
 const lineage=new Set();for(let x=focus;x;x=x.parent)lineage.add(x);const saved=[];c.S.traverse(o=>{if(o===c.S||!o.isMesh&&!o.isPoints&&!o.isLine)return;if(!lineage.has(o)){saved.push([o,o.visible]);o.visible=false;}});
 let isolated;try{const a=read('isolated-zero',0),b=read('isolated-phase',1.37);isolated={delta:delta(a.pixels,b.pixels),calls:a.calls,tris:a.tris};}finally{for(const [o,v]of saved)o.visible=v;c.comp.render();}
 const out={view,day,phase,cam,target,delta:delta(zero.pixels,future.pixels),actualDelta:delta(zero.pixels,actual.pixels),isolated,uniform:focus.material.uniforms.t===c.U.t,zeroStable:zero.hash===again.hash,render:[actual.calls,actual.tris],phaseRender:[future.calls,future.tris],renderMs:[actual.ms,zero.ms,future.ms,again.ms],images:Object.fromEntries([actual,zero,future].map(v=>[v.label,v.image]))};return out;
 },{view,day});}
async function walk(p,ctx,mobile){const start=await p.evaluate(()=>{if(!window.__walkTo(39.20199994898219,39.201999948982184,{x:38.178467125458255,z:27.2457304405122}))throw Error('native forecourt walk setup');return window.__city.P.pos.toArray()});await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());const pred=a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>3;if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy);const x=joy.x+joy.width/2,y=joy.y+joy.height/2,cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(pred,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await p.waitForFunction(pred,start,{timeout:30000});}finally{await p.keyboard.up('KeyW');}}return {start,end:await p.evaluate(()=>window.__city.P.pos.toArray())};}
try{for(const config of configs){const {p,ctx,faults}=await boot(config);try{const k=await clock(p),s=k.samples;assert.ok(s.every((v,i)=>v.calls>0&&v.tris>0&&(!i||v.frame>s[i-1].frame)),'each sampled frame completed actual rendering');assert.ok(s[0].t>0&&s.at(-1).t>s[0].t);assert.ok(s.every((v,i)=>!i||v.t>s[i-1].t),'each sampled actual frame advances shader time');assert.ok(k.writes>=1&&k.writes<=3,'FPS DOM write every 15 main frames, not every frame');assert.ok(s.every(v=>v.t===v.world&&v.dt>=0&&v.dt<=.05),'exact existing world clock before completed render, unchanged capped simulation step');assert.ok(s.every(v=>v.clock?.elapsed===v.world),'same actual Three.Clock read matched to each completed frame');const first=s[0].clock,last=s.at(-1).clock,elapsed=s.at(-1).t-s[0].t;assert.ok(elapsed>=(last.before-first.after)/1000-.002&&elapsed<=(last.after-first.before)/1000+.002,'ordinary shader elapsed matches exact original monotonic clock call brackets '+JSON.stringify({first,last,elapsed}));console.log(config[0],'clock',JSON.stringify(k));for(const day of [1,.12]){for(const view of ['river','lake','rail','ember','rain']){const r=await scene(p,view,day);assert.ok(r.uniform&&r.zeroStable,'same existing shader, exact restored phase');assert.deepEqual(r.render,r.phaseRender);assert.ok(r.delta.mean>0&&r.delta.fraction>0,'full actual world visible time response');assert.ok(r.isolated.delta.mean>0&&r.isolated.delta.fraction>0,view+' actual target visible time response');assert.ok(r.actualDelta.mean>0,'actual running clock changes rendered pixels versus frozen phase');if(shots)for(const [label,data]of Object.entries(r.images))writeFileSync(shots+'/'+[config[0],day,view,label].join('-')+'.png',Buffer.from(data,'base64'));delete r.images;console.log(config[0],'scene',JSON.stringify(r));}}console.log(config[0],'walk',JSON.stringify(await walk(p,ctx,config[3])));assert.deepEqual(faults,[]);}finally{await ctx.close();}}}finally{await browser.close();}
