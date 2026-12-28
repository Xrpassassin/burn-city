// Space Conquest runtime (Dec 27 2026; rules in space-conquest-core.mjs). Lazy, created by gof.mjs next to the capital-ship
// battles. A Battlefront II-style Conquest battle over three beacons at the Ashen Verge (Burn system), fought with Space War's
// own ships, bolts and AI (space-combat.mjs ev.spawnSide / onPlayerDown / takeWing / revive / jam): your squadron + militia
// against a battle-rating-matched pirate fleet. Renown is decided by the server (war-battle-start/end, practice + space);
// the credit bonus is derived from that server result only.
// Budget: +2 draws while the field is within 14 km (one InstancedMesh of capture rings, one of beacon cores/pillars), both
// on the additive MeshBasic program already used by Space War / capital glow, warmed with compileAsync; no lights; HUD =
// one row inside the Space War status card (#bcSw .vit) + 3 beacon pins. Kill switches: ?spaceconquest=0 or ?conquest=0
// (client), SPACE_CONQUEST=0 / SPACE_CONQUEST_SPACE=0 (server: no token, the battle does not start). Test hook ?cqtest=1
// (or ?spacetest=1 / ?debug=1): __citySpace.gof.conquest.*
import * as THREE from 'three';
import * as K from './space-conquest-core.mjs';
import * as W from './space-combat-core.mjs';
import * as WR from './war-core.mjs';
import { tierOf } from './ship-yard-core.mjs';
import { gofView } from './gof-net.mjs';
import { edgeMarker, formatRange } from '../js/space-roam-core.mjs';

const Q = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
export const SPACE_CONQUEST_ON = Q.get('spaceconquest') !== '0' && Q.get('conquest') !== '0';
const TEST = Q.get('cqtest') === '1' || Q.get('spacetest') === '1' || Q.get('debug') === '1';
const FOE_TAG = 'cq-foe', ALLY_TAG = 'cq-ally', DRAW_KM = 14;
const COL = { ally: '#5fd3ff', enemy: '#ff5a4a', none: '#9aa7b4' };
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const css = `#bcSw .vit .cq{display:flex;align-items:center;gap:4px;margin-top:2px}#bcSw .vit .cq[hidden],#bcSw .vit .cqs[hidden]{display:none}
#bcSw .vit .cq b{width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font:800 11px/1 "Barlow Condensed",system-ui;color:#fff;text-shadow:0 1px 1px #000;
background:radial-gradient(circle,#040d15 52%,transparent 54%),conic-gradient(var(--c) var(--p,0%),#ffffff2a 0)}
#bcSw .vit .cq b.hot{animation:bcCqHot .5s steps(2) infinite}@keyframes bcCqHot{50%{opacity:.55}}
#bcSw .vit .cq span{font:700 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;white-space:nowrap;margin-left:2px}
#bcSw .vit .cq .a{color:${COL.ally}}#bcSw .vit .cq .e{color:${COL.enemy}}
#bcSw .vit .cqs{font:600 11px/1.2 "Barlow Condensed",system-ui;letter-spacing:.02em;color:#ffe09a;max-width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcCqPins{position:fixed;inset:0;pointer-events:none;z-index:37}#bcCqPins[hidden],body:not(.bc-space) #bcCqPins,body.bc-cap-cine #bcCqPins,body.bc-cap-in #bcCqPins{display:none}
#bcCqPins .p{position:absolute;left:0;top:0;display:grid;justify-items:center;gap:1px;font:700 11px/1 "Barlow Condensed",system-ui;color:var(--c);text-shadow:0 1px 2px #000;white-space:nowrap}
#bcCqPins .p i{width:20px;height:20px;border-radius:50%;border:2px solid var(--c);display:grid;place-items:center;font:800 12px/1 "Barlow Condensed",system-ui;font-style:normal;color:#fff;background:#040d15b0}
#bcCqPins .p small{color:#e2f6ff;opacity:.85}#bcCqPins .p.dim{opacity:.45}#bcCqPins .p.dim small,#bcCqPins .p.tight small{display:none}#bcCqPins .p.off{display:none}`;

