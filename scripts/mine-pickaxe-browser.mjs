// Actual matched WebGL frames plus original native earned-upgrade route.
// Browser clock only controls test time; no fixture changes player, ore or tier.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {HUB,RESET_MS,MATERIALS,PICKAXES} from '../client/mine/core.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const wait=(p,fn,arg=null)=>p.waitForFunction(fn,arg,{timeout:12000,polling:100});
const snap=p=>p.evaluate(()=>window.__mineDebug.snapshot());
const idlePose={x:-.22,y:.24,z:-.25,lift:0};
const parityKeys=['pos','target','loadedChunks','meshChunks','faces','triangles','clear','hub','edits','bag','credits','tier','ore','eye','yaw','pitch','epoch'];
function same(a,b,label){for(const k of parityKeys)assert.deepEqual(a[k],b[k],label+' '+k);}
function bounds(s,tier){const p=s.pickaxe;assert.ok(p&&p.tier===tier&&p.triangles>500&&p.triangles<=1500);const [x,y,X,Y]=p.bounds;assert.ok(x>.25&&y>-.7&&X<.99&&Y<.5,JSON.stringify(p));}
async function visualDelta(page,a,b){
 return page.evaluate(async ([left,right])=>{
  const imgs=await Promise.all([left,right].map(async s=>{const im=new Image();im.src='data:image/png;base64,'+s;await im.decode();return im;}));
  const w=imgs[0].width,h=imgs[0].height;if(w!==imgs[1].width||h!==imgs[1].height)throw Error('unmatched screenshot dimensions');
  const pixels=imgs.map(im=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(im,0,0);return g.getImageData(0,0,w,h).data;});
  const region=(x0,y0,x1,y1)=>{let changed=0,total=0;for(let y=Math.floor(h*y0);y<Math.floor(h*y1);y++)for(let x=Math.floor(w*x0);x<Math.floor(w*x1);x++){const i=(y*w+x)*4;let d=0;for(let c=0;c<3;c++)d=Math.max(d,Math.abs(pixels[0][i+c]-pixels[1][i+c]));if(d>8)changed++;total++;}return changed/total;};
  return {right:region(.64,.33,.95,.78),center:region(.42,.42,.58,.58)};
 },[a.toString('base64'),b.toString('base64')]);
}
try{
 for(const [name,width,height,mobile] of [['desktop',960,640,false],['phone',320,568,true]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',reducedMotion:'no-preference'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.clock.install({time:new Date('2026-12-25T12:00:00Z')});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
  const cdp=mobile?await ctx.newCDPSession(page):null;
  const press=id=>mobile?page.locator('#'+id).tap():page.locator('#'+id).click();
  const shot=async label=>{if(shots)await page.screenshot({path:shots+'/'+name+'-pickaxe-'+label+'.png',timeout:60000});};
  let baseline;
  try{
   for(const enabled of [false,true]){
    await page.goto(base+'/mine/?debug=1&stone=1'+(enabled?'&pickaxe=1':''),{waitUntil:'domcontentloaded',timeout:45000});
    await wait(page,()=>window.__mineDebug?.snapshot().frames>3&&window.__mineDebug.snapshot().draws>0);
    const initial=await snap(page);assert.deepEqual(initial.pos,HUB);assert.equal(initial.faces,90);assert.equal(initial.target.material,'iron');
    const image=await page.locator('#world').screenshot();
    if(enabled){bounds(initial,0);assert.deepEqual(initial.pickaxe.pose,idlePose);same(initial,baseline.initial,'initial');assert.equal(initial.draws,baseline.initial.draws+1,'only one new draw');const delta=await visualDelta(page,baseline.image,image);assert.ok(delta.right>.02&&delta.center<.01,JSON.stringify(delta));console.log(name,'actual held-tool pixels',delta);}
    else{assert.equal(initial.pickaxe,null);baseline={initial,image};}
    await shot(enabled?'basic':'baseline');
    async function hold(expected,first=false){
     const before=await snap(page),d=await page.locator('#dig').boundingBox(),v=await page.locator('#world').boundingBox();
     assert.deepEqual([before.target?.x,before.target?.d,before.target?.z,before.target?.material],expected,'exact native excavation target');
     const duration=MATERIALS[before.target.material].time/PICKAXES[before.tier].speed;
     assert.ok(duration>0&&duration<RESET_MS);
     // Freeze just the initial native input/sample. runFor executes scheduled
     // frames, rather than coalescing the entire hold into one fastForward.
     await page.clock.pauseAt((await page.evaluate(()=>Date.now()))+1000);
     let paused=true;
     try{
      if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:d.x+d.width/2,y:d.y+d.height/2,id:0}]});
      else{await page.mouse.click(v.x+5,v.y+5);await page.keyboard.down('Space');}
      const started=await snap(page);assert.equal(started.pending,true,'native input starts dig');
      const startedAt=await page.evaluate(()=>performance.now()),sampleMs=Math.min(250,Math.floor(duration/2));
      await page.clock.runFor(sampleMs);
      const working=await snap(page);
      assert.ok(working.frames>started.frames,'actual rAF executed during held sample');
      assert.equal(working.edits,before.edits);assert.equal(working.pending,true);
      assert.deepEqual(working.target,before.target,'working face remains fixed');
      if(enabled){bounds(working,0);assert.notDeepEqual(working.pickaxe.pose,idlePose,'actual accepted dig moves tool');if(first)await shot('actual-swing');}
      // Let the still-held native button complete on the normal running game
      // frame loop. A single strict deadline includes slow software WebGL.
      // No retry, fake completion or early input release is permitted.
      await page.clock.resume();paused=false;
      await page.waitForFunction(({edits,epoch})=>{const state=window.__mineDebug.snapshot();return state.edits>edits||!state.pending||state.epoch!==epoch;},{edits:before.edits,epoch:before.epoch},{timeout:Math.ceil(duration)+11000,polling:100});
      const after=await snap(page),elapsed=await page.evaluate(t=>performance.now()-t,startedAt);
      assert.equal(after.epoch,before.epoch);
      assert.ok(after.frames>working.frames,'actual running game frame settled accepted dig');
      assert.equal(after.edits,before.edits+1,'one exact native excavation: '+JSON.stringify({expected,duration,elapsed,after}));
      assert.ok(elapsed>=duration,'cannot award ore before actual tool/material extraction duration');
      assert.equal(after.pending,false);assert.ok(after.clear);
      if(enabled){assert.deepEqual(after.pickaxe.pose,idlePose,'finished dig returns to idle');bounds(after,0);}
      console.log(name,enabled?'held tool':'baseline','actual dig',JSON.stringify({expected,duration,elapsed,bag:after.bag,edits:after.edits}));
      return after;
     }finally{
      if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      else await page.keyboard.up('Space');
      if(paused)await page.clock.resume();
     }
    }
    const dug=await hold([0,1,3,'iron'],true);assert.equal(dug.faces,94);assert.equal(dug.bag,3);assert.equal(dug.target,null);
    for(let i=0;i<2;i++)await press('forward');
    for(let i=0;i<3;i++)await press('aim-down');
    assert.equal((await hold([0,2,3,'iron'])).bag,6);await press('forward');for(let i=0;i<2;i++)await press('aim-down');
    assert.equal((await hold([0,3,3,'iron'])).bag,9);await press('lower');const descended=await snap(page);assert.deepEqual(descended.pos,{x:0,d:3,z:3});assert.ok(descended.clear);
    await press('surface');await wait(page,()=>window.__mineDebug.snapshot().hub);const surfaced=await snap(page);assert.equal(surfaced.bag,9);
    await press('sell');assert.equal((await snap(page)).credits,36);
    const beforeUpgrade=enabled?await page.locator('#world').screenshot():null;
    await press('upgrade');await wait(page,()=>window.__mineDebug.snapshot().tier===1&&document.getElementById('tool').textContent==='Reinforced pickaxe');
    if(enabled)await wait(page,()=>window.__mineDebug.snapshot().pickaxe?.tier===1);
    const upgraded=await snap(page);assert.equal(upgraded.credits,12);assert.equal(upgraded.tier,1);
    if(enabled){bounds(upgraded,1);const delta=await visualDelta(page,beforeUpgrade,await page.locator('#world').screenshot());assert.ok(delta.right>.01&&delta.center<.01,JSON.stringify(delta));await shot('earned-reinforced');}
    await page.clock.fastForward(upgraded.remaining+50);await wait(page,e=>window.__mineDebug.snapshot().epoch===e+1,upgraded.epoch);
    const reset=await snap(page);assert.deepEqual(reset.pos,HUB);assert.equal(reset.tier,1);assert.equal(reset.credits,12);assert.equal(reset.edits,0);assert.equal(reset.faces,90);assert.deepEqual(reset.ore,upgraded.ore);assert.ok(reset.remaining>RESET_MS-30000);
    if(enabled){bounds(reset,1);same(dug,baseline.dug,'dug');same(descended,baseline.descended,'descended');same(surfaced,baseline.surfaced,'surfaced');same(upgraded,baseline.upgraded,'earned upgrade');same(reset,baseline.reset,'regenerated');await shot('regenerated');}
    else Object.assign(baseline,{dug,descended,surfaced,upgraded,reset});
   }
   assert.deepEqual(errors,[]);
   await page.locator('#city-return').click();await page.waitForURL(u=>u.origin===base&&u.pathname==='/'&&u.searchParams.get('mode')==='explore',{waitUntil:'domcontentloaded'});
  }finally{await cdp?.detach();await ctx.close();}
 }
}finally{await browser.close();}
