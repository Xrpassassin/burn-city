// Space combat log panel (Dec 27 2026, Derrik: EverQuest-style combat log, our own style). Rules/formatting in
// combat-log-core.mjs. Collapsed by default to a 44 px "LOG" tab plus a one-line ticker that fades after a few seconds
// (pointer-events none, so it never blocks the view or a control); tap the tab to expand a compact scrollable panel with
// You / Pets / Enemies / Loot filters. Lives only while you fly (body.bc-sw-on) and hides under sheets/menus.
// Kill switch: ?combatlog=0 (nothing is created; Space War keeps its two-line caption).
import { CATS, CAT_LABEL, CON, createCombatLog, lineHtml, plainText } from './combat-log-core.mjs';

export const COMBATLOG_ON = (() => { try { return new URLSearchParams(location.search).get('combatlog') !== '0'; } catch { return true; } })();
const FILTER_KEY = 'bc-space-clog';

const CSS = `
#bcCLog{position:fixed;left:max(10px,env(safe-area-inset-left,0px));top:var(--clog-top,calc(env(safe-area-inset-top,0px) + 64px));z-index:47;display:none;
  font:500 11.5px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;color:#d9e6ee;pointer-events:none;max-width:min(360px,calc(100vw - 16px))}
body.bc-sw-on #bcCLog{display:block}
body.gm-open #bcCLog,body.bc-gof-ui #bcCLog,body.bc-sheet-open #bcCLog{display:none!important}
#bcCLog .cl-row{display:flex;align-items:flex-end;gap:6px}
#bcCLog .cl-tab{pointer-events:auto;min-width:44px;min-height:44px;padding:0 9px;border-radius:10px;border:1px solid rgba(140,220,255,.28);background:rgba(6,14,22,.62);
  color:#bfe9ff;font:700 11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.14em;font-variant:small-caps;cursor:pointer;position:relative;-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
#bcCLog .cl-tab[aria-expanded=true]{border-color:rgba(255,190,110,.55);color:#ffd9a8}
#bcCLog .cl-tab b{position:absolute;top:-5px;right:-5px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#ff7a3c;color:#140800;font:800 11px/17px system-ui,sans-serif;letter-spacing:0;display:none}
#bcCLog .cl-tab b.on{display:block}
#bcCLog .cl-tick{max-width:min(300px,calc(100vw - 80px));padding:3px 8px;border-radius:7px;background:rgba(4,10,16,.42);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  opacity:0;transition:opacity .5s;text-shadow:0 1px 2px #000}
#bcCLog .cl-tick.on{opacity:.92}
#bcCLog .cl-row{align-items:center}
#bcCLog .cl-panel{pointer-events:auto;margin-top:6px;width:min(360px,calc(100vw - 136px));border-radius:12px;border:1px solid rgba(140,220,255,.22);background:rgba(4,10,18,.78);
  -webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);box-shadow:0 6px 24px rgba(0,0,0,.45);overflow:hidden}
#bcCLog .cl-panel[hidden]{display:none}
#bcCLog .cl-head{display:flex;align-items:center;gap:4px;padding:4px;border-bottom:1px solid rgba(140,220,255,.12)}
#bcCLog .cl-title{display:none;flex:1;font:700 11px/1 system-ui,sans-serif;letter-spacing:.16em;font-variant:small-caps;text-transform:lowercase;color:#8fb7c9}
#bcCLog .cl-filters{display:flex;gap:4px;flex:1;min-width:0}
@media(min-width:700px){#bcCLog .cl-title{display:block;flex:none;padding:0 8px}}
#bcCLog .cl-f{flex:1;min-height:44px;min-width:0;padding:0 2px;border-radius:9px;border:1px solid rgba(140,220,255,.18);background:rgba(255,255,255,.03);color:#6f8b99;
  font:700 11px/1 system-ui,sans-serif;letter-spacing:.08em;font-variant:small-caps;text-transform:lowercase;cursor:pointer}
@media (max-width:360px){#bcCLog .cl-f{letter-spacing:0;font-size:11px}#bcCLog .cl-f[data-f=enemies]{font-size:0}#bcCLog .cl-f[data-f=enemies]::after{content:'foes';font-size:11px}}
#bcCLog .cl-f[aria-pressed=true]{color:#e9f6ff;border-color:rgba(140,220,255,.5);background:rgba(90,190,255,.14)}
#bcCLog .cl-x{min-width:44px;min-height:44px;border:0;background:none;color:#8fb7c9;font:600 18px/1 system-ui,sans-serif;cursor:pointer}
#bcCLog .cl-body{max-height:clamp(84px,calc(100vh - var(--clog-top,64px) - 275px),220px);font:500 13px/1.3 ${'"Barlow Condensed","Arial Narrow",system-ui,sans-serif'};letter-spacing:.015em;overflow-y:auto;padding:4px 10px 8px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
#bcCLog .cl-l{padding:1px 0;white-space:normal;overflow-wrap:anywhere}
#bcCLog .cl-l.loot{color:#e8dcc0}#bcCLog .cl-l.enemies{color:#d6c9c4}
#bcCLog .you{color:#9fe8ff;font-weight:700}#bcCLog .pet{color:#5dffc4;font-weight:700}#bcCLog .wing{color:#b9d6ff;font-weight:700}
#bcCLog .num{color:#fff;font:700 12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}#bcCLog .num.hurt{color:#ff9a86}
#bcCLog .cr{color:#ffd166;font-weight:700}#bcCLog .warn{color:#ffb35c;font-weight:800;letter-spacing:.04em}#bcCLog .x{color:#7d97a5}
${Object.entries(CON).map(([k, c]) => `#bcCLog .con-${k}{color:${c};font-weight:700}`).join('')}
#bcCLog .cl-empty{color:#6f8b99;font-style:italic;padding:6px 0}
`;

export function createCombatLogPanel() {
  const log = createCombatLog();
  if (!COMBATLOG_ON || typeof document === 'undefined') return { push: (ev, t) => log.push(ev, t), lines: () => log.lines().map(plainText), frame() {}, on: false, log };
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const root = document.createElement('div'); root.id = 'bcCLog';   // (no data-hz-zone: the minimal space HUD hides every City hz-zone)
  root.innerHTML = `<div class="cl-row"><button type="button" class="cl-tab" aria-expanded="false" aria-label="Combat log">log<b></b></button><div class="cl-tick" aria-hidden="true"></div></div>
