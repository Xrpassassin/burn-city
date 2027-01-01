// Galaxy on Fire v1 runtime in open space (lazy, after space-roam): jump gates between the Burn system, the Ashfall Belt
// and the Crimson Veil, the two outposts (docked through their terminal), the Ashfall asteroid field (mining), saga markers
// and pirate spawns for bounty/defend/saga objectives. Rules + every credit live on the server (gof-net -> /api/space/gof).
// Draws in a system: gates 2 (one instanced ring + one instanced disc), outpost 1, rocks 1 (instanced), nebula 1 (instanced
// sprites as one Points), mining beam 1 while mining. Programs: MeshBasic + MeshStandard flat + Points, compiled on
// first draw. Only the active system owns rendered content. No lights added.
import { P2, labelSide, hudKeepouts, polish2Css } from './polish2.mjs';
import * as THREE from 'three';
import { readFrontierSave, gofShipPlan, noteGofShip, chooseShip } from '../js/space-last-ship.mjs';
import { SYSTEMS, STATIONS, GATE_PROMPT, DOCK_PROMPT, EQUIP, rng, hash32 } from './gof-core.mjs';
import { OBJECTIVES } from './saga-core.mjs';
import { refresh, op, gofView, onGof, why } from './gof-net.mjs';
import { openTerminal, closeTerminal, terminalOpen, openDialogue, dialogueOpen, gofCss } from './gof-ui.mjs';
import { edgeMarker, formatRange, spaceState } from '../js/space-roam-core.mjs';
import { registerArea, storyLeg } from '../js/datapad-core.mjs';
import { getDatapad } from '../js/datapad.mjs';
import { LINKS, FACTIONS } from './gof-core.mjs';
import { RACES as RACE_INFO } from './races-core.mjs';

const Q = new URLSearchParams(location.search);
export const SAGA_ON = Q.get('saga') !== '0';
const STORY_ROUTE = Q.get('storyroute') !== '0';   // read-only story-navigation aid
const RACES_Q = Q.get('races') !== '0';   // NPC races + fleets + convoys (space-races.mjs)
const WAR_Q = Q.get('war') !== '0';       // Faction War territory map, ranks, squad leaders, PvP (faction-war.mjs)
const CQ_Q = Q.get('spaceconquest') !== '0' && Q.get('conquest') !== '0';   // space Conquest (space-conquest.mjs)
const CAP_Q = (() => { try { return new URLSearchParams(location.search).get('capships') !== '0'; } catch { return true; } })();
const say = (text, key = 'gof') => window.__bcNotify?.({ text, key, kind: 'hint' });

