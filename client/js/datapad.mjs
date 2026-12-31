// Datapad: a Pip-Boy-style wrist map in Burn City colours (amber/ember on dark glass, scanlines). Open with M or the
// 📟 Pad button. Tabs: Map (per-deck map of the registered area with labelled points, "you are here", tap a point to
// set a waypoint) · Quests (saga + mission objectives) · Stats (ship, cargo, credits, factions, alignment).
// The HUD objective line + guide arrow render into a host element the interior gives (its caption), so nothing new
// floats over the HUD. Generic: any interior calls datapad.setContext({...}) each frame with its registered area id.
// ?datapad=0 = off. Test hook (?datapadtest=1 / ?debug=1): window.__datapad.
import { getArea, mapFit, pickPoint, guide, KINDS, trackerLine, tourStep, advanceTour } from './datapad-core.mjs';

const Q = new URLSearchParams(location.search);
export const DATAPAD_ON = Q.get('datapad') !== '0';
let instance = null;
const TOUR_KEY = 'bc.datapad.tour.v1';

const CSS = `
#bcPadBtn .ic,#bcStLogBtn .ic{width:20px;height:20px;display:inline-block;vertical-align:-5px;flex:none}
#bcPadBtn{pointer-events:auto;min-width:44px;min-height:44px;padding:0 10px;border-radius:10px;border:1px solid #ffb35c;background:#1c1206e6;color:#ffd79a;font:800 13px system-ui;cursor:pointer;touch-action:manipulation;white-space:nowrap}
#bcBst .tr #bcPadBtn{min-height:44px}
body.bc-sw-fight #bcPadBtn{display:none!important}
@media (max-width:360px){#bcPadBtn .lbl{display:none}}
@media (max-width:440px){#bcSpaceHud .bot:has(#bcPadBtn){flex-wrap:nowrap;gap:6px}#bcSpaceHud .bot:has(#bcPadBtn) #bcSpRet{min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#bcSpaceHud .bot #bcPadBtn .lbl,#bcSpaceHud .bot #bcStLogBtn .lbl{display:none}}
@media (max-width:360px){#bcSpaceHud .bot:has(#bcPadBtn) #bcSpRet{white-space:normal;line-height:1.15;padding:3px 8px;text-overflow:clip}}
#bcPad{position:fixed;inset:0;z-index:62;display:flex;align-items:center;justify-content:center;background:#0008;pointer-events:auto;padding:max(8px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom))}
#bcPad[hidden]{display:none}
#bcPad .pad{position:relative;width:min(560px,100%);max-height:100%;display:flex;flex-direction:column;border-radius:18px;border:2px solid #ff9a4a;background:radial-gradient(120% 90% at 50% 0%,#2a1608f4,#0b0705f6);
 box-shadow:0 0 0 6px #1a100a,0 0 0 8px #ff9a4a44,0 0 40px #ff6a2a55,inset 0 0 60px #ff8a3a18;color:#ffcf8f;font:600 13px/1.3 ui-monospace,Menlo,monospace;overflow:hidden}
#bcPad .pad::after{content:'';position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,#ffb35c0d 0 1px,transparent 1px 3px);animation:bcPadScan 6s linear infinite}
@keyframes bcPadScan{from{background-position:0 0}to{background-position:0 60px}}
#bcPad header{display:flex;gap:6px;align-items:center;padding:8px 8px 6px;border-bottom:1px solid #ff9a4a44}
#bcPad header b{flex:1;font:800 14px/1 ui-monospace,monospace;letter-spacing:.12em;color:#ffb35c;text-shadow:0 0 8px #ff8a3a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcPad button{min-width:44px;min-height:44px;border-radius:10px;border:1px solid #ff9a4a77;background:#24140acc;color:#ffd79a;font:800 12.5px ui-monospace,monospace;letter-spacing:.06em;cursor:pointer;touch-action:manipulation;padding:0 10px}
#bcPad button[aria-selected=true]{background:#ff9a4a;color:#1a0b03}
#bcPad .tabs{display:flex;gap:6px;padding:6px 8px}
#bcPad .tabs button{flex:1}
#bcPad .body{overflow:auto;padding:0 10px 10px;-webkit-overflow-scrolling:touch;min-height:0}
#bcPad canvas{display:block;width:100%;height:auto;border-radius:10px;background:#0a0604;border:1px solid #ff9a4a33;touch-action:manipulation;cursor:crosshair}
#bcPad .decks{display:flex;gap:6px;margin:6px 0}
#bcPad .decks button{flex:1}
#bcPad .pts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-top:6px}
#bcPad .pts button{text-align:left;font-weight:700;letter-spacing:0}
#bcPad .pts button.wp{background:#ff9a4a33;border-color:#ffb35c}
#bcPad .story-leg{display:block;width:100%;min-height:44px;text-align:left;letter-spacing:0;white-space:normal;margin:8px 0 4px;padding:6px 10px;border-color:#ffb35c;background:#42210c;color:#ffe1ab}
#bcPad .q{border-top:1px solid #ff9a4a33;padding:8px 0}#bcPad .q small{display:block;color:#c89a6a}
#bcPad .bar{height:8px;border-radius:4px;background:linear-gradient(90deg,#c0392b,#3a3330 50%,#5ad1ff);position:relative;margin:6px 0}
#bcPad .bar i{position:absolute;top:-3px;width:4px;height:14px;background:#fff;border-radius:2px;transform:translateX(-2px)}
.bcPadTrack{display:flex;align-items:center;gap:6px;color:#ffd79a;font:700 12px/1.25 system-ui;white-space:nowrap;overflow:hidden}
.bcPadTrack span{overflow:hidden;text-overflow:ellipsis}
.bcPadTrack i{font-style:normal;display:inline-block;flex:none;color:#ffb35c;transition:transform .15s}
`;

