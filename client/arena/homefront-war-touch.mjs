// Homefront: Zombie War — iPhone / touchscreen controls.
// Reuses the previous Homefront thumbstick curve (readZombieStick) and Burn City
// two-thumb layout: left stick moves, right-half drag looks, no Pointer Lock.
import { readZombieStick } from './zombie-stick.mjs';

const STICK_RADIUS = 56;
const LOOK_DEADZONE = 0;

export function wantsWarTouchControls(win = globalThis) {
  const nav = win.navigator;
  const mm = typeof win.matchMedia === 'function' ? win.matchMedia.bind(win) : null;
  if (mm && mm('(pointer: coarse)').matches) return true;
  if (mm && mm('(hover: none)').matches && (nav?.maxTouchPoints || 0) > 0) return true;
  return false;
}

function btn(id, label, extra = '') {
  return `<button type="button" class="hf-tbtn ${extra}" id="${id}" aria-label="${label}">${label}</button>`;
}

export function createWarTouchControls(app) {
  const enabled = wantsWarTouchControls();
  const state = {
    enabled,
    joy: { x: 0, y: 0 },
    sprint: false,
    autoSprint: false,
    tacOpen: false,
    crouch: false,
    jumpQueued: false,
    climb: false,
    dive: false,
    fire: false,
    ads: false,
    steady: false,
    lookId: null,
    joyId: null,
    joyOrigin: null,
  };

  if (!enabled || typeof document === 'undefined') {
    return {
      enabled: false,
      state,
      move: () => ({ x: 0, y: 0 }),
      mergeKeys: keys => keys,
      consumeJump: () => false,
      releaseAll() {},
      sync() {},
    };
  }

  document.body.classList.add('hf-touch-on');
  document.documentElement.classList.add('hf-touch-on');

  const root = document.createElement('div');
  root.id = 'hf-touch';
  root.setAttribute('aria-hidden', 'false');
  root.innerHTML = `
    <div id="hf-touch-top">
      ${btn('hf-t-menu', 'CAMP')}
      ${btn('hf-t-tac', 'TAC')}
      <div id="hf-tac-drawer" hidden>
        ${btn('hf-t-light', 'LIGHT')}
        ${btn('hf-t-drone', 'DRONE')}
        ${btn('hf-t-nade', 'NADE')}
        ${btn('hf-t-tool', 'TOOL')}
        ${btn('hf-t-siege', 'SIEGE')}
        <button type="button" class="hf-tbtn" id="hf-t-breach-tac" aria-label="BREACH" hidden>BREACH</button>
        ${btn('hf-t-build', 'BUILD')}
        ${btn('hf-t-autofire', 'AUTO ON')}
      </div>
    </div>
    <div id="hf-joy" aria-label="Movement joystick"><i id="hf-knob"></i></div>
    <div id="hf-touch-left-actions">
      ${btn('hf-t-jump', 'JUMP')}
      ${btn('hf-t-crouch', 'CROUCH')}
    </div>
    <div id="hf-touch-right-actions">
      ${btn('hf-t-reload', 'RELOAD')}
      ${btn('hf-t-ads', 'ADS', 'hold')}
      ${btn('hf-t-fire', 'FIRE', 'fire hold')}
      ${btn('hf-t-cycle', 'CYCLE')}
      ${btn('hf-t-rotate', 'ROTATE')}
      ${btn('hf-t-bomb', 'BOMB')}
    </div>
    <div id="hf-scope-controls" hidden>
      ${btn('hf-t-scope-zoom', '4×')}
      ${btn('hf-t-scope-steady', 'STEADY', 'hold')}
    </div>
    ${btn('hf-t-use', 'USE', 'ctx')}
    <button type="button" class="hf-tbtn ctx" id="hf-t-breach" aria-label="BREACH" hidden>BREACH</button>
  `;
  root.hidden = true;
  // Field-Tac: mark pads that carry a custom inline-SVG icon mask (see homefront.html).
  for (const id of ['hf-t-menu','hf-t-tac','hf-t-light','hf-t-drone','hf-t-nade','hf-t-tool','hf-t-siege','hf-t-breach-tac','hf-t-build','hf-t-autofire','hf-t-jump','hf-t-crouch','hf-t-reload','hf-t-ads','hf-t-fire','hf-t-use','hf-t-breach','hf-t-scope-steady']) {
    root.querySelector('#' + id)?.classList.add('hf-ico');
  }
  document.body.appendChild(root);

  const joyEl = root.querySelector('#hf-joy');
  const knobEl = root.querySelector('#hf-knob');
  const canvas = app.renderer?.domElement;

  const stop = e => { e.preventDefault(); e.stopPropagation(); };

  const setKnob = (dx, dy) => {
    const stick = readZombieStick(dx, dy, STICK_RADIUS);
    // Screen Y grows downward; Homefront move uses +y as forward.
    state.joy = { x: stick.x, y: -stick.y };
    // Auto-sprint: pushing the stick past ~78% forward engages sprint (COD Mobile style).
    const mag = Math.hypot(state.joy.x, state.joy.y);
    state.autoSprint = state.joy.y >= 0.78 && mag >= 0.78 && !app.inTruck && !app.activeVehicleId;
    joyEl.classList.toggle('sprinting', state.autoSprint);
    knobEl.style.transform = `translate(${stick.knobX * 34}px, ${stick.knobY * 34}px)`;
  };

  const clearJoy = () => {
    state.joyId = null;
    state.joyOrigin = null;
    state.joy = { x: 0, y: 0 };
    state.autoSprint = false;
    knobEl.style.transform = '';
    joyEl.classList.remove('active', 'sprinting');
  };

  const releaseAll = () => {
    clearJoy();
    state.lookId = null;
    state.sprint = false;
    state.autoSprint = false;
    state.climb = false;
    state.dive = false;
    state.fire = false;
    state.ads = false;
    state.steady = false;
    state.jumpQueued = false;
    app.mouseDown = false;
    app.adsDown = false;
    root.querySelectorAll('.hf-tbtn.on').forEach(el => el.classList.remove('on'));
  };

  const hold = (el, onDown, onUp) => {
    if (!el) return;
    const down = e => {
      stop(e);
      try { el.setPointerCapture(e.pointerId); } catch {}
      el.classList.add('on');
      onDown(e);
    };
    const up = e => {
      if (e) e.stopPropagation();
      if (el.id !== 'hf-t-crouch' || !state.crouch) el.classList.remove('on');
      onUp && onUp(e);
    };
    el.addEventListener('pointerdown', down);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, up);
    el.addEventListener('click', e => e.stopPropagation());
  };

  const tap = (el, fn) => {
    if (!el) return;
    el.addEventListener('pointerdown', e => { stop(e); });
    el.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); fn(); });
  };

  const beginJoy = (e, origin) => {
    if (state.joyId !== null) return;
    state.joyId = e.pointerId;
    state.joyOrigin = origin;
    joyEl.classList.add('active');
    try { (e.currentTarget || joyEl).setPointerCapture?.(e.pointerId); } catch {}
    setKnob(e.clientX - origin.x, e.clientY - origin.y);
  };

  joyEl.addEventListener('pointerdown', e => {
    stop(e);
    const rect = joyEl.getBoundingClientRect();
    beginJoy(e, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  });
  joyEl.addEventListener('pointermove', e => {
    if (e.pointerId !== state.joyId || !state.joyOrigin) return;
    setKnob(e.clientX - state.joyOrigin.x, e.clientY - state.joyOrigin.y);
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    joyEl.addEventListener(n, e => { if (e.pointerId === state.joyId) clearJoy(); });
  }

  const lookSens = () => 0.0056 * (app.getLookSensitivityScale?.() ?? 1);

  const onCanvasDown = e => {
    if (!app.deployed) return;
    if (e.pointerType === 'mouse') return;
    const t = e.target;
    if (t && t.closest && t.closest('#hf-touch, #deploy-overlay, button, a')) return;
    stop(e);
    app.audio?.unlock?.();
    if (e.clientX < window.innerWidth * 0.42 && state.joyId === null) {
      beginJoy(e, { x: e.clientX, y: e.clientY });
      return;
    }
    if (state.lookId === null) {
      state.lookId = e.pointerId;
      state.lookX = e.clientX;
      state.lookY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
  };
  const onCanvasMove = e => {
    if (e.pointerId === state.joyId && state.joyOrigin) {
      setKnob(e.clientX - state.joyOrigin.x, e.clientY - state.joyOrigin.y);
      return;
    }
    if (e.pointerId !== state.lookId || !app.deployed) return;
    const dx = e.clientX - state.lookX;
    const dy = e.clientY - state.lookY;
    state.lookX = e.clientX;
    state.lookY = e.clientY;
    if (Math.hypot(dx, dy) <= LOOK_DEADZONE) return;
    const sens = lookSens();
    app.yaw -= dx * sens;
    app.pitch = Math.max(-1.25, Math.min(1.25, app.pitch - dy * sens));
  };
  const onCanvasUp = e => {
    if (e.pointerId === state.joyId) clearJoy();
    if (e.pointerId === state.lookId) state.lookId = null;
  };

  if (canvas) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onCanvasDown);
    canvas.addEventListener('pointermove', onCanvasMove);
    window.addEventListener('pointermove', onCanvasMove);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(n, onCanvasUp);
      window.addEventListener(n, onCanvasUp);
    }
  }

  hold(root.querySelector('#hf-t-ads'), () => {
    state.ads = true;
    app.adsDown = true;
    if (app.activeVehicleId) {
      const av = app.vehicleMgr.vehicles.get(app.activeVehicleId);
      if (av && av.type === 'aircraft') app.dropAircraftBomb(av);
    }
  }, () => { state.ads = false; app.adsDown = false; state.steady = false; });
  hold(root.querySelector('#hf-t-fire'), () => {
    if (app.tycoon?.active) {
      app.attemptWeaponFire?.();
      state.fire = false;
      app.mouseDown = false;
      root.querySelector('#hf-t-fire')?.classList.remove('on');
      return;
    }
    state.fire = true;
    app.mouseDown = true;
    app.primaryFire();
  }, () => { state.fire = false; app.mouseDown = false; });

  hold(root.querySelector('#hf-t-jump'), () => {
    const av = app.activeVehicleId && app.vehicleMgr.vehicles.get(app.activeVehicleId);
    if (av && av.type === 'aircraft') state.climb = true;
    else state.jumpQueued = true;
  }, () => { state.climb = false; });

  tap(root.querySelector('#hf-t-crouch'), () => {
    const av = app.activeVehicleId && app.vehicleMgr.vehicles.get(app.activeVehicleId);
    if (av && av.type === 'aircraft') return;
    state.crouch = !state.crouch;
    root.querySelector('#hf-t-crouch').classList.toggle('on', state.crouch);
    root.querySelector('#hf-t-crouch').textContent = state.crouch ? 'STAND' : 'CROUCH';
  });
  hold(root.querySelector('#hf-t-crouch'), () => {
    const av = app.activeVehicleId && app.vehicleMgr.vehicles.get(app.activeVehicleId);
    if (av && av.type === 'aircraft') state.dive = true;
  }, () => { state.dive = false; });

  tap(root.querySelector('#hf-t-reload'), () => {
    if (app.toolActive && app.cls === 'engineer') {
      app.cycleFort?.(1);
    } else app.startReload();
  });
  tap(root.querySelector('#hf-t-nade'), () => app.useSecondary());
  tap(root.querySelector('#hf-t-tool'), () => app.toggleTool());
  const scopeControls = root.querySelector('#hf-scope-controls');
  const scopeZoom = root.querySelector('#hf-t-scope-zoom');
  const scopeSteady = root.querySelector('#hf-t-scope-steady');
  // Use pointer-down for reliable multi-touch while the other finger holds ADS.
  scopeZoom.addEventListener('pointerdown', e => {
    stop(e);
    app.cycleScopeZoom?.(1, true);
  });
  scopeZoom.addEventListener('click', e => {
    e.stopPropagation();
    e.preventDefault();
    // Keyboard/assistive activation has no preceding pointer event.
    if (e.detail === 0) app.cycleScopeZoom?.(1, true);
  });
  hold(scopeSteady, () => { state.steady = true; }, () => { state.steady = false; });

  tap(root.querySelector('#hf-t-use'), () => {
    app.interact();
  });
  tap(root.querySelector('#hf-t-cycle'), () => app.cycleFort?.(1));
  tap(root.querySelector('#hf-t-rotate'), () => app.rotateFort?.(Math.PI / 4));
  tap(root.querySelector('#hf-t-bomb'), () => app.useSecondary());
  tap(root.querySelector('#hf-t-menu'), () => app.toggleCampOverlay());
  tap(root.querySelector('#hf-t-light'), () => app.toggleFlashlight?.());
  tap(root.querySelector('#hf-t-class'), () => app.cycleClass?.());
  tap(root.querySelector('#hf-t-siege'), () => {
    if (app.bleeding) { app.useBandageAction(); return; }
    app.triggerBloodMoonSiege();
  });
  tap(root.querySelector('#hf-t-fab'), () => app.cycleBlueprint?.());

  const drawer = root.querySelector('#hf-tac-drawer');
  const tacBtn = root.querySelector('#hf-t-tac');
  const setTac = open => {
    state.tacOpen = !!open;
    if (drawer) drawer.hidden = !state.tacOpen;
    tacBtn?.classList.toggle('on', state.tacOpen);
    tacBtn?.setAttribute('aria-expanded', String(state.tacOpen));
  };
  tap(tacBtn, () => setTac(!state.tacOpen));
  app._closeTac = () => setTac(false);
  if (drawer) {
    // Any action inside the drawer closes it again.
    // Capture phase: the tap() handlers stop click propagation on the buttons.
    drawer.addEventListener('click', () => setTac(false), true);
  }
  tap(root.querySelector('#hf-t-drone'), () => app.toggleReconDrone?.());
  tap(root.querySelector('#hf-t-breach'), () => app.plantBreachCharge?.());
  tap(root.querySelector('#hf-t-breach-tac'), () => app.plantBreachCharge?.());
  tap(root.querySelector('#hf-t-build'), () => app.tycoon?.toggle());
  const autoBtn = root.querySelector('#hf-t-autofire');
  const syncAutoBtn = () => {
    if (!autoBtn) return;
    const on = !!app.autoFireEnabled;
    autoBtn.textContent = on ? 'AUTO ON' : 'AUTO OFF';
    autoBtn.classList.toggle('on', on);
    autoBtn.setAttribute('aria-pressed', String(on));
    autoBtn.setAttribute('aria-label', on ? 'Auto-fire on' : 'Auto-fire off');
  };
  syncAutoBtn();
  tap(autoBtn, () => { app.setAutoFire?.(!app.autoFireEnabled); syncAutoBtn(); });
  // Tapping the world closes the TAC drawer.
  canvas?.addEventListener('pointerdown', () => { if (state.tacOpen) setTac(false); });

  const prompt = document.getElementById('interact-prompt');
  if (prompt) {
    prompt.style.pointerEvents = 'auto';
    prompt.addEventListener('pointerdown', e => e.stopPropagation());
    prompt.addEventListener('click', e => {
      e.stopPropagation();
      if (prompt.classList.contains('show')) app.interact();
    });
  }

  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  window.addEventListener('touchcancel', releaseAll, { passive: true });
  window.addEventListener('pointercancel', e => {
    if (e.pointerId === state.joyId) clearJoy();
    if (e.pointerId === state.lookId) state.lookId = null;
  });

  const sync = () => {
    const show = !!app.deployed;
    root.hidden = !show;
    const scoped = !!(show && app._isScopedAiming?.());
    if (scopeControls.hidden === scoped) scopeControls.hidden = !scoped;
    if (!scoped) {
      state.steady = false;
      scopeSteady.classList.remove('on');
    } else {
      const level = app._scopeLevel();
      const label = level.zoom + '×';
      if (scopeZoom.textContent !== label) {
        scopeZoom.textContent = label;
        scopeZoom.setAttribute('aria-label', 'Scope zoom ' + label + '. Tap to change magnification');
      }
      scopeSteady.classList.toggle('on', !!app.holdingBreath);
    }
    root.classList.toggle('in-vehicle', !!(app.inTruck || app.activeVehicleId));
    root.classList.toggle('in-truck', !!app.inTruck);
    root.classList.toggle('on-arty', !!app.onArtillery);
    const siegeBtn = root.querySelector('#hf-t-siege');
    if (siegeBtn) {
      siegeBtn.textContent = app.bleeding ? 'HEAL' : 'SIEGE';
      siegeBtn.style.borderColor = app.bleeding ? '#ff6a61' : '';
    }
    const av = app.activeVehicleId ? app.vehicleMgr.vehicles.get(app.activeVehicleId) : null;
    root.classList.toggle('in-air', !!(av && av.type === 'aircraft'));
    root.classList.toggle('build-mode', !!(app.toolActive && app.cls === 'engineer'));
    root.classList.toggle('medic-mode', app.cls === 'medic');
    root.classList.toggle('scout-mode', app.cls === 'scout');
    const nade = root.querySelector('#hf-t-nade');
    if (nade) nade.textContent = app.cls === 'scout' ? 'FLARE' : (av && av.type === 'aircraft' ? 'BOMB' : 'NADE');
    const fire = root.querySelector('#hf-t-fire');
    if (fire) fire.textContent = app.onArtillery ? 'SHELL' : (app.toolActive && app.cls === 'engineer' ? 'BUILD' : (app.toolActive && app.cls === 'medic' ? 'HEAL' : 'FIRE'));
    const ads = root.querySelector('#hf-t-ads');
    if (ads) ads.textContent = av && av.type === 'aircraft' ? 'BOMB' : (app.cls === 'scout' ? 'SCOPE' : 'ADS');
    const jump = root.querySelector('#hf-t-jump');
    if (jump) jump.textContent = av && av.type === 'aircraft' ? 'CLIMB' : 'JUMP';
    const crouch = root.querySelector('#hf-t-crouch');
    if (crouch && av && av.type === 'aircraft') crouch.textContent = 'DIVE';
    else if (crouch) crouch.textContent = state.crouch ? 'STAND' : 'CROUCH';
    const reloadBtn = root.querySelector('#hf-t-reload');
    const ammoEl = document.getElementById('hud-ammo');
    if (reloadBtn && ammoEl && !(app.toolActive && app.cls === 'engineer')) {
      const ammoTxt = (ammoEl.textContent || '').replace(/\s+/g, '');
      const label = 'RELOAD <small class="hf-ammo">' + ammoTxt + '</small>';
      if (reloadBtn.dataset.ammo !== ammoTxt) { reloadBtn.innerHTML = label; reloadBtn.dataset.ammo = ammoTxt; }
    } else if (reloadBtn && reloadBtn.dataset.ammo) {
      reloadBtn.textContent = 'CYCLE';
      delete reloadBtn.dataset.ammo;
    }
    const droneBtn = root.querySelector('#hf-t-drone');
    if (droneBtn) {
      droneBtn.textContent = app.droneActive ? 'EXIT' : 'DRONE';
      droneBtn.classList.toggle('on', !!app.droneActive);
    }
    const inVeh = !!(app.inTruck || app.activeVehicleId || app.onArtillery);
    const use = root.querySelector('#hf-t-use');
    const promptEl = document.getElementById('interact-prompt');
    const promptOn = !!(promptEl && promptEl.classList.contains('show'));
    if (use) {
      use.textContent = inVeh ? 'EXIT' : 'USE';
      use.classList.toggle('show', promptOn || inVeh);
    }
    const canBreach = !!(show && !inVeh && !app.droneActive && !app.campOpen && !app.tycoon?.active && app._findNearestRivalFort?.(4.8));
    for (const id of ['#hf-t-breach', '#hf-t-breach-tac']) {
      const breach = root.querySelector(id);
      if (!breach) continue;
      breach.hidden = !canBreach;
      breach.classList.toggle('show', canBreach);
      breach.setAttribute('aria-hidden', String(!canBreach));
    }
    const tacBuild = root.querySelector('#hf-t-build');
    if (tacBuild) {
      const canBuild = !!(show && app.tycoon?.insideOwnPlot() && !inVeh && !app.droneActive && !app.campOpen);
      tacBuild.hidden = !canBuild;
      tacBuild.textContent = app.tycoon?.active ? 'EXIT BUILD' : 'BUILD';
    }
    root.classList.toggle('in-drone', !!app.droneActive);
    if (!show && state.tacOpen) setTac(false);
  };

  return {
    enabled: true,
    state,
    move: () => state.joy,
    mergeKeys(keys) {
      const out = { ...keys };
      if (state.joy.y > 0.18) out.KeyW = true;
      if (state.joy.y < -0.18) out.KeyS = true;
      if (state.joy.x > 0.18) out.KeyD = true;
      if (state.joy.x < -0.18) out.KeyA = true;
      if (state.sprint || state.autoSprint) out.ShiftLeft = true;
      if (state.crouch) out.KeyC = true;
      if (state.climb) out.Space = true;
      if (state.dive) out.KeyC = true;
      return out;
    },
    consumeJump() {
      const j = state.jumpQueued;
      state.jumpQueued = false;
      return j;
    },
    releaseAll,
    sync,
  };
}