export function createGof({ city, roam, war, frontier, iss, setFlight, getFlight, plotFlightWaypoint, stationEnabled = true, layer }) {
  const c = city, S = c.S, C = c.C, low = c.MOBILE || c.TIER === 'low';
  gofCss();
  const root = new THREE.Group(); root.name = 'gof_sectors'; roam.root.add(root);
  // ---- shared geometry/materials
  const gateMat = new THREE.MeshBasicMaterial({ color: 0xffa64a, toneMapped: false, fog: false });
  const discMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: .95, metalness: .05, flatShading: true, fog: false });
  const hullMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .35, emissive: 0x2a1406, fog: false });
  const nebMat = new THREE.PointsMaterial({ size: 2600, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: .16, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, map: glow() });
  const ringGeo = new THREE.TorusGeometry(120, 9, 8, low ? 32 : 48), discGeo = new THREE.CircleGeometry(112, low ? 24 : 40), rockGeo = new THREE.IcosahedronGeometry(1, 0);
  function glow() { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); }
  function outpostGeo(seed, scale) {   // procedural outpost: hub + ring + spokes + docking arm, merged, vertex-coloured (1 draw)
    const parts = [], r = rng(seed), col = (g, hex) => { const cc = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) cc.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.toNonIndexed ? g : g; };
    const add = (g, hex, m) => { g.applyMatrix4(m); const part = g.index ? g.toNonIndexed() : g; if (part !== g) g.dispose(); parts.push(col(part, hex)); };
    const M = new THREE.Matrix4();
    add(new THREE.CylinderGeometry(18, 22, 60, 12), 0x4a4036, M.identity());
    add(new THREE.TorusGeometry(70, 6, 6, 24), 0x6a5a48, M.makeRotationX(Math.PI / 2));
    for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(4, 4, 70), 0x3a332c, M.makeRotationY(k * Math.PI / 4).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0)));
    add(new THREE.BoxGeometry(10, 10, 46), 0xff8a3a, M.makeTranslation(0, -10, 40));
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(8 + r() * 10, 6, 8 + r() * 10), 0x5a4c3e, M.makeTranslation((r() - .5) * 40, 30 + r() * 10, (r() - .5) * 40));
    const pos = [], colr = []; for (const g of parts) { pos.push(...g.attributes.position.array); colr.push(...g.attributes.color.array); g.dispose(); }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos.map(v => v * scale), 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); out.computeVertexNormals(); return out;
  }
  // ---- per system content
  const depleted = new Map();
  let resident = null, disposed = false;
  const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), V = new THREE.Vector3(), One = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
  function buildSystem(s) {
    const g = new THREE.Group(); g.name = 'gof_' + s.id;
    const ownedGeometry = [];
    const gates = Object.entries(s.gates), rings = new THREE.InstancedMesh(ringGeo, gateMat, gates.length), discs = new THREE.InstancedMesh(discGeo, discMat, gates.length);
    gates.forEach(([to, p], i) => { E.set(0, Math.atan2(p.x, p.z), 0); Qn.setFromEuler(E); M4.compose(V.set(p.x, p.y, p.z), Qn, One); rings.setMatrixAt(i, M4); discs.setMatrixAt(i, M4); });
    g.add(rings, discs); rings.frustumCulled = discs.frustumCulled = false;
    const entry = { id: s.id, g, ownedGeometry, rocks: null, rockLive: null };
    for (const id of s.stations) { if (id === 'burn-station') continue; const st = STATIONS[id], m = new THREE.Mesh(outpostGeo(hash32(id), st.radius / 70), hullMat); m.position.set(st.pos.x, st.pos.y, st.pos.z); m.name = 'gof_outpost_' + id; g.add(m); ownedGeometry.push(m.geometry); }
    if (s.field) {
      const f = s.field, r = rng(hash32(s.id + ':rocks')), im = new THREE.InstancedMesh(rockGeo, rockMat, f.rocks); im.frustumCulled = false; im.name = 'gof_rocks';
      entry.rockPos = []; entry.rockLive = depleted.get(s.id) || Array(f.rocks).fill(0); depleted.set(s.id, entry.rockLive); for (let i = 0; i < f.rocks; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * f.r, p = { x: f.x + Math.cos(a) * d, y: f.y + (r() - .5) * 260, z: f.z + Math.sin(a) * d, s: 14 + r() * 30, spin: r() * 6 }; entry.rockPos.push(p); }
      g.add(im); entry.rocks = im;
    }
    if (s.id !== 'burn') {   // nebula wisps
      const r = rng(hash32(s.id + ':neb')), n = low ? 14 : 24, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), cc = new THREE.Color(s.tint);
      for (let i = 0; i < n; i++) { pos.set([(r() - .5) * 16000, 600 + (r() - .5) * 5000, -4000 + (r() - .5) * 16000], i * 3); cc.toArray(col, i * 3); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(gg, nebMat); pts.frustumCulled = false; pts.renderOrder = -10; g.add(pts); ownedGeometry.push(gg);
    }
    g.traverse(o => o.layers.set(layer));
    return entry;
  }
  function unmountSystem() {
    if (!resident) return;
    const { g, ownedGeometry } = resident; resident = null;
    g.removeFromParent();
    g.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    for (const geometry of ownedGeometry) geometry.dispose();
    g.clear();
  }
  function mountSystem(id) {
    if (disposed || resident?.id === id) return resident;
    unmountSystem();
    resident = buildSystem(SYSTEMS[id]);
    placeRocks(resident, performance.now() / 1000);
    root.add(resident.g);
    return resident;
  }
  function placeRocks(entry, t) {
    if (!entry.rocks) return;
    entry.rockPos.forEach((p, i) => { const dead = entry.rockLive[i] > t; E.set(p.spin + t * .05, p.spin * 2 + t * .03, 0); Qn.setFromEuler(E); M4.compose(V.set(p.x, p.y, p.z), Qn, V2.setScalar(dead ? 0.001 : p.s)); entry.rocks.setMatrixAt(i, M4); });
    entry.rocks.instanceMatrix.needsUpdate = true;
  }
  const V2 = new THREE.Vector3();
  // mining beam (one line, shown while mining)
  const beamGeo = new THREE.BufferGeometry(); beamGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const beam = new THREE.Line(beamGeo, new THREE.LineBasicMaterial({ color: 0xffd27a, toneMapped: false, fog: false })); beam.visible = false; beam.frustumCulled = false; root.add(beam);
  root.traverse(o => o.layers.set(layer));
  // ---- NPC races, fleets, convoys (lazy; ?races=0 = none)
  let races = null;
  const racesReady = RACES_Q ? import('./space-races.mjs').then(m => { races = m.createRaces({ city: c, war, layer, parent: root, system: () => system, say, op, view: gofView }); return races.ready; })
    .catch(e => { console.warn('space races', e); }) : Promise.resolve();
  // ---- Faction War (lazy; ?war=0 = none)
  let fwar = null;
  const warReady = WAR_Q ? import('./faction-war.mjs').then(m => { fwar = m.createFactionWar({ city: c, war, system: () => system, setFlight, getFlight, say, op, capWon: id => !!capital?.capWon(id) }); }).catch(e => console.warn('faction war', e)) : Promise.resolve();
  // ---- capital-ship fleet battles (lazy, after the Faction War view; ?capships=0 = none, server SPACE_CAPSHIPS=0)
  let capital = null;
  const capitalReady = WAR_Q && CAP_Q ? warReady.then(() => import('./capital-battle.mjs')).then(m => { capital = m.createCapitalBattle({ city: c, war, layer, parent: root, roam, system: () => system, say, op, setFlight, getFlight, fwar: () => fwar, gofView }); })
    .catch(e => console.warn('capital ships', e)) : Promise.resolve();
  // ---- space Conquest (Dec 27 2026; lazy; ?spaceconquest=0 / ?conquest=0 = none, server SPACE_CONQUEST(_SPACE)=0 = no battle)
  let conquest = null;
  const conquestReady = war && CQ_Q ? import('./space-conquest.mjs').then(m => { if (m.SPACE_CONQUEST_ON) conquest = m.createSpaceConquest({ city: c, war, layer, parent: root, system: () => system, say, op, setFlight, getFlight, frontier }); })
    .catch(e => console.warn('space conquest', e)) : Promise.resolve();
  // ---- state
  let system = 'burn', docked = null, mining = null, lastReach = 0, spawnCd = 0, bountyTag = 'gof-bounty';
  const homeExtras = () => [iss?.(), ...roam.root.children.filter(o => o.name === 'burn_station' || o.name === 'orbital_frontier')].filter(Boolean);
  const extrasHidden = new Map();
  function applySystem(id) {
    if (disposed) return;
    const next = Object.hasOwn(SYSTEMS, id) ? id : 'burn';
    if (next !== system) {
      mining = null; beam.visible = false;
      war?.ev?.despawn?.(bountyTag); war?.ev?.despawn?.('gof-escort');
      system = next;
      if (resident) mountSystem(system);
    }
    const home = system === 'burn'; roam.setHome(home, SYSTEMS[system].tint);
    for (const o of homeExtras()) { if (!home) { if (!extrasHidden.has(o)) { extrasHidden.set(o, o.visible); o.visible = false; } } else if (extrasHidden.has(o)) { o.visible = extrasHidden.get(o); extrasHidden.delete(o); } }
    war?.ev?.setQuiet?.(!home);
    document.body.dataset.gofSystem = system;
  }
  const off = onGof(v => { if (v.system !== system) applySystem(v.system); syncFrontier(v); daxWing(v); });
  // the saga companion flies as a Space War wingman (one free veteran slot, once per device save)
  function daxWing(v) {
    if (!SAGA_ON || !v?.saga?.comp?.recruited || !war?.ev?.hire) return;
    try { if (localStorage.getItem('bc.gof.daxWing') === '1') return; const r = war.ev.hire('Dax Moreno', 0); if (r === null) { localStorage.setItem('bc.gof.daxWing', '1'); say('Dax Moreno is flying on your wing', 'gof-dax'); } } catch {}
  }
  refresh();
  // keep the Space War / frontier hull + gear in step with the server-owned GoF ship (items only; credits never cross)
  let syncedKey = '';
  function syncFrontier(v) {
    if (!frontier?.setMarket || !v) return; const key = v.ship + ':' + (v.activeWeapon||v.eq.weapon) + v.eq.shield + v.eq.engine; if (key === syncedKey) return; syncedKey = key;
    try {
      const m = frontier.market, inv = { ...m.inventory, [v.ship]: 1 }, fitted = { ...m.fitted };
      for (const [slot, fs] of [['weapon', 'weapon'], ['shield', 'shield'], ['engine', 'boost']]) { const id = EQUIP[slot].frontier[slot==='weapon'?(v.activeWeapon||v.eq.weapon):v.eq[slot]]; if (id) { inv[id] = 1; fitted[fs] = id; } }
      // the GoF ship replaces the frontier pick only when it changed since this save last saw it (space-last-ship.mjs gofShipPlan)
      const plan = gofShipPlan({ ...m, inventory: inv }, readFrontierSave(localStorage).gofShip, v.ship);
      frontier.setMarket({ ...m, inventory: inv, ship: plan.ship, fitted });
      noteGofShip(localStorage, v.ship); if (plan.chosen) chooseShip(localStorage, plan.ship);
    } catch (e) { console.warn('gof frontier sync', e); }
  }
  // ---- kills → server (rate/day capped there); bounty + saga spawns
  war?.ev?.onKill?.(({ faction, tag }) => { const at = war.ev.player?.(); op({ op: 'kill', faction, tag: tag || '', ...(at ? { x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z) } : {}) }).then(r => { if (r?.war?.flip) fwar?.refresh(); }); });
  function spawnPirates(n, at, tag) {
    if (!war?.ev?.spawnAt) return 0; return war.ev.spawnAt('veil', { x: at.x, y: at.y, z: at.z }, tag, n);
  }

  // ---- prompts / actions
  const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  function sagaReach() {
    if (!SAGA_ON) return null; const v = gofView(); if (!v?.saga) return null;
    for (const id of [v.saga.obj, v.saga.side]) { const o = OBJECTIVES[id]; if (o?.kind === 'reach' && o.at.system === system && (!o.side || v.saga.comp.recruited)) return { id, o }; }
    return null;
  }
  function prompts(f) {
    if (docked || mining || dialogueOpen() || terminalOpen()) return [];
    const S0 = SYSTEMS[system], choices = [];
    if (races?.raid) { const rp = races.prompt(f); if (rp) return [rp]; }
    for (const [to, p] of Object.entries(S0.gates)) { const d = d3(f, p) - 120; if (d < GATE_PROMPT) choices.push({ id: 'gate:' + to, action: 'gof-jump', to, label: 'Jump to ' + SYSTEMS[to].name, sub: formatRange(Math.max(0, d)) }); }
    for (const id of S0.stations) { if (id === 'burn-station') continue; const st = STATIONS[id], d = d3(f, st.pos) - st.radius; if (d < DOCK_PROMPT) choices.push({ id: 'dock:' + id, action: 'gof-dock', station: id, label: 'Dock at ' + st.name, sub: formatRange(Math.max(0, d)) }); }
    if (capital) { const cp = capital.prompts(f); if (cp.length) choices.unshift(...cp); }
    if (conquest) choices.push(...conquest.prompts(f));
    if (fwar) choices.push(...fwar.prompts(f));
    const rp = races?.prompt(f); if (rp) choices.push(system === 'burn' ? { ...rp, weak: true } : rp);
    const e = resident; if (e?.rocks) { const t = performance.now() / 1000; let best = -1, bd = 220; e.rockPos.forEach((p, i) => { if (e.rockLive[i] > t) return; const d = d3(f, p) - p.s; if (d < bd) { bd = d; best = i; } }); if (best >= 0) choices.push({ id: 'rock:' + best, action: 'gof-mine', rock: best, label: 'Mine asteroid', sub: formatRange(Math.max(0, bd)) }); }
    return choices;
  }
  const prompt = f => prompts(f)[0] || null;
  async function act(p, f) {
    if (p.action?.startsWith('gof-races-')) { races?.act(p, f); return; }
    if (p.action?.startsWith('gof-cq-')) { if (!docked && !mining && !terminalOpen() && !dialogueOpen()) conquest?.act(p, f); return; }
    if (p.action?.startsWith('gof-cap-')) { if (!docked && !mining && !terminalOpen() && !dialogueOpen()) capital?.act(p, f); return; }
    if (p.action === 'gof-war-wing' || p.action === 'gof-war-ground') { if (!docked && !mining && !terminalOpen() && !dialogueOpen()) fwar?.act(p, f); return; }
    if (p.action === 'gof-jump') {
      roam.flash(420); const r = await op({ op: 'jump', to: p.to });
      if (r.ok && r.arrival) { applySystem(r.view.system); setFlight(spaceState(r.arrival, r.arrival.yaw, 0, 120)); say('Jumped to ' + SYSTEMS[r.view.system].name, 'gof-jump'); }
      else say(why(r.reason), 'gof-jump');
      setTimeout(() => roam.unflash(), 120); return;
    }
    if (p.action === 'gof-dock') {
      const r = await op({ op: 'dock', station: p.station }); if (!r.ok) { say(why(r.reason), 'gof-dock'); return; }
      docked = p.station; window.__flightRelease?.();
      const openT = () => openTerminal(p.station, { tab: 'market', onClose: () => undock(), onShip: syncFrontier });
      if (r.node && SAGA_ON) openDialogue(r.view.saga.node, { onClose: openT }); else openT();
      return;
    }
    if (p.action === 'gof-mine') {
      const rp = resident?.rockPos?.[p.rock]; if (rp) mining = { system, rock: p.rock, t: 0, at: rp };
    }
  }
  async function undock() { if (!docked) return; docked = null; await op({ op: 'undock' }); }
  async function finishMine() {
    const m = mining; mining = null; beam.visible = false; const r = await op({ op: 'mine', rock: m.rock });
    if (r.ok) {
      const cooldowns = depleted.get(m.system); if (cooldowns) cooldowns[m.rock] = performance.now() / 1000 + 90;
      // op() publishes the new view before it resolves; use the exact award
      // from this operation rather than subtracting two asynchronously updated balances.
      const award = Number.isSafeInteger(r.ore) && r.ore > 0 ? `+${r.ore} ore` : 'Mining complete';
      const hold = Number.isSafeInteger(r.view?.used) && Number.isSafeInteger(r.view?.stats?.cargo) ? ` · hold ${r.view.used}/${r.view.stats.cargo}` : '';
      say(award + hold, 'gof-mine');
    } else say(why(r.reason), 'gof-mine');
  }

  // ---- HUD markers (gates, outposts, field, saga) in the roam marker style
  polish2Css();
  const hud = document.createElement('div'); hud.id = 'bcGofMarks'; hud.className = 'gofMarks'; document.body.append(hud);
  const markEls = new Map();
  function markList(f) {
    const S0 = SYSTEMS[system], out = Object.entries(S0.gates).map(([to, p]) => ({ id: 'gate:' + to, name: '⟐ ' + SYSTEMS[to].short + ' gate', p, c: '#ffa64a' }));
    for (const id of S0.stations) if (id !== 'burn-station') out.push({ id: 'st:' + id, name: STATIONS[id].name, p: STATIONS[id].pos, c: '#ffd27a' });
    if (S0.field) out.push({ id: 'field', name: 'Ore field', p: S0.field, c: '#c8a98a' });
    if (races && f) out.push(...races.marks(f));
    if (fwar && f) out.push(...fwar.marks(f));
    if (capital && f) out.push(...capital.marks(f));
    if (conquest && f) out.push(...conquest.marks(f));
    const sr = sagaReach(); if (sr) out.push({ id: 'saga', name: '◆ ' + (sr.o.side ? 'Recorder' : 'Wreck'), p: sr.o.at, c: '#7fd8ff' });
    return out;
  }
  const P3 = new THREE.Vector3();
  function markers(f, show) {
    hud.hidden = !show; if (!show) return;
    const list = markList(f), seen = new Set(), vw = innerWidth, vh = innerHeight;
    for (const m of list) {
      seen.add(m.id); let e = markEls.get(m.id);
      if (!e) { e = document.createElement('div'); e.className = 'sr-m gofm'; e.innerHTML = '<i></i><span></span>'; e.style.setProperty('--c', m.c); hud.append(e); markEls.set(m.id, e); }
      P3.set(m.p.x + roam.root.position.x, m.p.y + roam.root.position.y, m.p.z + roam.root.position.z).project(C);
      const behind = P3.z > 1, em = edgeMarker(P3.x, P3.y, behind), x = (em.x + 1) / 2 * vw, y = (1 - em.y) / 2 * vh;
      e.lastElementChild.textContent = `${m.name} · ${formatRange(Math.max(0, d3(f, m.p)))}`;
      // polish pass 2 (?p2cq=0): a label (e.g. "⚑ Conquest · …") never sits under the waypoint picker / HUD chrome: flip it
      // left of its diamond, else hide only its text (the diamond stays). Width is re-read only when the text length changes.
      e.classList.toggle('off', !em.on); if (!em.on) e.style.setProperty('--a', (-em.angle) + 'rad');
      let side = 'r';   // width measured only while the text shows (an .off edge marker hides it) and only when its length changes
      if (P2.cq && em.on) { const n = e.lastElementChild.textContent.length; if (e._n !== n) { e._n = n; e._w = e.offsetWidth; } side = labelSide(x, y, e._w || 120, 16, vw, vh, hudKeepouts()); }
      else e._n = -1;
      e.classList.toggle('p2l', side === 'l'); e.classList.toggle('p2hide', side === 'hide');
      e.style.transform = `translate(${Math.round(side === 'l' ? x + 6 - (e._w || 0) : x - 6)}px,${Math.round(y - 6)}px)`;
    }
    for (const [id, e] of markEls) if (!seen.has(id)) { e.remove(); markEls.delete(id); }
  }
  const css = document.createElement('style'); css.textContent = `.gofMarks{position:fixed;inset:0;pointer-events:none;z-index:38}.gofMarks .sr-m{position:absolute;left:0;top:0;display:flex;align-items:center;gap:4px;font:700 11px/1 system-ui;color:var(--c);text-shadow:0 1px 2px #000;white-space:nowrap}
.gofMarks .sr-m i{width:10px;height:10px;border:2px solid var(--c);transform:rotate(45deg);flex:none}.gofMarks .sr-m.off span{display:none}.gofMarks .sr-m.off i{transform:rotate(var(--a));border-radius:0 50% 50% 50%}
body:not(.bc-space) .gofMarks,body.bc-sw-fight .gofMarks .gofm:not(:last-child){display:none}`; document.head.append(css);

  // ---- per frame (space stage only)
  let reachBusy = false;
  function frame(dt, f) {
    const t = performance.now() / 1000;
    const e = mountSystem(system); if (!e) return;
    placeRocks(e, t);
    discMat.opacity = .22 + .1 * Math.sin(t * 2);
    if (mining) {
      mining.t += dt; const a = beamGeo.attributes.position; a.setXYZ(0, f.x, f.y - 4, f.z); a.setXYZ(1, mining.at.x, mining.at.y, mining.at.z); a.needsUpdate = true; beam.visible = true;
      if (d3(f, mining.at) - mining.at.s > 320) { mining = null; beam.visible = false; say('Mining interrupted: too far', 'gof-mine'); }
      else if (mining.t > 1.6) finishMine();
    }
    races?.frame(dt, f); fwar?.frame(dt, f); capital?.frame(dt, f); conquest?.frame(dt, f);
    markers(f, true); padFrame();
    // saga marker arrival
    const sr = sagaReach();
    if (sr && !reachBusy && !dialogueOpen() && d3(f, sr.o.at) < sr.o.at.r && t - lastReach > 3) {
      lastReach = t; reachBusy = true;
      op({ op: 'reach', x: f.x, y: f.y, z: f.z }).then(r => {
        reachBusy = false; if (!r.ok || resident !== e) return;
        if (r.spawn && (war?.ev?.alive?.(r.spawn.tag) || 0) === 0) { const k = spawnPirates(r.spawn.n, r.spawn.at, r.spawn.tag); if (k) say(`Ambush! ${k} pirates guarding the ${sr.o.side ? 'recorder' : 'wreck'}`, 'gof-saga'); }
        if (r.node && SAGA_ON) { window.__flightRelease?.(); openDialogue(r.view.saga.node, {}); }
      });
    }
    // bounty/defend missions in this system: keep one tagged pirate group around
    const v = gofView();
    if ((spawnCd -= dt) <= 0) { spawnCd = 6; const need = v?.missions?.find(m => (m.type === 'bounty' || m.type === 'defend') && (m.foe || 'corsairs') === 'corsairs' && m.system === system && !m.ready);
      if (need && system !== 'burn' && (war?.ev?.alive?.(bountyTag) || 0) === 0 && war?.ev?.flying) { const S0 = SYSTEMS[system], at = S0.pirates?.at || S0.field || { x: 0, y: 600, z: -2000 }; const k = spawnPirates(Math.min(3, need.units - need.progress), { x: (at.x + f.x) / 2, y: (at.y + f.y) / 2, z: (at.z + f.z) / 2 }, bountyTag); if (k) { say(`${k} pirates on your scope`, 'gof-bounty'); spawnCd = 40; } } }
  }
  function hide() { unmountSystem(); races?.hide(); fwar?.hide(); capital?.hide(); conquest?.hide(); hud.hidden = true; if (mining) { mining = null; beam.visible = false; } if (padOn && !window.__bstInside) { pad.setContext(null); padOn = false; } }
  // ---- datapad in space: the sector map (3 systems + gates), objectives, ship/cargo/faction stats
  const pad = getDatapad(); let padOn = false;
  const MAPK = 100, GAL = registerArea({ id: 'galaxy', name: 'Sector map', levels: [{ id: 0, name: 'Sectors', bounds: { x0: -160, z0: -100, x1: 160, z1: 52 } }],
    points: [...Object.values(SYSTEMS).map(s0 => ({ id: 'sys:' + s0.id, level: 0, x: s0.map.x * MAPK, z: s0.map.z * MAPK, kind: 'system', label: s0.name + (s0.danger > 2 ? ' ☠' : '') })),
      ...(RACES_Q ? Object.values(RACE_INFO).map(r => ({ id: 'race:' + r.id, level: 0, x: SYSTEMS[r.home.system].map.x * MAPK + 14, z: SYSTEMS[r.home.system].map.z * MAPK - 12, kind: 'base', label: r.home.name + ' (' + r.short + ')' })) : [])] });
  function drawGalaxy(g, level, fit) {
    g.strokeStyle = '#ff9a4a88'; g.lineWidth = 2; g.setLineDash([6, 5]);
    for (const [a, b] of LINKS) { const p = fit.to(SYSTEMS[a].map.x * MAPK, SYSTEMS[a].map.z * MAPK), q = fit.to(SYSTEMS[b].map.x * MAPK, SYSTEMS[b].map.z * MAPK); g.beginPath(); g.moveTo(p.u, p.v); g.lineTo(q.u, q.v); g.stroke(); }
    g.setLineDash([]); g.font = '600 11px ui-monospace,monospace'; g.fillStyle = '#c89a6a';
    // station names sit under the system, clear of the YOU marker (drawn right of the pose) and the war rings
    g.textAlign = 'center'; if (!fwar?.hideStationNames()) for (const s0 of Object.values(SYSTEMS)) { const p = fit.to(s0.map.x * MAPK, s0.map.z * MAPK); g.fillText(s0.stations.map(id => STATIONS[id].name).join(', '), p.u, p.v + 38); } g.textAlign = 'left';
    fwar?.draw(g, fit, MAPK);
  }
  const nextStoryLeg = () => STORY_ROUTE && SAGA_ON && plotFlightWaypoint ? storyLeg(gofView(), system, {
    systems: SYSTEMS, stations: STATIONS, objectives: OBJECTIVES, stationEnabled,
  }) : null;
  function plotStory(expected) {
    // A sheet can outlive a server view update. Do not act on an old leg.
    const next = nextStoryLeg();
    return !!next && next.objective === expected.objective && next.waypoint === expected.waypoint &&
      plotFlightWaypoint(next.waypoint) === true;
  }
  function padFrame() {
    if (!pad) return; const v = gofView(), s0 = SYSTEMS[system]; padOn = true;
    pad.setContext({ area: GAL.id, title: 'Sector map', pose: { level: 0, x: s0.map.x * MAPK, z: s0.map.z * MAPK, yaw: 0 }, slot: document.querySelector('#bcSpaceHud .bot'), track: null, drawBase: drawGalaxy,
      saga: v?.saga && SAGA_ON ? v.saga.objectives : [], storyLeg: nextStoryLeg(), plotStory, missions: v?.missions || [], align: v?.saga && SAGA_ON ? { value: v.saga.align, label: v.saga.label } : null,
      stats: { lines: v ? [[`${v.credits.toLocaleString()} credits · ${s0.name}`, s0.blurb], [`${v.stats.name} · ${v.stats.cls}`, `Hull ${v.stats.hull} · shield +${v.stats.shield} · gun ×${v.stats.dps} · engine ×${v.stats.speed}`],
        [`Cargo ${v.used}/${v.stats.cargo}`, Object.entries(v.cargo).map(([k, n]) => `${k} ×${n}`).join(' · ') || 'empty'], [v.faction ? `Faction · ${v.tag}` : 'No faction yet', v.factions.map(f => `${FACTIONS[f.id].name} ${f.rep}`).join(' · ')], ...(fwar?.statLines() || [])] : [['Connecting…']] } });
  }
  // nav waypoints for the flight HUD while away (the Burn system keeps its own list + the 2 gates)
  function waypoints() {
    const S0 = SYSTEMS[system], out = Object.keys(S0.gates).map(to => ({ id: 'gof:gate:' + to, label: '⟐ Gate · ' + SYSTEMS[to].name }));
    for (const id of S0.stations) if (id !== 'burn-station') out.push({ id: 'gof:st:' + id, label: STATIONS[id].name });
    if (S0.field) out.push({ id: 'gof:field', label: 'Ore field' });
    if (races) out.push(...races.waypoints());
    if (conquest) out.push(...conquest.waypoints());
    const sr = sagaReach(); if (sr) out.push({ id: 'gof:saga', label: '◆ ' + (sr.o.side ? 'Lio\'s recorder' : 'Ember Ledger wreck') });
    return out;
  }
  function navPoint(id) {
    if (!id?.startsWith('gof:')) return null; const k = id.slice(4), S0 = SYSTEMS[system];
    if (k.startsWith('gate:')) return S0.gates[k.slice(5)] || null;
    if (k.startsWith('st:')) return STATIONS[k.slice(3)]?.pos || null;
    if (k === 'field') return S0.field || null;
    if (k === 'saga') return sagaReach()?.o.at || null;
    if (k.startsWith('race:')) return races?.navPoint(k) || null;
    if (k === 'cq') return conquest?.navPoint(id) || null;
    return null;
  }
  function controls(input) { input = capital ? capital.controls(input) : input; if (conquest) input = conquest.controls(input); return docked || mining || dialogueOpen() ? { ...input, x: 0, y: 0, throttle: 0, boost: false, brake: true } : input; }
  return {
    root, prompt, prompts, act, frame, hide, waypoints, navPoint, controls, applySystem,
    get system() { return system; }, get away() { return system !== 'burn'; }, get docked() { return docked; }, get busy() { return !!(docked || mining || dialogueOpen() || terminalOpen()); },
    get races() { return races; }, racesReady, get factionWar() { return fwar; }, warReady, get capital() { return capital; }, capitalReady, get conquest() { return conquest; }, conquestReady,
    stats: () => ({ races: races?.stats() || null, war: fwar?.stats() || null, system, docked, mining: !!mining, draws: c.R?.info?.render?.calls, resident: resident?.id ?? null, rocks: resident?.rockPos?.length ?? 0, view: gofView() }),
    tp(kind, id) { const S0 = SYSTEMS[system]; const p = kind === 'gate' ? S0.gates[id] : kind === 'station' ? STATIONS[id]?.pos : kind === 'field' ? resident?.rockPos?.find((r, i) => !(resident.rockLive[i] > performance.now() / 1000)) : kind === 'saga' ? sagaReach()?.o.at : ['fleet', 'convoy', 'base'].includes(kind) ? races?.where(kind, id) : ['sector', 'leader'].includes(kind) ? fwar?.where(kind, id) : null; if (!p) return false; const off = kind === 'saga' ? 60 : kind === 'field' ? 120 : kind === 'base' ? 700 : kind === 'fleet' || kind === 'convoy' ? 450 : kind === 'leader' ? 250 : kind === 'sector' ? 0 : 300; setFlight(spaceState({ x: p.x, y: p.y + 20, z: p.z + off }, 0, 0, 0)); return true; },
    spawnPirates, undock, dispose() {
      if (disposed) return;
      disposed = true; hide(); off(); hud.remove(); css.remove();
      root.removeFromParent(); beamGeo.dispose(); beam.material.dispose();
      for (const geometry of [ringGeo, discGeo, rockGeo]) geometry.dispose();
      nebMat.map.dispose();
      for (const material of [gateMat, discMat, rockMat, hullMat, nebMat]) material.dispose();
      depleted.clear();
    }
  };
}
