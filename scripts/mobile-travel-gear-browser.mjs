// Actual native city touch traversal controls, no wallet purchases or state injection.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]).origin,view=process.env.TRAVEL_VIEW||'portrait',baseline=process.env.TRAVEL_BASELINE==='1',shots=process.env.TRAVEL_SHOTS;
assert.equal(new URL(origin).hostname,'127.0.0.1');
if(shots)mkdirSync(shots,{recursive:true});
const sizes={small:{width:320,height:568},portrait:{width:390,height:844},landscape:{width:568,height:320},wide:{width:844,height:390},desktop:{width:960,height:640}};
const mobile=view!=='desktop';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const report={view,baseline,errors:[]};
try{
 const ctx=await browser.newContext({viewport:sizes[view],hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
 const before=process.env.TRAVEL_BEFORE_APP?readFileSync(process.env.TRAVEL_BEFORE_APP):null;
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(before&&u.pathname==='/js/app.js')return r.fulfill({status:200,contentType:'application/javascript',body:before});return r.continue()});
 await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());
 await ctx.addInitScript(()=>{localStorage.setItem('bc_guide','1');localStorage.setItem('bcWeb','0');});
 const p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(String(e)));
 const wanted=process.env.TRAVEL_WANTED==='1';const query='/?mode=explore&pos='+(wanted?'104,5,0':'205,-614,0')+'&q=low&noenv=1&noguide=1&live=0&noaegis=1&synccompile=1&space=0&spacetest=1&spacegame=0&gof=0&spacemmo=0'+(wanted?'&citysrv='+encodeURIComponent(origin):'');
 await p.goto(origin+query,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__skate&&document.querySelector('#loader.done')&&window.__city.P.onGround&&document.querySelector('#gearBar.on'),null,{timeout:150000});
 const press=async sel=>{const l=p.locator(sel);await l.waitFor({state:'visible',timeout:30000});if(mobile)await l.tap();else await l.click();};
 const rects=()=>p.evaluate(()=>{
  const vis=e=>{if(!e||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden'||getComputedStyle(e).display==='none')return false;const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
  const rec=e=>{if(!vis(e))return null;const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return {x:r.x,y:r.y,w:r.width,h:r.height,hit:hit&&e.contains(hit),label:e.getAttribute('aria-label')||e.innerText.trim(),id:e.id,hitId:hit?.closest('button')?.id||hit?.id||hit?.className?.baseVal||hit?.tagName}};
  const buttons=[...document.querySelectorAll('#gearBar button')].map(rec).filter(Boolean);
  const other=[...document.querySelectorAll('#joy,#tbtns button,#minimap,#bcWalletChip,#bcMenuGear,#skGearBtn,#skBtns button,#cityChat,.bc-wanted-panel[data-active=true][data-roam=true],.bc-wanted-panel button')].map(rec).filter(Boolean);
  const overlaps=[];for(const [i,a] of buttons.entries())for(const b of [...other,...buttons.slice(i+1)]){const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);if(w>1&&h>1)overlaps.push([a.id,b.id,w,h]);}
  return {buttons,other,overlaps,web:window.__web.WEB.on,skate:window.__skate.active,jet:window.__jet.on,jetOK:!!window.__jetOK,area:buttons.reduce((s,b)=>s+b.w*b.h,0),viewport:[innerWidth,innerHeight]};
 });
 const shot=async label=>{if(shots)await p.screenshot({path:shots+'/'+view+'-'+label+'.png',timeout:90000});};
 const enterWanted=async()=>{
  await p.waitForFunction(()=>window.__cityWanted?.citywide,null,{timeout:30000});
  const settings=p.locator('#bcMenuGear'),dest=p.getByRole('tab',{name:'Destinations',exact:true});
  if(await settings.isVisible()&&!await settings.evaluate(e=>e.classList.contains('gm-tucked'))){await settings.tap();await dest.tap();}
  else await p.getByRole('button',{name:'Movement and games',exact:true}).tap();
  await p.locator('[data-city-action="infamous"]').tap();
  await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();await p.getByRole('button',{name:'Become INFAMOUS',exact:true}).tap();
  await p.waitForFunction(()=>window.__cityWanted.active&&document.querySelector('.bc-wanted-status')?.textContent==='Wanted · patrol pursuing',null,{timeout:30000});
 };

 await p.waitForFunction(touch=>document.documentElement.classList.contains('hz')&&!document.documentElement.classList.contains('hz-pre')&&(!touch||!!document.getElementById('bcWalletChip')?.getClientRects().length&&document.getElementById('bcWalletChip').getBoundingClientRect().height>2),mobile,{timeout:30000});
 const settled=async()=>{let r=await rects();for(let i=0;i<8&&(r.overlaps.length||r.buttons.some(b=>!b.hit));i++){await p.waitForTimeout(400);r=await rects();}return r;};
 report.initial=await settled();console.log('INITIAL',JSON.stringify(report.initial));await shot(baseline?'baseline':'initial');
 if(baseline){assert.ok(report.initial.buttons.some(b=>b.id==='gbSkate')&&report.initial.buttons.some(b=>b.id==='webBtn'));
  if(mobile){await press('#gbSkate');await p.waitForFunction(()=>window.__skate.active&&window.__skate.board.visible);report.baselineSkate=await rects();await shot('baseline-skate');await press('#gbSkate');await p.waitForFunction(()=>!window.__skate.active);}
  if(wanted){await enterWanted();report.wanted=await settled();await shot('baseline-wanted');}returnBaseline(); }
 else if(mobile){
  const assertTouchable=r=>{for(const b of r.buttons){assert.ok(b.w>=43.5&&b.h>=43.5&&b.hit&&b.x>=-.5&&b.y>=-.5&&b.x+b.w<=r.viewport[0]+.5&&b.y+b.h<=r.viewport[1]+.5,'hit and safe '+JSON.stringify(b));}assert.deepEqual(r.overlaps,[]);};
  assert.equal(report.initial.buttons.length,1,'default only one movement disclosure');assertTouchable(report.initial);assert.ok(report.initial.area<5000);assert.equal(report.initial.web,false);assert.equal(report.initial.skate,false);
  await press('#gbTravelOpen');await p.waitForFunction(()=>document.getElementById('gbTravelOpen').getAttribute('aria-expanded')==='true');
  report.expanded=await settled();console.log('EXPANDED',JSON.stringify(report.expanded));await shot('expanded');assertTouchable(report.expanded);
  const anchor=report.initial.buttons[0],openAnchor=report.expanded.buttons.find(b=>b.id==='gbTravelOpen');assert.ok(anchor.x+anchor.w/2>=openAnchor.x&&anchor.x+anchor.w/2<openAnchor.x+openAnchor.w&&anchor.y+anchor.h/2>=openAnchor.y&&anchor.y+anchor.h/2<openAnchor.y+openAnchor.h,'opener stays at the same touch point');
  assert.ok(report.expanded.buttons.some(b=>b.id==='gbSkate')&&report.expanded.buttons.some(b=>b.id==='webBtn'));assert.equal(report.expanded.buttons.some(b=>b.id==='jetBtn'),report.expanded.jetOK);
  await press('#webBtn');await p.waitForFunction(()=>window.__web.WEB.on&&document.getElementById('gbTravelOpen').getAttribute('aria-expanded')==='false');report.web=await settled();await shot('web');assertTouchable(report.web);assert.ok(report.web.buttons.some(b=>b.id==='webBtn'),'active Web exposed directly');
  await press('#webBtn');await p.waitForFunction(()=>!window.__web.WEB.on&&!document.getElementById('webBtn').getClientRects().length);assert.equal((await rects()).buttons.length,1);
  await press('#gbTravelOpen');await press('#gbSkate');await p.waitForFunction(()=>window.__skate.active&&window.__skate.board.visible&&document.getElementById('gbTravelOpen').getAttribute('aria-expanded')==='false');report.skate=await settled();await shot('skate');assertTouchable(report.skate);assert.ok(report.skate.buttons.some(b=>b.id==='gbSkate'));
  await press('#gbSkate');await p.waitForFunction(()=>!window.__skate.active&&!window.__skate.board.visible&&!document.getElementById('gbSkate').getClientRects().length);
  await press('#gbTravelOpen');await press('#gbTravelOpen');assert.equal((await rects()).buttons.length,1,'manual close restores one control');
  await press('#gbTravelOpen');const canvasPos=await p.evaluate(()=>{for(const y of [innerHeight*.45,innerHeight*.5,innerHeight*.55])for(const x of [innerWidth*.5,innerWidth*.4,innerWidth*.6]){if(document.elementFromPoint(x,y)?.tagName==='CANVAS')return {x,y}}return null});assert.ok(canvasPos,'canvas remains touch reachable');await p.touchscreen.tap(canvasPos.x,canvasPos.y);await p.waitForFunction(()=>document.getElementById('gbTravelOpen').getAttribute('aria-expanded')==='false');assert.equal((await rects()).buttons.length,1,'world touch dismisses without changing movement mode');
  await press('#gbTravelOpen');await press('#bcMenuGear');await p.locator('#bcGameMenu.on').waitFor();assert.equal(await p.locator('#gbTravelOpen').getAttribute('aria-expanded'),'false','outside settings action opens without swallowing its touch');await press('#bcGameMenu .gm-x');await p.locator('#bcGameMenu.on').waitFor({state:'hidden'});await p.waitForFunction(()=>document.getElementById('gbTravelOpen').getClientRects().length);

  const j=await p.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(p),start=await p.evaluate(()=>window.__city.P.pos.toArray());const pt={x:j.x+j.width/2,y:j.y+j.height/2,id:7};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,y:pt.y-34}]});try{await p.waitForFunction(a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>.2,start,{timeout:20000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
  report.after=await settled();assertTouchable(report.after);assert.equal(report.after.buttons.length,1);await shot('after');
  if(wanted){
   await enterWanted();
   report.wanted=await settled();assertTouchable(report.wanted);assert.equal(report.wanted.buttons.length,1);
   const safeWanted=r=>{for(const name of ['Gear','Attack','Use / inspect']){const b=r.other.find(x=>x.label===name||name==='Attack'&&x.label==='Fire');if(b)assert.ok(b.hit,name+' still hit-tested '+JSON.stringify(b));}assert.ok(r.other.some(x=>x.label==='Gear'&&x.hit));assert.ok(r.other.some(x=>(x.label==='Attack'||x.label==='Fire')&&x.hit));};
   safeWanted(report.wanted);await press('#gbTravelOpen');report.wantedOpen=await settled();assertTouchable(report.wantedOpen);safeWanted(report.wantedOpen);assert.ok(report.wantedOpen.buttons.every(b=>b.w>=43.5&&b.w<=44.5&&b.label),'pursuit picker has compact named touch targets');const w1=report.wanted.buttons[0],w2=report.wantedOpen.buttons.find(b=>b.id==='gbTravelOpen');assert.ok(w1.x+w1.w/2>=w2.x&&w1.x+w1.w/2<w2.x+w2.w&&w1.y+w1.h/2>=w2.y&&w1.y+w1.h/2<w2.y+w2.h,'active pursuit opener retains original touch point');await shot('wanted-open');
   await press('#gbTravelOpen');assert.equal((await rects()).buttons.length,1);
   // Open the original actual INFAMOUS gear wheel and close it without a selection.
   await p.getByRole('button',{name:'Gear',exact:true}).tap();await p.getByRole('dialog',{name:'Wanted gear'}).waitFor();await p.getByRole('dialog',{name:'Wanted gear'}).getByRole('button',{name:'Close',exact:true}).tap();await p.getByRole('dialog',{name:'Wanted gear'}).waitFor({state:'hidden'});
   report.wantedAfter=await settled();assertTouchable(report.wantedAfter);safeWanted(report.wantedAfter);await shot('wanted-after');
  }assert.deepEqual(report.errors,[]);
 }else{
  assert.ok(report.initial.buttons.some(b=>b.id==='gbSkate')&&report.initial.buttons.some(b=>b.id==='webBtn'));assert.ok(!report.initial.buttons.some(b=>b.id==='gbTravelOpen'));
  await p.keyboard.press('q');await p.waitForFunction(()=>window.__web.WEB.on);await p.keyboard.press('q');await p.waitForFunction(()=>!window.__web.WEB.on);
  await p.keyboard.press('b');await p.waitForFunction(()=>window.__skate.active);await p.keyboard.press('b');await p.waitForFunction(()=>!window.__skate.active);assert.deepEqual(report.errors,[]);
 }
 function returnBaseline(){assert.deepEqual(report.errors,[])}
 console.log('PASS',JSON.stringify(report));await ctx.close();
}finally{if(shots)writeFileSync(shots+'/'+view+'-'+(baseline?'base':'candidate')+'.json',JSON.stringify(report,null,2));await browser.close();}
