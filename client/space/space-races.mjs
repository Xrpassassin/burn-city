// NPC races + fleets + convoys runtime (lazy, created by gof.mjs; ?races=0 = off). Rules + world state live in races-core.mjs
// and on the server (/api/space/gof/races for fleet strength + raided convoys, ops raid-start / raid for raids). Positions are
// a pure function of server time, so every pilot sees the same fleets and convoys without streaming.
// Ambient ships are instanced: one InstancedMesh per model id (only ids present in the current system get a count > 0, the
// rest are hidden), the two race bases are one mesh each, border tracers are one LineSegments. Same programs as Space War
// (same materials from race-models.mjs / space-ship-models.mjs, instanceColor on), warmed with compileAsync before they show.
// Engaging a fleet or raiding a convoy hands the ships to Space War (war.ev.spawnTypes with a tag) and hides their ambient
// copies until the fight is over; kills flow through gof.mjs (`op kill` with the tag → server fleetLoss).
import * as THREE from 'three';
import { RACES, FLEETS, BORDERS, CONVOYS, RAID, fleetAt, convoyAt, isHostile } from './races-core.mjs';
import { FACTIONS } from './gof-core.mjs';
import { RACE_MODELS, loadRaceModels, resolveModel } from './race-models.mjs';
import { loadShipModels } from './space-ship-models.mjs';
import { setFlightEuler, fleetFormationOffset } from './ship-facing.mjs';
import { formatRange } from '../js/space-roam-core.mjs';
import { why } from './gof-net.mjs';

