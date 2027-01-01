// Native matched screenshots and interaction parity of the ordinary safe hub
// and explicit rollback, both on untextured and enhanced stone/held-tool paths.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const wait=(page,fn,arg=null)=>page.waitForFunction(fn,arg,{timeout:20000,polling:100});
const snap=page=>page.evaluate(()=>window.__mineDebug.snapshot());
const parity=['pos','target','eye','yaw','pitch','bag','credits','tier','edits','ore','clear','hub','faces','triangles','meshChunks','loadedChunks','pending','epoch'];
const same=(a,b,label)=>{for(const k of parity)assert.deepEqual(a[k],b[k],label+' '+k);};
async function difference(page,a,b){return page.evaluate(async([x,y])=>{
 const ims=await Promise.all([x,y].map(async src=>{const i=new Image();i.src='data:image/png;base64,'+src;await i.decode();return i;}));
 const w=ims[0].width,h=ims[0].height;const pixels=ims.map(i=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,w,h).data;});
 let changed=0;for(let i=0;i<pixels[0].length;i+=4)if(Math.max(...[0,1,2].map(c=>Math.abs(pixels[0][i+c]-pixels[1][i+c])))>8)changed++;
 return changed/(w*h);
},[a.toString('base64'),b.toString('base64')]);}
async function timings(page){return page.evaluate(()=>new Promise(resolve=>{let last=performance.now(),ms=[];const tick=()=>{const n=performance.now();ms.push(n-last);last=n;if(ms.length<15)requestAnimationFrame(tick);else resolve(ms.slice(3).sort((a,b)=>a-b)[6]);};requestAnimationFrame(tick);}));}
try{for(const [name,w,h,mobile] of [['desktop',960,640,false],['phone',320,568,true]]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const press=async id=>mobile?page.locator('#'+id).tap():page.locator('#'+id).click();
 const settled=async()=>{const f=(await snap(page)).frames;await wait(page,f=>window.__mineDebug.snapshot().frames>f+1,f);return snap(page);};
 const hold=async()=>{const before=await snap(page);let cdp;
  if(mobile){cdp=await ctx.newCDPSession(page);const b=await page.locator('#dig').boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:0}]});}
  else{await page.locator('#world').click({position:{x:5,y:5}});await page.keyboard.down('Space');}
  try{await wait(page,n=>window.__mineDebug.snapshot().edits===n,before.edits+1);}finally{if(cdp){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}else await page.keyboard.up('Space');}
  return settled();
 };
 for(const enhanced of [false,true]){
  let baseline;
  for(const enabled of [false,true]){
   const tag=name+'-'+(enhanced?'ordinary':'legacy')+'-'+(enabled?'fit':'rollback');
   await page.goto(base+'/mine/?debug=1&controls=classic'+(enhanced?'':'&stone=0&pickaxe=0')+(enabled?'':'&hubfit=0'),{waitUntil:'domcontentloaded'});
   await wait(page,()=>window.__mineDebug?.snapshot().frames>3&&window.__mineDebug.snapshot().draws>0);
   const state=await snap(page),ms=await timings(page);
   assert.equal(state.hubFit?.drawBudget??0,enabled?3:0);assert.equal(state.hubFit?.triangles??0,enabled?984:0);
   assert.equal(state.target.material,'iron');
   const view=async label=>{await settled();const photo=await page.locator('#world').screenshot();if(shots)await page.screenshot({path:shots+'/'+tag+'-'+label+'.png'});return photo;};
   const initial=await view('initial');await press('aim-up');await press('aim-up');const roof=await view('roof');
   for(let i=0;i<4;i++)await press('aim-down');const floor=await view('floor');
   await press('aim-up');await press('aim-up');const restored=await settled();assert.ok(Math.abs(restored.pitch)<1e-8);assert.equal(restored.target.material,'iron');
   const dug=await hold();assert.equal(dug.bag,3);assert.equal(dug.faces,94);assert.equal(dug.target,null);assert.ok(dug.clear);
   await press('forward');await press('forward');for(let i=0;i<3;i++)await press('aim-down');
   const second=await hold();assert.equal(second.bag,6);await press('forward');for(let i=0;i<2;i++)await press('aim-down');
   assert.equal((await hold()).bag,9);await press('lower');const descended=await settled();assert.deepEqual(descended.pos,{x:0,d:3,z:3});assert.ok(descended.clear);assert.equal(await page.locator('#depth').innerText(),'1.5 m');
   await press('surface');const surfaced=await settled();assert.equal(surfaced.bag,9);assert.ok(surfaced.hub);assert.equal(surfaced.tier,0);
   await press('sell');assert.equal((await snap(page)).credits,36);await press('upgrade');const upgraded=await settled();assert.equal(upgraded.tier,1);assert.equal(upgraded.credits,12);
   if(enhanced)assert.ok(upgraded.pickaxe?.tier===1&&upgraded.pickaxe.bounds[0]>.25&&upgraded.pickaxe.bounds[2]<.99);
   const run={state,ms,initial,roof,floor,dug,descended,surfaced,upgraded};
   if(!enabled)baseline=run;
   else{
    for(const k of ['state','dug','descended','surfaced','upgraded'])same(run[k],baseline[k],name+' '+k);
    for(const k of ['state','dug','descended','surfaced','upgraded']){assert.ok(run[k].draws<=baseline[k].draws+3,k+' draw budget');assert.ok(run[k].renderTriangles<=baseline[k].renderTriangles+984,k+' triangle budget');assert.equal(run[k].renderTextures,baseline[k].renderTextures,k+' no added texture');}
    const delta={initial:await difference(page,baseline.initial,initial),roof:await difference(page,baseline.roof,roof),floor:await difference(page,baseline.floor,floor)};
    assert.ok(delta.roof>.03&&delta.floor>.015&&delta.initial>.008,JSON.stringify({tag,delta}));
    assert.ok(Number.isFinite(ms)&&Number.isFinite(baseline.ms)&&ms>0&&baseline.ms>0);
    console.log(tag,JSON.stringify({delta,baseline:{draws:baseline.state.draws,triangles:baseline.state.renderTriangles,ms:baseline.ms},fit:{draws:state.draws,triangles:state.renderTriangles,ms,hubFit:state.hubFit},ore:upgraded.ore,credits:upgraded.credits,tier:upgraded.tier}));
   }
  }
 }
 assert.deepEqual(faults,[]);await ctx.close();
}}finally{await browser.close();}
