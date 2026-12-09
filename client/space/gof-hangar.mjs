// Outfitting bay (Galaxy on Fire 2 HD-style hangar): rotating 3D hull preview, per-hull stat bars with compare-to-current,
// core systems (the frontier's weapon / shield / booster / mining laser items) and equipment bays (gof-hangar-core.mjs
// modules), buy / sell / equip with Orbital Frontier credits. Opened from the ISS Hangar sheet (space-fleet-ui.mjs).
// Phone-first: one full-height sheet, 44 px targets, the preview is its own small WebGL canvas that exists only while the
// bay is open (disposed + context released on close), so the City/space renderer gets no new lights or programs.
// Kill switch ?gofhangar=0 (the sheet's Outfit buttons disappear). Test hook ?gofhangartest=1 → window.__gofHangar.
import * as THREE from 'three';
import { ITEMS, fitItem, getShipStats } from './pilot-market.mjs';
import { chooseShip } from '../js/space-last-ship.mjs';
import { HULL_SPECS, HULL_IDS, CLASSES, CATEGORIES, CATEGORY_IDS, MODULES, CORE, CORE_SLOTS, BAR_MAX, BAR_LABEL, GOF_HANGAR_ON,
  cleanHangar, storedHangar, saveHangar, baysOf, spare, bonusFor, buyModule, sellModule, fitModule, bayFor, buyCore, card, coreTier, sellPrice } from './gof-hangar-core.mjs';
import { createShipFx } from './gof-hangar-fx.mjs';
import { loadShipModels, HULL_MODEL } from './space-ship-models.mjs';

