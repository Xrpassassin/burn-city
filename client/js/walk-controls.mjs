// The City's on-foot touch controls for places that own their own HUD (Burn Station, the ISS, the Orbital Frontier
// ports). Same pad (120 px, knob travels 50 px, linear, no curve), same spot (bottom-left, City #joy), same » Run hold
// button (City #tRun spot), same look rate and direction (walk-controls-core.mjs). The host keeps its own physics and
// camera; it just reads x / forward / run from here and turns its yaw by rightYawLook()/cityLook() per drag.
// Kill switch: ?stationcontrols=classic (each host keeps its old controls when stationControlsMode() says 'classic').
import { CITY_WALK, cityStickForPad } from './walk-controls-core.mjs';
export * from './walk-controls-core.mjs';

const SA = s => `env(safe-area-inset-${s},0px)`;
// Mirrors the City's final #joy / #knob / #tbtns button look (style.css → ui.css → ui-forge.css, all !important there).
const CSS = `
.bc-wstick.bc-wstick{position:absolute;left:calc(${SA('left')} + 22px);bottom:calc(${SA('bottom')} + 26px);top:auto;right:auto;width:${CITY_WALK.stickSize}px;height:${CITY_WALK.stickSize}px;min-width:0;min-height:0;margin:0;padding:0;box-sizing:border-box;border-radius:50%;border:0;display:block;
 background:radial-gradient(circle,rgba(20,22,26,.35) 0 55%,rgba(255,139,57,.08) 56%);box-shadow:0 0 0 2px rgba(0,0,0,.5),inset 0 0 0 2px rgba(255,139,57,.35);pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);cursor:default}
.bc-wstick.bc-wstick>.bc-wknob{position:absolute;left:35px;top:35px;width:${CITY_WALK.knobSize}px;height:${CITY_WALK.knobSize}px;border-radius:50%;border:0;transform:none;background:radial-gradient(circle at 40% 35%,#ffcf96,#ff8b39 45%,#c4400a);box-shadow:0 0 0 2px rgba(0,0,0,.65),0 4px 0 rgba(0,0,0,.45),0 0 16px rgba(255,107,26,.5);opacity:.9;pointer-events:none}
.bc-wrun.bc-wrun{position:absolute;right:calc(${SA('right')} + 30px);bottom:calc(${SA('bottom')} + 116px);left:auto;top:auto;width:60px;height:60px;min-width:0;min-height:0;margin:0;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center;
 background:rgba(14,10,10,.6);border:1px solid rgba(255,178,128,.26);color:#f4efe9;font:800 18px system-ui,sans-serif;letter-spacing:.04em;box-shadow:0 6px 18px rgba(0,0,0,.35);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.bc-wrun.bc-wrun.on{background:rgba(255,107,26,.14);border-color:#ff6b1a}
@media (max-height:500px) and (orientation:landscape){.bc-wstick.bc-wstick{bottom:calc(${SA('bottom')} + 16px);left:calc(${SA('left')} + 26px)}.bc-wrun.bc-wrun{bottom:calc(${SA('bottom')} + 104px)}}
.bc-wstick.bc-wstick[hidden],.bc-wrun.bc-wrun[hidden]{display:none}`;
// Host HUDs style their own buttons by id (#bcBst button{…}), which outranks classes: every declaration above
// is made !important so the pad looks the same in every host.
const IMP = t => t.replace(/([:][^;{}]+?)(;|})/g, (m, v, end) => (/!important$/.test(v) || /^:(not|hover|active)\b/.test(v) ? m : v + '!important' + end));
let cssDone = false;
function css() {
  if (cssDone || typeof document === 'undefined') return; cssDone = true;
  const s = document.createElement('style'); s.id = 'bcWalkControlsCss'; s.textContent = IMP(CSS); document.head.append(s);
}

// host: the element the pad (and the run button) go in. opts.run=false leaves the run button out (ISS: no running).
// opts.className / runClassName are added to the pad / run button. Everything here is !important, so a host hides
// them with its own `display:none!important` rule (or setVisible()).
export function createCityStick(host, { label = 'Walk', id = '', runId = '', className = '', runClassName = '', run = true } = {}) {
  css();
  const pad = document.createElement('button'); pad.type = 'button'; pad.className = ('bc-wstick ' + className).trim(); if (id) pad.id = id;
  pad.setAttribute('aria-label', label);
  const knob = document.createElement('i'); knob.className = 'bc-wknob'; pad.append(knob);
  let runEl = null;
  if (run) { runEl = document.createElement('button'); runEl.type = 'button'; runEl.className = ('bc-wrun ' + runClassName).trim(); if (runId) runEl.id = runId; runEl.textContent = '»'; runEl.setAttribute('aria-label', 'Run'); }
  host.append(pad); if (runEl) host.append(runEl);
  let sid = null, x = 0, y = 0, onInput = null; const runs = new Set();
  const draw = () => { knob.style.setProperty('left', 35 + x * CITY_WALK.knobTravel + 'px', 'important'); knob.style.setProperty('top', 35 + y * CITY_WALK.knobTravel + 'px', 'important'); };
  const fire = () => { try { onInput?.(); } catch {} };
  const move = e => { const b = pad.getBoundingClientRect(); const s = cityStickForPad(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2), b.width || CITY_WALK.stickSize); x = s.x; y = s.y; draw(); fire(); };
  const release = () => { sid = null; x = y = 0; draw(); };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (sid !== null) return; sid = e.pointerId; try { pad.setPointerCapture(sid); } catch {} move(e); });
  pad.addEventListener('pointermove', e => { if (e.pointerId === sid) { e.preventDefault(); move(e); } });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, e => { if (e.pointerId === sid) release(); });
  pad.addEventListener('touchcancel', release, { passive: true });
  pad.addEventListener('click', e => e.stopPropagation());
  if (runEl) {
    const off = e => { runs.delete(e.pointerId); if (!runs.size) runEl.classList.remove('on'); };
    runEl.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { runEl.setPointerCapture(e.pointerId); } catch {} runs.add(e.pointerId); runEl.classList.add('on'); fire(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) runEl.addEventListener(n, off);
    runEl.addEventListener('touchcancel', () => { runs.clear(); runEl.classList.remove('on'); }, { passive: true });
    runEl.addEventListener('click', e => e.stopPropagation());
  }
  const reset = () => { release(); runs.clear(); runEl?.classList.remove('on'); };
  return {
    el: pad, runEl,
    get x() { return x; }, get y() { return y; },           // y = screen down (the City's joy.y)
    get forward() { return -y || 0; },
    get vector() { return { x, z: -y || 0 }; },                   // walking-input.mjs shape (z = forward)
    get raw() { return Math.min(1, Math.hypot(x, y)); },
    get run() { return runs.size > 0; },
    get active() { return sid !== null; },
    set onInput(fn) { onInput = fn; },
    set(nx, ny) { const s = Math.hypot(nx, ny), k = s > 1 ? 1 / s : 1; x = (nx || 0) * k; y = (ny || 0) * k; draw(); },   // tests: City-style y (down +)
    setRun(on) { if (on) runs.add('test'); else runs.delete('test'); runEl?.classList.toggle('on', runs.size > 0); },
    reset,
    setVisible(show) { pad.hidden = !show; if (runEl) runEl.hidden = !show; if (!show) reset(); },
    dispose() { reset(); pad.remove(); runEl?.remove(); },
  };
}
