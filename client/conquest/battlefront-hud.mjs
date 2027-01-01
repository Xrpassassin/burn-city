// Battlefront assaults, the player-facing HUD (Dec 31, 2026). Everything sits inside #cqHud (hidden with it, under
// cutscenes and on the deploy screen) and is compact on phones:
//   #cqBfObj     one line under the ticket bar: "◆ 2/4 Break the trench line · Take T 40% · AA battery west 62% · 4:12"
//                (flashes for 3 s when a new objective starts; the full text is its title)
//   #cqBfMini    minimap (top-left, under the leave button): walls/cover, posts by owner, open objectives (pulsing diamonds),
//                your squad, allies, enemies that just fired, strike warnings; forward (the defenders' end) is up
//   #cqBfPins    objective markers in the 3D view (clamped to the screen edge, distance under them; pointer-events none)
//   #cqBfStrike  "☄ Strike" (B on desktop) when air support is online: calls an orbital strike where you aim
// Reinforcements: the existing ticket counters show the attackers' count and ∞ for the defenders until their flagship's
// reactor is destroyed (then their real, finite count). No lights, no WebGL: 2D canvas + DOM only.
import * as B from './battlefront-core.mjs';

export function mountFrontHud({ st, P, C, gy, THREE, touch, css, onStrike, aimPoint }) {
  const hud = document.getElementById('cqHud');
  const obj = document.createElement('div'); obj.id = 'cqBfObj'; obj.setAttribute('role', 'status'); obj.setAttribute('aria-live', 'polite');
  const mini = document.createElement('canvas'); mini.id = 'cqBfMini'; mini.setAttribute('aria-label', 'Minimap: objectives, posts and your squad');
  const pins = document.createElement('div'); pins.id = 'cqBfPins'; pins.setAttribute('aria-hidden', 'true');
  const strike = document.createElement('button'); strike.type = 'button'; strike.id = 'cqBfStrike'; strike.hidden = true; strike.textContent = '☄'; strike.setAttribute('aria-label', 'Call an orbital strike where you aim (B)');
  hud.append(obj, mini, pins, strike);
  document.body.classList.add('cq-bf');
  const fire = () => { if (!B.strikeReady(st, 'player')) return; const p = aimPoint(); if (p && onStrike) onStrike(p.x, p.z); };
  strike.addEventListener('click', e => { e.stopPropagation(); fire(); });
  for (const n of ['pointerdown', 'touchstart']) strike.addEventListener(n, e => e.stopPropagation(), { passive: true });
  addEventListener('keydown', e => { if (e.code === 'KeyB' && !e.repeat && !hud.hidden && !e.target.closest?.('input,textarea,select')) fire(); });
  let lastStage = -1, flashUntil = 0, lastTxt = '';
  // ---- static minimap layer (cover + walls), drawn once per size
  const bg = document.createElement('canvas'); let bgKey = '';
  const M = { range: st.map.bf.kind === 'invasion' ? 48 : 70 };
  function drawBg(W, scale) {
    bg.width = bg.height = Math.ceil(st.map.field * 2 * scale); const x = bg.getContext('2d'), F = st.map.field, T = (v) => (v + F) * scale;
    x.clearRect(0, 0, bg.width, bg.height); x.lineCap = 'round';
    for (const o of st.map.rocks) {
      if (o.kind === 'objective') continue;
      x.strokeStyle = o.low ? '#d8c09a55' : o.kind === 'hull' ? '#9fb4c8aa' : '#c8b8a077'; x.fillStyle = x.strokeStyle;
      if (o.x2 !== undefined) { x.lineWidth = Math.max(1, o.r * 2 * scale); x.beginPath(); x.moveTo(T(o.x), T(o.z)); x.lineTo(T(o.x2), T(o.z2)); x.stroke(); }
      else { x.beginPath(); x.arc(T(o.x), T(o.z), Math.max(.8, o.r * scale), 0, Math.PI * 2); x.fill(); }
    }
  }
  const V3 = new THREE.Vector3();
  function render() {
    const bf = st.bf; if (!bf) return;
    if (bf.stage !== lastStage) { lastStage = bf.stage; flashUntil = performance.now() + 3000; }
    const txt = B.objectiveText(st, touch), now = performance.now();
    if (txt !== lastTxt) { obj.textContent = txt; obj.title = B.objectiveText(st, false); lastTxt = txt; }
    obj.classList.toggle('new', now < flashUntil);
    const ready = B.strikeReady(st, 'player'); strike.hidden = !bf.air; strike.disabled = !ready;
    strike.textContent = ready ? '☄' : String(Math.max(1, Math.ceil(bf.playerT - st.t)));
    strike.title = ready ? 'Orbital strike ready (B)' : 'Orbital strike recharging';
    drawMini();
  }
  function drawMini() {
    const r = mini.getBoundingClientRect(); if (r.width < 20) return;
    const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dpr); if (mini.width !== W) { mini.width = mini.height = W; }
    const scale = W / (M.range * 2), key = W + ':' + scale.toFixed(3); if (key !== bgKey) { bgKey = key; drawBg(W, scale); }
    const x = mini.getContext('2d'), F = st.map.field, cx = P.alive ? P.x : st.posts[0].x, cz = P.alive ? P.z : st.posts[0].z, S = v => v * scale;
    x.clearRect(0, 0, W, W); x.save(); x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 1, 0, Math.PI * 2); x.clip();
    x.fillStyle = '#0b0705cc'; x.fillRect(0, 0, W, W);
    x.drawImage(bg, W / 2 - S(cx + F), W / 2 - S(cz + F));
    const at = (wx, wz) => [W / 2 + S(wx - cx), W / 2 + S(wz - cz)];
    for (const p of st.posts) { const [px, py] = at(p.x, p.z); x.strokeStyle = css[p.own] || '#d8d0c0'; x.globalAlpha = p.lock && p.own !== 'p' ? .45 : 1; x.lineWidth = 1.5 * dpr; x.beginPath(); x.arc(px, py, S(9), 0, Math.PI * 2); x.stroke();
      x.fillStyle = x.strokeStyle; x.font = `800 ${9 * dpr}px ui-monospace,monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.id, px, py); }
    x.globalAlpha = 1;
    const pulse = .6 + .4 * Math.sin(now() * .008);
    for (const o of B.activeObjectives(st)) { const [px, py] = at(o.x, o.z), s = (o.kind === 'capture' ? 7 : 6) * dpr; x.fillStyle = `rgba(255,200,90,${pulse})`; x.beginPath(); x.moveTo(px, py - s); x.lineTo(px + s, py); x.lineTo(px, py + s); x.lineTo(px - s, py); x.closePath(); x.fill(); }
    for (const s of st.bf.strikes) { const [px, py] = at(s.x, s.z); x.strokeStyle = '#ff4a2a'; x.lineWidth = 2 * dpr; x.beginPath(); x.arc(px, py, S(9), 0, Math.PI * 2); x.stroke(); }
    const recent = new Set(); for (const s of st.shots || []) if (st.t - s.t < 2 && s.side === 'e') recent.add(s.id);
    for (const u of st.units) { if (!u.alive || u === P) continue; if (u.side === 'e' && !recent.has(u.id)) continue; const [px, py] = at(u.x, u.z);
      x.fillStyle = u.side === 'e' ? css.e : u.squad && u.squad === P.squad ? '#9fe6ff' : css.p; x.beginPath(); x.arc(px, py, (u.side === 'e' ? 2.2 : 1.8) * dpr, 0, Math.PI * 2); x.fill(); }
    if (P.alive) { x.save(); x.translate(W / 2, W / 2); x.rotate(P.yaw); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -5 * dpr); x.lineTo(3.5 * dpr, 4 * dpr); x.lineTo(-3.5 * dpr, 4 * dpr); x.closePath(); x.fill(); x.restore(); }
    x.restore(); x.strokeStyle = '#ff9a4a55'; x.lineWidth = 1 * dpr; x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 1, 0, Math.PI * 2); x.stroke();
  }
  const now = () => performance.now();
  // objective pins in the 3D view (every frame the HUD renders; the pool grows to the number of open objectives)
  const pool = [];
  function drawPins() {
    const objs = st.bf ? B.activeObjectives(st) : [], W = innerWidth, H = innerHeight, m = touch ? 30 : 40;
    while (pool.length < objs.length) { const e = document.createElement('div'); e.className = 'pin'; e.innerHTML = '<b></b><small></small>'; pins.append(e); pool.push(e); }
    pool.forEach((e, i) => {
      const o = objs[i]; if (!o || hud.hidden) { e.hidden = true; return; } e.hidden = false;
      V3.set(o.x, gy(o.x, o.z) + (o.kind === 'capture' ? 6.5 : 7 + o.r), o.z).project(C);
      let sx = (V3.x * .5 + .5) * W, sy = (-V3.y * .5 + .5) * H; const behind = V3.z > 1;
      if (behind) { sx = W - sx; sy = H - m; }
      const off = behind || sx < m || sx > W - m || sy < m + 40 || sy > H - m; sx = Math.max(m, Math.min(W - m, sx)); sy = Math.max(m + 40, Math.min(H - m, sy));
      e.style.transform = `translate(${sx.toFixed(0)}px,${sy.toFixed(0)}px)`; e.classList.toggle('edge', off);
      e.firstChild.textContent = o.kind === 'capture' ? o.post : '◆'; e.lastChild.textContent = P.alive ? Math.round(Math.hypot(o.x - P.x, o.z - P.z)) + 'm' : '';
      e.classList.toggle('hot', o.kind === 'destroy' ? st.t - (st.bf.targets.get(o.id)?.dmgT ?? -9) < .3 : o.who === 'both');
    });
  }
  return { render, drawPins, stats: () => ({ obj: obj.textContent, strike: !strike.hidden, ready: !strike.disabled, pins: pool.filter(e => !e.hidden).length, mini: mini.width }) };
}
