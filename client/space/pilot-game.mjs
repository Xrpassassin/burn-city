import { FRONTIER_SAVE, readFrontierSave, markFlown, preserveFlown, chooseShip, savedChoice } from '../js/space-last-ship.mjs';
import { guardStorage } from '../js/safe-save-core.mjs';   // validated saves + backup slot (Jan 1, 2027)
import * as THREE from 'three';
import { ITEMS, STATIONS, createMarketState, getStationQuote, tradeAtStation, fitItem, getShipStats } from './pilot-market.mjs';
import { CREW_ROSTER, CREW_SKILLS, CREW_ORDERS, createWing, hirePilot, setWingOrder, awardWingXp, unlockPilotSkill,
  pilotProgress, wingContribution, releasePilot } from './pilot-crew.mjs';
import { SITES, distance, inActionRange, assistFlight, hostilePosition, repairDamage } from './pilot-sortie.mjs';
import { drillAligned, startDrill, stepDrill, settleDrill, stowableOre } from './pilot-drill-core.mjs';
import { createDrillHud } from './pilot-drill.mjs';
import { createStationWalk } from './pilot-station.mjs';
import { edgeMarker, spaceDirection } from '../js/space-roam-core.mjs';
import { applyNose, HULL_MODEL, NOSE_OFFSET, SHIP_FACING_ON, poseShip, noseDir } from './space-ship-models.mjs';
import { GOF_HANGAR_ON, storedBonus } from './gof-hangar-core.mjs';
import { createShipFx } from './gof-hangar-fx.mjs';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fnum = x => Math.round(x).toLocaleString('en-US');
const cap = (s, n) => Math.max(0, Math.min(s, n));
const palette = { station: 0x79e9e8, ore: 0xffb673, hostile: 0xff6c72 };
function node(tag, text, cls) {
  const el = document.createElement(tag); if (text) el.textContent = text; if (cls) el.className = cls; return el;
}
function button(label, click) { const el = node('button', label); el.type = 'button'; el.addEventListener('click', click); return el; }
function mesh(geo, col, glow = 0) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, emissive: glow, emissiveIntensity: .9, metalness: .28, roughness: .75 }));
  return m;
}
function craft(color) {
  const g = new THREE.Group(), body = mesh(new THREE.ConeGeometry(5, 21, 5), 0x8b9ca8);
  body.rotation.x = -Math.PI / 2; g.add(body);
  for (const side of [-1, 1]) {
    const wing = mesh(new THREE.BoxGeometry(11, 1.5, 7), 0x52657b); wing.position.set(side * 6, -.8, 3); wing.rotation.z = side * -.18; g.add(wing);
    const burner = mesh(new THREE.CylinderGeometry(1.7, 2.5, 4, 6), color, color);
    burner.rotation.x = Math.PI / 2; burner.position.set(side * 4.5, 0, 9); g.add(burner);
  }
  return g;
}
function model(site) {
  const g = new THREE.Group();
  if (site.kind === 'hostile') return craft(palette.hostile);
  if (site.kind === 'ore') {
    const geo = new THREE.IcosahedronGeometry(18, 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = 1 + .13 * Math.sin(x * .221 + z * .45) + .08 * Math.cos(y * .36 + z * .18);
      p.setXYZ(i, x * r, y * r * .81, z * r * .94);
    }
    geo.computeVertexNormals(); g.add(mesh(geo, 0x534942));
    const color = { iron: 0xed895c, cobalt: 0x438dff, iridium: 0x82eacb }[site.item];
    for (let i = 0; i < 7; i++) {
      const v = mesh(new THREE.DodecahedronGeometry(3 + (i % 3)), color, color);
      v.position.set(Math.sin(i * 2.4) * 14, Math.cos(i * 1.3) * 11, Math.cos(i * 2.4) * 13); g.add(v);
    }
  } else {
    const ring = mesh(new THREE.TorusGeometry(35, 3, 7, 32), 0x62758b); ring.rotation.x = 1.1; g.add(ring);
    const ring2 = mesh(new THREE.TorusGeometry(29, .6, 5, 32), 0x173c43, 0x327078); ring2.rotation.x = 1.1; g.add(ring2);
    const spine = mesh(new THREE.CylinderGeometry(6, 9, 51, 8), 0x9caaaf); g.add(spine);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, pod = mesh(new THREE.BoxGeometry(18, 7, 8), 0x536173);
      pod.rotation.y = -a; pod.position.set(20 * Math.cos(a), 0, 20 * Math.sin(a)); g.add(pod);
      const lamp = mesh(new THREE.BoxGeometry(10, 1, 1), 0xb3faff, 0x47dadb); lamp.rotation.y = -a;
      lamp.position.copy(pod.position).y = 4; g.add(lamp);
    }
  }
  return g;
}
function line(color) {
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const o = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: .85 }));
  o.frustumCulled = false; o.visible = false; return o;
}
function beam(o, a, b) {
  const p = o.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; o.visible = true;
}
const css = `
#bcOrbital[hidden],#bcOrbital [hidden]{display:none!important}
#bcOrbital{position:fixed;inset:0;z-index:47;pointer-events:none;color:#dceff4;font:600 13px/1.32 system-ui}
#bcOrbital button,#bcOrbital select{font:inherit;min-height:44px;color:#ecfaff;background:#122633;border:1px solid #527783;border-radius:7px;padding:6px 10px;cursor:pointer;touch-action:manipulation}
#bcOrbital button:focus-visible,#bcOrbital select:focus-visible{outline:2px solid #91ebe4;outline-offset:2px}
#bcOrbital button:disabled{opacity:.45;cursor:default}#bcOrbital button[aria-pressed=true]{background:#234951;border-color:#8ee3df}
#bcOrbital .of-brief{position:absolute;top:max(calc(env(safe-area-inset-top) + 10px), 10px);left:12px;max-width:calc(100vw - 24px);padding:6px 10px;background:#09131de8;border-top:2px solid #75d5d1;border-radius:5px}
#bcOrbital .of-brief b{font:800 12px system-ui;letter-spacing:.14em;color:#9df0e5}
#bcOrbital .of-brief span{display:block;font-size:12px;color:#bed0d8}
#bcOrbital .of-controls{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 143px);display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px;width:min(600px,calc(100vw - 24px));}
#bcOrbital .of-controls>*{pointer-events:auto}#bcOrbital .of-controls select{min-width:0;max-width:46vw}#bcOrbital .of-controls p{flex:0 0 100%;text-align:center;margin:0;pointer-events:none}
#bcOrbital .of-controls p span{background:#0a151def;padding:3px 8px;border-radius:5px}
#bcOrbital .of-blip{position:absolute;top:0;left:0;padding:4px 8px;border:1px solid currentColor;background:#061320e8;border-radius:5px;letter-spacing:.06em}
#bcOrbital .of-station{pointer-events:auto;position:absolute;inset:8% max(10px,calc((100vw - 720px)/2)) 8%;display:grid;grid-template-rows:auto auto 1fr;overflow:hidden;background:#101d27;border:1px solid #7bb9bf;border-radius:12px;box-shadow:0 20px 90px #000e}
#bcOrbital .of-station header{padding:11px 14px;border-bottom:1px solid #42626b;display:flex;justify-content:space-between;align-items:center;gap:10px}
#bcOrbital .of-station h2,#bcOrbital .of-station h3,#bcOrbital .of-station p{margin:0}
#bcOrbital .of-tabs{display:flex;flex-wrap:wrap;gap:5px;padding:7px 10px;border-bottom:1px solid #42626b}
#bcOrbital .of-list{overflow:auto;overscroll-behavior:contain;padding:10px}
#bcOrbital .of-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;padding:7px 8px;background:#0b151d;border-left:2px solid #457883}
#bcOrbital .of-row small{display:block;color:#b6ccd5}
#bcOrbital .of-row>div{display:flex;flex-wrap:wrap;gap:5px}
#bcOrbital .of-row>span{flex:1;min-width:min(170px,100%)}
@media(max-width:600px){#bcOrbital .of-controls{bottom:calc(env(safe-area-inset-bottom) + 185px)}#bcOrbital .of-blip{font-size:11px}#bcOrbital .of-station{inset:calc(env(safe-area-inset-top) + 8px) 8px calc(env(safe-area-inset-bottom) + 8px)}}
`;

