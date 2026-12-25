// Deterministic native touch regression for the real moving Settings gear.
// A pointer-transparent HUD box appears under a held finger. The actual
// production 400ms placement interval must not move the button until activation/cancel.
import assert from 'node:assert/strict';
export function observeGearPlacementTicks(){
 window.__gearPlacementTicks=0;
 const nativeInterval=window.setInterval;
 window.setInterval=function(fn,delay,...args){
  if(delay===400&&typeof fn==='function'&&String(fn).includes('placeGear(false)'))return nativeInterval.call(this,(...a)=>{window.__gearPlacementTicks++;return fn(...a)},delay,...args);
  return nativeInterval.call(this,fn,delay,...args);
 };
}
const rectKey=r=>[r.x,r.y,r.w,r.h].map(n=>Math.round(n*100)/100).join(',');
const same=(a,b)=>Math.abs(a.x-b.x)<.75&&Math.abs(a.y-b.y)<.75&&Math.abs(a.w-b.w)<.75&&Math.abs(a.h-b.h)<.75;
// Classify the real pointerdown at dispatch, not a stale CDP coordinate
// sampled before the city had a chance to run another placement callback.
// A miss is eligible for resampling ONLY if the actual button moved out of
// the sampled point before any gear press could begin.
export function classifyGearPress(sample,event){
 if(!sample||event?.type!=='pointerdown'||!event.trusted||typeof event.target!=='string'||!event.target||
    ![sample.x,sample.y,sample.w,sample.h,event.x,event.y,event.w,event.h,event.clientX,event.clientY].every(Number.isFinite)||
    event.w<44||event.h<44||Math.abs(event.clientX-(sample.x+sample.w/2))>1.5||Math.abs(event.clientY-(sample.y+sample.h/2))>1.5)return 'invalid';
 const inside=event.clientX>=event.x&&event.clientX<event.x+event.w&&event.clientY>=event.y&&event.clientY<event.y+event.h;
 if(event.target==='bcMenuGear')return inside?'hit':'invalid';
 return !same(sample,event)&&!inside?'stale':'invalid';
}
const waitStable=async(p,timeout=30000)=>p.waitForFunction(()=>{
 const g=document.getElementById('bcMenuGear'),r=g?.getBoundingClientRect();
 if(!g||g.hidden||g.classList.contains('gm-tucked')||!r||r.width<44||r.height<44||!g.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||g.getAnimations().some(a=>a.pending||a.playState==='running')){window.__gearHoldStable=null;return false}
 const k=[r.x,r.y,r.width,r.height,g.dataset.spot].join(),now=performance.now(),tick=window.__gearPlacementTicks,old=window.__gearHoldStable;
 if(!old||old.key!==k){window.__gearHoldStable={key:k,at:now,tick};return false}
 return now-old.at>=400&&tick>old.tick?{x:r.x,y:r.y,w:r.width,h:r.height,spot:g.dataset.spot}:false;
},null,{timeout}).then(h=>h.jsonValue());
const read=async p=>p.evaluate(()=>{
 const g=document.getElementById('bcMenuGear'),r=g.getBoundingClientRect(),b=document.getElementById('gear-hold-test-blocker')?.getBoundingClientRect();
 const hit=!!b&&r.left<b.right-.5&&b.left<r.right-.5&&r.top<b.bottom-.5&&b.top<r.bottom-.5;
 const controls=[...document.querySelectorAll('#joy,#tbtns,#touch>*,#minimap,#btns,#status,#gearBar,#gearBar>*,#prompt,.bc-wanted-panel,.bc-wanted-panel button')].filter(e=>e!==g&&!e.contains(g)&&!g.contains(e)).filter(e=>{const q=e.getBoundingClientRect(),s=getComputedStyle(e);return q.width>=3&&q.height>=3&&q.width*q.height<=innerWidth*innerHeight*.5&&s.visibility!=='hidden'&&s.display!=='none'&&+s.opacity>.05&&r.left<q.right-.5&&q.left<r.right-.5&&r.top<q.bottom-.5&&q.top<r.bottom-.5}).map(e=>e.id||e.className);
 return {x:r.x,y:r.y,w:r.width,h:r.height,spot:g.dataset.spot,hidden:g.hidden,tucked:g.classList.contains('gm-tucked'),hit,controls,open:window.__bcMenu.isOpen(),trace:window.__gearHoldEvents||[]};
});
async function block(p,r){
 const tick=await p.evaluate(r=>{const e=document.createElement('div');e.id='gear-hold-test-blocker';e.setAttribute('data-gm-avoid','');e.style.cssText='position:fixed;pointer-events:none;z-index:89;opacity:1;'+`left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;`;document.body.append(e);return window.__gearPlacementTicks},r);
 // Observe the real existing 400ms timer callback. We neither force the
 // callback nor manipulate the clock; release as soon as it has run.
 await p.waitForFunction(n=>window.__gearPlacementTicks>n,tick,{timeout:5000});
 // On the old menu a placement write can queue a CSS slide before paint.
 // Let any actual transition settle while the native finger is still held.
 await p.waitForFunction(()=>{const g=document.getElementById('bcMenuGear');void getComputedStyle(g).transform;return !g.getAnimations().some(a=>a.pending||a.playState==='running')},null,{timeout:5000});
 return {before:tick,after:await p.evaluate(()=>window.__gearPlacementTicks)};
}
const unblock=p=>p.evaluate(()=>document.getElementById('gear-hold-test-blocker')?.remove());
const traceReset=p=>p.evaluate(()=>{window.__gearHoldEvents=[];window.__gearHoldStable=null;if(window.__gearHoldTraceInstalled)return;window.__gearHoldTraceInstalled=true;for(const type of ['pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','click'])addEventListener(type,e=>{if(window.__gearHoldEvents.length>=32)return;const g=document.getElementById('bcMenuGear'),r=g.getBoundingClientRect();window.__gearHoldEvents.push({type,trusted:e.isTrusted,target:e.target.closest?.('button')?.id||e.target.id||e.target.tagName,at:performance.now(),clientX:e.clientX??e.changedTouches?.[0]?.clientX,clientY:e.clientY??e.changedTouches?.[0]?.clientY,x:r.x,y:r.y,w:r.width,h:r.height,spot:g.dataset.spot});},{capture:true,passive:true})});
async function safeAfter(p,old){
 await p.waitForFunction(({x,y,w,h})=>{
  const g=document.getElementById('bcMenuGear'),r=g.getBoundingClientRect(),b=document.getElementById('gear-hold-test-blocker')?.getBoundingClientRect();
  if(g.hidden)return false;
  if(g.classList.contains('gm-tucked'))return getComputedStyle(g).pointerEvents==='none';
  return b&&!(r.left<b.right-.5&&b.left<r.right-.5&&r.top<b.bottom-.5&&b.top<r.bottom-.5)&&g.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&!g.getAnimations().some(a=>a.pending||a.playState==='running')&&(Math.abs(r.x-x)>1||Math.abs(r.y-y)>1);
 },old,{timeout:10000});
 const now=await read(p);assert.equal(now.open,false);if(!now.tucked){assert.equal(now.hit,false);assert.deepEqual(now.controls,[],'gear never covers live HUD after release')}return now;
}
export async function assertHeldSettingsGear(p,ctx){
 const cdp=await ctx.newCDPSession(p);let finger=false;
 const touch=async(type,points=[])=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});finger=type==='touchStart'||type==='touchMove'};
 const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
 // Stable hit-area observation still cannot make separate protocol calls
 // atomic. Retry only a documented placement-before-pointerdown miss;
 // never retry a true gear press (the actual hold/cancel regression).
 async function beginHeld(){
  const deadline=Date.now()+30000,misses=[];
  for(let attempt=0;attempt<3&&Date.now()<deadline;attempt++){
   await traceReset(p);
   const sample=await waitStable(p,Math.max(1,deadline-Date.now()));
   await touch('touchStart',[center(sample)]);
   const trace=await p.waitForFunction(()=>{
    const events=window.__gearHoldEvents||[];
    return events.some(e=>e.type==='pointerdown'&&e.trusted)&&events.some(e=>e.type==='touchstart'&&e.trusted)?events:false;
   },null,{timeout:5000}).then(h=>h.jsonValue());
   const actual=trace.find(e=>e.type==='pointerdown'&&e.trusted);
   const classification=classifyGearPress(sample,actual);
   if(classification==='hit'){
    assert(trace.some(e=>e.type==='touchstart'&&e.trusted&&e.target==='bcMenuGear'&&same(actual,e)),JSON.stringify({sample,trace}));
    return {x:actual.x,y:actual.y,w:actual.w,h:actual.h,spot:actual.spot};
   }
   assert.equal(classification,'stale','native pointerdown must hit the gear unless placement demonstrably preceded the touch '+JSON.stringify({sample,actual}));
   // This was never a gear press. Cancel the mis-targeted native touch
   // without an end/click, then obtain a fresh actual actionable spot.
   await touch('touchCancel');
   await p.waitForFunction(()=>window.__gearHoldEvents?.some(e=>e.trusted&&(e.type==='pointercancel'||e.type==='touchcancel')),null,{timeout:5000});
   const cancelled=await read(p);
   assert.equal(cancelled.open,false,'pre-admission miss did not open Settings');
   assert(!cancelled.trace.some(e=>e.type==='click'&&e.trusted),'pre-admission miss was cancelled, not clicked');
   misses.push({sample,actual,cancelled:cancelled.trace});console.log('settings gear pre-press placement changed',JSON.stringify(misses.at(-1)));
  }
  assert.fail('cannot acquire a stable actual gear press '+JSON.stringify(misses));
 }
 try{
  // Opening tap: placement request arrives while real finger is down.
  const before=await beginHeld();const ticks=await block(p,before);const held=await read(p);
  console.log('settings gear held',JSON.stringify({before,held,ticks}));
  assert.equal(held.hit,true,'the real overlapping blocker reached the held gear');assert(ticks.after>ticks.before);
  assert(same(before,held),`actual held gear moved ${rectKey(before)} -> ${rectKey(held)}`);
  await touch('touchEnd');await p.waitForFunction(()=>window.__bcMenu.isOpen()&&document.getElementById('bcGameMenu').classList.contains('vis'));
  const opening=await read(p),clicks=opening.trace.filter(e=>e.type==='click'&&e.trusted);
  assert.equal(clicks.length,1);assert.equal(clicks[0].target,'bcMenuGear');
  for(const type of ['pointerdown','pointerup','touchend','click']){const ev=opening.trace.find(e=>e.type===type&&e.trusted);assert(ev&&ev.target==='bcMenuGear'&&same(before,ev),JSON.stringify(opening.trace))}
  await p.getByRole('button',{name:'Close settings'}).tap();const after=await safeAfter(p,before);console.log('settings gear after open/close',JSON.stringify(after));
  await unblock(p);
  // Cancelled gesture: not a click, no menu, immediate safe relocation.
  const cancelBefore=await beginHeld();const cancelTicks=await block(p,cancelBefore);const cancelHeld=await read(p);assert.equal(cancelHeld.hit,true,'the real overlapping blocker reached the held gear before cancel');assert(cancelTicks.after>cancelTicks.before);assert(same(cancelBefore,cancelHeld),JSON.stringify(cancelHeld));
  await touch('touchCancel');const cancelled=await safeAfter(p,cancelBefore);
  assert(cancelled.trace.some(e=>e.trusted&&(e.type==='pointercancel'||e.type==='touchcancel')));assert(!cancelled.trace.some(e=>e.type==='click'&&e.trusted));
  console.log('settings gear native cancel',JSON.stringify({before:cancelBefore,held:cancelHeld,cancelled,ticks:cancelTicks}));
  await unblock(p);
  // A cancelled tap must not leave the gear latched or unusable.
  await beginHeld();await touch('touchEnd');await p.waitForFunction(()=>window.__bcMenu.isOpen());
  const trace=(await read(p)).trace;assert.equal(trace.filter(e=>e.type==='click'&&e.trusted&&e.target==='bcMenuGear').length,1);
  await p.getByRole('button',{name:'Close settings'}).tap();await p.waitForFunction(()=>!window.__bcMenu.isOpen());
  console.log('settings gear next actual tap PASS');
 }finally{if(finger)await touch('touchCancel').catch(()=>{});await unblock(p).catch(()=>{});await cdp.detach()}
}