export function createSpaceConquest({ city, war, layer, parent, system, say, op, setFlight, getFlight, frontier }) {
  const { R, S, C } = city;
  const st0 = document.createElement('style'); st0.textContent = css; document.head.append(st0);
  // ---- 3D: capture rings + beacon cores/pillars (2 instanced draws, shared additive program)
  const group = new THREE.Group(); group.name = 'space_conquest'; parent.add(group);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ringGeo = new THREE.TorusGeometry(K.CQ.captureR, 2.6, 6, city.MOBILE || city.TIER === 'low' ? 48 : 72); ringGeo.rotateX(Math.PI / 2);
  const coreGeo = new THREE.IcosahedronGeometry(1, 1);
  const inst = (g, n) => { const o = new THREE.InstancedMesh(g, glowMat, n); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(o); return o; };
  const rings = inst(ringGeo, 3), cores = inst(coreGeo, 9);
  group.traverse(o => o.layers.set(layer));
  let warmed = false, warming = null;
  function warm() { if (warmed || warming) return; rings.count = cores.count = 1; warming = (async () => { try { await R.compileAsync(group, C, S); } catch {} rings.count = cores.count = 0; warmed = true; })(); }
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), SC = new THREE.Vector3(), QI = new THREE.Quaternion(), CO = new THREE.Color();
  // ---- DOM: beacon pins + the status-card row
  const pins = document.createElement('div'); pins.id = 'bcCqPins'; pins.hidden = true; document.body.append(pins);
  const pinEls = K.FIELD.beacons.map(B => { const e = document.createElement('div'); e.className = 'p'; e.innerHTML = `<i>${B.id}</i><small></small>`; pins.append(e); return e; });
  const row = document.createElement('div'); row.className = 'cq'; row.hidden = true; row.setAttribute('aria-label', 'Conquest beacons and tickets');
  row.innerHTML = K.FIELD.beacons.map(B => `<b data-id="${B.id}">${B.id}</b>`).join('') + '<span><i class="a"></i>·<i class="e"></i></span>';
  const line = document.createElement('div'); line.className = 'cqs'; line.hidden = true; line.setAttribute('aria-live', 'polite');
  const pipEls = [...row.querySelectorAll('b')], tA = row.querySelector('.a'), tE = row.querySelector('.e');
  function mountRow() { const vit = document.querySelector('#bcSw .vit'); if (vit && row.parentElement !== vit) { const feed = vit.querySelector('.feed'); vit.insertBefore(row, feed); vit.insertBefore(line, feed); } }

  // ---- state
  let st = null, match = null, token = null, active = false, starting = false, allies = [], foes = [], squad = new Set(), lastT = 0, aiIn = 0, reinIn = 0, hudIn = 0;
  let engineUntil = 0, critCd = 0, prevHull = null, result = null, resultUntil = 0, status = '', statusUntil = 0, lastAway = null;
  const myFaction = () => gofView()?.faction || null;
  const nowS = () => performance.now() / 1000;
  function setStatus(text, s = 3) { status = text; statusUntil = nowS() + s; }
  function poseTo(at, look, speed = 140) {
    const yaw = Math.atan2(look.x - at.x, -(look.z - at.z)), pitch = Math.asin(Math.max(-1, Math.min(1, (look.y - at.y) / (d3(at, look) || 1)))) * .5;
    const f = getFlight() || {}; setFlight({ ...f, x: at.x, y: at.y, z: at.z, yaw, pitch, roll: 0, speed, turning: false, bumped: false });
  }
  const behind = (B, side, d = 260) => { const c = K.FIELD.at, ux = B.x - c.x, uz = B.z - c.z, L = Math.hypot(ux, uz); if (L < 1) { const e = side === 'ally' ? K.FIELD.beacons[0] : K.FIELD.beacons[2], vx = e.x - c.x, vz = e.z - c.z, l2 = Math.hypot(vx, vz) || 1; return { x: B.x + vx / l2 * d, y: B.y + 60, z: B.z + vz / l2 * d }; } return { x: B.x + ux / L * d, y: B.y + 60, z: B.z + uz / L * d }; };

  // ---- start / finish
  async function start(f) {
    if (active || starting || !f || system() !== 'burn' || !war?.ev?.flying) return false;
    starting = true;
    const fac = myFaction(), me = WR.POWERS[fac]?.joinable ? fac : 'league';
    const lv = war.stats?.().level || 1, br = K.battleRating(tierOf(frontier?.market?.ship || 'cb1'), lv);
    match = K.matchFor(br);
    let r = null; try { r = await op({ op: 'war-battle-start', sector: K.FIELD.sector, practice: true, space: true, me, foe: 'corsairs' }); } catch {}
    starting = false;
    if (r?.reason === 'closed') { say('Conquest is closed right now', 'cq'); return false; }
    if (active || system() !== 'burn' || !war.ev.flying) return false;
    token = r?.ok ? r.battle?.token || null : null;
    st = K.createConquest({}); st.me = me; st.match = match; active = true; result = null; lastT = nowS(); aiIn = 0; reinIn = 0; engineUntil = 0; critCd = 0; prevHull = null;
    allies = []; foes = []; squad = new Set();
    // Battlefront drop-in: you spawn at your command post (A) facing the centre beacon
    const A = K.FIELD.beacons[0]; poseTo(behind(A, 'ally', 220), K.FIELD.beacons[1], 120);
    reinforce(true);
    mountRow(); row.hidden = false; line.hidden = false;
    say(`⚑ Conquest · ${K.FIELD.name} · BR ${br.toFixed(1)} vs ${match.name}${token ? '' : r?.reason === 'daily_cap' ? ' · no renown today' : ' · practice (no renown)'}`, 'cq');
    setStatus('Take B · hold more beacons to bleed them', 5);
    return true;
  }
  async function finish(win, why) {
    if (!active) return;
    active = false; const rep = K.report(st), tk = token; token = null;
    if (!st.over) st.over = { win: win ? 'ally' : 'enemy', why, at: st.t };
    // losers scatter, then everything left of the battle is cleared
    try { war.ev.scatter?.(win ? FOE_TAG : ALLY_TAG, K.FIELD.at); } catch {}
    setTimeout(() => { try { war.ev.despawn(FOE_TAG); war.ev.despawn(ALLY_TAG); } catch {} }, 6000);
    allies = []; foes = []; engineUntil = 0;
    const head = rep.won ? 'VICTORY' : 'DEFEAT';
    result = { won: rep.won, why: st.over.why, kills: rep.kills, caps: rep.caps, renown: null, credits: 0, server: null };
    resultUntil = nowS() + 9;
    say(`${rep.won ? '⚑ Victory' : '✖ Defeat'} at ${K.FIELD.name} · ${rep.kills} kills · ${rep.caps} captures`, 'cq');
    if (!tk) { result.server = 'practice'; return; }
    let r = null; try { r = await op({ op: 'war-battle-end', token: tk, won: rep.won, kills: rep.kills, caps: rep.caps }); } catch {}
    if (r?.ok && r.result) {
      result.renown = r.result.renown; result.server = 'ok';
      const cr = K.creditsFor(r.result); if (cr) result.credits = war.ev.award(cr, `${head.toLowerCase()} · ${K.FIELD.name}`);
      setStatus(`${head} · +${r.result.renown} renown${result.credits ? ` · +${result.credits} cr` : ''}`, 9);
    } else { result.server = r?.reason || 'offline'; setStatus(`${head}${r?.reason === 'battle_short' ? ' · too short for renown' : ''}`, 9); }
  }

  // ---- forces
  const tracked = () => [...allies, ...foes];
  function reinforce(first = false) {
    if (!active || st.over) return;
    const wings = war.ev.wingsUp?.() || 0;
    const wantE = match.alive, wantA = K.militiaWanted(wantE, wings);
    const liveE = foes.filter(s => s.hull > 0).length, liveA = allies.filter(s => s.hull > 0).length;
    // a side only reinforces while it still has tickets for those ships (BFII: reinforcements = tickets)
    const nE = Math.min(wantE - liveE, st.tickets.enemy - liveE, first ? wantE : 2), nA = Math.min(wantA - liveA, st.tickets.ally - liveA - 1, first ? wantA : 2);
    if (nE > 0) { const types = Array.from({ length: nE }, (_, i) => match.pool[(i + (st.t | 0)) % match.pool.length]);
      foes.push(...war.ev.spawnSide(types, K.dropPoint(st, 'enemy'), FOE_TAG, { team: 'enemy', scale: match.scale })); }
    if (nA > 0) allies.push(...war.ev.spawnSide(Array(nA).fill(K.militiaType(st.me)), K.dropPoint(st, 'ally'), ALLY_TAG, { team: 'ally' }));
    assignGoals();
  }
  function assignGoals() {
    foes.filter(s => s.hull > 0).forEach((s, i) => { s.goal = K.aiGoal(st, 'enemy', i); });
    allies.filter(s => s.hull > 0).forEach((s, i) => { s.goal = K.aiGoal(st, 'ally', i); });
  }
  war?.ev?.onKill?.(({ tag, mine }) => { if (active && tag === FOE_TAG && mine) st.kills++; });
  // Enlisted swap → BFII redeploy → battle lost (no tow, no credit penalty while a Conquest battle runs)
  war?.ev?.onPlayerDown?.(e => {
    if (!active || st.over) return false;
    const r = K.onPlayerDown(st, war.ev.wingsUp?.() || 0, e.at);
    if (r.mode === 'swap') {
      const p = war.ev.takeWing();
      if (p) { poseTo(p, { x: p.x + p.dir.x * 100, y: p.y + p.dir.y * 100, z: p.z + p.dir.z * 100 }, 180); setStatus(`Swapped to ${p.name}`, 3.5); prevHull = null; return true; }
    }
    if (r.mode === 'respawn' || r.mode === 'swap') {
      const at = r.at || K.spawnBeacon(st, 'ally', e.at) || K.FIELD.beacons[0];
      war.ev.revive(); poseTo(behind(at, 'ally', 240), K.FIELD.at, 100); setStatus(`Redeployed at ${at.id}`, 3.5); prevHull = null; engineUntil = 0; return true;
    }
    war.ev.revive(); poseTo(behind(K.FIELD.beacons[0], 'ally', 900), K.FIELD.at, 100); finish(false, st.over?.why || 'routed'); return true;
  });

  // ---- per frame
  function frame(dt, f) {
    const t = nowS(), here = system() === 'burn' && f;
    if (!SPACE_CONQUEST_ON || !here) { if (active) finish(false, 'left'); hideAll(); return; }
    const near = d3(f, K.FIELD.at) < DRAW_KM * 1000;
    if (near) warm();
    if (active) {
      // a gap in frames (docked, City, menus) or leaving the field ends the battle as a loss
      if (!war.ev.flying || K.leftField(f) || t - lastT > 4) { finish(false, 'left'); }
      else step(Math.min(.25, t - lastT), f, t);
    }
    lastT = t;
    if (near) draw(t, f); else { rings.count = cores.count = 0; }
    pinsFrame(f, near);
    rowFrame(t);
  }
  function step(dt, f, t) {
    // deaths since last frame: AI by hull, squadron wingmen by disappearing with hull 0
    for (const list of [allies, foes]) for (let i = list.length - 1; i >= 0; i--) { const s = list[i]; if (s.hull <= 0) { list.splice(i, 1); K.loss(st, list === allies ? 'ally' : 'enemy'); } }
    const sq = war.ev.squad?.() || [];
    for (const w of squad) if (!sq.includes(w) && w.hull <= 0) K.loss(st, 'ally');
    squad = new Set(sq);
    const ships = [{ team: 'ally', x: f.x, y: f.y, z: f.z, me: true }, ...sq.map(s => ({ team: 'ally', x: s.x, y: s.y, z: s.z })), ...tracked().filter(s => s.hull > 0)];
    const ev = K.stepConquest(st, dt, ships);
    for (const e of ev) {
      const B = K.beaconAt(e.id);
      if (e.e === 'capture') { war.ev.say?.(e.side === 'ally' ? `⚑ ${e.id} · ${B.name} captured` : `⚠ ${e.id} · ${B.name} lost`); aiIn = 0; }
      else if (e.e === 'neutral') { war.ev.say?.(`${e.id} neutralised`); aiIn = 0; }
    }
    if ((aiIn -= dt) <= 0) { aiIn = K.CQ.aiEveryS; assignGoals(); }
    if ((reinIn -= dt) <= 0) { reinIn = K.CQ.reinforceS; reinforce(); }
    // War Thunder crits: a bare-hull hit can knock out the engine (throttle capped) or jam the guns
    const v = war.ev.vit?.(); critCd -= dt;
    if (v) { if (prevHull != null && prevHull - v.hull >= K.CQ.critMinDmg && critCd <= 0) { const c = K.rollCrit(prevHull - v.hull); if (c) { critCd = K.CQ.critCdS;
      if (c.kind === 'engine') { engineUntil = t + c.s; setStatus('ENGINE HIT · thrust 45 %', c.s); } else { war.ev.jam(c.s); setStatus('GUNS JAMMED', c.s); } } }
      prevHull = v.hull; }
    if (st.over) finish(st.over.win === 'ally', st.over.why);
  }
  function draw(t, f) {
    let nr = 0, nc = 0; const bs = st?.beacons || K.FIELD.beacons.map(B => ({ id: B.id, own: B.start, p: B.start === 'ally' ? 1 : B.start === 'enemy' ? -1 : 0 }));
    K.FIELD.beacons.forEach((B, i) => {
      const b = bs[i], col = b.own === 'ally' ? 0x3fb8ff : b.own === 'enemy' ? 0xff4a3a : 0x8a96a4, pulse = active && (b.who || b.contested) ? .55 + .45 * Math.sin(t * 7) : .7;
      M.compose(P.set(B.x, B.y, B.z), QI, SC.set(1, 1, 1)); rings.setMatrixAt(nr, M); rings.setColorAt(nr++, CO.setHex(col).multiplyScalar(active ? pulse : .45));
      const near = Math.min(1, d3(f, B) / 900);   // small when you sit in the ring: the core never blocks your aim
      M.compose(P.set(B.x, B.y, B.z), QI, SC.setScalar((5 + 14 * near) * (1 + .15 * Math.sin(t * 2 + i)))); cores.setMatrixAt(nc, M); cores.setColorAt(nc++, CO.setHex(col));
      M.compose(P.set(B.x, B.y + 160, B.z), QI, SC.set(3, 170, 3)); cores.setMatrixAt(nc, M); cores.setColorAt(nc++, CO.setHex(col).multiplyScalar(.35));
      if (active && b.who && Math.abs(b.p) < 1) { const k = (b.p + 1) / 2; M.compose(P.set(B.x, B.y + 20 + 300 * k, B.z), QI, SC.setScalar(9)); cores.setMatrixAt(nc, M); cores.setColorAt(nc++, CO.setHex(b.who === 'ally' ? 0x9fe8ff : 0xffa08a)); }
    });
    rings.count = nr; cores.count = nc;
    for (const m of [rings, cores]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  const P3 = new THREE.Vector3(); let ctl = [], ctlAt = 0;
  const PIN_AVOID = '#bcSw .wpn button, #bcSw .tac button, #bcSpaceHud .bot > button, .pilot-power, #bcSpStick, #bcMenuGear, #bcSpPrompt, #bcSw .vit, #bcCLog .cl-tab, #bcCLog .cl-tick.on';
  function controlsRects() { const t = performance.now(); if (t - ctlAt < 250) return ctl; ctlAt = t;
    ctl = [...document.querySelectorAll(PIN_AVOID)].filter(e => !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden').map(e => e.getBoundingClientRect()).filter(r => r.width > 2); return ctl; }
  const hit = (x, y, r, pad = 4) => x + 12 > r.left - pad && x - 12 < r.right + pad && y + 26 > r.top - pad && y - 12 < r.bottom + pad;
  function pinsFrame(f, near) {
    pins.hidden = !(active || (near && d3(f, K.FIELD.at) < K.FIELD.promptR * 1.6));
    if (pins.hidden) return;
    C.updateMatrixWorld(); const vw = innerWidth, vh = innerHeight, rp = parent.getWorldPosition?.(new THREE.Vector3()) || { x: 0, y: 0, z: 0 }, rects = controlsRects(), placed = [];
    // nearest first: a pin over a control dims to its letter (never covers a button), a pin on another pin drops its range
    const order = K.FIELD.beacons.map((B, i) => i).sort((a, b) => d3(f, K.FIELD.beacons[a]) - d3(f, K.FIELD.beacons[b]));
    order.forEach(i => { const B = K.FIELD.beacons[i];
      const e = pinEls[i], b = st?.beacons[i], own = b ? b.own : B.start, c = own === 'ally' ? COL.ally : own === 'enemy' ? COL.enemy : COL.none;
      P3.set(B.x + rp.x, B.y + rp.y + 40, B.z + rp.z).project(C);
      const em = edgeMarker(P3.x, P3.y, P3.z > 1, { x: .86, y: .78 }), x = (em.x + 1) / 2 * vw, y = (1 - em.y) / 2 * vh;
      e.style.setProperty('--c', c); e.classList.toggle('off', !em.on);
      e.classList.toggle('dim', em.on && rects.some(r => hit(x, y, r))); e.classList.toggle('tight', em.on && placed.some(q => Math.abs(q.x - x) < 30 && Math.abs(q.y - y) < 40)); if (em.on) placed.push({ x, y });
      e.style.transform = `translate(${Math.round(x - 10)}px,${Math.round(y - 10)}px)`;
      const txt = em.on ? formatRange(Math.max(0, d3(f, B))) : ''; const sm = e.lastElementChild; if (sm.textContent !== txt) sm.textContent = txt;
    });
  }
  function rowFrame(t) {
    if ((hudIn -= 1) > 0) return; hudIn = 6;
    const show = active || (result && t < resultUntil);
    row.hidden = !show || !st; line.hidden = row.hidden;
    if (row.hidden) return;
    mountRow();
    st.beacons.forEach((b, i) => { const el = pipEls[i], c = b.own === 'ally' ? COL.ally : b.own === 'enemy' ? COL.enemy : b.who ? (b.who === 'ally' ? COL.ally : COL.enemy) : COL.none;
      el.style.setProperty('--c', c); el.style.setProperty('--p', (b.own ? 100 : Math.round(Math.abs(b.p) * 100)) + '%'); el.classList.toggle('hot', !!(active && (b.contested || (b.who && b.who !== b.own)))); });
    const a = String(st.tickets.ally), e = String(st.tickets.enemy); if (tA.textContent !== a) tA.textContent = a; if (tE.textContent !== e) tE.textContent = e;
    let s = t < statusUntil ? status : '';
    if (!s && active) { const mine = st.beacons.find(b => b.me && b.who === 'ally' && b.own !== 'ally'), hot = st.beacons.find(b => b.me && b.contested);
      s = hot ? `Contested ${hot.id}` : mine ? `Capturing ${mine.id} · ${Math.round(Math.abs((mine.p + 1) / 2) * 100)} %` : st.t < K.CQ.startS ? `Battle starts · ${Math.ceil(K.CQ.startS - st.t)}` : K.CQ.maxS - st.t < 60 ? `Time ${K.fmtClock(K.CQ.maxS - st.t)}` : ''; }
    if (!s && result && !active) s = result.won ? 'VICTORY' : 'DEFEAT';
    if (line.textContent !== s) line.textContent = s; line.hidden = !s;
  }
  function hideAll() { pins.hidden = true; rings.count = cores.count = 0; if (!active) { row.hidden = true; line.hidden = true; } }

  // ---- gof hooks
  function prompts(f) {
    if (!SPACE_CONQUEST_ON || active || starting || !f || system() !== 'burn' || !war?.ev?.flying || !K.nearField(f)) return [];
    const br = K.battleRating(tierOf(frontier?.market?.ship || 'cb1'), war.stats?.().level || 1), m = K.matchFor(br);
    return [{ id: 'cq:start', action: 'gof-cq-start', label: `Conquest: ${K.FIELD.name}`, sub: `BR ${br.toFixed(1)} · vs ${m.name}` }];
  }
  async function act(p, f) { if (p.action === 'gof-cq-start') { await start(f); return true; } return false; }
  function marks(f) { return SPACE_CONQUEST_ON && !active && system() === 'burn' && (!f || d3(f, K.FIELD.at) > K.FIELD.promptR * 1.6) ? [{ id: 'cq', name: `⚑ Conquest · ${K.FIELD.name}`, p: K.FIELD.at, c: '#ffd27a' }] : []; }
  const waypoints = () => SPACE_CONQUEST_ON && system() === 'burn' ? [{ id: 'gof:cq', label: `⚑ Conquest · ${K.FIELD.name}` }] : [];
  const navPoint = id => id === 'gof:cq' ? K.FIELD.at : null;
  function controls(input) {
    if (!active || nowS() >= engineUntil) return input;
    return { ...input, throttle: Math.min(K.CQ.engineCap, input.throttle ?? 1), boost: false };
  }
  function hide() { if (active) finish(false, 'left'); hideAll(); }
  const api = { frame, prompts, act, marks, waypoints, navPoint, controls, hide, get active() { return active; },
    stats: () => ({ on: SPACE_CONQUEST_ON, active, starting, token: !!token, warmed, br: match?.br ?? null, roster: match?.name ?? null, scale: match?.scale ?? null,
      st: st ? { t: +st.t.toFixed(1), tickets: { ...st.tickets }, beacons: st.beacons.map(b => ({ id: b.id, own: b.own, p: +b.p.toFixed(2), who: b.who || null, contested: !!b.contested })), kills: st.kills, caps: st.caps, deaths: st.deaths, swaps: st.swaps, over: st.over } : null,
      allies: allies.filter(s => s.hull > 0).length, foes: foes.filter(s => s.hull > 0).length, engine: Math.max(0, engineUntil - nowS()), result, draws: { rings: rings.count, cores: cores.count } }) };
  if (TEST) Object.assign(api, {
    start: () => start(getFlight()),
    tp: (id = 'A', d = 200) => { const B = K.beaconAt(id) || K.FIELD.at; poseTo(behind(B, 'ally', d), K.FIELD.at, 0); return true; },
    field: () => { poseTo({ x: K.FIELD.at.x + 1200, y: K.FIELD.at.y + 200, z: K.FIELD.at.z + 900 }, K.FIELD.at, 0); return true; },
    own: (id, side) => { const b = st?.beacons.find(x => x.id === id); if (!b) return false; b.own = side; b.p = side === 'ally' ? 1 : side === 'enemy' ? -1 : 0; return true; },
    tickets: (a, e) => { if (!st) return false; if (a != null) st.tickets.ally = a; if (e != null) st.tickets.enemy = e; return true; },
    killFoes: () => { for (const s of foes) s.hull = 0; return foes.length; },
    down: () => { const v = war.ev.vit?.(); if (!v) return false; war.ev.jam(0); war.ev.hurt?.(9999); return true; },
    crit: kind => { if (kind === 'engine') { engineUntil = nowS() + K.CQ.engineS; setStatus('ENGINE HIT · thrust 45 %', K.CQ.engineS); } else { war.ev.jam(K.CQ.jamS); setStatus('GUNS JAMMED', K.CQ.jamS); } return true; },
    finish: (win = true) => finish(!!win, 'test'),
    state: () => st,
  });
  return api;
}
