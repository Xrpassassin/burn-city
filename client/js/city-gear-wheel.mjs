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
export function gearSlotAt(dx, dy, count) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isInteger(count) || count < 1 ||
      Math.hypot(dx, dy) < DRAG_DEAD_ZONE) return -1;
  return (Math.round(Math.atan2(dx, -dy) * count / (2 * Math.PI)) + count) % count;
}
export function makeCityGearWheel({ catalog, owned, selection, equip, isActive, opener, extras = null }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'bc-gear-wheel bc-gear-picker';
  dialog.setAttribute('aria-labelledby','bcGearTitle');
  const header = document.createElement('header');
  const title = document.createElement('h2'); title.id = 'bcGearTitle'; title.textContent = 'Wanted gear';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  header.append(title, close);
  const note = document.createElement('p'); note.className = 'bc-gear-note'; note.textContent = 'Practice loaner only. No purchases or permanent inventory.';
  const ring = document.createElement('div'); ring.className = 'bc-gear-ring';
  const hint = document.createElement('p'); hint.className = 'bc-gear-hint';
  hint.textContent = 'Hold Gear, slide toward a slot, and release. Slide back to cancel.';
  dialog.append(header, note, ring, hint);
  // Optional INFAMOUS gear actions (armor plate, ammo pack, vehicles). Supplied by the caller; absent = unchanged wheel.
  const extrasBox = document.createElement('div'); extrasBox.className = 'bc-gear-extras'; extrasBox.hidden = true;
  if (extras) dialog.append(extrasBox);
  document.body.append(dialog);

  let timer = null, drag = null, slots = [], buttons = [], suppressClickUntil = 0, suppressedPointer = null;
  function endDrag() {
    if (!drag) return;
    const {id} = drag;
    drag = null;
    for (const b of buttons) b.removeAttribute('data-drag-target');
    if (opener.hasPointerCapture?.(id)) opener.releasePointerCapture(id);
  }
  function preview(e) {
    const i = gearSlotAt(e.clientX - drag.x, e.clientY - drag.y, slots.length);
    if (i >= 0) drag.moved = true;
    drag.slot = i;
    buttons.forEach((b, j) => b.toggleAttribute('data-drag-target', i === j));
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
  function open(previewOnly=false) {
    if (!isActive() || dialog.open || document.querySelector('dialog[open]') ||
        document.body.classList.contains('gm-open')) return;
    ring.replaceChildren();
    slots = [...visibleGear(catalog,owned()), {id:null,label:'Empty hands'}];
    ring.dataset.slots=String(slots.length);
    if (extras) {
      const items = extras() || [];
      extrasBox.hidden = !items.length;
      extrasBox.replaceChildren(...items.map(item => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = item.label;
        if (item.title) b.title = item.title;
        if (item.disabled) b.disabled = true;
        if (item.pressed !== undefined) b.setAttribute('aria-pressed', String(!!item.pressed));
        b.addEventListener('click', () => { item.act?.(); dialog.close(); });
        return b;
      }));
    }
    buttons = slots.map((item,i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = item.label;
      const a = i * 2 * Math.PI / slots.length;
      b.style.setProperty('--gear-x', (50 + Math.sin(a)*31)+'%');
      b.style.setProperty('--gear-y', (50 - Math.cos(a)*28)+'%');
      b.setAttribute('aria-pressed', String(selection() === item.id));
      b.addEventListener('click', () => choose(item.id));
      ring.append(b);
      return b;
    });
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
    (buttons.find(b=>b.getAttribute('aria-pressed')==='true') || buttons[0]).focus({preventScroll:true});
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
    if(e.pointerType!=='touch' || !e.isPrimary || drag || !open(true)) return;
    e.preventDefault();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,slot:-1};
    opener.setPointerCapture?.(e.pointerId);
  });
  // Listen in capture phase so dragging across the modal/backdrop stays one gesture.
  document.addEventListener('pointermove',e=>{
    if(drag?.id===e.pointerId){e.preventDefault();preview(e);}
  },{capture:true,passive:false});
  document.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId)return;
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
    }
  }};
}
