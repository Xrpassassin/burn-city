// Native city entry and real gear selection, no simulated equip or server action.
import A from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {assertHeldSettingsGear,observeGearPlacementTicks} from './city-settings-gear-hold.mjs';
import {INFAMOUS_VEHICLES} from '../client/js/infamous-vehicle-catalog.mjs';
const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const shots=process.env.SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true],[568,320,true]]){
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  try{
   await context.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
   await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   const page=await context.newPage(),errors=[],ops=[];
   if(touch&&height===320)await page.addInitScript(observeGearPlacementTicks);
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    window.__gearEntryTrace=[];
    window.__gearEntryState=()=>{
     const g=document.getElementById('bcMenuGear'),r=g?.getBoundingClientRect(),menu=window.__bcMenu,l=document.getElementById('loader');
     return {ready:!!window.__ready,loader:l&&getComputedStyle(l).visibility,gear:r&&{x:r.x,y:r.y,w:r.width,h:r.height,spot:g.dataset.spot,hidden:g.hidden,tucked:g.classList.contains('gm-tucked'),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.id},open:menu?.isOpen?.(),body:document.body?.classList.contains('gm-open')};
    };
    for(const type of ['pointerdown','pointerup','pointercancel','click','touchstart','touchend','touchcancel'])addEventListener(type,e=>{
     if(window.__gearEntryTrace.length>=32)return;
     window.__gearEntryTrace.push({type,at:performance.now(),trusted:e.isTrusted,target:e.target?.closest?.('button')?.id||e.target?.id||e.target?.tagName,...window.__gearEntryState()});
    },{capture:true,passive:true});
   });
   page.on('websocket',ws=>ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')ops.push(m.op);}catch{}}));
   const query=new URLSearchParams({q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',mode:'explore',city:'xrpl',pos:'104,5,0',citysrv:base});
   await page.goto(base+'/?'+query,{waitUntil:'domcontentloaded'});
   const press=l=>touch?l.tap():l.click();
   let beforeEntry,entry;
   try{
    // The city can report onGround while its loader still paints. The
    // floating Settings gear picks a new edge location every 400ms and
    // transitions for 150ms; don't tap during startup relocation.
    entry=await page.waitForFunction(()=>{
     const state=window.__gearEntryState(),gear=document.getElementById('bcMenuGear');
     if(!state.ready||state.loader!=='hidden'||!window.__cityWanted?.citywide||!window.__city?.P?.onGround)return false;
     const button=gear&&!gear.hidden&&!gear.classList.contains('gm-tucked')?gear:document.getElementById('bcMoveGamesOpen');
     const r=button?.getBoundingClientRect();
     if(!r||r.width<44||r.height<44||!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||
       button.getAnimations().some(a=>a.playState==='running')){window.__gearEntryStable=null;return false;}
     const key=[button.id,r.x,r.y,r.width,r.height,gear?.dataset.spot].join(),now=performance.now(),old=window.__gearEntryStable;
     if(!old||old.key!==key){window.__gearEntryStable={key,at:now};return false;}
     // Require observed stable hit area across a complete placement cycle.
     if(now-old.at<400)return false;
     return button.id;
    },null,{timeout:90000}).then(h=>h.jsonValue());
    if(touch&&height===320){
     A.equal(entry,'bcMenuGear','short landscape gear must be available for actual hold regression');
     await assertHeldSettingsGear(page,context);
     // The original entry/gear action checks still require their own one
     // trusted tap after this independent press/cancel regression.
     await page.evaluate(()=>{window.__gearEntryTrace.length=0;window.__gearEntryStable=null});
     entry=await page.waitForFunction(()=>{const g=document.getElementById('bcMenuGear'),r=g?.getBoundingClientRect();if(!g||g.hidden||g.classList.contains('gm-tucked')||!r||r.width<44||!g.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||g.getAnimations().some(a=>a.playState==='running'))return false;const key=[r.x,r.y,r.width,r.height].join(),now=performance.now(),old=window.__gearEntryStable;if(!old||old.key!==key){window.__gearEntryStable={key,at:now};return false}return now-old.at>=400?g.id:false},null,{timeout:30000}).then(h=>h.jsonValue());
    }
    beforeEntry=await page.evaluate(()=>window.__gearEntryState());
    if(entry==='bcMenuGear'){
     await press(page.getByRole('button',{name:'Settings',exact:true}));
     await page.waitForFunction(()=>window.__bcMenu?.isOpen()&&document.body.classList.contains('gm-open')&&document.getElementById('bcGameMenu')?.classList.contains('vis'));
     const tab=page.getByRole('tab',{name:'Destinations',exact:true});
     await press(tab);
     await page.waitForFunction(()=>window.__bcMenu?.tab()==='destinations'&&document.getElementById('gmTab-destinations')?.getAttribute('aria-selected')==='true');
    }else{
     A.equal(entry,'bcMoveGamesOpen');
     await press(page.getByRole('button',{name:'Movement and games',exact:true}));
     await page.waitForFunction(()=>document.getElementById('bcMoveGamesOpen')?.getAttribute('aria-expanded')==='true');
    }
    const trace=await page.evaluate(()=>window.__gearEntryTrace);
    A.equal(trace.filter(e=>e.target===entry&&e.type==='click'&&e.trusted).length,1,'one actual trusted entry click');
    if(entry==='bcMenuGear')A.equal(trace.filter(e=>e.target==='gmTab-destinations'&&e.type==='click'&&e.trusted).length,1,'one actual trusted Destinations click');
   }catch(e){console.error('GEAR_ENTRY_DIAGNOSTIC',JSON.stringify({width,height,touch,entry,before:beforeEntry,...await page.evaluate(()=>({state:window.__gearEntryState(),events:window.__gearEntryTrace}))}));throw e;}
   console.log('gear entry',JSON.stringify({width,height,touch,entry,before:beforeEntry,...await page.evaluate(()=>({state:window.__gearEntryState(),events:window.__gearEntryTrace}))}));
   await press(page.locator('[data-city-action="infamous"]'));
   await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
   await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
   await page.waitForFunction(()=>window.__cityWanted.active&&document.querySelector('.bc-wanted-status')?.textContent==='Wanted · patrol pursuing',null,{timeout:20000});
   const opener=page.getByRole('button',{name:'Gear',exact:true});
   const picker=page.getByRole('dialog',{name:'Wanted gear'});
   const open=async()=>{
    if(touch)await press(opener);
    else{await page.keyboard.down('g');await picker.waitFor();await page.keyboard.up('g');}
    await picker.waitFor();
    await picker.getByRole('button',{name:'Pulse sidearm',exact:true}).waitFor();
   };
   await open();
   if(shots)await page.screenshot({path:shots+'/after-'+width+'x'+height+'.png'});
   // Circle is real DOM geometry, not a rectangular menu painted on a screen.
   const measure=()=>picker.evaluate(d=>{
    const ring=d.querySelector('.bc-gear-ring'),r=ring.getBoundingClientRect(),bounds=d.getBoundingClientRect();
    const buttons=[...d.querySelectorAll('button')].filter(b=>!b.closest('[hidden]'));
    const problems=[];
    if(Math.abs(r.width-r.height)>1)problems.push('ring is not circular');
    if(d.scrollHeight>d.clientHeight+2)problems.push('wheel scrolls vertically');
    if(getComputedStyle(d).backgroundColor!=='rgba(0, 0, 0, 0)')problems.push('opaque rectangular dialog');
    const backdrop=getComputedStyle(d,'::backdrop').backgroundColor;
    if(!backdrop.startsWith('rgba(')||parseFloat(backdrop.split(',').at(-1))>.25)problems.push('world dimmed too much '+backdrop);
    const sectors=d.querySelectorAll('.bc-gear-sector').length,slots=d.querySelectorAll('.bc-gear-weapon-slot').length;
    if(sectors!==slots||slots<2)problems.push('wrong circular sectors');
    for(const b of buttons){
     const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     if(r.width<44||r.height<44)problems.push('small '+b.getAttribute('aria-label'));
     if(r.left<bounds.left-.5||r.right>bounds.right+.5||r.top<bounds.top-.5||r.bottom>bounds.bottom+.5)problems.push('clipped '+b.getAttribute('aria-label'));
     if(!b.disabled&&t!==b&&!b.contains(t))problems.push('covered '+b.getAttribute('aria-label'));
    }
    for(const [i,a] of buttons.entries())for(const b of buttons.slice(i+1)){
     const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
     if(x.left<y.right-.5&&y.left<x.right-.5&&x.top<y.bottom-.5&&y.top<x.bottom-.5)
       problems.push('overlap '+a.textContent+' / '+b.textContent);
    }
    const canvas=[...document.querySelectorAll('canvas')].some(c=>{const r=c.getBoundingClientRect();return r.width>100&&r.height>100&&getComputedStyle(c).visibility==='visible';});
    if(!canvas)problems.push('live city not visible');
    return {problems,backdrop,ring:[r.width,r.height],sectors,slots,buttons:buttons.map(b=>b.getAttribute('aria-label')||b.textContent),center:d.querySelector('.bc-gear-center-name')?.textContent};
   });
   const initial=await measure();
   A.deepEqual(initial.problems,[],JSON.stringify(initial));
   A.ok(!initial.buttons.some(s=>s.startsWith('Spawn vehicle:')),'vehicle preview is not an incidental weapon choice');
   A.ok(initial.buttons.includes('Weapons')&&initial.buttons.includes('Vehicles'),'explicit gear tabs');
   A.ok(initial.buttons.some(s=>s.includes('body armor')),'armor action included on outer arc');
   A.ok(initial.buttons.some(s=>s.startsWith('Ammo pack')),'ammo action included on outer arc');
   const center=()=>picker.locator('.bc-gear-center-name').textContent();
   const info=()=>picker.locator('.bc-gear-center-detail').textContent();
   const chosen=name=>picker.getByRole('button',{name,exact:true}).getAttribute('aria-pressed');
   const waitCenter=name=>picker.locator('.bc-gear-center-name').filter({hasText:name}).waitFor();
   const state=()=>page.evaluate(()=>window.__cityWanted.gearState());
   const weaponsTab=picker.getByRole('tab',{name:'Weapons',exact:true});
   const vehiclesTab=picker.getByRole('tab',{name:'Vehicles',exact:true});
   const selectedModel=INFAMOUS_VEHICLES[2];
   async function vehiclesCheck(doPreview){
    const before=await state(),count=ops.length;
    A.equal(await weaponsTab.getAttribute('aria-selected'),'true','opening Gear always starts on Weapons');
    if(!touch){
     await weaponsTab.focus();await page.keyboard.press('ArrowRight');
    }else await press(vehiclesTab);
    A.equal(await vehiclesTab.getAttribute('aria-selected'),'true','actual separate Vehicles tab selected');
    const layout=await measure();A.deepEqual(layout.problems,[],JSON.stringify(layout));
    A.equal(layout.slots,INFAMOUS_VEHICLES.length,'all existing local preview catalog choices');
    for(const spec of INFAMOUS_VEHICLES)A.ok(layout.buttons.includes(spec.label),'vehicle catalog option '+spec.sku);
    const target=picker.getByRole('button',{name:selectedModel.label,exact:true});
    if(!touch){await target.focus();await page.keyboard.press('Enter');}
    else await press(target);
    await waitCenter(selectedModel.label);
    if(shots)await page.screenshot({path:shots+'/vehicles-'+width+'x'+height+'.png'});
    A.equal(await target.getAttribute('aria-pressed'),'true');
    A.match(await info(),/local preview/);
    A.equal((await state()).selectedVehicle,selectedModel.sku);
    A.equal((await state()).spawned,before.spawned,'tab/model selection does not spawn anything');
    A.equal((await state()).equipped,before.equipped,'vehicle selection does not equip a weapon');
    A.equal(ops.length,count,'tab and model choices send no Wanted action');
    if(!touch){
      await picker.getByRole('button',{name:INFAMOUS_VEHICLES[1].label,exact:true}).hover();
      A.equal(await center(),selectedModel.label,'hover cannot retarget explicit Preview');
    }
    await press(weaponsTab);A.equal(await weaponsTab.getAttribute('aria-selected'),'true');
    A.equal((await state()).selectedVehicle,selectedModel.sku,'vehicle choice survives tab changes');
    await press(vehiclesTab);await waitCenter(selectedModel.label);
    A.equal((await state()).spawned,before.spawned,'switching back never spawns');
    if(doPreview){
      await press(picker.getByRole('button',{name:'Preview selected vehicle: '+selectedModel.label,exact:true}));
      await picker.waitFor({state:'hidden'});
      await page.waitForFunction(sku=>window.__cityWanted.gearState().spawned===sku&&!window.__cityWanted.gearState().previewPending&&
        !!window.__city.S.getObjectByName('infamous-vehicle-'+sku),selectedModel.sku,{timeout:30000});
      await open();A.equal(await weaponsTab.getAttribute('aria-selected'),'true');
      await press(vehiclesTab);await waitCenter(selectedModel.label);
      const withVehicle=await measure();A.deepEqual(withVehicle.problems,[],JSON.stringify(withVehicle));
      A.ok(withVehicle.buttons.includes('Remove preview vehicle'),'explicit Remove remains available');
      await press(picker.getByRole('button',{name:'Remove preview vehicle',exact:true}));
      await picker.waitFor({state:'hidden'});
      A.equal((await state()).spawned,null,'explicit removal only');
      A.equal(await page.evaluate(sku=>!!window.__city.S.getObjectByName('infamous-vehicle-'+sku),selectedModel.sku),false);
      await open();
    }else await press(weaponsTab);
    A.equal(await weaponsTab.getAttribute('aria-selected'),'true');
    A.equal((await state()).equipped,before.equipped,'weapon choice remains unchanged');
   }
   if(!touch){
    // Existing desktop G hold and arrow/Enter mapping still select the actual gear.
    const labels=await picker.locator('.bc-gear-weapon-slot').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')));
    for(let i=0;i<labels.length;i++){
     const label=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'));
     if(label==='Pulse sidearm')break;
     await page.keyboard.press('ArrowRight');
    }
    await waitCenter('Pulse sidearm');
    A.match(await info(),/6 \/ 12 charges/,'live server kit displayed in highlighted center');
    await page.keyboard.press('Enter');await picker.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Fire',exact:true}).waitFor();
    await open();A.equal(await chosen('Pulse sidearm'),'true');
    await picker.getByRole('button',{name:'Frag grenade',exact:true}).hover();await waitCenter('Frag grenade');
    A.match(await info(),/2 left/,'grenade count from actual kit');
    await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
    await open();A.equal(await chosen('Pulse sidearm'),'true','Escape is a neutral cancel');
    // Existing kit action remains a real server resupply, rather than a false UI button.
    await press(picker.getByRole('button',{name:/^Ammo pack/}));
    await picker.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.bc-wanted-ammo')?.textContent.includes('6 / 24'),null,{timeout:15000});
    await open();await waitCenter('Pulse sidearm');A.match(await info(),/6 \/ 24 charges/,'center updates from real resupply');
    await vehiclesCheck(true);
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
   }else{
    await press(picker.getByRole('button',{name:'Empty hands',exact:true}));await picker.waitFor({state:'hidden'});
    const drag=async(cancel='')=>{
     const r=await opener.boundingBox(),pt={x:r.x+r.width/2,y:r.y+r.height/2,id:7};
     const cdp=await context.newCDPSession(page);
     try{
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
      await picker.waitFor();
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,y:pt.y-56}]});
      await picker.getByRole('button',{name:'Practice baton',exact:true}).and(picker.locator('[data-drag-target]')).waitFor();
      await waitCenter('Practice baton');A.match(await info(),/Melee/);
      if(cancel==='aux'){
       const a=await picker.getByRole('button',{name:/^Ammo pack/}).boundingBox();
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,x:a.x+a.width/2,y:a.y+a.height/2}]});
      }
      if(cancel==='outside'){
       const far=[{x:pt.x+185,y:pt.y},{x:pt.x-185,y:pt.y},{x:pt.x,y:pt.y+185},{x:pt.x,y:pt.y-185}]
         .find(p=>p.x>0&&p.x<width&&p.y>0&&p.y<height);
       A.ok(far,'outside drag point in actual viewport');
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,...far}]});
       await waitCenter('Release to cancel');
      }else if(cancel){
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[pt]});await waitCenter('Release to cancel');
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await picker.waitFor({state:'hidden'});
     }finally{await cdp.detach();}
    };
    await drag();await open();A.equal(await chosen('Practice baton'),'true','actual native up drag equips baton');
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
    // Real drag across an auxiliary action then back to neutral never consumes
    // the kit, and releasing outside the virtual radius also cancels.
    const originalPacks=await page.evaluate(()=>window.__cityWanted.gearState().gear.packs);
    const actionCount=ops.filter(op=>op==='gear-resupply'||op==='gear-armor-toggle').length;
    await drag('aux');await open();A.equal(await chosen('Practice baton'),'true','neutral release keeps selection');
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
    await drag('outside');await open();A.equal(await chosen('Practice baton'),'true','outside release keeps selection');
    const amp=await picker.getByRole('button',{name:/^Ammo pack/}).boundingBox();
    const target=await picker.getByRole('button',{name:'Pulse sidearm',exact:true}).boundingBox();
    const cdp=await context.newCDPSession(page);
    try{
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:amp.x+amp.width/2,y:amp.y+amp.height/2,id:8}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:target.x+target.width/2,y:target.y+target.height/2,id:8}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }finally{await cdp.detach();}
    A.ok(await picker.isVisible(),'dragging off a tap-only kit action does not activate or close');
    A.equal(await page.evaluate(()=>window.__cityWanted.gearState().gear.packs),originalPacks,'no ammo pack consumed by either gesture');
    A.equal(ops.filter(op=>op==='gear-resupply'||op==='gear-armor-toggle').length,actionCount,'no auxiliary action on drag');
    A.equal(await chosen('Practice baton'),'true');
    await press(picker.getByRole('button',{name:'Pulse sidearm',exact:true}));await picker.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Fire',exact:true}).waitFor();
    await open();await waitCenter('Pulse sidearm');A.match(await info(),/6 \/ 12 charges/);
    await vehiclesCheck(width===568);
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
   }
   A.ok(await page.evaluate(()=>window.__cityWanted.active),'closing wheel does not stand down');
   let cancelledPreview=false;
   if(width===568){
    // Use a real, not-yet-loaded local GLB and hold its network response until
    // an actual stand down is confirmed. No late detached model may appear.
    const delayed=INFAMOUS_VEHICLES[3];
    let requestSeen,releaseAsset;
    const requested=new Promise(resolve=>{requestSeen=resolve;});
    const gate=new Promise(resolve=>{releaseAsset=resolve;});
    const matchesAsset=url=>url.endsWith('/'+delayed.model.file);
    await page.route('**/'+delayed.model.file,async r=>{requestSeen();await gate;await r.continue();});
    try{
     await open();await press(vehiclesTab);
     await press(picker.getByRole('button',{name:delayed.label,exact:true}));
     A.equal((await state()).spawned,null);
     await press(picker.getByRole('button',{name:'Preview selected vehicle: '+delayed.label,exact:true}));
     await picker.waitFor({state:'hidden'});
     let timeout;
     try{await Promise.race([requested,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('preview GLB not requested')),15000);})]);}
     finally{clearTimeout(timeout);}
     A.equal((await state()).previewPending,true,'actual selected preview loading');
     A.equal((await state()).spawned,null,'detached until asset ready');
     await press(page.getByRole('button',{name:'Stand down',exact:true}));
     await page.waitForFunction(()=>!window.__cityWanted.active&&!window.__cityWanted.gearState().previewPending,null,{timeout:15000});
     const response=page.waitForEvent('requestfinished',{predicate:r=>matchesAsset(r.url()),timeout:30000});
     releaseAsset();await response;
     await page.waitForFunction(()=>!window.__cityWanted.active&&window.__cityWanted.gearState().spawned===null);
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     await page.waitForTimeout(1200);
     A.equal(await page.evaluate(sku=>!!window.__city.S.getObjectByName('infamous-vehicle-'+sku),delayed.sku),false,'late preview never enters passive city');
     cancelledPreview=true;
    }finally{releaseAsset();}
   }
   A.ok(!errors.length,errors.join('\n'));
   console.log(JSON.stringify({width,height,touch,initial,closedWhileActive:true,cancelledPreview}));
  }finally{await context.close();}
 }
}finally{await browser.close();}