export function getDatapad() {
  if (instance || !DATAPAD_ON) return instance;
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'bcPadBtn'; btn.setAttribute('aria-label', 'Datapad (M)'); btn.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="8" y="5.5" width="8" height="6" rx="1" fill="currentColor" opacity=".55"/><path d="M8 14.5h8M8 17.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span class="lbl"> Pad</span>';   // inline SVG, not the 📟 emoji: phones without that glyph drew an empty box btn.hidden = true;
  for (const ev of ['pointerdown', 'pointerup', 'touchstart']) btn.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  btn.addEventListener('click', e => { e.stopPropagation(); toggle(); });
  const root = document.createElement('div'); root.id = 'bcPad'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Datapad');
  root.innerHTML = '<div class="pad"><header><b>BURN·PAD</b><button type="button" class="x" aria-label="Close datapad">✕</button></header><div class="tabs"></div><div class="body"></div></div>';
  document.body.append(root);
  for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'wheel', 'click', 'keydown']) root.addEventListener(ev, e => e.stopPropagation(), { passive: ev !== 'keydown' });
  root.addEventListener('click', e => { if (e.target === root) close(); });
  root.querySelector('.x').addEventListener('click', () => close());
  const title = root.querySelector('header b'), tabsEl = root.querySelector('.tabs'), body = root.querySelector('.body');
  let ctx = null, tab = 'map', level = null, wp = null, tour = loadTour(), lastTrack = '', trackHost = null, trackEl = null, renderT = 0, questKey = null;
  function loadTour() { try { return JSON.parse(localStorage.getItem(TOUR_KEY) || '{}') || {}; } catch { return {}; } }
  const saveTour = () => { try { localStorage.setItem(TOUR_KEY, JSON.stringify(tour)); } catch {} };
  addEventListener('keydown', e => {
    if (!ctx || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.code === 'KeyM' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); toggle(); }
    else if (e.key === 'Escape' && (!root.hidden || e.repeat && window.__datapadEscapeHeld)) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) { window.__datapadEscapeHeld = true; close(); }
    }
  }, true);
  const releaseEscape = () => { window.__datapadEscapeHeld = false; };
  addEventListener('keyup', e => { if (e.key === 'Escape') releaseEscape(); }, true);
  addEventListener('blur', releaseEscape);
  function open(t) { if (!ctx) return; if (t) tab = t; root.hidden = false; window.__flightRelease?.(); window.__datapadOpen = true; render(); }
  function close() { root.hidden = true; window.__datapadOpen = false; }
  function toggle() { root.hidden ? open() : close(); }
  const area = () => ctx?.area ? getArea(ctx.area) : null;
  function setWaypoint(p) { wp = p ? { ...p } : null; render(); updateTrack(true); }
  // ctx: { area, pose:{level,x,z,yaw}, slot (button host el), track (objective host el), drawBase(g, level, fit, w, h), lifts(from,to)→{x,z},
  //        saga:[objectives], missions:[], stats:{lines:[...]}, align:{value,label}, done:{tourStepId:true}, title }
  function setContext(next) {
    const had = ctx; ctx = next;
    if (!ctx) { btn.hidden = true; if (!root.hidden) close(); if (trackEl) trackEl.remove(); trackEl = null; trackHost = null; return; }
    if (ctx.slot && btn.parentElement !== ctx.slot) ctx.slot.prepend(btn);
    btn.hidden = !ctx.slot;
    if (ctx.track !== trackHost) { trackEl?.remove(); trackHost = ctx.track; trackEl = null; if (trackHost) { trackEl = document.createElement('div'); trackEl.className = 'bcPadTrack'; trackEl.id = 'bcPadTrack'; trackHost.append(trackEl); } lastTrack = ''; }
    const a = area();
    if (a && ctx.pose) { const k = tour[a.id] || 0, n = advanceTour(a, k, ctx.pose, ctx.done || {}); if (n !== k) { tour[a.id] = n; saveTour(); const s = tourStep(a, n); window.__bcNotify?.({ text: s ? 'Next: ' + s.text : 'Station tour complete', key: 'datapad-tour', kind: 'hint' }); if (wp && wp.id === a.tour?.[k]?.point) wp = null; } }
    if (!had || (renderT -= 1) <= 0) { renderT = 10; if (!root.hidden) render(); }
    updateTrack();
  }
  function currentTrack() {
    const a = area(), step = a ? tourStep(a, tour[a.id] || 0) : null;
    return trackerLine({ tour: step, saga: ctx?.saga || [], missions: ctx?.missions || [], idle: ctx?.idle || '' });
  }
  function target() {
    const a = area(); if (!a || !ctx?.pose) return null;
    if (wp) return wp;
    const tr = currentTrack(); if (!tr?.point) return null;
    return a.points.find(p => p.id === tr.point) || null;
  }
  function updateTrack(force = false) {
    if (!trackEl || !ctx) return;
    const tr = currentTrack(), tg = target(), g = tg ? guide(ctx.pose, tg, ctx.lifts) : null;
    const arrow = g && g.angle != null && !g.here ? `<i style="transform:rotate(${(g.angle * 180 / Math.PI).toFixed(0)}deg)">▲</i>` : g?.here ? '<i>◉</i>' : '';
    const text = wp ? `Waypoint · ${g ? g.text : wp.label}` : tr ? tr.text : '';
    const html = text ? `${arrow}<span>${esc(text)}${g?.dist != null && !g.here ? ' · ' + Math.round(g.dist) + ' m' : ''}</span>` : '';
    if (force || html !== lastTrack) { lastTrack = html; trackEl.innerHTML = html; trackEl.hidden = !html; }
  }
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function tabBtn(id, label) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.tab = id; b.setAttribute('role', 'tab'); b.addEventListener('click', () => { tab = id; render(); }); return b; }
  function render() {
    if (root.hidden || !ctx) return;
    title.textContent = 'BURN·PAD · ' + (ctx.title || area()?.name || '');
    // Keep a live Quest action mounted while its accepted data is stable.
    // The periodic context refresh otherwise replaces it mid-touch.
    if (tab === 'quests') {
      const a = area(), step = a && tourStep(a, tour[a.id] || 0);
      const key = JSON.stringify([ctx.area, ctx.title, step, ctx.saga || [], ctx.missions || [], ctx.storyLeg || null]);
      if (key === questKey) return;
      questKey = key;
    } else questKey = null;
    // Refresh live content without detaching a focused or pressed tab.
    if (!tabsEl.childElementCount) tabsEl.append(tabBtn('map', 'MAP'), tabBtn('quests', 'QUESTS'), tabBtn('stats', 'STATS'));
    for (const b of tabsEl.children) b.setAttribute('aria-selected', String(tab === b.dataset.tab));
    body.replaceChildren();
    if (tab === 'map') renderMap(); else if (tab === 'quests') renderQuests(); else renderStats();
  }
  function renderMap() {
    const a = area(); if (!a) { body.append(Object.assign(document.createElement('div'), { className: 'q', textContent: 'No map for this place yet.' })); return; }
    if (level == null || !a.levels.some(l => l.id === level)) level = ctx.pose?.level ?? a.levels[0].id;
    if (a.levels.length > 1) { const d = document.createElement('div'); d.className = 'decks'; for (const L of a.levels) { const b = document.createElement('button'); b.type = 'button'; b.textContent = L.name + (L.id === ctx.pose?.level ? ' ◉' : ''); b.setAttribute('aria-selected', String(L.id === level)); b.addEventListener('click', () => { level = L.id; render(); }); d.append(b); } body.append(d); }
    const L = a.levels.find(l => l.id === level), cv = document.createElement('canvas'), W = 520, asp = (L.bounds.z1 - L.bounds.z0) / (L.bounds.x1 - L.bounds.x0), H = Math.round(W * Math.max(.6, Math.min(innerWidth < 600 ? 1.15 : .8, asp)));
    cv.width = W; cv.height = H; body.append(cv);
    const g = cv.getContext('2d'), fit = mapFit(L.bounds, W, H, 14);
    g.fillStyle = '#0a0604'; g.fillRect(0, 0, W, H);
    try { ctx.drawBase?.(g, level, fit, W, H); } catch {}
    g.strokeStyle = '#ff9a4a22'; g.lineWidth = 1; for (let x = 0; x < W; x += 26) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.font = '700 13px ui-monospace,monospace'; g.textBaseline = 'middle';
    const here = a.points.filter(p => p.level === level);
    const boxes = [];   // labels never overlap: nudge down/up, else drop the text (the dot stays; the list below names it)
    const order = [...here].sort((x, y) => (y.id === wp?.id) - (x.id === wp?.id) || (x.kind === 'crew') - (y.kind === 'crew'));
    for (const p of order) { const q = fit.to(p.x, p.z), on = wp?.id === p.id; g.fillStyle = on ? '#fff' : p.kind === 'crew' ? '#7fd8ff' : '#ffb35c'; g.beginPath(); g.arc(q.u, q.v, on ? 7 : 5, 0, Math.PI * 2); g.fill();
      const lbl = p.kind === 'crew' ? p.label.split(' ')[0] : (KINDS[p.kind]?.glyph || '•') + ' ' + p.label, tw = g.measureText(lbl).width, x = Math.max(2, Math.min(W - tw - 4, q.u + 9));
      for (const dy of [0, 15, -15, 30, -30]) { const bx = { x, y: q.v + dy - 8, w: tw, h: 16 }; if (boxes.some(o => bx.x < o.x + o.w && o.x < bx.x + bx.w && bx.y < o.y + o.h && o.y < bx.y + bx.h)) continue;
        boxes.push(bx); g.fillStyle = on ? '#fff' : p.kind === 'crew' ? '#bfe9ff' : '#ffd79a'; g.fillText(lbl, x, q.v + dy); break; } }
    if (ctx.pose && ctx.pose.level === level) { const q = fit.to(ctx.pose.x, ctx.pose.z); g.save(); g.translate(q.u, q.v); g.rotate(ctx.pose.yaw); g.fillStyle = '#ff5a2a'; g.shadowColor = '#ff6a2a'; g.shadowBlur = 12; g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill(); g.restore();
      g.fillStyle = '#ff8a5a'; g.fillText('YOU', q.u + 10, q.v + 14); }
    cv.addEventListener('click', e => { const r = cv.getBoundingClientRect(), u = (e.clientX - r.left) * W / r.width, v = (e.clientY - r.top) * H / r.height; const p = pickPoint(a.points, level, fit, u, v, 30); if (p) setWaypoint(p); });
    const pts = document.createElement('div'); pts.className = 'pts';
    for (const p of here) { const b = document.createElement('button'); b.type = 'button'; b.dataset.point = p.id; b.textContent = (KINDS[p.kind]?.glyph || '•') + ' ' + p.label; if (wp?.id === p.id) b.className = 'wp'; b.addEventListener('click', () => setWaypoint(wp?.id === p.id ? null : p)); pts.append(b); }
    body.append(pts);
  }
  function renderQuests() {
    const add = (t, s, leg = null) => {
      const d = document.createElement('div'); d.className = 'q'; d.textContent = t;
      if (s) { const sm = document.createElement('small'); sm.textContent = s; d.append(sm); }
      if (leg && ctx.plotStory) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'story-leg';
        b.textContent = 'Plot next leg · ' + leg.label;
        b.addEventListener('click', () => {
          if (ctx?.plotStory?.(leg)) close();
          else { questKey = null; render(); }
        });
        const hint = document.createElement('small');
        hint.textContent = 'Sets your flight waypoint. Fly there and use the nearby action.';
        d.append(b, hint);
      }
      body.append(d);
    };
    const a = area(), step = a ? tourStep(a, tour[a.id] || 0) : null;
    if (step) add(`▸ Station tour ${step.n}/${step.of}`, step.text);
    for (const o of ctx.saga || []) add((o.main ? '★ ' : '◇ ') + (o.mission ? `Mission ${o.mission.n}: ${o.mission.title}` : o.main ? 'The Ember Ledger' : 'Companion · Dax'), o.text,
      ctx.storyLeg?.objective === o.id ? ctx.storyLeg : null);
    for (const m of ctx.missions || []) add('▤ ' + m.title, m.ready ? 'Ready to turn in' : (m.progressText || ''));
    if (!step && !(ctx.saga || []).length && !(ctx.missions || []).length) add('No objectives', 'Check the mission board on the Command deck.');
  }
  function renderStats() {
    for (const line of ctx.stats?.lines || []) { const d = document.createElement('div'); d.className = 'q'; d.textContent = line[0]; if (line[1]) { const s = document.createElement('small'); s.textContent = line[1]; d.append(s); } body.append(d); }
    if (ctx.align) { const d = document.createElement('div'); d.className = 'q'; d.textContent = `Alignment · ${ctx.align.label} (${ctx.align.value > 0 ? '+' : ''}${ctx.align.value})`; const bar = document.createElement('div'); bar.className = 'bar'; const i = document.createElement('i'); i.style.left = ((ctx.align.value + 100) / 2) + '%'; bar.append(i); d.append(bar); body.append(d); }
  }
  instance = { setContext, open, close, toggle, setWaypoint, get isOpen() { return !root.hidden; }, get waypoint() { return wp; }, track: () => currentTrack(), guide: () => { const t = target(); return t && ctx?.pose ? guide(ctx.pose, t, ctx.lifts) : null; },
    tour: () => ({ ...tour }), resetTour: id => { delete tour[id]; saveTour(); } };
  if (Q.get('datapadtest') === '1' || Q.get('debug') === '1') window.__datapad = instance;
  return instance;
}
