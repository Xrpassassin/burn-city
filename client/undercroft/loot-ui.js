// Loot depth UI (Dawnmere milestone 2, part B): the paperdoll at the top of the Inventory tab, and the buy/sell vendor
// window for Brannoc (smith: rolled gear, a new stock every day) and Tilda (market: potions, ammunition, picks).
// Rules and prices live in loot.mjs (Node-tested); regard prices come from vale-story.mjs priceMul. Gold only: no real
// money, no loot boxes. Created by vale-mmo.js; off with ?loot2=0 (and with ?story=0 there are no vendors to talk to).
import * as LOOT from './loot.mjs';
import * as VS from './vale-story.mjs';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CSS = `.pdoll{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:0 0 8px}.pdoll .sl{border:1px solid #7a5a2666;border-radius:4px;padding:5px 7px;background:#fff4;min-height:58px;font-size:13px;line-height:1.25}
.pdoll .sl small{display:block;font-family:var(--title,serif);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#7a5a2a}.pdoll .sl b{display:block;font-size:13.5px}.pdoll .sl i{display:block;font-style:normal;font-size:12px;color:#5a3d18}
.pdoll .sl.e{opacity:.55}.pstat{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13.5px;margin:0 0 8px;color:#3a2810}
.aff{display:block;color:#2a5a9a;font-size:12.5px}.tierb{font-family:var(--title,serif);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase}
.shop .tabs2{display:flex;gap:6px;margin:0 0 8px}.shop .tabs2 button{font-size:12px;padding:5px 12px}.shop .it .pr{font-weight:600;white-space:nowrap}.shop .it button[disabled]{opacity:.45}
@media (max-width:560px){.pdoll{grid-template-columns:1fr 1fr}}
#cmpTip{position:fixed;z-index:60;min-width:190px;max-width:min(300px,86vw);padding:8px 10px 7px;border-radius:6px;background:#1c140b;color:#f0e2c4;border:1px solid #8a6a36;box-shadow:0 4px 16px #000a;font-size:13px;line-height:1.35;pointer-events:none;display:none}
#cmpTip.on{display:block}#cmpTip h5{margin:0 0 3px;font-family:var(--title,serif);font-size:13.5px;font-weight:600}#cmpTip .vs{font-size:11px;color:#bfa77a;margin:0 0 5px;letter-spacing:.04em}
#cmpTip table{width:100%;border-collapse:collapse}#cmpTip td{padding:1px 0}#cmpTip td.v{text-align:right;padding-left:10px;font-variant-numeric:tabular-nums}#cmpTip td.d{text-align:right;padding-left:8px;font-weight:600;min-width:46px}
#cmpTip .cmp-up{color:#7fe07a}#cmpTip .cmp-dn{color:#ff7a6a}#cmpTip .eqn{font-size:11.5px;color:#d8c08a;margin-top:4px}
.it[data-cu],.it[data-cs]{cursor:help}.it.cmpOn{outline:2px solid #d8b26a;outline-offset:-2px}`;
// what each vendor sells. Brannoc: gear bases (rolled each day); Tilda: bundles [id, q]
const SMITH = ['iron_sword', 'steel_sabre', 'iron_axe', 'bearded_axe', 'iron_hammer', 'ash_spear', 'steel_claymore', 'steel_longsword', 'quarry_maul', 'ember_dagger', 'hunting_bow', 'ashwood_longbow', 'light_crossbow', 'round_shield', 'studded_shield', 'heater_shield', 'leather_cuirass', 'iron_plate', 'lumenweave_robe'];
const MARKET = [['potion_hp', 1], ['potion_hp_greater', 1], ['potion_mp', 1], ['arrows', 10], ['bolts', 6], ['knives', 4], ['lockpick', 3]];
// small seeded RNG so a day's stock is the same all day on this device
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const dayOf = (now = Date.now()) => Math.floor(now / 864e5);
// the smith's stock for a day: 7 rolled pieces (pure; tested): [{ id, inst }]
export function smithStock(ITEMS, day, lvl = 1) {
  const r = rng(day * 7919 + 13), ok = SMITH.filter(id => ITEMS[id] && (ITEMS[id].r || 0) <= (lvl >= 6 ? 2 : 1)), out = [];
  const used = new Set(); for (let i = 0; i < 7 && ok.length; i++) { let id = ok[Math.floor(r() * ok.length)]; for (let k = 0; k < 6 && used.has(id); k++) id = ok[Math.floor(r() * ok.length)]; used.add(id); const t = Math.min(i < 2 ? 0 : 3, LOOT.rollTier(r, 1, i === 6 ? .25 : .05)); out.push({ id, inst: LOOT.roll(ITEMS[id], t, r) || {} }); }
  return out;
}
export const MARKET_STOCK = MARKET;
let cssOn = false; const ensureCss = () => { if (cssOn || typeof document === 'undefined') return; cssOn = true; const st = document.createElement('style'); st.id = 'lootCss'; st.textContent = CSS; document.head.appendChild(st); };
const tierTag = x => x ? `<span class="tierb" style="color:${LOOT.TIERS[x].c}">${LOOT.TIERS[x].n}</span> ` : '';
const line = D => [D.dmg && D.t === 'weapon' ? '⚔ ' + D.dmg : '', D.ar ? '⛨ ' + D.ar : '', D.blk ? '🛡 ' + Math.round(D.blk * 100) + '%' : '', D.hp ? '❤ +' + D.hp : '', D.mp ? '✦ +' + D.mp : ''].filter(Boolean).join(' · ');
const affs = D => (D.aff || []).map(a => `<span class="aff">${esc(a)}</span>`).join('');
export const affixLines = affs;

