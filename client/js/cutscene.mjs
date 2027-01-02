// Shared letterboxed cutscenes (Dec 10 2026; Derrik: short scenes for entering/leaving a space battle, 4–8 s, letterboxed,
// one-tap skip, full only the first time per session). Engine-agnostic: this module owns the bars, the title card, the Skip
// button, the per-session "seen" memory and the ?cutscenes=0 kill switch; the caller owns the camera and calls step(dt)
// from its own frame loop (the City's space layer, Ground Conquest, anything with a render loop).
//
//   import { playCutscene, CUTSCENES_ON } from '../js/cutscene.mjs';
//   const cs = playCutscene({ id: 'cap-enter', full: 6, short: 1.6, title: 'Iron Drift', sub: 'LNS Dominion · League Dreadwake dreadnought',
//     titleAt: .25, onEnd: ({ skipped }) => {} });
//   // each frame:  if (cs && cs.step(dt)) poseCamera(cs.t, cs.k);   // k = 0..1 over this run's length
//
// playCutscene returns null when cutscenes are off (?cutscenes=0) or another one is running (no queue): play the result
// instantly. The first run of an `id` in this browser session plays `full` seconds, later runs `short` seconds (0 = skip
// entirely, returns null), so repeats cost almost nothing. Skip: the button (44 px), Escape or Space; skip ends at once.
// While one runs, <body> has class `bc-cut` (and `opts.bodyClass`, if given) so pages can hide their HUD with CSS.
// Pure helpers for camera paths are exported too (ease, lerp3, orbit).

const Q = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
export const CUTSCENES_ON = Q.get('cutscenes') !== '0';

export const ease = k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;   // easeInOutCubic
export const clamp01 = k => Math.max(0, Math.min(1, k));
export const lerp3 = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
// a point on a horizontal circle around `c` at angle `a`, radius `r`, height `h` above it
export const orbit = (c, a, r, h = 0) => ({ x: c.x + Math.cos(a) * r, y: c.y + h, z: c.z + Math.sin(a) * r });

// ---- session memory (sessionStorage, falls back to memory)
const mem = new Set();
const KEY = id => 'bcCut:' + id;
export function seen(id) { if (mem.has(id)) return true; try { return sessionStorage.getItem(KEY(id)) === '1'; } catch { return false; } }
export function markSeen(id) { mem.add(id); try { sessionStorage.setItem(KEY(id), '1'); } catch { /* private mode */ } }
// pure: how long this run lasts (exported for tests)
export function runLength(id, full, short, wasSeen = seen(id)) { return wasSeen ? Math.max(0, short) : Math.max(0, full); }

// ---- DOM (built once, on first use)
const CSS = `#bcCut{position:fixed;inset:0;z-index:118;pointer-events:none;visibility:hidden}
#bcCut::before,#bcCut::after{content:"";position:absolute;left:0;right:0;height:var(--bar,11vh);background:#000;transform:scaleY(0);transition:transform .35s ease-out}
#bcCut::before{top:0;transform-origin:top}#bcCut::after{bottom:0;transform-origin:bottom}
body.bc-cut #bcCut{visibility:visible}body.bc-cut #bcCut::before,body.bc-cut #bcCut::after{transform:scaleY(1)}
#bcCut .card{position:absolute;left:0;right:0;bottom:calc(var(--bar,11vh) + 10px);padding:0 16px;display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;opacity:var(--o,0);transition:opacity .5s}
#bcCut h2{margin:0;font:800 clamp(16px,4.6vw,30px)/1.1 system-ui;color:#ffd9a0;letter-spacing:.08em;text-shadow:0 2px 8px #000}
#bcCut p{margin:0;max-width:34em;font:600 13px/1.3 system-ui;color:#fff;text-shadow:0 1px 4px #000}#bcCut p:empty{display:none}
#bcCut button{pointer-events:auto;position:absolute;right:max(14px,env(safe-area-inset-right));top:calc(var(--bar,11vh) + 10px);min-width:64px;min-height:44px;border-radius:10px;border:1px solid #fff6;background:#000a;color:#fff;font:700 14px system-ui}
@media (orientation:landscape) and (max-height:500px){#bcCut{--bar:9vh}#bcCut button{top:8px;right:max(10px,env(safe-area-inset-right))}}`;
let root = null, h2 = null, sub = null, current = null;
function dom() {
  if (root) return root;
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root = document.createElement('div'); root.id = 'bcCut'; root.setAttribute('data-gm-avoid', ''); root.setAttribute('aria-live', 'polite');
  root.innerHTML = '<div class="card"><h2></h2><p></p></div><button type="button" aria-label="Skip cutscene">Skip ›</button>'; document.body.append(root);
  h2 = root.querySelector('h2'); sub = root.querySelector('p');
  root.querySelector('button').addEventListener('click', e => { e.stopPropagation(); current?.skip(); });
  root.querySelector('button').addEventListener('pointerdown', e => e.stopPropagation());
  addEventListener('keydown', e => { if (current && (e.key === 'Escape' || e.key === ' ')) { e.preventDefault?.(); current.skip(); } });
  return root;
}
export const cutsceneActive = () => !!current;
export const currentCutscene = () => current;

export function playCutscene({ id, full = 6, short = 1.5, title = '', sub: subText = '', titleAt = .3, bodyClass = '', onEnd = null, force = false } = {}) {
  if (!CUTSCENES_ON || !id || (current && !force)) return null;
  if (current && force) current.end(true);
  const len = runLength(id, full, short); markSeen(id);
  if (len <= 0) { onEnd?.({ skipped: false, instant: true }); return null; }
  const el = dom(); h2.textContent = title; sub.textContent = subText; el.style.setProperty('--o', 0);
  document.body.classList.add('bc-cut'); if (bodyClass) document.body.classList.add(bodyClass);
  let done = false;
  const cs = {
    id, len, full: len === full, t: 0, k: 0,
    step(dt) {   // advance; true while running (pose your camera after), false once finished
      if (done) return false;
      cs.t = Math.min(len, cs.t + Math.max(0, Math.min(.1, dt || 0))); cs.k = len ? cs.t / len : 1;
      el.style.setProperty('--o', title && cs.k >= titleAt && cs.k < .97 ? 1 : 0);
      if (cs.t >= len) { cs.end(false); return false; }
      return true;
    },
    setText(t, s = '') { h2.textContent = t; sub.textContent = s; },
    skip() { cs.end(true); },
    end(skipped = false) {
      if (done) return; done = true; if (current === cs) current = null;
      document.body.classList.remove('bc-cut'); if (bodyClass) document.body.classList.remove(bodyClass); el.style.setProperty('--o', 0);
      cs.skipped = skipped; onEnd?.({ skipped });
    },
    get done() { return done; },
  };
  current = cs; return cs;
}
