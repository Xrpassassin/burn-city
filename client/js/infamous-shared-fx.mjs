// INFAMOUS shared view (GTA Online style): everyone in the room sees every wanted player's gunfire
// (tracer + sound), hits (their name tag flashes), evasion (their flames blink) and takedowns (a short
// kill feed: "Ash got wasted by Rook", "Rook was busted"). Driven only by the room's broadcast
// `wanted` / `wanted-shot` events; cosmetic, no authority. One LineSegments draw for all tracers
// (program warmed with compileAsync), no lights. Kill switch: ?infamous=classic.
import * as THREE from 'three';
import { tracerEnd } from './infamous-shared-core.mjs';
export { feedLine, FEED_RANGE } from './infamous-shared-core.mjs';
const MAX = 8, LIFE = 160;
export function makeInfamousSharedFx({ classic = false } = {}) {
  let lines = null, pos = null, col = null, warmed = false;
  const live = [];
  const tagCss = `.bc-wanted-hitflash{animation:bc-wanted-hitflash .35s ease-out}@keyframes bc-wanted-hitflash{0%{filter:drop-shadow(0 0 6px #ff3b2f) brightness(1.6)}100%{filter:none}}
.bc-wanted-badge[data-evade="1"] .bc-flame-lit{animation:bc-if-blink .5s steps(2,end) infinite}.bc-wanted-badge[data-evade="2"] .bc-flame-lit{opacity:.45}@keyframes bc-if-blink{50%{opacity:.25}}`;
  function mount(w) {
    if (lines || classic || !w?.S) return;
    const st = document.createElement('style'); st.textContent = tagCss; document.head.append(st);
    const g = new THREE.BufferGeometry();
    pos = new Float32Array(MAX * 6); col = new Float32Array(MAX * 6);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .9, depthWrite: false, toneMapped: false }));
    lines.name = 'infamous-tracers'; lines.frustumCulled = false; lines.renderOrder = 4;
    w.S.add(lines);
    // Warm the one program now so the first shot never links mid-fight (tip 25).
    const R = w.R, C = w.C;
    if (R && C && !warmed) {
      warmed = true;
      const rt0 = R.getRenderTarget();
      try { if (w.comp?.readBuffer) R.setRenderTarget(w.comp.readBuffer); const job = R.compileAsync ? R.compileAsync(lines, C, w.S) : R.compile(lines, C); R.setRenderTarget(rt0); Promise.resolve(job).catch(() => {}); } catch { R.setRenderTarget(rt0); }
    }
  }
  function shot(w, m, from, now) {
    if (classic || !w) return; mount(w); if (!lines) return;
    const y = (from?.y ?? m.y ?? 0) + 1.35, a = from ? { x: from.x, z: from.z } : { x: m.x, z: m.z }, b = tracerEnd(m);
    live.push({ a, b, y, at: now, hot: m.weapon === 'lancer' });
    if (live.length > MAX) live.shift();
    bang(w, a);
  }
  function bang(w, at) {
    const au = w.audio?.(); if (!au?.AC || !au.on || !au.master || !w.C) return;
    const d = Math.hypot(at.x - w.C.position.x, at.z - w.C.position.z); if (d > 90) return;
    const AC = au.AC, t0 = AC.currentTime, n = AC.createBufferSource(), len = Math.floor(AC.sampleRate * .12), buf = AC.createBuffer(1, len, AC.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    n.buffer = buf; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400 - Math.min(1800, d * 20);
    const g = AC.createGain(); g.gain.value = .35 * Math.max(0, 1 - d / 90);
    n.connect(f).connect(g).connect(au.master); n.start(t0); n.stop(t0 + .14);
  }
  function frame(now) {
    if (!lines) return;
    let k = 0;
    for (let i = live.length - 1; i >= 0; i--) if (now - live[i].at > LIFE) live.splice(i, 1);
    for (const t of live) {
      const f = 1 - (now - t.at) / LIFE, o = k * 6, c = t.hot ? [1.6 * f, .5 * f, 2 * f] : [2 * f, 1.5 * f, .6 * f];
      pos.set([t.a.x, t.y, t.a.z, t.b.x, t.y - .15, t.b.z], o); col.set([...c, ...c], o); k++;
    }
    lines.geometry.setDrawRange(0, k * 2);
    lines.visible = k > 0;
    if (k) { lines.geometry.attributes.position.needsUpdate = true; lines.geometry.attributes.color.needsUpdate = true; }
  }
  function hitTag(tag) {
    if (classic || !tag) return;
    tag.classList.remove('bc-wanted-hitflash'); void tag.offsetWidth; tag.classList.add('bc-wanted-hitflash');
  }
  return { mount, shot, frame, hitTag, get tracers() { return live.length; } };
}