// ---- item comparison tooltip: hover (mouse) or tap the row (touch) on any gear row carrying data-cu (inventory uid) or
// data-cs (a resolver gives the def, e.g. shop stock). Shows the piece's stats against what is worn in that slot, deltas green
// (better) / red (worse). Off with ?compare=0 or ?loot2=0.
const CMP_ON = (() => { try { return !/[?&]compare=0\b/.test(location.search); } catch (e) { return true; } })();
let tip = null;
function tipEl() { if (tip && tip.isConnected) return tip; tip = document.createElement('div'); tip.id = 'cmpTip'; document.body.appendChild(tip); return tip; }
export function compareHtml(G, R, D, uid) {
  const H = G.save.hero, slot = LOOT.slotOf(D); if (!slot) return '';
  const wornU = H.eq[slot], worn = wornU != null ? H.inv.find(i => i.u === wornU) : null, B = worn ? R.itemDef(worn) : null, same = worn && uid != null && worn.u === uid;
  const rows = LOOT.compare(D, same ? null : B), x = D.x || 0;
  return `<h5 style="color:${x >= 1 ? LOOT.TIERS[x].c : '#f0e2c4'}">${esc(D.n)}</h5><div class="vs">${same ? 'Equipped' : B ? 'vs worn: ' + esc(B.n) : 'Nothing worn in this slot'}</div>
    <table>${rows.map(r => `<tr><td>${r.n}</td><td class="v">${r.txt}</td><td class="d ${r.better > 0 ? 'cmp-up' : r.better < 0 ? 'cmp-dn' : ''}">${same || !B ? '' : r.dtxt || '='}</td></tr>`).join('')}</table>${(D.aff || []).length ? `<div class="eqn">${D.aff.map(esc).join(' · ')}</div>` : ''}`;
}
export function compareTip(G, R, body, resolve) {
  if (!CMP_ON || !LOOT.ON || !body || typeof document === 'undefined') return; ensureCss(); const T = tipEl(); T.classList.remove('on');
  const defOf = el => { if (el.dataset.cs != null && resolve) return { D: resolve(el.dataset.cs), u: null }; const it = G.save.hero.inv.find(i => i.u === el.dataset.cu); return it ? { D: R.itemDef(it), u: it.u } : null; };
  const show = (el, px, py) => { const o = defOf(el); if (!o || !o.D) return hide(); T.innerHTML = compareHtml(G, R, o.D, o.u); if (!T.innerHTML) return hide(); T.classList.add('on');
    const r = el.getBoundingClientRect(), w = T.offsetWidth, h = T.offsetHeight, W = innerWidth, Hh = innerHeight;
    let x = px != null ? px + 16 : r.left + Math.min(r.width - w, 40), y = py != null ? py + 14 : r.bottom + 4; if (x + w > W - 6) x = (px != null ? px - w - 12 : W - w - 6); if (y + h > Hh - 6) y = (py != null ? py - h - 10 : r.top - h - 4);
    T.style.left = Math.max(6, x) + 'px'; T.style.top = Math.max(6, y) + 'px'; body.querySelectorAll('.cmpOn').forEach(e => e !== el && e.classList.remove('cmpOn')); el.classList.add('cmpOn'); };
  const hide = () => { T.classList.remove('on'); body.querySelectorAll('.cmpOn').forEach(e => e.classList.remove('cmpOn')); };
  const rowOf = e => e.target.closest && e.target.closest('[data-cu],[data-cs]');
  // hover follows real mice only: a tap also fires emulated mouse events (iOS Safari has no sourceCapabilities), which used to
  // show the tip on the tap's mousemove and then toggle it shut on the click
  let lastPT = 'mouse', lastTouch = -1e9; const touchy = e => { lastPT = e.pointerType || 'touch'; if (lastPT !== 'mouse') lastTouch = performance.now(); };
  body.addEventListener('pointerdown', touchy, true); body.addEventListener('touchstart', () => { lastPT = 'touch'; lastTouch = performance.now(); }, { passive: true, capture: true });
  body.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || performance.now() - lastTouch < 900) return; const el = rowOf(e); if (el && !e.target.closest('button')) show(el, e.clientX, e.clientY); else hide(); });
  body.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
  // touch: tap a row (not its buttons) to pin the comparison under it, tap again (or anywhere else) to close it
  body.addEventListener('click', e => { if (lastPT === 'mouse' && performance.now() - lastTouch > 900) return; const el = rowOf(e); if (!el || e.target.closest('button')) return hide(); if (el.classList.contains('cmpOn') && T.classList.contains('on')) return hide(); show(el); });
  body.addEventListener('scroll', hide, { passive: true }); const ov = body.closest('.ov'); if (ov) { ov.addEventListener('scroll', hide, { passive: true, capture: true }); new MutationObserver((m, o) => { if (!ov.isConnected) { hide(); o.disconnect(); } }).observe(ov.parentNode || document.body, { childList: true }); }
}
export const hideCompare = () => { if (tip) tip.classList.remove('on'); };