const fmt = n => Math.round(n).toLocaleString('en-US');
const TEST = (() => { try { const q = new URLSearchParams(location.search); return q.get('gofhangartest') === '1' || q.get('debug') === '1'; } catch { return false; } })();
const CSS = `
#bcGofHangar{position:fixed;inset:0;z-index:62;display:flex;justify-content:center;align-items:flex-end;background:#02060acc;pointer-events:auto}
#bcGofHangar[hidden]{display:none}
#bcGofHangar .gh{box-sizing:border-box;width:min(600px,100vw);height:min(100dvh,860px);display:flex;flex-direction:column;background:linear-gradient(#0b1722 0%,#08111a 40%,#060c12 100%);border:1px solid #3d6f86;border-bottom:0;border-radius:16px 16px 0 0;color:#dff3ff;font:500 13px/1.3 system-ui;padding-bottom:env(safe-area-inset-bottom);overflow:hidden}
#bcGofHangar header{display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top) + 8px) 12px 6px}
#bcGofHangar header h2{margin:0;flex:1;min-width:0;font:800 15px system-ui;letter-spacing:.08em;text-transform:uppercase;color:#9fe6ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcGofHangar .cr{font:700 13px ui-monospace,monospace;color:#ffc46a;white-space:nowrap}
#bcGofHangar button{min-height:44px;min-width:44px;padding:4px 12px;border-radius:10px;border:1px solid #3d7890;background:#10293a;color:#e6f7ff;font:700 12.5px system-ui;cursor:pointer;touch-action:manipulation}
#bcGofHangar button:disabled{opacity:.4;cursor:default}
#bcGofHangar button.pri{background:#ff9a3c;border-color:#ffc27a;color:#1b0d02}
#bcGofHangar .pv{position:relative;flex:none;height:clamp(130px,24dvh,230px);margin:0 10px;border-radius:12px;overflow:hidden;background:radial-gradient(ellipse at 50% 85%,#1e4a63 0%,#0a1824 55%,#050b11 100%);border:1px solid #23485b}
#bcGofHangar .pv::after{content:'';position:absolute;left:12%;right:12%;bottom:10%;height:16%;border-radius:50%;border:1px solid #5fd3ff55;box-shadow:0 0 24px #4fc8ff33;pointer-events:none}
#bcGofHangar .pv canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
#bcGofHangar .pv .lbl{position:absolute;left:10px;top:8px;pointer-events:none}
#bcGofHangar .pv .lbl b{display:block;font:800 15px system-ui;letter-spacing:.03em}#bcGofHangar .pv .lbl small{color:#9cc6d8}
#bcGofHangar .pv .fly{position:absolute;right:8px;top:8px}
#bcGofHangar .hulls{display:flex;gap:6px;overflow-x:auto;padding:8px 10px 4px;scrollbar-width:none;flex:none}
#bcGofHangar .hulls button{flex:none;font-size:12px}#bcGofHangar .hulls button[aria-pressed=true]{background:#1d4e66;border-color:#9fe6ff}
#bcGofHangar .bars{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;padding:4px 14px 6px;flex:none;font-size:11.5px}
#bcGofHangar .st{min-width:0}#bcGofHangar .st p{display:flex;justify-content:space-between;gap:4px;margin:0 0 2px;color:#9cc6d8;white-space:nowrap}
#bcGofHangar .st em{font-style:normal;font:700 11.5px ui-monospace,monospace;color:#e6f7ff}
#bcGofHangar .st em i{font-style:normal;margin-left:3px}#bcGofHangar .st em i.up{color:#7dff9e}#bcGofHangar .st em i.dn{color:#ff7b6b}
#bcGofHangar .bar{position:relative;height:6px;border-radius:3px;background:#ffffff14;overflow:hidden}
#bcGofHangar .bar b,#bcGofHangar .bar u{position:absolute;left:0;top:0;bottom:0;border-radius:3px}
#bcGofHangar .bar b{background:linear-gradient(90deg,#3fa9d6,#8fe8ff);width:var(--v)}#bcGofHangar .bar u{background:#7dff9e99;width:var(--n);text-decoration:none}#bcGofHangar .bar u.dn{background:#ff7b6b99}
#bcGofHangar .tabs{display:flex;gap:6px;padding:4px 10px 6px;flex:none;border-top:1px solid #1d3a4a}
#bcGofHangar .tabs button{flex:1}#bcGofHangar .tabs button[aria-pressed=true]{background:#1d4e66;border-color:#9fe6ff}
#bcGofHangar .list{flex:1;min-height:0;overflow:auto;overflow-x:hidden;overscroll-behavior:contain;padding:2px 10px 10px;display:grid;grid-template-columns:minmax(0,1fr);gap:6px;align-content:start}
#bcGofHangar .slot,#bcGofHangar .item{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:10px;background:#0e1f2c;border:1px solid #1c3b4c;min-height:44px}
#bcGofHangar .item[aria-selected=true]{border-color:#ffc46a;background:#1a2a33}
#bcGofHangar .ic{flex:none;width:34px;height:34px;border-radius:8px;display:grid;place-items:center;font:800 17px system-ui;background:#132f40;color:#9fe6ff}
#bcGofHangar .tx{flex:1;min-width:0}#bcGofHangar .tx b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#bcGofHangar .tx small{display:block;color:#9cc6d8;font-size:11.5px}
#bcGofHangar .cls{display:inline-block;margin-right:5px;padding:0 5px;border-radius:5px;font:800 10.5px/1.6 system-ui;color:#061018;background:var(--c)}
#bcGofHangar .ac{display:flex;gap:5px;flex:none}
#bcGofHangar .cats{display:flex;gap:5px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}#bcGofHangar .cats button{flex:none;font-size:12px}#bcGofHangar .cats button[aria-pressed=true]{background:#1d4e66;border-color:#9fe6ff}
#bcGofHangar .note{color:#9cc6d8;font-size:12px;padding:2px 2px}
#bcGofHangar .msg{flex:none;min-height:18px;padding:2px 14px 6px;color:#ffd38a;font-size:12.5px}
@media (max-height:640px){#bcGofHangar .pv{height:clamp(110px,21dvh,150px)}#bcGofHangar .bars{gap:2px 12px}#bcGofHangar .hulls{padding-top:6px}}
@media (prefers-reduced-motion:reduce){#bcGofHangar .gh{transition:none}}
`;

let ui = null;
export function hangarOpen() { return !!ui?.open; }
export function closeHangar() { ui?.close(); }

