// Browser fit for the Ruin / Dawnmere RPG: the parts that make one page behave well on phones AND PCs.
//   adaptive quality  : frame-time governor; steps DPR down, then the bloom pass off, then the grass fade radius in,
//                       and back up when there is headroom. Never above the tier's DPR cap (mobile perf caps hold), no
//                       shader recompiles (pass.enabled, a uniform, render-target size only). ?aq=0 off, ?aq=1 force on
//                       (it stays off on software WebGL such as SwiftShader, so CI screenshots don't change).
//   context loss      : save now; reload once the GPU is back (or after 3 s) and the tab is visible. ?ctxloss=0 off.
//   save on hide      : persist when the tab goes hidden / the page freezes (phones kill background tabs).
//   gamepad           : gamepad.mjs is imported only on the first 'gamepadconnected'.
//   fullscreen + help : a fullscreen toggle where the API exists, and a short controls card (? / F1 on a keyboard).
// Hooks from game.js: createBrowserFit({...}) once after the renderer; bf.frame(dt) every frame; bf.onVale() after a
// realm change; bf.drive(inp, cam, dt) after the keyboard is read. Debug: window.__ruinG.bf.state().
const qs = () => new URLSearchParams((globalThis.location && location.search) || '');

// ---------- adaptive quality: pure governor (node-testable) ----------
// levels: 0 full, 1 DPR ×.85, 2 DPR ×.72, 3 + bloom off, 4 + grass fade ×.75, 5 + grass fade ×.55
export const AQ_LEVELS = [
  { dpr: 1, bloom: true, fade: 1 }, { dpr: .85, bloom: true, fade: 1 }, { dpr: .72, bloom: true, fade: 1 },
  { dpr: .72, bloom: false, fade: 1 }, { dpr: .72, bloom: false, fade: .75 }, { dpr: .72, bloom: false, fade: .55 }];
export function createGovernor({ slowMs = 22, fastMs = 18.2, win = 2, downHold = 2.5, upHold = 10, max = AQ_LEVELS.length - 1 } = {}) {
  const S = { level: 0, acc: 0, n: 0, t: 0, cool: 0, good: 0, upWait: upHold, changes: 0, avg: 0, lastUp: -1e9, clock: 0, spikes: 0 };
  // feed real frame times (s); returns the new level when it changes, else null
  S.feed = (dt) => {
    S.clock += dt; if (S.cool > 0) { S.cool -= dt; return null; }
    if (!(dt > 0)) return null;
    // a lone long frame (tab switch, a shader link, GC) is not the frame rate; three in a row is a slow device (count it at 100 ms)
    if (dt > .25) { if (++S.spikes < 3) return null; dt = .1; } else S.spikes = 0;
    S.acc += dt; S.n++; S.t += dt; if (S.t < win) return null;
    const avg = S.acc / S.n * 1000; S.avg = avg; S.acc = S.n = S.t = 0;
    if (avg > slowMs && S.level < max) { S.level++; S.cool = downHold; S.good = 0; S.changes++;
      // dropped again soon after a step up: wait twice as long before the next try (no ping-pong)
      if (S.clock - S.lastUp < 30) S.upWait = Math.min(120, S.upWait * 2); return S.level; }
    if (avg < fastMs && S.level > 0) { S.good += win; if (S.good >= S.upWait) { S.level--; S.good = 0; S.cool = downHold; S.changes++; S.lastUp = S.clock; return S.level; } }
    else S.good = 0;
    return null;
  };
  S.hold = (s = 4) => { S.cool = Math.max(S.cool, s); S.acc = S.n = S.t = 0; };
  return S;
}
export const softwareGL = (str) => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(str || ''));

