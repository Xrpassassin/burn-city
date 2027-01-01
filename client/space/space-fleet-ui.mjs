// Space War sheets at the ISS dock: Hangar (buy / fly ship classes), Tavern (hire pilots), Squadron (promote, pay, dismiss).
// In-game credits only (the Orbital Frontier save); no wallet, no real payments.
import * as W from './space-combat-core.mjs';
import { ITEMS, fitItem } from './pilot-market.mjs';
import { chooseShip } from '../js/space-last-ship.mjs';
import { CREW_ROSTER, pilotProgress } from './pilot-crew.mjs';
import { SHIP_MODELS_ON, thumbStyle } from './space-ship-models.mjs';
import { paintPortrait, PORTRAITS_ON } from './ship-portraits.mjs';
import { buyHull, tierLabel, SHIPYARD_ON } from './ship-yard-core.mjs';
import { GOF_HANGAR_ON } from './gof-hangar-core.mjs';

const fmt = n => Math.round(n).toLocaleString('en-US');
const ICON = { fighter: '▲', interceptor: '➤', gunship: '■', support: '✚' };
const SPECIAL = { overdrive: 'Overdrive', missiles: 'Missiles', barrage: 'Flak', repair: 'Repair pulse' };
const HANGAR = ['cb1', 'talon', 'striker', 'raptor', 'warden', 'zenith', 'prospector', 'mender', 'vanguard'];
const CSS = `
#bcSwSheet{position:fixed;left:0;right:0;bottom:0;z-index:49;display:flex;justify-content:center;pointer-events:none}
#bcSwSheet[hidden]{display:none}
#bcSwSheet .sh{pointer-events:auto;width:min(560px,100vw);max-height:min(78vh,620px);display:grid;grid-template-rows:auto auto 1fr;background:#0a1620f5;border:1px solid #4f8fa0;border-bottom:0;border-radius:16px 16px 0 0;box-shadow:0 -12px 50px #000c;color:#e2f4fb;font:500 13px/1.35 system-ui;padding-bottom:env(safe-area-inset-bottom)}
#bcSwSheet header{display:flex;align-items:center;justify-content:space-between;padding:12px 14px 6px}
#bcSwSheet h2{margin:0;font:800 15px system-ui;letter-spacing:.04em}#bcSwSheet header small{display:block;color:#9fc3cf;font-weight:600}
#bcSwSheet button{font:700 12px system-ui;min-height:40px;padding:4px 12px;color:#ecfaff;background:#12303d;border:1px solid #4f8fa0;border-radius:9px;cursor:pointer;touch-action:manipulation}
#bcSwSheet button:disabled{opacity:.4;cursor:default}
#bcSwSheet .tabs{display:flex;gap:6px;padding:4px 14px 8px;border-bottom:1px solid #24414c}
#bcSwSheet .tabs button{flex:1;background:transparent}#bcSwSheet .tabs button[aria-pressed=true]{background:#1b4a59;border-color:#9ff4ff}
#bcSwSheet .list{overflow:auto;overscroll-behavior:contain;padding:8px 12px 14px;display:grid;gap:6px;align-content:start}
#bcSwSheet .row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:8px 10px;border-radius:10px;background:#0f202b}
#bcSwSheet .row .ic{font:800 16px system-ui;width:26px;text-align:center}
#bcSwSheet .row .ic.th{width:58px;height:58px;margin:-6px -4px -6px -6px;font-size:0;border-radius:8px;position:relative}#bcSwSheet .row .ic.th::after{content:attr(data-g);position:absolute;left:1px;bottom:0;font:800 11px system-ui;color:var(--c)}
#bcSwSheet .row .tx{flex:1 1 150px;min-width:0}#bcSwSheet .row b{display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#bcSwSheet .row small{display:block;color:#9fc3cf;font-size:11.5px}
#bcSwSheet .row .ac{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto}#bcSwSheet .row .ac:empty{display:none}
#bcSwSheet .xp{height:4px;border-radius:2px;background:#ffffff1a;margin-top:4px;overflow:hidden}#bcSwSheet .xp i{display:block;height:100%;background:#8ff0c4;width:var(--v)}
#bcSwSheet .note{color:#9fc3cf;font-size:12px;padding:2px 4px}
#bcSwSheet .msg{color:#ffd88a;font-size:12px;min-height:16px;padding:0 14px}
`;
const ERR = { 'party-full': 'Squadron is full: level up to raise the cap.', 'insufficient-credits': 'Not enough credits.', 'level-required': 'Needs more battle experience.',
  'no-offer': 'That pilot is gone.' };

