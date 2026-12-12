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

export function makeCityGearWheel({ catalog, owned, selection, equip, isActive, opener }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'bc-gear-wheel';
  dialog.setAttribute('aria-labelledby','bcGearTitle');
  const header = document.createElement('header');
  const title = document.createElement('h2'); title.id = 'bcGearTitle'; title.textContent = 'Wanted gear';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  header.append(title, close);
  const note = document.createElement('p'); note.textContent = 'Practice loaner only. No purchases or permanent inventory.';
  const ring = document.createElement('div'); ring.className = 'bc-gear-ring';
  const clear = document.createElement('button'); clear.type = 'button'; clear.textContent = 'Empty hands';
  clear.addEventListener('click', () => choose(null));
  dialog.append(header, note, ring, clear);
  document.body.append(dialog);

  let timer = null;
  const stopHold = () => { if(timer !== null) { clearTimeout(timer); timer = null; } };

  function choose(id) {
    if (!isActive() || (id !== null && !visibleGear(catalog,owned()).some(item => item.id === id))) {
      dialog.close();
      return;
    }
    equip(id);
    dialog.close();
  }
  function open() {
    if (!isActive() || dialog.open || document.querySelector('dialog[open]') ||
        document.body.classList.contains('gm-open')) return;
    ring.replaceChildren();
    const items = visibleGear(catalog,owned());
    if (!items.length) {
      const empty = document.createElement('p'); empty.textContent = 'No gear available';
      ring.append(empty);
    }
    ring.dataset.slots=String(items.length);
    items.forEach((item,i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = item.label;
      const a = i * 2 * Math.PI / items.length;
      b.style.setProperty('--gear-x', (50 + Math.sin(a)*31)+'%');
      b.style.setProperty('--gear-y', (50 - Math.cos(a)*28)+'%');
      b.setAttribute('aria-pressed', String(selection() === item.id));
      b.addEventListener('click', () => choose(item.id));
      ring.append(b);
    });
    dialog.showModal();
    (ring.querySelector('[aria-pressed="true"]') || ring.querySelector('button') || clear).focus();
  }
  opener.addEventListener('click',open);
  dialog.addEventListener('close',() => { if(isActive()) opener.focus({preventScroll:true}); });
  dialog.addEventListener('keydown',e => {
    e.stopPropagation();
    if (!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)) return;
    const buttons = [...ring.querySelectorAll('button'),clear];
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
  window.addEventListener('blur',stopHold);
  return { update() {
    if(!isActive()) {
      stopHold();
      if(dialog.open)dialog.close();
    }
  }};
}
