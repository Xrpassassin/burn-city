// INFAMOUS carjacking in the City (Derrik, Dec 28, 2026): walk up to a moving or stopped traffic car, press Jack
// (touch button beside the INFAMOUS Attack slot, desktop J). The car brakes, the driver's door opens, the driver is
// pulled out (flees on foot, or, from a moving car / when they fight back, is knocked out and sent to hospital via
// the NPC takedown flow), passengers bail out and run, and you take the seat and drive it with the loaner driving +
// chase camera. Server-authoritative (server/city-carjack.js): the server grants the jack, mints the car id, makes
// it a crime (INFAMOUS pursuit / heat +1) and keeps the car in the room snapshot, so every player sees the car leave
// traffic and the jacker drive it; late joiners get the cars from the welcome. Rules: carjack-core.mjs.
// Ground traffic is per client: every client removes its own traffic car at the jack spot (no ghost duplicate).
// Police cruisers (infamous-police.mjs) are NOT jackable: they are not traffic cars and never stop for you.
// Kill switches: ?carjack=0 (whole feature), ?caranim=0 (no door / driver / passenger animation, instant swap).
// Debug (?debug=1 or ?carjacktest=1): window.__carjack.{state(), nearest(), jackNearest(), cars}.
import * as K from './carjack-core.mjs';
import { LOANERS } from './city-loaner-core.mjs';

const Q = new URLSearchParams(location.search);
export const CARJACK_ON = K.carjackOn(location.search);
const ANIM_ON = K.carAnimOn(location.search);
const DEBUG = Q.get('debug') === '1' || Q.get('carjacktest') === '1';
// ?cjslow=<k> (debug only): play the jack k times slower so software-GL screenshots can catch each beat.
const SLOW = DEBUG ? Math.max(1, Math.min(20, +Q.get('cjslow') || 1)) : 1;
const PAX_MODELS = ['casual-w', 'trekker', 'blonde-black', 'athletic-black', 'exec-navy'];