// ctx = { frontier (pilot-game api: market, setMarket, wing), onShipChange?, onClose? }
export function openHangar(ctx, { hull = null } = {}) {
  if (!GOF_HANGAR_ON) return null;
  if (!ui) ui = build();
  ui.show(ctx, hull);
  return ui.api;
}

function build() {
  const st = document.createElement('style'); st.id = 'bcGofHangarCss'; st.textContent = CSS; document.head.append(st);
  const root = document.createElement('div'); root.id = 'bcGofHangar'; root.hidden = true;
  root.innerHTML = `<section class="gh" role="dialog" aria-modal="true" aria-labelledby="bcGhTitle"><header><h2 id="bcGhTitle">Outfitting bay</h2><span class="cr"></span><button type="button" class="x" aria-label="Close outfitting bay">Close</button></header>
<div class="pv"><canvas aria-label="Ship preview (drag to turn)"></canvas><div class="lbl"><b></b><small></small></div><span class="fly"></span></div>
<div class="hulls" role="toolbar" aria-label="Your hulls"></div><div class="bars" aria-label="Ship stats"></div>
<div class="tabs"><button type="button" data-t="bays">Equipment</button><button type="button" data-t="core">Systems</button><button type="button" data-t="shop">Shop</button></div>
<div class="list"></div><p class="msg" role="status"></p></section>`;
  document.body.append(root);
  for (const ev of ['pointerdown', 'touchstart', 'click', 'keydown', 'wheel']) root.addEventListener(ev, e => e.stopPropagation());
  const $ = s => root.querySelector(s);
  const crEl = $('.cr'), lbl = $('.lbl b'), lblS = $('.lbl small'), flyEl = $('.fly'), hullsEl = $('.hulls'), barsEl = $('.bars'), list = $('.list'), msg = $('.msg'), canvas = $('canvas');
  let ctx = null, open = false, hull = 'cb1', tab = 'bays', cat = 'armor', pick = null, pickBay = -1;
  const F = () => ctx.frontier;
  const market = () => F().market;
  const hangar = () => storedHangar() || cleanHangar(null);
  const say = t => { msg.textContent = t || ''; };
  $('.x').addEventListener('click', () => api.close());
  root.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; pick = null; pickBay = -1; say(''); render(); }));
  addEventListener('keydown', e => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); api.close(); } }, true);

  const commit = (r, text) => {
    if (!r.ok) { say(r.reason); render(); return false; }
    if (r.hangar && hull === market().ship) {   // never let a removed cargo expansion strand cargo (createMarketState would drop it)
      const s = getShipStats(r.market || market(), cleanHangar(r.hangar));
      if (s.cargoUsed > s.cargoLimit) { say('Unload some cargo first: the hold would be too small.'); render(); return false; }
    }
    if (r.hangar) saveHangar(r.hangar);
    if (r.market && r.market !== market()) F().setMarket(r.market); else F().setMarket(market());   // re-derives stats (bonuses)
    ctx.onShipChange?.(); say(typeof text === 'function' ? text(r) : text); render(); return true;
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (label, fn, opts = {}) => { const b = el('button', opts.cls || '', label); b.type = 'button'; b.disabled = !!opts.disabled; if (opts.label) b.setAttribute('aria-label', opts.label); b.addEventListener('click', fn); return b; };
  const clsBadge = tier => { const c = CLASSES[tier - 1] || CLASSES[0], s = el('span', 'cls', c.short); s.style.setProperty('--c', c.color); s.title = c.name; return s; };
  const ownedHulls = () => HULL_IDS.filter(id => market().inventory[id] === 1);

  function renderBars() {
    const cand = pick?.module ? { module: pick.module } : pick?.item ? { item: ITEMS[pick.item] } : null;
    const c = card(getShipStats, market(), hangar(), hull, cand);
    barsEl.replaceChildren();
    for (const r of c.rows) {
      const bar = el('div', 'bar'), b = el('b'), u = el('u');
      const show = (k, v) => k === 'handling' || k === 'boost' ? '×' + (+v).toFixed(2) : fmt(v);
      b.style.setProperty('--v', (r.frac * 100).toFixed(1) + '%');
      if (r.delta) { u.style.setProperty('--n', (Math.max(r.frac, r.nextFrac) * 100).toFixed(1) + '%'); if (r.delta < 0) { u.className = 'dn'; b.style.setProperty('--v', (r.nextFrac * 100).toFixed(1) + '%'); } bar.append(u); }
      bar.append(b);
      const em = el('em', '', show(r.id, r.value));
      if (r.delta) { const i = el('i', r.delta > 0 ? 'up' : 'dn', (r.delta > 0 ? '+' : '') + (r.id === 'handling' || r.id === 'boost' ? r.delta.toFixed(2) : fmt(r.delta))); em.append(i); }
      const cell = el('div', 'st'), line = el('p'); line.append(el('span', '', BAR_LABEL[r.id]), em); cell.dataset.stat = r.id; cell.append(line, bar); barsEl.append(cell);
    }
    return c;
  }
  function render() {
    if (!open) return;
    const m = market(), h = hangar(), spec = HULL_SPECS[hull], it = ITEMS[hull];
    crEl.textContent = `${fmt(m.credits)} cr`;
    lbl.textContent = it.name; lblS.textContent = `${spec.role} · ${spec.hardpoints} hardpoint${spec.hardpoints > 1 ? 's' : ''} · ${spec.bays} bays · armor +${spec.armor}`;
    flyEl.replaceChildren(m.ship === hull ? el('button', '', 'Flying') : btn('Fly this', () => {
      if (it.wingSlots < (F().wing?.pilots?.length || 0)) { say('Release a named pilot first: this hull has fewer wing slots.'); return; }
      const r = fitItem(m, hull); if (!r.ok) { say(r.reason); return; }
      F().setMarket(r.state); chooseShip(localStorage, hull); ctx.onShipChange?.(); say(`${it.name} ready. Systems at full.`); render();
    }));
    if (m.ship === hull) flyEl.firstChild.disabled = true;
    hullsEl.replaceChildren(...ownedHulls().map(id => { const b = btn(ITEMS[id].name.split(' ')[0] + (m.ship === id ? ' ●' : ''), () => { hull = id; pick = null; pickBay = -1; say(''); render(); }, { label: ITEMS[id].name + (m.ship === id ? ' (flying)' : '') }); b.setAttribute('aria-pressed', String(id === hull)); return b; }));
    root.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === tab)));
    renderBars();
    list.replaceChildren();
    if (tab === 'bays') renderBays(h); else if (tab === 'core') renderCore(m); else renderShop(m, h);
    preview.update();
  }
  function moduleRow(id, { inBay = -1 } = {}) {
    const mo = MODULES[id], c = CATEGORIES[mo.cat], h = hangar(), m = market(), have = spare(h, id), cur = baysOf(h, hull)[inBay >= 0 ? inBay : bayFor(h, hull, mo.cat)];
    const r = el('div', 'item'); r.dataset.module = id; r.setAttribute('aria-selected', String(pick?.module === id));
    r.append(el('span', 'ic', c.icon));
    const tx = el('div', 'tx'), b = el('b'); b.append(clsBadge(mo.tier), document.createTextNode(mo.name)); tx.append(b);
    const val = c.pct ? `+${Math.round(mo.value * 100)}${c.unit}` : `+${mo.value}${c.unit}`;
    tx.append(el('small', '', `${c.name} · ${val} · ${have > 0 ? `${have} spare` : `${fmt(mo.price)} cr`}${cur === id ? ' · fitted' : ''}`)); r.append(tx);
    const ac = el('div', 'ac'), bay = inBay >= 0 ? inBay : bayFor(h, hull, mo.cat);
    if (cur === id) ac.append(btn('Unequip', () => commit(fitModule(h, m, hull, bay, null), `${mo.name} moved to storage.`)));
    else if (have > 0) ac.append(btn('Equip', () => commit(fitModule(h, m, hull, bay, id), x => `${mo.name} fitted${x.replaced ? ` (replaced ${MODULES[x.replaced].name})` : ''}.`), { disabled: bay < 0, cls: 'pri' }));
    else ac.append(btn(`Buy ${fmt(mo.price)}`, () => {
      const r1 = buyModule(h, m, id); if (!r1.ok) { say(r1.reason); return; }
      const at = bayFor(r1.hangar, hull, mo.cat);
      const r2 = at >= 0 ? fitModule(r1.hangar, r1.market, hull, at, id) : { ok: true, hangar: r1.hangar, market: r1.market };
      commit(r2.ok ? { ...r2, market: r1.market } : r1, at >= 0 && r2.ok ? `Bought and fitted ${mo.name} for ${fmt(mo.price)} cr.` : `Bought ${mo.name}. No free bay: it is in storage.`);
    }, { disabled: m.credits < mo.price, cls: 'pri' }));
    if (have > 0 && cur !== id) ac.append(btn(`Sell ${fmt(sellPrice(id))}`, () => commit(sellModule(h, m, id), x => `Sold for ${fmt(x.total)} cr.`)));
    r.append(ac);
    r.addEventListener('click', e => { if (e.target.closest('button')) return; pick = pick?.module === id ? null : { module: id }; render(); });
    return r;
  }
  function renderBays(h) {
    const bays = baysOf(h, hull);
    list.append(el('p', 'note', `${ITEMS[hull].name} has ${bays.length} equipment bays. One module of each type per hull; modules stay with the hull.`));
    bays.forEach((id, i) => {
      const r = el('div', 'slot'); r.dataset.bay = i;
      if (id) { const mo = MODULES[id], c = CATEGORIES[mo.cat]; r.append(el('span', 'ic', c.icon)); const tx = el('div', 'tx'), b = el('b'); b.append(clsBadge(mo.tier), document.createTextNode(mo.name)); tx.append(b, el('small', '', c.name)); r.append(tx); }
      else { r.append(el('span', 'ic', '+')); const tx = el('div', 'tx'); tx.append(el('b', '', `Bay ${i + 1} · empty`), el('small', '', 'Tap to browse modules')); r.append(tx); }
      const ac = el('div', 'ac');
      ac.append(btn(pickBay === i ? 'Hide' : id ? 'Change' : 'Browse', () => { pickBay = pickBay === i ? -1 : i; pick = null; render(); }));
      if (id) ac.append(btn('Unequip', () => commit(fitModule(h, market(), hull, i, null), 'Moved to storage.')));
      r.append(ac); list.append(r);
      if (pickBay === i) {
        const used = new Set(bays.filter((x, j) => x && j !== i).map(x => MODULES[x].cat));
        const cats = el('div', 'cats');
        for (const k of CATEGORY_IDS) { const b = btn(CATEGORIES[k].icon + ' ' + CATEGORIES[k].name, () => { cat = k; render(); }, { disabled: used.has(k) && !(id && MODULES[id].cat === k) }); b.setAttribute('aria-pressed', String(cat === k)); cats.append(b); }
        list.append(cats);
        if (used.has(cat) && !(id && MODULES[id].cat === cat)) list.append(el('p', 'note', `${CATEGORIES[cat].name} is already fitted in another bay. Equipping here moves it.`));
        list.append(el('p', 'note', CATEGORIES[cat].blurb));
        for (let t = 1; t <= 4; t++) list.append(moduleRow(`${cat}-${t}`, { inBay: i }));
      }
    });
    const stored = Object.keys(h.owned).filter(id => spare(h, id) > 0);
    if (stored.length) { list.append(el('p', 'note', 'In storage')); for (const id of stored) list.append(moduleRow(id)); }
  }
  function renderCore(m) {
    const spec = HULL_SPECS[hull];
    list.append(el('p', 'note', `Core systems move with you between hulls. ${ITEMS[hull].name}: ${spec.hardpoints} weapon hardpoint${spec.hardpoints > 1 ? 's' : ''}.`));
    for (const slot of CORE_SLOTS) {
      const C = CORE[slot], fitted = m.fitted[slot];
      list.append(el('p', 'note', `${C.icon} ${C.name}: ${fitted ? ITEMS[fitted].name : 'none'}`));
      // every frontier item for this slot, cheapest first (new weapon types from the combat work appear automatically)
      const ids = Object.values(ITEMS).filter(x => x.slot === slot).sort((a, b) => a.price - b.price).map(x => x.id);
      for (const [k, id] of ids.entries()) {
        const it = ITEMS[id], ownIt = m.inventory[id] === 1, on = fitted === id, tier = Math.min(4, coreTier(id) || k + 1);
        const r = el('div', 'item'); r.dataset.item = id; r.setAttribute('aria-selected', String(pick?.item === id));
        r.append(el('span', 'ic', C.icon));
        const tx = el('div', 'tx'), b = el('b'); b.append(clsBadge(tier), document.createTextNode(it.name)); tx.append(b);
        tx.append(el('small', '', `${slot === 'boost' ? '×' + it.power : '+' + it.power}${C.unit.replace(/^× ?/, ' ')} · ${on ? 'fitted' : ownIt ? 'owned' : fmt(it.price) + ' cr'}`)); r.append(tx);
        const ac = el('div', 'ac');
        if (on) ac.append(el('button', '', 'Fitted')), ac.lastChild.disabled = true;
        else if (ownIt) ac.append(btn('Equip', () => { const x = fitItem(m, id); commit(x.ok ? { ok: true, market: x.state } : x, `${it.name} fitted.`); }, { cls: 'pri' }));
        else ac.append(btn(`Buy ${fmt(it.price)}`, () => { const x = buyCore(m, it); if (!x.ok) { say(x.reason); return; } const y = fitItem(x.market, id); commit({ ok: true, market: y.ok ? y.state : x.market }, `Bought and fitted ${it.name} for ${fmt(it.price)} cr.`); }, { cls: 'pri', disabled: m.credits < it.price }));
        r.append(ac);
        r.addEventListener('click', e => { if (e.target.closest('button')) return; pick = pick?.item === id ? null : { item: id }; render(); });
        list.append(r);
      }
    }
  }
  function renderShop(m, h) {
    const cats = el('div', 'cats');
    for (const k of CATEGORY_IDS) { const b = btn(CATEGORIES[k].icon + ' ' + CATEGORIES[k].name, () => { cat = k; pick = null; render(); }); b.setAttribute('aria-pressed', String(cat === k)); cats.append(b); }
    list.append(cats, el('p', 'note', CATEGORIES[cat].blurb + ' Tap an item to compare with your current fit.'));
    for (let t = 1; t <= 4; t++) list.append(moduleRow(`${cat}-${t}`));
  }

  // ---------- 3D preview: its own small renderer, only while open
  const preview = (() => {
    let R = null, scene, cam, holder, fx, raf = 0, yaw = .6, drag = null, shown = '', models = null, cb1 = null, last = 0, lo = false;
    function start() {
      if (R) return;
      lo = !!(globalThis.__city?.MOBILE || globalThis.__city?.TIER === 'low' || matchMedia?.('(pointer:coarse)').matches);
      try { R = new THREE.WebGLRenderer({ canvas, antialias: !lo, alpha: true, powerPreference: 'low-power' }); } catch { R = null; return; }
      R.setPixelRatio(Math.min(devicePixelRatio || 1, lo ? 1.5 : 2));
      R.outputColorSpace = THREE.SRGBColorSpace;
      scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1, .1, 400);
      scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x1a2630, 1.6));
      const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
      const rim = new THREE.DirectionalLight(0x6fd0ff, 1.4); rim.position.set(-4, 2, -5); scene.add(rim);
      holder = new THREE.Group(); scene.add(holder);
      fx = createShipFx({ THREE, layer: 0, lowTier: lo }); holder.add(fx.group);
      loadShipModels({ lo }).then(x => { models = x.models; shown = ''; update(); }).catch(() => {});
      canvas.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
      raf = requestAnimationFrame(tick);
    }
    function down(e) { drag = { x: e.clientX, yaw }; }
    function move(e) { if (drag) yaw = drag.yaw + (e.clientX - drag.x) * .012; }
    function up() { drag = null; }
    function stop() {
      cancelAnimationFrame(raf); raf = 0;
      canvas.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (!R) return;
      fx?.dispose(); holder?.clear();
      R.dispose(); R.forceContextLoss?.(); R = null; shown = ''; fx = null;
    }
    function hullObject(id) {
      if (id === 'cb1') {
        if (!cb1) { cb1 = 'loading'; import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync(new URL('../assets/space/cb1-lod.gltf', import.meta.url).href))
          .then(g => { cb1 = g.scene; const b = new THREE.Box3().setFromObject(cb1), c = b.getCenter(new THREE.Vector3()); cb1.position.sub(c); const w = new THREE.Group(); w.add(cb1); cb1 = w; cb1.userData.len = b.max.z - b.min.z; shown = ''; update(); })
          .catch(() => { cb1 = null; }); }
        return cb1 && cb1 !== 'loading' ? cb1 : null;
      }
      const mm = models?.get(HULL_MODEL[id] || id); if (!mm) return null;
      const o = new THREE.Mesh(mm.geometry, mm.material); o.userData.len = mm.length; return o;
    }
    function update() {
      if (!R) return;
      const m = market(), h = hangar(), b = bonusFor(h, hull);
      const boost = pick?.item && ITEMS[pick.item].slot === 'boost' ? pick.item : m.fitted.boost;
      const shieldItem = pick?.item && ITEMS[pick.item].slot === 'shield' ? pick.item : m.fitted.shield;
      const pm = pick?.module ? MODULES[pick.module] : null;
      const key = hull;
      if (shown !== key) {
        const o = hullObject(hull);
        holder.children.filter(c => c !== fx.group).forEach(c => holder.remove(c));
        if (o) { holder.add(o); shown = key; const L = Math.max(6, o.userData.len || 14); cam.position.set(0, L * .55, L * 2.05); cam.lookAt(0, -L * .04, 0); holder.userData.len = L; }
      }
      fx.set({ boost, shieldItem, shieldTier: pm?.cat === 'shieldcap' ? pm.tier : b.shieldTier, drones: pm?.cat === 'drone' ? pm.tier : b.drones, length: holder.userData.len || 14 });
    }
    function tick(t) {
      raf = requestAnimationFrame(tick);
      if (!R || document.hidden) return;
      const dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
      const w = canvas.clientWidth, hh = canvas.clientHeight; if (!w || !hh) return;
      if (canvas.width !== Math.round(w * R.getPixelRatio()) || canvas.height !== Math.round(hh * R.getPixelRatio())) { R.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); }
      if (!drag) yaw += dt * .35;
      holder.rotation.set(-.12, yaw, 0);
      fx.frame(dt, .55);
      R.render(scene, cam);
    }
    return { start, stop, update, get on() { return !!R; }, info: () => R ? { programs: R.info.programs?.length || 0, calls: R.info.render.calls, hull: shown, fx: fx?.stats() } : null };
  })();

  const api = {
    get isOpen() { return open; },
    close() { if (!open) return; open = false; root.hidden = true; preview.stop(); document.body.classList.remove('bc-gof-hangar'); const cb = ctx?.onClose; cb?.(); },
    render,
    state: () => ({ open, hull, tab, cat, pick, market: market(), hangar: hangar(), bonus: bonusFor(hangar(), hull), stats: getShipStats({ ...market(), ship: hull }), preview: preview.info() }),
    select(id) { if (market().inventory[id] === 1) { hull = id; pick = null; render(); } return hull; },
    tab(t) { tab = t; pick = null; pickBay = -1; render(); },
    browse(bay, k) { tab = 'bays'; pickBay = bay; if (k) cat = k; render(); },
    pick(p) { pick = p; render(); },
  };
  return {
    api, get open() { return open; }, close: api.close,
    show(c, h) {
      ctx = c; open = true; root.hidden = false; document.body.classList.add('bc-gof-hangar');
      const owned = ownedHulls(); hull = h && owned.includes(h) ? h : owned.includes(market().ship) ? market().ship : owned[0] || 'cb1';
      say(''); pick = null; pickBay = -1; preview.start(); render();
      if (TEST) window.__gofHangar = api;
      $('.x').focus({ preventScroll: true });
    },
  };
}
