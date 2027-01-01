import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
// Isolated native city gear screen regression. Free existing default items only; locked earned and shop-placeholder styles are previewed but never equipped.
const origin=new URL(process.argv[2]).origin,view=process.argv[3]||'desktop',touch=view!=='desktop',baseline=process.env.SKATE_GEAR_BASELINE==='1',shots=process.env.SKATE_GEAR_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(shots&&process.env.DRY_RUN==='true');mkdirSync(shots,{recursive:true});
const short=view==='landscape'||view==='landscape-wide';
const viewport=view==='landscape'?{width:568,height:320}:view==='landscape-wide'?{width:667,height:375}:view==='portrait'?{width:390,height:844}:{width:1000,height:680};
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
const apiMutations=[];
await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.pathname.startsWith('/api/')&&req.method()!=='GET'){apiMutations.push({method:req.method(),path:u.pathname});return r.abort();}if(u.origin!==origin)return r.abort();if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui']}});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});await ctx.routeWebSocket('**/*',ws=>ws.close());
const p=await ctx.newPage(),errors=[],report={view,viewport,baseline,errors,apiMutations};
const cdp=touch?await ctx.newCDPSession(p):null;
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
await ctx.addInitScript(()=>{window.__skateNative=[];for(const type of ['touchstart','touchmove','touchend','pointerdown','keydown','click'])addEventListener(type,e=>{if(window.__skateNative.length<100)window.__skateNative.push({type,trusted:e.isTrusted,code:e.code,target:e.target?.closest('button')?.id||e.target?.closest('button')?.className||e.target?.id});},{capture:true,passive:true});});
async function press(selector){const l=p.locator(selector);await l.waitFor({state:'visible',timeout:30000});if(touch)await l.tap({timeout:15000});else await l.click({timeout:15000});}
const shot=name=>p.screenshot({path:shots+'/'+name+'.png',timeout:90000});
const read=()=>p.evaluate(()=>{const e=document.querySelector('#skGear'),card=e?.querySelector('.sg-card'),rect=el=>{if(!el)return null;const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y),s=getComputedStyle(el);return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height,hit:el===hit||el.contains(hit),hitName:hit?.className||hit?.id||hit?.tagName,text:el.textContent.trim().slice(0,150),disabled:!!el.disabled,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,scrollTop:el.scrollTop,overflow:s.overflow,display:s.display};};return {active:window.__skate.active,boardVisible:window.__skate.board?.visible,gear:window.__skateGear.ui(),loadout:{...window.__skateGear.loadout},boardLoadout:{...window.__skate.board?.children[0]?.userData.loadout},saved:localStorage.getItem('bc_skate_loadout'),owned:[...window.__skateGear.owned],card:rect(card),head:rect(e?.querySelector('.sg-head')),preview:rect(e?.querySelector('.sg-view')),tabs:rect(e?.querySelector('.sg-tabs')),grid:rect(e?.querySelector('.sg-grid')),foot:rect(e?.querySelector('.sg-foot')),close:rect(e?.querySelector('.sg-x')),equip:rect(e?.querySelector('.sg-eq')),items:[...(e?.querySelectorAll('.sg-it')||[])].map(rect),tabItems:[...(e?.querySelectorAll('.sg-tabs button')||[])].map(rect),docOverflow:document.documentElement.scrollWidth>innerWidth,previewPixels:e?{w:e.querySelector('canvas').width,h:e.querySelector('canvas').height}:null,pose:window.__city.P.pos.toArray()};});
try{
 await p.goto(origin+'/?mode=explore&pos=205,-614,0&q=low&noenv=1&noguide=1&live=0&noaegis=1&notrack=1&synccompile=1&skybox=0&space=0&spacetest=1&spacegame=0&gof=0&spacemmo=0',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__skate&&window.__skateGear&&document.querySelector('#loader.done')&&window.__city.P.onGround,null,{timeout:150000});
 if(touch){if(!await p.locator('#gbSkate').isVisible())await press('#gbTravelOpen');await press('#gbSkate');}else await p.keyboard.press('b');
 await p.waitForFunction(()=>window.__skate.active&&window.__skate.board?.visible&&document.getElementById('skGearBtn').getClientRects().length);
 if(touch)await press('#skGearBtn');else await p.keyboard.press('g');
 await p.waitForFunction(()=>!!window.__skateGear.ui()&&document.querySelector('#skGear .sg-view').width>1);
 report.open=await read();if(!short&&process.env.SKATE_GEAR_BASE_REPORT){const old=JSON.parse(readFileSync(process.env.SKATE_GEAR_BASE_REPORT,'utf8')).open;for(const key of ['card','head','preview','tabs','grid','foot','close','equip'])for(const field of ['left','top','right','bottom','w','h'])assert.ok(Math.abs(old[key][field]-report.open[key][field])<1,'normal layout changed '+key+' '+field);}console.log('open',JSON.stringify(report.open));await shot('open');
 assert.equal(report.open.loadout.deck,'deck_ember');assert.ok(report.open.active&&report.open.boardVisible&&report.open.gear.parts>0);
 const samplePreview=()=>p.evaluate(async()=>{const cv=document.querySelector('#skGear .sg-view'),gl=cv.getContext('webgl2')||cv.getContext('webgl');
  return new Promise(resolve=>requestAnimationFrame(()=>{const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,px=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);let x0=w,y0=h,x1=-1,y1=-1,count=0;for(let y=0,i=3;y<h;y++)for(let x=0;x<w;x++,i+=4){if(px[i]>24){count++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}}resolve({w,h,x0,y0,x1,y1,count});}));
 });
 const ledger=p.locator('#skGear [data-id=deck_ledger]');await ledger.waitFor({state:'visible'});await press('#skGear [data-id=deck_ledger]');
 report.selected=await read();console.log('selected',JSON.stringify(report.selected));await shot('selected');
 assert.equal(report.selected.gear.sel,'deck_ledger');assert.equal(report.selected.gear.preview.deck,'deck_ledger');assert.equal(report.selected.loadout.deck,'deck_ember');assert.equal(report.selected.boardLoadout.deck,'deck_ember');
 if(!baseline&&short){
   const r=report.selected.preview,x0=r.left+14,x1=r.right-14,y=r.top+r.h/2,id=5;
   report.rotations=[];
   for(let i=0;i<4;i++){
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x0,y,id}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x1,y,id}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     let sample=null;for(let j=0;j<4;j++){sample=await samplePreview();if(sample.count>100)break;}
     assert.ok(sample.count>100,'actual rendered preview pixels present');
     assert.ok(sample.x0>=2&&sample.y0>=2&&sample.x1<sample.w-2&&sample.y1<sample.h-2,'board does not intersect preview frustum edge '+JSON.stringify(sample));
     report.rotations.push(sample);await shot('rotation-'+i);
   }
 }
 const s=report.selected, clipped=s.equip.bottom>s.card.bottom+1||s.equip.top<s.card.top-1||!s.equip.hit||s.equip.h<43.5;
 if(baseline&&short){assert.ok(clipped,'short landscape footer is actually clipped or inaccessible');console.log('confirmed baseline actual footer obstruction',s.equip,s.card);}
 else{
  if(!baseline){
   assert.ok(!clipped,'Equip must fit and hit');assert.ok(s.close.hit&&!s.docOverflow);
   if(touch)assert.ok(s.close.w>=43.5&&s.close.h>=43.5);
   assert.ok(s.preview.w>90&&s.preview.h>65);assert.ok(s.grid.h>=44&&s.foot.bottom<=s.card.bottom+.5);
   if(short){assert.ok(s.preview.right<=s.grid.left+1&&s.tabs.left>=s.preview.right-1,'two columns actual geometry');assert.ok(s.tabItems.every(x=>x.h>=43.5&&x.w>=43.5));assert.ok(s.items.every(x=>x.h>=43.5&&x.w>=43.5&&x.scrollHeight<=x.clientHeight+1),'every item label fits its intrinsic tile');assert.ok(s.equip.w>=43.5);assert.ok(s.card.scrollHeight<=s.card.clientHeight+1,'modal never scrolls/clips');assert.ok(s.previewPixels.w>90&&s.previewPixels.h>65);assert.ok(s.tabs.h>=44);}
  }
  await press('#skGear .sg-eq');report.equipped=await read();assert.equal(report.equipped.loadout.deck,'deck_ledger');assert.equal(report.equipped.boardLoadout.deck,'deck_ledger');assert.equal(JSON.parse(report.equipped.saved).deck,'deck_ledger');assert.equal(report.equipped.equip.text,'Equipped');
  await press('#skGear [data-id=deck_ember]');await press('#skGear .sg-eq');report.restored=await read();assert.equal(report.restored.loadout.deck,'deck_ember');assert.equal(report.restored.boardLoadout.deck,'deck_ember');
  if(!baseline){
   const before=report.restored;
   const lock=p.locator('#skGear [data-id=deck_fish]');
   if(short&&before.grid.scrollHeight>before.grid.clientHeight+2){
    const x=before.grid.left+before.grid.w*.5,y=before.grid.bottom-12,id=7;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id}]});
    for(let j=1;j<=4;j++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-j*(before.grid.h-24)/4,id}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await p.waitForFunction(()=>document.querySelector('#skGear .sg-grid').scrollTop>3);
    report.scrolled=await read();assert.ok(report.scrolled.grid.scrollTop>3);assert.equal(report.scrolled.foot.top,before.foot.top);assert.equal(report.scrolled.tabs.top,before.tabs.top);assert.ok(report.scrolled.equip.hit);
   }else await lock.scrollIntoViewIfNeeded();
   await press('#skGear [data-id=deck_fish]');report.locked=await read();assert.equal(report.locked.gear.preview.deck,'deck_fish');assert.equal(report.locked.loadout.deck,'deck_ember');assert.equal(report.locked.boardLoadout.deck,'deck_ember');assert.equal(report.locked.equip.text,'Locked');assert.equal(report.locked.equip.disabled,true);if(short)assert.ok(report.locked.items.every(x=>x.scrollHeight<=x.clientHeight+1),'locked label text fits');assert.deepEqual(report.locked.owned,report.open.owned);
   // Existing Inferno Pro is a paid-price placeholder, not a live shop.
   // Verify actual native preview without ever attempting to equip or buy it.
   const paid=p.locator('#skGear [data-id=deck_inferno]');await paid.scrollIntoViewIfNeeded();assert.match(await paid.innerText(),/2 XRP.*shop opens soon/s);await press('#skGear [data-id=deck_inferno]');
   report.paidLocked=await read();assert.equal(report.paidLocked.gear.preview.deck,'deck_inferno');assert.equal(report.paidLocked.gear.sel,'deck_inferno');assert.equal(report.paidLocked.loadout.deck,'deck_ember');assert.equal(report.paidLocked.boardLoadout.deck,'deck_ember');assert.equal(report.paidLocked.saved,report.restored.saved);assert.equal(report.paidLocked.equip.text,'Locked');assert.equal(report.paidLocked.equip.disabled,true);assert.deepEqual(report.paidLocked.owned,report.open.owned);if(short)assert.ok(report.paidLocked.items.every(x=>x.scrollHeight<=x.clientHeight+1),'paid locked label text fits');assert.deepEqual(apiMutations,[]);await shot('paid-locked');
   await press('#skGear [data-t=wheels]');report.wheels=await read();assert.equal(report.wheels.gear.tab,'wheels');assert.ok(report.wheels.equip.hit);
  }
 }
 await press('#skGear .sg-x');await p.waitForFunction(()=>window.__skateGear.ui()===null&&!document.querySelector('#skGear')&&!document.querySelector('#skGearCss'));
 report.closed=await read();assert.ok(report.closed.active&&report.closed.boardVisible);
 if(!baseline){
  const start=report.closed.pose;
  if(touch){const hit=await p.evaluate(()=>{const j=document.querySelector('#joy'),r=j.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return j.contains(document.elementFromPoint(x,y))?{x,y,id:9}:null;});assert.ok(hit,'joystick reachable after modal close');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[hit]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...hit,y:hit.y-42}]});try{await p.waitForFunction(s=>Math.hypot(window.__city.P.pos.x-s[0],window.__city.P.pos.z-s[2])>.25,start,{timeout:20000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
  else{await p.keyboard.down('w');try{await p.waitForFunction(s=>Math.hypot(window.__city.P.pos.x-s[0],window.__city.P.pos.z-s[2])>.25,start,{timeout:20000});}finally{await p.keyboard.up('w');}}
  report.moved=await read();assert.ok(report.moved.active&&Math.hypot(report.moved.pose[0]-start[0],report.moved.pose[2]-start[2])>.25,'actual native skate movement restored');
 }
 if(touch)await press('#gbSkate');else await p.keyboard.press('b');
 await p.waitForFunction(()=>!window.__skate.active&&!window.__skate.board?.visible);
 report.native=await p.evaluate(()=>window.__skateNative);assert.ok(report.native.some(e=>e.trusted&&e.type===(touch?'touchstart':'keydown')));assert.deepEqual(errors,[]);assert.deepEqual(apiMutations,[]);
}catch(e){report.failure=e.message;throw e;}finally{writeFileSync(shots+'/report.json',JSON.stringify(report,null,2));await ctx.close();await browser.close();}
