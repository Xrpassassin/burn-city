// Chicken Academy (Duck Life style): train a saved chicken, race through leagues, spend seeds in the shop.
// Everything that counts is decided by the server (server/chicken-run.js). This file draws, plays the drills and sends the tap log.
// Procedural art only (canvas shapes). Skill-based: no dice anywhere in results. Opened from Games menu or /chicken-academy.html.
import { DRILLS, OBSTACLES, DURATION, hitTime, pattern } from './chicken-drill-core.mjs';

const API = () => /\.github\.io$/.test(location.hostname) ? 'https://burn-city-game.fly.dev' : location.origin;
const token = () => { try { return localStorage.getItem('bcToken') || ''; } catch { return ''; } };
async function api(path, body) {
  const t = token(); if (!t) return { status: 401, d: { error: 'sign_in_with_xaman' } };
  try {
    const r = await fetch(API() + '/api/chicken' + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: 'Bearer ' + t, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, d: await r.json().catch(() => ({})) };
  } catch { return { status: 0, d: { error: 'offline' } }; }
}
const ERR = { sign_in_with_xaman: 'Sign in with Xaman to keep your chicken.', tired: 'Your chicken is tired. Rest or eat a snack.', too_fast: 'Almost! Let the run finish.', league_locked: 'Win the previous league cup first.', slow_down: 'Easy there. Try again in a few seconds.', offline: 'Can\u2019t reach the server.', academy_off: 'The Academy is closed for now.', not_enough_seeds: 'Not enough seeds yet.', already_owned: 'You already own that.', stack_full: 'You can\u2019t carry more of those.', energy_full: 'Your chicken is already full of energy.', chicken_pay_off: 'CHICKEN payments are off right now.', xaman_unavailable: 'Xaman payments aren\u2019t available right now.', too_many_open_orders: 'Finish or wait out your open orders first.', declined: 'The payment was declined in Xaman.', order_required: 'Use the CHICKEN button for that.', bad_name: 'Names are 2 to 16 letters, numbers, spaces, - _ or \u2019.' };
const say = e => ERR[e] || 'Something went wrong. Try again.';
const TERRAIN = { run: ['Dirt', '#a67c52', '\u{1F3C3}'], swim: ['Water', '#2f7fc1', '\u{1F3CA}'], fly: ['Sky', '#7fc8f0', '\u{1FAB6}'], climb: ['Wall', '#8d8a86', '\u{1F9D7}'] };
const STAT_LABEL = { run: 'Run', swim: 'Swim', fly: 'Fly', climb: 'Climb', stamina: 'Stamina' };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.ca-root{position:fixed;inset:0;z-index:99990;background:#14100eee;color:#f4ece6;font:15px/1.4 system-ui,sans-serif;display:flex;flex-direction:column;overflow:hidden;touch-action:manipulation}
.ca-root *{box-sizing:border-box}
.ca-head{display:flex;gap:10px;align-items:center;padding:8px 12px;background:#2a1a12;border-bottom:2px solid #ff7a1a55}
.ca-head h2{margin:0;font-size:17px;flex:1}.ca-pill{background:#00000055;border-radius:99px;padding:4px 10px;font-size:13px;white-space:nowrap}
.ca-x{min-width:44px;min-height:44px;border:0;border-radius:10px;background:#ffffff18;color:#fff;font-size:18px}
.ca-tabs{display:flex;gap:6px;padding:6px 10px;background:#1d1410}.ca-tabs button{flex:1;min-height:44px;border:0;border-radius:10px;background:#ffffff0f;color:#f4ece6;font-size:15px}
.ca-tabs button[aria-selected=true]{background:#ff7a1a;color:#1b0e06;font-weight:700}
.ca-body{flex:1;overflow:auto;padding:12px;-webkit-overflow-scrolling:touch}
.ca-card{background:#ffffff0c;border:1px solid #ffffff1c;border-radius:12px;padding:12px;margin-bottom:12px}
.ca-btn{min-height:44px;padding:8px 16px;border:0;border-radius:10px;background:#ff7a1a;color:#1b0e06;font-weight:700;font-size:15px}
.ca-btn[disabled]{opacity:.4}.ca-btn.alt{background:#ffffff1f;color:#f4ece6;font-weight:500}
.ca-bar{height:12px;background:#00000066;border-radius:6px;overflow:hidden}.ca-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffb347,#ff5a1a)}
.ca-row{display:flex;gap:10px;align-items:center;margin:6px 0}.ca-row>span:first-child{width:70px}.ca-row .ca-bar{flex:1}
.ca-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.ca-msg{min-height:22px;color:#ffd29a;margin:4px 0}.ca-big{display:block;width:100%;margin:8px 0}
.ca-canvas{width:100%;max-width:720px;display:block;margin:0 auto;border-radius:12px;background:#000;touch-action:none}
.ca-pad{display:flex;gap:10px;max-width:720px;margin:10px auto}.ca-pad button{flex:1;min-height:72px;font-size:22px}
.ca-hits{display:flex;gap:4px;flex-wrap:wrap;margin:8px 0}.ca-hits b{width:22px;height:22px;border-radius:6px;text-align:center;line-height:22px;font-size:13px}
.ca-hits .y{background:#3d9b4c}.ca-hits .n{background:#8c2f2f}
.ca-lock{opacity:.5}input.ca-in{min-height:44px;padding:6px 10px;border-radius:10px;border:1px solid #ffffff33;background:#00000055;color:#fff;font-size:16px}
@media (max-width:520px){.ca-head h2{font-size:15px}.ca-body{padding:8px}}
`;

// ---- procedural chicken (canvas). hat/gear colours come from the server catalog
export function drawChicken(g, x, y, s, o = {}) {
  const { hat = null, gear = null, frame = 0, body = '#fff3e0', flap = false, swim = false, back = false } = o, bob = Math.sin(frame * 0.5) * s * 0.04;
  g.save(); g.translate(x, y + bob); g.scale(s, s);
  if (gear && gear.kind === 'gear' && gear.id === 'cape') { g.fillStyle = gear.color; g.beginPath(); g.moveTo(-.25, -.1); g.lineTo(-.7, .35 + Math.sin(frame * .6) * .05); g.lineTo(-.15, .25); g.fill(); }
  g.fillStyle = '#ff9c2a'; const l = Math.sin(frame * 0.9) * .08;
  g.fillRect(-.08 + l, .3, .05, .22); g.fillRect(.1 - l, .3, .05, .22);
  if (gear && gear.id === 'sneakers') { g.fillStyle = gear.color; g.fillRect(-.14 + l, .48, .16, .07); g.fillRect(.05 - l, .48, .16, .07); }
  g.fillStyle = body; g.beginPath(); g.ellipse(0, .1, .36, .3, 0, 0, 7); g.fill();
  g.fillStyle = '#e8d2b0'; g.beginPath(); g.ellipse(-.1, .14, .2, .14, flap ? -.9 + Math.sin(frame * 1.4) * .5 : -.2, 0, 7); g.fill();
  g.fillStyle = body; g.beginPath(); g.arc(.28, -.2, .2, 0, 7); g.fill();
  g.fillStyle = '#e03a2f'; g.beginPath(); g.arc(.26, -.42, .07, 0, 7); g.arc(.34, -.4, .06, 0, 7); g.fill();
  g.fillStyle = '#ffb02e'; g.beginPath(); g.moveTo(.45, -.22); g.lineTo(.6, -.17); g.lineTo(.45, -.12); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(.34, -.25, .03, 0, 7); g.fill();
  if (gear && gear.id === 'scarf') { g.fillStyle = gear.color; g.fillRect(.08, -.07, .3, .08); }
  if (hat) {
    g.fillStyle = hat.color;
    if (hat.id === 'tophat') { g.fillRect(.14, -.7, .22, .3); g.fillRect(.08, -.42, .34, .05); }
    else if (hat.id === 'straw') { g.beginPath(); g.ellipse(.26, -.42, .27, .06, 0, 0, 7); g.fill(); g.fillRect(.17, -.58, .18, .16); }
    else if (hat.id === 'bandana') { g.fillRect(.1, -.43, .32, .09); g.beginPath(); g.moveTo(.1, -.4); g.lineTo(-.06, -.3); g.lineTo(.1, -.34); g.fill(); }
    else if (hat.id === 'goggles') { g.fillRect(.1, -.34, .3, .05); g.beginPath(); g.arc(.3, -.26, .07, 0, 7); g.fill(); }
    else { g.beginPath(); g.moveTo(.1, -.4); g.lineTo(.14, -.68); g.lineTo(.22, -.5); g.lineTo(.28, -.75); g.lineTo(.34, -.5); g.lineTo(.42, -.64); g.lineTo(.42, -.4); g.fill(); }
  }
  g.restore();
}

export function openChickenAcademy({ onClose } = {}) {
  if (document.querySelector('.ca-root')) return;
  if (!document.getElementById('ca-style')) { const st = document.createElement('style'); st.id = 'ca-style'; st.textContent = CSS; document.head.append(st); }
  const root = document.createElement('div'); root.className = 'ca-root'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Chicken Academy');
  root.innerHTML = '<div class="ca-head"><h2>\u{1F413} Chicken Academy</h2><span class="ca-pill" data-seeds></span><span class="ca-pill" data-energy></span><button class="ca-x" aria-label="Close" data-close>\u2715</button></div>' +
    '<div class="ca-tabs" role="tablist">' + ['barn:Barn', 'train:Train', 'race:Race', 'shop:Shop'].map(t => '<button role="tab" data-tab="' + t.split(':')[0] + '">' + t.split(':')[1] + '</button>').join('') + '</div><div class="ca-body" data-body></div>';
  document.body.append(root);
  const body = root.querySelector('[data-body]'), q = s => root.querySelector(s);
  let S = null, cat = null, shopCur = 'seeds', tab = 'barn', stop = null, msg = '', timers = [];
  const itemOf = id => cat?.items.find(i => i.id === id) || null;
  const close = () => { stop?.(); timers.forEach(clearInterval); root.remove(); document.removeEventListener('keydown', onKey, true); onClose?.(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);
  q('[data-close]').onclick = close;
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { stop?.(); stop = null; tab = b.dataset.tab; msg = ''; render(); });

  function head() {
    q('[data-seeds]').textContent = S ? '\u{1F33E} ' + S.seeds : '';
    q('[data-energy]').textContent = S ? '\u26A1 ' + S.energy + '/' + S.energyMax : '';
    root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  }
  function update(d) { if (d?.chicken) S = d.chicken; if (d?.catalog) cat = d.catalog; }
  async function load() { const r = await api(''); if (r.status === 200) { update(r.d); render(); } else showError(r); }
  function showError(r) {
    body.innerHTML = '<div class="ca-card"><p>' + esc(say(r.d.error)) + '</p>' + (r.status === 401 ? '<p>Open the main menu and sign in with Xaman, then come back.</p>' : '<button class="ca-btn" data-retry>Try again</button>') + '</div>';
    body.querySelector('[data-retry]')?.addEventListener('click', load);
  }
  const sprite = (w, h, o) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.style.width = Math.round(w / 2) + 'px'; c.style.height = Math.round(h / 2) + 'px'; const g = c.getContext('2d'); drawChicken(g, w * .42, h * .5, Math.min(w, h) * .8, o); return c; };
  const look = c => ({ hat: itemOf(c.equipped.hat), gear: itemOf(c.equipped.gear) });

  function render() {
    head(); if (!S || !cat) return;
    ({ barn, train, race, shop }[tab])();
  }
  // ---- Barn
  function barn() {
    const nxt = S.nextEnergyMs ? ' \u00B7 next +1 in ' + Math.ceil(S.nextEnergyMs / 1000) + 's' : '';
    body.innerHTML = '<div class="ca-card"><div class="ca-row"><div data-pic></div><div style="flex:1"><div><b>' + esc(S.name) + '</b> \u00B7 Level ' + S.level + '</div><div>' + esc(cat.leagues.find(l => l.id === S.league).name) + ' \u00B7 ' + S.wins + ' wins</div><small>Energy ' + S.energy + '/' + S.energyMax + nxt + '</small></div></div>' +
      '<div class="ca-row"><input class="ca-in" data-name maxlength="16" value="' + esc(S.name) + '" aria-label="Chicken name"><button class="ca-btn alt" data-rename>Rename</button></div><div class="ca-msg" data-msg>' + esc(msg) + '</div></div>' +
      '<div class="ca-card"><h3 style="margin:0 0 6px">Stats</h3>' + ['run', 'swim', 'fly', 'climb', 'stamina'].map(k => '<div class="ca-row"><span>' + STAT_LABEL[k] + '</span><div class="ca-bar"><i style="width:' + Math.min(100, S.stats[k]) + '%"></i></div><b>' + Math.floor(S.stats[k]) + '</b></div>').join('') + '<small>Each point is harder to earn than the last. Train to get faster in every kind of terrain.</small></div>' +
      '<div class="ca-card"><h3 style="margin:0 0 6px">Snacks &amp; boosts</h3><div class="ca-grid" data-food></div></div>';
    body.querySelector('[data-pic]').append(sprite(160, 150, look(S)));
    const food = body.querySelector('[data-food]'), mine = cat.items.filter(i => i.kind === 'food' && S.items[i.id]);
    food.innerHTML = mine.length ? '' : '<small>No snacks yet. Buy some in the Shop.</small>';
    for (const it of mine) { const b = document.createElement('button'); b.className = 'ca-btn alt'; b.textContent = it.name + ' \u00D7' + S.items[it.id]; b.onclick = async () => { const r = await api('/use', { item: it.id }); msg = r.status === 200 ? it.name + ' eaten.' : say(r.d.error); update(r.d); render(); }; food.append(b); }
    if (S.fx.pellet || S.fx.feast) food.append(Object.assign(document.createElement('small'), { textContent: 'Active: ' + (S.fx.pellet ? 'Power Pellet ' : '') + (S.fx.feast ? 'Training Feast \u00D7' + S.fx.feast : '') }));
    body.querySelector('[data-rename]').onclick = async () => { const r = await api('/name', { name: body.querySelector('[data-name]').value }); msg = r.status === 200 ? 'Renamed!' : say(r.d.error); update(r.d); render(); };
  }
  // ---- Train
  function train() {
    body.innerHTML = '<div class="ca-card"><p style="margin:0 0 8px">Pick a drill. Each costs 1 \u26A1 and takes about 14 seconds.</p><div class="ca-grid">' +
      [['run', 'Hurdle Sprint', 'Tap to hop each hurdle.'], ['swim', 'Swim Lane', 'Tap to dive under logs and surface over nets.'], ['fly', 'Flap &amp; Glide', 'Tap to flap and fly through the gaps.'], ['climb', 'Wall Climb', 'Tap the matching left or right hold.']].map(([d, n, h]) => '<button class="ca-btn alt" style="text-align:left" data-drill="' + d + '"><b>' + TERRAIN[d][2] + ' ' + n + '</b><br><small>' + h + ' Raises ' + STAT_LABEL[d] + '.</small></button>').join('') + '</div><div class="ca-msg" data-msg>' + esc(msg) + '</div></div><div data-stage></div>';
    body.querySelectorAll('[data-drill]').forEach(b => b.onclick = () => startDrill(b.dataset.drill));
  }
  async function startDrill(drill) {
    const r = await api('/train/start', { drill }); if (r.status !== 200) { msg = say(r.d.error); update(r.d); return train(); }
    const id = r.d.id, stage = body.querySelector('[data-stage]'), taps = []; let t0 = performance.now(), raf = 0, finished = false;
    body.querySelector('.ca-card').hidden = true;
    stage.innerHTML = '<canvas class="ca-canvas" width="720" height="300" data-cv></canvas><div class="ca-pad" data-pad></div>';
    const cv = stage.querySelector('[data-cv]'), g = cv.getContext('2d'), pad = stage.querySelector('[data-pad]');
    const tap = k => { const t = (performance.now() - t0) / 1000; if (!finished && t < DURATION && (!taps.length || t >= taps.at(-1).t + 0.07)) taps.push({ t: +t.toFixed(3), k }); };
    pad.innerHTML = drill === 'climb' ? '<button class="ca-btn" data-k="l">\u25C0 Left hold</button><button class="ca-btn" data-k="r">Right hold \u25B6</button>' : '<button class="ca-btn" data-k="a">' + ({ run: 'HOP', swim: 'DIVE / SURFACE', fly: 'FLAP' })[drill] + '</button>';
    pad.querySelectorAll('button').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); tap(b.dataset.k); }));
    const keys = e => { if (e.repeat) return; const k = e.code === 'ArrowLeft' ? 'l' : e.code === 'ArrowRight' ? 'r' : e.code === 'Space' || e.code === 'ArrowUp' ? (drill === 'climb' ? null : 'a') : null; if (k) { e.preventDefault(); tap(drill === 'climb' && k === 'a' ? 'l' : k); } };
    document.addEventListener('keydown', keys); stop = () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', keys); finished = true; };
    let fy = .5, fvy = 0, fn = 0, ft = 0;
    const frame = () => {
      const t = (performance.now() - t0) / 1000; drawDrill(g, drill, t, taps);
      if (t < DURATION) raf = requestAnimationFrame(frame); else done();
    };
    async function done() {
      stop(); pad.hidden = true; stage.querySelector('[data-cv]').style.opacity = .6;
      const fin = await api('/train/finish', { id, taps });
      if (fin.status === 429) { await new Promise(r => setTimeout(r, 1200)); return done2(await api('/train/finish', { id, taps })); }
      done2(fin);
    }
    function done2(fin) {
      if (fin.status !== 200) { msg = say(fin.d.error); update(fin.d); return train(); }
      update(fin.d); head(); const R = fin.d.result;
      stage.innerHTML = '<div class="ca-card"><h3 style="margin:0">' + R.cleared + ' / ' + OBSTACLES + ' cleared</h3><div class="ca-hits">' + R.hits.map(h => '<b class="' + (h ? 'y' : 'n') + '">' + (h ? '\u2713' : '\u2717') + '</b>').join('') + '</div><p>' + STAT_LABEL[R.stat] + ' +' + R.gain.toFixed(2) + ' \u00B7 Stamina +' + R.staminaGain.toFixed(2) + ' \u00B7 \u{1F33E} +' + R.seeds + '</p><button class="ca-btn" data-again>Train again</button> <button class="ca-btn alt" data-back>Back</button></div>';
      stage.querySelector('[data-again]').onclick = () => startDrill(drill); stage.querySelector('[data-back]').onclick = train;
    }
    function drawDrill(g, drill, t, taps) {
      const W = 720, H = 300; g.clearRect(0, 0, W, H);
      const bg = { run: ['#8fd0f5', '#a67c52'], swim: ['#9fdcf7', '#2f7fc1'], fly: ['#6fb7ee', '#58a84a'], climb: ['#d9c9ad', '#8d8a86'] }[drill];
      g.fillStyle = bg[0]; g.fillRect(0, 0, W, H);
      const X = i => 170 + (hitTime(i) - t) * 200, cx = 170, fr = t * 12;
      if (drill === 'run') {
        g.fillStyle = bg[1]; g.fillRect(0, 220, W, 80);
        let jumpAt = -9; for (const k of taps) if (k.t - jumpAt >= .6 && k.t <= t) jumpAt = k.t;
        const u = Math.min(1, Math.max(0, (t - jumpAt) / .6)), h = jumpAt > -9 && t - jumpAt < .6 ? 4 * u * (1 - u) * 90 : 0;
        for (let i = 0; i < OBSTACLES; i++) { const x = X(i); if (x < -30 || x > W + 30) continue; g.fillStyle = '#6b3f1d'; g.fillRect(x - 6, 190, 12, 30); g.fillStyle = '#e8e0d0'; g.fillRect(x - 22, 188, 44, 7); }
        drawChicken(g, cx, 195 - h, 110, { frame: fr });
      } else if (drill === 'swim') {
        g.fillStyle = bg[1]; g.fillRect(0, 100, W, 200); g.fillStyle = '#ffffff44'; g.fillRect(0, 100, W, 4);
        const flips = taps.filter(k => k.t <= t).length, tgt = flips % 2 ? 215 : 135; window.__caSwimY = (window.__caSwimY ?? tgt) + (tgt - (window.__caSwimY ?? tgt)) * .2;
        for (let i = 0; i < OBSTACLES; i++) { const x = X(i); if (x < -40 || x > W + 40) continue; if (pattern.swim[i] === 'L') { g.fillStyle = '#5b3a1a'; g.fillRect(x - 36, 96, 72, 34); } else { g.strokeStyle = '#d8d2b8'; g.lineWidth = 3; for (let n = 0; n < 5; n++) { g.beginPath(); g.moveTo(x - 30 + n * 15, 190); g.lineTo(x - 30 + n * 15, 290); g.stroke(); } } }
        drawChicken(g, cx, window.__caSwimY, 105, { frame: fr, swim: true });
      } else if (drill === 'fly') {
        g.fillStyle = bg[1]; g.fillRect(0, 280, W, 20);
        while (ft < t) { const dt = 1 / 120; ft += dt; while (fn < taps.length && taps[fn].t <= ft) { fvy = .7; fn++; } fvy -= 1.4 * dt; fy = Math.min(1, Math.max(0, fy + fvy * dt)); if (fy === 0 || fy === 1) fvy = 0; }
        for (let i = 0; i < OBSTACLES; i++) { const x = X(i); if (x < -40 || x > W + 40) continue; const gy = 270 - pattern.fly[i] * 240, gh = 80; g.fillStyle = '#3d7d35'; g.fillRect(x - 18, 0, 36, gy - gh / 2); g.fillRect(x - 18, gy + gh / 2, 36, 300 - gy - gh / 2); }
        drawChicken(g, cx, 270 - fy * 240, 100, { frame: fr, flap: true });
      } else {
        g.fillStyle = bg[1]; g.fillRect(40, 0, 640, 300); g.fillStyle = '#b9b5ae'; for (let r = 0; r < 12; r++) g.fillRect(40, ((r * 50 - t * 120) % 600 + 600) % 600 - 40, 640, 3);
        for (let i = 0; i < OBSTACLES; i++) { const y = 200 - (hitTime(i) - t) * 120; if (y < -30 || y > 330) continue; g.fillStyle = '#d9822b'; g.fillRect(pattern.climb[i] === 'L' ? 150 : 480, y, 90, 22); }
        const last = taps.filter(k => k.t <= t).at(-1); drawChicken(g, last && last.k === 'r' ? 470 : 250, 200, 105, { frame: fr });
      }
      g.fillStyle = '#00000088'; g.fillRect(0, 0, W * Math.min(1, t / DURATION), 6);
    }
    frame();
  }
  // ---- Race
  function race() {
    body.innerHTML = '<div class="ca-msg" data-msg>' + esc(msg) + '</div>' + cat.leagues.map(l => {
      const open = cat.leagues.findIndex(x => x.id === S.league) >= cat.leagues.findIndex(x => x.id === l.id);
      return '<div class="ca-card' + (open ? '' : ' ca-lock') + '"><h3 style="margin:0 0 8px">' + esc(l.name) + (open ? '' : ' \u{1F512}') + (S.cups.includes(l.id) ? ' \u{1F3C6}' : '') + '</h3><div class="ca-grid">' + l.races.map(r => '<button class="ca-btn alt" style="text-align:left" data-race="' + r.id + '"' + (open ? '' : ' disabled') + '><b>' + esc(r.name) + (r.cup ? ' \u{1F3C6}' : '') + (S.won.includes(r.id) ? ' \u2713' : '') + '</b><br><small>' + r.segments.map(s => TERRAIN[s.terrain][2]).join(' ') + ' \u00B7 2 \u26A1</small></button>').join('') + '</div>' + (open && !S.cups.includes(l.id) ? '<small>Win the cup (1st place) to open the next league.</small>' : '') + '</div>';
    }).join('') + '<div data-stage></div>';
    body.querySelectorAll('[data-race]').forEach(b => b.onclick = () => startRace(b.dataset.race));
  }
  async function startRace(raceId) {
    const r = await api('/race/start', { race: raceId }); if (r.status !== 200) { msg = say(r.d.error); update(r.d); return race(); }
    const D = r.d, stage = body.querySelector('[data-stage]'); body.querySelectorAll('.ca-card,.ca-msg').forEach(e => e.hidden = true);
    stage.innerHTML = '<canvas class="ca-canvas" width="720" height="290" data-cv></canvas><div class="ca-pad"><button class="ca-btn" data-boost>\u26A1 BOOST (6)</button></div><small style="display:block;text-align:center">Tap boost for small speed bursts. Training decides the rest.' + (D.pellet ? ' Power Pellet active.' : '') + '</small>';
    const cv = stage.querySelector('[data-cv]'), g = cv.getContext('2d'), bt = stage.querySelector('[data-boost]'), segs = D.race.segments, total = segs.reduce((a, s) => a + s.len, 0);
    let boosts = 0, lastBoost = -9, clock = -2.5, prev = performance.now(), raf = 0, ended = false, startReal = performance.now();
    const boost = () => { const now = performance.now(); if (ended || boosts >= D.maxBoosts || now - lastBoost < 1200 || clock < 0) return; boosts++; lastBoost = now; bt.textContent = '\u26A1 BOOST (' + (D.maxBoosts - boosts) + ')'; };
    bt.addEventListener('pointerdown', e => { e.preventDefault(); boost(); });
    const keys = e => { if (e.code === 'Space') { e.preventDefault(); boost(); } }; document.addEventListener('keydown', keys);
    stop = () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', keys); ended = true; };
    const progress = (rc, t) => { let d = 0, t0 = 0; for (let i = 0; i < segs.length; i++) { const t1 = rc.ends[i]; if (t >= t1) { d += segs[i].len; t0 = t1; continue; } return d + segs[i].len * (t - t0) / (t1 - t0); } return total; };
    const frame = () => {
      const now = performance.now(), dt = (now - prev) / 1000; prev = now; clock += dt;
      const mine = D.racers[0], myT = Math.max(0, clock) * (clock > 0 ? 1 + boosts * .012 : 1);
      myVirtual = clock > 0 ? (myVirtual + dt * (1 + boosts * .012)) : 0;
      drawRace(g, D, segs, total, rc => rc.you ? progress(rc, myVirtual) : progress(rc, Math.max(0, clock)), Math.max(0, clock));
      if (clock < 0) { g.fillStyle = '#000a'; g.fillRect(0, 0, 720, 320); g.fillStyle = '#fff'; g.font = '700 64px system-ui'; g.textAlign = 'center'; g.fillText(String(Math.ceil(-clock)), 360, 190); }
      if (myVirtual >= mine.total && !ended) { ended = true; return finish(); }
      raf = requestAnimationFrame(frame);
    };
    let myVirtual = 0;
    async function finish() {
      bt.disabled = true; let f = await api('/race/finish', { id: D.id, boosts });
      for (let i = 0; f.status === 429 && i < 6; i++) { await new Promise(r => setTimeout(r, 1000)); f = await api('/race/finish', { id: D.id, boosts }); }
      if (f.status !== 200) { msg = say(f.d.error); update(f.d); return race(); }
      update(f.d); head(); const R = f.d.result, ord = ['1st', '2nd', '3rd', '4th'];
      stage.innerHTML = '<div class="ca-card"><h2 style="margin:0">' + ord[R.place - 1] + ' place' + (R.place === 1 ? ' \u{1F3C6}' : '') + '</h2><ol>' + [...R.racers].sort((a, b) => a.total - b.total).map(x => '<li>' + (x.you ? '<b>' : '') + esc(x.name) + (x.human && !x.you ? ' (player)' : '') + ' \u00B7 ' + x.total.toFixed(1) + 's' + (x.you ? '</b>' : '') + '</li>').join('') + '</ol><p>\u{1F33E} +' + R.seeds + (R.firstWin ? ' (first win bonus)' : '') + (R.unlocked ? '<br><b>\u{1F389} ' + esc(cat.leagues.find(l => l.id === R.unlocked).name) + ' unlocked!</b>' : '') + '</p><button class="ca-btn" data-again>Race again</button> <button class="ca-btn alt" data-back>Back</button></div>';
      stage.querySelector('[data-again]').onclick = () => startRace(raceId); stage.querySelector('[data-back]').onclick = race;
    }
    frame();
  }
  function drawRace(g, D, segs, total, prog, t) {
    const W = 720, H = 290, X0 = 90, X1 = 690, laneH = 62; g.clearRect(0, 0, W, H); let d = 0;
    for (const s of segs) { g.fillStyle = TERRAIN[s.terrain][1]; g.fillRect(X0 + (d / total) * (X1 - X0), 30, (s.len / total) * (X1 - X0), 4 * laneH); d += s.len; }
    g.fillStyle = '#0006'; g.fillRect(0, 0, W, 30); g.fillStyle = '#fff'; g.font = '13px system-ui'; g.textAlign = 'left'; d = 0;
    for (const s of segs) { g.fillText(TERRAIN[s.terrain][2] + ' ' + TERRAIN[s.terrain][0], X0 + (d / total) * (X1 - X0) + 4, 20); d += s.len; }
    g.fillStyle = '#fff'; g.fillRect(X1, 30, 4, 4 * laneH);
    D.racers.forEach((rc, i) => {
      const y = 30 + i * laneH + laneH / 2, x = X0 + (prog(rc) / total) * (X1 - X0); g.fillStyle = '#0003'; g.fillRect(0, 30 + i * laneH + laneH - 1, W, 1);
      g.fillStyle = rc.you ? '#ffd29a' : '#fff'; g.font = '12px system-ui'; g.textAlign = 'left'; g.fillText((rc.name + (rc.human && !rc.you ? '*' : '')).slice(0, 10), 4, y + 4);
      const seg = segs[Math.min(segs.length - 1, rc.ends.findIndex(e => t < e) < 0 ? segs.length - 1 : rc.ends.findIndex(e => t < e))];
      drawChicken(g, Math.min(x, X1 - 10) + 10, y - 2, 52, { frame: t * 10 + i, flap: seg.terrain === 'fly', hat: itemOf(rc.hat), body: rc.you ? '#fff3e0' : ['#e8d8c4', '#d9c3a0', '#c8c0b8'][i % 3] });
    });
  }
  // ---- Shop (prices come from the server catalog as a per-currency map; only the seeds currency exists today)
  function shop() {
    const hasChicken = !!cat.chicken && cat.currencies.some(c => c.id === 'chicken');
    if (!hasChicken) shopCur = 'seeds';
    const cur = shopCur, label = shopCur === 'chicken' ? 'CHICKEN' : cat.currencies[0].label;
    body.innerHTML = '<div class="ca-msg" data-msg>' + esc(msg) + '</div><div class="ca-card"><b>\u{1F33E} ' + S.seeds + ' Seeds</b>' + (hasChicken ? ' <span class="ca-row" style="display:inline-flex;margin-left:10px"><button class="ca-btn ' + (cur === 'seeds' ? '' : 'alt') + '" data-cur="seeds">Seeds</button><button class="ca-btn ' + (cur === 'chicken' ? '' : 'alt') + '" data-cur="chicken">CHICKEN</button></span>' : '') + '<br><small>' + (cur === 'chicken' ? 'Pay with CHICKEN from your Xaman wallet. 100% of the CHICKEN you spend is burned. Small amounts only.' : 'Earn seeds by training and racing. Hats and gear are just for style. Food gives short boosts.') + '</small></div><div data-order></div>' +
      [['food', 'Food'], ['hat', 'Hats'], ['gear', 'Gear']].map(([k, n]) => '<div class="ca-card"><h3 style="margin:0 0 8px">' + n + '</h3><div class="ca-grid" data-sec="' + k + '"></div></div>').join('');
    body.querySelectorAll('[data-cur]').forEach(b => b.onclick = () => { shopCur = b.dataset.cur; msg = ''; render(); });
    for (const it of cat.items) {
      const price = cur === 'chicken' ? cat.chicken.prices[it.id] : it.prices[cur]; if (!price) continue;
      const card = document.createElement('div'); card.className = 'ca-card'; card.style.margin = 0;
      const owned = it.kind !== 'food' && S.items[it.id], eq = S.equipped[it.kind] === it.id;
      card.innerHTML = '<b>' + esc(it.name) + '</b><br><small>' + esc(it.desc) + (it.kind === 'food' && S.items[it.id] ? ' \u00B7 own ' + S.items[it.id] : '') + '</small><div style="margin-top:8px"></div>';
      if (it.color && it.kind !== 'food') { const c = document.createElement('canvas'); c.width = 90; c.height = 80; drawChicken(c.getContext('2d'), 40, 42, 70, it.kind === 'hat' ? { hat: it } : { gear: it }); card.insertBefore(c, card.firstChild); }
      const b = document.createElement('button'); b.className = 'ca-btn' + (owned ? ' alt' : ''); const slot = card.lastChild;
      if (owned) { b.textContent = eq ? 'Take off' : 'Wear'; b.onclick = () => act('/equip', { item: eq ? null : it.id, slot: it.kind }, eq ? 'Taken off.' : it.name + ' on!'); }
      else if (cur === 'chicken') { b.textContent = '\u{1F414} ' + price + ' CHICKEN'; b.onclick = () => payChicken(it, price); }
      else { b.textContent = '\u{1F33E} ' + price; b.disabled = S.seeds < price; b.onclick = () => act('/shop/buy', { item: it.id, currency: cur }, 'Bought ' + it.name + '.'); }
      slot.append(b); body.querySelector('[data-sec="' + it.kind + '"]').append(card);
    }
  }
  // CHICKEN checkout: the server makes a pending order, the player signs one Xaman payment to the issuer, the server verifies the ledger and credits.
  async function payChicken(it, price) {
    const r = await api('/shop/order', { item: it.id });
    if (r.status !== 200) { msg = say(r.d.error); return render(); }
    const slot = body.querySelector('[data-order]'), o = r.d.order, p = r.d.payload; let alive = true, tries = 0;
    slot.innerHTML = '<div class="ca-card"><b>Pay ' + price + ' CHICKEN for ' + esc(it.name) + '</b><p style="margin:6px 0">Sign the payment in Xaman. It goes to the CHICKEN issuer, which burns it. Nothing goes to the treasury.</p>' +
      '<a class="ca-btn" style="display:inline-block;text-decoration:none;line-height:28px" target="_blank" rel="noopener" href="' + esc(p.deeplink) + '">Open Xaman</a> <button class="ca-btn alt" data-cancel-order>Close</button>' +
      (p.qr ? '<div style="margin-top:8px"><img alt="Xaman QR code" width="160" height="160" src="' + esc(p.qr) + '"></div>' : '') + '<div class="ca-msg" data-ostat>Waiting for your signature\u2026</div></div>';
    const prevStop = stop; stop = () => { alive = false; prevStop?.(); };
    slot.querySelector('[data-cancel-order]').onclick = () => { alive = false; slot.innerHTML = ''; };
    while (alive && tries++ < 225) {
      await new Promise(res => setTimeout(res, 4000)); if (!alive) break;
      const v = await api('/shop/order/verify', { id: o.id });
      if (v.status === 200 && v.d.ok) { alive = false; msg = 'Bought ' + it.name + '! ' + price + ' CHICKEN burned.'; update(v.d); return render(); }
      if (v.d.error === 'declined') { alive = false; msg = say('declined'); return render(); }
      const st = slot.querySelector('[data-ostat]'); if (st && v.d.reason && v.d.reason !== 'waiting_for_signature') st.textContent = v.d.reason === 'not_validated_yet' || v.d.reason === 'tx_not_found' ? 'Confirming on the ledger\u2026' : 'That payment didn\u2019t match this order. Try again.';
    }
  }
  async function act(path, b, ok) { const r = await api(path, b); msg = r.status === 200 ? ok : say(r.d.error); update(r.d); render(); }

  body.innerHTML = '<div class="ca-card">Loading your chicken\u2026</div>'; load();
  timers.push(setInterval(() => { if (S && tab === 'barn' && !stop && S.energy < S.energyMax) api('').then(r => { if (r.status === 200 && tab === 'barn' && !stop) { update(r.d); render(); } }); }, 20000));
  window.__chickenAcademy = { get state() { return S; }, tab: t => { stop?.(); stop = null; tab = t; render(); }, close };
}
if (typeof window !== 'undefined') window.openChickenAcademy = openChickenAcademy;
