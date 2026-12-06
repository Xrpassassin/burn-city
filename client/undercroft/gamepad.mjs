// Live-game copy of standalone/dawnmere/shell/gamepad.js (same mapping), loaded by browser-fit.mjs only after a
// 'gamepadconnected' event so phones and keyboard players never download it. The standalone build drives its own pad
// through HOST.input and patches the live loader out (standalone/dawnmere/patches.mjs).
// Gamepad support (standard mapping: Xbox / PlayStation / Switch Pro / Steam Deck via Steam Input).
// In the world: left stick move, right stick look, RB/RT attack (hold = heavy / draw a bow), LB/LT block, A use, B dodge,
// X cast the equipped spell, Y healing draught, D-pad up Firebolt / down Heal / left magicka draught / right swap weapon,
// L3 toggles sprint, R3 Cleave, Start pauses, View/Back opens the character menu.
// In menus: D-pad / left stick move a highlight between buttons, A presses, B backs out (Escape), LB/RB switch tabs.
const DEAD = .18, BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const CLICKABLE = 'button,.btn,input[type=range],input[type=checkbox],select,[data-eq],[data-use],[data-tab],[data-tier],[role=button],.dv-act,.tb';

export function createPad({ getG, uiRoot, onStart, settings }) {
  const P = { connected: false, last: 'kb', prev: [], edges: new Set(), sprint: false, focus: null, repeatT: 0, held: 0 };
  const key = (k, type = 'keydown') => window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));
  addEventListener('gamepadconnected', () => { P.connected = true; document.body.classList.add('dv-pad-on'); });
  addEventListener('gamepaddisconnected', () => { P.connected = [...(navigator.getGamepads ? navigator.getGamepads() : [])].some(Boolean); });
  for (const ev of ['keydown', 'mousemove', 'pointerdown']) addEventListener(ev, e => { if (e.isTrusted) mode('kb'); }, true);
  function mode(m) { if (P.last === m) return; P.last = m; document.body.classList.toggle('dv-pad', m === 'pad'); if (m !== 'pad') setFocus(null); }
  const pad = () => { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of l) if (g && g.connected) return g; return null; };
  const ax = v => Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD);
  function visible(el) { if (!el || el.disabled) return false; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .05 && s.pointerEvents !== 'none'; }
  function candidates() { const root = uiRoot(); if (!root) return []; const out = []; for (const el of root.querySelectorAll('*')) { if (!(el.matches(CLICKABLE) || (el.children.length < 4 && getComputedStyle(el).cursor === 'pointer'))) continue; if (el.closest('#touch')) continue; if (visible(el) && !out.some(o => o.contains(el))) out.push(el); } return out; }
  function setFocus(el) { if (P.focus) P.focus.classList.remove('dv-focus'); P.focus = el; if (el) { el.classList.add('dv-focus'); el.scrollIntoView && el.scrollIntoView({ block: 'nearest' }); } }
  function move(dx, dy) {
    const c = candidates(); if (!c.length) { setFocus(null); return; }
    if (!P.focus || !c.includes(P.focus)) { setFocus(c[0]); return; }
    const r = P.focus.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best = null, bs = 1e9;
    for (const el of c) { if (el === P.focus) continue; const q = el.getBoundingClientRect(), x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy, along = x * dx + y * dy; if (along <= 4) continue; const across = Math.abs(x * dy - y * dx), sc = along + across * 2.2; if (sc < bs) { bs = sc; best = el; } }
    if (best) setFocus(best);
  }
  function press() { const el = P.focus; if (el && document.contains(el)) { if (el.matches('input[type=checkbox]')) { el.checked = !el.checked; el.dispatchEvent(new Event('change', { bubbles: true })); } else el.click(); setTimeout(() => { if (P.focus && !document.contains(P.focus)) setFocus(null); }, 60); return; } key('e'); }
  function nudge(el, d) { if (!el || !el.matches('input[type=range]')) return false; const st = +el.step || .1; el.value = Math.min(+el.max, Math.max(+el.min, +el.value + st * d)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; }

  function frame() {
    requestAnimationFrame(frame);
    const g = pad(); if (!g) return; P.connected = true;
    const b = g.buttons.map(x => x.pressed || x.value > .5), was = P.prev; P.prev = b;
    const down = i => b[i] && !was[i], up = i => !b[i] && was[i];
    if (b.some(Boolean) || g.axes.some(a => Math.abs(a) > .5)) mode('pad');
    const G = getG(), ui = !!uiRoot();
    if (ui) {
      const lx = ax(g.axes[0] || 0), ly = ax(g.axes[1] || 0); let dx = b[BTN.RIGHT] ? 1 : b[BTN.LEFT] ? -1 : Math.abs(lx) > .5 ? Math.sign(lx) : 0, dy = b[BTN.DOWN] ? 1 : b[BTN.UP] ? -1 : Math.abs(ly) > .5 ? Math.sign(ly) : 0;
      if (dx || dy) { const now = performance.now(); if (!P.held || now > P.repeatT) { if (!(dx && !dy && nudge(P.focus, dx))) move(dx, dy); P.repeatT = now + (P.held ? 140 : 340); P.held = 1; } } else P.held = 0;
      if (!P.focus) { const c = candidates(); if (c.length && P.last === 'pad') setFocus(c[0]); }
      if (down(BTN.A)) press();
      if (down(BTN.B)) key('Escape');
      if (down(BTN.START)) key('Escape');
      if (down(BTN.LB) || down(BTN.RB)) { const tabs = candidates().filter(e => e.matches('[data-tab],.tab,.dv-tab')); if (tabs.length) { const i = Math.max(0, tabs.findIndex(t => t.classList.contains('on') || t.classList.contains('sel'))), n = tabs[(i + (down(BTN.RB) ? 1 : tabs.length - 1)) % tabs.length]; n.click(); } }
      P.edges.clear(); return;
    }
    setFocus(null);
    if (!G || G.mode !== 'play') return;
    if (down(BTN.START)) { onStart && onStart(); return; }
    if (down(BTN.BACK)) { key('Tab'); return; }
    for (const [i, e] of [[BTN.A, 'use'], [BTN.B, 'dodge'], [BTN.X, 'spell'], [BTN.Y, 'pot'], [BTN.UP, 'fire'], [BTN.DOWN, 'heal'], [BTN.LEFT, 'potMp'], [BTN.RIGHT, 'swap'], [BTN.R3, 'ab:cleave']]) if (down(i)) P.edges.add(e);
    if (down(BTN.L3)) P.sprint = !P.sprint;
    const atk = b[BTN.RB] || b[BTN.RT], atkWas = was[BTN.RB] || was[BTN.RT]; if (atk && !atkWas) P.edges.add('atkDown'); if (!atk && atkWas) P.edges.add('atkUp');
    const blk = b[BTN.LB] || b[BTN.LT], blkWas = was[BTN.LB] || was[BTN.LT]; if (blk !== blkWas) P.edges.add(blk ? 'blkDown' : 'blkUp');
    P.axes = g.axes.slice();
  }
  requestAnimationFrame(frame);

  // called by the game every frame (HOST.input) right after it reads the keyboard
  function drive(inp, cam, dt) {
    const a = P.axes; if (!a || P.last !== 'pad') { P.edges.clear(); return; }
    const S = settings(), lx = ax(a[0] || 0), ly = ax(a[1] || 0), rx = ax(a[2] || 0), ry = ax(a[3] || 0), m = Math.hypot(lx, ly);
    if (m > 0) { inp.f = -ly; inp.r = lx; inp.sprint = P.sprint && m > .55; } else { if (P.sprint) P.sprint = false; inp.sprint = false; }
    const k = (S.padSens || 1) * (S.sens || 1);
    if (rx || ry) { cam.yaw -= rx * Math.abs(rx) * 3.0 * dt * k; cam.pitch = Math.max(-.5, Math.min(.85, cam.pitch + ry * Math.abs(ry) * 1.9 * dt * k * (S.padInvertY ? -1 : 1))); }
    for (const e of P.edges) {
      if (e === 'atkDown') { inp.atkDown = true; inp.atkT = 0; inp.heavyFired = false; }
      else if (e === 'atkUp') { if (inp.atkDown && !inp.heavyFired) inp.light = true; inp.atkDown = false; }
      else if (e === 'blkDown') inp.block = true; else if (e === 'blkUp') inp.block = false;
      else if (e.startsWith('ab:')) inp.ab = e.slice(3);   // hotbar ability (R3 = Cleave)
      else inp[e] = true;
    }
    P.edges.clear();
  }
  return { drive, state: () => ({ connected: P.connected, mode: P.last, sprint: P.sprint }), setFocus, move, press, candidates };
}
