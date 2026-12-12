import { battlefield } from '../conquest/battlefields.mjs';
// Capital-ship fleet battles: client runtime (lazy, created by gof.mjs; rules in capital-core.mjs, art in capital-ships.mjs,
// authority in server/space-gof.mjs `war-cap`). Kill switch ?capships=0 (server SPACE_CAPSHIPS=0); test hook ?capshiptest=1.
// Flow: a flagship sits in every contested war sector of the system you fly in → within 3.2 km you join its battle (one
// `war-cap` sync per ~1.5 s carries your escort/turret kills) → the shared escort pool hits 0 → the hangar opens → fly in and
// board (on foot: capital-interior.mjs) → wreck the shield generator (the bubble drops for everyone) → destroy the reactor
// core → run back to your ship → cinematic: the flagship blows apart (skippable) → its hull chunks drift as a debris field
// → escorts scatter → the sector flips to the winning faction → "Launch ground battle" (window.__groundBattleLaunch hook,
// else the Faction War ground prompt).
import * as THREE from 'three';
import * as CB from './capital-core.mjs';
import * as WR from './war-core.mjs';
import { buildCapital, hullMaterial, charMaterial, splitChunks, turretGeometries, shieldMaterial, SHIELD_GEO } from './capital-ships.mjs';
import { loadRaceModels } from './race-models.mjs';
import { formatRange } from '../js/space-roam-core.mjs';
import { playCutscene, ease, clamp01, lerp3 } from '../js/cutscene.mjs';

const Q = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
export const CAPSHIPS_ON = Q.get('capships') !== '0';
const TEST = Q.get('capshiptest') === '1' || Q.get('debug') === '1';
const CONQUEST_OFF = Q.get('conquest') === '0';   // ?conquest=0 hides the ground-battle prompt here too (same switch as faction-war.mjs)
const SYNC_MS = 1500, DRAW_KM = 12, ESC_TAG = 'cap-esc', TUR_TAG = 'cap-tur';
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const css = `#bcCapObj{position:fixed;left:max(10px,env(safe-area-inset-left));top:0;transform:translateY(var(--cy,52vh));z-index:45;pointer-events:none;max-width:min(58vw,240px);
font:700 11px/1.25 system-ui;color:#fff;background:#0b0f18c8;border:1px solid var(--cc,#7fd4ff);border-radius:8px;padding:5px 8px;text-shadow:0 1px 2px #000}
#bcCapObj b{display:block;color:var(--cc,#7fd4ff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#bcCapObj span{display:block;font-weight:600;opacity:.95}
#bcCapObj i{display:block;height:4px;margin-top:4px;border-radius:2px;background:linear-gradient(90deg,var(--cc,#7fd4ff) var(--p,0%),#ffffff22 0)}#bcCapObj[hidden]{display:none}
body:not(.bc-space) #bcCapObj,body.bc-bst #bcCapObj,body.bc-iss #bcCapObj,body.bc-cap-in #bcCapObj,body.bc-cap-cine #bcCapObj{display:none}
body.bc-cap-cine #bcSpaceHud,body.bc-cap-cine #bcSw,body.bc-cap-cine #bcWarBadge,body.bc-cap-cine .gofMarks,body.bc-cap-cine #bcGofHud,body.bc-cap-cine #bcSpStick,body.bc-cap-cine #bcSpRoam,body.bc-cap-cine #bcSpPrompt,body.bc-cap-cine .gofm,body.bc-cap-cine #bcMenuGear,body.bc-cap-cine #ptags,body.bc-cap-cine #bcOrbital{visibility:hidden}
/* on foot inside a flagship (capital-interior.mjs): only the boarding UI (#bcCapIn, #bcFps) and the notify lane show, like the ISS interior */
body.bc-cap-in #labels,body.bc-cap-in .lbl,body.bc-cap-in #minimap,body.bc-cap-in #mm,body.bc-cap-in .npcTag,body.bc-cap-in .npcBub,body.bc-cap-in .pbub,body.bc-cap-in #rChip,body.bc-cap-in #evbanner,body.bc-cap-in #tourCap,body.bc-cap-in #info,body.bc-cap-in #tip,body.bc-cap-in .bc-city-only,body.bc-cap-in #bcSpaceHud,body.bc-cap-in #bcSpRoam,body.bc-cap-in #bcSpPrompt,body.bc-cap-in #bcIssEnter,body.bc-cap-in [data-hz-zone]:not(#bcNotifyLane),body.bc-cap-in #recap,body.bc-cap-in #music,body.bc-cap-in #cityChat,body.bc-cap-in #touch,body.bc-cap-in #hud,body.bc-cap-in #btns,body.bc-cap-in #banner,body.bc-cap-in #prompt,body.bc-cap-in #help,body.bc-cap-in #bcSw,body.bc-cap-in #bcWarBadge,body.bc-cap-in .gofMarks,body.bc-cap-in #bcGofHud,body.bc-cap-in #bcSpStick,body.bc-cap-in #bcMenuGear,body.bc-cap-in #ptags,body.bc-cap-in #bcOrbital{display:none!important}`;