// ---- paperdoll: worn pieces + headline stats, prepended to the Inventory tab (ui.js menu('inv'), dungeon and vale alike)
export function paperdoll(G, R, body) {
  const H = G.save && G.save.hero; if (!LOOT.ON || !H || !body) return; ensureCss(); const St = R.stats(H);
  const slot = (k, label) => { const it = H.inv.find(i => i.u === H.eq[k]), D = it && R.itemDef(it); if (!D) return `<div class="sl e"><small>${label}</small><i>Empty</i></div>`;
    const x = R.tierOf(it); return `<div class="sl" style="border-color:${LOOT.TIERS[x].c}"><small>${label}</small><b style="color:${x >= 2 ? LOOT.TIERS[x].c : 'inherit'};text-shadow:${x >= 2 ? '0 0 1px #000' : 'none'}">${esc(D.n)}</b><i>${line(D)}</i>${affs(D)}</div>`; };
  const html = `<div class="pdoll">${slot('weapon', 'Main hand')}${slot('alt', 'Swap ⇄')}${slot('shield', 'Shield')}${slot('armor', 'Armor')}</div>
    <div class="pstat"><span>⚔ ${St.dmg.toFixed(1)}</span><span>⛨ ${St.ar}</span><span>✶ ${Math.round(St.crit * 100)}% crit</span><span>⏱ ${St.atkSpd.toFixed(2)}</span><span>❤ ${St.hp}</span><span>✦ ${St.mp}</span><span>⚡ ${St.st}</span></div>`;
  body.insertAdjacentHTML('afterbegin', html);
}

