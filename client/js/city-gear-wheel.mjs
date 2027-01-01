// Generic equipped-gear view. Ownership is supplied by the caller, never local storage.
const isText = target => !!target?.closest?.('input, textarea, select, [contenteditable]');
const SLOT_LIMIT = 8;

export function visibleGear(catalog, ownedIds) {
  const owned = new Set(Array.isArray(ownedIds) ? ownedIds : []);
  const seen = new Set();
  return (Array.isArray(catalog) ? catalog : []).filter(item => {
    if (!item || typeof item.id !== 'string' || typeof item.label !== 'string' ||
        !owned.has(item.id) || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, SLOT_LIMIT);
}

export const DRAG_DEAD_ZONE = 20;
export function gearSlotAt(dx, dy, count, maxRadius=Infinity) {
  const radius=Math.hypot(dx,dy);
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isInteger(count) || count < 1 ||
      radius < DRAG_DEAD_ZONE || !(radius<=maxRadius)) return -1;
  return (Math.round(Math.atan2(dx, -dy) * count / (2 * Math.PI)) + count) % count;
}

const SVG_NS='http://www.w3.org/2000/svg';
export function gearSlotPosition(i,count,radius=35,offset=0){
  const a=(i+offset)*2*Math.PI/count;
  return {x:50+Math.sin(a)*radius,y:50-Math.cos(a)*radius};
}
export function gearKitSlotPosition(i,slots,count){
  const n=Math.max(slots,count);
  const index=count<=slots?Math.floor(i*slots/count):i;
  return gearSlotPosition(index,n,40,.5);
}
export function visiblePreviewVehicles(catalog){
  const seen=new Set();
  return (Array.isArray(catalog)?catalog:[]).filter(item=>{
    if(!item||typeof item.id!=='string'||typeof item.label!=='string'||seen.has(item.id))return false;
    seen.add(item.id);return true;
  }).slice(0,SLOT_LIMIT);
}
export function gearSectorPath(i,count){
  const a=i*2*Math.PI/count,half=Math.PI/count-.045;
  const point=(r,b)=>[50+Math.sin(b)*r,50-Math.cos(b)*r].map(v=>v.toFixed(3)).join(' ');
  const outer=48,inner=24,large=half*2>Math.PI?1:0;
  return 'M '+point(outer,a-half)+' A '+outer+' '+outer+' 0 '+large+' 1 '+point(outer,a+half)+
    ' L '+point(inner,a+half)+' A '+inner+' '+inner+' 0 '+large+' 0 '+point(inner,a-half)+' Z';
}
const glyphs=Object.freeze({
  baton:'M7 25 25 7 M9 22 12 25 M22 9 25 12 M5 25 7 27 10 24',
  pulse:'M4 11h20l3 3-3 4h-9l-2 9H8l2-9H4z M18 11V8h5v3 M5 14h12',
  grenade:'M12 8h8v5l4 5-2 8H10l-2-8 4-5z M15 8V5h6l4 3 M11 18h10 M14 14v10 M18 14v10',
  empty:'M8 15v-3a2 2 0 0 1 4 0v2-7a2 2 0 0 1 4 0v6-5a2 2 0 0 1 4 0v6-4a2 2 0 0 1 4 0v9l-4 7h-8l-6-7a2 2 0 0 1 2-4l4 3',
  armor:'M16 4 26 8v8c0 6-5 10-10 12-5-2-10-6-10-12V8z M16 9v14 M11 15h10',
  ammo:'M7 25V12l4-5 4 5v13z M17 25V12l4-5 4 5v13z M7 20h8 M17 20h8',
  vehicle:'M5 18l3-7h16l3 7v7h-3l-1-3H9l-1 3H5z M9 18h14 M9 20h2 M21 20h2',
  tank:'M5 19h22v6H5z M9 19v-5h14v5 M12 14v-4h8v4 M9 22h3 M20 22h3',
  mech:'M12 4h8v6h-8z M9 11h14v9H9z M5 12h4v9H5z M23 12h4v9h-4z M11 20v7h-3 M21 20v7h3 M13 14h6',
  remove:'M8 10h16l3 7v7H5v-7z M3 5l26 24',
  gear:'M16 5v5 M16 22v5 M5 16h5 M22 16h5 M8 8l4 4 M20 20l4 4 M8 24l4-4 M20 12l4-4 M16 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10',
  cancel:'M8 8l16 16 M24 8 8 24'
});
function makeGlyph(kind='gear'){
  const svg=document.createElementNS(SVG_NS,'svg');
  svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('aria-hidden','true');svg.classList.add('bc-gear-glyph');
  const path=document.createElementNS(SVG_NS,'path');
  path.setAttribute('d',glyphs[kind]||glyphs.gear);
  path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2.1');
  path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);
  return svg;
}
function placePoint(button,{x,y}){
  button.style.setProperty('--gear-x',x+'%');button.style.setProperty('--gear-y',y+'%');
}
const place=(button,i,count,radius,offset=0)=>placePoint(button,gearSlotPosition(i,count,radius,offset));
function slotContent(button,item,compact=false){
  button.setAttribute('aria-label',item.label);
  button.append(makeGlyph(item.icon||'gear'));
  if(compact){
    // Exact action name remains accessible and searchable; compact label fits
    // the secondary arc even on short-landscape phones.
    const full=document.createElement('span');full.className='bc-gear-sr';full.textContent=item.label;
    button.prepend(full);
  }
  const label=document.createElement('span');label.className='bc-gear-slot-label';
  label.textContent=compact?(item.shortLabel||item.label):item.label;
  if(compact)label.setAttribute('aria-hidden','true');
  button.append(label);
}