export function createFleetUi(ctx) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const root = document.createElement('div'); root.id = 'bcSwSheet'; root.hidden = true;
  root.innerHTML = `<section class="sh" role="dialog" aria-modal="true" aria-labelledby="bcSwTitle"><header><div><h2 id="bcSwTitle">ISS Hangar</h2><small></small></div><button type="button" class="x">Close</button></header>
<div class="tabs"><button type="button" data-t="hangar">Hangar</button><button type="button" data-t="tavern">Tavern</button><button type="button" data-t="squad">Squadron</button></div><div class="list"></div><p class="msg" role="status"></p></section>`;
  document.body.append(root);
  for (const ev of ['pointerdown', 'click', 'keydown']) root.addEventListener(ev, e => e.stopPropagation());
  const sub = root.querySelector('header small'), list = root.querySelector('.list'), msg = root.querySelector('.msg');
  let tab = 'hangar', open = false;
  root.querySelector('.x').addEventListener('click', () => api.close());
  root.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; msg.textContent = ''; render(); }));
  addEventListener('keydown', e => { if (open && e.key === 'Escape' && !document.body.classList.contains('bc-gof-hangar')) { e.preventDefault(); e.stopImmediatePropagation(); api.close(); } }, true);
  const F = ctx.frontier;
  const credits = () => F.market.credits;
  const setCredits = n => F.setMarket({ ...F.market, credits: n });
  const crewCount = () => F.wing.pilots.length;
  function row(icon, color, title, small, actions = [], xp = null, thumb = null) {
    const r = document.createElement('div'); r.className = 'row';
    const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = icon; ic.style.color = color;
    // hull thumbnail (pre-rendered sprite of the real model) with the class glyph kept as a corner badge
    // thumb = a hull id ('talon', 'wing:fighter'): portrait rendered from the model that hull flies as (ship-portraits.mjs);
    // ?shipportraits=0 = the old baked strip
    if (thumb) { ic.className = 'ic th'; ic.style.setProperty('--c', color); ic.dataset.g = icon; ic.setAttribute('aria-hidden', 'true');
      if (PORTRAITS_ON) paintPortrait(ic, thumb); else { const st = thumbStyle(thumb.replace(/^wing:.*/, '')); if (st) ic.style.cssText += ';' + st; } ic.style.setProperty('--c', color); }
    const tx = document.createElement('div'); tx.className = 'tx';
    const b = document.createElement('b'); b.textContent = title; const s = document.createElement('small'); s.textContent = small; tx.append(b, s);
    if (xp != null) { const x = document.createElement('div'); x.className = 'xp'; x.innerHTML = '<i></i>'; x.firstChild.style.setProperty('--v', Math.round(xp * 100) + '%'); tx.append(x); }
    const ac = document.createElement('div'); ac.className = 'ac'; ac.append(...actions);
    r.append(ic, tx, ac); list.append(r);
  }
  function btn(label, fn, disabled = false) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.disabled = disabled;
    b.addEventListener('click', () => { fn(); render(); }); return b;
  }
  // Outfitting bay (gof-hangar.mjs, lazy): opens over this sheet; closing it re-renders the hangar list
  function outfit(hull, tab = null) {
    import('./gof-hangar.mjs').then(H => H.openHangar({ frontier: F, onShipChange: () => ctx.onShipChange?.(), onClose: () => { if (open) render(); } }, { hull, tab }))
      .catch(e => { msg.textContent = 'Outfitting bay unavailable: ' + (e?.message || e); });
  }
  const note = t => { const p = document.createElement('p'); p.className = 'note'; p.textContent = t; list.append(p); };
  const hexc = c => '#' + c.toString(16).padStart(6, '0');
  function render() {
    const save = ctx.save, lv = W.playerLevel(save), cap = W.partyCap(lv);
    sub.textContent = `${fmt(credits())} cr · Level ${lv} · squadron ${save.troops.length + crewCount()}/${cap}`;
    root.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === tab)));
    list.replaceChildren();
    if (tab === 'hangar') {
      const m = F.market;
      for (const id of HANGAR) {
        const it = ITEMS[id], c = W.classOfHull(id), owned = m.inventory[id] === 1, active = m.ship === id;
        const acts = active ? [btn('Flying', () => {}, true)]
          : owned ? [btn('Fly', () => {
            if (it.wingSlots < crewCount()) { msg.textContent = 'Release a named pilot first: this hull has fewer wing slots.'; return; }
            const r = fitItem(m, id); if (!r.ok) { msg.textContent = r.reason; return; }
            F.setMarket(r.state); chooseShip(localStorage, id); msg.textContent = `${it.name} ready. Systems at full.`; ctx.onShipChange?.();
          })]
            : [btn(it.requires && m.inventory[it.requires] !== 1 ? `Needs ${ITEMS[it.requires].name.split(' ')[0]}` : `Buy · ${fmt(it.price)}`, () => {
              const r = buyHull(m, id); if (!r.ok) { msg.textContent = r.reason; return; }
              F.setMarket(r.market); msg.textContent = `${it.name} bought. Tap Fly to switch.`;
            }, credits() < it.price || (it.requires && m.inventory[it.requires] !== 1))];
        if (GOF_HANGAR_ON && owned) acts.push(btn('Outfit', () => outfit(id)));
        row(ICON[c.id], hexc(c.color), it.name, `${c.name} · ${SHIPYARD_ON ? tierLabel(id) + ' · ' : ''}${it.hull} hull · ${it.wingSlots} wings · ${SPECIAL[c.special]}`, acts, null, SHIP_MODELS_ON ? id : null);
      }
      if (GOF_HANGAR_ON) { const r = document.createElement('div'); r.className = 'row'; r.append(btn(SHIPYARD_ON ? 'Open hangar · compare ships, upgrade paths, outfitting' : 'Open outfitting bay · armor, shields, boosters, drones…', () => outfit(null, SHIPYARD_ON ? 'yard' : null))); r.firstChild.style.flex = '1'; list.prepend(r); }
      else note('Weapons, shields and boosters are fitted at the Orbital Frontier stations (Outfit).');
    } else if (tab === 'tavern') {
      const full = save.troops.length + crewCount() >= cap;
      if (full) note(`Squadron full (${cap}). Every 3 levels adds a seat, up to 6.`);
      for (const o of W.tavernOffers(save)) {
        const t = W.TROOPS[o.type], c = W.CLASSES[t.cls];
        row(ICON[t.cls], hexc(c.color), `${o.name} · ${t.name}`, `T${t.tier} ${c.name} · wage ${t.wage}`, [btn(`Hire · ${t.cost}`, () => {
          const r = W.hireTroop(ctx.save, o.slot, credits(), crewCount(), Date.now());
          if (!r.ok) { msg.textContent = ERR[r.error] || r.error; return; }
          ctx.setSave(r.save); setCredits(r.credits); msg.textContent = `${o.name} joined the squadron.`;
        }, full || credits() < t.cost)], null, SHIP_MODELS_ON ? 'wing:' + t.cls : null);
      }
      note('Recruits start at tier 1 and branch into Wingman, Scout, Gunner or Medic. Named aces hire at station Cantinas.');
    } else {
      const now = ctx.now(), due = W.wagesDue(save);
      const left = Math.max(0, Math.ceil((W.PAYDAY_S - save.payClock) / 60));
      row('¤', '#ffd88a', `Wages ${due} cr per payday`, save.unpaid ? 'Unpaid: morale low (−20% damage) until paid.' : `Next payday in ~${left} min of flight.`,
        save.unpaid ? [btn(`Pay ${due}`, () => { const r = W.payNow(ctx.save, credits()); if (!r.ok) { msg.textContent = ERR[r.error]; return; } ctx.setSave(r.save); setCredits(r.credits); msg.textContent = 'Squadron paid.'; }, credits() < due)] : []);
      for (const p of F.wing.pilots) {
        const spec = CREW_ROSTER.find(x => x.id === p.id), pr = pilotProgress(p), cls = W.CREW_CLASS[spec.role] || 'fighter';
        const hurt = save.crewWounded[p.id] > now;
        row(ICON[cls], hexc(W.CLASSES[cls].color), spec.name, `Ace · ${spec.role} · Lv ${pr.level}${hurt ? ' · wounded' : ''}`, [],
          pr.nextLevelXp ? pr.xp / pr.nextLevelXp : 1, SHIP_MODELS_ON ? 'wing:' + cls : null);
      }
      if (!save.troops.length) note('No hired pilots yet. Visit the Tavern.');
      for (const t of save.troops) {
        const spec = W.TROOPS[t.type], c = W.CLASSES[spec.cls], tl = W.troopLevel(t.xp), next = W.TROOP_LEVELS[tl] ?? null, prev = W.TROOP_LEVELS[tl - 1];
        const hurt = W.isWounded(t, now), opts = W.upgradeOptions(t);
        const acts = opts.map(o => btn(o.ready ? `→ ${o.name} · ${o.cost}` : `${o.name.split(' ').pop()} at Lv ${o.needLevel}`, () => {
          const r = W.upgradeTroop(ctx.save, t.uid, o.id, credits());
          if (!r.ok) { msg.textContent = ERR[r.error] || r.error; return; }
          ctx.setSave(r.save); setCredits(r.credits); msg.textContent = `${t.name} promoted to ${o.name}.`;
        }, !o.ready || credits() < o.cost));
        acts.push(btn('Dismiss', () => { ctx.setSave(W.dismissTroop(ctx.save, t.uid)); msg.textContent = `${t.name} left the squadron.`; }));
        row(ICON[spec.cls], hexc(c.color), `${t.name} · ${spec.name}`, `T${spec.tier} ${c.name} · Lv ${tl} · wage ${spec.wage}${hurt ? ' · wounded' : ''}`, acts,
          next ? (t.xp - prev) / (next - prev) : 1, SHIP_MODELS_ON ? 'wing:' + spec.cls : null);
      }
    }
  }
  const api = {
    open(t) { if (t) tab = t; open = true; root.hidden = false; msg.textContent = ''; render(); root.querySelector('.tabs [aria-pressed=true]')?.focus({ preventScroll: true }); },
    close() { open = false; root.hidden = true; ctx.onClose?.(); },
    get isOpen() { return open; },
    render,
  };
  return api;
}
