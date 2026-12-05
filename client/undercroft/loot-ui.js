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
@media (max-width:560px){.pdoll{grid-template-columns:1fr 1fr}}`;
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
  if (!LOOT.ON) return { shop: null, dispose() { } };
  ensureCss();

  // ---- vendors
  function shop(N, tab = 'buy') {
    const H = G.save.hero, kind = N.vendor, m = VS.priceMul(G.save, N.id), day = dayOf(), key = N.id + ':' + day, sold = S.sold[key] || (S.sold[key] = new Set());
    const rows = [];
    if (tab === 'buy') {
      if (kind === 'smith') smithStock(R.ITEMS, day, H.lvl).forEach((o, i) => { if (sold.has(i)) return; const D = LOOT.apply(R.ITEMS[o.id], o.inst), p = LOOT.buyPrice(D, m), x = D.x || 0;
        rows.push(`<div class="it"><span class="r" style="background:${LOOT.TIERS[x].c}"></span><span class="nm">${tierTag(x)}<b>${esc(D.n)}</b><br><small>${line(D)}</small>${affs(D)}</span><span class="pr">🪙 ${p}</span><button class="btn" data-buy="${i}" ${H.gold < p ? 'disabled' : ''}>Buy</button></div>`); });
      else MARKET.forEach(([id, q], i) => { const D = R.ITEMS[id], p = LOOT.buyPrice(D, m) * q; rows.push(`<div class="it"><span class="r" style="background:${LOOT.TIERS[D.r || 0].c}"></span><span class="nm"><b>${esc(D.n)}</b>${q > 1 ? ' ×' + q : ''}${D.heal ? '<br><small>❤ +' + D.heal + '</small>' : D.mana ? '<br><small>✦ +' + D.mana + '</small>' : ''}</span><span class="pr">🪙 ${p}</span><button class="btn" data-buy="${i}" ${H.gold < p ? 'disabled' : ''}>Buy</button></div>`); });
    } else {
      const worn = new Set(Object.values(H.eq));
      for (const it of H.inv) { const D = R.itemDef(it), p = LOOT.sellPrice(D, m); if (!p || worn.has(it.u) || D.t === 'quest' || (kind === 'smith' && !LOOT.GEAR.includes(D.t)) || (kind !== 'smith' && LOOT.GEAR.includes(D.t))) continue;
        const x = R.tierOf(it); rows.push(`<div class="it"><span class="r" style="background:${LOOT.TIERS[x].c}"></span><span class="nm">${tierTag(x)}<b>${esc(D.n)}</b>${it.q > 1 ? ' ×' + it.q : ''}<br><small>${line(D)}</small>${affs(D)}</span><span class="pr">🪙 ${p}</span><button class="btn dark" data-sell="${esc(it.u)}">Sell</button></div>`); }
    }
    const mood = m < 1 ? `${N.n} likes you: ${Math.round((1 - m) * 100)}% better prices.` : m > 1 ? `${N.n} doesn\u2019t trust you: ${Math.round((m - 1) * 100)}% worse prices.` : '';
    const html = `<div class="shop"><div class="tabs2"><button class="btn ${tab === 'buy' ? '' : 'dark'}" data-tab="buy">Buy</button><button class="btn ${tab === 'sell' ? '' : 'dark'}" data-tab="sell">Sell</button></div>
      <p style="font-size:14px;margin:0 0 6px">🪙 <b>${H.gold}</b> gold${mood ? ' · <i>' + esc(mood) + '</i>' : ''}${kind === 'smith' && tab === 'buy' ? ' · <i>New stock every day.</i>' : ''}${kind === 'smith' && tab === 'sell' ? ' · <i>Brannoc buys weapons, shields and armor you are not wearing.</i>' : ''}${kind !== 'smith' && tab === 'sell' ? ' · <i>Tilda buys potions, pelts, gems and odds and ends.</i>' : ''}</p>
      <div class="inv">${rows.join('') || '<p><i>Nothing here.</i></p>'}</div></div>`;
    document.exitPointerLock && document.exitPointerLock(); UI.notice(N.n + (kind === 'smith' ? ' · Smithy' : ' · Market stall'), html, 'Done');
    const box = document.getElementById('note'); if (!box) return;
    box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => shop(N, b.dataset.tab));
    box.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const i = +b.dataset.buy;
      if (kind === 'smith') { const o = smithStock(R.ITEMS, day, H.lvl)[i]; if (!o || sold.has(i)) return; const p = LOOT.buyPrice(LOOT.apply(R.ITEMS[o.id], o.inst), m); if (H.gold < p) return; H.gold -= p; R.addItem(H, o.id, 1, o.inst); sold.add(i); UI.msg(`Bought ${R.itemName(o.id, o.inst)} for ${p} gold.`, 'g'); }
      else { const [id, q] = MARKET[i], p = LOOT.buyPrice(R.ITEMS[id], m) * q; if (H.gold < p) return; H.gold -= p; R.addItem(H, id, q); UI.msg(`Bought ${R.ITEMS[id].n}${q > 1 ? ' ×' + q : ''} for ${p} gold.`, 'g'); }
      sfx('coins'); persist(); shop(N, 'buy'); });
    box.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => { const it = H.inv.find(x => x.u === b.dataset.sell); if (!it || Object.values(H.eq).includes(it.u)) return; const D = R.itemDef(it), p = LOOT.sellPrice(D, m); if (!p) return;
      R.takeByU(H, it.u); H.gold += p; UI.msg(`Sold ${D.n} for ${p} gold.`, 'g'); sfx('coins'); persist(); shop(N, 'sell'); });
  }
  return { shop, dispose() { }, state: S };
}
