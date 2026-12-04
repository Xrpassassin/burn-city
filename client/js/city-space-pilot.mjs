const KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA',
  'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Space']);

export function installPilot(hud) {
  const panel = hud.querySelector('#bcSpPilot');
  const stick = panel.querySelector('#bcSpStick');
  const throttle = panel.querySelector('#bcSpThrottle');
  const waypoint = panel.querySelector('#bcSpWaypoint');
  const dock = panel.querySelector('#bcSpDock');
  const cue = panel.querySelector('#bcSpCue');
  const keys = new Set(), actions = new Map();
  let stickId = null, x = 0, y = 0;
  function steer(nx, ny) {
    x = nx;
    y = ny;
    stick.style.setProperty('--sx', `${x * 34}%`);
    stick.style.setProperty('--sy', (-y * 34) + '%');
  }
  function clear() {
    keys.clear();
    actions.clear();
    stickId = null;
    steer(0, 0);
  }
  function move(event) {
    const box = stick.getBoundingClientRect();
    const nx = (event.clientX - box.left) / (box.width / 2) - 1;
    const ny = 1 - (event.clientY - box.top) / (box.height / 2);
    const length = Math.max(1, Math.hypot(nx, ny));
    steer(nx / length, ny / length);
  }
  stick.addEventListener('pointerdown', event => {
    if (stickId !== null || event.button !== 0) return;
    stickId = event.pointerId;
    stick.setPointerCapture(stickId);
    move(event);
  });
  stick.addEventListener('pointermove', event => { if (stickId === event.pointerId) move(event); });
  for (const button of panel.querySelectorAll('[data-pilot]')) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      actions.set(event.pointerId, button.dataset.pilot);
    });
  }
  panel.addEventListener('keyup', event => {
    if (event.target.matches('[data-pilot]') && [' ', 'Enter'].includes(event.key)) actions.delete(event.target);
  });
  panel.addEventListener('keydown', event => {
    if (event.target.matches('[data-pilot]') && [' ', 'Enter'].includes(event.key)) actions.set(event.target, event.target.dataset.pilot);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) panel.addEventListener(name, event => {
    actions.delete(event.pointerId);
    if (stickId === event.pointerId) {
      stickId = null;
      steer(0, 0);
    }
  });
  addEventListener('keydown', event => {
    if (panel.hidden || !KEYS.has(event.code) || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest?.('input, textarea, select, button, a, [contenteditable]')) return;
    keys.add(event.code);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  addEventListener('keyup', event => keys.delete(event.code), true);
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  panel.addEventListener('focusout', event => actions.delete(event.target));
  const on = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    read: () => ({
      x: x + on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'),
      y: y + on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS'),
      roll: on('KeyE') - on('KeyQ'),
      throttle: Number(throttle.value) / 100,
      boost: on('ShiftLeft', 'ShiftRight') || [...actions.values()].includes('boost'),
      brake: on('Space') || [...actions.values()].includes('brake')
    }),
    show(visible) { panel.hidden = !visible; if (!visible) clear(); },
    setWaypoints(entries) {
      waypoint.replaceChildren(...entries.map(({ id, label }) => new Option(label, id)));
    },
    get waypoint() { return waypoint.value; },
    reset() { throttle.value = '55'; waypoint.selectedIndex = 0; dock.hidden = true; },
    update(message, canDock) {
      if (cue.textContent !== message) cue.textContent = message;
      dock.hidden = !canDock;
    },
    dock
  };
}
