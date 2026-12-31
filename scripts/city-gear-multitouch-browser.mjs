// Actual city movement joystick plus concurrent gear contact. No injected
// movement, loadout, room state or server responses.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]).origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const baseline=process.env.GEAR_BASELINE==='1',mobile=process.env.GEAR_VIEW!=='desktop',landscape=process.env.GEAR_VIEW==='landscape',shots=process.env.GEAR_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const ctx=await browser.newContext({viewport:landscape?{width:844,height:390}:mobile?{width:390,height:844}:{width:960,height:640},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
 await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const page=await ctx.newPage(),errors=[],wire=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
  ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')wire.push(m);}catch{}});
 });
 await page.addInitScript(()=>{
  window.__gearContacts=[];
  for(const type of ['pointerdown','pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
   if(e.target.closest?.('.bc-wanted-gear,#joy'))window.__gearContacts.push({type,id:e.pointerId,trusted:e.isTrusted,primary:e.isPrimary,target:e.target.closest('.bc-wanted-gear,#joy')?.id||'gear'});
  },true);
 });
 const query=new URLSearchParams({q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',mode:'explore',city:'xrpl',pos:'104,5,0',citysrv:origin});
 await page.goto(origin+'/?'+query,{waitUntil:'domcontentloaded'});
 const press=l=>mobile?l.tap():l.click();
 const entry=await page.waitForFunction(()=>{
  const g=document.getElementById('bcMenuGear'),menu=window.__bcMenu,l=document.getElementById('loader');
  if(!window.__ready||!l||getComputedStyle(l).visibility!=='hidden'||!window.__cityWanted?.citywide||!window.__city?.P?.onGround)return false;
  const b=g&&!g.hidden&&!g.classList.contains('gm-tucked')?g:document.getElementById('bcMoveGamesOpen'),r=b?.getBoundingClientRect();
  if(!r||r.width<44||r.height<44||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||b.getAnimations().some(a=>a.playState==='running')){window.__multigearStable=null;return false;}
  const key=[b.id,r.x,r.y,r.width,r.height].join(),now=performance.now(),old=window.__multigearStable;
  if(!old||old.key!==key){window.__multigearStable={key,at:now};return false;}
  return now-old.at>=400?b.id:false;
 },null,{timeout:90000}).then(h=>h.jsonValue());
 if(entry==='bcMenuGear'){await press(page.getByRole('button',{name:'Settings',exact:true}));await press(page.getByRole('tab',{name:'Destinations',exact:true}));}
 else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
 await press(page.locator('[data-city-action="infamous"]'));
 await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
 await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await page.waitForFunction(()=>window.__cityWanted.active&&document.querySelector('.bc-wanted-status')?.textContent==='Wanted · patrol pursuing',null,{timeout:30000});
 const opener=page.getByRole('button',{name:'Gear',exact:true});
 const picker=page.getByRole('dialog',{name:'Wanted gear'});
 const state=()=>page.evaluate(()=>window.__cityWanted.gearState());
 const equip=()=>state().then(s=>s.equipped);
 const pose=()=>page.evaluate(()=>window.__city.P.pos.toArray());
 const center=async loc=>{
  const r=await loc.boundingBox();assert.ok(r);const pt={x:r.x+r.width/2,y:r.y+r.height/2};
  assert.ok(await loc.evaluate((e,p)=>e.contains(document.elementFromPoint(p.x,p.y)),pt),'actual hit area');return pt;
 };
 const open=async()=>{if(mobile)await press(opener);else{await page.keyboard.down('g');await picker.waitFor();await page.keyboard.up('g');}await picker.waitFor();};
 // Actual ordinary single-contact picker first, set empty hands for an
 // unambiguous later real practice baton gear selection.
 await open();await press(picker.getByRole('button',{name:'Empty hands',exact:true}));await picker.waitFor({state:'hidden'});
 await page.waitForFunction(()=>window.__cityWanted.gearState().equipped===null,null,{timeout:15000});
 if(!mobile){
  // Actual desktop keyboard hold and arrow-to-slot selection, no new code path.
  await open();const count=wire.filter(m=>m.op==='gear-equip').length;
  const slots=await picker.locator('.bc-gear-weapon-slot').count();
  for(let i=0;i<slots;i++){if(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'))==='Practice baton')break;await page.keyboard.press('ArrowRight');}
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Practice baton');
  await page.keyboard.press('Enter');await picker.waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.__cityWanted.gearState().equipped==='marshal-baton',null,{timeout:15000});
  assert.equal(wire.filter(m=>m.op==='gear-equip').length,count+1);
 }else{
  const cdp=await ctx.newCDPSession(page);
  const joy=async()=>({...await center(page.locator('#joy')),id:7});
  const gear=async()=>({...await center(opener),id:8});
  const input=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  try{
   const j=await joy(),g=await gear(),before=await pose(),count=wire.filter(m=>m.op==='gear-equip').length;
   await input('touchStart',[j]);await input('touchMove',[{...j,y:j.y-34}]);
   await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>.15,before,{timeout:10000});
   const jmove={...j,y:j.y-34};
   await input('touchStart',[jmove,g]);
   const contact=await page.waitForFunction(()=>window.__gearContacts.find(e=>e.type==='pointerdown'&&e.target==='gear'&&!e.primary&&e.trusted),null,{timeout:10000}).then(h=>h.jsonValue());
   assert.ok(contact);
   if(baseline){
    await page.waitForTimeout(500);
    assert.equal(await picker.isVisible(),false,'baseline second contact did not open gear');
    if(shots)await page.screenshot({path:shots+'/baseline-'+process.env.GEAR_VIEW+'.png'});
    await input('touchEnd',[]);
    assert.equal(await equip(),null);
    assert.equal(wire.filter(m=>m.op==='gear-equip').length,count);
    console.log('BASELINE actual nonprimary Gear blocked',JSON.stringify({contact,contacts:await page.evaluate(()=>window.__gearContacts),before,after:await pose(),equipped:await equip(),ops:wire.map(m=>m.op)}));
   }else{
    await picker.waitFor({timeout:15000});
    assert.ok(await picker.evaluate(e=>e.classList.contains('bc-gear-drag-preview')),'actual second contact starts visual preview');
    // Move only the already-held walking contact first. It must not select a
    // wheel slot or release the Gear contact.
    const walking={...jmove,x:jmove.x+14};
    await input('touchMove',[walking,g]);
    assert.equal(await picker.locator('[data-drag-target]').count(),0);
    // A third trusted contact on the Gear control while the first one owns
    // the drag must not hijack the captured gesture. Existing movement
    // remains attached to its original joystick contact.
    const other={...g,id:13,x:g.x+5};
    await input('touchStart',[walking,g,other]);
    await page.waitForFunction(id=>window.__gearContacts.some(e=>e.type==='pointerdown'&&e.target==='gear'&&!e.primary&&e.trusted&&e.id!==id),contact.id);
    await input('touchMove',[walking,g,{...other,y:other.y-56}]);
    assert.equal(await picker.locator('[data-drag-target]').count(),0,'third contact cannot hijack Gear');
    const stick=await page.evaluate(()=>({...window.__city.input.joy}));
    assert.equal(stick.id,j.id);assert.ok(stick.y<-.1,'actual walking contact remains active');
    // The owned gear contact selects the top practice baton sector independent of walking.
    await input('touchMove',[walking,{...g,y:g.y-56},{...other,y:other.y-56}]);
    await picker.getByRole('button',{name:'Practice baton',exact:true}).and(picker.locator('[data-drag-target]')).waitFor();
    if(shots)await page.screenshot({path:shots+'/candidate-'+process.env.GEAR_VIEW+'.png'});
    // Ending the unrelated third contact must not release the owned Gear
    // gesture. Then release *only* Gear, keeping the walking thumb pressed.
    await input('touchEnd',[{...other,y:other.y-56}]);
    assert.ok(await picker.isVisible());assert.equal(await equip(),null);
    await input('touchEnd',[{...g,y:g.y-56}]);
    await picker.waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.__cityWanted.gearState().equipped==='marshal-baton',null,{timeout:15000});
    assert.equal(wire.filter(m=>m.op==='gear-equip').length,count+1,'one actual authoritative equip request');
    const afterGear=await pose();
    assert.equal(await page.evaluate(()=>window.__city.input.joy.id),j.id,'Gear release leaves movement contact held');
    await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>.15,afterGear,{timeout:10000});
    await input('touchEnd',[walking]);
    await page.waitForFunction(()=>{const j=window.__city.input.joy;return j.id===null&&j.x===0&&j.y===0});
    // Repeat with simultaneous movement + tap, then cancel: no equip or
    // extra action should be fired.
    const j2=await joy(),g2=await gear(),before2=wire.length;
    await input('touchStart',[j2]);await input('touchStart',[j2,g2]);
    await picker.waitFor();await input('touchEnd',[]);
    await picker.waitFor();
    assert.equal(await picker.evaluate(e=>e.classList.contains('bc-gear-drag-preview')),false,'stationary second contact opens normal modal');
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
    assert.equal(await equip(),'marshal-baton');assert.equal(wire.length,before2);
    // Multi-touch cancellation cannot commit a highlighted item or stick open.
    const j3=await joy(),g3=await gear(),before3=wire.length;
    await input('touchStart',[j3]);await input('touchStart',[j3,g3]);
    await picker.waitFor();await input('touchMove',[j3,{...g3,y:g3.y-56}]);
    await picker.locator('[data-drag-target]').waitFor();
    await input('touchCancel',[]);await picker.waitFor({state:'hidden'});
    await page.waitForFunction(()=>{const j=window.__city.input.joy;return j.id===null&&j.x===0&&j.y===0});
    assert.equal(await equip(),'marshal-baton');assert.equal(wire.length,before3);
    // Original single-finger selection and movement work after cancellation.
    await open();await press(picker.getByRole('button',{name:'Empty hands',exact:true}));await picker.waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.__cityWanted.gearState().equipped===null,null,{timeout:15000});
    const j4=await joy(),p0=await pose();await input('touchStart',[j4]);await input('touchMove',[{...j4,y:j4.y-34}]);
    await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>.15,p0,{timeout:10000});await input('touchEnd',[]);
   }
  }finally{await cdp.detach();}
 }
 assert.deepEqual(errors,[]);
 console.log('PASS actual INFAMOUS multi-input',JSON.stringify({baseline,mobile,landscape,contacts:await page.evaluate(()=>window.__gearContacts),ops:wire.map(m=>({op:m.op,id:m.id})),equipped:await equip(),errors}));
}finally{await browser.close();}
