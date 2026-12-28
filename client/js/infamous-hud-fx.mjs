// INFAMOUS feel layer: BUSTED / WASTED end card with a one-tap "Go again", hit flash +
// light screen shake when you take damage, and a hit marker when your hit lands.
// DOM/CSS only (no WebGL programs, no lights). `?infamous=classic` turns it all off.
const CSS = `
.bc-if-end{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
  background:radial-gradient(ellipse at center,rgba(8,8,10,.25) 0%,rgba(8,8,10,.72) 70%,rgba(8,8,10,.86) 100%);
  pointer-events:none;opacity:0;transition:opacity .35s ease;font-family:"Barlow Condensed",system-ui,sans-serif}
.bc-if-end[data-on="true"]{opacity:1}
.bc-if-end[hidden]{display:none}
.bc-if-end h2{margin:0;font:800 clamp(44px,13vmin,96px)/1 "Barlow Condensed",system-ui,sans-serif;letter-spacing:.06em;
  text-transform:uppercase;text-shadow:0 3px 0 #000,0 0 18px rgba(0,0,0,.8);transform:scale(1.25);transition:transform .5s cubic-bezier(.2,.9,.2,1)}
.bc-if-end[data-on="true"] h2{transform:scale(1)}
.bc-if-end[data-kind="busted"] h2{color:#7fb3ff}
.bc-if-end[data-kind="wasted"] h2{color:#ff4d3d}
.bc-if-end p{margin:0;color:#f3ead9;font:600 15px/1.25 "Barlow",system-ui,sans-serif;text-shadow:0 1px 3px #000;text-align:center;max-width:80vw}
.bc-if-end .bc-if-row{display:flex;gap:10px;pointer-events:auto}
.bc-if-end button{min-width:120px;min-height:44px;padding:0 16px;border-radius:10px;border:1px solid #e9a36c;background:rgba(14,18,24,.9);color:#fff1de;
  font:700 16px/1 "Barlow Condensed",system-ui,sans-serif;letter-spacing:.04em;touch-action:manipulation}
.bc-if-end button.bc-if-go{background:#e9772f;border-color:#ffb071;color:#140b04}
.bc-if-end button:disabled{opacity:.55}
.bc-if-flash{position:fixed;inset:0;z-index:40;pointer-events:none;opacity:0;
  background:radial-gradient(ellipse at center,rgba(255,40,30,0) 55%,rgba(255,40,30,.55) 100%)}
.bc-if-flash[data-kind="patrol"]{background:radial-gradient(ellipse at center,rgba(60,120,255,0) 55%,rgba(70,130,255,.5) 100%)}
.bc-if-flash.on{animation:bc-if-flash .45s ease-out}
@keyframes bc-if-flash{0%{opacity:1}100%{opacity:0}}
.bc-if-shake{animation:bc-if-shake .22s linear}
@keyframes bc-if-shake{0%,100%{transform:none}25%{transform:translate(3px,-2px)}50%{transform:translate(-3px,2px)}75%{transform:translate(2px,1px)}}
.bc-if-marker{position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;z-index:41;pointer-events:none;opacity:0}
.bc-if-marker::before,.bc-if-marker::after{content:"";position:absolute;left:50%;top:0;width:3px;height:100%;margin-left:-1.5px;background:#fff;
  box-shadow:0 0 3px #000;clip-path:polygon(0 0,100% 0,100% 35%,0 35%,0 65%,100% 65%,100% 100%,0 100%)}
.bc-if-marker::before{transform:rotate(45deg)}.bc-if-marker::after{transform:rotate(-45deg)}
.bc-if-marker[data-kill="true"]::before,.bc-if-marker[data-kill="true"]::after{background:#ff4d3d}
.bc-if-marker.on{animation:bc-if-marker .35s ease-out}
@keyframes bc-if-marker{0%{opacity:1;transform:scale(1.35)}100%{opacity:0;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.bc-if-shake{animation:none}.bc-if-end h2{transition:none;transform:none}}
.bc-wanted-heat[data-evade="1"] .bc-flame-lit{animation:bc-if-blink .5s steps(2,end) infinite}
.bc-wanted-heat[data-evade="2"] .bc-flame-lit{opacity:.45}
@keyframes bc-if-blink{50%{opacity:.25}}
`;
export const END_COPY = Object.freeze({
  busted: { title: 'Busted', line: 'The patrol caught up with you. PvP is off.' },
  wasted: { title: 'Wasted', line: 'A rival took you down. PvP is off.' },
});
// Server down reason → end card kind; any other ending shows no card.
export function endKind(m) {
  if (!m || m.active !== false || m.why !== 'caught') return null;
  return m.down === 'wasted' ? 'wasted' : 'busted';
}
export function makeInfamousHudFx({ classic = false, canvas = () => document.querySelector('canvas'), onAgain = () => false } = {}) {
  let root = null, flash = null, marker = null, again = null, stay = null, line = null, title = null, hideAt = 0, readyAt = 0, timer = 0;
  function mount() {
    if (root || classic) return;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    root = document.createElement('section'); root.className = 'bc-if-end'; root.hidden = true;
    root.setAttribute('role', 'alertdialog'); root.setAttribute('aria-live', 'assertive');
    title = document.createElement('h2'); line = document.createElement('p');
    const row = document.createElement('div'); row.className = 'bc-if-row';
    again = document.createElement('button'); again.type = 'button'; again.className = 'bc-if-go'; again.textContent = 'Go again';
    again.title = 'Become INFAMOUS again right here (PvP on)';
    stay = document.createElement('button'); stay.type = 'button'; stay.textContent = 'Stay passive';
    again.onclick = () => { if (again.disabled) return; hide(); onAgain(); };
    stay.onclick = () => hide();
    row.append(again, stay); root.append(title, line, row);
    flash = document.createElement('div'); flash.className = 'bc-if-flash'; flash.setAttribute('aria-hidden', 'true');
    marker = document.createElement('div'); marker.className = 'bc-if-marker'; marker.setAttribute('aria-hidden', 'true');
    document.body.append(flash, marker, root);
  }
  function restart(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function hurt(kind = 'rival') {
    if (classic) return; mount();
    flash.dataset.kind = kind; restart(flash, 'on');
    const c = canvas(); if (c) restart(c, 'bc-if-shake');
    try { navigator.vibrate?.(kind === 'patrol' ? 25 : 40); } catch {}
  }
  function hitMarker(kill = false) {
    if (classic) return; mount();
    marker.dataset.kill = String(!!kill); restart(marker, 'on');
  }
  function showEnd(kind, rejoinMs = 5000) {
    if (classic || !END_COPY[kind]) return false; mount();
    const now = performance.now();
    root.dataset.kind = kind; title.textContent = END_COPY[kind].title; line.textContent = END_COPY[kind].line;
    root.hidden = false; root.dataset.on = 'false'; requestAnimationFrame(() => { if (root) root.dataset.on = 'true'; });
    readyAt = now + rejoinMs; hideAt = now + 9000; again.disabled = true;
    clearInterval(timer);
    timer = setInterval(tick, 250); tick();
    hurt(kind === 'busted' ? 'patrol' : 'rival');
    return true;
  }
  function tick() {
    if (!root || root.hidden) { clearInterval(timer); return; }
    const now = performance.now(), left = Math.ceil((readyAt - now) / 1000);
    again.disabled = left > 0;
    const label = left > 0 ? 'Go again · ' + left : 'Go again';
    if (again.textContent !== label) again.textContent = label;
    if (now >= hideAt) hide();
  }
  function hide() { if (!root) return; root.dataset.on = 'false'; root.hidden = true; clearInterval(timer); }
  return { hurt, hitMarker, showEnd, hide, get open() { return !!root && !root.hidden; }, classic };
}
