// Station Log + conversation-driven world events (client). The server (server/npc-events.mjs) decides and rate-limits
// events; this module only accepts payloads that pass validateEvent (station-events-core.mjs), keeps the compact
// Station Log (localStorage bc_station_log), pins the event's waypoint on the space HUD, and plays the event out in
// Space War through its narrow `war.ev` hooks (space-combat.mjs). Rewards: whitelisted, once per event id, ≤3/day.
// Kill switch ?npcevents=0 (also tells the server not to issue). Test hooks with ?stationtest=1 / ?debug=1: window.__stationEvents.
import { addEvent, createJournal, expire, complete, bountyKill, pinned, validateEvent, kindLabel, EVENTS } from './station-events-core.mjs';

const Q = new URLSearchParams(location.search);
const OFF = Q.get('npcevents') === '0';
const TEST = Q.get('stationtest') === '1' || Q.get('debug') === '1';
const KEY = 'bc_station_log';
const SPACE_Y = 60000;   // SPACE_ORIGIN.y (space-roam-core.mjs); x/z are 0

const CSS = `#bcStLogBtn .ic{width:20px;height:20px;display:inline-block;vertical-align:-5px}
#bcStLogBtn{pointer-events:auto;position:relative;min-width:44px;min-height:44px;padding:0 10px;border-radius:10px;border:1px solid #ffd24a;background:#1c1606e6;color:#fff6d8;font:700 13px system-ui;cursor:pointer;touch-action:manipulation;white-space:nowrap}
#bcStLogBtn b{position:absolute;right:-5px;top:-5px;min-width:16px;height:16px;border-radius:8px;background:#ffd24a;color:#1a0d00;font:800 10px/16px system-ui;text-align:center;padding:0 3px}
#bcStLogBtn b:empty{display:none}
#bcSpaceHud .bot #bcStLogBtn{min-height:44px;padding:0 10px;border-color:#ffd24a;background:#1c1606e6;color:#fff6d8;font:700 13px system-ui}
body.bc-sw-fight #bcStLogBtn{display:none!important}
@media (max-width:360px){#bcSpaceHud .bot #bcStLogBtn .lbl{display:none}}
#bcStLog{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 10px);z-index:71;width:min(420px,calc(100vw - 16px));max-height:min(62vh,420px);display:flex;flex-direction:column;background:rgba(14,12,6,.95);border:1px solid #ffd24a88;border-radius:14px;box-shadow:0 8px 30px #000a;color:#fff;font:13px/1.35 system-ui,sans-serif;overscroll-behavior:contain;touch-action:manipulation}
#bcStLog[hidden]{display:none}
body.bc-stlog #bcSpaceHud .pilot,body.bc-stlog #bcSpaceHud .bot,body.bc-stlog #bcSw .wpn,body.bc-stlog #bcSw .tac,body.bc-stlog #bcSw .chip,body.bc-stlog #bcBst .stick,body.bc-stlog #bcBstChip,body.bc-stlog #bcSpPrompt,body.bc-stlog #bcIssEnter,body.bc-stlog #bcOrbital .of-controls{visibility:hidden!important}
#bcStLog header{display:flex;align-items:center;gap:8px;padding:8px 8px 6px 12px;border-bottom:1px solid #ffffff1a}
#bcStLog header b{flex:1;font-size:14px;color:#ffe9a8}
#bcStLog header button{width:34px;height:34px;border-radius:9px;border:1px solid #ffffff2a;background:#ffffff10;color:#fff;font-size:16px;cursor:pointer}
#bcStLog .list{overflow-y:auto;padding:8px;display:grid;gap:6px;-webkit-overflow-scrolling:touch}
#bcStLog .e{padding:7px 9px;border-radius:10px;background:#ffffff0d;border:1px solid #ffffff1a}
#bcStLog .e.open{border-color:#ffd24a66}#bcStLog .e.pin{box-shadow:inset 3px 0 #ffd24a}
#bcStLog .e .h{display:flex;gap:6px;align-items:baseline}
#bcStLog .e .k{flex:none;font:800 10px/16px system-ui;padding:0 6px;border-radius:6px;background:#ffd24a;color:#1a0d00}
#bcStLog .e.done .k,#bcStLog .e.expired .k,#bcStLog .e.refused .k{background:#ffffff40;color:#fff}
#bcStLog .e .t{flex:1;min-width:0;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcStLog .e .s{flex:none;font-size:11px;color:#ffffffa0}
#bcStLog .e q{display:block;color:#ffe2b8;font-size:12px;margin:3px 0;quotes:'“' '”'}
#bcStLog .e small{display:block;color:#ffffffb0;font-size:12px}
#bcStLog .e .a{display:flex;gap:6px;margin-top:5px;flex-wrap:wrap}
#bcStLog .e .a button{min-height:36px;padding:0 12px;border-radius:9px;border:1px solid #ffd24a;background:#2a2108;color:#fff6d8;font:700 12px system-ui;cursor:pointer}
#bcStLog .empty{color:#ffffff90;text-align:center;padding:14px 8px;font-size:12px}
#bcStLog .msg{min-height:14px;padding:0 12px 8px;color:#ffd88a;font-size:12px}
#bcStMark{position:fixed;left:0;top:0;z-index:44;pointer-events:none;display:flex;align-items:center;gap:4px;font:700 12px system-ui;color:#fff1c2;text-shadow:0 1px 2px #000;will-change:transform}
#bcStMark[hidden]{display:none}
#bcStMark i{display:block;width:14px;height:14px;border:2px solid #ffd24a;transform:rotate(45deg);box-sizing:border-box;box-shadow:0 0 10px #ffd24a}
#bcStMark.off i{width:0;height:0;border:8px solid transparent;border-left:14px solid #ffd24a;box-shadow:none;transform:rotate(var(--a,0rad));transform-origin:30% 50%}
#bcStMark span{background:#1c1606c8;border-radius:5px;padding:1px 6px;white-space:nowrap}
#bcStMark.flip{flex-direction:row-reverse}
`;