export function createLootUI(ctx) {
  const { G, UI, R, persist, sfx } = ctx; const S = { sold: {} };
  // sold-out smith rows are kept in the save (save.vale2.sold = { d: day, v: { npc: [row indexes] } }), so a reload on the same
  // day does not restock them; a new day starts clean. Old saves simply have no block (vale-save.mjs cleanVale2 keeps it valid).
  const soldSet = (npc, day) => { const V = G.save.vale2 || (G.save.vale2 = { q: {}, st: {}, rel: {}, fl: {}, tr: [] });
    if (!V.sold || V.sold.d !== day) V.sold = { d: day, v: {} }; const a = V.sold.v[npc] || (V.sold.v[npc] = []);
    return { has: i => a.includes(i), add: i => { if (!a.includes(i) && a.length < 20) a.push(i); }, get size() { return a.length; } }; };
  if (!LOOT.ON) return { shop: null, dispose() { } };
  ensureCss();

  // ---- vendors
  function shop(N, tab = 'buy') {
    const H = G.save.hero, kind = N.vendor, m = VS.priceMul(G.save, N.id), day = dayOf(), sold = soldSet(N.id, day);
    const rows = [];
    if (tab === 'buy') {
      if (kind === 'smith') smithStock(R.ITEMS, day, H.lvl).forEach((o, i) => { if (sold.has(i)) return; const D = LOOT.apply(R.ITEMS[o.id], o.inst), p = LOOT.buyPrice(D, m), x = D.x || 0;
        rows.push(`<div class="it" data-cs="${i}"><span class="r" style="background:${LOOT.TIERS[x].c}"></span><span class="nm">${tierTag(x)}<b>${esc(D.n)}</b><br><small>${line(D)}</small>${affs(D)}</span><span class="pr">🪙 ${p}</span><button class="btn" data-buy="${i}" ${H.gold < p ? 'disabled' : ''}>Buy</button></div>`); });
      else MARKET.forEach(([id, q], i) => { const D = R.ITEMS[id], p = LOOT.buyPrice(D, m) * q; rows.push(`<div class="it"><span class="r" style="background:${LOOT.TIERS[D.r || 0].c}"></span><span class="nm"><b>${esc(D.n)}</b>${q > 1 ? ' ×' + q : ''}${D.heal ? '<br><small>❤ +' + D.heal + '</small>' : D.mana ? '<br><small>✦ +' + D.mana + '</small>' : ''}</span><span class="pr">🪙 ${p}</span><button class="btn" data-buy="${i}" ${H.gold < p ? 'disabled' : ''}>Buy</button></div>`); });
    } else {
      const worn = new Set(Object.values(H.eq));
      for (const it of H.inv) { const D = R.itemDef(it), p = LOOT.sellPrice(D, m); if (!p || worn.has(it.u) || D.t === 'quest' || (kind === 'smith' && !LOOT.GEAR.includes(D.t)) || (kind !== 'smith' && LOOT.GEAR.includes(D.t))) continue;
        const x = R.tierOf(it); rows.push(`<div class="it" ${LOOT.slotOf(D) ? `data-cu="${esc(it.u)}"` : ''}><span class="r" style="background:${LOOT.TIERS[x].c}"></span><span class="nm">${tierTag(x)}<b>${esc(D.n)}</b>${it.q > 1 ? ' ×' + it.q : ''}<br><small>${line(D)}</small>${affs(D)}</span><span class="pr">🪙 ${p}</span><button class="btn dark" data-sell="${esc(it.u)}">Sell</button></div>`); }
    }
    const mood = m < 1 ? `${N.n} likes you: ${Math.round((1 - m) * 100)}% better prices.` : m > 1 ? `${N.n} doesn\u2019t trust you: ${Math.round((m - 1) * 100)}% worse prices.` : '';
    const html = `<div class="shop"><div class="tabs2"><button class="btn ${tab === 'buy' ? '' : 'dark'}" data-tab="buy">Buy</button><button class="btn ${tab === 'sell' ? '' : 'dark'}" data-tab="sell">Sell</button></div>
      <p style="font-size:14px;margin:0 0 6px">🪙 <b>${H.gold}</b> gold${mood ? ' · <i>' + esc(mood) + '</i>' : ''}${kind === 'smith' && tab === 'buy' ? ' · <i>New stock every day.</i>' : ''}${kind === 'smith' && tab === 'sell' ? ' · <i>Brannoc buys weapons, shields and armor you are not wearing.</i>' : ''}${kind !== 'smith' && tab === 'sell' ? ' · <i>Tilda buys potions, pelts, gems and odds and ends.</i>' : ''}</p>
      <div class="inv">${rows.join('') || '<p><i>Nothing here.</i></p>'}</div></div>`;
    document.exitPointerLock && document.exitPointerLock(); UI.notice(N.n + (kind === 'smith' ? ' · Smithy' : ' · Market stall'), html, 'Done');
    const box = document.getElementById('note'); if (!box) return;
    box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => shop(N, b.dataset.tab));
    if (kind === 'smith') compareTip(G, R, box.querySelector('.inv'), i => { const o = smithStock(R.ITEMS, day, H.lvl)[+i]; return o && LOOT.apply(R.ITEMS[o.id], o.inst); });
    box.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const i = +b.dataset.buy;
      if (kind === 'smith') { const o = smithStock(R.ITEMS, day, H.lvl)[i]; if (!o || sold.has(i)) return; const p = LOOT.buyPrice(LOOT.apply(R.ITEMS[o.id], o.inst), m); if (H.gold < p) return; H.gold -= p; R.addItem(H, o.id, 1, o.inst); sold.add(i); UI.msg(`Bought ${R.itemName(o.id, o.inst)} for ${p} gold.`, 'g'); }
      else { const [id, q] = MARKET[i], p = LOOT.buyPrice(R.ITEMS[id], m) * q; if (H.gold < p) return; H.gold -= p; R.addItem(H, id, q); UI.msg(`Bought ${R.ITEMS[id].n}${q > 1 ? ' ×' + q : ''} for ${p} gold.`, 'g'); }
      sfx('coins'); persist(); shop(N, 'buy'); });
    box.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => { const it = H.inv.find(x => x.u === b.dataset.sell); if (!it || Object.values(H.eq).includes(it.u)) return; const D = R.itemDef(it), p = LOOT.sellPrice(D, m); if (!p) return;
      R.takeByU(H, it.u); H.gold += p; UI.msg(`Sold ${D.n} for ${p} gold.`, 'g'); sfx('coins'); persist(); shop(N, 'sell'); });
  }
  return { shop, dispose() { }, state: S };
}
