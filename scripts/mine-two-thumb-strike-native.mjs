// Actual simultaneous aim thumb and Dig thumb in the fullscreen direct HUD.
// Uses genuine touch events and real canonical mining receipts; no state writes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.MINE_THUMBS_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [name,width,height] of [['portrait',390,844],['landscape',568,320]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page),errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.method())});
  await page.addInitScript(()=>{window.__twoThumbs=[];for(const e of ['pointerdown','pointermove','pointerup'])addEventListener(e,v=>window.__twoThumbs.push({e,id:v.pointerId,trusted:v.isTrusted,target:v.target?.closest('button')?.id||v.target?.id}),{capture:true,passive:true});});
  const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:30000,polling:30}),state=()=>page.evaluate(()=>window.__mineDebug.snapshot());
  const point=async(id,ox=0,oy=0)=>{const b=await page.locator('#'+id).boundingBox();assert.ok(b);return {x:b.x+b.width/2+ox,y:b.y+b.height/2+oy};};
  const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  try{
   await page.goto(base+'/mine/?debug=1',{waitUntil:'domcontentloaded'});await wait(()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>3);
   const stick={...await point('stick',0,-28),id:1};
   await touch('touchStart',[stick]);try{await wait(()=>window.__mineDebug.snapshot().world.z>=1.9)}finally{await touch('touchEnd',[]);}
   const initial=await state();assert.ok(initial.controls==='direct'&&initial.rockDetail&&initial.target?.material==='iron'&&initial.edits===0);
   const look={...await point('world'),id:2},dig={...await point('dig'),id:3};
   assert.deepEqual(await page.evaluate(({look,dig})=>({look:document.elementFromPoint(look.x,look.y)?.id,dig:document.elementFromPoint(dig.x,dig.y)?.closest('button')?.id}),{look,dig}),{look:'world',dig:'dig'});
   await touch('touchStart',[look]);await touch('touchStart',[look,dig]);
   try{
    await wait(()=>window.__mineDebug.snapshot().pending);
    // Both touches stay down; small aim tracking remains on the exact first
    // face, while the second thumb continues its genuine dig hold.
    await touch('touchMove',[{...look,x:look.x+5},dig]);
    await wait(y=>Math.abs(window.__mineDebug.snapshot().yaw-y)>.012,initial.yaw);
    const aimed=await state();assert.deepEqual([aimed.target.x,aimed.target.d,aimed.target.z],[initial.target.x,initial.target.d,initial.target.z]);
    await wait(()=>window.__mineDebug.snapshot().edits===1);
    const hit=await state();assert.equal(hit.bag,3);assert.ok(hit.impactPoint?.every(Number.isFinite));assert.equal(hit.rockDetail,true);
    const events=await page.evaluate(()=>window.__twoThumbs);
    const l=events.find(e=>e.e==='pointerdown'&&e.target==='world'&&e.trusted),d=events.find(e=>e.e==='pointerdown'&&e.target==='dig'&&e.trusted);
    assert.ok(l&&d&&l.id!==d.id&&events.some(e=>e.e==='pointermove'&&e.id===l.id&&e.trusted));
    assert.ok(!events.some(e=>e.e==='pointerup'&&(e.id===l.id||e.id===d.id)));
    console.log(name,'genuine simultaneous aim and strike receipt',JSON.stringify({lookPointer:l.id,digPointer:d.id,before:initial.target,aimed:aimed.target,yaw:aimed.yaw,edits:hit.edits,bag:hit.bag,impact:hit.impactPoint}));
   }finally{await touch('touchEnd',[]);}
   assert.equal((await state()).edits,1);if(shots)await page.screenshot({path:shots+'/'+name+'-two-thumb-strike.png'});assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  }finally{await cdp.detach().catch(()=>{});await ctx.close();}
 }
}finally{await browser.close();}