export function createCarjack(c, { sim, loaners, onTraffic = () => {} } = {}) {
  const cars = new Map();          // id -> car object drawn by traffic.mjs through loaners.cars
  const scenes = [];               // running jack sequences
  const runners = [];              // fleeing driver / passengers (citizen extras)
  let warmed = false, freezeAt = null;   // freezeAt: debug freeze-frame of a running jack (screenshots on software GL)
  let pending = null, rq = 0, btn = null, btnShown = false, btnHideAt = 0, seat = null, seatLoading = null, honkAC = 0, lastHonk = 0;
  const stats = { requests: 0, granted: 0, denied: 0, jacks: 0, removedLocal: 0, removedMissing: 0, honks: 0, why: {} };
  const self = () => window.__cityCurbCars?.self ?? null;
  const send = o => window.__citySend?.(o);
  const notify = (text, key) => window.__bcNotify?.({ text, key: key || 'carjack', kind: 'hint' });
  const specOf = ty => LOANERS.find(s => s.type === ty) || LOANERS[1];
  const enabled = () => CARJACK_ON && window.__cityCarjack?.enabled === true;

  function ensureSeat() {
    if (!ANIM_ON || seat || seatLoading) return;
    seatLoading = import('./city-seat-scene.mjs').then(({ citySeatScene }) => {
      seat = citySeatScene(c, { groupName: 'Carjack driver' });
      // Load + link its program now (hidden, far below the city) so the first jack never compiles mid-play.
      const dummy = { publicId: 'warm', type: 0, x: 0, z: 0, yaw: 0, spec: { ...specOf(0), color: 0x7a7a7a } };
      const warm = () => { if (!seat.ready) { if (!seat.failed) setTimeout(warm, 500); return; }
        seat.approach(dummy, true); const g = seat.group; g.position.y = -400; g.visible = true; for (const o of g.children) o.visible = true;
        const done = () => { seat.approach(null, false); seat.hideActor(false); g.position.y = .02; warmed = true; };
        // Same target as app.js's boot warm-up (the composer's read buffer), so the programs match the real frame.
        const R = c.R, rt0 = R?.getRenderTarget?.();
        try { if (c.comp?.readBuffer) R.setRenderTarget(c.comp.readBuffer); const p = R?.compileAsync ? R.compileAsync(g, c.C, c.S) : (R?.compile?.(g, c.C), null); R?.setRenderTarget?.(rt0); if (p?.then) p.then(done, done); else done(); } catch { R?.setRenderTarget?.(rt0); done(); } };
      seat.approach(dummy, true); warm();
    }).catch(() => { seatLoading = null; });
  }

  // ---------- server cars
  function carObj(id, ty, col, x, z, yaw) {
    const spec = { ...specOf(ty), color: col };
    return { publicId: id, jack: true, spec, body: spec.body, type: spec.type, col, x, z, yaw, tx: x, tz: z, tyaw: yaw, speed: 0, on: true, brake: true, blink: 0, driver: 0, parked: false, wear: null };
  }
  function upsert(r) {
    let car = cars.get(r.id);
    if (!car) { car = carObj(r.id, r.type, r.col, r.x, r.z, r.yaw); cars.set(r.id, car); loaners()?.addCar(car); removeLocalTraffic(r.x, r.z, r.yaw, 4.5); }
    car.driver = r.driver; car.parked = r.parked; car.tx = r.x; car.tz = r.z; car.tyaw = r.yaw;
    return car;
  }
  function rows(list) {
    if (!Array.isArray(list)) return;
    const seen = new Set();
    for (const raw of list) { const r = K.decodeRow(raw); if (!r) continue; seen.add(r.id); upsert(r); }
    for (const [id, car] of cars) if (!seen.has(id)) { cars.delete(id); loaners()?.dropCar(car); }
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
  addEventListener('keydown', e => {
    if (!CARJACK_ON || e.code !== 'KeyJ' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    if (press()) e.preventDefault();
  });
  const onFoot = () => !!(c.getMode?.() === 'explore' && c.P?.pos && c.P.onGround !== false && Math.abs(c.P.pos.y) < .6 && !c.isTour?.() && !window.__fleetShip?.() && !window.__boat?.active
    && !window.__skate?.active && !loaners()?.active && !window.__estatesIslandLive?.active && !window.__jetThrust && !window.__npcChatOpen && !window.__cityPaused && !window.__cityWanted?.handoff);
  function nearest() {
    if (!enabled() || !onFoot() || pending || scenes.some(s => s.mine && !s.done)) return null;
    const p = c.P.pos, S = sim();
    const t = S ? K.nearestJackable(S.cars, p, car => car.lane?.kind === 'road' && !car.commit && !car.lc) : null;
    let best = t ? { kind: 'traffic', car: t, d: Math.hypot(K.doorPoint(t).x - p.x, K.doorPoint(t).z - p.z) } : null;
    for (const car of cars.values()) {
      if (car.driver || !car.parked) continue;
      const d = Math.hypot(car.x - p.x, car.z - p.z);
      if (d < car.spec.len / 2 + 2 && (!best || d < best.d)) best = { kind: 'parked', car, d };
    }
    return best;
  }
  function press() {
    const n = nearest(); if (!n) return false;
    const sock = window.__cityNet?.ws; if (!sock || sock.readyState !== 1) { notify('Offline · can’t jack right now'); return true; }
    stats.requests++;
    if (n.kind === 'parked') { pending = { id: n.car.publicId, at: performance.now(), rq: ++rq }; send({ t: 'cj', op: 'jack', id: n.car.publicId, rq }); return true; }
    const S = sim(), car = n.car, plan = S.hold(car);
    if (!plan) { notify('Wait till it’s out of the turn'); return true; }
    pending = { car, plan, at: performance.now(), rq: ++rq };
    send({ t: 'cj', op: 'jack', x: +plan.x.toFixed(2), z: +plan.z.toFixed(2), yaw: +plan.yaw.toFixed(2), ty: car.type, col: car.col, v: +car.v.toFixed(2), rq });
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
    stats.jacks++;
    const empty = m.mode === 'empty';
    if (!empty) {
      (window.__npcThreats || []).push({ kind: 'carjack', x: m.x, z: m.z, r: 16, until: performance.now() + 7000 });   // witnesses scatter
      if (mine) notify(m.mode === 'yank' ? 'Dragged the driver out · Wanted' : m.mode === 'fight' ? 'The driver swung at you · knocked out' : 'Carjacked · Wanted', 'carjack');
    }
    scenes.push({ id: m.id, car, mine, mode: m.mode, pa: Math.max(0, Math.min(2, m.pa | 0)), ko: m.ko || null, t0: performance.now(), started: true, seated: false, done: false, from: mine ? c.P.pos.clone() : null, pax: false, runner: false });
    if (ANIM_ON) ensureSeat();
  }
  // nko 'down' for a jacked driver (id 'jd<n>'): the shared stand-in lies at the door; hide our animated driver body.
  function koDown(id) { const s = scenes.find(x => x.ko === id && !x.done); if (s) { s.koShown = true; if (seat && s.seatOwner) seat.hideActor(true); } }

  // ---------- frame
  function stepScene(s, now) {
    if (freezeAt != null) s.t0 = now - freezeAt * 1000 * SLOW;
    const t = (now - s.t0) / 1000 / SLOW, car = s.car, L = loaners();
    const anim = ANIM_ON && s.mode !== 'empty' && car.type < 6;
    // passengers bail out on the far side and run
    if (ANIM_ON && !s.pax && t >= K.JACK_ANIM.passengerDelay) { s.pax = true; for (let k = 0; k < s.pa; k++) spawnRunner(K.passengerPoint(car, k), car.yaw - Math.PI / 2 + (k ? .5 : -.3), PAX_MODELS[(hashId(s.id) + k) % PAX_MODELS.length]); }
    if (anim && seat?.ready && !seat.failed && (!seat.busy || seat.busy === s)) {
      seat.busy = s; s.seatOwner = true;
      if (s.mine) {
        if (!s.begun) { s.begun = seat.begin(car, 1); if (!s.begun) { s.seatOwner = false; seat.busy = null; } }
        if (s.begun) { const done = seat.step(1 / SLOW, freezeAt); if (s.koShown) seat.hideActor(true); if (done) finishSeat(s, L); return; }
      } else {
        const tt = Math.min(K.JACK_ANIM.seat, t);
        seat.observe(car, tt, 1, s.t0); if (s.koShown) seat.hideActor(true);
        if (t >= K.JACK_ANIM.seat) finishSeat(s, L);
        return;
      }
    }
    // no animation (?caranim=0, bus / truck cabins, model still loading): a short beat, then the swap
    if (t >= (anim ? K.JACK_ANIM.seat : .45)) finishSeat(s, L);
  }
  function finishSeat(s, L) {
    if (s.done) return;
    s.done = true;
    if (seat && seat.busy === s) { seat.reset(); seat.busy = null; }
    const car = s.car;
    if (ANIM_ON && s.mode === 'flee') {
      const w = car.spec.width / 2 + 1.55, lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw);
      spawnRunner({ x: car.x + lx * w, z: car.z + lz * w }, Math.atan2(lx, lz) + .45, 'casual-m-b');
    }
    if (s.mine) {
      if (car.driver === self() && cars.has(car.publicId)) { L?.takeJacked(car); c.avatar.visible = false; }
      else if (s.from) { c.P.pos.copy(s.from); c.avatar.visible = !c.P.fp; }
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
    if (!enabled()) { if (btnShown) { btnShown = false; mountButton().hidden = true; } if (pending) cancelPending(); return; }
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
    for (let i = scenes.length - 1; i >= 0; i--) { const s = scenes[i]; if (!s.done) stepScene(s, now); if (s.done && now - s.t0 > (K.JACK_ANIM.seat + 2) * 1000 * SLOW) scenes.splice(i, 1); }
    stepRunners(now);
    honks(now);
    const show = !!nearest();
    if (show) btnHideAt = now + 400;
    const want = show || (btnShown && now < btnHideAt);
    if (want !== btnShown) { btnShown = want; mountButton().hidden = !want; }
    if (show && ANIM_ON) ensureSeat();
  }
  function welcome(list) { rows(list); }
  function close() { cancelPending(); for (const car of cars.values()) loaners()?.dropCar(car); cars.clear(); }

  const api = {
    on: CARJACK_ON, anim: ANIM_ON, frame, event, rows, welcome, close, koDown, cars,
    // traffic sees jacked / abandoned cars as obstacles (brake behind, honk) except the one I am driving
    units: () => { const out = [], mine = loaners()?.activeCar; for (const car of cars.values()) if (car !== mine) out.push({ x: car.x, z: car.z, len: car.spec.len, jack: true }); return out; },
    get buttonShown() { return btnShown; },
    state: () => ({ on: CARJACK_ON, anim: ANIM_ON, enabled: enabled(), pending: pending ? { granted: pending.granted || null, at: pending.at } : null, cars: [...cars.values()].map(q => ({ id: q.publicId, driver: q.driver, parked: q.parked, x: +q.x.toFixed(2), z: +q.z.toFixed(2), yaw: +q.yaw.toFixed(2), type: q.type })), scenes: scenes.map(s => ({ id: s.id, mine: s.mine, mode: s.mode, done: s.done, ko: s.ko })), runners: runners.length, button: btnShown, seat: seat ? { ready: seat.ready, failed: seat.failed, warmed } : null, stats: { ...stats, why: { ...stats.why } } }),
  };
  if (DEBUG) {
    api.nearest = () => { const n = nearest(); return n ? { kind: n.kind, d: +n.d.toFixed(2), v: +(n.car.v ?? 0).toFixed(2), type: n.car.type, id: n.car.publicId || n.car.i } : null; };
    api.jackNearest = press;
    api.freeze = t => { freezeAt = Number.isFinite(t) ? t : null; };
  }
  if (window.__cityCarjack?.rows) rows(window.__cityCarjack.rows);
  // Load + warm the jack animation's driver body a few seconds after the City is up (no program links mid-jack).
  if (CARJACK_ON && ANIM_ON) setTimeout(ensureSeat, 3000);
  void onTraffic;
  return api;
}