export function createPilotGame({ root, scene, camera, layer, walkPorts = true }) {
  const saved = readFrontierSave(localStorage);
  let market = createMarketState(saved.market), wing = createWing(saved.wing);
  let stats = getShipStats(market), shield = stats.shield, hull = stats.hull;
  let active = false, f = null, throttle = null, aim = SITES[0], auto = false, brake = false, station = null, tab = 'Exchange';
  let lastWing = null, combatHelp, miningHelp;
  // Space War (space-combat.mjs) takes over real-time combat when attached: hostile sites spawn patrols, it owns hull/shield.
  let war = null, navBody = false;
  const effects = (mode) => {
    if (lastWing !== wing) { lastWing = wing; combatHelp = miningHelp = null; }
    return mode === 'mining' ? (miningHelp ||= wingContribution(wing, mode)) : (combatHelp ||= wingContribution(wing, mode));
  };
  let task = null, drill = null, drillSeed = 0, notice = 'Select a destination or let the flight assist fly the approach.', elapsed = 0, updateIn = 0, lastMenuFocus = null;
  const remaining = Object.fromEntries(SITES.filter(s => s.kind === 'ore').map(s => [s.id, { units: s.units, back: 0 }]));
  const enemies = Object.fromEntries(SITES.filter(s => s.kind === 'hostile').map(s => [s.id, { hull: s.hull, back: 0 }]));
  const store = () => { try { guardStorage(localStorage).setItem(FRONTIER_SAVE, JSON.stringify(preserveFlown(readFrontierSave(localStorage),market,wing))); } catch {} };
  let loggedHull = null;
  const setMarket = result => {
    if (!result.ok) { notice = result.reason || 'Station declined this transaction.'; return false; }
    market = result.state; stats = getShipStats(market); store(); return true;
  };
  const group = new THREE.Group(); group.name = 'orbital_frontier'; group.visible = false; root.add(group);
  const sights = new Map(SITES.map(s => { const m = model(s); m.position.set(s.x, s.y, s.z); group.add(m); return [s.id, m]; }));
  const wings = Array.from({ length: 6 }, () => { const m = craft(0x7bedb7); m.visible = false; group.add(m); return m; });
  const hullModels = new Map([
    ['prospector', [0xffbd70, [1.65, .95, 1.05]]], ['raptor', [0x51d9f6, [1.14, .7, 1.35]]], ['vanguard', [0xb2a3ff, [1.9, 1.25, 1.5]]],
    ['talon', [0x5fd3ff, [.6, .46, .66]]], ['mender', [0xd59bff, [.74, .56, .66]]], ['warden', [0xffc35a, [1.02, .62, .84]]],
    ['striker', [0x6fb8ff, [.72, .5, .8]]], ['zenith', [0x8fc0ff, [1.2, .9, 1.5]]],
  ].map(([id, [color, scale]]) => {
    const m = craft(color); m.scale.set(...scale); m.visible = false; group.add(m); return [id, m];
  }));
  const wingTarget = V();
  const fx = [line(0xffbd78), line(0xef6672), ...wings.map(() => line(0x7bedb7))]; group.add(...fx);
  group.traverse(o => o.layers.set(layer));
  // outfitting-bay visuals (gof-hangar-fx.mjs): engine glow by booster, shield shimmer, drones. Hidden until warmed.
  let shipFx = null, fxReady = false, fxKey = '';
  if (GOF_HANGAR_ON) {
    shipFx = createShipFx({ THREE, layer, lowTier: !!(globalThis.__city?.MOBILE || globalThis.__city?.TIER === 'low') });
    shipFx.group.visible = false; group.add(shipFx.group);
    const R = globalThis.__city?.R;
    const warm = () => { fxReady = true; fxKey = ''; };
    // compile walks the object regardless of visibility; a camera on the space layer only = the light set used in flight;
    // against the composer's read buffer (the target the City renders into), like city-space/burn-station warm-ups
    if (R?.compileAsync) { shipFx.warmAll(); const cam = camera.clone(); cam.layers.set(layer);
      const comp = globalThis.__city?.comp, rt0 = R.getRenderTarget();
      let p; try { if (comp?.readBuffer) R.setRenderTarget(comp.readBuffer); p = R.compileAsync(shipFx.group, cam, scene); } catch (e) { p = Promise.reject(e); } finally { R.setRenderTarget(rt0); }
      p.catch(() => {}).finally(() => { shipFx.group.visible = false; warm(); }); }
    else warm();
  }
  const hullLen = id => { const m = hullModels.get(id); const g = m?.geometry; if (!m || !g?.attributes?.position || !m.isInstancedMesh) return id === 'cb1' ? 14 : 16;
    if (!g.boundingBox) g.computeBoundingBox(); return (g.boundingBox.max.z - g.boundingBox.min.z) * m.scale.z; };
  function poseFx(dt) {
    if (!shipFx) return;
    shipFx.group.visible = fxReady && !!f && !station;
    if (!shipFx.group.visible) return;
    const b = storedBonus(market.ship), key = [market.ship, market.fitted.boost, market.fitted.shield, b?.shieldTier, b?.drones, hullModels.get(market.ship)?.isInstancedMesh].join();
    if (key !== fxKey) { fxKey = key; shipFx.set({ boost: market.fitted.boost, shieldItem: market.fitted.shield, shieldTier: b?.shieldTier || 0, drones: b?.drones || 0, length: hullLen(market.ship) }); }
    poseShip(shipFx.group, HULL_MODEL[market.ship] || market.ship, f.x, f.y, f.z, f.yaw, f.pitch, f.roll || 0);
    shipFx.frame(dt, (f.speed || 0) / 760, shield);
  }

  const style = node('style'); style.textContent = css; document.head.append(style);
  const hud = node('div'); hud.id = 'bcOrbital'; hud.hidden = true; document.body.append(hud);
  const brief = node('div', null, 'of-brief'), title = node('b', 'ORBITAL FRONTIER'), readout = node('span');
  brief.append(title, readout);
  const controls = node('div', null, 'of-controls');
  const select = node('select'); select.setAttribute('aria-label', 'Frontier destination');
  for (const s of SITES) select.add(new Option(s.name, s.id));
  const autoButton = button('Assist flight', () => {
    if (!active || station || !f) return;
    auto = !auto; brake = false; task = null; notice = auto ? 'Assist following your selected destination. Manual input cancels.' : 'Manual flight.';
    refresh();
  });
  select.addEventListener('change', () => {
    aim = SITES.find(s => s.id === select.value) || SITES[0]; task = null; notice = ''; refresh();
  });
  const engage = button('Approach', act);
  for (const control of [autoButton, engage]) control.addEventListener('click', e => { if (e.detail && !station) control.blur(); });
  const order = node('select'); order.setAttribute('aria-label', 'Wing order');
  for (const [id, v] of Object.entries(CREW_ORDERS)) order.add(new Option(v.label || v.name || id, id));
  order.addEventListener('change', () => { wing = setWingOrder(wing, order.value); store(); refresh(); });
  const note = node('span'), noteWrap = node('p'); noteWrap.append(note);
  controls.append(select, autoButton, engage, order, noteWrap);
  const blip = node('div', null, 'of-blip'); blip.setAttribute('aria-hidden', 'true');
  const panel = node('section', null, 'of-station'); panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'bcOrbitalPort');
  const header = node('header'), headingWrap = node('div'), heading = node('h2'), recap = node('p');
  heading.id = 'bcOrbitalPort'; headingWrap.append(heading, recap);
  const undock = button('Undock', leaveService); header.append(headingWrap, undock);
  const tabs = node('div', null, 'of-tabs'), list = node('div', null, 'of-list');
  for (const id of ['Exchange', 'Outfit', 'Cantina', 'Wing']) {
    const b = button(id, () => { tab = id; showPort(); }); b.dataset.tab = id; tabs.append(b);
  }
  panel.append(header, tabs, list); hud.append(brief, blip, controls, panel);
  const drillHud = createDrillHud(() => finishDrill());
  function finishDrill() {
    if(!drill)return;
    const state=drill, field=remaining[aim.id], out=settleDrill(state,market);
    drill=null;task=null;field.units=Math.max(0,field.units-out.spent);
    if(!field.units)field.back=elapsed+55;
    if(out.ore||out.core){
      market=out.market;stats=getShipStats(market);wing=awardWingXp(wing,out.ore*8+(out.core?10:0),'mining');store();
    }
    notice=state.status==='fracture'?'The rock fractured. Loose ore from this attempt was lost.'
      :out.ore||out.core ? `${out.ore} ore stowed${out.core?' + intact core':''}.${state.core&&!out.core?' No room for the core.':''}`
        :'Drill retracted. No ore recovered.';
    controls.hidden=false; brief.hidden=false; drillHud.close();refresh();
  }
  const physical = walkPorts && scene ? createStationWalk({scene,camera,onAction:useStationTerminal}) : null;
  function useStationTerminal(id) {
    if (!station || !physical?.active) return;
    if (id === 'airlock') { closePort(); return; }
    const title = { exchange:'Exchange',outfit:'Outfit',cantina:'Cantina',wing:'Wing' }[id];
    if (!title) return;
    physical.panel(true); tab = title; tabs.hidden = true; undock.textContent = 'Return to station';
    notice = ''; panel.hidden = false; showPort(); undock.focus();
  }
  function leaveService() {
    if (!physical?.active) { closePort(); return; }
    panel.hidden = true; physical.panel(false); physical.focusInteract();
  }
  for (const event of ['pointerdown', 'click']) hud.addEventListener(event, e => e.stopPropagation());
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || panel.hidden || !station) return;
    e.preventDefault(); e.stopImmediatePropagation(); leaveService();
  }, true);
  panel.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const all = Array.from(panel.querySelectorAll('button:not(:disabled),select:not(:disabled)'))
      .filter(el => !el.closest('[hidden]'));
    if (!all.length) return;
    if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); all.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === all.at(-1)) { e.preventDefault(); all[0].focus(); }
  });
  function row(name, description, entries = []) {
    const box = node('div', null, 'of-row'), txt = node('span'), actions = node('div');
    txt.append(node('b', name), node('small', description));
    actions.append(...entries); box.append(txt, actions); list.append(box);
  }
  function action(label, fn, disabled = false) {
    const b = button(label, () => { if (station) { fn(); showPort(); refresh(); } }); b.disabled = disabled; return b;
  }
  function showPort() {
    if (!station) return;
    const before = document.activeElement, scrollTop = list.scrollTop;
    const wasAction = list.contains(before);
    heading.textContent = physical?.active ? station.name + ' · ' + tab : station.name;
    recap.textContent = `${fnum(market.credits)} CR · cargo ${stats.cargoUsed}/${stats.cargoLimit} · ${notice || 'Orbital credits are earned in-game only'}`;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(tab === b.dataset.tab));
    list.replaceChildren();
    if (tab === 'Exchange' || tab === 'Outfit') {
      if (tab === 'Exchange') row('Market bulletin', STATIONS[station.id].description);
      for (const [id, it] of Object.entries(ITEMS)) {
        const kind = it.group;
        const goods = !!it.volume;
        if (goods !== (tab === 'Exchange')) continue;
        const q = getStationQuote(station.id, id);
        const held = (market.cargo?.[id] || 0), owned = market.inventory?.[id] || (market.ship === id ? 1 : 0);
        const buy = n => { if (setMarket(tradeAtStation(market, station.id, id, 'buy', n))) notice = 'Purchase complete.'; };
        const sell = n => { if (setMarket(tradeAtStation(market, station.id, id, 'sell', n))) notice = 'Sale complete.'; };
        const trade = [];
        if (q?.buy != null && q.buy > 0) trade.push(action(`Buy · ${q.buy} CR`, () => buy(1), market.credits < q.buy || !goods && owned > 0));
        const bulk = goods && Math.min(99, Math.floor((stats.cargoLimit - stats.cargoUsed) / it.volume), Math.floor(market.credits / (q?.buy || 1)));
        if (q?.buy && bulk >= 5) trade.push(action(`Buy 5 · ${q.buy * 5} CR`, () => buy(5)));
        if (q?.sell != null && q.sell > 0 && goods) trade.push(action(`Sell · ${q.sell} CR`, () => sell(1), held < 1));
        if (q?.sell > 0 && held > 1 && goods) trade.push(action(`Sell all · ${fnum(q.sell * held)} CR`, () => sell(held)));
        const equipped = market.ship === id || Object.values(market.fitted).includes(id);
        if (!goods && owned > 0 && !equipped && q?.sell) trade.push(action(`Sell · ${q.sell} CR`, () => sell(1)));
        if (!goods && owned > 0 && !equipped) trade.push(action('Fit / fly', () => {
          if (it.group === 'Hulls' && it.wingSlots < wing.pilots.length) { notice = 'Dismiss a pilot before switching to this hull.'; return; }
          if (setMarket(fitItem(market, id))) { shield = stats.shield; hull = stats.hull; notice = 'Loadout updated.'; if (it.group === 'Hulls') chooseShip(localStorage, id); }
        }));
        if (goods || q?.buy || owned) row(it.name, goods ? `${held} in hold · ${it.volume} cargo/unit`
          : it.hull ? `${it.hull} hull · ${it.cargoLimit} cargo · ${it.wingSlots} wing slots${equipped ? ' · active hull' : ''}`
            : `${kind} · power ${it.power}${equipped ? ' · fitted' : ''}`, trade);
      }
    } else if (tab === 'Cantina') {
      for (const p of CREW_ROSTER) {
        const hired = wing.pilots.some(x => x.id === p.id);
        row(p.name, `${p.grade} ${p.role} · ${p.description}`, [action(hired ? 'Hired' : `Hire · ${p.cost} CR`, () => {
          const r = hirePilot(wing, p.id, market.credits, stats.wingSlots);
          if (r.ok) { wing = r.wing; market = { ...market, credits: r.credits }; store(); notice = `${p.name} joined your wing.`; }
          else notice = r.error || 'Unable to hire.';
        }, hired || wing.pilots.length >= stats.wingSlots || p.cost > market.credits)]);
      }
    } else {
      if (!wing.pilots.length) row('No pilots', 'Hire a pilot in the Cantina. Your wing earns XP by flying sorties with you.');
      for (const p of wing.pilots) {
        const profile = CREW_ROSTER.find(x => x.id === p.id), progress = pilotProgress(p);
        row(profile.name, `Level ${progress.level} · ${progress.xp} XP · ${progress.skillPoints} skill pts`,
          [action('Dismiss', () => { wing = releasePilot(wing, p.id); store(); notice = `${profile.name} dismissed.`; })]);
        for (const s of CREW_SKILLS.filter(x => x.role === profile.role || x.role === 'all' || x.role === 'any' || !x.role)) {
          const unlocked = p.skills.includes(s.id), available = unlockPilotSkill(wing, p.id, s.id).ok;
          const req = s.requires.map(id => CREW_SKILLS.find(sk => sk.id === id)?.name || id);
          row(s.name, `${s.description} · Lv ${s.level} · ${s.cost} pt${req.length ? ' · after ' + req.join(', ') : ''}`, [action(unlocked ? 'Unlocked' : 'Train', () => {
            const r = unlockPilotSkill(wing, p.id, s.id);
            if (r.ok) { wing = r.wing; store(); notice = `${s.name} trained.`; } else notice = r.error || 'Skill locked.';
          }, unlocked || !available)]);
        }
      }
    }
    list.scrollTop = scrollTop;
    if (wasAction) (tabs.hidden ? undock : tabs.querySelector('[aria-pressed="true"]'))?.focus({ preventScroll: true });
  }
  function closePort() {
    physical?.leave(); station = null; panel.hidden = true; controls.hidden = false; controls.inert = false; brief.hidden = false;
    notice = 'Undocked. Pick a destination, or steer manually.';
    if (active && lastMenuFocus) lastMenuFocus.focus({ preventScroll: true });
    lastMenuFocus = null; refresh();
  }
  function current() {
    if (aim.kind !== 'hostile') return aim;
    return hostilePosition(aim, elapsed, f, task === 'fight');
  }
  function act() {
    if (!active || !f || station || drill) return;
    if (task) { task = null; notice = 'Action cancelled.'; refresh(); return; }
    if (aim.kind === 'ore' && stats.mining <= 0) { notice = 'Fit a mining laser at a station first.'; refresh(); return; }
    if (!inActionRange(f, aim, current()) || brake && aim.kind !== 'hostile' && f.speed > 18) return;
    if (aim.kind==='ore') {
      if(f.speed>21||!drillAligned(f,aim))return;
      if (!stowableOre(market,aim.item)) { notice='The hold is full. Sell cargo at a station.';refresh();return; }
    }
    auto = false; brake = true;
    if (aim.kind === 'station') {
      station = aim; shield = stats.shield; hull = stats.hull; war?.onDock?.(station.id);
      notice = ''; tab = 'Exchange'; lastMenuFocus = engage; controls.hidden = true; controls.inert = true;
      if (physical?.enter(station.id)) {
        brief.hidden = true; blip.hidden = true;
        if (document.activeElement === engage) engage.blur();
      } else {
        tabs.hidden = false; undock.textContent = 'Undock'; panel.hidden = false; showPort(); undock.focus();
      }
    } else if (aim.kind === 'ore' && remaining[aim.id].units > 0) {
      drill=startDrill(aim.item,remaining[aim.id].units,stats.mining,effects('mining').mining,(++drillSeed*1.67+aim.x*.02)%143);
      if (!drill) return;
      task='mine'; controls.hidden=true;brief.hidden=true;blip.hidden=true;
      notice='';drillHud.open(aim.name);drillHud.render(drill,0);
    } else if (aim.kind === 'hostile' && war) {
      // shared patrols (server/space-patrol.js) spawn on approach; you join by locking one and firing, no engage step
      if (war.sharedOnline?.()) { war.engageSite(aim); notice = `${aim.name}: lock a pirate (TGT) and fire to join the fight.`; }
      else notice = war.engageSite(aim) ? `${aim.name}: patrol inbound. Weapons free.` : war.waitingForPatrol?.() ? 'Connecting to the shared patrol. Try again shortly.' : 'Patrol already engaged or regrouping.';
    } else if (aim.kind === 'hostile' && enemies[aim.id].hull > 0) {
      task = 'fight'; notice = 'Weapons hot. Point your nose at the target for full damage. Thrust to evade.';
    }
    refresh();
  }
  function refresh() {
    const r = f ? distance(f, current()) : null;
    const site = aim.kind === 'ore' ? remaining[aim.id] : enemies[aim.id];
    const locked = aim.kind === 'ore' ? site.units <= 0 : aim.kind === 'hostile' && site.hull <= 0;
    const within=!!f&&inActionRange(f,aim,current());
    const facingOre=aim.kind!=='ore'||!!f&&f.speed<=21&&drillAligned(f,aim);
    const can=within&&facingOre&&(!brake||aim.kind==='hostile'||f.speed<=18);
    const text=task ? 'Cease action' : locked ? 'Recovering' : !can ? (within&&!facingOre?'Slow & face the rock':'Approach')
      : ({ station: physical ? 'Dock & disembark' : 'Dock & trade', ore: 'Anchor drill', hostile: war?.sharedOnline?.() ? 'Lock on & fire' : 'Engage pirate' })[aim.kind];
    if (engage.textContent !== text) engage.textContent = text;
    engage.disabled = !task && (!can || locked);
    order.hidden = !wing.pilots.length || !!war; order.value = wing.order;
    controls.classList.toggle('of-nav-body', navBody);
    autoButton.setAttribute('aria-pressed', String(auto));
    const details = `${fnum(market.credits)} CR · HULL ${Math.ceil(hull)} · SHIELD ${Math.ceil(shield)} · CARGO ${stats.cargoUsed}/${stats.cargoLimit}`;
    if (readout.textContent !== details) readout.textContent = details;
    const distanceText = r == null ? '' : `${aim.name} · ${fnum(r)} m`;
    const progress = task === 'fight' ? `Contact hull ${Math.ceil(site.hull)} · ` : task === 'mine' ? `${site.units} ore remaining · ` : '';
    const t = station ? '' : [progress + distanceText, notice].filter(Boolean).join(' / ');
    if (note.textContent !== t) note.textContent = t;
  }
  const api = {
    enter(departureHull) {
      if (active) return;
      if (departureHull && market.ship !== departureHull) {
        // A restored hull still has to be owned and fit the current cargo.
        const r = fitItem(market,departureHull);
        if (r.ok) { market = r.state; stats = getShipStats(market); store(); }
      }
      active = true; loggedHull = null; group.visible = true; hud.hidden = false; brake = false; refresh();
    },
    exit() { if (!active) return; active = false; if (shipFx) shipFx.group.visible = false; throttle = null; if(drill){drill=null;drillHud.close();} closePort(); task = null; auto = false; brake = false; f = null; group.visible = false; hud.hidden = true; wings.forEach(o => { o.userData.flying = false; }); fx.forEach(o => { o.visible = false; }); },
    get docked() { return !!station; },
    // ---- Space War hooks (space-combat.mjs / space-fleet-ui.mjs)
    attachWar(w) { war = w; },
    // Space War swaps the procedural hull crafts for open-source ship models (space-ship-models.mjs; ?shipmodels=0 keeps these)
    setHullModels(map) {
      for (const [id, obj] of Object.entries(map || {})) {
        const old = hullModels.get(id); if (!old) continue;
        group.remove(old); obj.visible = false; obj.layers.set(layer); group.add(obj); hullModels.set(id, obj);
      }
    },
    get hullModelIds() { return [...hullModels].map(([id, o]) => id + ':' + (o.isInstancedMesh ? 'model' : 'craft')); },
    get market() { return market; },
    setMarket(m) { market = createMarketState(m); stats = getShipStats(market); store(); refresh(); },
    get wing() { return wing; },
    setWing(w) { wing = createWing(w); store(); refresh(); },
    get shipStats() { return stats; },
    setVitals(h, s) { hull = h; shield = s; },
    // nav merged into the flight waypoint list: a site id aims the frontier; any other id (a body) hides its controls
    aimAt(id) {
      const s = SITES.find(x => x.id === id); navBody = !s;
      if (s && s !== aim) { aim = s; select.value = s.id; task = null; auto = false; notice = ''; refresh(); }
      return !!s;
    },
    get aim() { return aim; },
    sites: SITES,
    get walkingPort() { return !!physical?.active; },
    get drilling() { return !!drill; },
    get shipFx() { return shipFx ? { ready: fxReady, visible: shipFx.group.visible, ...shipFx.stats() } : null; },
    get customHull() { return active && market.ship !== 'cb1'; },
    // ?shipfacingtest=1: the hull you fly vs the flight direction (dot ≈ 1 = nose first)
    facing() {
      const model = hullModels.get(market.ship); if (!active || !f || !model) return { id: market.ship, active, shown: false };
      model.updateWorldMatrix(true, false); const q = new THREE.Quaternion(); model.getWorldQuaternion(q);
      const n = noseDir(HULL_MODEL[market.ship] || market.ship, q), d = spaceDirection(f.yaw, f.pitch);
      return { id: market.ship, active, shown: model.visible, model: model.isInstancedMesh ? 'glb' : 'craft', nose: n.toArray().map(x => +x.toFixed(4)), fwd: [d.x, d.y, d.z].map(x => +x.toFixed(4)), dot: +(n.x * d.x + n.y * d.y + n.z * d.z).toFixed(4) };
    },
    get flightLabel() { return active ? ITEMS[market.ship].name + ' · Orbital Frontier' : null; },
    controls(input, flight) {
      if (!active) return input;
      if (station || drill) return { brake: true };
      const thrustChanged = throttle != null && Math.abs(input.throttle - throttle) > .02;
      throttle = input.throttle;
      if (Math.abs(input.x || 0) > .15 || Math.abs(input.y || 0) > .15 || input.boost || thrustChanged) {
        auto = false;
        if (input.boost || thrustChanged || task !== 'fight') brake = false;
      }
      if (input.brake) { auto = false; brake = true; }
      if (auto) {
        const approach = assistFlight(flight, aim);
        if (approach.arrived) { auto = false; brake = true; notice = 'Holding position.'; }
        return { ...approach.controls, boostScale: Math.max(.8, stats.boost / 1.22), turnScale: stats.handling ?? 1 };
      }
      return { ...input, brake: brake || input.brake, boostScale: Math.max(.8, stats.boost / 1.22), turnScale: stats.handling ?? 1 };
    },
    frame(dt, flight) {
      if (!active) return;
      dt = Math.max(0, Math.min(.075, dt)); elapsed += dt; f = flight;
      if (physical?.active) { physical.frame(dt); return; }
      if (!station && flight.speed > 5 && loggedHull !== market.ship) {
        loggedHull = market.ship;
        // Keep equipment and currency in the normal save path. A merely fitted
        // (but never flown) ship must not replace the one waiting at the airport.
        if (!readFrontierSave(localStorage).market) store();
        markFlown(localStorage, market.ship);
      }
      if (task==='fight' && !inActionRange(f,aim,current())) { task=null;notice='Lost lock. Move closer.'; }
      let hit=false,mining=false;
      if (drill) {
        mining=true;
        if(!document.hidden)drill=stepDrill(drill,drillHud.input(),dt);
        if(drill.status!=='cutting')finishDrill();
        else drillHud.render(drill,Math.min(drill.loose,stowableOre(market,aim.item)));
      } else if (task === 'fight') {
        hit = true;
        const foe = enemies[aim.id], help = effects('combat');
        const p = current(), d = spaceDirection(f.yaw, f.pitch), range = Math.max(1, distance(f, p));
        const alignment = ((p.x - f.x) * d.x + (p.y - f.y) * d.y + (p.z - f.z) * d.z) / range;
        const aimBonus = .42 + cap(1, (alignment + .15) / .9) * .58;
        foe.hull = Math.max(0, foe.hull - (stats.weapon * aimBonus + help.damage) * dt);
        ({ hull, shield } = repairDamage(shield, hull, aim.dps * (1 - help.guard) * (f.speed > 110 ? .65 : 1) * dt));
        if (hull <= 0) {
          foe.hull = aim.hull; task = null; brake = false; notice = 'Disengaged by emergency systems. Dock for full repairs.';
          hull = Math.min(stats.hull, 12); market = { ...market, credits: Math.max(0, market.credits - 40) }; store();
        } else if (foe.hull <= 0) {
          foe.back = elapsed + 75; task = null;
          const pay = Math.round(aim.bounty * (1 + (stats.scan || 0)));   // outfitting-bay scanner bonus
          wing = awardWingXp(wing, aim.xp, 'combat'); market = { ...market, credits: market.credits + pay };
          notice = `Bounty paid: ${pay} CR. Wing earned sortie XP.`; store();
        }
      } else {
        shield = Math.min(stats.shield, shield + dt * 2.5);
      }
      const target = current();
      for (const [id, model] of hullModels) {
        model.visible = market.ship === id;
        if (model.visible) {
          model.position.set(f.x, f.y, f.z);
          // f is LOCAL to the space root (60 km up): Object3D.lookAt takes a WORLD target, so the old lookAt aimed every
          // custom hull's nose at the ground in free flight (Dec 9 fix). poseShip builds the rotation from yaw/pitch/roll.
          if (SHIP_FACING_ON) poseShip(model, HULL_MODEL[id] || id, f.x, f.y, f.z, f.yaw, f.pitch, f.roll || 0);
          else { const d = spaceDirection(f.yaw, f.pitch); model.lookAt(f.x + d.x, f.y + d.y, f.z + d.z);
            model.rotateY(Math.PI); model.rotateZ(-f.roll); applyNose(HULL_MODEL[id] || id, model.quaternion); }   // ?shipfacing=0: old path
        }
      }
      poseFx(dt);
      for (const s of SITES) {
        const o = sights.get(s.id), ore = remaining[s.id], foe = enemies[s.id];
        if (ore && ore.back && elapsed > ore.back) { ore.back = 0; ore.units = s.units; }
        if (foe && foe.back && elapsed > foe.back) { foe.back = 0; foe.hull = s.hull; }
        o.visible = (!ore || ore.units > 0) && (!foe || foe.hull > 0) && !(war && foe);
        if (s.kind === 'hostile') {
          const p = hostilePosition(s, elapsed, f, s === aim && hit);
          o.position.set(p.x, p.y, p.z); if (SHIP_FACING_ON) o.lookAt(f.x + root.position.x, f.y + root.position.y, f.z + root.position.z); else o.lookAt(f.x, f.y, f.z); o.rotateY(Math.PI);   // world target
        } else o.rotation.y += dt * (s.kind === 'ore' ? .13 : .07);
      }
      fx.forEach(o => { o.visible = false; });
      if ((hit || mining) && (mining || Math.sin(elapsed * 25) > -.25)) beam(fx[0], f, target);
      if (hit && Math.sin(elapsed * 18) > .15) beam(fx[1], target, f);
      const contributions = effects(mining ? 'mining' : 'combat').pilots;
      wings.forEach((o, i) => {
        const pilot = wing.pilots[i];
        o.visible = !!pilot && !station && !war; if (!o.visible) return;
        const side = i % 2 ? -1 : 1, gap = (Math.floor(i / 2) + 1) * 20;
        const fire = hit && contributions.some(p => p.id === pilot.id && p.damage > 0);
        const work = mining && contributions.some(p => p.id === pilot.id && p.mining > 0);
        const press = fire || work;
        const x = f.x + Math.cos(f.yaw) * side * gap - Math.sin(f.yaw) * (press ? -18 : 22 + gap);
        const z = f.z + Math.sin(f.yaw) * side * gap + Math.cos(f.yaw) * (press ? -18 : 22 + gap);
        const place = wingTarget.set(x, f.y + 8 + i * 4 + Math.sin(elapsed * 1.6 + i) * 2, z);
        if (!o.userData.flying || o.position.distanceToSquared(place) > 250000) o.position.copy(place);
        else o.position.lerp(place, 1 - Math.exp(-dt * 4));
        o.userData.flying = true; o.rotation.set(f.pitch * .3, -f.yaw, 0);
        if (press && Math.sin(elapsed * 15 + i) > -.15) beam(fx[i + 2], o.position, target);
      });
      // Move the selected destination marker in camera space without adding a second world renderer.
      if ((updateIn -= dt) <= 0) {
        updateIn = .1; refresh();
        camera.updateMatrixWorld();
        const local = V(target.x, target.y, target.z).add(root.position), view = local.clone().applyMatrix4(camera.matrixWorldInverse);
        const p = local.project(camera);
        const e = view.z < -1 ? edgeMarker(p.x, p.y, false, { x: .74, y: .61 })
          : edgeMarker(view.x || 0, view.y || -.001, false, { x: .74, y: .61 });
        blip.hidden = !!station||!!drill||navBody;
        blip.style.transform = `translate(${((e.x + 1) / 2 * innerWidth).toFixed(0)}px,${((1 - e.y) / 2 * innerHeight).toFixed(0)}px) translate(-50%,-50%)`;
        blip.style.color = '#' + palette[aim.kind].toString(16);
        const marker = (e.on ? '◈ ' : '◇ ') + aim.name;
        if (blip.textContent !== marker) blip.textContent = marker;
      }
    },
    stats: () => ({ credits: market.credits, cargo: { ...market.cargo }, hull, shield, stations: SITES.length,
      wing: wing.pilots.map(x => ({ ...x })), docked: station?.id || null, drill:drill?{...drill}:null, interior: physical?.stats()||null, destination: aim.id, action: task, flying: active })
  };
  try { const q = new URLSearchParams(location.search); if (q.get('shipfacingtest') === '1' || q.get('debug') === '1')
    window.__shipFacing = { on: SHIP_FACING_ON, offsets: NOSE_OFFSET, hull: () => api.facing(), saved: () => savedChoice(localStorage) }; } catch {}
  return api;
}
