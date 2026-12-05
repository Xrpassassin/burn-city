// Headless end-to-end smoke of the standalone web build (Chromium + SwiftShader WebGL):
// title → New Game → character creation → intro → walk → fight → save → settings (pause menu) → reload resumes →
// quit to title → Continue → gamepad (fake pad: move + Start pauses) → the Ember Stair camp → climb into Dawnmere Vale →
// walk the vale. Fails on any page error, console error, failed request (404) or missing step.
//   node standalone/dawnmere/test/smoke.mjs [webDir] [--shots DIR] [--phone]
// Needs `playwright` (CI: npm i --no-save playwright@1.56.1 && npx playwright install --with-deps chromium).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const WEB = path.resolve(args.find(a => !a.startsWith('--') && !/^\d/.test(a)) || path.join(HERE, '../dist/web'));
const SHOTS = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
const PHONE = args.includes('--phone');
let pw; try { pw = await import('playwright'); } catch (e) { pw = await import(process.env.PW_MODULE || '/workspace/work/pw2/node_modules/playwright/index.mjs'); }
const { chromium, devices } = pw.default || pw;
const T0 = Date.now(), log = s => console.log(`[${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}s] ${s}`);
const srv = await serve(WEB, 0), BASE = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext(PHONE ? { ...devices['iPhone 13 landscape'] } : { viewport: { width: 1280, height: 720 } });
// SwiftShader is slow: run on Low at half resolution (the settings path is exercised the same way)
await ctx.addInitScript(() => { if (!localStorage.getItem('dv.settings')) localStorage.setItem('dv.settings', JSON.stringify({ quality: 'low', scale: .5, fps: true })); });
// a fake standard gamepad the test can drive (window.__fakePad)
await ctx.addInitScript(() => {
  const pad = { id: 'Fake Standard Gamepad', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  window.__fakePad = { pad, on: false, set(i, v) { pad.buttons[i] = { pressed: !!v, touched: !!v, value: v ? 1 : 0 }; }, axis(i, v) { pad.axes[i] = v; } };
  const orig = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
  navigator.getGamepads = () => window.__fakePad.on ? [pad, null, null, null] : orig();
});
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', e => problems.push('pageerror: ' + String(e).slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') problems.push('console.error: ' + m.text().slice(0, 300)); });
page.on('requestfailed', r => problems.push('requestfailed: ' + r.url()));
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const G = (fn, arg) => page.evaluate(fn, arg);
const wait = (fn, ms = 120000, arg) => page.waitForFunction(fn, arg, { timeout: ms, polling: 250 });
const click = async sel => { await page.waitForSelector(sel, { timeout: 30000 }); await page.evaluate(s => document.querySelector(s).click(), sel); };
const pos = () => G(() => ({ x: window.__ruinG.player.x, z: window.__ruinG.player.z }));
async function holdUntilMoved(key, ms = 20000) { const a = await pos(); await page.keyboard.down(key); await wait(a => Math.hypot(window.__ruinG.player.x - a.x, window.__ruinG.player.z - a.z) > 1, ms, a).catch(() => { }); await page.keyboard.up(key); const b = await pos(); return +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2); }
const step = async (name, f) => { log('… ' + name); await f(); log('✓ ' + name); };
const result = { steps: [] };
let failed = null;
try {
  await step('title screen', async () => {
    await page.goto(BASE + '/undercroft/index.html?ugtest=1', { timeout: 60000 });
    await wait(() => document.querySelector('#dvTitle [data-a="new"]'), 30000);
    const txt = await G(() => document.body.innerText); if (/burn|xrpl|crypto/i.test(txt)) throw new Error('branding on the title: ' + txt.slice(0, 200));
    await shot('01-title');
  });
  await step('new game → character creation', async () => {
    await click('#dvTitle [data-a="new"]');
    await wait(() => window.__ruinG && window.__ruinG.mode === 'create' && document.querySelector('#cNext'), 180000);
    await page.waitForTimeout(800); await shot('02-creation');
    await page.fill('#cName', 'Smoke');
    for (let i = 0; i < 5; i++) { await click('#cNext'); await page.waitForTimeout(500); }
    await wait(() => window.__ruinG.mode === 'play' && window.__ruinG.save.hero, 60000);
  });
  await step('intro (Warden Ossia) → quests accepted', async () => {
    await wait(() => document.querySelector('#nOk'), 15000); await shot('03-intro'); await click('#nOk');
    const q = await G(() => [window.__ruinG.R.questState(window.__ruinG.save, 'lumen'), window.__ruinG.R.questState(window.__ruinG.save, 'tithe')]);
    if (q.join() !== 'active,active') throw new Error('quests ' + q);
    if (await G(() => window.__ruinG.tut)) await G(() => { window.__ruinG.Tut.skip(window.__ruinG); });
  });
  await step('walk', async () => {
    result.walked = await holdUntilMoved('w'); if (result.walked < .5) throw new Error('did not move: ' + result.walked);
  });
  await step('fight', async () => {
    const r = await G(async () => {
      const g = window.__ruinG, P = g.player; let e = null, d = 1e9;
      for (const x of g.enemies) { if (!x.alive) continue; const dd = Math.hypot(x.x - P.x, x.z - P.z); if (dd < d) { d = dd; e = x; } }
      if (!e) return { err: 'no enemy' };
      const hp0 = e.hp; P.x = e.x - 1.3; P.z = e.z; P.yaw = Math.atan2(e.x - P.x, e.z - P.z);
      for (let i = 0; i < 40 && e.alive && e.hp >= hp0; i++) { g.player.yaw = Math.atan2(e.x - g.player.x, e.z - g.player.z); g.player.x = e.x - Math.sin(g.player.yaw) * 1.2; g.player.z = e.z - Math.cos(g.player.yaw) * 1.2; if (g.player.state !== 'attack') g.startAttack(false); await new Promise(r => setTimeout(r, 250)); }
      return { kind: e.k, hp0, hp: e.hp, alive: e.alive };
    });
    result.fight = r; if (r.err || !(r.hp < r.hp0)) throw new Error('fight ' + JSON.stringify(r));
    await shot('04-fight');
  });
  await step('hotbar: Cleave (5) + Second Wind (6) with cooldowns', async () => {
    await wait(() => document.querySelector('#ab_cleave') && window.__ruinG.player.state === 'move', 20000);
    await G(() => { const g = window.__ruinG; g.player.st = g.stats.st; });   // the fight drained stamina; Cleave costs a heavy swing and a quarter
    await page.keyboard.press('5');
    await wait(() => window.__ruinG.abCd && window.__ruinG.abCd.cleave > 0, 10000).catch(async e => { throw new Error('cleave did not fire ' + JSON.stringify(await G(() => { const g = window.__ruinG; return { st: g.player.st, state: g.player.state, kind: g.stats.kind, modal: g.modal, mode: g.mode, cd: g.abCd }; }))); });
    await G(() => { window.__ruinG.player.st = 5; });
    await page.keyboard.press('6');
    await wait(() => window.__ruinG.abCd.rally > 0 && window.__ruinG.player.st > 30, 10000);
    result.hotbar = await G(() => ({ cleave: +window.__ruinG.abCd.cleave.toFixed(1), rally: +window.__ruinG.abCd.rally.toFixed(1), sweep: getComputedStyle(document.querySelector('#ab_rally .cd')).getPropertyValue('--p') }));
    await shot('04b-hotbar');
  });
  await step('save', async () => {
    await G(() => window.__ruinG.persist());
    const s = await G(() => { const v = JSON.parse(localStorage.getItem('dv.slot.1') || 'null'); return v && v.hero && v.hero.name; });
    if (s !== 'Smoke') throw new Error('slot 1 save: ' + s);
  });
  await step('pause → settings → change volume + bind a key', async () => {
    await G(() => window.__dvShell.pause()); await wait(() => document.querySelector('#dvPause'), 5000); await shot('05-pause');
    if (!(await G(() => window.__ruinG.modal === 'host'))) throw new Error('game not paused');
    await click('#dvPause [data-a="set"]'); await wait(() => document.querySelector('#dvSettings'), 5000); await shot('06-settings');
    await click('#dvSettings [data-a="t_audio"]');
    await G(() => { const e = document.querySelector('#sMusic'); e.value = .3; e.dispatchEvent(new Event('input')); });
    await click('#dvSettings [data-a="t_keys"]'); await click('#dvSettings [data-a="k_dodge"]'); await page.keyboard.press('v');
    const st = await G(() => JSON.parse(localStorage.getItem('dv.settings')));
    if (st.music !== .3 || st.binds.dodge !== 'v') throw new Error('settings not saved ' + JSON.stringify(st));
    await click('#dvSettings [data-a="kreset"]');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await wait(() => !document.querySelector('.dv-ov') && !window.__ruinG.modal, 5000);
  });
  await step('reload resumes the slot', async () => {
    await page.reload({ timeout: 60000 });
    await wait(() => window.__ruinG && window.__ruinG.ready && window.__ruinG.mode === 'play' && window.__ruinG.save.hero, 180000);
    const n = await G(() => window.__ruinG.save.hero.name); if (n !== 'Smoke') throw new Error('resumed ' + n);
  });
  await step('quit to title → Continue', async () => {
    await G(() => window.__dvShell.pause()); await click('#dvPause [data-a="title"]');
    await wait(() => document.querySelector('#dvTitle [data-a="cont"]'), 60000); await shot('07-title-continue');
    await click('#dvTitle [data-a="cont"]');
    await wait(() => window.__ruinG && window.__ruinG.ready && window.__ruinG.mode === 'play' && window.__ruinG.save.hero && window.__ruinG.save.hero.name === 'Smoke', 180000);
  });
  await step('gamepad: stick moves, Start pauses, B resumes', async () => {
    await G(() => { window.__fakePad.on = true; window.__fakePad.axis(1, -1); });
    await wait(() => window.__ruinG.inp.f > .9, 10000);
    const a = await G(() => ({ x: window.__ruinG.player.x, z: window.__ruinG.player.z }));
    await wait(a => Math.hypot(window.__ruinG.player.x - a.x, window.__ruinG.player.z - a.z) > .5, 20000, a).catch(() => { });
    const b = await G(() => ({ x: window.__ruinG.player.x, z: window.__ruinG.player.z }));
    await G(() => window.__fakePad.axis(1, 0));
    result.padWalked = +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2); if (result.padWalked < .5) throw new Error('pad did not move ' + result.padWalked);
    // the pad is polled once per rendered frame and CI's SwiftShader frames can outlast a 300 ms tap: hold until it lands
    await G(() => window.__fakePad.set(9, 1)); await wait(() => document.querySelector('#dvPause'), 20000); await G(() => window.__fakePad.set(9, 0));
    await page.waitForTimeout(500); await G(() => window.__fakePad.set(1, 1)); await wait(() => !document.querySelector('#dvPause'), 20000); await G(() => window.__fakePad.set(1, 0));
    await G(() => { window.__fakePad.on = false; });
  });
  await step('Ember Stair camp → climb into Dawnmere Vale', async () => {
    await G(() => window.__dvShell.stairCamp()); await wait(() => document.querySelector('#dvCamp'), 5000); await shot('08-camp');
    await click('#dvCamp [data-a="out"], #dvCamp [data-a="skip"]');
    await wait(() => window.__ruinG.realm === 'world' && window.__ruinG.vale, 180000);
    await page.waitForTimeout(8000); await shot('09-vale');
    result.valeWalked = await holdUntilMoved('w', 40000); if (result.valeWalked < .5) throw new Error('vale walk ' + result.valeWalked);
    result.meta = await G(() => JSON.parse(localStorage.getItem('dv.meta.1')));
  });
  await step('no network beyond the game files', async () => {
    const hosts = await G(() => [...new Set(performance.getEntriesByType('resource').map(e => new URL(e.name).host))]);
    result.hosts = hosts; if (hosts.some(h => !/^127\.0\.0\.1/.test(h))) throw new Error('external requests: ' + hosts);
  });
} catch (e) { failed = String(e && e.message || e).slice(0, 600); await shot('fail').catch(() => { }); }
result.problems = problems.filter(p => !/favicon/.test(p));
result.seconds = Math.round((Date.now() - T0) / 1000);
console.log(JSON.stringify(result, null, 1));
await browser.close(); srv.close();
if (failed || result.problems.length) { console.error('SMOKE FAILED: ' + (failed || result.problems.join('\n'))); process.exit(1); }
console.log('SMOKE OK');
