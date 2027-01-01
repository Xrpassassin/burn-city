// Game-style Settings menu smoke (sw bc-v298-settings-menu).
//   PLAYWRIGHT_DIR=/path/with/node_modules node scripts/game-menu-smoke.mjs http://127.0.0.1:8080 [outDir]
//   GM_VIEWPORTS=se,i13,i13l,desk  GM_PHASES=city,modes,pages,classic
// city:    the ⚙ gear is on screen, ≥44 px and overlaps nothing; it opens the menu; every tab lays out with no overlaps,
//          ≥44 px targets, inside the safe viewport; each setting still toggles the same control / storage key;
//          keyboard nav (↑/↓, ←/→, Enter, Q/E, Esc) and Esc-in-Orbit; Reset to defaults; quality needs Apply (no reload).
// modes:   in Explore, the Burn Tower, the Undercroft hub, space flight, Burn Station and the ISS the gear stays visible,
//          clear of that mode's HUD, and opens the menu.
// pages:   Zombies, Homefront, Eternal Grind, the Undercroft RPG and the Meme Planet show the gear and open the menu.
// classic: ?menu=classic keeps the old in-HUD Settings and adds no gear.
// Read-only: no wallet, payment or server writes.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire((process.env.PLAYWRIGHT_DIR || process.cwd()) + '/node_modules/');
const { chromium } = require('playwright');
const BASE = (process.argv[2] || 'http://127.0.0.1:8080').replace(/\/$/, '');
const OUT = process.argv[3] || '';
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const ALL = { se: { width: 320, height: 568, mobile: true }, i13: { width: 390, height: 664, mobile: true }, i13l: { width: 750, height: 342, mobile: true }, desk: { width: 1280, height: 800, mobile: false } };
const VIEWS = (process.env.GM_VIEWPORTS || 'se,i13,i13l,desk').split(',');
const PHASES = (process.env.GM_PHASES || 'city,classic').split(',');
const fails = [], log = (...a) => console.log(...a);
const fail = (v, m) => { fails.push(`${v}: ${m}`); console.log('  FAIL', v, m); };
const shot = (page, name) => OUT ? page.screenshot({ path: `${OUT}/${name}.png`, timeout: 60000 }).catch(e => log('screenshot skipped', e.message.split('\n')[0])) : null;
const click = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);
const key = async (page, k) => { await page.keyboard.press(k); await page.waitForTimeout(120); };

