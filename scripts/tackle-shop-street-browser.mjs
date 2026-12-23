// Visual and native-input regression for the existing public Tackle & Bait shop.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8417').origin;
const shots=process.env.TACKLE_SHOTS;
const readLabels=page=>page.evaluate(()=>{
 const root=document.getElementById('labels');
 const shown=getComputedStyle(root).display!=='none';
 return {shown,active:shown?[...root.children].filter(e=>getComputedStyle(e).display!=='none').length:0};
});
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PW_EXEC||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const timeout={timeout:90000,polling:120};
try{for(const [name,viewport,mobile] of [['desktop',{width:960,height:640},false],['phone',{width:390,height:844},true]]){
 const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 await page.goto(origin+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&weather=clear&tod=.32&debug=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__fishWorld?.shop&&window.__cityScene==='xrpl',null,{timeout:120000});
 await page.waitForFunction(()=>document.getElementById('loader').classList.contains('done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,timeout);
 await page.evaluate(async()=>{
  const h=await import('/js/walk-in-shop-core.mjs');
  const c=window.__city,{layout}=window.__fishWorld.shop;
  window.__shopLocal=()=>h.localShopPoint(layout,c.P.pos);
  window.__setBurnMode('explore');const p=h.worldShopPoint(layout,0,0,10.4);
  c.P.pos.set(p.x,p.y,p.z);c.P.vel.set(0,0,0);c.P.spawned=1;c.P.onGround=true;c.input.yp.yaw=Math.atan2(layout.s,layout.c);c.input.yp.pitch=0;
 });
 await page.waitForFunction(()=>window.__shopLocal().z>10&&window.__city.getMode()==='explore'&&!window.__exploreLock?.(),null,timeout);
 // At the exact same player pose, wait for the view's spring to settle using frames, not wall-clock time.
 await page.evaluate(()=>new Promise(resolve=>{let n=0;function step(){if(++n>=20)resolve();else requestAnimationFrame(step)}requestAnimationFrame(step)}));
 const outside=await readLabels(page);
 assert.ok(outside.shown && outside.active>0,'existing outdoor token labels must be visible');
 if(shots)await page.screenshot({path:`${shots}/${name}-outside.png`});
 const visual=await page.evaluate(()=>{
  const {group,layout}=window.__fishWorld.shop,c=window.__city;
  return {position:group.position.toArray(),yaw:group.rotation.y,solid:layout.solids,cam:c.C.position.toArray(),target:c.P.pos.toArray(),draws:[...group.children].filter(o=>o.isMesh&&o.material.visible!==false).length,triangles:group.children.filter(o=>o.isMesh&&o.material.visible!==false).reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0),shopMeshes:group.children.map(o=>[o.name,o.geometry?.index?.count??0]),render:{...window.__info},programs:c.R.info.programs.length};
 });
 assert.equal(visual.draws,7,'reuse the existing finish and signage batches');
 assert.ok(visual.triangles<=3000,'cap shop geometry at 3000 visible triangles');
 console.log(name,JSON.stringify(visual));
 await page.evaluate(()=>window.__fish.openShop());assert.equal(await page.locator('#fPanel').isVisible(),false,'outside clicks cannot open counter');
 const cdp=mobile?await ctx.newCDPSession(page):null;
 async function walk(sign,target){
  if(!mobile){const k=sign<0?'w':'s';await page.keyboard.down(k);try{await page.waitForFunction(({sign,target})=>sign*window.__shopLocal().z>sign*target,{sign,target},timeout)}finally{await page.keyboard.up(k)}return}
  const rect=await page.locator('#joy').boundingBox();assert.ok(rect);const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+sign*34}]});await page.waitForFunction(({sign,target})=>sign*window.__shopLocal().z>sign*target,{sign,target},timeout)}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
  await page.waitForFunction(()=>window.__city.input.joy.x===0&&window.__city.input.joy.y===0,null,timeout);
 }
 await walk(-1,.15);
 await page.evaluate(()=>new Promise(resolve=>{let n=0;function step(){if(++n>=12)resolve();else requestAnimationFrame(step)}requestAnimationFrame(step)}));
 const indoors=await readLabels(page);
 assert.equal(indoors.shown,false,'only suppress token and rail labels inside Tackle & Bait');
 if(shots)await page.screenshot({path:`${shots}/${name}-inside.png`});
 const button=page.getByRole('button',{name:'🛒 Tackle & Bait'});
 if(mobile)await button.tap();else await button.click();
 await page.getByRole('heading',{name:'🎣 Tackle & Bait',exact:true}).waitFor();
 const close=page.locator('#fPanel .x');if(mobile)await close.tap();else await close.click();
 await walk(1,3.9);assert.equal(await page.locator('#fPanel').isVisible(),false);
 await page.waitForFunction(()=>getComputedStyle(document.getElementById('labels')).display!=='none',null,timeout);
 const exit=await readLabels(page);
 assert.ok(exit.active>0,'existing token labels must come back after exit');
 console.log(name,'label states',JSON.stringify({outside,indoors,exit}));
 {
  // Repeat from one side of the doorway, not just the centre line.
  await page.evaluate(async()=>{
   const {worldShopPoint}=await import('/js/walk-in-shop-core.mjs');
   const c=window.__city,{layout}=window.__fishWorld.shop;
   const p=worldShopPoint(layout,.62,0,5.35);
   c.P.pos.set(p.x,p.y,p.z);c.P.vel.set(0,0,0);
   c.input.yp.yaw=Math.atan2(layout.s,layout.c)+.12;
  });
  await walk(-1,.15);
  assert.equal((await readLabels(page)).shown,false,'labels stay hidden after an angled re-entry');
  assert.ok(await button.isVisible(),'the real Tackle counter remains available');
  await walk(1,3.9);
  await page.waitForFunction(()=>getComputedStyle(document.getElementById('labels')).display!=='none',null,timeout);
  console.log(name,'native angled re-entry and second exit passed');
 }
 assert.deepEqual(faults,[]);console.log(name,'native approach, door, counter, exit passed',await page.evaluate(()=>window.__shopLocal()));
 }finally{await ctx.close()}
}}finally{await browser.close()}
