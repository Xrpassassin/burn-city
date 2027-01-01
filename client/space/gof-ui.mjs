// Galaxy on Fire terminal (Market / Ship / Missions / Factions) + KOTOR dialogue sheet. DOM only; every action is a server
// op (gof-net.mjs). Burn City look: amber/ember on dark glass. Phone-first: one bottom sheet, 44 px targets, scrolls inside.
import { gofView, onGof, op, why } from './gof-net.mjs';
import { polish2Css } from './polish2.mjs';
import { STATIONS, SYSTEMS, GOODS, FACTIONS, WEAPON_MODS } from './gof-core.mjs';
import { CAST, MISSIONS } from './saga-core.mjs';
import { RACES, HOSTILE_REP } from './races-core.mjs';
// lazy: ship-portraits → space-ship-models imports 'three', which pages without the City importmap (city-credits.html) can't resolve
const paintPortrait=(el,id)=>{import('./ship-portraits.mjs').then(m=>m.paintPortrait(el,id)).catch(()=>{});return el;};

let styled = false;
export function gofCss() {
  if (styled) return; styled = true;
  const s = document.createElement('style'); s.id = 'bcGofCss';
  s.textContent = `
.gofSheet{box-sizing:border-box;position:fixed;left:50%;bottom:max(8px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:60;width:min(560px,calc(100vw - 16px));max-height:min(78vh,640px);display:flex;flex-direction:column;
 background:linear-gradient(#1a0f08f2,#0c0806f2);border:1px solid #ff9a4a88;border-radius:16px;color:#ffe6c8;font:500 14px/1.35 system-ui;box-shadow:0 0 28px #ff6a2a33,inset 0 0 40px #ff8a3a12;overflow:hidden;pointer-events:auto}
.gofSheet::after{content:'';position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,#ffb35c08 0 1px,transparent 1px 3px);border-radius:inherit}
.gofSheet header{display:flex;align-items:center;gap:8px;padding:10px 12px 6px}
.gofSheet header b{font:800 15px/1.2 system-ui;letter-spacing:.04em;color:#ffb35c;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gofSheet header .cr{font:700 13px/1 ui-monospace,monospace;color:#ffd79a;white-space:nowrap}
.gofSheet button{min-height:44px;min-width:44px;border-radius:10px;border:1px solid #ff9a4a66;background:#2a170bcc;color:#ffe6c8;font:700 13px/1.15 system-ui;padding:6px 10px;touch-action:manipulation;cursor:pointer}
.gofSheet button:disabled{opacity:.42;cursor:default}
.gofSheet button.pri{background:#ff7a2a;color:#1a0b03;border-color:#ffb35c}
.gofSheet .x{flex:none}
.gofSheet header{flex:none}.gofTabs{display:flex;flex:none;gap:6px;padding:0 12px 8px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
.gofTabs button{flex:1 1 0;min-width:0;padding:6px 4px}
.gofTabs button[aria-selected=true]{background:#ff9a4a33;border-color:#ffb35c;color:#ffcf8f}
.gofBody{overflow:auto;padding:0 12px 12px;-webkit-overflow-scrolling:touch}
.gofRow{display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:center;padding:6px 0;border-top:1px solid #ff9a4a22}
.gofRow .n{min-width:0}.gofRow .n small{display:block;color:#d9b48c;font-size:12px}
.gofRow.wide{grid-template-columns:1fr auto}
.gofRow .n.pt{display:flex;align-items:center;gap:8px}.gofRow .n.pt>div{min-width:0}.gofPt{flex:none;width:72px;height:45px;border-radius:7px;background-color:#1a0f08}
.gofRow.hero{grid-template-columns:auto 1fr;gap:10px}.gofRow.hero .gofPt{width:112px;height:70px}
.gofRow select{max-width:100%;min-width:0;min-height:44px;padding:6px 8px;color:#ffe6c8;background:#27170d;border:1px solid #ff9a4a66;border-radius:8px}
.gofTransfer{grid-column:1/-1;margin:0;padding:8px;border:1px solid #ff9a4a66;border-radius:8px}
.gofTransfer label{display:flex;align-items:center;gap:8px;min-height:44px}.gofTransfer input{width:22px;height:22px}
.gofTransfer .actions{display:flex;gap:8px;flex-wrap:wrap}
.gofNote{flex:none;color:#ffcf8f;font-size:12.5px;min-height:18px;padding:2px 12px 8px}.gofNote:empty{min-height:0;padding:0}
@media (max-width:360px){.gofSheet header .cr{font-size:11.5px}.gofTabs{gap:4px;padding:0 10px 8px}.gofTabs button{font-size:12px;padding:6px 2px}}
.gofRow .n small.gofNeed{color:#ffb35c;font-weight:700}.gofRow[data-locked] .gofPt{filter:grayscale(.7) brightness(.75)}
.gofTag{display:inline-block;padding:1px 6px;border-radius:6px;font:800 10.5px/1.5 system-ui;letter-spacing:.06em;background:#ff9a4a22;color:#ffb35c;margin-left:4px}
.gofDlg{position:fixed;inset:0;z-index:61;pointer-events:none}
.gofDlg::before,.gofDlg::after{content:'';position:absolute;left:0;right:0;height:7vh;background:#000c}
.gofDlg::before{top:0}.gofDlg::after{bottom:0}
.gofDlg .box{box-sizing:border-box;position:absolute;left:50%;bottom:calc(7vh + 6px);transform:translateX(-50%);width:min(620px,calc(100vw - 16px));max-height:62vh;overflow:auto;pointer-events:auto;
 background:linear-gradient(#140c07f0,#090605f2);border:1px solid #ff9a4a77;border-radius:14px;padding:10px 12px;color:#fff0dc;font:500 15px/1.4 system-ui;box-shadow:0 0 30px #ff6a2a2a}
.gofDlg .dialogue-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.gofDlg .dialogue-head .leave{min-height:44px;min-width:44px;flex:none;border-radius:9px;border:1px solid #ff9a4a55;background:#24140acc;color:#ffe6c8;font:600 12px/1.2 system-ui;cursor:pointer;padding:6px 9px;touch-action:manipulation}
.gofDlg .dialogue-head .leave:disabled{opacity:.45;cursor:default}
.gofDlg .reply{color:#ffcf8f;font:600 12px/1.3 system-ui;margin:6px 0}.gofDlg .reply:empty{display:none}
.gofDlg .who{font:800 13px/1.2 system-ui;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px}
.gofDlg .say{margin-bottom:8px}
.gofDlg .aside{font-style:italic;color:#9fdcff;font-size:13px;margin:-2px 0 8px}
.gofDlg ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.gofDlg li button{width:100%;text-align:left;min-height:44px;border-radius:10px;border:1px solid #ff9a4a55;background:#24140acc;color:#ffe6c8;font:600 14px/1.3 system-ui;padding:8px 10px;touch-action:manipulation;cursor:pointer;display:flex;gap:8px}
.gofDlg li button i{font-style:normal;color:#ffb35c;font-weight:800;flex:none;width:18px}
.gofDlg li button:disabled{opacity:.45}
.gofDlg li small{color:#ff8f7a;margin-left:auto;flex:none}
.gofDlg .holo{position:absolute;left:50%;top:calc(7vh + 8px);transform:translateX(-50%);width:132px;height:150px;border-radius:12px;border:1px solid var(--c,#ffb35c);background:#05080acc;pointer-events:none;box-shadow:0 0 22px var(--c,#ffb35c)}
.gofDlg .holo canvas{width:100%;height:100%;border-radius:inherit}
.gofDlg .meter{display:flex;align-items:center;gap:6px;font:700 11px/1 system-ui;color:#d9b48c;margin-top:8px}
.gofDlg .meter span{flex:1;height:6px;border-radius:3px;background:linear-gradient(90deg,#c0392b,#3a3330 50%,#5ad1ff);position:relative}
.gofDlg .meter span i{position:absolute;top:-3px;width:4px;height:12px;background:#fff;border-radius:2px;transform:translateX(-2px)}
body.bc-gof-dialogue #bcMenuGear{visibility:hidden!important}
body.bc-gof-ui .bcMmoTag,body.bc-gof-ui #bcSpaceHud,body.bc-gof-ui #bcSw,body.bc-gof-ui #bcSpPrompt,body.bc-gof-ui #bcSpRoam,body.bc-gof-ui .gofMarks,body.bc-gof-ui #bcIssEnter,body.bc-gof-ui #bcBstChip,body.bc-gof-ui #bcPadBtn,body.bc-gof-ui #bcStLogBtn,body.bc-gof-ui #bcBst .stick,body.bc-gof-ui #bcBst .tr{visibility:hidden!important}
@media (max-height:600px){.gofDlg::before,.gofDlg::after{height:3vh}.gofDlg .holo{width:84px;height:96px;top:calc(3vh + 4px)}.gofDlg .box{bottom:calc(3vh + 4px);max-height:78vh;font-size:13.5px;padding:8px 10px}.gofDlg ol{gap:4px}.gofDlg li button{font-size:13px;padding:5px 8px}.gofDlg .say{margin-bottom:6px}.gofDlg .meter{margin-top:6px}}
`;
  document.head.append(s);
  polish2Css();   // pass-2 terminal look + short-landscape sheet height (after the base sheet CSS so it wins ties)
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (label, fn, opts = {}) => { const b = el('button', opts.cls || '', label); b.type = 'button'; if (opts.disabled) b.disabled = true; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
const uiClass = () => {
  document.body.classList.toggle('bc-gof-ui', !!(term || dlg));
  document.body.classList.toggle('bc-gof-dialogue', !!dlg);
};
const stopAll = node => { for (const ev of ['pointerdown', 'touchstart', 'wheel', 'keydown']) node.addEventListener(ev, e => e.stopPropagation()); };

// ---------- station terminal
let term = null;
export function terminalOpen() { return !!term; }
export function closeTerminal() { if (!term) return; term.off(); term.root.remove(); const cb = term.onClose; term = null; uiClass(); cb?.(); }
export function openTerminal(stationId, { tab = 'market', onClose, onShip } = {}) {
  gofCss(); closeTerminal();
  const root = el('div', 'gofSheet'); root.id = 'bcGofTerm'; root.setAttribute('role', 'dialog'); stopAll(root);
  const head = el('header'), title = el('b', '', STATIONS[stationId]?.name || 'Terminal'), cr = el('span', 'cr');
  head.append(title, cr, btn('✕', closeTerminal, { cls: 'x' }));
  const tabs = el('div', 'gofTabs'), body = el('div', 'gofBody'), note = el('div', 'gofNote');
  root.append(head, tabs, note, body); document.body.append(root);
  const TABS = [['market', 'Market'], ['ship', 'Ship'], ['missions', 'Missions'], ['factions', 'Factions']];
  let cur = tab, busy = false, selectedHull = '', lastFlying = '', pendingShip = '', selectedMoves = new Set();
  const say = t => { note.textContent = t || ''; };
  async function act(body, okText) {
    if (busy) return; busy = true; render();
    const r = await op(body); busy = false;
    say(r.ok ? (typeof okText === 'function' ? okText(r) : okText) : why(r.reason || r.error));
    if (r.ok && ['ship','upgrade','fit-weapon'].includes(body.op)) onShip?.(r.view);
    if (r.ok && body.op==='ship'){selectedHull=r.view?.ship||'';pendingShip='';selectedMoves.clear();}
    render(); return r;
  }
  function render() {
    const v = gofView(); cr.textContent = v ? `${v.credits.toLocaleString()} cr · hold ${v.used}/${v.stats.cargo}` : '…';
    tabs.replaceChildren(...TABS.map(([id, label]) => { const b = btn(label, () => { cur = id; say(''); render(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(cur === id)); b.dataset.tab = id; return b; }));
    body.replaceChildren(); if (!v) { body.append(el('div', 'gofRow wide', 'Connecting to the station network…')); return; }
    if (v.docked !== stationId) { body.append(el('div', 'gofRow wide', 'Not docked here.')); return; }
    if (cur === 'market') {
      for (const g of v.market) {
        const r = el('div', 'gofRow'); r.dataset.good = g.id;
        const n = el('div', 'n', g.name); n.append(el('small', '', `${g.buy ? 'buy ' + g.buy : 'not sold'} · sell ${g.sell} · held ${g.held}${g.vol > 1 ? ' · ' + g.vol + ' slots' : ''}${g.shock ? ' · ▲ convoy raided' : ''}`));
        r.append(n, btn('Buy', () => act({ op: 'trade', good: g.id, side: 'buy', qty: 1 }, x => `Bought 1 ${g.name} for ${x.total} cr`), { disabled: busy || !g.buy || v.credits < g.buy || v.used + g.vol > v.stats.cargo }),
          btn(g.held > 1 ? 'Sell all' : 'Sell', () => act({ op: 'trade', good: g.id, side: 'sell', qty: Math.max(1, g.held) }, x => `Sold for ${x.total} cr${x.capped ? ' (daily profit cap reached)' : ''}`), { disabled: busy || !g.held }));
        body.append(r);
      }
      body.append(el('div', 'gofRow wide', `Prices drift through the day. Earned today ${v.day.earned}/${v.day.caps.earned} cr · ore mined ${v.day.ore}/${v.day.caps.ore}`));
    } else if (cur === 'ship') {
      if(lastFlying!==v.ship){lastFlying=v.ship;selectedHull=v.ship;}
      const hangar=v.hangar?.length?v.hangar:[{id:v.ship,name:v.stats.name,stats:v.stats,upgrades:v.upgrades}];
      const selected=hangar.find(h=>h.id===selectedHull)||hangar[0], f=hangar.find(h=>h.id===v.ship)||selected, s=selected.stats;
      const pick=el('select');pick.setAttribute('aria-label','Ship to upgrade');pick.disabled=busy;
      for(const h of hangar){const o=el('option','',h.name+(h.id===v.ship?' · flying':''));o.value=h.id;pick.append(o);}
      pick.value=selected.id;pick.onchange=()=>{selectedHull=pick.value;pendingShip='';selectedMoves.clear();render();};
      const selector=el('label','gofRow wide','Ship to upgrade');selector.append(pick);body.append(selector);
      { const hero=el('div','gofRow hero'),pt=el('span','gofPt');paintPortrait(pt,selected.id);hero.append(pt,el('div','',`${s.name} · hull ${s.hull} · shield +${s.shield} · gun ×${s.dps} · engine ×${s.speed} · hold ${s.cargo}`));body.append(hero); }   // portrait = the model this hull flies as
      for (const u of selected.upgrades||[]) {
        const r=el('div','gofRow');r.dataset.slot=u.slot;
        const n=el('div','n',`${u.name} Mk ${['','I','II','III'][u.level]}`);
        n.append(el('small','',u.price==null?'Maxed':`Mk ${['','I','II','III'][u.level+1]} for ${u.price} cr`));
        r.append(n,el('span'),btn('Upgrade',()=>act({op:'upgrade',slot:u.slot,ship:selected.id,level:u.level},x=>`${selected.name}: ${u.name} Mk ${['','I','II','III'][x.level]}`),{disabled:busy||u.price==null||v.credits<u.price}));body.append(r);
      }
      if(selected.guns){
        const unlocked=selected.upgrades.find(x=>x.slot==='weapon')?.level||1;
        for(const [bank,mounted] of selected.guns.banks.entries()){
          const row=el('div','gofRow');const selectedGun=el('select');
          selectedGun.setAttribute('aria-label',`Weapon hardpoint ${bank+1}`);selectedGun.disabled=busy;
          for(let level=0;level<=unlocked;level++){
            const o=el('option','',WEAPON_MODS[level]||'Empty');o.value=level;
            o.disabled=!!level&&selected.guns.banks.some((n,i)=>i!==bank&&n===level);selectedGun.append(o);
          }
          selectedGun.value=mounted;
          selectedGun.onchange=()=>act({op:'fit-weapon',ship:selected.id,bank,level:Number(selectedGun.value)},'Weapon fit updated');
          row.append(el('div','n',`Hardpoint ${bank+1}`),selectedGun,btn(selected.guns.active===bank?'Active':'Use',()=>act({op:'fit-weapon',ship:selected.id,bank,level:mounted,activate:true},'Active weapon updated'),{disabled:busy||!mounted||selected.guns.active===bank}));
          body.append(row);
        }
      }
      if(v.shipyard)for(const sh of v.shipyard){
        const r=el('div','gofRow');r.dataset.ship=sh.id;const n=el('div','n pt'),pt=el('span','gofPt'),nt=el('div','',sh.name);paintPortrait(pt,sh.id);n.append(pt,nt);
        nt.append(el('small','',`${sh.cls} · hull ${sh.hull} · hold ${sh.cargo}${sh.owned?' · owned':' · '+Number(sh.price).toLocaleString('en-US')+' cr'}`));
        if(sh.locked){r.dataset.locked='1';nt.append(el('small','gofNeed',`Needs the ${sh.requiresName} first`));}
        const request=(move=[])=>act({op:'ship',ship:sh.id,from:v.ship,quote:sh.owned?0:sh.price,move,expected:Object.fromEntries((f.upgrades||[]).map(u=>[u.slot,u.level]))},x=>x.swapped?`Now flying the ${sh.name}`:`Bought the ${sh.name} for ${x.total} cr`);
        const buyable=!sh.owned&&!sh.locked&&v.ship!==sh.id;
        const b=btn(v.ship===sh.id?'Flying':sh.owned?'Fly':sh.locked?'Locked':'Buy…',()=>{
          if(sh.owned){void request();return;}
          pendingShip=sh.id;selectedMoves.clear();render();
        },{disabled:busy||v.ship===sh.id||(!sh.owned&&(sh.locked||v.credits<sh.price))});
        if(buyable)b.setAttribute('aria-label','Review purchase');   // short visible label so the name column keeps its width on phones
        r.append(n,el('span'),b);
        if(pendingShip===sh.id&&!sh.owned){
          const choices=el('fieldset','gofTransfer');choices.append(el('legend','',`Buy ${sh.name} · ${sh.price} cr`));
          choices.append(el('small','','Choose upgrades to move from your flying ship, or leave them all where they are. Moved gear is removed from the old ship.'));
          for(const u of (f.upgrades||[]).filter(x=>x.level>1)){
            const label=el('label'),toggle=el('input');toggle.type='checkbox';toggle.checked=selectedMoves.has(u.slot);toggle.disabled=busy;
            toggle.onchange=()=>{if(toggle.checked)selectedMoves.add(u.slot);else selectedMoves.delete(u.slot);};
            label.append(toggle,document.createTextNode(u.name+' Mk '+['','I','II','III'][u.level]));choices.append(label);
          }
          const actions=el('div','actions');
          actions.append(btn('Buy and fly',()=>request([...selectedMoves]),{disabled:busy,cls:'pri'}),btn('Cancel',()=>{pendingShip='';selectedMoves.clear();render();},{disabled:busy}));
          choices.append(actions);r.append(choices);
        }
        body.append(r);
      }else body.append(el('div','gofRow wide','No shipyard here. Burn Station and Redline Haven sell hulls.'));
    } else if (cur === 'missions') {
      for (const m of v.missions) {
        const r = el('div', 'gofRow'); r.dataset.active = m.id; const n = el('div', 'n', m.title); n.append(el('small', '', `${m.ready ? 'Ready to turn in' : progressText(m)} · ${m.pay} cr`));
        r.append(n, btn('Drop', () => act({ op: 'abandon', mission: m.id }, 'Mission dropped (−2 rep)'), { disabled: busy }), btn('Turn in', () => act({ op: 'complete', mission: m.id }, x => `+${x.paid} cr · ${x.mission.title}`), { disabled: busy || !m.ready, cls: m.ready ? 'pri' : '' }));
        body.append(r);
      }
      for (const m of v.board) {
        const r = el('div', 'gofRow wide'); r.dataset.mission = m.id; const n = el('div', 'n', m.title); if (m.factionOnly) n.append(el('span', 'gofTag', FACTIONS[m.faction].tag));
        n.append(el('small', '', `${'★'.repeat(m.diff)} · ${m.pay} cr${m.open.ok ? '' : ' · ' + why(m.open.reason) + (m.open.need != null ? ' (' + m.open.need + ')' : '')}`));
        r.append(n, btn(m.taken ? 'Taken' : 'Accept', () => act({ op: 'accept', mission: m.id }, 'Mission accepted'), { disabled: busy || m.taken || !m.open.ok || v.missions.length >= 3 }));
        body.append(r);
      }
    } else if (cur === 'factions') {
      for (const f of v.factions) {
        const r = el('div', 'gofRow wide'); r.dataset.faction = f.id; const n = el('div', 'n', f.name); n.append(el('span', 'gofTag', f.tag));
        n.append(el('small', '', `${f.blurb} Rep ${f.rep} · ${f.rank} · home ${STATIONS[f.home].name}${f.member ? ' · MEMBER' : f.join.ok ? ' · can join' : f.join.reason === 'locked' ? ' · join at rep ' + f.join.need + ' or after the Ashfall Ledger' : ''}`));
        r.append(f.member ? btn('Leave', () => act({ op: 'leave' }, 'You left the faction'), { disabled: busy }) : btn('Join', () => act({ op: 'join', faction: f.id }, `Welcome to the ${f.name}`), { disabled: busy || !f.join.ok || v.docked !== f.home }));
        body.append(r);
      }
      // the two NPC races (races-core.mjs): rep only, never joinable; raids mark you hostile for a while
      for (const rc of Object.values(RACES)) {
        if (v.rep?.[rc.id] == null) continue; const r = el('div', 'gofRow wide'); r.dataset.race = rc.id; const n = el('div', 'n', rc.name[0].toUpperCase() + rc.name.slice(1)); n.append(el('span', 'gofTag', rc.tag));
        n.append(el('small', '', `${rc.blurb} Rep ${v.rep[rc.id]} · ${v.rep[rc.id] <= HOSTILE_REP ? 'hostile: they attack on sight' : 'not hostile'} · home ${rc.home.name}`)); body.append(r); r.append(n);
      }
      const hs = Object.entries(v.hostile || {}); if (hs.length) body.append(el('div', 'gofRow wide', 'Wanted for convoy raids: ' + hs.map(([f, until]) => `${FACTIONS[f]?.name || RACES[f]?.short || f} (${Math.max(1, Math.round((until - Date.now()) / 60000))} min)`).join(' · ')));
    }
  }
  const off = onGof(render); render();
  term = { root, off, onClose, render, set: t => { cur = t; render(); } }; uiClass();
  return term;
}
function progressText(m) {
  if (m.type === 'courier') return `Deliver to ${STATIONS[m.to].name}`;
  if (m.type === 'mining') return `Bring ${m.units} ore`;
  return `${m.progress}/${m.units} down in ${SYSTEMS[m.system]?.name || ''}`;
}
export function missionLine(m) { return `${m.title} · ${m.ready ? 'ready to turn in' : progressText(m)}`; }

// ---------- KOTOR dialogue: numbered choices (1-4) over a close-up of the speaker (crew) or a comm hologram (outposts)
let dlg = null;
export const dialogueOpen = () => !!dlg;
function holo(canvas, color) {
  const x = canvas.getContext('2d'), w = canvas.width = 132, h = canvas.height = 150;
  x.fillStyle = '#05080a'; x.fillRect(0, 0, w, h); x.fillStyle = color; x.globalAlpha = .85;
  x.beginPath(); x.ellipse(w / 2, 56, 24, 30, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.moveTo(18, h); x.quadraticCurveTo(w / 2, 82, w - 18, h); x.fill();
  x.globalAlpha = .25; for (let y = 0; y < h; y += 3) { x.fillStyle = y % 6 ? '#000' : color; x.fillRect(0, y, w, 1); }
}
// A held Escape belongs to this dialogue until its physical release, even
// after the first press closes it. The retained City recap must not consume it.
const releaseDialogueEscape=()=>{window.__gofDialogueEscapeHeld=false;};
addEventListener('keyup',e=>{if(e.key==='Escape')releaseDialogueEscape();},true);
addEventListener('blur',releaseDialogueEscape);
addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(dlg||e.repeat&&window.__gofDialogueEscapeHeld)){
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat){window.__gofDialogueEscapeHeld=true;dlg?.leave();}
  }else if(dlg)dlg.key(e);
},true);
export function closeDialogue(silent = false) { if (!dlg) return; dlg.root.remove(); const d = dlg; dlg = null; uiClass(); if (!silent) op({ op: 'close' }); d.onClose?.(); }
// node = server-presented node ({ id, who, name, comm, color, text, choices:[{i,t,lock}] })
export function openDialogue(node, { onFocus, onClose, onEvent } = {}) {
  gofCss(); if (dlg) closeDialogue(true);
  const root = el('div', 'gofDlg'); root.id = 'bcSaga'; root.setAttribute('role','dialog');root.setAttribute('aria-label','Far Wake conversation');stopAll(root); document.body.append(root);
  const session={root,onClose,key:null,leave:()=>{if(!busy&&dlg===session)closeDialogue();}};
  dlg=session;uiClass();
  let busy = false, aside = '', reply = '';
  function show(n) {
    if(dlg!==session)return;
    root.replaceChildren(); if (!n) { closeDialogue(true); return; }
    onFocus?.(CAST[n.who]?.crew || null);
    if (n.comm || n.who === 'sys') { const h = el('div', 'holo'); h.style.setProperty('--c', n.color || '#ffb35c'); const cv = el('canvas'); holo(cv, n.who === 'sys' ? '#d8d0c0' : n.color); h.append(cv); if (n.who !== 'sys') root.append(h); }
    const box = el('div', 'box'); const who = el('div', 'who', n.name || ''); who.style.color = n.color || '#ffb35c';
    const head=el('div','dialogue-head');
    const leave=btn('Leave conversation',session.leave,{cls:'leave',disabled:busy});
    head.append(who,leave);box.append(head, el('div', 'say', n.text)); if (aside) box.append(el('div', 'aside', 'Dax: ' + aside));
    const replyNote=el('div','reply',reply);replyNote.setAttribute('role','status');box.append(replyNote);
    const ol = el('ol'); n.choices.forEach((c, k) => { const li = el('li'), b = btn('', () => pick(c), { disabled: busy || !!c.lock }); b.dataset.i = c.i; b.append(el('i', '', (k + 1) + '.'), el('span', '', c.t)); if (c.lock) b.append(el('small', '', c.lock)); li.append(b); ol.append(li); });
    box.append(ol);
    const v = gofView(); if (v?.saga) { const m = el('div', 'meter'); const bar = el('span'), mark = el('i'); mark.style.left = ((v.saga.align + 100) / 2) + '%'; bar.append(mark); m.append(el('b', '', 'DARK'), bar, el('b', '', 'LIGHT'), el('b', '', v.saga.label)); box.append(m); }
    root.append(box); session.node = n;
  }
  async function pick(c) {
    if (busy || dlg!==session) return; busy = true;
    for(const b of root.querySelectorAll('button'))b.disabled=true;
    root.querySelector('.reply').textContent='Waiting for reply…';
    const r = await op({ op: 'choose', node: session.node.id, i: c.i }); busy = false;
    // A superseded session's late response may update the shared GoF view,
    // but must never rebuild or dismiss a newer dialogue or its terminal.
    if(dlg!==session)return;
    if (!r.ok) { aside = ''; reply=why(r.reason||r.error); show(session.node); return; }
    reply='';
    aside = r.dax || ''; for (const e of r.events || []) onEvent?.(e, r);
    if (r.got) window.__bcNotify?.({ text: (r.got > 0 ? '+' : '') + r.got + ' cr', key: 'saga-cr', kind: 'hint' });
    if(dlg!==session)return;
    const next = r.view?.saga?.node; if (!next) { if (aside) window.__bcNotify?.({ text: 'Dax: ' + aside, key: 'saga-dax', kind: 'hint' }); closeDialogue(true); return; }
    show(next);
  }
  session.key = e => { const k = +e.key; if (k >= 1 && k <= 4 && session.node) { const c = session.node.choices[k - 1]; if (c && !c.lock) { e.preventDefault(); e.stopImmediatePropagation(); if(!e.repeat)pick(c); } } };
  show(node);
  return session;
}
export const missionTitle = n => MISSIONS[n]?.title || '';
export { GOODS };
