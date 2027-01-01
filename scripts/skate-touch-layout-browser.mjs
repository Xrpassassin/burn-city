import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const origin=new URL(process.argv[2]).origin, view=process.argv[3]||'small', baseline=process.env.SKATE_TOUCH_BASELINE==='1', shots=process.env.SKATE_TOUCH_SHOTS;
const sizes={small:{width:320,height:568},portrait:{width:390,height:844},landscape:{width:568,height:320},wide:{width:844,height:390},desktop:{width:960,height:640}};
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(sizes[view]&&shots&&process.env.DRY_RUN==='true');
mkdirSync(shots,{recursive:true});const mobile=view!=='desktop';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:sizes[view],hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
const apiMutations=[],errors=[],report={view,baseline,errors,apiMutations};
await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.pathname.startsWith('/api/')&&req.method()!=='GET'){apiMutations.push({method:req.method(),path:u.pathname});return r.abort();}if(u.origin!==origin)return r.abort();if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui']}});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});await ctx.routeWebSocket('**/*',ws=>ws.close());
await ctx.addInitScript(()=>{localStorage.setItem('bc_guide','1');localStorage.setItem('bcWeb','0');window.__skTouchEvents=[];for(const type of ['pointerdown','pointerup','click','keydown'])addEventListener(type,e=>{if(window.__skTouchEvents.length<100)window.__skTouchEvents.push({type,id:e.target?.closest('button')?.id||e.target?.id,code:e.code,trusted:e.isTrusted});},true);});
const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
const cdp=mobile?await ctx.newCDPSession(p):null;
const tap=async s=>{const l=p.locator(s);await l.waitFor({state:'visible',timeout:30000});if(mobile)await l.tap({timeout:12000});else await l.click({timeout:12000});};
const shot=n=>p.screenshot({path:shots+'/'+view+'-'+(baseline?'before':'after')+'-'+n+'.png',timeout:90000});
const read=()=>p.evaluate(()=>{
 const sel='#gbSkate,#webBtn,#jetBtn,#gbTravelOpen,#skGearBtn,#skFlip,#skHeel,#skGrab,#skGrind,#tJump,#tRun,#tUse,#joy,#bcMenuGear,#bcWalletChip,#minimap,#hud .hdr,#btns > button,#btns .seg button,#rChip,#cityChat';
 const controls=[...document.querySelectorAll(sel)].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);if(r.width<=1||r.height<=1||s.visibility==='hidden'||s.display==='none'||s.opacity==='0')return null;
 const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return{id:e.id||e.className,label:e.getAttribute('aria-label')||e.textContent.trim().slice(0,30),x:r.x,y:r.y,w:r.width,h:r.height,hit:!!hit&&e.contains(hit),hitId:hit?.closest('button')?.id||hit?.id||hit?.className?.baseVal||hit?.className||hit?.tagName,hitTrail:hit?[hit.tagName,hit.id,typeof hit.className==='string'?hit.className:'',hit.parentElement?.id]:null};}).filter(Boolean);
 const overlaps=[];for(const [i,a] of controls.entries())for(const b of controls.slice(i+1)){const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);if(w>1&&h>1)overlaps.push([a.id,b.id,w,h]);}
 return {viewport:[innerWidth,innerHeight],controls,overlaps,bodySkating:document.body.classList.contains('bc-skating'),active:window.__skate.active,gear:window.__skateGear.ui(),loadout:{...window.__skateGear.loadout},boardVisible:window.__skate.board?.visible,pose:window.__city.P.pos.toArray(),state:{air:window.__skate.state.air,base:window.__skate.state.base,total:window.__skate.state.total,combo:window.__skate.state.combo,flip:window.__skate.state.flip,grab:window.__skate.state.grab}};
});
const by=(r,id)=>r.controls.find(c=>c.id===id);
const mustHit=(r,id)=>{const b=by(r,id);assert.ok(b&&b.hit&&b.w>=43.5&&b.h>=43.5&&b.x>=-.5&&b.y>=-.5&&b.x+b.w<=r.viewport[0]+.5&&b.y+b.h<=r.viewport[1]+.5,'safe hit '+id+' '+JSON.stringify(b));};
const settle=async()=>{await p.waitForTimeout(700);let r=await read();if(!baseline&&mobile&&r.active){const ids=['skGearBtn','skFlip','skHeel','skGrab','skGrind','bcMenuGear','bcWalletChip'];for(let i=0;i<8&&(ids.some(id=>!by(r,id)?.hit)||r.overlaps.some(([a,b])=>ids.slice(0,5).includes(a)||ids.slice(0,5).includes(b)));i++){await p.waitForTimeout(400);r=await read();}}return r;};
try{
 await p.goto(origin+'/?mode=explore&pos=205,-614,0&q=low&noenv=1&noguide=1&live=0&noaegis=1&notrack=1&synccompile=1&skybox=0&space=0&spacetest=1&spacegame=0&gof=0&spacemmo=0',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__skate&&window.__skateGear&&document.querySelector('#loader.done')&&window.__city.P.onGround&&document.documentElement.classList.contains('hz')&&!document.documentElement.classList.contains('hz-pre'),null,{timeout:150000});
 if(mobile)await p.waitForFunction(()=>!!document.getElementById('bcWalletChip')?.getClientRects().length&&document.getElementById('bcWalletChip').getBoundingClientRect().height>2,null,{timeout:30000});
 report.initial=await settle();
 if(mobile){if(!await p.locator('#gbSkate').isVisible())await tap('#gbTravelOpen');await tap('#gbSkate');}else await p.keyboard.press('b');
 await p.waitForFunction(()=>window.__skate.active&&window.__skate.board.visible&&document.querySelector('#skGearBtn').getClientRects().length);
 report.skating=await settle();console.log('SKATING',JSON.stringify(report.skating));await shot('skate');
 if(!baseline){
  if(mobile){
   for(const id of ['gbSkate','skGearBtn','skFlip','skHeel','skGrab','skGrind','tJump','tRun','tUse','joy','bcMenuGear','minimap'])mustHit(report.skating,id);
   // Wallet is an existing compact 32px chip, not a new skating action; ensure it has no obstruction before testing other controls.
   assert.ok(by(report.skating,'bcWalletChip')?.hit,'wallet remains reachable '+JSON.stringify(by(report.skating,'bcWalletChip')));
   const skatingIds=new Set(['skGearBtn','skFlip','skHeel','skGrab','skGrind']);
   assert.deepEqual(report.skating.overlaps.filter(([a,b])=>skatingIds.has(a)||skatingIds.has(b)),[],'skate controls avoid every visible HUD control');
   // Each control receives trusted pointerdown and enters its genuine held styling. Release must clear it.
   for(const id of ['skFlip','skHeel','skGrab','skGrind']){
     const b=by(await read(),id),point={x:b.x+b.w/2,y:b.y+b.h/2,id:3};
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
     try{await p.waitForFunction(id=>document.getElementById(id).classList.contains('on'),id,{timeout:5000});}
     finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
     await p.waitForFunction(id=>!document.getElementById(id).classList.contains('on'),id,{timeout:5000});
   }
   // Pop a real ollie, then send a genuine flip input in the airborne state.
   const point=id=>{const b=by(report.skating,id);return{x:b.x+b.w/2,y:b.y+b.h/2,id:5};};
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point('tJump')]});
   try{await p.waitForFunction(()=>window.__skate.state.crouch>.15,null,{timeout:15000});}
   finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   await p.waitForFunction(()=>window.__skate.state.air,null,{timeout:15000});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point('skFlip')]});
   try{await p.waitForFunction(()=>window.__skate.state.flip?.kind==='kick'||window.__skate.state.combo.includes('Kickflip'),null,{timeout:10000});report.flip=await read();}
   finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   await p.waitForFunction(()=>!window.__skate.state.air&&window.__skate.state.bail<=0,null,{timeout:25000});
   await tap('#skGearBtn');
  }else await p.keyboard.press('g');
  await p.waitForFunction(()=>!!window.__skateGear.ui()&&document.querySelector('#skGear .sg-view').width>1);await shot('gear');
  const initial=report.skating.loadout.deck,selected=initial==='deck_ledger'?'deck_ember':'deck_ledger';
  await tap('#skGear [data-id='+selected+']');await tap('#skGear .sg-eq');report.equipped=await read();assert.equal(report.equipped.loadout.deck,selected);assert.equal(await p.evaluate(()=>window.__skate.board.children[0].userData.loadout.deck),selected);
  await tap('#skGear [data-id='+initial+']');await tap('#skGear .sg-eq');await tap('#skGear .sg-x');await p.waitForFunction(()=>!window.__skateGear.ui()&&window.__skate.active);
  if(mobile){
   await p.waitForFunction(()=>!document.querySelector('#bcMenuGear').classList.contains('gm-tucked'));
   await tap('#bcMenuGear');await p.locator('#bcGameMenu.on').waitFor();await tap('#bcGameMenu .gm-x');await p.locator('#bcGameMenu.on').waitFor({state:'hidden'});await p.waitForFunction(()=>window.__skate.active);
  }
  const before=(await read()).pose;
  if(mobile){const r=by(await read(),'joy'),pt={x:r.x+r.w/2,y:r.y+r.h/2,id:9};await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,y:pt.y-42}]});try{await p.waitForFunction(a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>.25,before,{timeout:20000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
  else{await p.keyboard.down('w');try{await p.waitForFunction(a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>.25,before,{timeout:20000});}finally{await p.keyboard.up('w');}}
  report.moved=await read();assert.equal(report.moved.loadout.deck,initial);await shot('moved');
 }
 if(mobile)await tap('#gbSkate');else await p.keyboard.press('b');
 await p.waitForFunction(()=>!window.__skate.active&&!window.__skate.board.visible&&getComputedStyle(document.getElementById('skBtns')).display==='none'&&getComputedStyle(document.getElementById('skGearBtn')).display==='none');report.off=await settle();await shot('off');
 if(!baseline){assert.equal(report.skating.bodySkating,true);assert.equal(report.off.bodySkating,false);if(mobile){const before=by(report.initial,'bcWalletChip'),after=by(report.off,'bcWalletChip');assert.ok(before&&after&&Math.abs(before.x-after.x)<1&&Math.abs(before.y-after.y)<1,'wallet rest-position restored');}}
 report.events=await p.evaluate(()=>window.__skTouchEvents);if(!baseline&&mobile){for(const id of ['skFlip','skHeel','skGrab','skGrind'])assert.ok(report.events.some(e=>e.trusted&&e.id===id&&e.type==='pointerdown'),'trusted '+id);}
 assert.deepEqual(errors,[]);assert.deepEqual(apiMutations,[]);console.log('PASS',view,baseline?'baseline':'candidate');
}catch(e){report.failure=e.message;throw e;}finally{writeFileSync(shots+'/'+view+'-'+(baseline?'before':'after')+'.json',JSON.stringify(report,null,2));await ctx.close();await browser.close();}