const Q = new URLSearchParams(location.search);
export const RACES_ON = Q.get('races') !== '0';
const OWNER_NAME = id => FACTIONS[id]?.name || (RACES[id] ? RACES[id].name[0].toUpperCase() + RACES[id].name.slice(1) : id);
const OWNER_COLOR = { league: '#ffb35c', covenant: '#c9f27a', corsairs: '#ff6a5a', vorr: '#8dff5a', lattice: '#5ad1ff' };
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function createRaces({ city, war, layer, parent, system, say, op, view }) {
  const c = city, R = c.R, low = !!(c.MOBILE || c.TIER === 'low');
  const SHOW_R = low ? 6500 : 9500, CAP = { fighter: 8, escort: 6, freighter: 2, base: 1 };
  const root = new THREE.Group(); root.name = 'space_races'; parent.add(root);
  // server world (fleet strength + raided convoys) + server clock offset
  let world = null, worldSys = null, offset = 0, fetchIn = 0;
  const tNow = () => (Date.now() + offset) / 1000;
  async function pull(sys) {
    try {
      const r = await fetch('/api/space/gof/races?system=' + encodeURIComponent(sys), { cache: 'no-store', credentials: 'omit' }); const j = await r.json();
      if (j?.ok) { world = j; worldSys = sys; offset = j.serverTime * 1000 - Date.now(); }
    } catch { /* offline: positions still run on the local clock, fleets at full strength */ }
  }
  // ---- models → instanced meshes (built once both packs have loaded)
  const ids = new Set(['vorr-hive', 'lattice-capital']); for (const f of FLEETS) f.ships.forEach(s => ids.add(s)); for (const cv of CONVOYS) { ids.add(cv.freighter); cv.escorts.forEach(s => ids.add(s)); }
  const meshes = new Map(); let status = 'loading', error = null;
  const ready = (async () => {
    try {
      const [{ models }, raceModels] = await Promise.all([loadShipModels({ lo: low }), loadRaceModels({ lo: low })]);
      for (const id of ids) {
        const m = resolveModel(id, models, raceModels); if (!m) continue;
        const role = RACE_MODELS[id]?.role, n = role === 'capital' ? CAP.base : role === 'freighter' ? CAP.freighter : role === 'escort' ? CAP.escort : CAP.fighter;
        const o = new THREE.InstancedMesh(m.geometry, m.material, n); o.name = 'races-' + id; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); o.count = 1; o.layers.set(layer); root.add(o); meshes.set(id, o);
      }
      tracers.layers.set(layer);
      const rt0 = R.getRenderTarget(); try { if (c.comp) R.setRenderTarget(c.comp.readBuffer); const j = R.compileAsync ? R.compileAsync(root, c.C, c.S) : R.compile(root, c.C, c.S); R.setRenderTarget(rt0); await j; } catch { R.setRenderTarget(rt0); }
      for (const o of meshes.values()) { o.count = 0; o.visible = false; }
      status = 'ready';
    } catch (e) { status = 'error'; error = String(e?.message || e).slice(0, 160); console.warn('space races', e); }
  })();
  // border tracers: one additive LineSegments, ≤ 24 bolts
  const MAXT = 24, tPos = new Float32Array(MAXT * 6), tCol = new Float32Array(MAXT * 6);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(tCol, 3).setUsage(THREE.DynamicDrawUsage));
  const tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  tracers.frustumCulled = false; tracers.name = 'races-tracers'; tg.setDrawRange(0, 0); root.add(tracers);

  // ---- per-frame layout
  const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), COL = new THREE.Color();
  const shipsNow = new Map();   // fleet/convoy id → [{ id(model), x,y,z }] in this system (for prompts, tracers, markers)
  let engaged = new Set(), raid = null, autoCd = 0, escortCd = 0, lastSys = null;
  const alive = id => (world && worldSys === system() ? world.fleets.find(f => f.id === id)?.alive : null) ?? FLEETS.find(f => f.id === id).max;
  const raided = id => !!(world && worldSys === system() && world.convoys.find(x => x.id === id)?.raided);
  function place(list, id, x, y, z, yaw, tint, pitch = 0) {
    const o = meshes.get(id); if (!o || o.count >= o.instanceMatrix.count) return; setFlightEuler(E, yaw, pitch); Qn.setFromEuler(E); M4.compose(V.set(x, y, z), Qn, S1);
    o.setMatrixAt(o.count, M4); COL.set(tint || 0xffffff); o.setColorAt(o.count, COL); o.count++; list.push({ id, x, y, z });
  }
  function layout(f, t) {
    for (const o of meshes.values()) o.count = 0;
    shipsNow.clear(); const sys = system();
    for (const r of Object.values(RACES)) if (r.home.system === sys) { const l = []; place(l, r.home.model, r.home.pos.x, r.home.pos.y, r.home.pos.z, t * .01, 0xffffff); shipsNow.set('base:' + r.id, l); }
    for (const fl of FLEETS) {
      if (fl.system !== sys || engaged.has('fleet:' + fl.id)) continue; const p = fleetAt(fl, t); if (d3(p, f) > SHOW_R) continue;
      const n = Math.min(fl.ships.length, alive(fl.id)), l = [];
      for (let i = 0; i < n; i++) { const o = fleetFormationOffset(i, p.yaw, p.pitch, fl.race === 'vorr' ? 34 : 46); place(l, fl.ships[i], p.x + o.x, p.y + o.y + Math.sin(t * .7 + i) * 6, p.z + o.z, p.yaw, null, p.pitch); }
      shipsNow.set('fleet:' + fl.id, l);
    }
    for (const cv of CONVOYS) {
      const p = convoyAt(cv, t); if (p.system !== sys || (raid && raid.cv === cv.id) || d3(p, f) > SHOW_R) continue;
      const l = [], dock = p.docked ? 260 : 0; place(l, cv.freighter, p.x + dock, p.y + (p.docked ? 40 : 0), p.z, p.yaw, null, p.pitch);
      if (!raided(cv.id)) cv.escorts.forEach((e, i) => { const o = fleetFormationOffset(i + 1, p.yaw, p.pitch, 70); place(l, e, p.x + dock + o.x, p.y + 25 + o.y, p.z + o.z, p.yaw, null, p.pitch); });
      shipsNow.set('cv:' + cv.id, l);
    }
    for (const o of meshes.values()) { o.visible = o.count > 0; if (o.count) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } }
  }
  const RACE_RGB = { vorr: [.55, 1, .35], lattice: [.35, .82, 1], corsairs: [1, .42, .3] };
  function borderFire(f, t) {
    let k = 0; const sys = system();
    for (const b of BORDERS) {
      if (b.system !== sys || d3(b.at, f) > SHOW_R) continue;
      const sides = {}; for (const fl of FLEETS) { if (fl.system !== sys || !b.sides.includes(fl.race)) continue; const l = shipsNow.get('fleet:' + fl.id); if (l?.length && d3(fleetAt(fl, t), b.at) < b.r * 1.6) (sides[fl.race] ||= []).push(...l); }
      const races = Object.keys(sides); if (races.length < 2 && !(b.sides.includes('corsairs') && races.length)) continue;
      for (let i = 0; i < 8 && k < MAXT; i++) {
        const slot = Math.floor(t * 3) * 13 + i * 7, A = races[slot % races.length], from = sides[A][slot % sides[A].length];
        const Bk = races.length > 1 ? races[(slot + 1) % races.length] : null, to = Bk ? sides[Bk][(slot >> 1) % sides[Bk].length] : { x: b.at.x + Math.sin(slot) * 400, y: b.at.y + 60, z: b.at.z + Math.cos(slot) * 400 };
        if (!from || !to || d3(from, to) > 2600) continue;
        const u = (t * 3 + i * .37) % 1, u2 = Math.min(1, u + .08), rgb = RACE_RGB[A] || [1, .8, .5];
        tPos.set([from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u, from.z + (to.z - from.z) * u, from.x + (to.x - from.x) * u2, from.y + (to.y - from.y) * u2, from.z + (to.z - from.z) * u2], k * 6);
        tCol.set([...rgb, ...rgb], k * 6); k++;
      }
    }
    tg.setDrawRange(0, k * 2); tracers.visible = k > 0; if (k) { tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true; }
  }

  // ---- fights: engage a fleet, raid a convoy (Space War does the shooting)
  function engage(fl, auto = false) {
    const tag = 'fleet:' + fl.id, l = shipsNow.get(tag); if (!war?.ev?.spawnTypes || !l?.length) return 0;
    const p = fleetAt(fl, tNow()), n = war.ev.spawnTypes(l.map(s => s.id), { x: p.x, y: p.y, z: p.z }, tag);
    if (n) { engaged.add(tag); say(`⚠ ${RACES[fl.race].short} patrol ${auto === true ? 'attacking!' : 'now hostile'} · ${n} ships`, 'races'); }
    return n;
  }
  // lock-on-and-fire (replaces the old "Engage patrol" prompt): fire with your nose on a fleet ship within range and it turns on you
  const FIRE_ENGAGE_M = 900, FIRE_ENGAGE_COS = .94;
  function fireEngage(f, sys) {
    if (!war?.ev?.firing?.() || !war.ev.flying) return null;
    const d = war.ev.aim?.(); if (!d) return null;
    for (const fl of FLEETS) {
      if (fl.system !== sys || engaged.has('fleet:' + fl.id)) continue;
      const l = shipsNow.get('fleet:' + fl.id); if (!l?.length) continue;
      if (l.some(s => { const dx = s.x - f.x, dy = s.y - f.y, dz = s.z - f.z, L = Math.hypot(dx, dy, dz) || 1; return L < FIRE_ENGAGE_M && (dx * d.x + dy * d.y + dz * d.z) / L > FIRE_ENGAGE_COS; })) return engage(fl, 'fire') ? fl.id : null;
    }
    return null;
  }
  async function startRaid(cv, f) {
    if (raid || !war?.ev?.spawnTypes) return;
    const r = await op({ op: 'raid-start', convoy: cv.id, x: f.x, y: f.y, z: f.z }); if (!r.ok) { say(why(r.reason || r.error), 'races'); return r; }
    const tag = 'raid:' + cv.id, at = r.at; war.ev.spawnTypes([cv.freighter, ...(raided(cv.id) ? [] : cv.escorts)], { x: at.x, y: at.y, z: at.z }, tag);
    raid = { cv: cv.id, tag, freighter: cv.freighter, t0: performance.now(), retryAt: performance.now() + RAID.minFightMs + 400, done: false };
    say(`Raiding the ${cv.name}: down the escorts, then loot or destroy the freighter. ${OWNER_NAME(cv.owner)} marks you hostile.`, 'races'); return r;
  }
  async function finishRaid(mode) {
    if (!raid || raid.done) return; raid.done = true;
    const r = await op({ op: 'raid', convoy: raid.cv, mode });
    if (r.ok) { const got = Object.entries(r.got || {}).map(([g, n]) => `${g} ×${n}`).join(', ') || 'nothing (hold full)'; say(`${mode === 'destroy' ? 'Freighter destroyed' : 'Cargo seized'}: ${got}${r.witnesses?.length ? ' · witnesses reported you' : ''}`, 'races'); }
    else if (r.reason !== 'too_soon') say(why(r.reason || r.error), 'races');
    if (!r.ok && r.reason === 'too_soon') { raid.done = false; raid.retryAt = performance.now() + 1500; return; }
    war?.ev?.despawn?.(raid.tag); raid = null; pull(system());
  }
  war?.ev?.onKill?.(({ type, tag }) => { if (raid && tag === raid.tag && type === raid.freighter) { raid.killed = true; if (performance.now() >= raid.retryAt) finishRaid('destroy'); } });

  // ---- prompts
  function prompt(f) {
    if (status !== 'ready') return null;
    if (raid && !raid.done) {
      const left = (war?.ev?.aliveTypes?.(raid.tag) || []), escorts = left.filter(x => x !== raid.freighter).length, fr = left.includes(raid.freighter);
      if (fr && !escorts && performance.now() - raid.t0 > RAID.minFightMs) return { id: 'raid-loot', action: 'gof-races-loot', label: 'Seize the cargo', sub: 'freighter disabled' };
      return null;
    }
    let best = null, bd = 1e9; const t = tNow(), sys = system();
    // race patrols have no engage prompt any more: lock on and fire (fireEngage)
    for (const cv of CONVOYS) { const p = convoyAt(cv, t); if (p.system !== sys || p.docked || raided(cv.id)) continue; const d = d3(p, f); if (d < 1200 && d < bd) { bd = d; best = { id: 'cv:' + cv.id, action: 'gof-races-raid', convoy: cv.id, label: `Raid the ${cv.name}`, sub: `${OWNER_NAME(cv.owner)} · ${cv.escorts.length} escorts · ${formatRange(d)}` }; } }
    return best;
  }
  function act(p, f) {
    if (p.action === 'gof-races-engage') { const fl = FLEETS.find(x => x.id === p.fleet); if (fl) engage(fl); return true; }
    if (p.action === 'gof-races-raid') { const cv = CONVOYS.find(x => x.id === p.convoy); if (cv) startRaid(cv, f); return true; }
    if (p.action === 'gof-races-loot') { finishRaid('loot'); return true; }
    return false;
  }

  // ---- per frame
  function frame(dt, f) {
    const sys = system();
    if (sys !== lastSys) { lastSys = sys; world = null; fetchIn = 0; for (const tag of engaged) war?.ev?.despawn?.(tag); engaged.clear(); if (raid) { war?.ev?.despawn?.(raid.tag); raid = null; } }
    if ((fetchIn -= dt) <= 0) { fetchIn = 20; pull(sys); }
    if (status !== 'ready') return;
    const t = tNow(); layout(f, t); borderFire(f, t); fireEngage(f, sys);
    for (const tag of [...engaged]) if ((war?.ev?.alive?.(tag) || 0) === 0) { engaged.delete(tag); fetchIn = Math.min(fetchIn, 2); }
    if (raid && !raid.done && performance.now() >= raid.retryAt && (raid.killed || (war?.ev?.alive?.(raid.tag) || 0) === 0)) finishRaid('destroy');
    // hostile patrols and escorts attack on sight (Vorr by default; Lattice / convoy owners once you are hostile to them)
    const v = view(), now = Date.now();
    if ((autoCd -= dt) <= 0 && war?.ev?.flying && !war.ev.inCombat?.()) {
      autoCd = 3;
      for (const fl of FLEETS) if (fl.system === sys && !engaged.has('fleet:' + fl.id) && shipsNow.get('fleet:' + fl.id)?.length && isHostile(v, fl.race, now) && d3(fleetAt(fl, t), f) < 650) { engage(fl, true); autoCd = 20; break; }
      if (!raid) for (const cv of CONVOYS) { const p = convoyAt(cv, t); if (p.system === sys && !p.docked && !raided(cv.id) && (v?.hostile?.[cv.owner] || 0) > now && d3(p, f) < 600) { const tag = 'escort:' + cv.id; if (!war.ev.alive(tag) && war.ev.spawnTypes(cv.escorts, p, tag)) { engaged.add(tag); say(`⚠ ${OWNER_NAME(cv.owner)} escorts recognise you`, 'races'); autoCd = 30; } break; } }
    }
    // escort contracts: raiders strike the contract faction's convoy while you fly with it
    if ((escortCd -= dt) <= 0 && v?.missions && war?.ev?.flying) {
      escortCd = 8; const m = v.missions.find(x => x.type === 'escort' && !x.ready);
      const cv = m && CONVOYS.find(x => x.owner === m.faction && convoyAt(x, t).system === sys && !convoyAt(x, t).docked);
      if (cv && d3(convoyAt(cv, t), f) < 1500 && !(war.ev.alive('gof-escort') > 0)) { const p = convoyAt(cv, t); const k = war.ev.spawnAt?.('veil', { x: p.x + 500, y: p.y, z: p.z - 400 }, 'gof-escort', Math.min(3, m.units - m.progress)); if (k) { say(`Raiders hitting the ${cv.name}! (${k})`, 'races'); escortCd = 45; } }
    }
  }
  // ---- markers / waypoints / sector map
  function marks(f) {
    const out = [], sys = system(), t = tNow();
    for (const r of Object.values(RACES)) if (r.home.system === sys) out.push({ id: 'race:' + r.id, name: '⬢ ' + r.home.name, p: r.home.pos, c: r.css });
    for (const cv of CONVOYS) { const p = convoyAt(cv, t); if (p.system === sys && !p.docked && d3(p, f) < 4500) out.push({ id: 'cv:' + cv.id, name: '▣ ' + cv.name, p, c: OWNER_COLOR[cv.owner] || '#ddd' }); }
    return out;
  }
  function waypoints() { const sys = system(); return Object.values(RACES).filter(r => r.home.system === sys).map(r => ({ id: 'gof:race:' + r.id, label: '⬢ ' + r.home.name })); }
  function navPoint(k) { return k.startsWith('race:') ? RACES[k.slice(5)]?.home.pos || null : null; }
  function hide() { for (const o of meshes.values()) o.visible = false; tracers.visible = false; }
  return {
    root, ready, prompt, act, frame, marks, waypoints, navPoint, hide,
    get raid() { return raid && { ...raid }; },
    stats: () => ({ status, error, system: system(), world: world && { fleets: world.fleets, convoys: world.convoys }, engaged: [...engaged], raid: raid && { ...raid },
      shown: Object.fromEntries([...meshes].filter(([, o]) => o.count).map(([id, o]) => [id, o.count])), tracers: tg.drawRange.count / 2,
      draws: [...meshes.values()].filter(o => o.visible && o.count).length + (tracers.visible ? 1 : 0) }),
    // ?racestest=1 helpers (gof.mjs exposes them): where things are right now
    where(kind, id) { const t = tNow(); if (kind === 'fleet') { const fl = FLEETS.find(x => x.id === id); return fl && fleetAt(fl, t); } if (kind === 'convoy') { const cv = CONVOYS.find(x => x.id === id); return cv && convoyAt(cv, t); } if (kind === 'base') return RACES[id]?.home.pos || null; return null; },
    nextConvoy(sys) { const t = tNow(); return CONVOYS.map(cv => ({ cv, p: convoyAt(cv, t) })).find(x => x.p.system === sys && !x.p.docked && !raided(x.cv.id))?.cv.id || null; },
    finishRaid, pull: () => pull(system()),
  };
}
