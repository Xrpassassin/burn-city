// Actual no-flags rendering must match the old explicit enhanced mode,
// each rollback is independent, and none can modify local mining state.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const all={stone:true,pickaxe:true,hubfit:true},keys=['pos','target','eye','yaw','pitch','bag','credits','tier','edits','ore','clear','hub','faces','triangles','meshChunks','loadedChunks','pending','epoch'];
const variants=[['default','',all],['old-opt-in','&stone=1&pickaxe=1',all],['stone-off','&stone=0',{...all,stone:false}],['pickaxe-off','&pickaxe=0',{...all,pickaxe:false}],['hubfit-off','&hubfit=0',{...all,hubfit:false}],['legacy','&stone=0&pickaxe=0',{...all,stone:false,pickaxe:false}],['all-off','&stone=0&pickaxe=0&hubfit=0',{stone:false,pickaxe:false,hubfit:false}]];
const wait=(page,fn,arg=null)=>page.waitForFunction(fn,arg,{timeout:20000,polling:100});
const snap=page=>page.evaluate(()=>window.__mineDebug.snapshot());
const same=(a,b,label)=>{for(const k of keys)assert.deepEqual(a[k],b[k],label+' '+k);};
async function difference(page,a,b){return page.evaluate(async([x,y])=>{
 const ims=await Promise.all([x,y].map(async src=>{const i=new Image();i.src='data:image/png;base64,'+src;await i.decode();return i;}));
 const w=ims[0].width,h=ims[0].height;const pixels=ims.map(i=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,w,h).data;});
 let changed=0,unequal=0;for(let i=0;i<pixels[0].length;i+=4){const d=Math.max(Math.abs(pixels[0][i]-pixels[1][i]),Math.abs(pixels[0][i+1]-pixels[1][i+1]),Math.abs(pixels[0][i+2]-pixels[1][i+2]));if(d)unequal++;if(d>8)changed++;}
 const region=(x0,y0,x1,y1)=>{let changed=0,total=0;for(let y=Math.floor(h*y0);y<Math.floor(h*y1);y++)for(let x=Math.floor(w*x0);x<Math.floor(w*x1);x++){const i=(y*w+x)*4;const d=Math.max(Math.abs(pixels[0][i]-pixels[1][i]),Math.abs(pixels[0][i+1]-pixels[1][i+1]),Math.abs(pixels[0][i+2]-pixels[1][i+2]));if(d>8)changed++;total++;}return changed/total;};
 return {unequal:unequal/(w*h),changed:changed/(w*h),right:region(.64,.33,.95,.78),center:region(.42,.42,.58,.58)};
},[a.toString('base64'),b.toString('base64')]);}
async function timings(page){return page.evaluate(()=>new Promise(resolve=>{let last=performance.now(),ms=[];const tick=()=>{const n=performance.now();ms.push(n-last);last=n;if(ms.length<19)requestAnimationFrame(tick);else resolve(ms.slice(3).sort((a,b)=>a-b)[8]);};requestAnimationFrame(tick);}));}
try{for(const [name,w,h,mobile] of [['desktop',960,640,false],['phone',320,568,true],['landscape',568,320,true]]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
 let baseline;
 const press=id=>mobile?page.locator('#'+id).tap():page.locator('#'+id).click();
 const settle=async()=>{const f=(await snap(page)).frames;await wait(page,f=>window.__mineDebug.snapshot().frames>f+1,f);return snap(page);};
 const hold=async()=>{const before=await snap(page);let cdp;
  if(mobile){cdp=await ctx.newCDPSession(page);const b=await page.locator('#dig').boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:0}]});}
  else{await page.locator('#world').click({position:{x:5,y:5}});await page.keyboard.down('Space');}
  try{await wait(page,n=>window.__mineDebug.snapshot().edits===n,before.edits+1);}finally{if(cdp){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}else await page.keyboard.up('Space');}
  return settle();
 };
 for(const [label,query,expected] of variants){
  await page.goto(base+'/mine/?debug=1&controls=classic'+query,{waitUntil:'domcontentloaded'});
  await wait(page,()=>window.__mineDebug?.snapshot().frames>3&&window.__mineDebug.snapshot().draws>0);
  const initial=await snap(page),loadMs=await page.evaluate(()=>performance.now()),ms=await timings(page);
  assert.deepEqual(initial.visuals,expected);assert.equal(initial.renderTextures,expected.stone?1:0);assert.equal(initial.pickaxe?.tier??null,expected.pickaxe?0:null);assert.equal(initial.hubFit?.drawBudget??0,expected.hubfit?3:0);
  if(expected.pickaxe){const [x,y,X,Y]=initial.pickaxe.bounds;assert.ok(x>.25&&y>-.7&&X<.99&&Y<.5,'actual held tool stays beside reticle');}
  const layout=await page.evaluate(()=>{const v=document.querySelector('#view').getBoundingClientRect();return [...document.querySelectorAll('button,#city-return')].filter(e=>e.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return {w:r.width,h:r.height,x:r.x,y:r.y,right:r.right,bottom:r.bottom,clear:r.right<=v.x+.5||r.x>=v.right-.5||r.bottom<=v.y+.5||r.y>=v.bottom-.5,hit:el.disabled||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el};});});
  for(const r of layout)assert.ok(r.w>=43.9&&r.h>=43.9&&r.x>=-1&&r.y>=-1&&r.right<=w+1&&r.bottom<=h+1&&r.clear&&r.hit,JSON.stringify({name,label,r}));
  const image=await page.locator('#world').screenshot();if(shots)await page.screenshot({path:shots+'/'+name+'-'+label+'.png'});
  if(baseline){
   same(initial,baseline.initial,label+' initial');
   assert.equal(initial.draws,baseline.initial.draws-(expected.pickaxe?0:1)-(expected.hubfit?0:3));
   assert.equal(initial.renderTriangles,baseline.initial.renderTriangles-(expected.pickaxe?0:baseline.initial.pickaxe.triangles)-(expected.hubfit?0:baseline.initial.hubFit.triangles));
   assert.equal(initial.renderGeometries,baseline.initial.renderGeometries-(expected.pickaxe?0:1)-(expected.hubfit?0:1));
   const d=await difference(page,baseline.image,image);
   if(label==='old-opt-in')assert.equal(d.unequal,0,'ordinary exactly matches prior explicit flags');else if(label==='pickaxe-off')assert.ok(d.right>.02&&d.center<.01,JSON.stringify({name,label,d}));else assert.ok(d.changed>.005,JSON.stringify({name,label,d}));
   console.log(name,label,'matched raster',JSON.stringify(d));
  }
  assert.equal(initial.target.material,'iron');const dug=await hold();assert.equal(dug.bag,3);assert.equal(dug.faces,94);assert.equal(dug.target,null);assert.ok(dug.clear);
  await press('forward');await press('forward');for(let i=0;i<3;i++)await press('aim-down');assert.equal((await hold()).bag,6);
  await press('forward');for(let i=0;i<2;i++)await press('aim-down');assert.equal((await hold()).bag,9);await press('lower');const descended=await settle();assert.deepEqual(descended.pos,{x:0,d:3,z:3});assert.ok(descended.clear);
  await press('surface');const surfaced=await settle();assert.equal(surfaced.bag,9);assert.ok(surfaced.hub);await press('sell');assert.equal((await snap(page)).credits,36);await press('upgrade');const upgraded=await settle();assert.equal(upgraded.tier,1);assert.equal(upgraded.credits,12);
  assert.equal(upgraded.pickaxe?.tier??null,expected.pickaxe?1:null);
  if(baseline){for(const [k,s] of Object.entries({dug,descended,surfaced,upgraded}))same(s,baseline[k],label+' '+k);}else baseline={initial,image,dug,descended,surfaced,upgraded};
  const ret=new URL(await page.locator('#city-return').getAttribute('href'),base+'/mine/');assert.equal(ret.origin,base);assert.equal(ret.pathname,'/');assert.equal(ret.searchParams.get('mode'),'explore');
  const q=new URLSearchParams(query);for(const key of ['stone','pickaxe','hubfit'])assert.equal(ret.searchParams.get(key),q.get(key));
  assert.ok(Number.isFinite(ms)&&ms>0&&Number.isFinite(loadMs));console.log(name,label,JSON.stringify({draws:initial.draws,triangles:initial.renderTriangles,textures:initial.renderTextures,geometries:initial.renderGeometries,loadMs,frameMs:ms,credits:upgraded.credits,tier:upgraded.tier}));
 }
 assert.deepEqual(faults,[]);await ctx.close();
}}finally{await browser.close();}