// the gear: visible, ≥44 px, inside the safe viewport, and no visible HUD element intersects it
const gearCheck = () => {
  const g = document.getElementById('bcMenuGear'); if (!g || g.hidden) return { err: 'gear missing/hidden' };
  const r = g.getBoundingClientRect(), cs = getComputedStyle(g);
  if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .3) return { err: 'gear not visible' };
  if (r.width < 44 || r.height < 44) return { err: `gear ${r.width}x${r.height} < 44` };
  if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return { err: 'gear off-screen' };
  const hit = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e === g || g.contains(e) || e.closest('#labels,#tip,#bcGameMenu,.sr-m')) continue;   // world-tracking labels (tower names, space destination markers) move with the camera
    const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < .05) continue;
    if (typeof e.checkVisibility === 'function' && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const q = e.getBoundingClientRect(); if (q.width < 3 || q.height < 3 || q.width * q.height > innerWidth * innerHeight * .5) continue;
    if (e.tagName === 'CANVAS' && q.width * q.height > innerWidth * innerHeight * .3) continue;
    // what the element draws: its box when it paints one (background, border, shadow, control, image), else its own text
    const paints = /^(BUTTON|INPUT|SELECT|CANVAS|IMG|SVG|VIDEO|TEXTAREA)$/i.test(e.tagName) || s.backgroundImage !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderBottomWidth) > 0 || s.boxShadow !== 'none';
    const over = q2 => Math.min(r.right, q2.right) - Math.max(r.left, q2.left) > 1 && Math.min(r.bottom, q2.bottom) - Math.max(r.top, q2.top) > 1;
    let ink = paints && over(q);
    if (!ink && !paints) for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); if ([...rg.getClientRects()].some(over)) { ink = true; break; } }
    {
      if (ink) hit.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]) + ` ${q.left | 0},${q.top | 0} ${q.width | 0}x${q.height | 0}`);
    }
  }
  return { rect: [r.left | 0, r.top | 0], spot: g.dataset.spot, hit: hit.slice(0, 6) };
};
// inside the open menu: no overlaps between controls, targets ≥44, everything inside the viewport
const menuCheck = () => {
  const out = [], root = document.getElementById('bcGameMenu'), frame = root.querySelector('.gm-frame'), body = root.querySelector('.gm-body'), fr = frame.getBoundingClientRect(), br = body.getBoundingClientRect();
  if (fr.left < 0 || fr.top < 0 || fr.right > innerWidth + .5 || fr.bottom > innerHeight + .5) out.push('frame outside viewport');
  if (document.scrollingElement.scrollTop > 0 || document.scrollingElement.scrollHeight > innerHeight + 2 && getComputedStyle(document.body).overflow !== 'hidden') { /* page itself must not scroll */ }
  const vis = e => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || e.closest('[hidden]')) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const clipped = e => { if (!e.closest('.gm-body')) return false; const r = e.getBoundingClientRect(); return r.top < br.top - 1 || r.bottom > br.bottom + 1; };   // scrolled (partly) out of the panel: clipped by it, not overlapping
  const els0 = [...root.querySelectorAll('.gm-tab,.gm-hbtn,.gm-pane:not([hidden]) .gm-row,.gm-pane:not([hidden]) .gm-ctl>button,.gm-pane:not([hidden]) .gm-ctl>a,.gm-pane:not([hidden]) select,.gm-pane:not([hidden]) input')].filter(vis), els = els0.filter(e => !clipped(e));
  const inView = r => r.bottom > br.top + 1 && r.top < br.bottom - 1;
  for (const e of els) {
    const r = e.getBoundingClientRect(), nm = (e.id || e.dataset.id || e.dataset.tab || e.className || e.tagName).toString().slice(0, 24);
    // layout size (offset*), so the open animation's scale doesn't count
    if (e.matches('.gm-tab,.gm-hbtn,.gm-ctl>button,.gm-ctl>a,select') && (e.offsetHeight < 44 || e.offsetWidth < 44)) out.push(`${nm} target ${e.offsetWidth}x${e.offsetHeight}`);
    if (e.matches('.gm-row:not(.info)') && e.offsetHeight < 44) out.push(`${nm} row ${r.height | 0}px`);
    if (e.closest('.gm-body') && inView(r) && e.matches('.gm-ctl>*') && (r.right > br.right + 1 || r.left < br.left - 1)) out.push(`${nm} spills sideways`);
    if (e.matches('.gm-tab') && (r.right > fr.right + 1 || r.bottom > fr.bottom + 1)) { const t = e.parentElement.getBoundingClientRect(); if (r.left < t.right && r.top < t.bottom && r.right > t.right + 1 && r.bottom > t.bottom + 1) out.push(`${nm} tab outside`); }
  }
  // pairwise overlaps among leaf controls (rows contain controls, so compare controls with controls and rows with rows)
  const leaves = els.filter(e => !e.matches('.gm-row'));
  const rows = els.filter(e => e.matches('.gm-row'));
  for (const set of [leaves, rows]) for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) {
    const a = set[i].getBoundingClientRect(), b = set[j].getBoundingClientRect();
    if (set[i].contains(set[j]) || set[j].contains(set[i])) continue;
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ix > 1 && iy > 1) out.push(`overlap ${(set[i].id || set[i].dataset.id || set[i].className).toString().slice(0, 20)} × ${(set[j].id || set[j].dataset.id || set[j].className).toString().slice(0, 20)}`);
  }
  // text must not be clipped sideways inside rows
  for (const b of root.querySelectorAll('.gm-pane:not([hidden]) .gm-txt b')) if (vis(b) && !clipped(b) && b.scrollWidth > b.clientWidth + 2) out.push('title clipped: ' + b.textContent);
  return out;
};

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const newPage = async (v, url) => {
  const vp = ALL[v], ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('bc_guide', '1'); } catch { } });
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', e => page.errs.push(e.message.slice(0, 160)));
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  return { ctx, page };
};
const cityReady = async (page, v) => {
  await page.waitForFunction(() => !!window.__ready, null, { timeout: 150000, polling: 1000 }).catch(() => fail(v, 'city never ready'));
  let booted = false; for (let i = 0; i < 3 && !booted; i++) booted = await page.waitForFunction(() => !!(window.__bcMenu && document.getElementById('bcMenuGear')), null, { timeout: 30000, polling: 500 }).then(() => true).catch(() => false);   // an auto-quality reload can restart the page once
  if (!booted) fail(v, 'menu never booted');
  await page.waitForTimeout(5000);
};
const gearOk = async (page, v, tag) => {
  // the gear re-places itself once a second; give a moving HUD a moment
  let g; for (let i = 0; i < 4; i++) { g = await page.evaluate(gearCheck); if (!g.err && !g.hit.length) break; await page.waitForTimeout(1200); }
  if (g.err) fail(v, `${tag}: ${g.err}`); else if (g.hit.length) fail(v, `${tag}: gear overlaps ${g.hit.join('; ')}`);
  else log(`  ${v} ${tag}: gear ok at ${g.rect} (${g.spot})`);
  return g;
};
const opensFromGear = async (page, v, tag) => {
  await click(page, '#bcMenuGear'); await page.waitForTimeout(500);
  const on = await page.evaluate(() => window.__bcMenu?.isOpen() && document.getElementById('bcGameMenu').classList.contains('on'));
  if (!on) fail(v, `${tag}: gear did not open the menu`);
  await shot(page, `${v}-${tag}-menu`);
  await page.evaluate(() => window.__bcMenu?.close({ instant: true })); await page.waitForTimeout(300);
  return on;
};

