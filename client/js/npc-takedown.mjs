// NPC takedowns in the City (Derrik, Dec 28, 2026): every City NPC (crowd citizens, event crews, airport travellers,
// talkable residents) can be punched, struck, shot with the INFAMOUS loaners or hit by the car you drive. Nobody
// dies: they stagger, fall, an ambulance (or paramedics) picks them up and they are SENT TO HOSPITAL, then walk back
// out of BURN CITY MEDICAL later. Key story NPCs (named / talkable) are knocked out and get back up in place.
// Server authority (server/city-npc-takedown.js) decides which NPC is down so everyone in the room sees the same
// person go down and get picked up; offline / no server = local only. Rules: npc-takedown-core.mjs.
// Draws through the citizens module (a.ko / a.koHit, see citizens.mjs): no new programs, no lights.
// Kill switch: ?npctakedown=0. Debug (?debug=1): window.__npcTakedown.{state(), targets(), hitNearest(w)}.
import * as THREE from 'three';
import * as K from './npc-takedown-core.mjs';
import { makeInfamousCombat } from './infamous-combat.mjs';
import { activeNpcChatAgent } from './npc-chat.mjs';
import { getSharedPsychStore, recordPlayerAction } from './npc-psychology-core.mjs';
import { cityNpcNavigation } from './npc-life.mjs';

const Q = new URLSearchParams(location.search);
export const NPC_TAKEDOWN_ON = Q.get('npctakedown') !== '0' && Q.get('citizens') !== '0';
const DEBUG = Q.get('debug') === '1';
const ASSAULT_R = 18, ASSAULT_MS = 8000, AMBULANCE_RANGE = 260, LABEL_RANGE = 70;