<div class="cl-panel" hidden role="log" aria-label="Combat log"><div class="cl-head"><span class="cl-title">Combat log</span><div class="cl-filters">${CATS.map(c => `<button type="button" class="cl-f" data-f="${c}" aria-pressed="true">${CAT_LABEL[c]}</button>`).join('')}</div><button type="button" class="cl-x" aria-label="Close combat log">×</button></div><div class="cl-body"></div></div>`;
  document.body.append(root);
  for (const ev of ['pointerdown', 'click', 'touchstart']) root.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  const $ = s => root.querySelector(s), panel = $('.cl-panel'), body = $('.cl-body'), tab = $('.cl-tab'), badge = $('.cl-tab b'), tick = $('.cl-tick');
  let filter = new Set(CATS);
  try { const v = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null'); if (Array.isArray(v)) filter = new Set(v.filter(c => CATS.includes(c))); } catch {}
  const syncFilters = () => root.querySelectorAll('.cl-f').forEach(b => b.setAttribute('aria-pressed', String(filter.has(b.dataset.f))));
  syncFilters();
  let open = false, dirty = true, tickT = 0, lastId = 0, placeT = 0, lastTop = '';
  const setOpen = v => { open = !!v; panel.hidden = !open; tab.setAttribute('aria-expanded', String(open)); if (open) { log.read(); dirty = true; tick.classList.remove('on'); } };
  tab.addEventListener('click', () => setOpen(!open));
  $('.cl-x').addEventListener('click', () => setOpen(false));
  root.querySelectorAll('.cl-f').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.f; if (filter.has(f)) filter.delete(f); else filter.add(f); syncFilters(); dirty = true;
    try { localStorage.setItem(FILTER_KEY, JSON.stringify([...filter])); } catch {}
  }));
  function render() {
    const list = log.lines(filter);
    const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 30;
    body.innerHTML = list.length ? list.map(l => `<div class="cl-l ${l.cat}">${lineHtml(l)}</div>`).join('') : '<div class="cl-empty">Nothing yet. Pick a fight.</div>';
    if (nearBottom) body.scrollTop = body.scrollHeight;
  }
  return {
    on: true, log,
    push(ev, t = performance.now() / 1000) {
      const line = log.push(ev, t); if (!line) return null;
      dirty = true;
      if (!open && filter.has(line.cat)) { tick.innerHTML = lineHtml(line); tick.classList.add('on'); tickT = 4.5; }
      if (line.id !== lastId) lastId = line.id;
      return line;
    },
    frame(dt) {
      // sit just under Space War's status corner (#bcSw .vit), whose height changes with its caption
      if ((placeT -= dt) <= 0) { placeT = .5; const v = document.querySelector('#bcSw .vit'); const r = v && v.getBoundingClientRect();
        if (r && r.height) { const top = Math.round(r.bottom + 6) + 'px'; if (top !== lastTop) { lastTop = top; root.style.setProperty('--clog-top', top); } } }
      if (tickT > 0 && (tickT -= dt) <= 0) tick.classList.remove('on');
      const u = open ? 0 : log.unread; badge.textContent = u > 99 ? '99+' : String(u); badge.classList.toggle('on', u > 0);
      if (open && dirty) { dirty = false; render(); }
    },
    setOpen, isOpen: () => open,
    lines: () => log.lines().map(plainText),
  };
}