try {
  for (const v of VIEWS) {
    if (PHASES.includes('city')) {
      log(`[${v}] city`);
      const { ctx, page } = await newPage(v, '/?noguide=1&recap=1');
      await cityReady(page, v);
      await gearOk(page, v, 'orbit'); await shot(page, `${v}-orbit`);
      // open from the gear, then every tab
      await click(page, '#bcMenuGear'); await page.waitForTimeout(600);
      if (!await page.evaluate(() => window.__bcMenu.isOpen())) fail(v, 'gear did not open the menu');
      if (!await page.evaluate(() => !!window.__cityPaused)) fail(v, 'world not paused behind the menu');
      for (const t of ['game', 'graphics', 'audio', 'controls', 'space', 'account', 'help']) {
        const shown = await page.evaluate(t => { const b = document.getElementById('gmTab-' + t); if (!b || b.hidden) return false; b.click(); return true; }, t);
        if (!shown) { if (t !== 'audio' && t !== 'account') fail(v, `tab ${t} missing`); continue; }
        await page.waitForTimeout(250);
        const bad = await page.evaluate(menuCheck); if (bad.length) fail(v, `tab ${t}: ${bad.slice(0, 5).join('; ')}`);
        await shot(page, `${v}-tab-${t}`);
        // scroll to the end of long tabs and check again
        const more = await page.evaluate(() => { const b = document.querySelector('#bcGameMenu .gm-body'); if (b.scrollHeight <= b.clientHeight + 4) return false; b.scrollTop = b.scrollHeight; return true; });
        if (more) { await page.waitForTimeout(150); const bad2 = await page.evaluate(menuCheck); if (bad2.length) fail(v, `tab ${t} (end): ${bad2.slice(0, 5).join('; ')}`); }
      }
      if (await page.evaluate(() => document.scrollingElement.scrollTop !== 0)) fail(v, 'page scrolled behind the menu');
      // The late-mounted Account action must be a genuine accessible button,
      // not only a SPEC entry. Exercise the same existing unsigned picker.
      await page.evaluate(() => window.__bcMenu.setTab('account'));
      const nftButton = page.getByRole('button', { name:'Choose NFT character', exact:true });
      if (await nftButton.count() !== 1 || !await nftButton.isVisible()) fail(v, 'one visible NFT character action missing');
      else {
        await nftButton.click();
        const modal = page.getByRole('dialog', { name:'Choose your NFT character' });
        if (!await modal.isVisible() || !await modal.getByText(/Sign in with XAMAN first/).isVisible()) fail(v, 'NFT Account action did not open existing signed-out picker');
        if (await page.evaluate(() => !window.__exploreLock?.() || window.__bcMenu.isOpen())) fail(v, 'NFT picker failed to own modal input');
        await modal.getByRole('button', {name:'Close'}).click();
        if (await modal.count() || await page.evaluate(() => !!window.__exploreLock?.())) fail(v, 'NFT picker close did not restore input');
        await click(page, '#bcMenuGear'); await page.waitForTimeout(500);
        if (!await page.evaluate(() => window.__bcMenu.isOpen())) fail(v, 'menu did not reopen after NFT picker');
      }
      // every adopted setting still drives the same control + storage key
      const res = await page.evaluate(async () => {
        const out = [], wait = ms => new Promise(r => setTimeout(r, ms)), M = window.__bcMenu;
        const KEY = { shakeOpt: 'bc_shake', aegisToggle: 'bc_aegis', f_alerts: 'bc_f_alerts', f_realtime: 'bc_f_realtime', f_whale: 'bc_f_whale', f_bag: 'bc_f_bag', f_recap: 'bc_f_recap', f_weather: 'bc_f_weather' };
        for (const s of M.spec.filter(s => s.kind === 'toggle')) {
          const el = document.getElementById(s.id); if (!el) { if (!/^f_|aegis/.test(s.id)) out.push(s.id + ' missing'); continue; }
          const row = el.closest('.gm-row'); if (!row || !M.root.contains(row)) { out.push(s.id + ' not in menu'); continue; }
          M.setTab(s.tab); await wait(30);
          let fired = 0; const h = () => fired++; el.addEventListener('change', h);
          const before = el.checked; row.querySelector('.gm-txt b').click(); await wait(60);
          if (el.checked === before || !fired) out.push(`${s.id} row click did not toggle`);
          if (KEY[s.id] && localStorage.getItem(KEY[s.id]) !== (el.checked ? '1' : '0')) out.push(`${s.id} did not write ${KEY[s.id]}`);
          row.querySelector('.gm-txt b').click(); await wait(60); el.removeEventListener('change', h);
          if (el.checked !== before) out.push(`${s.id} did not toggle back`);
        }
        // weather: › steps the real select and the chip follows
        M.setTab('game'); const w = document.getElementById('weather'), w0 = w.value, chip0 = document.getElementById('wchip')?.textContent;
        w.closest('.gm-row').querySelectorAll('.gm-step')[1].click(); await wait(80);
        if (w.value === w0) out.push('weather › did not change'); if (window.__weatherMode?.() !== w.value) out.push('weather mode did not follow');
        if (document.getElementById('wchip') && document.getElementById('wchip').textContent === chip0) out.push('weather chip did not update');
        w.closest('.gm-row').querySelectorAll('.gm-step')[0].click(); await wait(80); if (w.value !== w0) out.push('weather ‹ did not go back');
        // quality: stepping only marks Apply (no reload); closing drops it
        M.setTab('graphics'); const q = document.getElementById('quality'), q0 = q.value; q.closest('.gm-row').querySelectorAll('.gm-step')[1].click(); await wait(80);
        if (!q.closest('.gm-row').classList.contains('pending')) out.push('quality › did not ask for Apply');
        M.close({ instant: true }); await wait(50); if (q.value !== q0) out.push('quality pick not dropped on close');
        // A native select change must use the same pending/Apply path as ›.
        M.open(); M.setTab('graphics'); const saved = localStorage.getItem('bc_quality');
        q.selectedIndex = (q.selectedIndex + 1) % q.options.length; q.dispatchEvent(new Event('change', { bubbles: true }));
        if (!q.closest('.gm-row').classList.contains('pending') || localStorage.getItem('bc_quality') !== saved) out.push('direct quality pick bypassed Apply');
        M.close({ instant: true }); if (q.value !== q0) out.push('direct quality pick not dropped on close');
        M.open(); return out;
      });
      for (const r of res) fail(v, r);
      // Audio is still the original toolbar action. Hold its native resume
      // promise, never actually resume sound in this mock, then reject. A
      // rejected start must not display/persist On or leak an error.
      const audioState = await page.evaluate(async () => {
        const M=window.__bcMenu,A=window.AudioContext||window.webkitAudioContext, wait=ms=>new Promise(r=>setTimeout(r,ms));
        if(!A||!document.getElementById('gm_audio'))return null;
        const native=A.prototype.resume;let reject;
        try{
          A.prototype.resume=()=>new Promise((_,r)=>reject=r);
          M.setTab('audio');const cb=document.getElementById('gm_audio'),row=cb.closest('.gm-row'),real=document.getElementById('audio');
          const read=()=>({checked:cb.checked,on:!!window.__city.audio().on,pressed:real.getAttribute('aria-pressed'),status:row.dataset.audioState,stored:localStorage.getItem('bc_sound')});
          cb.click();for(let i=0;i<20&&row.dataset.audioState!=='starting';i++)await wait(50);
          const starting=read();if(!reject)return {starting,error:'resume not called'};
          reject(new DOMException('Controlled audio rejection','NotAllowedError'));
          for(let i=0;i<20&&row.dataset.audioState!=='unavailable';i++)await wait(50);
          const rejected=read();
          // Reset a second pending start; its eventual rejection must not
          // overwrite the explicitly reset Off state or leave a stale On.
          cb.click();for(let i=0;i<20&&row.dataset.audioState!=='starting';i++)await wait(50);
          document.getElementById('gmReset').click();document.getElementById('gmReset').click();
          for(let i=0;i<20&&row.dataset.audioState!=='off';i++)await wait(50);
          const reset=read();if(reject)reject(new DOMException('Late audio rejection','NotAllowedError'));await wait(80);
          return {starting,rejected,reset,late:read()};
        }finally{A.prototype.resume=native;}
      });
      if(audioState){
        const muted=s=>s&&!s.checked&&!s.on&&s.pressed==='false'&&s.stored!=='1';
        if(audioState.error||audioState.starting?.status!=='starting'||!muted(audioState.starting)||audioState.rejected?.status!=='unavailable'||!muted(audioState.rejected)||audioState.reset?.status!=='off'||!muted(audioState.reset)||audioState.late?.status!=='off'||!muted(audioState.late))fail(v,'Audio rejected/pending-reset state '+JSON.stringify(audioState));
      }
      // keyboard: arrows, Enter, Q/E, Esc
      await page.evaluate(() => window.__bcMenu.setTab('graphics'));
      const k0 = await page.evaluate(() => window.__bcMenu.sel());
      await key(page, 'ArrowDown'); const k1 = await page.evaluate(() => window.__bcMenu.sel());
      if (k0 === k1) fail(v, 'ArrowDown did not move the selection');
      await key(page, 'e'); if (await page.evaluate(() => window.__bcMenu.tab()) !== 'audio' && await page.evaluate(() => window.__bcMenu.tab()) !== 'controls') fail(v, 'E did not go to the next tab');
      await key(page, 'q'); if (await page.evaluate(() => window.__bcMenu.tab()) !== 'graphics') fail(v, 'Q did not go back a tab');
      const dofRow = await page.evaluate(() => { const rs = window.__bcMenu.rows(); return rs.indexOf('dof'); });
      for (let i = 0; i < 12; i++) { if (await page.evaluate(() => window.__bcMenu.sel()) === 'dof') break; await key(page, (await page.evaluate(() => window.__bcMenu.rows().indexOf(window.__bcMenu.sel()))) < dofRow ? 'ArrowDown' : 'ArrowUp'); }
      const d0 = await page.evaluate(() => document.getElementById('dof').checked);
      await key(page, 'Enter'); if (await page.evaluate(() => document.getElementById('dof').checked) === d0) fail(v, 'Enter did not toggle depth of field');
      await key(page, 'ArrowLeft'); if (await page.evaluate(() => document.getElementById('dof').checked)) fail(v, 'ArrowLeft did not switch it off');
      // reset to defaults (two taps)
      await page.evaluate(() => { const d = document.getElementById('dof'); if (!d.checked) d.click(); const s = document.getElementById('shakeOpt'); if (s.checked) s.click(); });
      await click(page, '#gmReset'); await click(page, '#gmReset'); await page.waitForTimeout(200);
      const rs = await page.evaluate(() => ({ dof: document.getElementById('dof').checked, shake: document.getElementById('shakeOpt').checked, key: localStorage.getItem('bc_shake') }));
      if (rs.dof || !rs.shake || rs.key !== '1') fail(v, 'Reset did not restore Graphics defaults ' + JSON.stringify(rs));
      await key(page, 'Escape'); if (await page.evaluate(() => window.__bcMenu.isOpen())) fail(v, 'Esc did not close');
      if (await page.evaluate(() => !!window.__cityPaused)) fail(v, 'world still paused after close');
      await page.waitForTimeout(400); await page.evaluate(() => { document.getElementById('recap')?.remove(); document.activeElement?.blur(); });
      await key(page, 'Escape'); await page.waitForTimeout(300);
      if (!await page.evaluate(() => window.__bcMenu.isOpen())) fail(v, 'Esc in Orbit did not open Settings'); else await key(page, 'Escape');
      // the old entry points open the new menu
      for (const sel of ['#secSettings>summary', '#wchip']) {
        const ok = await page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; e.click(); return window.__bcMenu.isOpen(); }, sel);
        if (ok === false) fail(v, `${sel} did not open the menu`); await page.evaluate(() => window.__bcMenu.close({ instant: true }));
      }
      // Explore: the gear stays and the pause menu has Settings
      await page.evaluate(() => document.querySelector('[data-m="explore"]')?.click()); await page.waitForTimeout(2500);
      await gearOk(page, v, 'explore'); await shot(page, `${v}-explore`);
      await opensFromGear(page, v, 'explore');
      if (page.errs.length) log('  page errors:', page.errs.slice(0, 3).join(' | '));
      await ctx.close();
    }
    if (PHASES.includes('modes')) {
      log(`[${v}] modes`);
      const { ctx, page } = await newPage(v, '/?noguide=1&weather=clear&spacetest=1&isstest=1&stationtest=1&towertest=1&ugtest=1&penthousetest=1&debug=1');
      await cityReady(page, v);
      const wait = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await page.evaluate(fn).catch(() => false)) return true; await page.waitForTimeout(800); } return false; };
      const check = async (name, ok) => {
        if (!ok) { log(`  ${v} ${name}: could not enter (unverified)`); fails.push(`${v}: ${name}: not entered (unverified)`); return; }
        await page.waitForTimeout(3000); await shot(page, `${v}-mode-${name}`); await gearOk(page, v, name); await opensFromGear(page, v, name);
      };
      // Burn Tower + Penthouse lift, Undercroft hub
      await page.evaluate(() => window.__openBurnTowerInterior?.());
      await check('tower', await wait(() => !!window.__burnTowerOpen, 60000));
      if (await page.evaluate(() => typeof window.__penthouse?.enter === 'function')) { await page.evaluate(() => window.__penthouse.enter()); await check('penthouse', await wait(() => { const s = window.__penthouse.state; return !!(typeof s === 'function' ? s() : s)?.inside; }, 45000)); }
      await page.evaluate(() => window.__closeBurnTowerInterior?.()); await page.waitForTimeout(3000);
      await page.evaluate(() => window.__undercroft?.enter()); await check('undercroft-hub', await wait(() => !!window.__undercroft?.active, 60000));
      await page.evaluate(() => window.__undercroft?.exit?.()); await page.waitForTimeout(4000);
      // CB1 → space → Burn Station (docked, inside) → ISS (docked, inside)
      await wait(() => !!window.__citySpace?.ready, 60000);
      await page.evaluate(() => window.__citySpace.launch({ destination: 'free-flight' }));
      await check('space-flight', await wait(() => window.__citySpace.roam.state().ready && window.__citySpace.roam.state().stage === 'pilot', 240000));
      await page.evaluate(() => window.__citySpace.roam.toSpace());
      const inSpace = await wait(() => window.__citySpace.roam.state().stage === 'space', 180000); await check('space-roam', inSpace);
      if (inSpace) {
        await page.evaluate(async () => { for (let i = 0; i < 20; i++) { window.__citySpace.roam.tp('burn-station', 200); await new Promise(r => setTimeout(r, 120)); const p = window.__citySpace.roam.prompt?.(); if (p?.action === 'dock-station') { window.__citySpace.roam.act(); return; } } });
        const docked = await wait(() => window.__citySpace.station?.state().stage === 'bst-docked', 60000); await check('station-docked', docked);
        if (docked) {
          await page.evaluate(() => window.__citySpace.station.enter());
          await check('station-inside', await wait(() => !!window.__citySpace.station.state().inside?.active, 120000));
          await page.evaluate(() => window.__citySpace.station.leave()); await page.waitForTimeout(4000);
        }
        // ISS: undock if needed, then dock (steer the approach like the ISS smoke) and go inside
        await page.evaluate(() => { const s = window.__citySpace.roam.state(); if (s.stage !== 'space') window.__citySpace.roam.act(); });
        await wait(() => window.__citySpace.roam.state().stage === 'space', 30000);
        await page.evaluate(() => window.__citySpace.roam.tp('iss', 140));
        if (await wait(() => window.__citySpace.roam.state().prompt?.action === 'dock', 20000)) {
          await page.evaluate(() => window.__citySpace.roam.act());
          const end = Date.now() + 90000;
          while (Date.now() < end) { const f = await page.evaluate(() => window.__citySpace.state().flight); if (!f || f.phase === 'docked') break;
            if (f.phase === 'approach') { const k = Math.abs(f.x) > .08 ? (f.x < 0 ? 'ArrowRight' : 'ArrowLeft') : Math.abs(f.y) > .08 ? (f.y < 0 ? 'ArrowUp' : 'ArrowDown') : 'Space'; await page.keyboard.down(k); await page.waitForTimeout(400); await page.keyboard.up(k); } else await page.waitForTimeout(500); }
          const issDocked = await wait(() => window.__citySpace.state().stage === 'docked', 30000); await check('iss-docked', issDocked);
          if (issDocked) { await page.evaluate(() => window.__citySpace.iss.enter()); await check('iss-inside', await wait(() => window.__citySpace.iss.state().stage === 'iss-inside', 90000)); }
        } else await check('iss-docked', false);
      }
      if (page.errs.length) log('  page errors:', page.errs.slice(0, 3).join(' | '));
      await ctx.close();
    }
    if (PHASES.includes('pages')) {
      log(`[${v}] pages`);
      for (const [name, url] of [['zombies', '/arena/'], ['homefront', '/arena/homefront.html'], ['eternal-grind', '/dungeon/'], ['undercroft-rpg', '/undercroft/'], ['memes-planet', '/memes-planet/']]) {
        const { ctx, page } = await newPage(v, url);
        await page.waitForFunction(() => !!(window.__bcMenu && document.getElementById('bcMenuGear')), null, { timeout: 60000, polling: 500 }).catch(() => fail(v, `${name}: menu never booted`));
        await page.waitForTimeout(9000);
        await shot(page, `${v}-page-${name}`);
        await gearOk(page, v, name); await opensFromGear(page, v, name);
        await page.evaluate(() => window.__bcMenu.open()); await page.waitForTimeout(400);
        const bad = await page.evaluate(menuCheck); if (bad.length) fail(v, `${name} menu: ${bad.slice(0, 4).join('; ')}`);
        if (name === 'zombies' && ALL[v].width <= 360) {
          // The compact arena is a scrollable lobby, not a full-screen modal.
          // The existing gear must remain physically reachable even after
          // scrolling past the first cards, not only programmatically clickable.
          await page.evaluate(() => window.__bcMenu.close({ instant:true }));
          const scrolled = await page.evaluate(() => { const lobby = document.getElementById('menu'); lobby.scrollTop = lobby.scrollHeight; return lobby.scrollTop; });
          if (!(scrolled > 0)) fail(v, 'arena lobby did not scroll');
          // A full-size scroll background may be behind the gear in a
          // legitimate clear slot. It is not an interactive control. Keep
          // the topmost-hit proof and separately check every visible
          // control's clipped geometry (including gaps between samples).
          await page.waitForTimeout(1000);
          const hit = await page.evaluate(() => {
            const gear = document.getElementById('bcMenuGear'), r = gear.getBoundingClientRect();
            const lobby = document.getElementById('menu'), css = getComputedStyle(gear), checks = [];
            const controls = 'button,a[href],input,select,textarea,label,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=slider],[role=tab],[role=menuitem],[contenteditable=true],[tabindex]:not([tabindex="-1"]),[onclick]';
            const activeControl = e => { const c = e?.closest(controls); return c && lobby.contains(c) ? c : null; };
            const identify = e => e.id ? '#'+e.id : e.tagName.toLowerCase()+'.'+String(e.className).split(' ')[0];
            for (const dx of [.22, .5, .78].map(f => f * r.width)) for (const dy of [.22, .5, .78].map(f => f * r.height)) {
              const x = r.left + dx, y = r.top + dy, stack = document.elementsFromPoint(x, y);
              checks.push({ gear: stack[0] === gear || gear.contains(stack[0]), background: stack.includes(lobby),
                controls: [...new Set(stack.map(activeControl).filter(Boolean).map(identify))] });
            }
            const intersections = [];
            for (const c of lobby.querySelectorAll(controls)) {
              const cs = getComputedStyle(c);
              if (cs.display === 'none' || cs.visibility !== 'visible' || +cs.opacity < .05 ||
                  (c.checkVisibility && !c.checkVisibility({opacityProperty:true,visibilityProperty:true}))) continue;
              for (const q of c.getClientRects()) {
                // Clip to the viewport and actual nested scroll/overflow
                // ancestors; an offscreen card rectangle is not an occlusion.
                let left=Math.max(0,q.left),top=Math.max(0,q.top),right=Math.min(innerWidth,q.right),bottom=Math.min(innerHeight,q.bottom);
                for(let parent=c.parentElement;parent;parent=parent.parentElement){
                  const st=getComputedStyle(parent),box=parent.getBoundingClientRect(),x=box.left+parent.clientLeft,y=box.top+parent.clientTop;
                  if(parent===lobby||['hidden','scroll','auto','clip'].includes(st.overflowX)){left=Math.max(left,x);right=Math.min(right,x+parent.clientWidth);}
                  if(parent===lobby||['hidden','scroll','auto','clip'].includes(st.overflowY)){top=Math.max(top,y);bottom=Math.min(bottom,y+parent.clientHeight);}
                }
                const width=Math.min(right,r.right)-Math.max(left,r.left),height=Math.min(bottom,r.bottom)-Math.max(top,r.top);
                if(width>1&&height>1)intersections.push({control:identify(c),width,height});
              }
            }
            return { visible: css.visibility === 'visible' && css.display !== 'none' && +css.opacity >= .3,
              fits: r.width >= 44 && r.height >= 44 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
              checks,intersections };
          });
          if (!hit.visible || !hit.fits || hit.intersections.length || !hit.checks.every(x => x.gear && !x.controls.length)) fail(v, 'scrolled arena rendered gear target ' + JSON.stringify(hit));
          else log(v + ' scrolled arena: 9 real topmost gear hit-points; no visible interactive control intersection ' + JSON.stringify(hit));
          await shot(page, `${v}-arena-scrolled-gear`);
          await page.locator('#bcMenuGear').tap();
          if (!await page.evaluate(() => window.__bcMenu.isOpen())) fail(v, 'scrolled arena gear did not open with trusted touch');
          await page.getByRole('button', { name:'Close settings' }).tap();
          if (await page.evaluate(() => window.__bcMenu.isOpen())) fail(v, 'scrolled arena Settings did not close');
        }
        if (page.errs.length) log('  page errors:', page.errs.slice(0, 2).join(' | '));
        await ctx.close();
      }
    }
    if (PHASES.includes('classic')) {
      log(`[${v}] classic`);
      const { ctx, page } = await newPage(v, '/?noguide=1&menu=classic');
      await page.waitForFunction(() => window.__ready, null, { timeout: 150000 }).catch(() => {});
      await page.waitForTimeout(2000);
      const c = await page.evaluate(() => ({ gear: !!document.getElementById('bcMenuGear'), menu: !!window.__bcMenu, weatherInHud: !!document.querySelector('#secSettings #weather'), dofInHud: !!document.querySelector('#secSettings #dof') }));
      if (c.gear || c.menu || !c.weatherInHud || !c.dofInHud) fail(v, 'classic switch: ' + JSON.stringify(c));
      else log(`  ${v} classic ok`);
      await ctx.close();
    }
  }
} finally { await browser.close(); }
if (fails.length) { console.error('Game menu smoke FAILED:\n - ' + fails.join('\n - ')); process.exit(1); }
console.log('Game menu smoke passed:', VIEWS.join(','), PHASES.join(','));