export function makeNpcTakedown({ world = () => window.__city, send = o => window.__citySend?.(o), self = () => null, wanted = () => window.__cityWanted } = {}) {
  const recs = new Map();          // id -> {id, a, standIn, at, quick, x, z, run, label, phase}
  const local = new Map();         // local extra id ('e12') -> agent
  const threats = []; window.__npcThreats = threats;
  const combat = makeInfamousCombat();
  const v3 = new THREE.Vector3(), fwd = new THREE.Vector3();
  let server = false, seq = 0, lastAttack = -Infinity, btn = null, btnShown = false, btnHideAt = 0, carPrev = null, labels = null;
  const hp = new Map();            // local-only health (offline)
  const carHitAt = new WeakMap();
  const stats = { hits: 0, downs: 0, sent: 0, ambulances: 0 };
  const CC = () => window.__cityCitizens;

  // ---------- who can be hit
  const crowdId = a => a.named?.id || a.beach?.id || ((a.src && a.src === window.__cityLife?.shopperMesh ? 'shopper-' : 'resident-') + a.i);
  const idOf = a => a.extra ? (a.koLocal || (local.set(a.koLocal = 'e' + (++seq), a), a.koLocal)) : crowdId(a);
  const kindOf = a => a.extra ? 'x' : a.named || a.beach ? 'n' : 'c';
  // Server-owned shared residents (their route is a server row) and whoever you are chatting with are left alone.
  const exempt = a => !!(a.sharedSocialId || a.authorityBound || a.sharedResidentMissing || a === activeNpcChatAgent());
  const eligible = a => !a.ko && !a.hidden && !a.koStandIn && !exempt(a) && Number.isFinite(a.x);
  function* people() { const cc = CC(); if (!cc?.ready) return; if (cc.agents) yield* cc.agents; if (cc.extras) yield* cc.extras; }
  function resolve(id) {
    const me = String(self() ?? 'local');
    if (id.startsWith('x' + me + '.')) return local.get(id.slice(me.length + 2)) || null;
    if (id[0] === 'x') return null;
    for (const a of CC()?.agents || []) if (!a.extra && crowdId(a) === id) return a;
    return null;
  }

  // ---------- can the player attack right now (on foot in the City, not in a sheet / boat / ship / tour)
  const onFoot = w => !!(w && w.getMode?.() === 'explore' && w.P?.pos && !w.isTour?.() && !window.__fleetShip?.() && !window.__boat?.active && !window.__skate?.active
    && !window.__traffic?.loaners?.active && !window.__estatesIslandLive?.active && !window.__jetThrust && !window.__npcChatOpen && !window.__cityPaused);
  const facing = w => (w.avatar?.rotation?.y ?? 0) + Math.PI;
  const wantedLocal = () => !!wanted()?.active;
  const nearTarget = (w, reach = K.REACH.fist + .9) => onFoot(w) ? K.meleeTarget(w.P.pos, facing(w), people(), { reach, cone: Math.PI, eligible }) : null;

  // ---------- attacks
  // weapon: 'fist' | 'baton' (melee) | 'pulse' | 'lancer' (shots, INFAMOUS loaners). Returns true when an NPC was hit.
  function attack(weapon = 'fist', { ads = false } = {}) {
    if (!NPC_TAKEDOWN_ON) return false;
    const w = world(); if (!onFoot(w)) return false;
    const now = performance.now(), P = w.P.pos;
    let target = null;
    if (weapon === 'fist' || weapon === 'baton') {
      if (now - lastAttack < 380) return false;
      target = K.meleeTarget(P, facing(w), people(), { reach: K.REACH[weapon], cone: 1.75, eligible });
      if (target && w.avatar) w.avatar.rotation.y = Math.atan2(target.x - P.x, target.z - P.z) - Math.PI;   // turn into the punch
      if (!wantedLocal()) { lastAttack = now; combat.melee(now, !!target); }
    } else {
      const C = w.C; C.getWorldDirection(fwd);
      const range = K.REACH[weapon];
      if (ads) target = K.rayTarget(C.position, fwd, people(), { range, eligible })?.person || null;
      else {   // hip fire: auto-aim at the nearest person in a narrow cone where the camera looks (like rival lock-on)
        const yaw = Math.atan2(fwd.x, fwd.z); let best = null, bs = Infinity;
        for (const a of people()) { if (!eligible(a)) continue; const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz); if (d > range || d < .3) continue;
          const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw))); if (off > .3) continue; const s = d * (1 + off * 3); if (s < bs) { bs = s; best = a; } }
        target = best;
      }
    }
    if (!target) return false;
    hit(target, weapon, 0, P);
    return true;
  }
  function hit(a, weapon, speed, from) {
    const now = performance.now(), id = idOf(a), k = kindOf(a);
    a.koHit = now; stats.hits++;
    threats.push({ kind: 'assault', x: a.x, z: a.z, r: ASSAULT_R, until: now + ASSAULT_MS });
    if (server) { send({ t: 'nko', id, k, x: Math.round(a.x * 10) / 10, z: Math.round(a.z * 10) / 10, w: weapon, ...(weapon === 'car' ? { s: Math.round(speed * 10) / 10 } : {}), ...(K.validModel(a.model) ? { m: a.model } : {}) }); return; }
    // Offline: this client is the authority.
    const rec = K.applyHit(hp.get(id), K.damageFor(weapon, speed), Date.now());
    if (rec.hp > 0) { hp.set(id, rec); return; }
    hp.delete(id);
    down(k === 'x' ? 'x' + String(self() ?? 'local') + '.' + id : id, { x: a.x, z: a.z, yaw: K.fallYaw(a, from), q: k === 'n' ? 1 : 0, m: a.model, by: self() }, 0);
  }

  // ---------- knock-down timeline
  function down(id, d, age = 0) {
    if (recs.has(id) || !Number.isFinite(d.x) || !Number.isFinite(d.z)) return;
    const now = performance.now(), w = world(), cc = CC();
    let a = resolve(id), standIn = null;
    if (!a || a.ko) {   // not simulated here (another player's event crew, or a crowd we do not have): a body stand-in
      if (!cc?.addExtra) return;
      standIn = cc.addExtra({ model: K.validModel(d.m) ? d.m : 'casual-w', x: d.x, z: d.z, yaw: d.yaw }) || cc.addExtra({ model: 'casual-w', x: d.x, z: d.z, yaw: d.yaw });
      if (!standIn) return; standIn.koStandIn = true; a = standIn;
    }
    a.ko = { at: now - age, quick: !!d.q, x: d.x, z: d.z, y: standIn ? 0 : (a.y || 0), yaw: d.yaw, lift: 0, gone: false };
    if (a.navigation) try { cityNpcNavigation().cancel(a.navigation); } catch {}
    const rec = { id, a, standIn, at: now - age, quick: !!d.q, x: d.x, z: d.z, run: null, label: null, phase: 'down', by: d.by };
    recs.set(id, rec); stats.downs++;
    threats.push({ kind: 'assault', x: d.x, z: d.z, r: ASSAULT_R, until: now + ASSAULT_MS });
    const cam = w?.C?.position;
    if (!rec.quick && age < K.KO.pickupMs - 5000 && cam && Math.hypot(cam.x - d.x, cam.z - d.z) < AMBULANCE_RANGE) {
      rec.run = window.__cityEvents?.ambulanceRun?.(d.x, d.z) || null; if (rec.run) stats.ambulances++;
    }
    if (d.by != null && d.by === self()) notify(rec.quick ? 'Knocked them out · they’ll be back on their feet' : 'Knocked out · ambulance on the way to take them to hospital', 'nko:down');
    if (d.by != null && d.by === self()) {
      const place = w?.P?.district || a.place || a.lifeTarget?.id || 'plaza';
      const npcName = a.mind?.profile?.name || '';
      try {
        recordPlayerAction(getSharedPsychStore(), { npcId: id, npcName, kind: 'takedown', label: 'knocked me out', costLabel: rec.quick ? 'floored me' : 'sent me to the clinic', place, now: Date.now() });
        (window.__npcPsychIncidents = window.__npcPsychIncidents || []).push({ id: 'ko:' + id + ':' + Math.floor(Date.now() / 15000), type: 'crime', label: 'a scuffle near ' + place, x: d.x, z: d.z, place, at: Date.now() });
        window.__cityGhost?.noteNotableAction?.({ kind: 'takedown', place, summary: 'a scuffle near ' + place, at: Date.now() });
      } catch { /* optional psychology hook */ }
    }
  }
  function release(rec) {
    const a = rec.a;
    rec.run?.finish?.();
    if (rec.standIn) { rec.standIn.remove?.(); rec.standIn = null; }
    else if (a.ko) {
      const ems = window.__cityLife?.ems?.door;
      // Back from hospital: crowd people with a daily life walk out of BURN CITY MEDICAL and pick up their routine.
      if (!rec.quick && !a.extra && a.mind && ems) {
        const j = (rec.id.length * 37 % 9) / 9 * Math.PI * 2;
        a.x = ems.x + Math.cos(j) * 1.6; a.z = ems.z + Math.sin(j) * 1.6; a.n = { x: a.x, z: a.z, yaw: 0 };
        a.lifeTarget = null; a.lifeAnchor = null; a.lifeStage = ''; a.lifeThink = 0; a.arrived = false;
        backLabel(a.x, a.z);
      }
      delete a.ko; a.hidden = false;   // crowd copies of the capsule sim re-read their own visibility next frame
    }
    if (rec.label) rec.label.remove();
    recs.delete(rec.id);
  }
  function stepRecs(now) {
    for (const rec of recs.values()) {
      const ph = K.koPhase(now - rec.at, rec.quick), k = rec.a.ko;
      if (!k) { release(rec); continue; }
      if (ph.phase === 'pickup') {
        if (rec.phase !== 'pickup') { rec.phase = 'pickup'; }
        const amb = rec.run?.arrived ? rec.run.at() : null;
        k.lift = .72 * Math.min(1, ph.load * 2.2);           // onto the stretcher
        if (amb) { const t = Math.max(0, ph.load * 1.4 - .4); k.x = rec.x + (amb.x - rec.x) * Math.min(1, t); k.z = rec.z + (amb.z - rec.z) * Math.min(1, t); }
      } else if (ph.phase === 'hospital' || ph.phase === 'back' && !rec.quick && !k.gone) {
        if (!k.gone) { k.gone = true; rec.phase = 'hospital'; rec.goneAt = now; stats.sent++; rec.run?.finish?.(); rec.run = null;
          if (rec.standIn) { rec.standIn.remove?.(); rec.standIn = null; rec.a.koStandInGone = true; }
          if (rec.by != null && rec.by === self()) notify('Sent to hospital', 'nko:sent'); }
      }
      if (ph.phase === 'back' && (rec.quick || k.gone)) release(rec);
    }
  }

  // ---------- labels ("Knocked out" / "Sent to hospital" / "Back from hospital"), DOM only
  const backs = [];
  function backLabel(x, z) { backs.push({ x, z, at: performance.now() }); }
  function ensureCss() {
    if (labels) return; labels = true;
    const st = document.createElement('style'); st.id = 'npcKoCss';
    st.textContent = '.npcKoTag{position:fixed;left:0;top:0;pointer-events:none;z-index:4;font:800 11px system-ui;letter-spacing:.04em;color:#fff;white-space:nowrap;'
      + 'padding:2px 7px;border-radius:9px;background:#1b1214d9;border:1px solid #ff7a7a99;text-shadow:0 1px 2px #000;transform:translate(-50%,-100%);transition:opacity .4s}'
      + '.npcKoTag.hosp{border-color:#ff4a4a;color:#ffe9e9}.npcKoTag.hosp::before{content:"✚ ";color:#ff4a4a}.npcKoTag.back{border-color:#7adf9a99;color:#dcffe6}'
      + '#npcKoBtn{position:fixed;z-index:6;box-sizing:border-box;right:calc(env(safe-area-inset-right,0px) + 22px);bottom:calc(env(safe-area-inset-bottom,0px) + 184px);'
      + 'width:58px;height:58px;padding:2px;border-radius:50%;border:2px solid #ff9c57;background:#542513e6;color:#fff0dc;font:800 .74rem system-ui;letter-spacing:.02em;'
      + 'touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;box-shadow:0 6px 18px #0006;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.05}'
      + '#npcKoBtn[hidden]{display:none}#npcKoBtn:active{background:#ffb46d;color:#2b1407}#npcKoBtn.swing{animation:npcKoSwing .18s ease-out}#npcKoBtn kbd{font:700 9px system-ui;opacity:.7}'
      + '@keyframes npcKoSwing{0%{transform:scale(.88)}100%{transform:scale(1)}}'
      + 'body:not(.touch) #npcKoBtn{bottom:calc(env(safe-area-inset-bottom,0px) + 196px)}body.touch #npcKoBtn kbd{display:none}'
      + '@media (pointer:coarse) and (orientation:landscape) and (max-height:520px){#npcKoBtn{bottom:calc(env(safe-area-inset-bottom,0px) + 104px);right:calc(env(safe-area-inset-right,0px) + 104px)}'
      + 'html:has(#tSkate) #npcKoBtn{right:calc(env(safe-area-inset-right,0px) + 176px)}}';
    document.head.append(st);
  }
  const tagPool = [];
  function paintLabels(now) {
    const w = world(), C = w?.C; let used = 0;
    if (C && (recs.size || backs.length)) {
      ensureCss();
      const W = innerWidth, H = innerHeight, cam = C.position;
      const put = (x, y, z, text, cls, alpha = 1) => {
        if (used >= 6 || Math.hypot(cam.x - x, cam.z - z) > LABEL_RANGE) return;
        v3.set(x, y, z).project(C); if (v3.z >= 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) return;
        let el = tagPool[used]; if (!el) { el = document.createElement('div'); el.className = 'npcKoTag'; document.body.append(el); tagPool[used] = el; }
        used++; el.hidden = false; if (el.textContent !== text) el.textContent = text; el.className = 'npcKoTag ' + cls; el.style.opacity = String(alpha);
        el.style.transform = `translate(${(v3.x + 1) / 2 * W}px,${(1 - v3.y) / 2 * H}px) translate(-50%,-100%)`;
      };
      for (const rec of recs.values()) {
        const k = rec.a.ko, age = now - rec.at;
        if (!k) continue;
        if (!k.gone) put(k.x, (k.y || 0) + .9 + (k.lift || 0), k.z, rec.phase === 'pickup' ? 'Sent to hospital' : 'Knocked out', rec.phase === 'pickup' ? 'hosp' : '');
        else if (now - rec.goneAt < 3200) put(rec.x, 1.4 + (now - rec.goneAt) / 1600, rec.z, 'Sent to hospital', 'hosp', 1 - (now - rec.goneAt) / 3200);
        void age;
      }
      for (let i = backs.length - 1; i >= 0; i--) { const b = backs[i], t = now - b.at; if (t > 4000) { backs.splice(i, 1); continue; } put(b.x, 2.2 + t / 2500, b.z, 'Back from hospital', 'back', 1 - t / 4000); }
    }
    for (let i = used; i < tagPool.length; i++) if (!tagPool[i].hidden) tagPool[i].hidden = true;
  }
  function notify(text, key) { window.__bcNotify?.({ text, key, kind: 'hint' }); }

  // ---------- the Punch button (touch: the INFAMOUS Attack slot above Run, only while someone is in reach) + F key
  function mountButton() {
    if (btn) return btn; ensureCss();
    btn = document.createElement('button'); btn.id = 'npcKoBtn'; btn.type = 'button'; btn.hidden = true;
    btn.setAttribute('aria-label', 'Punch'); btn.title = 'Punch (F). Knocked-out people are sent to hospital.';
    btn.innerHTML = 'Punch<kbd>F</kbd>';
    const go = () => { if (attack('fist')) { btn.classList.remove('swing'); void btn.offsetWidth; btn.classList.add('swing'); } };
    btn.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); go(); });
    btn.addEventListener('click', e => { if (e.detail > 0 || e.pointerType) return; go(); });
    btn.addEventListener('contextmenu', e => e.preventDefault());
    document.body.append(btn); return btn;
  }
  addEventListener('keydown', e => {
    if (!NPC_TAKEDOWN_ON || e.code !== 'KeyF' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    if (wantedLocal()) return;                                 // INFAMOUS has its own Attack button
    const fb = document.getElementById('fBar'); if (fb && fb.offsetParent) return;   // fishing owns F at the water
    if (attack('fist')) e.preventDefault();
  });
  function paintButton(w, now) {
    const show = NPC_TAKEDOWN_ON && !wantedLocal() && onFoot(w) && !!nearTarget(w, btnShown ? K.REACH.fist + 2.6 : K.REACH.fist + 1.4);
    if (show) btnHideAt = now + 600;
    const want = show || btnShown && now < btnHideAt;
    if (want === btnShown) return; btnShown = want;
    mountButton().hidden = !want;
  }

  // ---------- vehicle impacts (the curb car you drive)
  function stepCar(w, dt) {
    const L = window.__traffic?.loaners, P = w?.P?.pos;
    if (!L?.active || !P || dt <= 0) { carPrev = null; return; }
    const cur = { x: P.x, z: P.z };
    if (carPrev) {
      const speed = Math.hypot(cur.x - carPrev.x, cur.z - carPrev.z) / dt, now = performance.now();
      if (speed >= K.CAR_MIN_SPEED && speed < 80) for (const a of K.carHits(carPrev, cur, people(), { eligible })) {
        if (now - (carHitAt.get(a) || -Infinity) < 1500) continue; carHitAt.set(a, now); hit(a, 'car', speed, carPrev);
      }
    }
    carPrev = cur;
  }

  // ---------- frame
  let lastT = performance.now();
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now(), dt = Math.min(.25, (now - lastT) / 1000); lastT = now;
    if (!NPC_TAKEDOWN_ON || document.hidden) return;
    for (let i = threats.length - 1; i >= 0; i--) if (threats[i].until <= now) threats.splice(i, 1);
    if (threats.length > 12) threats.splice(0, threats.length - 12);
    const w = world(); if (!w) return;
    stepCar(w, dt);
    stepRecs(now);
    paintLabels(now);
    paintButton(w, now);
  }
  if (NPC_TAKEDOWN_ON) requestAnimationFrame(frame);

  const api = {
    on: NPC_TAKEDOWN_ON,
    attack,
    near: () => !!nearTarget(world()),
    poseBody() { const w = world(); if (w && !wantedLocal()) combat.poseBody(w); },
    // carjack fight-back (carjack.mjs): play my punch pose without hitting anyone (the server owns the knock-out)
    melee(hit = true) { combat.melee(performance.now(), !!hit); },
    // presence channel (city.js)
    welcome(list) {
      server = Array.isArray(list);
      if (!server) return;
      for (const r of list) if (Array.isArray(r) && K.validId(r[0])) down(r[0], { x: +r[1], z: +r[2], yaw: +r[3] || 0, q: r[5], m: r[6] }, Math.max(0, +r[4] || 0));
    },
    close() { server = false; },
    event(m) {
      if (!NPC_TAKEDOWN_ON || !m || !K.validId(m.id)) return;
      if (m.op === 'hit') { const a = resolve(m.id); if (a && m.by !== self()) a.koHit = performance.now(); if (Number.isFinite(m.x)) threats.push({ kind: 'assault', x: m.x, z: m.z, r: ASSAULT_R, until: performance.now() + ASSAULT_MS }); }
      else if (m.op === 'down') { down(m.id, { x: +m.x, z: +m.z, yaw: +m.yaw || 0, q: m.q, m: m.m, by: m.by }, 0); if (/^jd\d/.test(m.id)) window.__carjack?.koDown(m.id); }   // a carjacked driver (carjack.mjs)
      else if (m.op === 'up') { const rec = recs.get(m.id); if (rec) release(rec); }
      else if (m.op === 'busy') notify('BURN CITY MEDICAL is full · ease up for a minute', 'nko:busy');
    },
    state: () => ({ on: NPC_TAKEDOWN_ON, server, stats: { ...stats }, down: [...recs.values()].map(r => ({ id: r.id, phase: r.phase, quick: r.quick, x: r.x, z: r.z, ambulance: !!r.run, arrived: !!r.run?.arrived, gone: !!r.a.ko?.gone })), button: btnShown }),
  };
  if (DEBUG) {
    api.targets = () => [...people()].filter(eligible).map(a => ({ id: idOf(a), k: kindOf(a), x: a.x, z: a.z, model: a.model }));
    api.hitNearest = (weapon = 'fist') => { const w = world(), P = w?.P?.pos; if (!P) return null; let best = null, bd = Infinity; for (const a of people()) { if (!eligible(a)) continue; const d = Math.hypot(a.x - P.x, a.z - P.z); if (d < bd) { bd = d; best = a; } } if (!best) return null; hit(best, weapon, weapon === 'car' ? 12 : 0, P); return { id: idOf(best), k: kindOf(best), d: bd }; };
    api.recs = recs;
  }
  return api;
}
