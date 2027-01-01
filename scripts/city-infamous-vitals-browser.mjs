// Actual independent pursuit readout: no synthetic Wanted event, time jump, or
// fixture mutation. Only the local renderer's existing authoritative progress bars.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8397').origin;
const baseline=process.env.VITAL_BASELINE==='1',shots=process.env.VITAL_SHOTS;
const profile=process.env.VITAL_VIEW;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[320,568,true],[568,320,true]].filter(([w,h])=>!profile||profile===w+'x'+h)){
  const name=width+'x'+height, context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:.65,serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  const page=await context.newPage(),errors=[],events=[],kits=[];let self=null;
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.text().startsWith('Awaiting actual HUD paint:'))console.log(name,msg.text());});
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
   try{const m=JSON.parse(payload);if(m.t==='w')self=m.id;
    if(m.t==='wanted'&&m.id===self)events.push(m);
    if(m.t==='wanted-kit')kits.push(m);
   }catch{}
  }));
  const press=locator=>touch?locator.tap():locator.click();
  const active=()=>page.evaluate(()=>window.__cityWanted?.active===true);
  const sample=(requireHit=false)=>{
   const panel=document.querySelector('.bc-wanted-panel'),gauges=panel.querySelector('.bc-wanted-gauges');
   const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
   const visible=e=>e&&!e.closest('[hidden]')&&getComputedStyle(e).visibility==='visible'&&e.getClientRects().length>0;
   const intersects=(a,b)=>a.x<b.right-.5&&b.x<a.right-.5&&a.y<b.bottom-.5&&b.y<a.bottom-.5;
   const vitals=[...gauges.querySelectorAll('progress')].filter(visible).map(e=>{
    const label=e.previousElementSibling,number=label?.querySelector('.bc-wanted-vital-value');
    const range=new Range();if(label.firstChild?.nodeType===Node.TEXT_NODE)range.selectNode(label.firstChild);else range.selectNodeContents(label);
    const r=range.getBoundingClientRect(),labelBox=box(label),numBox=number&&visible(number)?box(number):null;
    return {name:e.getAttribute('aria-label'),actual:e.value,max:e.max,label:label.textContent.trim(),caption:label.firstChild?.textContent?.trim(),number:numBox?number.textContent:null,
      accessible:number?.getAttribute('aria-hidden')??null,labelBox,numBox,
      numberFits:!numBox||(numBox.x>=labelBox.x-.5&&numBox.right<=labelBox.right+.5&&numBox.y>=labelBox.y-.5&&numBox.bottom<=labelBox.bottom+.5&&r.right<=numBox.x+.5),
      bar:box(e)};
   });
   const controls=[...panel.querySelectorAll('button'),...document.querySelectorAll('#joy,#tUse,#tJump,#tRun,#bcMenuGear,#gearBtn,#prompt')].filter(e=>visible(e)&&getComputedStyle(e).pointerEvents!=='none');
   const problems=[];for(const e of controls){
    const r=box(e);if(r.w<2||r.h<2)continue;
    const hit=document.elementFromPoint(r.x+r.w/2,r.y+r.h/2);
    if(!e.contains(hit))problems.push((e.id||e.getAttribute('aria-label')||e.textContent.trim())+' center blocked');
    if(vitals.some(v=>intersects(r,v.labelBox)||intersects(r,v.bar)))problems.push((e.id||e.textContent.trim())+' overlaps vitals');
   }
   const p=box(panel),center={x:innerWidth/2-12,y:innerHeight/2-12,right:innerWidth/2+12,bottom:innerHeight/2+12};
   const hudButtons=[...panel.querySelectorAll('button')].filter(visible).map(e=>({name:e.getAttribute('aria-label')||e.textContent.trim(),...box(e)}));
   const textFits=[...panel.querySelectorAll('.bc-infamous-title,.bc-wanted-status,.bc-wanted-ammo')].filter(visible).every(e=>{const a=e.getBoundingClientRect(),r=new Range();r.selectNodeContents(e);return [...r.getClientRects()].filter(b=>b.width>0).every(b=>b.left>=a.left-.5&&b.right<=a.right+.5&&b.top>=p.y-2&&b.bottom<=p.bottom+2);});
   const scope=document.querySelector('#infamousScope'),reticle=scope&&!scope.hidden?{x:innerWidth/2,y:innerHeight/2,above:+getComputedStyle(panel).zIndex>+getComputedStyle(scope).zIndex}:null;
   const kit=window.__cityWanted.gearState().gear;
   if(requireHit){
    // A wanted-kit receipt can precede the next HUD paint. Return the exact
    // sampled frame, not a later evaluate that may straddle another receipt.
    if(!(vitals[1]?.actual<50&&kit?.armor<50))return false;
    if(requireHit===true&&vitals[2]?.actual!==kit.armor){
     console.log('Awaiting actual HUD paint: armor bar '+vitals[2]?.actual+' / kit '+kit.armor);
     return false;
    }
   }
   return {active:panel.dataset.active,roam:panel.dataset.roam,panel:p,centerClear:!intersects(p,center)&&hudButtons.every(b=>!intersects(b,center)),hudButtons,textFits,reticle,vitals,problems,controls:controls.map(e=>e.id||e.getAttribute('aria-label')||e.textContent.trim()),
    kit,status:panel.querySelector('.bc-wanted-status').textContent,draws:window.__city.R.info.render.calls};
  };
  const inspect=()=>page.evaluate(sample);
  function verify(state){
   assert.equal(state.active,'true');assert.equal(state.roam,'true');assert.ok(state.draws>0);assert.equal(state.vitals.length,3);assert.ok(state.kit&&Number.isFinite(state.kit.armor));
   assert.deepEqual(state.vitals.map(v=>v.name),['Health','Shield','Body armor']);
   assert.deepEqual(state.problems,[],name+' unobstructed targets '+JSON.stringify(state));
   assert.ok(state.vitals.every(v=>v.bar.w>0&&v.bar.h>0&&v.labelBox.w>0&&v.numberFits),'all actual labels and bars fit '+JSON.stringify(state));
   for(const v of state.vitals){
    if(baseline)assert.equal(v.number,null,'baseline has no numeric labels');
    else if(v.caption==='Armor off')assert.equal(v.number,null);
    else {assert.equal(v.number,String(Math.round(v.actual*10)/10));assert.equal(v.accessible,'true');}
   }
   if(baseline){assert.equal(state.vitals[2].caption,'Armor off','reproduce old stale visual caption');assert.equal(state.vitals[2].actual,0,'reproduce old wrong armor bar');}
   else {assert.equal(state.vitals[2].caption,state.kit.armorWorn?'Armor':'Armor off');assert.equal(state.vitals[2].actual,state.kit.armorWorn?state.kit.armor:0);}
   assert.ok(state.controls.includes('Gear')&&state.controls.includes('Stand down'));
   if(!baseline){
    assert.ok(state.centerClear&&state.textFits,name+' actual center and text remain unobstructed '+JSON.stringify(state));
    if(touch)assert.ok(state.hudButtons.every(b=>b.w>=44&&b.h>=44),'all original touch targets remain 44px');
   }
   if(touch)assert.ok(state.controls.includes('joy')&&state.controls.includes('tUse'));
  }
  try{
   await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'3,56,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
   assert.equal(await active(),false);
   assert.ok(await page.getByRole('progressbar',{name:'Health'}).isHidden(),'passive cannot show active gauges');
   await press(page.getByRole('button',{name:'Speak to Marshal Vale'}));
   await press(page.getByRole('button',{name:'Defy the marshal · opt into PvP'}));
   await page.getByRole('progressbar',{name:'Body armor'}).waitFor();
   await page.waitForFunction(()=>window.__cityWanted.gearState().gear?.armorWorn===true);
   const warm=await inspect();verify(warm);
   if(shots)await page.screenshot({path:shots+'/'+name+'-initial.png'});
   // Equip an existing practice sidearm through the actual gear panel, no shot.
   await press(page.getByRole('button',{name:'Gear',exact:true}));
   await press(page.getByRole('button',{name:'Pulse sidearm',exact:true}));
   await page.getByRole('button',{name:'Fire',exact:true}).waitFor();
   // A real server pulse and subsequent rendered progress values must agree.
   const hit=await page.waitForFunction(sample,baseline?"baseline":true,{timeout:30000}).then(h=>h.jsonValue());verify(hit);
   assert.ok(hit.controls.includes('Fire'),'real Fire target visible');
   assert.equal(hit.kit.armorWorn,true);
   const shield=hit.vitals[1].actual,armor=hit.kit.armor;
   assert.ok(shield<50&&armor<50);
   const close=(a,b)=>Math.abs(a-b)<.051;
   const pulse=events.find(e=>e.active&&e.why==='pulse'&&close(e.shield,shield)&&close(e.health,hit.vitals[0].actual)&&close(e.armor,armor));
   assert.ok(pulse,'displayed values have genuine matching authority receipt '+JSON.stringify({hit,events}));
   assert.ok(kits.some(k=>k.armorWorn===true&&close(k.armor,armor)));
   if(shots)await page.screenshot({path:shots+'/'+name+'-pulse.png'});
   if(!baseline){
    // Native Aim toggles the real crosshair at z=7; the foreground field HUD
    // must not lie over it. No firing or altered world/authority state.
    await press(page.getByRole('button',{name:'Aim',exact:true}));
    await page.waitForFunction(()=>window.__cityWanted.combat.manualAds&&!document.querySelector('#infamousScope')?.hidden);
    const aiming=await inspect();verify(aiming);
    assert.ok(aiming.reticle?.above&&aiming.centerClear,'reticle center remains clear below the actual HUD');
    if(shots)await page.screenshot({path:shots+'/'+name+'-aimed.png'});
    console.log('Actual aim reticle',name,JSON.stringify({panel:aiming.panel,reticle:aiming.reticle,centerClear:aiming.centerClear}));
    await press(page.getByRole('button',{name:'Aim',exact:true}));
    await page.waitForFunction(()=>!window.__cityWanted.combat.manualAds);
   }
   if(!baseline){
    await press(page.getByRole('button',{name:'Gear',exact:true}));
    await press(page.getByRole('button',{name:'Stow body armor',exact:true}));
    await page.waitForFunction(()=>window.__cityWanted.gearState().gear?.armorWorn===false&&document.querySelector('.bc-wanted-armor-label')?.firstChild.nodeValue==='Armor off',null,{timeout:10000});
    const stowed=await inspect();verify(stowed);assert.equal(stowed.vitals[2].actual,0);assert.equal(stowed.vitals[2].number,null);assert.ok(kits.some(k=>k.event==='armor-stowed'&&k.armorWorn===false));
    await press(page.getByRole('button',{name:'Gear',exact:true}));
    await press(page.getByRole('button',{name:'Wear body armor',exact:true}));
    await page.waitForFunction(()=>window.__cityWanted.gearState().gear?.armorWorn===true&&document.querySelector('.bc-wanted-armor-label')?.firstChild.nodeValue==='Armor',null,{timeout:10000});
    const worn=await inspect();verify(worn);assert.ok(worn.vitals[2].actual>0);assert.ok(kits.some(k=>k.event==='armor-worn'&&k.armorWorn===true));
   }
   const before=await page.evaluate(()=>window.__city.P.pos.toArray());
   await press(page.getByRole('button',{name:'Stand down',exact:true}));
   await page.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:15000});
   assert.ok(events.some(e=>!e.active&&e.why==='leave'),'real explicit stand-down');
   assert.ok(await page.getByRole('progressbar',{name:'Health'}).isHidden(),'passive no active vitality readout');
   assert.ok(await page.getByRole('progressbar',{name:'Shield'}).isHidden());
   const after=await page.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(before[0]-after[0],before[2]-after[2])<.25);
   assert.deepEqual(errors,[]);
   console.log(name,baseline?'baseline':'candidate',JSON.stringify({initial:warm.vitals,hit:hit.vitals,pulse:{health:pulse.health,shield:pulse.shield,armor:pulse.armor},kit:hit.kit,controls:hit.controls,draws:hit.draws,activeAfter:await active()}));
  }finally{await context.close();}
 }
}finally{await browser.close();}