export function createBrowserFit({ G, renderer, getComposer, bloom, canvas, persist, UI, touch }) {
  const Q = qs(), doc = document, BF = { G };
  // ---------- adaptive quality
  let glName = ''; try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); glName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { }
  const aqQ = Q.get('aq'), AQ = aqQ === '1' || (aqQ !== '0' && !softwareGL(glName));
  const baseDpr = renderer.getPixelRatio(), minDpr = Math.min(baseDpr, touch ? .75 : 1);
  const gov = createGovernor(); let applied = 0;
  function apply(level) {
    const L = AQ_LEVELS[level], comp = getComposer && getComposer();
    const dpr = Math.max(minDpr, Math.min(baseDpr, +(baseDpr * L.dpr).toFixed(3)));
    if (Math.abs(renderer.getPixelRatio() - dpr) > 1e-3) { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); if (comp) { comp.setPixelRatio(dpr); comp.setSize(innerWidth, innerHeight); } }
    if (bloom) bloom.enabled = L.bloom;
    const d = G.vale && G.vale.dress; if (d && d.setFade) d.setFade(L.fade);
    applied = level;
  }
  BF.setLevel = l => { gov.level = Math.max(0, Math.min(AQ_LEVELS.length - 1, l | 0)); apply(gov.level); return BF.state(); };
  // ---------- save on hide / freeze
  const saveNow = why => { try { if (G.mode === 'play' && G.save && G.save.hero) { persist(); BF.saves = (BF.saves || 0) + 1; BF.lastSave = why; } } catch (e) { } };
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) saveNow('hidden'); else gov.hold(3); });
  doc.addEventListener('freeze', () => saveNow('freeze'));
  // ---------- WebGL context loss
  let lost = false, restored = false, lostAt = 0, reloadT = 0;
  const CTX = Q.get('ctxloss') !== '0';
  const reload = () => { if (BF.noReload) { BF.wouldReload = true; return; } location.reload(); };
  const tryReload = () => { if (!lost) return; if (doc.hidden) return; reload(); };
  if (CTX && canvas) {
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault(); lost = true; lostAt = performance.now(); saveNow('ctxlost');
      note('The graphics were reset by the device. Your progress is saved, restoring…');
      clearTimeout(reloadT); reloadT = setTimeout(tryReload, 3000);
    }, false);
    // three.js re-creates its state on restore, but uploaded textures/geometry are gone: a reload from the save is the
    // reliable way back (the hero is saved where they stood)
    canvas.addEventListener('webglcontextrestored', () => { restored = true; tryReload(); }, false);
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden && lost) tryReload(); });
  }
  function note(text) { let n = doc.getElementById('bfNote'); if (!n) { n = doc.createElement('div'); n.id = 'bfNote'; doc.body.appendChild(n); } n.textContent = text; n.className = 'on'; }
  // ---------- gamepad (lazy)
  let padP = null; BF.pad = null;
  const PAD = Q.get('gamepad') !== '0';
  function loadPad() {
    if (padP || !PAD) return padP; padP = import('./gamepad.mjs').then(m => {
      BF.pad = m.createPad({ getG: () => G, settings: () => ({ sens: G.sens || 1, padSens: (G.save.settings && G.save.settings.padSens) || 1 }),
        onStart: () => { if (G.modal === 'menu') UI.close('menu'); else if (!G.modal) UI.menu('char'); },
        uiRoot: () => { if (!G.ready) return null; if (G.mode === 'create' || G.modal) return doc.getElementById('ovs'); return null; } });
      return BF.pad;
    }).catch(e => { console.warn('gamepad', e); padP = null; });
    return padP;
  }
  BF.loadPad = loadPad;
  if (PAD) { addEventListener('gamepadconnected', loadPad); try { if (navigator.getGamepads && [...navigator.getGamepads()].some(Boolean)) loadPad(); } catch (e) { } }
  BF.drive = (inp, cam, dt) => { if (BF.pad) BF.pad.drive(inp, cam, dt); };
  // ---------- hybrid devices (touchscreen laptops, iPads with a keyboard/trackpad, phones with a BT pad): a touch-capable
  // device still takes the keyboard and a real mouse, and the HUD follows the input in use (touch HUD on a touch, the
  // keyboard/mouse HUD on a key or a mouse click). Typing into a text field never switches it.
  const hybrid = !!touch && Q.get('hybrid') !== '0';
  BF.hybrid = hybrid;
  if (hybrid) {
    const setMode = m => { if (BF.input === m) return; BF.input = m; doc.body.classList.toggle('touch', m === 'touch'); };
    addEventListener('pointerdown', e => setMode(e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'kbm'), true);
    addEventListener('keydown', e => { const t = e.target; if (e.repeat || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) return; if (/^(Shift|Control|Alt|Meta|Tab|Escape)$/.test(e.key)) return; setMode('kbm'); }, true);
    BF.input = 'touch';
  }
  // ---------- fullscreen toggle + controls card
  const fsEl = doc.documentElement, canFS = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen) && Q.get('fsbtn') !== '0';
  const isFS = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
  BF.toggleFullscreen = () => {
    try { if (isFS()) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); else { const p = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl, { navigationUI: 'hide' }); p && p.catch && p.catch(() => { }); } } catch (e) { }
  };
  const bar = doc.createElement('div'); bar.id = 'bfBar';
  bar.innerHTML = (canFS ? '<button id="bfFull" title="Fullscreen" aria-label="Toggle fullscreen"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>' : '') + '<button id="bfHelp" title="Controls (F1)" aria-label="Controls">?</button>';
  const hud = doc.getElementById('hud'); (hud || doc.body).appendChild(bar);
  const fb = doc.getElementById('bfFull'); if (fb) fb.addEventListener('click', e => { e.stopPropagation(); BF.toggleFullscreen(); });
  doc.addEventListener('fullscreenchange', () => { if (fb) fb.classList.toggle('on', isFS()); });
  doc.getElementById('bfHelp').addEventListener('click', e => { e.stopPropagation(); BF.help(); });
  BF.help = () => {
    if (G.modal) return; if (doc.exitPointerLock) doc.exitPointerLock();
    const T = doc.body.classList.contains('touch');
    const rows = T ? [['Left stick', 'Move (push to the edge to run)'], ['Drag right side', 'Look'], ['⚔', 'Attack · hold for a heavy blow'], ['🛡', 'Block (time it to parry)'],
      ['🔥 ▾', 'Cast · ▾ picks the spell'], ['Double-tap / swipe right side', 'Dodge'], ['⇄ 🧪 💧', 'Swap weapon · potions'], ['☰', 'Character, inventory, journal, map']]
      : [['W A S D', 'Move · Shift runs'], ['Mouse', 'Look (click the world to capture it, Esc frees it)'], ['Left button', 'Attack · hold for a heavy blow'], ['Right button', 'Block (time it to parry)'],
        ['Space', 'Dodge'], ['E / F', 'Talk, open, pick up'], ['1 / Q · 2 / R · C', 'Firebolt · Heal · cast the equipped spell'], ['5 / Z · 6 / V', 'Cleave · Second Wind'],
        ['H · G · X', 'Healing draught · magicka draught · swap weapon'], ['Tab / I · J · M', 'Character & inventory · journal · map'], ['Wheel', 'Camera distance'], ['F1 · F11', 'This card · fullscreen' + (canFS ? ' (or the corner button)' : '')]];
    const pad = BF.pad ? '<p class="bf-pad">Gamepad: left stick move, right stick look, RB/RT attack, LB/LT block, A use, B dodge, X spell, Y draught, Start menu.</p>' : '';
    UI.notice('Controls', `<table class="bf-keys">${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>${pad}`, 'Got it');
  };
  addEventListener('keydown', e => { if ((e.key === 'F1' || e.key === '?') && !G.modal && G.mode === 'play') { e.preventDefault(); BF.help(); } });
  const css = doc.createElement('style'); css.textContent =
    '#bfBar{position:fixed;z-index:9;display:flex;gap:8px;pointer-events:none;left:calc(14px + var(--safe-l,0px));top:calc(14px + var(--safe-t,0px))}' +
    '#bfBar button{pointer-events:auto;width:34px;height:34px;border-radius:8px;border:1px solid rgba(184,140,62,.7);background:rgba(20,14,8,.62);color:var(--gold2,#f3dfa2);font:600 16px/1 var(--title,serif);cursor:pointer;opacity:.8;display:flex;align-items:center;justify-content:center;padding:0}' +
    '#bfBar button:hover,#bfBar button.on{opacity:1;border-color:var(--gold2,#f3dfa2)}' +
    // touch HUD: no room that is free in every orientation (joystick, quick bar, tracker), and phones get the guided
    // tutorial instead; a touchscreen laptop switches to the keyboard/mouse HUD (and this bar) on its first key or click
    'body.touch #bfBar{display:none}' +
    '#hud.hide #bfBar,body.talking #bfBar,body.creating #bfBar{display:none}' +
    '.bf-keys{border-collapse:collapse;width:100%;font-size:15px}.bf-keys th{text-align:left;font-family:var(--title,serif);font-size:12.5px;letter-spacing:.04em;padding:5px 12px 5px 0;white-space:nowrap;vertical-align:top}.bf-keys td{padding:5px 0}.bf-keys tr+tr{border-top:1px solid #7a5a2633}.bf-pad{font-size:14px;margin:10px 0 0}' +
    '#bfNote{position:fixed;left:50%;top:40%;transform:translateX(-50%);z-index:50;display:none;padding:12px 18px;background:#140e08ee;border:1px solid #b88c3e;color:#f2e6cb;font:16px/1.35 var(--serif,Georgia),serif;border-radius:4px;max-width:86vw;text-align:center}#bfNote.on{display:block}';
  doc.head.appendChild(css);
  // ---------- per-frame + realm hooks
  BF.frame = dt => { if (!AQ || doc.hidden || lost) return; const l = gov.feed(dt); if (l != null) apply(l); };
  BF.onVale = () => { gov.hold(5); if (applied) apply(applied); };   // a new vale.dress picks up the current fade
  BF.state = () => ({ aq: AQ, gl: glName, level: applied, avgMs: +gov.avg.toFixed(1), dpr: renderer.getPixelRatio(), baseDpr, bloom: bloom ? bloom.enabled : null,
    fade: G.vale && G.vale.dress && G.vale.dress.fadeK ? +G.vale.dress.fadeK().toFixed(2) : null, changes: gov.changes, lost, restored, saves: BF.saves || 0, lastSave: BF.lastSave || null,
    pad: !!BF.pad, hybrid, input: BF.input || null, fullscreen: canFS });
  BF.gov = gov; BF.composer = () => getComposer && getComposer();
  return BF;
}