const load = () => { try { return createJournal(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return createJournal(null); } };
const fmtRange = m => m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
const ago = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : Math.round(m / 60) + ' h'; };

export function startStationEvents() {
  if (OFF || window.__stationEventsStarted) return null;
  window.__stationEventsStarted = true;
  let j = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(j)); } catch {} };
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const toast = (text, key) => { try { (window.__bcNotify || window.__bcToast)?.({ text, key: 'stev:' + key, kind: 'hint' }); } catch {} };

  // ---- the log button (one element; moved between the space HUD row and the station's top-right row)
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'bcStLogBtn'; btn.setAttribute('aria-label', 'Station Log');
  btn.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M6 3v18M4 7h4M4 12h4M4 17h4M10 8h6M10 11.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span class="lbl"> Log</span><b></b>';   // inline SVG (the 📓 emoji drew an empty box on some phones) btn.hidden = true;
  for (const ev of ['pointerdown', 'pointerup', 'touchstart']) btn.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  btn.addEventListener('click', e => { e.stopPropagation(); sheet.hidden ? openLog() : closeLog(); });
  const badge = btn.querySelector('b');

  // ---- log sheet
  const sheet = document.createElement('div'); sheet.id = 'bcStLog'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Station Log');
  sheet.innerHTML = '<header><b>Station Log · leads</b><button type="button" class="x" aria-label="Close log">✕</button></header><div class="list"></div><div class="msg" role="status"></div>';
  document.body.append(sheet);
  for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'wheel', 'click', 'keydown', 'keyup']) sheet.addEventListener(ev, e => e.stopPropagation(), { passive: ev !== 'keydown' });
  sheet.querySelector('.x').addEventListener('click', () => closeLog());
  addEventListener('keydown', e => { if (!sheet.hidden && e.key === 'Escape') closeLog(); });
  const list = sheet.querySelector('.list'), msg = sheet.querySelector('.msg');
  const war = () => window.__citySpace?.war?.ev || null;
  const stage = () => window.__citySpace?.stage || null;
  const docked = () => ['bst-docked', 'bst-inside', 'bst-enter', 'docked', 'iss-inside'].includes(stage());
  function openLog() {
    try { window.__npcChat?.close?.(); } catch {}
    document.querySelector('#npcChat:not([hidden]) .npcc-x')?.click();
    releaseHeld(); render(); sheet.hidden = false; window.__stationLogOpen = true; document.body.classList.add('bc-stlog');
  }
  function closeLog() { sheet.hidden = true; window.__stationLogOpen = false; msg.textContent = ''; document.body.classList.remove('bc-stlog'); }
  // opening a sheet must never leave a held flight/walk control stuck down
  function releaseHeld() {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyX', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']) dispatchEvent(new KeyboardEvent('keyup', { code }));
    window.__flightRelease?.();
  }
  const STATUS = { open: 'open', done: 'done', expired: 'expired', refused: 'refused' };
  function render() {
    ({ journal: j } = expire(j)); save();
    const rows = [...j.entries].reverse();
    list.replaceChildren();
    if (!rows.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'No leads yet. Talk to the Burn Station crew: rumours, contracts and favours land here.'; list.append(p); return; }
    const now = Date.now();
    for (const e of rows) {
      const d = document.createElement('div'); d.className = `e ${e.status}${j.pinned === e.id ? ' pin' : ''}`; d.dataset.id = e.id;
      const h = document.createElement('div'); h.className = 'h';
      const k = document.createElement('span'); k.className = 'k'; k.textContent = kindLabel(e.kind);
      const t = document.createElement('span'); t.className = 't'; t.textContent = e.title;
      const s = document.createElement('span'); s.className = 's'; s.textContent = e.status === 'open' ? `${ago(e.expires - now)} left` : STATUS[e.status] + (e.paid ? ` · +${e.paid} cr` : '');
      h.append(k, t, s);
      const q = document.createElement('q'); q.textContent = e.quote; const who = document.createElement('small'); who.textContent = `${e.npcName} · ${ago(now - e.at)} ago`;
      const det = document.createElement('small'); det.textContent = e.detail + (e.kind === 'bounty' && e.status === 'open' ? ` · ${e.progress}/${e.params.kills}` : '');
      d.append(h, q, who, det);
      if (e.status === 'open') {
        const a = document.createElement('div'); a.className = 'a';
        const b = (label, fn) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = label; x.addEventListener('click', ev => { ev.stopPropagation(); fn(); }); a.append(x); };
        if (e.params?.point) b(j.pinned === e.id ? 'Pinned ✓' : 'Pin on map', () => { j.pinned = e.id; save(); render(); });
        if (e.kind === 'repair') b('Use voucher', () => useRepair(e));
        if (e.kind === 'veteran') b(`Hire ${e.params.name} · ${e.reward.price} cr`, () => hire(e));
        if (a.children.length) d.append(a);
      }
      list.append(d);
    }
  }
  function finish(e, why) {
    const r = complete(j, e.id); j = r.journal; save();
    if (r.ok) { if (r.credits) war()?.award(r.credits, why); toast(`⚡ ${e.title} · done${r.credits ? ` · +${r.credits} cr` : ''}${r.reason === 'daily-limit' ? ' (daily reward limit reached)' : ''}`, 'done:' + e.id); }
    refresh(); if (!sheet.hidden) render();
    return r;
  }
  function useRepair(e) {
    const w = war(); if (!w) { msg.textContent = 'Board your ship in space first.'; return; }
    if (w.inCombat()) { msg.textContent = 'Not mid-fight: break off first.'; return; }
    w.repair(); finish(e, 'repair'); msg.textContent = 'Hull, shields and wounded wingmen patched up.';
  }
  function hire(e) {
    const w = war(); if (!w) { msg.textContent = 'Board your ship in space first.'; return; }
    if (!docked()) { msg.textContent = 'Hire at a dock: Burn Station or the ISS.'; return; }
    const err = w.hire(e.params.name, e.reward.price);
    if (err) { msg.textContent = err === 'party-full' ? 'Squadron is full: level up to raise the cap.' : 'Not enough credits.'; return; }
    finish(e, 'veteran hired'); msg.textContent = `${e.params.name} joined your squadron.`;
  }
  function refresh() {
    const n = j.entries.filter(e => e.status === 'open').length; const s = n ? String(n) : '';
    if (badge.textContent !== s) badge.textContent = s;
  }

  // ---- chat replies: accept a validated event, tag the line, log it, toast it
  const onReply = ({ npc, data, text }) => {
    if (!data?.event) return null;
    const ok = validateEvent(data.event); if (!ok) return null;
    const r = addEvent(j, ok); j = r.journal; save(); refresh();
    if (r.added) toast(`⚡ New lead from ${ok.npcName.split(' ').slice(-2).join(' ')}: ${ok.title} · see Station Log`, 'new:' + ok.id);
    if (!sheet.hidden) render();
    return ok.title;
  };
  (window.__npcChatOnReply = window.__npcChatOnReply || []).push(onReply);

  // ---- space marker for the pinned waypoint
  const mark = document.createElement('div'); mark.id = 'bcStMark'; mark.hidden = true; mark.innerHTML = '<i></i><span></span>'; document.body.append(mark);
  const label = mark.querySelector('span');
  let v1 = null, lastLabel = '';
  function drawMark(p) {
    const C = window.__city?.C; const inSpace = document.body.classList.contains('bc-space') && !document.body.classList.contains('bc-bst');
    if (!C || !p || !inSpace) { mark.hidden = true; return; }
    v1 = v1 || C.position.clone();
    v1.set(p.params.point.x, p.params.point.y + SPACE_Y, p.params.point.z);
    const d = v1.distanceTo(C.position);
    C.updateMatrixWorld(); const view = v1.clone().applyMatrix4(C.matrixWorldInverse); v1.project(C);
    const vw = innerWidth, vh = innerHeight, on = view.z < 0 && Math.abs(v1.x) < .92 && Math.abs(v1.y) < .88;
    let x, y;
    if (on) { x = (v1.x + 1) / 2 * vw; y = (1 - v1.y) / 2 * vh; }
    else { const a = Math.atan2(view.z < 0 ? v1.y : -view.y, view.z < 0 ? v1.x : -view.x), r = Math.min(vw, vh) * .4; x = vw / 2 + Math.cos(a) * r; y = vh / 2 - Math.sin(a) * r; mark.style.setProperty('--a', (-a) + 'rad'); }
    mark.classList.toggle('off', !on); const flip = on && x > vw - 170; mark.classList.toggle('flip', flip);
    mark.style.transform = `translate(${Math.round(flip ? x + 8 - mark.offsetWidth : x - 8)}px,${Math.round(y - 8)}px)`;
    const t = `⚡ ${kindLabel(p.kind)} · ${fmtRange(d)}`; if (t !== lastLabel) { lastLabel = t; label.textContent = t; }
    label.hidden = !on; mark.hidden = false;
  }

  // ---- play events out in Space War
  const killed = new Map();
  let hooked = null, tick = 0;
  function hook(w) {
    if (hooked === w) return; hooked = w;
    w.onKill(({ faction, tag }) => {
      if (tag) killed.set(tag, (killed.get(tag) || 0) + 1);
      const r = bountyKill(j, faction); j = r.journal; save();
      for (const id of r.ready) { const e = j.entries.find(x => x.id === id); if (e) finish(e, 'bounty'); }
      if (r.hits.length) refresh();
    });
  }
  function step() {
    const inSpace = document.body.classList.contains('bc-space'), inside = document.body.classList.contains('bc-bst');
    if (!inSpace && !inside) { if (!btn.hidden) btn.hidden = true; if (!mark.hidden) mark.hidden = true; if (!sheet.hidden) closeLog(); return; }
    const w = war(); if (w) hook(w);
    if ((tick += 1) % 30 === 0) { const r = expire(j); if (r.changed) { j = r.journal; save(); refresh(); } }
    placeButton(inSpace, inside);
    const pin = pinned(j); drawMark(pin);
    if (!w || !w.flying) return;
    const p = w.player(); if (!p) return;
    for (const e of j.entries) {
      if (e.status !== 'open') continue;
      if (e.kind === 'convoy') {
        const q = e.params.point, d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
        if (!e.spawned && d < 2400 && !w.inCombat()) { if (w.spawnAt(e.params.zone, q, e.id, e.params.ships)) { e.spawned = true; save(); w.say('Marked Corsair convoy ahead'); } }
        else if (e.spawned && w.alive(e.id) === 0) { if ((killed.get(e.id) || 0) > 0) finish(e, 'convoy destroyed'); else { e.spawned = false; save(); } }
      } else if (e.kind === 'cache') {
        const q = e.params.point; if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < e.params.radius) finish(e, 'salvage cache');
      }
    }
  }
  // the button lives in the space HUD's bottom row (next to Return) or the station's top-right row; hidden elsewhere
  function placeButton(inSpace, inside) {
    const want = inside ? document.querySelector('#bcBst .tr') || stationRow() : inSpace ? document.querySelector('#bcSpaceHud .bot') : null;
    if (!want) { if (!btn.hidden) btn.hidden = true; if (!sheet.hidden && !inSpace && !inside) closeLog(); return; }
    if (btn.parentElement !== want) { if (want.id === 'bcSpaceHud' || want.classList.contains('bot')) want.insertBefore(btn, want.querySelector('#bcSpRet')); else want.prepend(btn); }
    if (btn.hidden) { btn.hidden = false; refresh(); }
  }
  function stationRow() {
    const hud = document.getElementById('bcBst'), leave = document.getElementById('bcBstLeave'); if (!hud || !leave) return null;
    const row = document.createElement('div'); row.className = 'tr'; hud.append(row); row.append(leave); return row;
  }
  (window.__preRender = window.__preRender || []).push(() => { try { step(); } catch (e) { api.error = String(e?.stack || e).slice(0, 200); } });
  addEventListener('pagehide', () => { save(); closeLog(); });
  refresh();

  const api = { error: null, open: openLog, close: closeLog, journal: () => JSON.parse(JSON.stringify(j)), get isOpen() { return !sheet.hidden; } };
  if (TEST) Object.assign(api, {
    inject: ev => onReply({ data: { event: ev } }),
    reset: () => { j = createJournal(null); save(); refresh(); },
    tpNear: id => { const e = j.entries.find(x => x.id === id); return e?.params?.point || null; },
    step, kinds: Object.keys(EVENTS),
  });
  window.__stationEvents = api;
  return api;
}
