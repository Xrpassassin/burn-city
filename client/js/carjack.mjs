// INFAMOUS carjacking in the City (Derrik, Dec 28, 2026): walk up to a moving or stopped traffic car, press Jack
// (touch button beside the INFAMOUS Attack slot, desktop J). The car brakes, the driver's door opens, the driver is
// pulled out (flees on foot, or, from a moving car / when they fight back, is knocked out and sent to hospital via
// the NPC takedown flow), passengers bail out and run, and you take the seat and drive it with the loaner driving +
// chase camera. Server-authoritative (server/city-carjack.js): the server grants the jack, mints the car id, makes
// it a crime (INFAMOUS pursuit / heat +1) and keeps the car in the room snapshot, so every player sees the car leave
// traffic and the jacker drive it; late joiners get the cars from the welcome. Rules: carjack-core.mjs.
// Ground traffic is per client: every client removes its own traffic car at the jack spot (no ghost duplicate).
// Police cruisers (infamous-police.mjs) are NOT jackable: they are not traffic cars and never stop for you.
// Animations (Dec 28, 2026 follow-up): the traffic car's seated driver (traffic-occupants.mjs) IS the body that gets
// pulled out (same model, same seat, same pose: carjack-anim.mjs rigs), passengers who bail are the ones that sat
// there, a fight-back driver gets out, squares up and swings before you drop them, you step out of a jacked car with
// the door opening and shutting, and several jacks / exits can play at once. All beats come from carjack-core.mjs
// jackChoreo / exitChoreo off the server grant, so every viewer sees the same sequence.
// Kill switches: ?carjack=0 (whole feature), ?caranim=0 (no door / driver / passenger animation, instant swap).
// Debug (?debug=1 or ?carjacktest=1): window.__carjack.{state(), nearest(), jackNearest(), cars, freeze(t)}.
import * as K from './carjack-core.mjs';
import { fightStreets, layoutVersion } from './city-layout-core.mjs';
import { distToStreet } from './traffic-core.mjs';
import { LOANERS } from './city-loaner-core.mjs';
import { OCCUPANT_MODELS, OCCUPANT_SEATS, occupantPlan, occupantsWire, cleanOccupants, jackPassengerSeats } from './traffic-occupants-core.mjs';
import { streetFleetStyle } from './traffic-art.mjs';

const Q = new URLSearchParams(location.search);
export const CARJACK_ON = K.carjackOn(location.search);
const ANIM_ON = K.carAnimOn(location.search);
const DEBUG = Q.get('debug') === '1' || Q.get('carjacktest') === '1';
// ?cjslow=<k> (debug only): play the jack k times slower so software-GL screenshots can catch each beat.
const SLOW = DEBUG ? Math.max(1, Math.min(20, +Q.get('cjslow') || 1)) : 1;

