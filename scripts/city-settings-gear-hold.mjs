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
const waitStable=async p=>p.waitForFunction(()=>{
 const g=document.getElementById('bcMenuGear'),r=g?.getBoundingClientRect();
 if(!g||g.hidden||g.classList.contains('gm-tucked')||!r||r.width<44||r.height<44||!g.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||g.getAnimations().some(a=>a.playState==='running')){window.__gearHoldStable=null;return false}
 const k=[r.x,r.y,r.width,r.height].join(),now=performance.now(),old=window.__gearHoldStable;
 if(!old||old.key!==k){window.__gearHoldStable={key:k,at:now};return false}
 return now-old.at>=400?{x:r.x,y:r.y,w:r.width,h:r.height,spot:g.dataset.spot}:false;
},null,{timeout:30000}).then(h=>h.jsonValue());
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
const traceReset=p=>p.evaluate(()=>{window.__gearHoldEvents=[];if(window.__gearHoldTraceInstalled)return;window.__gearHoldTraceInstalled=true;for(const type of ['pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','click'])addEventListener(type,e=>{if(window.__gearHoldEvents.length>=32)return;const g=document.getElementById('bcMenuGear'),r=g.getBoundingClientRect();window.__gearHoldEvents.push({type,trusted:e.isTrusted,target:e.target.closest?.('button')?.id||e.target.id||e.target.tagName,at:performance.now(),x:r.x,y:r.y,w:r.width,h:r.height,spot:g.dataset.spot});},{capture:true,passive:true})});
async function safeAfter(p,old){
 await p.waitForFunction(({x,y,w,h})=>{
  const g=document.getElementById('bcMenuGear'),r=g.getBoundingClientRect(),b=document.getElementById('gear-hold-test-blocker')?.getBoundingClientRect();
  if(g.hidden)return false;
  if(g.classList.contains('gm-tucked'))return getComputedStyle(g).pointerEvents==='none';
  return b&&!(r.left<b.right-.5&&b.left<r.right-.5&&r.top<b.bottom-.5&&b.top<r.bottom-.5)&&g.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&!g.getAnimations().some(a=>a.playState==='running')&&(Math.abs(r.x-x)>1||Math.abs(r.y-y)>1);
 },old,{timeout:10000});
 const now=await read(p);assert.equal(now.open,false);if(!now.tucked){assert.equal(now.hit,false);assert.deepEqual(now.controls,[],'gear never covers live HUD after release')}return now;
}
export async function assertHeldSettingsGear(p,ctx){
 const cdp=await ctx.newCDPSession(p);let finger=false;
 const touch=async(type,points=[])=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});finger=type==='touchStart'||type==='touchMove'};
 const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
 try{
  // Opening tap: placement request arrives while real finger is down.
  await traceReset(p);const before=await waitStable(p);await touch('touchStart',[center(before)]);const ticks=await block(p,before);const held=await read(p);
  console.log('settings gear held',JSON.stringify({before,held,ticks}));
  assert(same(before,held),`actual held gear moved ${rectKey(before)} -> ${rectKey(held)}`);
  await touch('touchEnd');await p.waitForFunction(()=>window.__bcMenu.isOpen()&&document.getElementById('bcGameMenu').classList.contains('vis'));
  const opening=await read(p),clicks=opening.trace.filter(e=>e.type==='click'&&e.trusted);
  assert.equal(clicks.length,1);assert.equal(clicks[0].target,'bcMenuGear');
  for(const type of ['pointerdown','pointerup','touchend','click']){const ev=opening.trace.find(e=>e.type===type&&e.trusted);assert(ev&&ev.target==='bcMenuGear'&&same(before,ev),JSON.stringify(opening.trace))}
  await p.getByRole('button',{name:'Close settings'}).tap();const after=await safeAfter(p,before);console.log('settings gear after open/close',JSON.stringify(after));
  await unblock(p);
  // Cancelled gesture: not a click, no menu, immediate safe relocation.
  await traceReset(p);const cancelBefore=await waitStable(p);await touch('touchStart',[center(cancelBefore)]);const cancelTicks=await block(p,cancelBefore);const cancelHeld=await read(p);assert(same(cancelBefore,cancelHeld),JSON.stringify(cancelHeld));
  await touch('touchCancel');const cancelled=await safeAfter(p,cancelBefore);
  assert(cancelled.trace.some(e=>e.trusted&&(e.type==='pointercancel'||e.type==='touchcancel')));assert(!cancelled.trace.some(e=>e.type==='click'&&e.trusted));
  console.log('settings gear native cancel',JSON.stringify({before:cancelBefore,held:cancelHeld,cancelled,ticks:cancelTicks}));
  await unblock(p);
  // A cancelled tap must not leave the gear latched or unusable.
  await traceReset(p);const next=await waitStable(p);await touch('touchStart',[center(next)]);await touch('touchEnd');await p.waitForFunction(()=>window.__bcMenu.isOpen());
  const trace=(await read(p)).trace;assert.equal(trace.filter(e=>e.type==='click'&&e.trusted&&e.target==='bcMenuGear').length,1);
  await p.getByRole('button',{name:'Close settings'}).tap();await p.waitForFunction(()=>!window.__bcMenu.isOpen());
  console.log('settings gear next actual tap PASS');
 }finally{if(finger)await touch('touchCancel').catch(()=>{});await unblock(p).catch(()=>{});await cdp.detach()}
}
