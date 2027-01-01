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
import { P2 } from './polish2.mjs';
import { loadShipModels, HULL_MODEL } from './space-ship-models.mjs';
import { paintPortrait, shipLoTier } from './ship-portraits.mjs';
import { SHIPYARD_ON, LINES, YARD_HULLS, yardEntry, upgradePath, specLine, tierLabel, buyHull } from './ship-yard-core.mjs';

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
#bcGofHangar .hulls button{display:flex;align-items:center;gap:5px;padding:2px 9px 2px 3px}#bcGofHangar .hulls .pt{width:44px;height:28px}
#bcGofHangar .pt{flex:none;display:block;border-radius:6px;background-color:#0a1824}
#bcGofHangar .yline{margin:6px 2px 0;font:800 11px system-ui;letter-spacing:.08em;text-transform:uppercase;color:#7fb8cc;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}#bcGofHangar .yline small{font:500 11px system-ui;letter-spacing:0;text-transform:none;color:#8fb0bd}
#bcGofHangar .yard{display:flex;align-items:center;gap:8px;padding:5px 8px 5px 5px;border-radius:10px;background:#0e1f2c;border:1px solid #1c3b4c;min-height:56px}
#bcGofHangar .yard[aria-selected=true]{border-color:#9fe6ff;background:#12293a}#bcGofHangar .yard .pt{width:78px;height:48px}
#bcGofHangar .yard .tx small i{font-style:normal}#bcGofHangar .yard .tx small i.up{color:#7dff9e}#bcGofHangar .yard .tx small i.dn{color:#ff9b8b}
#bcGofHangar .tier{display:inline-block;margin-left:5px;padding:0 5px;border-radius:5px;font:800 10px/1.6 system-ui;color:#061018;background:#9fe6ff}
#bcGofHangar .trk{padding:6px 8px;border-radius:10px;background:#0e1f2c;border:1px solid #1c3b4c;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:center}
#bcGofHangar .trk b{font-size:12.5px}#bcGofHangar .trk small{display:block;color:#9cc6d8;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcGofHangar .pips{grid-column:1/-1;display:flex;gap:3px}#bcGofHangar .pips i{flex:1;height:5px;border-radius:3px;background:#ffffff18}#bcGofHangar .pips i.on{background:linear-gradient(90deg,#3fa9d6,#8fe8ff)}#bcGofHangar .pips i.gap{flex:none;width:6px;background:none}
#bcGofHangar .tabs button{padding:4px 2px;min-width:0;white-space:nowrap;font-size:12px}
@media (max-width:360px){#bcGofHangar .tabs{gap:4px}#bcGofHangar .tabs button{font-size:11px;padding:4px 1px}}
/* Ships / Upgrade tabs on a phone: shorter preview + 4-up bars so the list gets the room */
#bcGofHangar[data-tab=yard] .pv,#bcGofHangar[data-tab=path] .pv{height:clamp(104px,17dvh,190px)}
#bcGofHangar[data-tab=yard] .bars,#bcGofHangar[data-tab=path] .bars{grid-template-columns:repeat(4,minmax(0,1fr));gap:2px 8px;font-size:10.5px}
#bcGofHangar[data-tab=yard] .st p,#bcGofHangar[data-tab=path] .st p{flex-direction:column;gap:0}#bcGofHangar[data-tab=yard] .st em,#bcGofHangar[data-tab=path] .st em{font-size:11px}
#bcGofHangar .msg{flex:none;margin:0;min-height:18px;padding:2px 14px 6px;color:#ffd38a;font-size:12.5px}
@media (max-height:640px){#bcGofHangar .pv{height:clamp(110px,21dvh,150px)}#bcGofHangar .bars{gap:2px 12px}#bcGofHangar .hulls{padding-top:6px}}
@media (prefers-reduced-motion:reduce){#bcGofHangar .gh{transition:none}}
`;

let ui = null;
export function hangarOpen() { return !!ui?.open; }
export function closeHangar() { ui?.close(); }

// ctx = { frontier (pilot-game api: market, setMarket, wing), onShipChange?, onClose? }
export function openHangar(ctx, { hull = null, tab = null } = {}) {
  if (!GOF_HANGAR_ON) return null;
  if (!ui) ui = build();
  ui.show(ctx, hull, tab);
  return ui.api;
}

function build() {
  const st = document.createElement('style'); st.id = 'bcGofHangarCss'; st.textContent = CSS; document.head.append(st);
  const root = document.createElement('div'); root.id = 'bcGofHangar'; root.hidden = true;
  root.innerHTML = `<section class="gh" role="dialog" aria-modal="true" aria-labelledby="bcGhTitle"><header><h2 id="bcGhTitle">Hangar</h2><span class="cr"></span><button type="button" class="x" aria-label="Close outfitting bay">Close</button></header>
<div class="pv"><canvas aria-label="Ship preview (drag to turn)"></canvas><div class="lbl"><b></b><small></small></div><span class="fly"></span></div>
<div class="hulls" role="toolbar" aria-label="Your hulls"></div><div class="bars" aria-label="Ship stats"></div>
<div class="tabs">${SHIPYARD_ON ? '<button type="button" data-t="yard">Ships</button><button type="button" data-t="path">Upgrade</button>' : ''}<button type="button" data-t="bays">Bays</button><button type="button" data-t="core">Systems</button><button type="button" data-t="shop">Shop</button></div>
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
  const owns = id => market().inventory[id] === 1;
  // buy a hull here (Ships tab / preview button); same rules as the ISS list (tier-III hulls need the hull before them)
  function buyThis(id) {
    const r = buyHull(market(), id); if (!r.ok) { say(r.reason); render(); return; }
    F().setMarket(r.market); ctx.onShipChange?.(); say(`${ITEMS[id].name} bought for ${fmt(r.total)} cr. Tap Fly this to launch in it.`); render();
  }
  function flyThis(id) {
    const m = market(), it = ITEMS[id];
    if (it.wingSlots < (F().wing?.pilots?.length || 0)) { say('Release a named pilot first: this hull has fewer wing slots.'); return; }
    const r = fitItem(m, id); if (!r.ok) { say(r.reason); return; }
    F().setMarket(r.state); chooseShip(localStorage, id); ctx.onShipChange?.(); say(`${it.name} ready. Systems at full.`); render();
  }
  function render() {
    if (!open) return;
    const m = market(), h = hangar(), spec = HULL_SPECS[hull], it = ITEMS[hull], mine = owns(hull);
    crEl.textContent = `${fmt(m.credits)} cr`;
    lbl.textContent = it.name; lblS.textContent = SHIPYARD_ON ? specLine(hull) : `${spec.role} · ${spec.hardpoints} hardpoint${spec.hardpoints > 1 ? 's' : ''} · ${spec.bays} bays · armor +${spec.armor}`;
    if (m.ship === hull) { flyEl.replaceChildren(el('button', '', 'Flying')); flyEl.firstChild.disabled = true; }
    else if (mine) flyEl.replaceChildren(btn('Fly this', () => flyThis(hull), { cls: 'pri' }));
    else { const e = yardEntry(m, h, hull); flyEl.replaceChildren(btn(e.unlocked ? `Buy ${fmt(e.price)}` : `Needs ${e.requiresName.split(' ')[0]}`, () => buyThis(hull), { cls: 'pri', disabled: !e.canBuy })); }
    hullsEl.replaceChildren(...ownedHulls().map(id => {
      const b = btn('', () => { hull = id; pick = null; pickBay = -1; say(''); render(); }, { label: ITEMS[id].name + (m.ship === id ? ' (flying)' : '') });
      const pt = el('span', 'pt'); paintPortrait(pt, id); b.append(pt, document.createTextNode(ITEMS[id].name.split(' ')[0] + (m.ship === id ? ' ●' : '')));
      b.setAttribute('aria-pressed', String(id === hull)); return b; }));
    root.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === tab))); root.dataset.tab = tab;
    renderBars();
    list.replaceChildren();
    if (tab === 'yard') renderYard(m, h);
    else if (!mine) { list.append(el('p', 'note', `You don't own the ${it.name} yet. Buy it on the Ships tab (or above) to fit and upgrade it.`)); }
    else if (tab === 'path') renderPath(m, h);
    else if (tab === 'bays') renderBays(h); else if (tab === 'core') renderCore(m); else renderShop(m, h);
    preview.update();
  }
  // ---------- Ships tab: every hull by line (tier ladder), real-model portraits, compare with what you fly, buy / fly
  function renderYard(m, h) {
    for (const L of LINES) {
      const head = el('p', 'yline', L.name); head.append(el('small', '', L.hulls.map(id => ITEMS[id].name.split(' ')[0]).join(' → ') + ' · ' + L.blurb)); list.append(head);
      for (const id of L.hulls) {
        const e = yardEntry(m, h, id), r = el('div', 'yard'); r.dataset.hull = id; r.setAttribute('aria-selected', String(id === hull));
        const pt = el('span', 'pt'); paintPortrait(pt, id); r.append(pt);
        const tx = el('div', 'tx'), b = el('b', '', e.name); b.append(el('span', 'tier', 'T' + ['', 'I', 'II', 'III'][e.tier])); tx.append(b);
        const sm = el('small'), d = (v, k) => { if (!v || e.flying) return; const i = el('i', v > 0 ? 'up' : 'dn', ` ${v > 0 ? '+' : ''}${k === 'handling' ? v.toFixed(2) : fmt(v)}`); sm.append(i); };
        sm.append(`${e.clsName} · hull ${fmt(e.stats.hull)}`); d(e.delta.hull); sm.append(` · cargo ${fmt(e.stats.cargo)}`); d(e.delta.cargo); sm.append(` · ${e.hardpoints} gun${e.hardpoints === 1 ? '' : 's'} · ${e.wings} wing${e.wings === 1 ? '' : 's'}`);
        tx.append(sm);
        if (!e.owned && !e.unlocked) tx.append(el('small', '', `Unlock: own the ${e.requiresName}`));
        r.append(tx);
        const ac = el('div', 'ac');
        if (e.flying) { ac.append(el('button', '', 'Flying')); ac.lastChild.disabled = true; }
        else if (e.owned) ac.append(btn('Fly', () => flyThis(id)));
        else ac.append(btn(e.unlocked ? fmt(e.price) : 'Locked', () => buyThis(id), { cls: 'pri', disabled: !e.canBuy, label: e.unlocked ? `Buy ${e.name} for ${fmt(e.price)} credits` : `${e.name} locked` }));
        r.append(ac);
        r.addEventListener('click', ev => { if (ev.target.closest('button')) return; hull = id; pick = null; say(''); render(); });
        list.append(r);
      }
    }
    list.append(el('p', 'note', 'Tap a ship to inspect it in 3D. Bars compare it with your current systems; bay modules stay with each hull.'));
  }
  // ---------- Upgrades tab: per-system tracks (Hull, Shields, Engines, Weapons, Cargo) with one-tap next tier
  function renderPath(m, h) {
    list.append(el('p', 'note', `${ITEMS[hull].name}: upgrade one system at a time. Systems (generator, booster, gun) move with you; bay modules stay on this hull.`));
    for (const t of upgradePath(m, h, hull)) {
      const r = el('div', 'trk'); r.dataset.track = t.id;
      const tx = el('div', 'tx'), fitted = t.tiers.filter(x => x.fitted).map(x => x.name).join(' + ') || 'stock';
      tx.append(el('b', '', `${t.icon} ${t.name} · ${t.level}/${t.max}`), el('small', '', fitted)); r.append(tx);
      const ac = el('div', 'ac'), n = t.next;
      if (!n) ac.append(Object.assign(el('button', '', 'Maxed'), { disabled: true }));
      else if (n.blocked) ac.append(Object.assign(el('button', '', 'Bays full'), { disabled: true, title: 'Free a bay on the Bays tab' }));
      else ac.append(btn(n.owned ? `Fit ${n.name.split(' ')[0]}` : `${n.name.split(' ')[0]} · ${fmt(n.price)}`, () => upgradeStep(n), { cls: 'pri', disabled: !n.owned && m.credits < n.price, label: `${n.owned ? 'Fit' : 'Buy and fit'} ${n.name}` }));
      r.append(ac);
      const pips = el('div', 'pips'); let prevKind = null;
      t.tiers.forEach((x, i) => { const key = x.kind + (x.slot || x.cat); if (prevKind && prevKind !== key) pips.append(el('i', 'gap')); prevKind = key;
        const fittedAt = t.tiers.findIndex((y, j) => y.fitted && (y.kind + (y.slot || y.cat)) === key && j >= i); pips.append(el('i', fittedAt >= 0 ? 'on' : '')); });
      r.append(pips);
      r.addEventListener('click', ev => { if (ev.target.closest('button') || !n) return; pick = n.kind === 'core' ? { item: n.id } : { module: n.id }; renderBars(); });
      list.append(r);
    }
  }
  function upgradeStep(n) {
    const m = market(), h = hangar();
    if (n.kind === 'core') {
      if (n.owned) { const x = fitItem(m, n.id); commit(x.ok ? { ok: true, market: x.state } : x, `${n.name} fitted.`); return; }
      const x = buyCore(m, ITEMS[n.id]); if (!x.ok) { say(x.reason); return; }
      const y = fitItem(x.market, n.id); commit({ ok: true, market: y.ok ? y.state : x.market }, `Bought and fitted ${n.name} for ${fmt(n.price)} cr.`); return;
    }
    let base = { hangar: h, market: m };
    if (!n.owned) { const r1 = buyModule(h, m, n.id); if (!r1.ok) { say(r1.reason); return; } base = r1; }
    const r2 = fitModule(base.hangar, base.market, hull, n.bay, n.id);
    commit(r2.ok ? { ...r2, market: base.market } : r2, `${n.owned ? 'Fitted' : 'Bought and fitted'} ${n.name}.`);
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
    let R = null, scene, cam, holder, fx, bay = null, raf = 0, yaw = .6, drag = null, shown = '', models = null, cb1 = null, last = 0, lo = false;
    function start() {
      if (R) return;
      lo = shipLoTier();   // the flight's own tier test (a touch laptop used to preview the phone mesh while flying the desktop one)
      try { R = new THREE.WebGLRenderer({ canvas, antialias: !lo, alpha: true, powerPreference: 'low-power' }); } catch { R = null; return; }
      R.setPixelRatio(Math.min(devicePixelRatio || 1, lo ? 1.5 : 2));
      R.outputColorSpace = THREE.SRGBColorSpace;
      scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1, .1, 400);
      scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x1a2630, 1.6));
      const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
      const rim = new THREE.DirectionalLight(0x6fd0ff, 1.4); rim.position.set(-4, 2, -5); scene.add(rim);
      holder = new THREE.Group(); scene.add(holder);
      if (P2.hangar) bay = hangarBay(lo);   // polish pass 2 (?p2hangar=0): lit deck, contact shadow, studio reflections
      fx = createShipFx({ THREE, layer: 0, lowTier: lo }); holder.add(fx.group);
      loadShipModels({ lo }).then(x => { models = x.models; shown = ''; update(); }).catch(() => {});
      canvas.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
      raf = requestAnimationFrame(tick);
    }
    // the bay: a dark metal deck disc with a glowing pad ring + radial grid, a soft contact shadow under the hull, ACES tone
    // mapping and a RoomEnvironment reflection map (this preview's own renderer only: nothing reaches the City/space scene)
    function hangarBay(lo) {
      const objs = [], texs = [];
      R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
      let pm = null;
      try {   // studio env: dim bay dome + a few bright panels (key, cool strips, warm floor bounce), baked once by PMREM
        pm = new THREE.PMREMGenerator(R); const es = new THREE.Scene();
        es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.MeshBasicMaterial({ color: 0x0b1620, side: THREE.BackSide })));
        const pan = (c, k, w, hh, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
        pan(0xffffff, 2.2, 16, 5, 0, 30, 10); pan(0x7fd8ff, 1.4, 3, 26, -34, 8, -6); pan(0x7fd8ff, 1.4, 3, 26, 34, 8, -6); pan(0xffb070, .8, 30, 4, 0, -18, 30); pan(0xcfe8ff, .9, 20, 3, 0, 14, -40);
        scene.environment = pm.fromScene(es, .04).texture; es.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
      } catch { pm?.dispose(); pm = null; }
      const cv = document.createElement('canvas'), n = lo ? 256 : 512; cv.width = cv.height = n; const g = cv.getContext('2d'), h = n / 2;
      const rg = g.createRadialGradient(h, h, 0, h, h, h); rg.addColorStop(0, '#1a3442'); rg.addColorStop(.62, '#0c1a23'); rg.addColorStop(.9, '#071017'); rg.addColorStop(1, 'rgba(5,11,17,0)');
      g.fillStyle = rg; g.fillRect(0, 0, n, n);
      g.strokeStyle = 'rgba(120,210,255,.14)'; g.lineWidth = n / 512;
      for (let r = .16; r < .9; r += .12) { g.beginPath(); g.arc(h, h, r * h, 0, Math.PI * 2); g.stroke(); }
      for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; g.beginPath(); g.moveTo(h + Math.cos(t) * h * .16, h + Math.sin(t) * h * .16); g.lineTo(h + Math.cos(t) * h * .86, h + Math.sin(t) * h * .86); g.stroke(); }
      g.strokeStyle = 'rgba(255,170,80,.55)'; g.lineWidth = n / 170; g.setLineDash([n / 40, n / 60]); g.beginPath(); g.arc(h, h, h * .78, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      const deckT = new THREE.CanvasTexture(cv); deckT.colorSpace = THREE.SRGBColorSpace; texs.push(deckT);
      const deck = new THREE.Mesh(new THREE.CircleGeometry(1, lo ? 48 : 96), new THREE.MeshBasicMaterial({ map: deckT, transparent: true, depthWrite: false, toneMapped: false }));
      deck.rotation.x = -Math.PI / 2; deck.renderOrder = -2; scene.add(deck); objs.push(deck);
      const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d'), sr = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
      sr.addColorStop(0, 'rgba(0,0,0,.7)'); sr.addColorStop(.55, 'rgba(0,0,0,.3)'); sr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = sr; sg.fillRect(0, 0, 128, 128);
      const shT = new THREE.CanvasTexture(sc); texs.push(shT);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shT, transparent: true, depthWrite: false, toneMapped: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -1; scene.add(shadow); objs.push(shadow);
      const ring = new THREE.Mesh(new THREE.RingGeometry(.97, 1, lo ? 64 : 128), new THREE.MeshBasicMaterial({ color: 0x5fd3ff, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2; scene.add(ring); objs.push(ring);
      let t = 0;
      return {
        fit(L) { const y = -L * .2; deck.position.y = y - .02; deck.scale.setScalar(L * 1.25); shadow.position.y = y; shadow.scale.set(L * .62, L * 1.05, 1); ring.position.y = y + .01; ring.scale.setScalar(L * .98); },
        frame(dt) { t += dt; ring.material.opacity = .32 + .18 * Math.sin(t * 1.6); shadow.rotation.z = holder.rotation.y; },
        dispose() { for (const o of objs) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); } for (const x of texs) x.dispose(); scene.environment?.dispose?.(); scene.environment = null; pm?.dispose(); },
      };
    }
    function down(e) { drag = { x: e.clientX, yaw }; }
    function move(e) { if (drag) yaw = drag.yaw + (e.clientX - drag.x) * .012; }
    function up() { drag = null; }
    function stop() {
      cancelAnimationFrame(raf); raf = 0;
      canvas.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (!R) return;
      fx?.dispose(); holder?.clear(); bay?.dispose(); bay = null;
      R.dispose(); R.forceContextLoss?.(); R = null; shown = ''; fx = null;
    }
    function hullObject(id) {
      if (id === 'cb1') {
        if (!cb1) { cb1 = 'loading'; import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => { const mg = new THREE.LoadingManager(); if (lo) mg.setURLModifier(u => u.replace(/-tex\//, '-tex-512/')); return new GLTFLoader(mg).loadAsync(new URL('../assets/space/cb1.gltf', import.meta.url).href); })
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
        if (o) { holder.add(o); shown = key; const L = Math.max(6, o.userData.len || 14); cam.position.set(0, L * .55, L * 2.05); cam.lookAt(0, -L * .04, 0); holder.userData.len = L; bay?.fit(L); }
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
      bay?.frame(dt);
      R.render(scene, cam);
    }
    return { start, stop, update, get on() { return !!R; }, info: () => R ? { programs: R.info.programs?.length || 0, calls: R.info.render.calls, hull: shown, fx: fx?.stats() } : null };
  })();

  const api = {
    get isOpen() { return open; },
    close() { if (!open) return; open = false; root.hidden = true; preview.stop(); document.body.classList.remove('bc-gof-hangar'); const cb = ctx?.onClose; cb?.(); },
    render,
    state: () => ({ open, hull, tab, cat, pick, market: market(), hangar: hangar(), bonus: bonusFor(hangar(), hull), stats: getShipStats({ ...market(), ship: hull }), preview: preview.info() }),
    select(id) { if (market().inventory[id] === 1 || (SHIPYARD_ON && YARD_HULLS.includes(id))) { hull = id; pick = null; render(); } return hull; },
    tab(t) { tab = t; pick = null; pickBay = -1; render(); },
    browse(bay, k) { tab = 'bays'; pickBay = bay; if (k) cat = k; render(); },
    pick(p) { pick = p; render(); },
  };
  return {
    api, get open() { return open; }, close: api.close,
    show(c, h, t) {
      ctx = c; open = true; root.hidden = false; document.body.classList.add('bc-gof-hangar');
      const owned = ownedHulls(); hull = h && (owned.includes(h) || (SHIPYARD_ON && YARD_HULLS.includes(h))) ? h : owned.includes(market().ship) ? market().ship : owned[0] || 'cb1';
      if (t && (SHIPYARD_ON || !['yard', 'path'].includes(t))) tab = t; else if (tab === 'yard' && !owns(hull)) tab = 'yard'; else if (['yard', 'path'].includes(tab) && !SHIPYARD_ON) tab = 'bays';
      say(''); pick = null; pickBay = -1; preview.start(); render();
      if (TEST) window.__gofHangar = api;
      $('.x').focus({ preventScroll: true });
    },
  };
}