export function createCarjack(c, { sim, loaners, onTraffic = () => {} } = {}) {
  const cars = new Map();          // id -> car object drawn by traffic.mjs through loaners.cars
  const scenes = [];               // running jack sequences
  const runners = [];              // fleeing driver / passengers (citizen extras)
  const exits = [];                // running exit / door scenes (mine and other players')
  let freezeAt = null;             // debug freeze-frame of running jacks (screenshots on software GL)
  // The jacker's body during a jack / exit: app.js resets avatar.visible every frame in its own player update, so
  // our choice is applied from a __preRender hook (right before the draw), only on frames a scene asked for it.
  let avShow = null;
  (window.__preRender ||= []).push(() => { if (avShow != null) { c.avatar.visible = avShow; avShow = null; } });
  let pending = null, rq = 0, btn = null, btnShown = false, rigs = null, rigsLoading = null, honkAC = 0, lastHonk = 0;
  const stats = { requests: 0, granted: 0, denied: 0, jacks: 0, removedLocal: 0, removedMissing: 0, honks: 0, why: {} };
  const self = () => window.__cityCurbCars?.self ?? null;
  const send = o => window.__citySend?.(o);
  const notify = (text, key) => window.__bcNotify?.({ text, key: key || 'carjack', kind: 'hint' });
  const specOf = ty => LOANERS.find(s => s.type === ty) || LOANERS[1];
  const enabled = () => CARJACK_ON && window.__cityCarjack?.enabled === true;

  // Rigged bodies + doors for the jack / exit animations (carjack-anim.mjs), loaded with the City, warmed while hidden.
  function ensureRigs() {
    if (!ANIM_ON || rigs || rigsLoading) return;
    rigsLoading = import('./carjack-anim.mjs').then(({ createJackRigs }) => {
      rigs = createJackRigs(c, { max: c.TIER === 'low' ? 2 : 3 });
      // all occupant bodies (4 models) load + warm one after another while hidden, so a jack anywhere (another
      // player's too) finds its driver ready; a scene whose body is still loading attaches it when it lands.
      OCCUPANT_MODELS.reduce((p, id) => p.then(() => rigs.prepare(id)).then(() => new Promise(r => setTimeout(r, 400))), Promise.resolve());
    }).catch(() => { rigsLoading = null; });
  }
  const styleOf = car => Number.isInteger(car.artStyle) ? car.artStyle : streetFleetStyle(car);
  const planOf = car => car.occupants || occupantPlan(car, styleOf(car), window.__trafficOccupants?.models || OCCUPANT_MODELS.length);

  // ---------- server cars
  function carObj(id, ty, col, x, z, yaw) {
    const spec = { ...specOf(ty), color: col };
    return { publicId: id, jack: true, spec, body: spec.body, type: spec.type, col, x, z, yaw, tx: x, tz: z, tyaw: yaw, speed: 0, on: true, brake: true, blink: 0, driver: 0, parked: false, wear: null, artStyle: null };
  }
  function upsert(r) {
    let car = cars.get(r.id);
    if (!car) { car = carObj(r.id, r.type, r.col, r.x, r.z, r.yaw); cars.set(r.id, car); loaners()?.addCar(car); removeLocalTraffic(r.x, r.z, r.yaw, 4.5); }
    car.driver = r.driver; car.parked = r.parked; car.tx = r.x; car.tz = r.z; car.tyaw = r.yaw;
    if (r.st != null) car.artStyle = r.st;
    return car;
  }
  function rows(list) {
    if (!Array.isArray(list)) return;
    const seen = new Set();
    for (const raw of list) { const r = K.decodeRow(raw); if (!r) continue; seen.add(r.id); upsert(r); }
    for (const [id, car] of cars) if (!seen.has(id)) { cars.delete(id); loaners()?.dropCar(car); }
    cancelLostEmptyScenes();
  }
  // A traffic car near a jack spot on this client is the same car (or a stand-in for it): take it out of the sim.
  function removeLocalTraffic(x, z, yaw, r = 4) {
    const S = sim(); if (!S) return false;
    let best = null, bd = r;
    for (const t of S.cars) { if (!t.on) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = t; } }
    if (!best) return false;
    S.remove(best); stats.removedLocal++; return true;
  }

  // ---------- the jack button (touch: beside the INFAMOUS Attack slot, never on it; desktop: J)
  function mountButton() {
    if (btn) return btn;
    const st = document.createElement('style'); st.id = 'carjackCss';
    st.textContent = '#carjackBtn{position:fixed;z-index:6;box-sizing:border-box;right:calc(env(safe-area-inset-right,0px) + 96px);bottom:calc(env(safe-area-inset-bottom,0px) + 184px);'
      + 'width:58px;height:58px;padding:2px;border-radius:50%;border:2px solid #7fc8ff;background:#132a40e6;color:#e8f4ff;font:800 .74rem system-ui;letter-spacing:.02em;'
      + 'touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;box-shadow:0 6px 18px #0006;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.05}'
      + '#carjackBtn[hidden]{display:none}#carjackBtn:active{background:#7fc8ff;color:#08131d}#carjackBtn kbd{font:700 9px system-ui;opacity:.7}'
      + 'body:not(.touch) #carjackBtn{bottom:calc(env(safe-area-inset-bottom,0px) + 196px)}body.touch #carjackBtn kbd{display:none}'
      + '@media (pointer:coarse) and (orientation:landscape) and (max-height:520px){#carjackBtn{bottom:calc(env(safe-area-inset-bottom,0px) + 104px);right:calc(env(safe-area-inset-right,0px) + 170px)}'
      + 'html:has(#tSkate) #carjackBtn{right:calc(env(safe-area-inset-right,0px) + 242px)}}';
    document.head.append(st);
    btn = document.createElement('button'); btn.id = 'carjackBtn'; btn.type = 'button'; btn.hidden = true;
    btn.setAttribute('aria-label', 'Jack this car'); btn.title = 'Jack this car (J). Carjacking is a crime: the patrol will come.';
    btn.innerHTML = 'Jack<kbd>J</kbd>';
    btn.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); press(); });
    btn.addEventListener('click', e => { if (e.detail > 0 || e.pointerType) return; press(); });
    btn.addEventListener('contextmenu', e => e.preventDefault());
    document.body.append(btn); return btn;
  }
  // Menus can suspend the city's frame loop. Hide immediately on navigation
  // instead of leaving the previous target tabbable until the city resumes.
  function setButton(want) {
    if (want === btnShown) return;
    btnShown = want; mountButton().hidden = !want;
  }
  addEventListener('bc:navigation-open', () => setButton(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) setButton(false); });
  addEventListener('keydown', e => {
    if (!CARJACK_ON || e.code !== 'KeyJ' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    if (press()) e.preventDefault();
  });
  const modalOwnsInput = () => document.hidden || window.__bcMenu?.isOpen?.()
    || document.body.classList.contains('bcMenuOpen') || document.body.classList.contains('moreOpen')
    || document.querySelector('dialog[open]') || window.__burnTowerOpen || window.__exploreLock?.() || window.__wildsTravelLocked?.();
  const onFoot = () => !!(!modalOwnsInput() && c.getMode?.() === 'explore' && c.P?.pos && c.P.onGround !== false && Math.abs(c.P.pos.y) < .6 && !c.isTour?.() && !window.__fleetShip?.() && !window.__boat?.active
    && !window.__skate?.active && !loaners()?.active && !window.__estatesIslandLive?.active && !window.__jetThrust && !window.__npcChatOpen && !window.__cityPaused && !window.__cityWanted?.handoff);
  // Only suppress a known road mismatch. An older or absent snapshot
  // cannot predict the room's decision, so leave existing behavior intact.
  let roadEco, roadVersion, streets;
  function outsideRoad(S, car) {
    const eco = window.ECO, v = window.__cityWanted?.layoutV;
    if (window.__cityScene !== 'xrpl' || !Number.isInteger(v) || !eco) return false;
    if (roadEco !== eco || roadVersion !== v) {
      roadEco = eco; roadVersion = v; streets = null;
      if (Array.isArray(eco.nodes) && Array.isArray(eco.pools) && layoutVersion(eco.nodes, eco.pools) === v)
        streets = fightStreets(eco);
    }
    if (!streets?.length) return false;
    // Preview the same braking point and wire rounding as press(), without holding.
    const plan = S.holdPlan(car);
    if (!plan) return true;
    const x = +plan.x.toFixed(2), z = +plan.z.toFixed(2);
    return !streets.some(s => distToStreet(s, x, z) < 6);
  }
  function nearest() {
    if (!enabled() || !onFoot() || pending || scenes.some(s => s.mine && !s.done) || exits.some(e => e.mine && !e.done)) return null;
    const p = c.P.pos, S = sim();
    // Exclude known unsupported stops before comparing distance, rather than
    // letting a closer unusable traffic car hide another valid door or parked car.
    const t = S ? K.nearestJackable(S.cars, p, car => car.lane?.kind === 'road' && !car.commit && !car.lc && !outsideRoad(S, car)) : null;
    let best = t ? { kind: 'traffic', car: t, d: Math.hypot(K.doorPoint(t).x - p.x, K.doorPoint(t).z - p.z) } : null;
    for (const car of cars.values()) {
      if (car.driver || !car.parked) continue;
      const d = Math.hypot(car.x - p.x, car.z - p.z);
      if (d < car.spec.len / 2 + 2 && (!best || d < best.d)) best = { kind: 'parked', car, d };
    }
    return best;
  }
  function press(dbg) {
    const n = nearest(); if (!n) return false;
    const sock = window.__cityNet?.ws; if (!sock || sock.readyState !== 1) { notify('Offline · can’t jack right now'); return true; }
    stats.requests++;
    setButton(false);
    if (n.kind === 'parked') { pending = { id: n.car.publicId, at: performance.now(), rq: ++rq }; send({ t: 'cj', op: 'jack', id: n.car.publicId, rq }); return true; }
    const S = sim(), car = n.car, plan = S.hold(car);
    if (!plan) { notify('Wait till it’s out of the turn'); return true; }
    pending = { car, plan, at: performance.now(), rq: ++rq };
    // who sits in it (the bodies on screen) + its art style ride along, so every viewer pulls out the same people
    send({ t: 'cj', op: 'jack', x: +plan.x.toFixed(2), z: +plan.z.toFixed(2), yaw: +plan.yaw.toFixed(2), ty: car.type, col: car.col, v: +car.v.toFixed(2), rq, oc: occupantsWire(planOf(car)), st: styleOf(car), ...(DEBUG && typeof dbg === 'string' ? { dbg } : {}) });
    return true;
  }
  function cancelPending(why) {
    if (!pending) return;
    if (pending.car) sim()?.unhold(pending.car);
    pending = null; if (why) notify(why);
  }

  // ---------- server events (city.js)
  function event(m) {
    if (!CARJACK_ON || !m || m.t !== 'cj') return;
    if (m.op === 'granted') { stats.granted++; if (pending && m.rq === pending.rq) pending.granted = m.id; return; }
    if (m.op === 'denied') {
      stats.denied++; stats.why[m.why] = (stats.why[m.why] || 0) + 1;
      if (pending && m.rq === pending.rq) cancelPending({ rate: 'Too soon · lay off the cars for a few seconds', wanted: 'Not now · the patrol just let you go', taken: 'Someone else got there first', reach: 'Get closer to the driver’s door', full: 'Too many stolen cars around · try again soon', road: 'That car isn’t on the street', driving: 'You’re already in a car' }[m.why] || 'Can’t jack that one');
      return;
    }
    if (m.op === 'exit') { const car = cars.get(m.id); if (car && m.by !== self()) startExit(car, false, null); return; }
    if (m.op !== 'jack' || typeof m.id !== 'string') return;
    const mine = m.by === self();
    const r = K.decodeRow([m.id, m.by, m.x, m.z, m.yaw, m.ty, m.col, 0]); if (!r) return;
    // Take this car out of local traffic: mine is the held one; everyone else removes their nearest car there.
    if (mine && pending?.car) { if (pending.car.on && pending.car.jackHeld) { sim()?.remove(pending.car); stats.removedLocal++; } }
    else if (!cars.has(m.id)) removeLocalTraffic(m.x, m.z, m.yaw, 6);
    if (mine) pending = null;
    const existing = cars.get(m.id), car = existing || carObj(m.id, m.ty, m.col, m.x, m.z, m.yaw);
    if (!existing) { cars.set(m.id, car); loaners()?.addCar(car); }
    Object.assign(car, { driver: m.by, parked: false, tx: m.x, tz: m.z, tyaw: m.yaw }); if (!existing) Object.assign(car, { x: m.x, z: m.z, yaw: m.yaw });
    cancelLostEmptyScenes();
    stats.jacks++;
    const empty = m.mode === 'empty';
    if (!empty) {
      (window.__npcThreats || []).push({ kind: 'carjack', x: m.x, z: m.z, r: 16, until: performance.now() + 7000 });   // witnesses scatter
      if (mine) notify(m.mode === 'yank' ? 'Dragged the driver out · Wanted' : m.mode === 'fight' ? 'The driver swung at you · knocked out' : 'Carjacked · Wanted', 'carjack');
    }
    const st = Number.isInteger(m.st) && m.st >= 0 && m.st <= 9 ? m.st : car.type;
    car.artStyle = st;
    const occ = cleanOccupants(m.oc, st) || { driver: 0, pax: Array.from({ length: Math.max(0, Math.min(2, m.pa | 0)) }, (_, k) => (k + 1) % OCCUPANT_MODELS.length) };
    if (ANIM_ON && !empty) { ensureRigs(); rigsLoading?.then(() => rigs?.prepare(OCCUPANT_MODELS[occ.driver])); }
    const actor = ANIM_ON && !empty && rigs?.ready(OCCUPANT_MODELS[occ.driver]) ? rigs.acquire(OCCUPANT_MODELS[occ.driver]) : null;
    scenes.push({ id: m.id, car, mine, by: m.by, mode: m.mode, occ, style: st, actor, ko: m.ko || null, t0: performance.now(), done: false, from: mine ? c.P.pos.clone() : null, pax: false, punched: false, koShown: false });
    if (ANIM_ON) ensureRigs();
  }
  // nko 'down' for a jacked driver (id 'jd<n>'): the shared stand-in lies at the door; hide our animated driver body.
  // The swap waits until our own animation reaches the fall beat (a late / slow client would otherwise lose the driver
  // before they ever swing); stepScene hides the body from then on.
  function koDown(id) { const s = scenes.find(x => x.ko === id && !x.done); if (s) s.koShown = true; }

  // ---------- frame
  const carInfo = car => ({ x: car.x, z: car.z, yaw: car.yaw, width: car.spec.width, len: car.spec.len, color: car.col });
  const toWorld = (car, lx, lz) => { const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw); return { x: car.x + lx * cy + lz * sy, z: car.z - lx * sy + lz * cy }; };
  // Empty re-entry owns only presentation. The authoritative car can vanish or
  // be reassigned before the short local timeline ends; stop its door and
  // movement immediately instead of completing a stale seat transition.
  function cancelEmptyScene(s) {
    if (s.done || s.mode !== 'empty') return;
    s.done = true;
    if (s.actor) { rigs.release(s.actor); s.actor = null; }
    if (s.mine && s.from) {
      const P = c.P.pos, from = s.from;
      P.set(from.x, from.y, from.z); c.P.vel.set(0, 0, 0);
      c.avatar.position.copy(P); c.avatar.visible = !c.P.fp; avShow = null;
    }
  }
  function cancelLostEmptyScenes() {
    for (const s of scenes) if (!s.done && s.mode === 'empty' && (cars.get(s.id) !== s.car || s.car.driver !== s.by)) cancelEmptyScene(s);
  }
  function stepScene(s, now) {
    if (freezeAt != null) s.t0 = now - freezeAt * 1000 * SLOW;
    const t = (now - s.t0) / 1000 / SLOW, car = s.car, L = loaners();
    const anim = ANIM_ON && s.mode !== 'empty';
    const len = anim ? K.jackLength(s.mode) : .45;
    // passengers (the ones that sat there) bail out on the far side and run
    if (anim && !s.pax && t >= K.JACK_ANIM.passengerDelay) { s.pax = true; s.occ.pax.forEach((mi, k) => spawnRunner(K.passengerPoint(car, k), car.yaw - Math.PI / 2 + (k ? .5 : -.3), OCCUPANT_MODELS[mi])); }
    if (ANIM_ON && s.mode === 'empty') {
      // The original empty-car timeline already defines door and seat beats. Play them
      // on the existing server grant, without inventing a driver or passengers.
      const b = K.jackChoreo('empty', t);
      if (!s.actor && rigs && !b.done) s.actor = rigs.acquireDoor();
      if (s.actor) rigs.door(s.actor, carInfo(car), b.door);
      if (s.mine && s.from && b.seat > 0) {
        const from = s.from, P = c.P.pos;
        P.set(from.x + (car.x - from.x) * b.seat, from.y * (1 - b.seat), from.z + (car.z - from.z) * b.seat);
        c.P.vel.set(0, 0, 0); c.avatar.position.copy(P); c.avatar.rotation.y = car.yaw; avShow = b.seat < .4 && !c.P.fp;
      }
    } else if (anim) {
      const b = K.jackChoreo(s.mode, t), seat = OCCUPANT_SEATS[s.style] || OCCUPANT_SEATS[0], r = K.driverRoot(seat, car.spec.width, b, s.mode);
      s.root = r;
      if (s.actor) {
        // square up to the jacker (fight): yaw toward them from the driver's root, in car space
        let face = 0;
        if (s.mode === 'fight') {
          const me = s.mine ? c.P.pos : K.doorPoint({ x: car.x, z: car.z, yaw: car.yaw, w: car.spec.width + 1.2 });
          const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw), dx = me.x - car.x, dz = me.z - car.z;
          const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
          face = K.wrapAngle(Math.atan2(lx - r.x, lz - r.z) - .56);
        }
        rigs.pose(s.actor, carInfo(car), r, b, face);
        if (s.koShown && t >= K.jackFallMs(s.mode) / 1000) rigs.hideBody(s.actor, true);
      } else if (rigs && !(s.koShown && t >= K.jackFallMs(s.mode) / 1000)) {
        // body not ready when the jack started (model still loading / pool busy): attach it the frame it is ready,
        // posed at the current beat, instead of playing the whole scene bodiless
        const id = OCCUPANT_MODELS[s.occ.driver];
        if (rigs.ready(id)) { s.actor = rigs.acquire(id); if (s.actor) s.lateBody = +t.toFixed(2); }
        else if (!s.actorAsked) { s.actorAsked = true; void rigs.prepare(id); }
      }
      if (s.mine) {
        const from = s.from, P = c.P.pos;
        if (s.mode === 'fight') {
          // rocked by the driver's punch, then my counter-punch (the INFAMOUS melee pose), facing the driver
          const dw = toWorld(car, r.x, r.z), away = Math.atan2(from.x - dw.x, from.z - dw.z);
          const push = .32 * b.recoil;
          if (b.seat <= 0) { P.set(from.x + Math.sin(away) * push, from.y, from.z + Math.cos(away) * push); c.P.vel.set(0, 0, 0); c.avatar.position.copy(P); c.avatar.rotation.y = away; }
          if (!s.punched && t >= b.myPunch) { s.punched = true; const cw = window.__cityWanted; if (cw?.active && cw.combat?.melee) cw.combat.melee(performance.now(), true); else window.__npcTakedown?.melee?.(true); }
        }
        if (b.seat > 0) {
          P.set(from.x + (car.x - from.x) * b.seat, from.y * (1 - b.seat), from.z + (car.z - from.z) * b.seat);
          c.P.vel.set(0, 0, 0); c.avatar.position.copy(P); c.avatar.rotation.y = car.yaw; avShow = b.seat < .4 && !c.P.fp;
        }
      }
    }
    if (t >= len) finishSeat(s, L);
  }
  function finishSeat(s, L) {
    if (s.done) return;
    s.done = true;
    const car = s.car;
    // a driver who got away keeps running as the same body from where the animation left them
    if (ANIM_ON && s.mode === 'flee') {
      const r = s.root || { x: car.spec.width / 2 + 1.55, z: 0 }, p = toWorld(car, r.x, r.z), lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw);
      spawnRunner(p, Math.atan2(lx, lz) + .45, OCCUPANT_MODELS[s.occ.driver]);
    }
    if (s.actor) { rigs.release(s.actor); s.actor = null; }
    if (s.mine) {
      if (car.driver === self() && cars.has(car.publicId)) { L?.takeJacked(car); c.avatar.visible = false; }
      else if (s.from) { c.P.pos.copy(s.from); c.avatar.visible = !c.P.fp; }
    }
  }
  // ---------- exit (Dec 28 follow-up): the jacker steps out of a jacked car through the opening door, door shuts.
  // Mine: city-loaners.mjs use() calls exited(car, exit) after it picked the clear exit point; others: the server's
  // {t:'cj', op:'exit'} when a jacked car is released.
  function startExit(car, mine, to) {
    if (!ANIM_ON || !car?.spec || exits.some(e => e.car === car && !e.done)) return false;
    if (mine) setButton(false);
    ensureRigs();
    const seat = OCCUPANT_SEATS[styleOf(car)] || OCCUPANT_SEATS[0];
    exits.push({ car, mine, to: to ? { x: to.x, y: to.y ?? 0, z: to.z } : null, seat, t0: performance.now(), door: null, done: false, info: carInfo(car) });
    return true;
  }
  function stepExits(now) {
    for (let i = exits.length - 1; i >= 0; i--) {
      const e = exits[i];
      if (freezeAt != null) e.t0 = now - freezeAt * 1000 * SLOW;
      const t = (now - e.t0) / 1000 / SLOW, b = K.exitChoreo(t);
      if (!e.door && rigs) e.door = rigs.acquireDoor();
      if (e.door) rigs.door(e.door, e.info, b.door);
      if (e.mine && e.to) {
        // from the seat (crouched, inside) out through the door to the exit point, rising
        const s = toWorld(e.info, e.seat[0], e.seat[2]), P = c.P.pos, k = b.out;
        P.set(s.x + (e.to.x - s.x) * k, (e.to.y) * k - .35 * (1 - b.rise) * (1 - k), s.z + (e.to.z - s.z) * k);
        c.P.vel.set(0, 0, 0); c.avatar.position.copy(P); avShow = b.out > .45 && !c.P.fp;   // inside the cabin (behind the tinted glass) until halfway out: a standing body there pokes through the roof
        c.avatar.rotation.y = e.info.yaw - Math.PI / 2 + .9 * b.rise;
      }
      if (b.done) { if (e.mine && e.to) { c.P.pos.set(e.to.x, e.to.y, e.to.z); c.avatar.visible = !c.P.fp; } if (e.door) rigs.release(e.door); exits.splice(i, 1); }
    }
  }
  const hashId = id => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
  function spawnRunner(p, yaw, model) {
    const CC = window.__cityCitizens; if (!CC?.addExtra) return;
    const a = CC.addExtra({ model, x: p.x, z: p.z, yaw });
    if (a) runners.push({ a, from: { x: p.x, z: p.z }, yaw, t0: performance.now() });
  }
  function stepRunners(now) {
    for (let i = runners.length - 1; i >= 0; i--) {
      const r = runners[i], t = (now - r.t0) / 1000 / SLOW;
      if (t > K.JACK_ANIM.flee || r.a.ko) { if (!r.a.ko) r.a.remove(); runners.splice(i, 1); continue; }
      const p = K.fleePos(r.from, r.yaw, t); r.a.x = p.x; r.a.z = p.z; r.a.yaw = r.yaw;
    }
  }
  function honks(now) {
    const S = sim(); if (!S || now - lastHonk < 1200) return;
    const cam = c.C.position;
    for (const t of S.cars) {
      if (!t.on || t.honkAt == null || t.honkAt === t.honkHeard) continue;
      t.honkHeard = t.honkAt;
      if (Math.hypot(t.x - cam.x, t.z - cam.z) > 45) continue;
      lastHonk = now; stats.honks++; honk(); break;
    }
  }
  function honk() {
    const a = c.audio?.(); if (!a?.AC || !a.on || !a.master) return;
    try {
      const AC = a.AC, t = AC.currentTime, g = AC.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .02); g.gain.setValueAtTime(.05, t + .32); g.gain.linearRampToValueAtTime(0, t + .4); g.connect(a.master);
      for (const f of [392, 494]) { const o = AC.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + .42); }
      honkAC++;
    } catch {}
  }
  let lastT = performance.now();
  function frame() {
    const now = performance.now(), dt = Math.min(.25, (now - lastT) / 1000); lastT = now;
    if (!CARJACK_ON) return;
    if (!enabled()) { setButton(false); if (pending) cancelPending(); return; }
    if (pending && now - pending.at > (pending.granted ? 6000 : 3500)) cancelPending('City busy · try that again');
    // remote cars ease toward the latest snapshot pose (never the one I drive)
    const L = loaners(), mineActive = L?.activeCar;
    const k = 1 - Math.exp(-dt * 9);
    for (const car of cars.values()) {
      if (car === mineActive) continue;
      const dx = car.tx - car.x, dz = car.tz - car.z, jump = Math.hypot(dx, dz) > 25;
      car.x = jump ? car.tx : car.x + dx * k; car.z = jump ? car.tz : car.z + dz * k;
      car.yaw += K.wrapAngle(car.tyaw - car.yaw) * (jump ? 1 : k);
      car.speed = dt > 0 ? Math.hypot(dx, dz) * k / dt : 0; car.brake = car.parked || car.speed < .5;
    }
    for (let i = scenes.length - 1; i >= 0; i--) { const s = scenes[i]; if (!s.done) stepScene(s, now); if (s.done && now - s.t0 > (K.jackLength(s.mode) + 2) * 1000 * SLOW) scenes.splice(i, 1); }
    stepExits(now);
    stepRunners(now);
    honks(now);
  }
  // Traffic steps and the player moves after frame(). Match the prompt to
  // the positions being drawn, using the same live eligibility as press().
  function updatePrompt() {
    const near = nearest();
    // the body in that car loads + warms now (never at jack time)
    if (near?.kind === 'traffic' && ANIM_ON) { ensureRigs(); rigs?.prepare(OCCUPANT_MODELS[planOf(near.car).driver]); }
    setButton(!!near);
  }
  window.__preRender.push(updatePrompt);
  function welcome(list) { rows(list); }
  function close() { setButton(false); cancelPending(); for (const car of cars.values()) loaners()?.dropCar(car); cars.clear(); cancelLostEmptyScenes(); }

  const api = {
    on: CARJACK_ON, anim: ANIM_ON, frame, event, rows, welcome, close, koDown, cars,
    // Presentation only: the shared car draws its remaining baked passenger
    // seats until the same scene spawns the existing runners. Never draw a
    // driver from this plan, even if the animated driver body is delayed.
    passengerSeats(car) {
      if (!ANIM_ON || !car?.jack || cars.get(car.publicId) !== car) return null;
      for (const scene of scenes) { const seats = jackPassengerSeats(scene, car); if (seats?.length) return seats; }
      return null;
    },
    // city-loaners.mjs: I just left jacked car `car` for the clear exit point `to` (animation; false = instant)
    exited: (car, to) => startExit(car, true, to),
    // traffic sees jacked / abandoned cars as obstacles (brake behind, honk) except the one I am driving
    units: () => { const out = [], mine = loaners()?.activeCar; for (const car of cars.values()) if (car !== mine) out.push({ x: car.x, z: car.z, len: car.spec.len, jack: true }); return out; },
    get buttonShown() { return btnShown; },
    state: () => ({ on: CARJACK_ON, anim: ANIM_ON, enabled: enabled(), pending: pending ? { granted: pending.granted || null, at: pending.at } : null, cars: [...cars.values()].map(q => ({ id: q.publicId, driver: q.driver, parked: q.parked, x: +q.x.toFixed(2), z: +q.z.toFixed(2), yaw: +q.yaw.toFixed(2), type: q.type })), scenes: scenes.map(s => ({ id: s.id, mine: s.mine, mode: s.mode, done: s.done, ko: s.ko, actor: !!s.actor, late: s.lateBody ?? null, occ: s.occ, style: s.style, t: +((performance.now() - s.t0) / 1000).toFixed(2) })), runners: runners.length, exits: exits.length, button: btnShown, rigs: rigs ? rigs.stats() : null, seat: rigs ? { ready: rigs.ready(OCCUPANT_MODELS[0]), warmed: rigs.ready(OCCUPANT_MODELS[0]) } : null, stats: { ...stats, why: { ...stats.why } } }),
  };
  if (DEBUG) {
    api.nearest = () => { const n = nearest(); return n ? { kind: n.kind, d: +n.d.toFixed(2), v: +(n.car.v ?? 0).toFixed(2), type: n.car.type, id: n.car.publicId || n.car.i } : null; };
    api.jackNearest = press;
    api.freeze = t => { freezeAt = Number.isFinite(t) ? t : null; };
  }
  if (window.__cityCarjack?.rows) rows(window.__cityCarjack.rows);
  // Load + warm the jack animation's driver body a few seconds after the City is up (no program links mid-jack).
  if (CARJACK_ON && ANIM_ON) setTimeout(ensureRigs, 3000);
  void onTraffic;
  return api;
}
