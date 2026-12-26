// CB1 pilot controls (free flight in the City sky and open space). Everything here can be held at the same time:
// desktop — WASD/arrows steer, Q/G roll, C/Z throttle up/down (and the mouse wheel), Shift boost (thrust), X brake, Space brake (or FIRE while Space War is
// flying), F fire, left mouse held on the view = fire + mouse aim (offset from the screen centre steers);
// phones — left stick steers, Boost/Brake are hold buttons, Auto latches thrust, Space War's FIRE is its own hold
// button: every control tracks its own pointer id, so any combination of fingers works and lifts in any order.
// Nothing stays stuck: pointerup/cancel/lostpointercapture, touchcancel, blur, visibilitychange, pagehide and
// show(false) (undock, sheets via window.__flightRelease) all release held input.
import { createHeld } from './flight-input-core.mjs';
import { FLIGHT_ACTIONS, matchesSpaceKey, spaceSettings, analogSpaceAim, SPACE_SETTINGS_EVENT } from './space-control-settings.mjs';

const warFlying = () => document.body.classList.contains('bc-sw-on');

export function installPilot(hud) {
  const panel = hud.querySelector('#bcSpPilot');
  const stick = panel.querySelector('#bcSpStick');
  const throttle = panel.querySelector('#bcSpThrottle');
  const waypoint = panel.querySelector('#bcSpWaypoint');
  const dock = panel.querySelector('#bcSpDock');
  const cue = panel.querySelector('#bcSpCue');
  const power = panel.querySelector('.pilot-power div');
  // optional auto-thrust (latched boost); Brake cancels it
  const auto = document.createElement('button'); auto.type = 'button'; auto.dataset.toggle = 'auto'; auto.textContent = 'Auto'; auto.setAttribute('aria-pressed', 'false'); auto.setAttribute('aria-label', 'Auto-thrust');
  power.append(auto);
  const held = createHeld();   // pointer id -> action ('boost' | 'brake' | 'stick'), plus keys
  let stickId = null, x = 0, y = 0, autoOn = false;
  let mouse = null;            // { id, x, y } while the left mouse is held on the view (desktop)
  function steer(nx, ny) {
    x = nx; y = ny;
    stick.style.setProperty('--sx', `${x * 34}%`);
    stick.style.setProperty('--sy', (-y * 34) + '%');
  }
  function setAuto(on) { autoOn = !!on; auto.setAttribute('aria-pressed', String(autoOn)); auto.classList.toggle('on', autoOn); }
  function clear() {
    held.clear(); stickId = null; mouse = null; steer(0, 0);
    for (const b of panel.querySelectorAll('[data-pilot].on')) b.classList.remove('on');
  }
  // dead-zone + response curve: small thumb wobble does nothing, fine control near the centre, full at the rim
  const curve = v => { const a = Math.abs(v); return a < .1 ? 0 : Math.sign(v) * Math.pow((a - .1) / .9, 1.5); };
  function move(event) {
    const box = stick.getBoundingClientRect();
    const nx = (event.clientX - box.left) / (box.width / 2) - 1;
    const ny = 1 - (event.clientY - box.top) / (box.height / 2);
    const length = Math.max(1, Math.hypot(nx, ny));
    steer(curve(nx / length), curve(ny / length));
  }
  const capture = (el, id) => { try { el.setPointerCapture(id); } catch {} };
  stick.addEventListener('pointerdown', event => {
    event.preventDefault(); event.stopPropagation();
    if (stickId !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    stickId = event.pointerId; capture(stick, stickId); move(event);
  });
  stick.addEventListener('pointermove', event => { if (stickId === event.pointerId) move(event); });
  for (const button of panel.querySelectorAll('[data-pilot]')) {
    button.addEventListener('pointerdown', event => {
      event.preventDefault(); event.stopPropagation();
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      capture(button, event.pointerId);
      held.press(event.pointerId, button.dataset.pilot); button.classList.add('on');
      if (button.dataset.pilot === 'brake') setAuto(false);
    });
  }
  auto.addEventListener('pointerdown', e => { e.stopPropagation(); });
  auto.addEventListener('click', e => { e.stopPropagation(); setAuto(!autoOn); });
  const release = event => {
    held.lift(event.pointerId);
    for (const b of panel.querySelectorAll('[data-pilot].on')) if (!held.has(b.dataset.pilot)) b.classList.remove('on');
    if (stickId === event.pointerId) { stickId = null; steer(0, 0); }
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) panel.addEventListener(name, release);
  // a touch cancelled by the OS (incoming call, gesture) can skip pointercancel on some WebKit builds
  panel.addEventListener('touchcancel', () => clear(), { passive: true });
  panel.addEventListener('touchend', e => { if (!e.touches.length) { held.liftAllPointers(); stickId = null; steer(0, 0); for (const b of panel.querySelectorAll('[data-pilot].on')) b.classList.remove('on'); } }, { passive: true });
  panel.addEventListener('keyup', event => {
    if (event.target.matches('[data-pilot]') && [' ', 'Enter'].includes(event.key)) held.lift('k:' + event.target.dataset.pilot);
  });
  panel.addEventListener('keydown', event => {
    if (event.target.matches('[data-pilot]') && [' ', 'Enter'].includes(event.key)) held.press('k:' + event.target.dataset.pilot, event.target.dataset.pilot);
  });
  addEventListener('keydown', event => {
    if (panel.hidden || event.defaultPrevented || document.body.classList.contains('gm-open') || document.body.classList.contains('bc-cap-in') ||
        !FLIGHT_ACTIONS.some(a=>matchesSpaceKey(a,event.code)) || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest?.('input:not([type=range]), textarea, select, [contenteditable]') ||   // a focused throttle slider must not eat WASD
        event.code==='Space'&&event.target.closest?.('button,a')) return;
    held.key(event.code, true);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  addEventListener('keyup', event => held.key(event.code, false), true);
  // desktop mouse: hold the left button on the 3D view to fire, and aim by moving the pointer away from the centre
  const view = () => window.__city?.R?.domElement;
  addEventListener('pointerdown', event => {
    if (panel.hidden || document.body.classList.contains('gm-open') || event.pointerType !== 'mouse' || event.button !== 0 || event.target !== view()) return;
    mouse = { id: event.pointerId, x: event.clientX, y: event.clientY };
    capture(event.target, event.pointerId);
    event.stopImmediatePropagation();
  }, true);
  addEventListener('pointermove', event => { if (mouse && event.pointerId === mouse.id) { mouse.x = event.clientX; mouse.y = event.clientY; } }, true);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(name, event => { if (mouse && event.pointerId === mouse.id) mouse = null; }, true);
  addEventListener('blur', clear);
  addEventListener('pagehide', clear);
  addEventListener(SPACE_SETTINGS_EVENT,clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  panel.addEventListener('focusout', event => { if (event.target.matches?.('[data-pilot]')) held.lift('k:' + event.target.dataset.pilot); });
  const on = (s,action) => Number(s.bindings[action].some(code => held.keyDown(code)));
  // throttle: C/Z (rebindable) ramp it while held, the wheel steps it; both work while WASD/boost are held
  const THROTTLE_RATE = 70;   // % per second while a throttle key is held
  let lastRead = 0;
  const setThrottle = v => { throttle.value = String(Math.max(0, Math.min(100, Math.round(v)))); };
  addEventListener('wheel', event => {
    if (panel.hidden || document.body.classList.contains('gm-open') || event.target !== view()) return;
    setThrottle(Number(throttle.value) - Math.sign(event.deltaY) * 8); event.preventDefault();
  }, { passive: false, capture: true });
  throttle.addEventListener('pointerup', () => throttle.blur());   // keys go back to flying after a slider drag
  function mouseAim() {
    if (!mouse) return [0, 0];
    const k = Math.min(innerWidth, innerHeight) * .32;
    const ax = (mouse.x - innerWidth / 2) / k, ay = -(mouse.y - innerHeight / 2) / k;
    const dz = v => Math.abs(v) < .12 ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - .12) / .88);
    return [dz(ax), dz(ay)];
  }
  const api = {
    read: () => {
      if(document.body.classList.contains('gm-open'))return {x:0,y:0,roll:0,throttle:0,boost:false,brake:false,fire:false};
      const m=mouseAim(),war=warFlying(),s=spaceSettings(),[ax,ay]=analogSpaceAim(x+m[0],y+m[1],s);
      const now=performance.now(),dt=lastRead?Math.min(.5,(now-lastRead)/1000):0;lastRead=now;   /* wall clock: slow frames still ramp at THROTTLE_RATE */
      const dth=on(s,'throttleUp')-on(s,'throttleDown');if(dth)setThrottle(Number(throttle.value)+dth*THROTTLE_RATE*dt);
      return {
        x: ax + on(s,'right') - on(s,'left'),
        y: ay + on(s,'up') - on(s,'down'),
        roll: on(s,'rollRight') - on(s,'rollLeft'),
        throttle: Number(throttle.value) / 100,
        boost: !!(on(s,'boost') || held.has('boost') || autoOn),
        brake: !!(on(s,'brake') || (!war && matchesSpaceKey('fire','Space',s) && held.keyDown('Space')) || held.has('brake')),
        fire: !!(war && (on(s,'fire') || mouse)),
      };
    },
    show(visible) { panel.hidden = !visible; if (!visible) { clear(); setAuto(false); } },
    setWaypoints(entries) {
      waypoint.replaceChildren(...entries.map(({ id, label }) => new Option(label, id)));
    },
    get waypoint() { return waypoint.value; },
    select(id) { if ([...waypoint.options].some(o => o.value === id)) { waypoint.value = id; return true; } return false; },
    reset() { throttle.value = '55'; waypoint.selectedIndex = 0; dock.hidden = true; setAuto(false); },
    update(message, canDock) {
      if (cue.textContent !== message) cue.textContent = message;
      dock.hidden = !canDock;
    },
    clear,
    state: () => ({ stick: [x, y], held: held.list(), auto: autoOn, mouse: !!mouse }),
    dock
  };
  // sheets (npc chat, Station Log, fleet), undock and stage changes call this so nothing stays held
  const prev = window.__flightRelease;
  window.__flightRelease = () => { try { prev?.(); } catch {} clear(); };
  return api;
}
