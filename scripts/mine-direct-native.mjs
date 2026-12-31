// Real desktop and mobile direct controls. No time/terrain/player mutations.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8767').origin,shots=process.env.MINE_DIRECT_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{for(const [name,width,height,touch] of [['desktop',960,640,false],['portrait',390,844,true],['landscape',568,320,true]]){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await ctx.newPage(),cdp=touch?await ctx.newCDPSession(page):null,errors=[],posts=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))posts.push(r.method());});
 await page.addInitScript(()=>{window.mineNative=[];for(const e of ['pointerdown','pointermove','pointerup','pointercancel','keydown','keyup'])addEventListener(e,v=>{if(window.mineNative.length<1000)window.mineNative.push({e,trusted:v.isTrusted,code:v.code,id:v.pointerId,target:v.target?.closest('button')?.id||v.target?.id});},{capture:true,passive:true});});
 const state=()=>page.evaluate(()=>window.__mineDebug.snapshot()),wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:20000,polling:50});
 const shot=async key=>{if(shots)await page.screenshot({path:shots+'/'+name+'-'+key+'.png',timeout:90000});};
 const rect=id=>page.locator('#'+id).boundingBox();
 const tap=id=>touch?page.locator('#'+id).tap():page.locator('#'+id).click();
 const point=async(id,ox=0,oy=0)=>{const b=await rect(id);assert.ok(b);return{x:b.x+b.width/2+ox,y:b.y+b.height/2+oy};};
 const touchEvent=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const tpoint=(q,id)=>({...q,id});
 async function move(forward,target){
  if(touch){const q=tpoint(await point('stick',0,forward?-28:28),1);await touchEvent('touchStart',[q]);}
  else await page.keyboard.down(forward?'KeyW':'KeyS');
  try{await wait(({forward,target})=>forward?window.__mineDebug.snapshot().world.z>=target:window.__mineDebug.snapshot().world.z<=target,{forward,target});}
  finally{if(touch)await touchEvent('touchEnd',[]);else await page.keyboard.up(forward?'KeyW':'KeyS');}
  const s=await state();assert.equal(s.eye[0],s.world.x);assert.equal(s.eye[2],s.world.z);return s;
 }
 async function aim(pitch){const a=await state();if(touch){const v=await rect('world'),dx=0,dy=(pitch-a.pitch)/-.006,q=tpoint({x:v.x+v.width*.7,y:v.y+v.height*.42-dy/2},2);await touchEvent('touchStart',[q]);await touchEvent('touchMove',[{...q,x:q.x+dx,y:q.y+dy}]);await touchEvent('touchEnd',[]);}else{const n=Math.round((pitch-a.pitch)/(Math.PI/12));for(let i=0;i<Math.abs(n);i++)await page.keyboard.press(n<0?'ArrowDown':'ArrowUp');}const s=await state();assert.ok(Math.abs(s.pitch-pitch)<.15,JSON.stringify({a:a.pitch,wanted:pitch,actual:s.pitch}));return s;}
 async function swing(expected){const before=await state();assert.equal(before.target?.material,'iron');if(touch){const q=tpoint(await point('dig'),3);await touchEvent('touchStart',[q]);}else await page.keyboard.down('Space');
  try{await wait(n=>{const s=window.__mineDebug.snapshot();return s.pending&&s.edits===n&&s.pickaxe.pose.reach>.02;},before.edits);const arc=await state();assert.ok(arc.pickaxe.pose.reach>0&&arc.bag===before.bag);
  await wait(n=>window.__mineDebug.snapshot().edits===n+1,before.edits);const impact=await state();assert.equal(impact.bag,expected);assert.ok(impact.impactPoint?.every(Number.isFinite));assert.ok(Math.abs(impact.impactPoint[2]-3.75)<.2,JSON.stringify(impact.impactPoint));console.log(name,'actual rock strike',JSON.stringify({before:before.target,world:before.world,arc:arc.pickaxe.pose,receipt:impact.edits,cargo:impact.bag,impactPoint:impact.impactPoint,impact:impact.impact}));}
  finally{if(touch)await touchEvent('touchEnd',[]);else await page.keyboard.up('Space');}
  const result=await state();assert.equal(result.edits,before.edits+1);await shot('strike-'+expected);return result;
 }
 try{
  await page.goto(base+'/mine/?debug=1',{waitUntil:'domcontentloaded'});await wait(()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>2);let s=await state();assert.equal(s.controls,'direct');assert.equal(s.world.z,0);assert.ok(s.clear);const layout=await page.evaluate(()=>{const v=document.getElementById('view').getBoundingClientRect();return {view:[v.width,v.height],size:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],visible:[...document.querySelectorAll('button,#city-return')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return [e.id,r.width,r.height,r.x,r.y,e.disabled||e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];})};});assert.ok(layout.size[0]<=width+1&&layout.size[1]<=height+1,JSON.stringify(layout));assert.ok(layout.visible.every(r=>r[1]>=44&&r[2]>=44&&r[5]),JSON.stringify(layout));await shot('default-hub');
  s=await move(true,1.25);assert.ok(s.world.z>1.2&&s.world.z<3.5);assert.notEqual(s.world.z,s.pos.z*1.5,'actual continuous position is not a snapped cell');const stopped=s.world;await page.waitForTimeout(350);assert.deepEqual((await state()).world,stopped);console.log(name,'actual continuous walking',JSON.stringify({world:s.world,cell:s.pos,eye:s.eye,layout}));await shot('walk-near-rock');
  // Walk to a steady mid-distance where head and foot rock are both reachable.
  s=await move(true,2.15);assert.ok(s.world.z<3.5);s=await swing(3);assert.equal(s.edits,1);
  s=await move(true,3.30);assert.ok(s.world.z<=3.51+1e-8&&s.pos.z===2&&s.hub);const wall=s.world;await page.waitForTimeout(250);assert.deepEqual((await state()).world,wall);console.log(name,'actual head-only opening still blocks body',JSON.stringify({world:wall,cell:s.pos}));s=await move(false,2.15);
  // Foot excavation must be ray-aligned with the actual continuous eye.
  s=await aim(Math.atan2(-.9,3.75-s.world.z));assert.deepEqual([s.target?.x,s.target?.d,s.target?.z],[0,2,3]);s=await swing(6);assert.equal(s.edits,2);
  s=await aim(0);s=await move(true,4.1);assert.equal(s.hub,false);assert.ok(s.world.z>3.75&&s.clear);assert.ok(s.pos.z>=3);await shot('enter-dug-tunnel');
  if(touch){
   if(name==='portrait'){const v=await rect('world');const turn=async dx=>{const q=tpoint({x:v.x+v.width*.5-dx/2,y:v.y+v.height*.5},6);await touchEvent('touchStart',[q]);await touchEvent('touchMove',[{...q,x:q.x+dx}]);await touchEvent('touchEnd',[]);};await turn(-260);await turn(-260);await wait(()=>Math.abs(window.__mineDebug.snapshot().yaw-Math.PI)<.1);await shot('tunnel-lookback');await turn(260);await turn(260);await wait(()=>Math.abs(window.__mineDebug.snapshot().yaw)<.1);}
   // Two real pointers: moving backwards and independently dragging view.
   const q=tpoint(await point('stick',0,28),4),v=await rect('world'),r=tpoint({x:v.x+v.width*.5,y:v.y+v.height*.45},5),old=await state();await touchEvent('touchStart',[q]);await touchEvent('touchStart',[q,r]);await touchEvent('touchMove',[q,{...r,x:r.x+28}]);await wait(a=>Math.abs(window.__mineDebug.snapshot().yaw-a)>.08,old.yaw);await wait(z=>window.__mineDebug.snapshot().world.z<z-.1,old.world.z);await touchEvent('touchEnd',[]);console.log(name,'real independent touch look and walk passed',JSON.stringify({before:old.world,after:(await state()).world,yaw:(await state()).yaw}));
  }
  await tap('surface');s=await state();assert.deepEqual(s.world,{x:0,z:0});assert.equal(s.bag,6);await tap('sell');assert.equal((await state()).credits,24);await tap('upgrade');assert.equal((await state()).tier,1);
  await tap('control-mode');assert.equal((await state()).controls,'classic');assert.equal((await state()).tier,1);await tap('forward');assert.equal((await state()).pos.z,1);await tap('surface');await tap('control-mode');assert.equal((await state()).controls,'direct');assert.equal((await state()).tier,1);await shot('upgraded');
  if(!touch){const v=await rect('world'),x=v.x+v.width*.5,y=v.y+v.height*.5,old=(await state()).yaw;await page.mouse.move(x,y);await page.mouse.down();await page.waitForTimeout(150);await page.mouse.move(x+48,y,{steps:3});await page.mouse.up();await wait(a=>Math.abs(window.__mineDebug.snapshot().yaw-a)>.03,old);const looked=await state();assert.ok(Math.abs(looked.yaw-old)<.85&&Math.abs(looked.pitch)<.85,'bounded pointer-lock entry / movement');const locked=await page.evaluate(()=>document.pointerLockElement?.id==='world');console.log(name,'actual mouse look',JSON.stringify({old,yaw:(await state()).yaw,locked}));await page.keyboard.press('Escape');}
  const events=await page.evaluate(()=>window.mineNative);assert.ok(events.some(e=>e.trusted&&(touch?e.target==='stick':e.code==='KeyW')));assert.deepEqual(errors,[]);assert.deepEqual(posts,[]);console.log(name,'PASS',JSON.stringify({final:await state(),trusted:events.filter(e=>e.trusted).length,errors,posts}));
 }catch(e){console.error(name,'diagnosis',JSON.stringify(await state().catch(()=>null)),errors);throw e;}finally{await ctx.close();}
}}finally{await browser.close();}