// A tap-only choice accepts a clean same-target press/release. In particular
// implicit touch capture must not turn a sweep across the ring into a kit use.
// Keyboard activation (detail 0) retains the native accessible button behavior.
function tapAction(button,act){
  let down=null,accepted=false;
  button.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button>0)return;
    accepted=false;down={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
  });
  button.addEventListener('pointermove',e=>{
    if(down?.id===e.pointerId&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>12)down.moved=true;
  });
  button.addEventListener('pointerup',e=>{
    if(down?.id!==e.pointerId)return;
    const target=document.elementFromPoint(e.clientX,e.clientY);
    accepted=!down.moved&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<=12&&!!target&&button.contains(target);
    down=null;
  });
  button.addEventListener('pointercancel',()=>{down=null;accepted=false;});
  button.addEventListener('click',e=>{
    if((e.detail!==0||e.pointerType)&&!accepted){e.preventDefault();return;}
    accepted=false;act();
  });
}

export function makeCityGearWheel({ catalog, owned, selection, equip, isActive, opener, extras = null, describe = () => '', vehicles = null }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'bc-gear-wheel bc-gear-picker';
  dialog.setAttribute('aria-labelledby','bcGearTitle');
  const ring = document.createElement('div'); ring.className = 'bc-gear-ring';
  const frame=document.createElementNS(SVG_NS,'svg');frame.setAttribute('viewBox','0 0 100 100');frame.setAttribute('aria-hidden','true');frame.classList.add('bc-gear-sectors');
  ring.append(frame);
  const center=document.createElement('div');center.className='bc-gear-center';
  const title = document.createElement('h2'); title.id = 'bcGearTitle'; title.textContent = 'Wanted gear';
  const note=document.createElement('p');note.id='bcGearNote';note.className='bc-gear-sr';note.textContent='Practice loaner only. No purchases or permanent inventory. Hold Gear, slide toward a weapon, and release; slide back to cancel. Tap the outer kit actions separately. Vehicles are local previews; selecting a vehicle does not spawn it.';
  dialog.setAttribute('aria-describedby','bcGearNote');
  const centerIcon=document.createElement('div');centerIcon.className='bc-gear-center-icon';
  const centerName=document.createElement('div');centerName.className='bc-gear-center-name';centerName.setAttribute('role','status');
  const centerDetail=document.createElement('div');centerDetail.className='bc-gear-center-detail';
  const close=document.createElement('button');close.type='button';close.textContent='Close';close.className='bc-gear-close';
  tapAction(close,()=>dialog.close());
  const tablist=document.createElement('div');tablist.className='bc-gear-tabs';tablist.setAttribute('role','tablist');tablist.setAttribute('aria-label','Gear categories');
  const tabButtons=['Weapons','Vehicles'].map((label,i)=>{
    const b=document.createElement('button');b.type='button';b.textContent=label;b.id='bcGearTab'+i;
    b.setAttribute('role','tab');b.setAttribute('aria-controls','bcGearPanel');
    tapAction(b,()=>switchMode(i===0?'weapons':'vehicles',true));
    tablist.append(b);return b;
  });
  const previewActions=document.createElement('div');previewActions.className='bc-gear-preview-actions';previewActions.hidden=true;
  const previewButton=document.createElement('button');previewButton.type='button';previewButton.textContent='Preview';
  const removeButton=document.createElement('button');removeButton.type='button';removeButton.textContent='Remove';removeButton.setAttribute('aria-label','Remove preview vehicle');
  tapAction(previewButton,()=>{
    if(mode!=='vehicles'||!isActive()||!vehicles?.available()||previewButton.disabled)return;
    const item=selectedItem();
    if(item&&vehicles.preview(item.id)!==false)dialog.close();
  });
  tapAction(removeButton,()=>{
    if(mode!=='vehicles'||!isActive()||!vehicles?.available()||removeButton.hidden)return;
    if(vehicles.remove()!==false)dialog.close();
  });
  previewActions.append(previewButton,removeButton);
  center.append(title,centerIcon,centerName,centerDetail,previewActions);
  // Kit extras occupy the smaller interstitial arc. They remain tap/click
  // actions; the directional weapon selection never invokes an item action.
  const extrasBox=document.createElement('div');extrasBox.className='bc-gear-extras';extrasBox.hidden=true;
  const stage=document.createElement('div');stage.className='bc-gear-stage';stage.id='bcGearPanel';stage.setAttribute('role','tabpanel');
  stage.append(ring,extrasBox,center);
  dialog.append(note,tablist,close,stage);
  document.body.append(dialog);

  let timer = null, drag = null, slots = [], buttons = [], sectors=[],extraButtons=[],suppressClickUntil = 0, suppressedPointer = null;
  let currentPick=null,neutral=false,lastPaint='',mode='weapons';
  function paint(item, cancel=false){
    currentPick=item;neutral=cancel;
    // Vehicle hover/focus highlights its option, but the center and Preview
    // action always refer to the explicitly selected model, not a fleeting hover.
    const shown=mode==='vehicles'?selectedItem():item;
    const kind=cancel?'cancel':shown?.icon||'empty';
    const name=cancel?(drag?.moved?'Release to cancel':'Hold & slide'):shown?.label||'Empty hands';
    const detail=cancel?(drag?.moved?'Center / outside':'Tap to open'):mode==='vehicles'?(shown?.detail||'Local preview only'):shown?.isExtra?(shown.detail||'Tap to use'):(describe(shown?.id??null)||'Session loaner');
    const key=[kind,name,detail].join('|');
    if(key!==lastPaint){centerIcon.replaceChildren(makeGlyph(kind));centerName.textContent=name;centerDetail.textContent=detail;lastPaint=key;}
    for(let j=0;j<slots.length;j++){
      const selected=selectedId()===slots[j].id;
      sectors[j]?.toggleAttribute('data-equipped',selected);
      sectors[j]?.toggleAttribute('data-highlight',!cancel&&item===slots[j]);
      buttons[j]?.setAttribute('aria-pressed',String(selected));
      buttons[j]?.toggleAttribute('data-highlight',!cancel&&item===slots[j]);
    }
    for(const [extra,b] of extraButtons)b.toggleAttribute('data-highlight',!cancel&&item===extra);
    if(mode==='vehicles'){
      const state=vehicles?.state()||{};
      previewButton.disabled=!!state.busy||!vehicles?.available()||!shown;
      previewButton.textContent=state.busy?'Loading…':'Preview';
      previewButton.setAttribute('aria-label',shown?'Preview selected vehicle: '+shown.label:'Preview selected vehicle');
      removeButton.hidden=!state.spawned;
      removeButton.disabled=!vehicles?.available();
    }
  }
  function selectedId(){return mode==='vehicles'?vehicles?.selection():selection();}
  function selectedItem(){return slots.find(item=>item.id===selectedId())||(mode==='vehicles'?slots[0]:slots.at(-1));}
  function vehicleItems(){
    return visiblePreviewVehicles(vehicles?.catalog());
  }
  function endDrag() {
    if (!drag) return;
    const {id} = drag;
    drag = null;
    for (const b of buttons) b.removeAttribute('data-drag-target');
    if (opener.hasPointerCapture?.(id)) opener.releasePointerCapture(id);
  }
  function preview(e) {
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    const i=gearSlotAt(dx,dy,slots.length,drag.maxRadius);
    if(Math.hypot(dx,dy)>=DRAG_DEAD_ZONE)drag.moved=true;
    drag.slot = i;
    buttons.forEach((b, j) => b.toggleAttribute('data-drag-target', i === j));
    paint(i>=0?slots[i]:null,i<0);
    return i;
  }
  const stopHold = () => { if(timer !== null) { clearTimeout(timer); timer = null; } };

  function choose(id) {
    if (!isActive() || (id !== null && !visibleGear(catalog,owned()).some(item => item.id === id))) {
      dialog.close();
      return;
    }
    equip(id);
    dialog.close();
  }
  function renderMode(next){
    mode=next;
    dialog.dataset.gearTab=mode;
    const activeTab=mode==='vehicles'?1:0;
    tabButtons.forEach((b,i)=>{
      b.setAttribute('aria-selected',String(i===activeTab));b.tabIndex=i===activeTab?0:-1;
    });
    tabButtons[1].disabled=!vehicles?.available()||!vehicleItems().length;
    stage.setAttribute('aria-labelledby',tabButtons[activeTab].id);
    previewActions.hidden=mode!=='vehicles';
    ring.replaceChildren(frame);frame.replaceChildren();
    slots=mode==='vehicles'?vehicleItems():[...visibleGear(catalog,owned()),{id:null,label:'Empty hands',icon:'empty'}];
    ring.dataset.slots=String(slots.length);
    sectors=slots.map((item,i)=>{
      const path=document.createElementNS(SVG_NS,'path');path.setAttribute('d',gearSectorPath(i,slots.length));
      path.classList.add('bc-gear-sector');frame.append(path);return path;
    });
    const items=(mode==='weapons'&&extras?extras()||[]:[]).map(item=>({...item,isExtra:true}));
    extrasBox.hidden=!items.length;
    extraButtons=items.map((item,i)=>{
      const b=document.createElement('button');b.type='button';b.className='bc-gear-kit-slot';
      slotContent(b,item,true);
      placePoint(b,gearKitSlotPosition(i,slots.length,items.length));
      b.title=item.title?item.label+' · '+item.title:item.label;
      if(item.disabled)b.disabled=true;
      if(item.pressed!==undefined)b.setAttribute('aria-pressed',String(!!item.pressed));
      b.addEventListener('focus',()=>paint(item));
      b.addEventListener('pointerenter',()=>{if(!drag)paint(item);});
      tapAction(b,()=>{if(isActive())item.act?.();dialog.close();});
      return [item,b];
    });
    extrasBox.replaceChildren(...extraButtons.map(([,b])=>b));
    buttons=slots.map((item,i)=>{
      const b=document.createElement('button');b.type='button';b.className='bc-gear-weapon-slot';
      slotContent(b,item,mode==='vehicles');
      place(b,i,slots.length,35);
      b.addEventListener('focus',()=>paint(item));
      b.addEventListener('pointerenter',()=>{if(!drag)paint(item);});
      tapAction(b,()=>{
        if(mode==='weapons'){choose(item.id);return;}
        if(isActive()&&vehicles?.available()&&vehicleItems().some(v=>v.id===item.id)){
          vehicles.select(item.id);paint(item);
        }
      });
      ring.append(b);
      return b;
    });
    paint(selectedItem());
  }
  function switchMode(next,focusTab=false){
    if(!isActive()||drag||!dialog.open||next===mode||next==='vehicles'&&(!vehicles?.available()||!vehicleItems().length))return;
    renderMode(next);
    if(focusTab)tabButtons[mode==='vehicles'?1:0].focus({preventScroll:true});
  }
  function open(previewOnly=false) {
    if (!isActive() || dialog.open || document.querySelector('dialog[open]') ||
        document.body.classList.contains('gm-open')) return;
    renderMode('weapons');
    if(previewOnly){
      dialog.classList.add('bc-gear-drag-preview');
      dialog.setAttribute('open',''); // visual only: do not move focus or make the captured opener inert
    }else showPicker();
    return true;

  }
  function showPicker(){
    if(dialog.classList.contains('bc-gear-drag-preview')){
      dialog.removeAttribute('open');dialog.classList.remove('bc-gear-drag-preview');
    }
    dialog.showModal();
    paint(selectedItem());
    (buttons.find(b=>b.getAttribute('aria-pressed')==='true') || buttons[0])?.focus({preventScroll:true});
  }
  function dismiss(){
    if(dialog.classList.contains('bc-gear-drag-preview')){
      dialog.removeAttribute('open');dialog.classList.remove('bc-gear-drag-preview');
    }else dialog.close();
  }
  opener.addEventListener('click',e => {
    if(e.detail && performance.now() < suppressClickUntil) {e.preventDefault(); return;}
    open();
  });
  opener.addEventListener('pointerdown',e => {
    // A player may keep one thumb on movement while opening Gear with the
    // other. Capture only the intentional Gear contact, not the primary
    // touch: movement and other fingers remain independent.
    if(e.pointerType!=='touch' || drag || !open(true)) return;
    e.preventDefault();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,slot:-1,maxRadius:stage.getBoundingClientRect().width/2};
    paint(null,true);
    opener.setPointerCapture?.(e.pointerId);
  });
  // Listen in capture phase so dragging across the modal/backdrop stays one gesture.
  document.addEventListener('pointermove',e=>{
    if(drag?.id===e.pointerId){e.preventDefault();preview(e);}
  },{capture:true,passive:false});
  document.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId)return;
    preview(e);
    const {slot:i,moved}=drag;
    endDrag();
    suppressedPointer=e.pointerId;
    suppressClickUntil=performance.now()+400;
    if(i>=0){e.preventDefault();dismiss();choose(slots[i].id);}
    else if(moved){e.preventDefault();dismiss();}
    else showPicker();
    // A stationary tap leaves the wheel open for deliberate tap selection.
  },{capture:true,passive:false});
  // showModal can retarget a touch compatibility click if it shifts the viewport.
  // Do not let the opener's gesture click through to a slot or city control.
  document.addEventListener('click',e=>{
    if(e.pointerType==='touch' && e.pointerId===suppressedPointer && performance.now()<suppressClickUntil){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  document.addEventListener('pointercancel',e=>{
    if(drag?.id!==e.pointerId)return;
    endDrag();
    if(dialog.open)dismiss();
  },true);
  dialog.addEventListener('close',() => {
    endDrag();
    if(isActive()) opener.focus({preventScroll:true});
  });
  dialog.addEventListener('keydown',e => {
    e.stopPropagation();
    if (!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)) return;
    const tabIndex=tabButtons.indexOf(document.activeElement);
    if(tabIndex>=0){
      e.preventDefault();
      switchMode(tabIndex===0?'vehicles':'weapons',true);
      return;
    }
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    const next = ['ArrowRight','ArrowDown'].includes(e.key) ? 1 : -1;
    e.preventDefault(); e.stopPropagation();
    buttons[(i+next+buttons.length)%buttons.length].focus();
  });
  document.addEventListener('keydown',e => {
    if(e.code !== 'KeyG' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || isText(e.target) ||
       !isActive() || dialog.open || document.body.classList.contains('gm-open') ||
       document.querySelector('dialog[open]')) return;
    e.preventDefault();
    stopHold();
    timer = setTimeout(() => {timer = null; open();},220);
  });
  document.addEventListener('keyup',e=>{ if(e.code==='KeyG')stopHold(); });
  window.addEventListener('blur',()=>{
    stopHold();
    if(drag){endDrag(); if(dialog.open)dismiss();}
  });
  return { update() {
    if(!isActive()) {
      stopHold();
      if(dialog.open)dismiss();
    }else if(dialog.open){
      tabButtons[1].disabled=!vehicles?.available()||!vehicleItems().length;
      if(mode==='vehicles'&&(!vehicles?.available()||!vehicleItems().length)){
        renderMode('weapons');tabButtons[0].focus({preventScroll:true});
      }else paint(currentPick||selectedItem(),neutral);
    }
  }};
}