export function createCapitalBattle({ city, war, layer, parent, roam, system, say, op, setFlight, getFlight, fwar, gofView }) {
  const { R, S, C } = city, lo = !!(city.MOBILE || city.TIER === 'low');
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);
  const obj = document.createElement('div'); obj.id = 'bcCapObj'; obj.hidden = true; obj.setAttribute('data-gm-avoid', ''); obj.innerHTML = '<b></b><span></span><i></i>'; document.body.append(obj);
  const group = new THREE.Group(); group.name = 'capital_ships'; parent.add(group);
  let race = null; const raceReady = loadRaceModels({ lo }).then(m => { race = m; }).catch(() => { race = new Map(); });
  // ---- shared GPU pieces
  const tg = turretGeometries(), MAXT = 30;
  const tBody = new THREE.InstancedMesh(tg.body, hullMaterial(), MAXT), tBar = new THREE.InstancedMesh(tg.barrels, hullMaterial(), MAXT);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const MAXG = 96, glow = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), glowMat, MAXG);
  glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 3), 3);
  for (const m of [tBody, tBar, glow]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), T = new THREE.Vector3(), SC = new THREE.Vector3(), QQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), COL = new THREE.Color(), E = new THREE.Euler();
  const built = new Map();     // power → { geometry, material, chunks? }
  const ships = new Map();     // sector → { sector, power, cap, pose, mesh, shield, turrets: [...local hardpoint world pos], ... }
  let warmed = false, warming = null;
  function art(power) {
    let a = built.get(power); if (a) return a;
    const cap = CB.capitalOf(power); a = buildCapital(cap, { lo, race }); built.set(power, a); return a;
  }
  // snap a hardpoint onto the hull surface (ray straight down from above the hardpoint)
  const ray = new THREE.Raycaster();
  function snapTurrets(mesh, cap) {
    mesh.updateMatrixWorld(true);
    return cap.turrets.map(t => {
      const up = t[1] >= 0; ray.set(mesh.localToWorld(new THREE.Vector3(t[0], up ? 400 : -400, t[2])), new THREE.Vector3(0, up ? -1 : 1, 0).applyQuaternion(mesh.getWorldQuaternion(QQ)));
      const h = ray.intersectObject(mesh, false)[0]; if (!h) return { l: t, up };
      const l = mesh.worldToLocal(h.point.clone()); return { l: [l.x, l.y + (up ? 1 : -1), l.z], up };
    });
  }
  function mount(sector, power) {
    const cap = CB.capitalOf(power), pose = CB.capitalPose(sector); if (!cap || !pose) return null;
    const a = art(power), mesh = new THREE.Mesh(a.geometry, a.material); mesh.name = 'capital:' + sector;
    mesh.position.set(pose.x, pose.y, pose.z); mesh.rotation.set(0, -pose.yaw, 0);
    const shield = new THREE.Mesh(SHIELD_GEO(), shieldMaterial(cap.glow)); shield.scale.set(...cap.shield); shield.position.copy(mesh.position); shield.rotation.copy(mesh.rotation); shield.renderOrder = 2;
    mesh.layers.set(layer); shield.layers.set(layer); group.add(mesh, shield);
    const hp = snapTurrets(mesh, cap);
    const e = { sector, power, cap, pose, mesh, shield, hard: hp, turrets: [], hits: 0, down: 0, boomT: -1, gone: false };
    ships.set(sector, e); return e;
  }
  function unmount(e) { e.mesh.removeFromParent(); e.shield.removeFromParent(); e.shield.geometry.dispose(); e.shield.material.dispose(); ships.delete(e.sector); }
  // warm the programs once (hull, turrets, shield, glow) against the space camera, like Space War's models
  function warm() {
    if (warmed || warming || !ships.size) return; const vis = [tBody, tBar, glow]; vis.forEach(m => { m.count = 1; });
    warming = (async () => { try { await R.compileAsync(group, C, S); } catch { /* first frame links instead */ } vis.forEach(m => { m.count = 0; }); warmed = true; })();
  }

  // ---- state from the server
  let capView = null, viewAt = 0, active = null, syncAt = 0, syncBusy = false, kills = 0, boardReq = false, partReq = null, lastPh = null, battle = null, wonShown = new Set();
  const myFaction = () => gofView()?.faction || null;
  let fake = null;   // ?capshiptest=1 jump(): a client-only battle view for one sector (visual checks; no server syncs while set)
  function view() {   // newest of the Faction War poll and our own sync replies
    const w = fwar()?.view?.cap; if (w && (!capView || (fwar().view.serverTimeAt || 0) > viewAt)) { capView = w; viewAt = fwar().view.serverTimeAt || performance.now(); }
    if (fake) { const base = capView || { on: true, ships: [], b: [], d: [], cd: {}, won: {} }; capView = { ...base, on: true, ships: base.ships.some(x => x.s === fake.b.s) ? base.ships : [...base.ships, { s: fake.b.s, own: fake.b.own }],
      b: [...base.b.filter(x => x.s !== fake.b.s), { ...fake.b, ph: fake.b.ph === 'escape' && performance.now() / 1000 >= fake.boomAt ? 'down' : fake.b.ph, boomIn: fake.b.ph === 'escape' ? Math.max(0, fake.boomAt - performance.now() / 1000) : 0 }], won: { ...base.won, ...fake.won } }; }
    return capView;
  }
  async function sync(f, extra = {}) {
    if (syncBusy || !active || fake) return null; syncBusy = true;
    const k = kills; kills = 0;
    const body = { op: 'war-cap', sector: active.sector, x: Math.round(f.x), y: Math.round(f.y), z: Math.round(f.z), kills: k, ...(boardReq && { board: true }), ...(partReq && { part: partReq }), ...extra };
    const r = await op(body); syncBusy = false; syncAt = performance.now();
    if (r?.cap) { capView = r.cap; viewAt = performance.now(); }
    if (!r?.ok && k && r?.reason === 'slow_down') kills += k;   // keep kills the server didn't count yet
    if (r?.events) for (const e of r.events) onEvent(e, r);
    if (r?.ok && partReq) partReq = null;
    if (r?.reason === 'too_soon') partReq = partReq;   // the interior asks again on the next sync
    if (r?.flip) fwar()?.refresh?.();
    return r;
  }
  function onEvent(e, r) {
    if (e.e === 'hangar') say(`⛨ Escorts down! The ${active?.cap.name} hangar is open · board her`, 'cap');
    else if (e.e === 'boarded') say('Boarding party aboard · find the shield generator', 'cap');
    else if (e.e === 'shield') say('⚡ Shield generator destroyed · the shield is down', 'cap');
    else if (e.e === 'core') say(e.win ? `☢ Reactor core breached! ${WR.POWERS[e.win].short} take ${WR.SECTOR[active.sector].name}${r.xp ? ` · +${r.xp} war XP` : ''}` : '☢ Reactor core breached! (practice: join a faction to claim sectors)', 'cap');
  }
  war?.ev?.onKill?.(({ tag }) => { if (active && (tag === ESC_TAG || tag === TUR_TAG)) kills++; });

  // ---- escorts + turrets (local Space War ships; their kills feed the shared pool)
  function spawnFight(e, bv) {
    const pool = bv ? bv.pool : CB.CAP.pool, alive = war.ev.alive(ESC_TAG);
    if (alive < Math.min(3, pool) && (e.nextWave || 0) < performance.now()) {
      e.nextWave = performance.now() + 6000;
      const at = CB.toWorld(e.pose, [0, -60, -e.cap.len * .55]);
      war.ev.spawnTypes(e.cap.escorts.slice(0, Math.min(3, pool) - alive), at, ESC_TAG);
    }
    if (!e.turrets.length && !e.turretsDone) {
      e.turrets = war.ev.addTurrets(e.hard.map(h => ({ ...CB.toWorld(e.pose, h.l), faction: e.power })), TUR_TAG); e.turretsDone = true;
      e.turrets.forEach((s, i) => { s.up = e.hard[i].up; });
    }
  }
  function clearFight(e, scatter = false) {
    if (scatter) war.ev.scatter?.(ESC_TAG, e.pose); else war.ev.despawn(ESC_TAG);
    war.ev.despawn(TUR_TAG); if (e) { e.turrets = []; }
    if (scatter) setTimeout(() => war.ev.despawn(ESC_TAG), 7000);
  }

  // ---- debris fields
  const debris = new Map();   // key s:at → { meshes, chunks, born }
  function chunksOf(power) { const a = art(power); if (!a.chunks) a.chunks = splitChunks(a.geometry).filter(c => !c.empty); return a.chunks; }
  function mountDebris(d, fromBoom = null) {
    const key = d.s + ':' + d.at; if (debris.has(key)) return debris.get(key);
    const field = CB.debrisField(d), ch = chunksOf(d.own), pose = CB.capitalPose(d.s), mat = charMaterial(), meshes = [];
    const n = Math.min(ch.length, field.length, lo ? 8 : 12);
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(ch[i].geometry, mat); m.layers.set(layer); m.frustumCulled = true; group.add(m); meshes.push(m); }
    const e = { d, field, ch, pose, meshes, born: fromBoom ?? -1 };
    debris.set(key, e); return e;
  }
  function poseDebris(e, now) {
    const k = e.born < 0 ? 1 : Math.min(1, (now - e.born) / 5), ease = 1 - (1 - k) ** 3;
    e.meshes.forEach((m, i) => {
      const f = e.field[i], o = e.ch[i].offset, start = CB.toWorld(e.pose, o);
      m.position.set(start.x + (f.x - start.x) * ease, start.y + (f.y - start.y) * ease, start.z + (f.z - start.z) * ease);
      m.rotation.set(f.rx * ease + f.spin * now, -e.pose.yaw + f.ry * ease + f.spin * now * .7, f.rz * ease);
      m.scale.setScalar(f.k);
    });
  }

  // ---- cutscenes (client/js/cutscene.mjs: letterbox, Skip, full only the first time per session, ?cutscenes=0 = none)
  // enter: drop out of hyperspace into the contested sector, the flagship reveal (6 s; 1.5 s after the first)
  // boom: the reactor explosion (8 s; 3.5 s)   exit: your ship flies off and jumps away from the battle (5 s; 1.2 s)
  let cs = null, csKind = null, csE = null, csFov = 0, csCam = null;
  const W0 = new THREE.Vector3();
  const blink = ms => { try { roam.flash?.(ms)?.then?.(() => roam.unflash?.()); } catch { /* no fade layer */ } };   // roam's fade holds until unflash
  const wp = p => W0.set(p.x, p.y, p.z).add(roam.root.position);   // space-zone coords → world
  function startScene(kind, e, f) {
    if (cs) { if (kind !== 'boom') return false; cs.end(true); }   // the explosion pre-empts an enter/exit scene
    const sec = WR.SECTOR[e.sector]?.name || 'Contested sector', pw = WR.POWERS[e.power], w = battle?.win;
    const o = kind === 'enter' ? { id: 'cap-enter', full: 6, short: 1.5, title: sec, sub: `Contested · ${e.cap.name} · ${pw.short} ${e.cap.cls}`, titleAt: .35 }
      : kind === 'exit' ? { id: 'cap-exit', full: 5, short: 1.2, title: 'Leaving the battle', sub: sec, titleAt: .2 }
      : { id: 'cap-boom', full: 8, short: 3.5, title: `${e.cap.name} destroyed`, sub: w ? `${sec} now held by ${WR.POWERS[w].name}` : `${sec} · the ${pw.short} flagship is gone`, titleAt: .28 };
    cs = playCutscene({ ...o, bodyClass: 'bc-cap-cine', onEnd: () => { const k = csKind, ee = csE; cs = null; csKind = null; csE = null; if (csFov) { C.fov = csFov; C.updateProjectionMatrix(); csFov = 0; } if (k === 'boom') afterWin(ee); } });
    if (!cs) { if (kind === 'boom') afterWin(e); return false; }
    csKind = kind; csE = e; csFov = C.fov;
    // fixed points for the shot, taken at the start (space coords)
    const fp = f ? { x: f.x, y: f.y, z: f.z } : CB.toWorld(e.pose, [0, 260, -e.cap.len * 1.1]), fw = f ? { x: Math.sin(f.yaw), y: 0, z: -Math.cos(f.yaw) } : { x: 0, y: 0, z: 1 };
    csCam = { fp, fw, side: { x: -fw.z, y: 0, z: fw.x } };
    if (kind === 'enter') blink(380);   // out of hyperspace
    return true;
  }
  const camW = new THREE.Vector3(), lookW = new THREE.Vector3();
  function cinema(dt, f) {
    if (!cs || !cs.step(dt)) return;
    const e = csE, L = e.cap.len, k = cs.k, t = cs.t, c = csCam;
    if (csKind === 'boom') {   // slow orbit around the dying ship, shake fading out
      const a = e.pose.yaw + 1.1 + t * .07, r = L * (1.7 + t * .05);
      camW.set(e.pose.x + Math.cos(a) * r, e.pose.y + L * .32, e.pose.z + Math.sin(a) * r).add(roam.root.position);
      const shake = Math.max(0, 1 - t / 3) * 6; camW.x += (Math.random() - .5) * shake; camW.y += (Math.random() - .5) * shake;
      lookW.copy(wp(e.pose));
    } else if (csKind === 'enter') {   // hyperspace drop: stretched FOV snaps back behind your ship, then the camera swings wide to reveal the flagship
      const sh = f || c.fp, back = { x: sh.x - c.fw.x * 70 + c.side.x * 20, y: sh.y + 22, z: sh.z - c.fw.z * 70 + c.side.z * 20 };
      const wide = { x: sh.x + c.side.x * L * .55 - c.fw.x * 40, y: sh.y + L * .18, z: sh.z + c.side.z * L * .55 - c.fw.z * 40 };
      const u = ease(clamp01((k - .2) / .7)); camW.copy(wp(lerp3(back, wide, u)));
      lookW.copy(wp(lerp3(sh, e.pose, ease(clamp01((k - .1) / .6)))));
      const warp = 1 - ease(clamp01(k / .22)); C.fov = csFov + warp * 45; C.updateProjectionMatrix();
    } else {   // exit: the camera holds still while your ship accelerates away, then the jump flash
      const sh = f || c.fp, cam = { x: c.fp.x + c.side.x * 60 + c.fw.x * 30, y: c.fp.y + 14, z: c.fp.z + c.side.z * 60 + c.fw.z * 30 };
      camW.copy(wp(cam)); lookW.copy(wp(sh));
      const jump = ease(clamp01((k - .78) / .22)); C.fov = csFov + jump * 40; C.updateProjectionMatrix();
      if (k > .9 && !c.flashed) { c.flashed = true; blink(300); }   // the jump
    }
    C.position.copy(camW); C.lookAt(lookW);
  }
  const startCine = e => startScene('boom', e, getFlight());
  // ---- glows (engine plumes, hangar field, charge-up orbs, fireballs)
  let ng = 0;
  const G2 = (p, s, c, k = 1) => { COL.setHex(c).multiplyScalar(k); if (ng >= MAXG) return; M.compose(P.set(p.x, p.y, p.z), QQ.identity(), SC.set(s, s, s)); glow.setMatrixAt(ng, M); glow.setColorAt(ng++, COL); };
  const rnd = s => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };

  // ---- interior (lazy)
  let interior = null, interiorShip = null, interiorLoading = false;
  async function board(e, f) {
    if (interior?.active || interiorLoading) return;
    boardReq = true; const r = fake ? { cap: view() } : await sync(f, { board: true }); boardReq = false;   // fake = ?capshiptest jump()
    if (!r?.cap?.b?.find(b => b.s === e.sector)?.me?.b) { say(r?.reason === 'too_far' ? 'Fly closer to the hangar' : 'The hangar is sealed', 'cap'); return; }
    // The flight prompt can be retriggered while the boarding ticket is in flight.
    if (interior?.active || interiorLoading) return;
    interiorLoading = true;
    try {
      const m = await import('./capital-interior.mjs');
      interiorShip = e;
      interior = m.createCapitalInterior({ city, cap: e.cap, power: e.power, say: t => say(t, 'cap'),
        onGen: () => { partReq = 'gen'; }, onCore: () => { partReq = 'core'; },
        phase: () => capView?.b.find(b => b.s === e.sector)?.ph || (e.gone ? 'down' : 'board'),
        boomIn: () => capView?.b.find(b => b.s === e.sector)?.boomIn ?? 0,
        onExit: why => { interiorShip = null; document.body.classList.remove('bc-cap-in'); if (why === 'pod') say('Escape pod away · you made it out', 'cap'); relaunch(e); } });
      document.body.classList.add('bc-cap-in'); clearFight(e); await interior.enter();
    } catch (err) { interiorShip = null; console.warn('capital interior', err); say('Boarding failed · try again', 'cap'); document.body.classList.remove('bc-cap-in'); }
    interiorLoading = false;
  }
  function relaunch(e) {   // your ship backs out of the hangar mouth
    const out = CB.toWorld(e.pose, [e.cap.hangar[0], e.cap.hangar[1] - 220, e.cap.hangar[2]]);
    const st = getFlight?.(); if (st) setFlight({ ...st, x: out.x, y: out.y, z: out.z, speed: 60, yaw: e.pose.yaw, pitch: -.2 });
  }

  // ---- per frame
  let lastSafe = null;
  function frame(dt, f) {
    const v = view(), sys = system(), now = performance.now() / 1000;
    if (!CAPSHIPS_ON || !v?.on || !f) { obj.hidden = true; interior?.frame(dt); return; }
    // which flagships exist in this system (from the server list + any running battle there)
    const want = new Map();
    for (const s of v.ships) if (WR.SECTOR[s.s]?.system === sys) want.set(s.s, s.own);
    for (const b of v.b) if (WR.SECTOR[b.s]?.system === sys && b.ph !== 'down') want.set(b.s, b.own);
    for (const [s, e] of ships) if (!want.has(s) && csE !== e && (e.boomT < 0 || e.gone && now - e.boomT > 8)) { if (active === e) { if (!e.gone) clearFight(e); active = null; } unmount(e); }
    if (race || !want.size) for (const [s, own] of want) if (!ships.has(s)) { const p = CB.capitalPose(s); if (d3(f, p) < DRAW_KM * 1000) mount(s, own); }
    warm();
    // nearest flagship within fight range = the battle you are in
    let near = null, nd = Infinity;
    for (const e of ships.values()) { if (e.boomT >= 0) continue; const d = d3(f, e.pose); if (d < nd) { nd = d; near = e; } }
    const inRange = near && nd < CB.CAP.fightKm * 1000 && myFaction() !== near.power;
    if (inRange && active !== near) { if (active) clearFight(active); active = near; syncAt = 0; lastPh = null; if (near.boomT < 0 && !interior?.active) startScene('enter', near, f); }
    if (!inRange && active && !interior?.active && !cs) { const left = active; clearFight(active); active = null; if (left.boomT < 0 && !left.gone) startScene('exit', left, f); }
    battle = active ? v.b.find(b => b.s === active.sector) || null : null;
    const ph = battle?.ph || 'escort';
    if (active && !interior?.active) {
      if (performance.now() - syncAt > SYNC_MS) sync(f);
      if (ph === 'escort') spawnFight(active, battle); else if (lastPh === 'escort') war.ev.despawn(ESC_TAG);
    }
    // the boom clock runs whether you are flying or still aboard (aboard: the boom below fires the escape pod)
    if (active && (ph === 'escape' || ph === 'down') && active.boomT < 0) active.boomT = now + (ph === 'down' ? 0 : battle.boomIn);
    if (interior?.active) {
      if (interiorShip && active === interiorShip && performance.now() - syncAt > SYNC_MS) sync(CB.hangarAt(interiorShip.pose, interiorShip.cap));
      interior.frame(dt);
    }
    lastPh = ph;
    // flight: keep out of the hulls (the hangar mouth is open once boarding starts)
    let blocked = false;
    for (const e of ships.values()) if (e.boomT < 0 || now < e.boomT) {
      const inH = CB.inHull(e.pose, e.cap, f, 6), nearHangar = d3(f, CB.hangarAt(e.pose, e.cap)) < e.cap.hw * .9;
      if (inH && !nearHangar) blocked = true;
    }
    if (blocked && lastSafe && !interior?.active) setFlight({ ...f, x: lastSafe.x, y: lastSafe.y, z: lastSafe.z, speed: Math.min(f.speed, 40) }); else lastSafe = { x: f.x, y: f.y, z: f.z };
    // boom: hide the hull, mount debris that flies from the hull, play the cinematic if you are near
    for (const e of ships.values()) if (e.boomT >= 0 && now >= e.boomT && !e.gone) {
      e.gone = true; e.mesh.visible = false; e.shield.visible = false; clearFight(e, true);
      const d = v.d.find(x => x.s === e.sector) || { s: e.sector, own: e.power, at: Date.now(), seed: battle?.seed || 1 };
      mountDebris(d, now);
      if (interior?.active && interiorShip === e) interior.eject();
      if (d3(f, e.pose) < 7000) startCine(e);
      if (battle?.win && battle.win === myFaction()) wonShown.delete(e.sector);
    }
    // standing debris fields in this system
    for (const d of v.d) if (WR.SECTOR[d.s]?.system === sys && !debris.has(d.s + ':' + d.at) && d3(f, CB.capitalPose(d.s)) < DRAW_KM * 1000 && race) mountDebris(d);
    for (const [k, e] of debris) {
      const here = WR.SECTOR[e.d.s]?.system === sys && v.d.some(x => x.s === e.d.s && x.at === e.d.at) || e.born >= 0 && now - e.born < 30;
      if (!here) { e.meshes.forEach(m => m.removeFromParent()); debris.delete(k); continue; }
      poseDebris(e, now);
      // salvage: fly through the field and the wreck tractor pulls loose plating in (cosmetic)
      if ((e.salv = (e.salv || 0) - dt) <= 0) { e.salv = 2.5; const m = e.meshes.find(m => d3(f, m.position) < 380); if (m) war.ev.salvage?.({ x: m.position.x + (Math.random() - .5) * 60, y: m.position.y, z: m.position.z + (Math.random() - .5) * 60 }); }
    }
    draw(dt, now, f);
    hud(f);
    if (cs) cinema(dt, f);
  }
  function draw(dt, now, f) {
    ng = 0; let nt = 0;
    for (const e of ships.values()) {
      if (e.gone) continue;
      const shieldOn = !battle || active !== e ? true : CB.shieldUp(battle.ph);
      e.down = Math.max(0, Math.min(1, e.down + (shieldOn ? -dt : dt) * .7));
      const sm = e.shield.material.uniforms; sm.uTime.value = now; sm.uDown.value = e.down; e.shield.visible = e.down < 1;
      // turrets: live ones from Space War (pose, recoil, charge-up); before the fight, the hardpoints
      const list = e.turrets.length ? e.turrets.map(s => ({ p: s, live: s.hull > 0, up: s.up })) : e.hard.map(h => ({ p: CB.toWorld(e.pose, h.l), live: true, up: h.up, idle: true }));
      for (const t of list) {
        if (nt >= MAXT || !t.live) continue;
        const s = t.p, dir = t.idle ? { x: Math.sin(e.pose.yaw), y: 0, z: -Math.cos(e.pose.yaw) } : s.dir;
        const yaw = Math.atan2(dir.x, -dir.z), pitch = Math.max(-.2, Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, dir.y)))));
        E.set(t.up ? 0 : Math.PI, 0, 0); QQ.setFromEuler(E); M.compose(P.set(s.x, s.y, s.z), QQ, SC.set(1, 1, 1));
        E.set(0, -yaw, 0); M.multiply(new THREE.Matrix4().makeRotationFromEuler(E)); tBody.setMatrixAt(nt, M);
        if (!t.idle && s.shotAt != null && s.shotAt !== s._lastShot) { s._lastShot = s.shotAt; s._shotWall = now; }   // recoil: barrels kick back 4 m and ease home over .25 s
        const rec = !t.idle && s._shotWall ? Math.max(0, 1 - (now - s._shotWall) / .25) : 0;
        E.set(pitch * (t.up ? 1 : -1), 0, 0); M.multiply(new THREE.Matrix4().makeRotationFromEuler(E)); M.multiply(new THREE.Matrix4().makeTranslation(0, 0, rec * 4)); tBar.setMatrixAt(nt, M);
        // charge-up: an orb swells at the muzzle in the last .4 s before each shot; a flash on the shot
        if (!t.idle && s.target && s.cool < .4) { const k = 1 - Math.max(0, s.cool) / .4, m = 22; G2({ x: s.x + dir.x * m, y: s.y + dir.y * m + (t.up ? 11 : -11), z: s.z + dir.z * m }, 2 + k * 5, e.cap.glow, .4 + k * .8); }
        if (rec > .6) G2({ x: s.x + dir.x * 26, y: s.y + dir.y * 26 + (t.up ? 11 : -11), z: s.z + dir.z * 26 }, 7 * rec, 0xffe2b0);
        nt++;
      }
      // engine plumes + hangar field (green once open)
      const L = e.cap.len, flick = .85 + .15 * Math.sin(now * 13 + e.pose.x);
      for (const x of [-.17, 0, .17]) { const p = CB.toWorld(e.pose, [x * L, 12, L / 2 + 30]); G2(p, 34 * flick, e.cap.glow, .9); }
      const open = battle && active === e && battle.ph !== 'escort';
      const hp = CB.toWorld(e.pose, e.cap.hangar);
      M.compose(P.set(hp.x, hp.y, hp.z), QQ.setFromEuler(E.set(0, -e.pose.yaw, 0)), SC.set(e.cap.hw / 2, 3, e.cap.hh * .3)); if (ng < MAXG) { glow.setMatrixAt(ng, M); glow.setColorAt(ng++, COL.setHex(open ? 0x3dff7a : 0xff4030).multiplyScalar(.35 + .2 * Math.sin(now * 4))); }
      // the last seconds before the boom: fireballs racing along the hull
      if (e.boomT >= 0 && now < e.boomT && e.boomT - now < 8) for (let i = 0; i < 6; i++) { const k = (now * 3 + i * 1.7) % 1, a = rnd(i + Math.floor(now * 3 + i * 1.7)); G2(CB.toWorld(e.pose, [(a - .5) * L * .4, (rnd(a * 9) - .3) * 60, (rnd(a * 7) - .5) * L]), 20 + k * 60, 0xff8a3a, 1 - k); }
    }
    // explosion of a ship that just went: flash + shockwave ring + fireballs, ~5 s
    for (const e of ships.values()) if (e.gone && e.boomT >= 0) {
      const u = now - e.boomT; if (u > 6) continue; const L = e.cap.len, c = e.pose;
      if (u < 1.2) G2(c, L * (.3 + u * .9), 0xfff3d8, 1.2 - u);
      M.compose(P.set(c.x, c.y, c.z), QQ.identity(), SC.set(L * (.4 + u * .7), 6, L * (.4 + u * .7))); if (ng < MAXG) { glow.setMatrixAt(ng, M); glow.setColorAt(ng++, COL.setHex(0xffb070).multiplyScalar(Math.max(0, 1 - u / 6))); }
      for (let i = 0; i < 14; i++) { const k = Math.min(1, u / (1.5 + rnd(i) * 3)); if (k >= 1) continue; const dx = rnd(i * 3) - .5, dy = rnd(i * 5) - .5, dz = rnd(i * 7) - .5; G2({ x: c.x + dx * L * (.4 + k), y: c.y + dy * L * .4 * (.4 + k), z: c.z + dz * L * (.4 + k) }, 30 + k * 90, i % 3 ? 0xff7a2a : 0xffd27a, 1 - k); }
    }
    tBody.count = tBar.count = nt; glow.count = ng;
    for (const m of [tBody, tBar, glow]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  // objective chip (left, above the war badge)
  let placeT = 0;
  function hud(f) {
    const e = active, b = battle;
    if (!e || cs) { obj.hidden = true; return; }
    obj.hidden = false; obj.style.setProperty('--cc', '#' + e.cap.glow.toString(16).padStart(6, '0'));
    const ph = b?.ph || 'escort', name = `⛨ ${e.cap.name} · ${WR.POWERS[e.power].short} ${e.cap.cls}`;
    let line = CB.PHASE_TEXT[ph], pct = 0;
    if (ph === 'escort') { line += ` · ${b ? b.pool : CB.CAP.pool} left`; pct = b ? 100 * (1 - b.pool / b.pool0) : 0; }
    if (ph === 'board') { const h = CB.hangarAt(e.pose, e.cap); line += ` · hangar ${formatRange(Math.max(0, d3(f, h)))}`; pct = 40; }
    if (ph === 'reactor') pct = 70; if (ph === 'escape') { line = `☢ Reactor critical · ${Math.ceil(b.boomIn)} s`; pct = 95; }
    if (b?.pilots > 1) line += ` · ${b.pilots} pilots`;
    const [t1, t2] = obj.children; if (t1.textContent !== name) t1.textContent = name; if (t2.textContent !== line) t2.textContent = line; obj.style.setProperty('--p', pct.toFixed(0) + '%');
    if ((placeT -= 1) <= 0) { placeT = 20; const badge = document.getElementById('bcWarBadge'), r = badge && !badge.hidden ? badge.getBoundingClientRect() : null; const y = Math.max(90, (r && r.height ? r.top : innerHeight * .62) - (obj.offsetHeight || 46) - 8); obj.style.setProperty('--cy', Math.round(y) + 'px'); }
  }
  function afterWin(e) {
    const w = battle?.win || capView?.won?.[e.sector]?.f;
    if (w && w === myFaction() && !wonShown.has(e.sector)) { wonShown.add(e.sector); say(`⚑ ${WR.SECTOR[e.sector].name} is ours · launch a ground battle from here`, 'cap'); }
  }
  // ground battle unlock after a win (30 min, server `won`): a prompt in the sector
  function groundPrompt(f) {
    const v = capView, F = myFaction(); if (CONQUEST_OFF || !v?.won || !F) return null;
    const sec = WR.sectorAt(system(), f); if (!sec) return null; const w = v.won[sec.id]; if (!w || w.f !== F || w.until < Date.now()) return null;
    const field = battlefield(sec.id);
    return { id: 'cap-ground:' + sec.id, action: 'gof-cap-ground', sector: sec.id, foe: w.foe, label: `Launch ground battle: ${field?.name || sec.name}`, sub: 'Flagship down · take the surface' };
  }
  function prompts(f) {
    const out = [];
    if (!CAPSHIPS_ON || !f || interior?.active || cs) return out;
    const e = active, b = battle;
    if (e && b && (b.ph === 'board' || b.ph === 'reactor')) { const h = CB.hangarAt(e.pose, e.cap), d = d3(f, h);
      if (d < CB.CAP.boardR * .95) out.push({ id: 'cap-board:' + e.sector, action: 'gof-cap-board', sector: e.sector, label: `Land & board the ${e.cap.name}`, sub: `Hangar ${formatRange(Math.max(0, d))} · disembark on foot` }); }
    const g = groundPrompt(f); if (g) out.push(g);
    return out;
  }
  async function act(p, f) {
    if (p.action === 'gof-cap-board') { const e = ships.get(p.sector); if (e) board(e, f); return true; }
    if (p.action === 'gof-cap-ground') {
      const faction = myFaction(), handled = typeof window.__groundBattleLaunch === 'function' ? await window.__groundBattleLaunch({ sector: p.sector, faction, foe: p.foe, from: 'capital', flight: f }) : false;
      // flight: the server marks the battle as fought on site (outpost development on a win, #872) and "Return to orbit" puts the pilot back here
      if (!handled) fwar()?.act?.({ action: 'gof-war-ground', sector: p.sector, capitalWin: true }, f);
      return true;
    }
    return false;
  }
  function marks(f) {
    const out = [];
    for (const e of ships.values()) { if (e.gone) continue; out.push({ id: 'cap:' + e.sector, name: `⛨ ${e.cap.name}`, p: e.pose, c: WR.POWERS[e.power].css });
      if (active === e && battle && (battle.ph === 'board' || battle.ph === 'reactor')) out.push({ id: 'cap-h:' + e.sector, name: '▼ HANGAR · board', p: CB.hangarAt(e.pose, e.cap), c: '#7dff9a' }); }
    return out;
  }
  function controls(input) {   // frozen while on foot or watching a cutscene; the exit scene flies you out at full throttle
    if (cs && csKind === 'exit') return { ...input, x: 0, y: 0, throttle: 1, boost: true, brake: false };
    return interior?.active || cs ? { ...input, x: 0, y: 0, throttle: 0, boost: false, brake: true } : input;
  }
  function hide() { obj.hidden = true; }
  const api = { frame, prompts, act, marks, controls, hide, ready: raceReady,
    capWon: id => { const w = capView?.won?.[id]; return !!(w && w.f === myFaction() && w.until > Date.now()); },
    stats: () => ({ on: CAPSHIPS_ON, ships: [...ships.values()].map(e => ({ s: e.sector, power: e.power, gone: e.gone, d: null })), active: active?.sector || null, phase: battle?.ph || null, pool: battle?.pool ?? null,
      kills, debris: debris.size, cine: csKind, cut: cs ? { id: cs.id, len: cs.len, t: +cs.t.toFixed(2) } : null, interior: !!interior?.active, warmed, draws: { turrets: tBody.count, glow: glow.count } }) };
  if (TEST) Object.assign(api, {
    view: () => capView, battle: () => battle, ship: s => ships.get(s) || null, sync: () => active && sync(getFlight()),
    tp: (sector, where = 'near') => { const e = ships.get(sector) || { pose: CB.capitalPose(sector), cap: CB.capitalOf(fwar()?.view?.sectors?.find(x => x.id === sector)?.own) }; if (!e.pose || !e.cap) return false;
      const p = where === 'hangar' ? CB.toWorld(e.pose, [e.cap.hangar[0], e.cap.hangar[1] - 150, e.cap.hangar[2]]) : CB.toWorld(e.pose, [0, 260, -e.cap.len * 1.1]);
      const st = getFlight(); setFlight({ ...st, x: p.x, y: p.y, z: p.z, speed: 0, yaw: e.pose.yaw + Math.PI, pitch: where === 'hangar' ? .5 : -.15 }); return true; },
    killEscorts: n => { kills += n; return kills; }, board: s => { const e = ships.get(s || active?.sector); if (e) return board(e, getFlight()); },
    cine: (s, kind = 'boom') => { const e = ships.get(s || active?.sector); return e ? startScene(kind, e, getFlight()) : false; }, skip: () => { cs?.skip(); },
    interior: () => interior, part: p => { partReq = p; },
    // phase jump (client only): jump('escort'|'board'|'reactor'|'escape'|'down', { sector, win, won }) fakes that sector's battle;
    // won: true also unlocks the ground prompt for `win` (needs your faction = win). jump(null) hands the view back to the server.
    jump(ph, o = {}) {
      if (!ph) { fake = null; capView = null; return true; }
      const s = o.sector || active?.sector || [...ships.keys()][0] || capView?.ships?.find(x => WR.SECTOR[x.s]?.system === system())?.s; if (!s) return false;
      const own = ships.get(s)?.power || capView?.ships?.find(x => x.s === s)?.own || 'league';
      fake = { b: { s, own, ph, pool: ph === 'escort' ? CB.CAP.pool : 0, pool0: CB.CAP.pool, pilots: 1, win: o.win ?? null, seed: 4242, me: { d: 0, b: ph !== 'escort', n: 0 } },
        boomAt: performance.now() / 1000 + (ph === 'escape' ? o.boomIn ?? CB.CAP.escapeS : 0), won: o.won && o.win ? { [s]: { f: o.win, foe: own, until: Date.now() + CB.CAP.groundMs } } : {} };
      return s;
    },
    ground: s => act({ action: 'gof-cap-ground', sector: s || active?.sector, foe: ships.get(s || active?.sector)?.power || null }, getFlight()),
    prompts: () => prompts(getFlight()),
  });
  return api;
}
