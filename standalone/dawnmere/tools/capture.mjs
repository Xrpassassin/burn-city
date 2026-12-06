// Store screenshots + shader-link probe for Ithren: Dawnmere Vale (High quality, any viewport, SwiftShader is fine but slow).
//   node standalone/dawnmere/tools/capture.mjs <webDir> <outDir> [--size 1920x1080] [--only id,id] [--probe]
// Each shot: teleport the hero, set the hour and camera, wait for the world to stream in, screenshot.
// --probe also counts WebGL programs linked AFTER each arrival (a first-render shader stall shows up as links > 0).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../test/serve.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), flag = k => args.includes(k), val = (k, d) => args.includes(k) ? args[args.indexOf(k) + 1] : d;
const WEB = path.resolve(args[0] || path.join(HERE, '../dist/web')), OUT = path.resolve(args[1] || path.join(HERE, '../dist/shots'));
const [W, H] = val('--size', '1920x1080').split('x').map(Number), DPR = +val('--dpr', '1'), ONLY = val('--only', '') ? val('--only').split(',') : null, PROBE = flag('--probe');
const TOUCHV = flag('--touch');
let pw; try { pw = await import('playwright'); } catch (e) { pw = await import('/workspace/work/pw2/node_modules/playwright/index.mjs'); }
const { chromium } = pw.default || pw;
fs.mkdirSync(OUT, { recursive: true });
const log = s => console.log(new Date().toISOString().slice(11, 19), s);
// id, where (x,z or poi), hour, cam {yaw offset from facing, pitch, dist}, face (yaw), hud, extra setup
export const SHOTS = [
  { id: 'ruin-hall', realm: 'ruin', hud: true, cam: { pitch: .16, dist: 3.6 } },
  { id: 'ashwick-morning', at: [-168, -60], face: -2.4, hour: 8.2, cam: { pitch: .12, dist: 5.5 }, hud: false },
  { id: 'crossing-noon', at: [262, 300], face: Math.PI / 2, hour: 11.5, cam: { pitch: .1, dist: 6 }, hud: true },
  { id: 'redcap-fight', at: [372, 452], face: .4, hour: 16.5, cam: { pitch: .18, dist: 5 }, hud: true, foes: true },
  { id: 'greywatch-dusk', at: [-522, 652], face: -2.76, hour: 17.4, cam: { pitch: .1, dist: 6.5 }, hud: false },
  { id: 'thornmother', at: [-748, 548], face: -2.0, hour: 14, cam: { pitch: .24, dist: 7.5 }, hud: true, foes: true },
  { id: 'vale-vista', at: [-140, -150], face: -0.5, hour: 7.2, cam: { pitch: .06, dist: 7 }, hud: false },
  { id: 'fernhollow-morning', at: [250, 292], face: 1.2, hour: 8.6, cam: { pitch: .1, dist: 6.5 }, hud: false },   // bright town scene (store main/vertical capsule)
  { id: 'tarn-dusk', at: [530, 150], face: 1.1, hour: 17.9, cam: { pitch: .08, dist: 6 }, hud: false },
];
const srv = await serve(WEB, 0), BASE = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, ...(TOUCHV ? { hasTouch: true, isMobile: true } : {}) });
await ctx.addInitScript(q => { localStorage.setItem('dv.settings', JSON.stringify({ quality: q, scale: 1 })); }, val('--quality', 'high'));
if (PROBE) await ctx.addInitScript(() => { window.__links = 0; const hook = p => { const o = p.linkProgram; p.linkProgram = function (...a) { window.__links++; if (window.__inRender) window.__rlinks = (window.__rlinks || 0) + 1; return o.apply(this, a); }; }; hook(WebGL2RenderingContext.prototype); hook(WebGLRenderingContext.prototype); });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
const wait = (fn, ms = 240000, a) => page.waitForFunction(fn, a, { timeout: ms, polling: 500 });
await page.goto(BASE + '/undercroft/index.html?ugtest=1');
await wait(() => document.querySelector('#dvTitle [data-a="new"]'));
await page.evaluate(() => document.querySelector('#dvTitle [data-a="new"]').click());
await wait(() => window.__ruinG && window.__ruinG.mode === 'create' && document.querySelector('#cNext'));
await page.fill('#cName', 'Aelis');
// a ranger-looking hero: second race option is fine; keep defaults for determinism
for (let i = 0; i < 5; i++) { await page.evaluate(() => document.querySelector('#cNext').click()); await page.waitForTimeout(400); }
await wait(() => document.querySelector('#nOk')); await page.evaluate(() => document.querySelector('#nOk').click());
await page.evaluate(() => { const g = window.__ruinG; if (g.tut) g.Tut.skip(g); const R = g.renderer, r0 = R.render.bind(R); R.render = (...a) => { window.__inRender = true; try { return r0(...a); } finally { window.__inRender = false; } }; });
const hud = on => page.addStyleTag({ content: on ? '#dvFps,#dvPauseBtn{display:none!important}' : '#hud,#dvFps,#dvPauseBtn,.dn,#msgs,#banner,#prompt,.tut,#ithrenPeers,#vbark,#cmpTip,#qtrack{display:none!important}' });
const results = [];
for (const S of SHOTS) {
  if (ONLY && !ONLY.includes(S.id)) continue;
  log('shot ' + S.id);
  if (S.realm === 'ruin') {
    await page.evaluate(() => { const g = window.__ruinG, P = g.player; g.cam.yaw = P.yaw + Math.PI; });
  } else {
    if (await page.evaluate(() => window.__ruinG.realm !== 'world')) { await page.evaluate(() => window.__ruinG.climbOut()); await wait(() => window.__ruinG.realm === 'world' && window.__ruinG.vale && window.__ruinG.mm); await page.waitForTimeout(4000); }
    await page.evaluate(S => { const g = window.__ruinG, P = g.player; P.x = S.at[0]; P.z = S.at[1]; P.y = g.vale.heightAt(P.x, P.z); P.yaw = S.face; g.cam.yaw = S.face + (S.cam.yaw || 0); g.cam.pitch = S.cam.pitch; g.cam.dist = S.cam.dist; g.camInit = false; g.vale.stream.setCenter(P.x, P.z); g.vale.hour = S.hour; if (g.weather && g.weather.hourTotal != null) g.weather.hourTotal = S.hour; g.player.hp = 1e6; window.__links0 = window.__links || 0; window.__rlinks0 = window.__rlinks || 0; window.__progs0 = new Set(g.renderer.info.programs.map(p => p.cacheKey)); window.__progsAll0 = g.renderer.info.programs.map(p => p.name + ' ' + p.cacheKey); }, S);
  }
  await page.waitForTimeout(PROBE ? 2000 : 1000);
  // let chunks, town kit and foes stream in
  await page.waitForFunction(() => { const v = window.__ruinG.vale; return !v || !v.stream || typeof v.stream.pending !== 'function' || v.stream.pending() === 0; }, null, { timeout: 60000, polling: 500 }).catch(() => { });
  await page.waitForFunction(() => { const m = window.__ruinG.mm; return !m || (m.state.kit && !m.state.loading) || m.state.warm; }, null, { timeout: 90000, polling: 500 }).catch(() => { });
  await page.waitForTimeout(S.foes ? 9000 : 6000);
  if (S.foes) await page.evaluate(() => { const g = window.__ruinG, P = g.player; let e = null, d = 1e9; for (const x of g.enemies) { if (!x.alive) continue; const dd = Math.hypot(x.x - P.x, x.z - P.z); if (dd < d) { d = dd; e = x; } } if (e && d < 40) { P.yaw = Math.atan2(e.x - P.x, e.z - P.z); g.cam.yaw = P.yaw; P.x = e.x - Math.sin(P.yaw) * 5; P.z = e.z - Math.cos(P.yaw) * 5; } });
  if (S.foes) await page.waitForTimeout(3000);
  await page.evaluate(S => { const g = window.__ruinG; g.cam.pitch = S.cam.pitch; g.cam.dist = S.cam.dist; if (g.vale) g.vale.hour = S.hour; }, S);
  const style = await hud(S.hud);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, S.id + '.png'), timeout: 180000 });
  await page.evaluate(() => document.querySelectorAll('style').forEach(s => { if (/#dvFps/.test(s.textContent)) s.remove(); }));
  const info = await page.evaluate(() => ({ links: (window.__links || 0) - (window.__links0 || 0), renderLinks: (window.__rlinks || 0) - (window.__rlinks0 || 0), progs: window.__ruinG.renderer.info.programs.length, calls: window.__ruinG.renderer.info.render.calls, foes: window.__ruinG.enemies.filter(e => e.alive).length, near: window.__ruinG.enemies.filter(e => e.alive && Math.hypot(e.x - window.__ruinG.player.x, e.z - window.__ruinG.player.z) < 90).map(e => e.k + (e.elite ? '*' : '')), npcs: (window.__ruinG.worldNpcs || []).filter(a => a.root.visible && Math.hypot(a.root.position.x - window.__ruinG.player.x, a.root.position.z - window.__ruinG.player.z) < 120).length, mmFolk: window.__ruinG.mm ? window.__ruinG.mm.state.npcs.filter(l => l.a.root.visible).length + window.__ruinG.mm.state.guards.filter(g => g.a.root.visible).length : -1, realm: window.__ruinG.realm, oldProgs: window.__progsAll0 || [], newProgs: window.__progs0 ? window.__ruinG.renderer.info.programs.filter(p => !window.__progs0.has(p.cacheKey)).map(p => p.name + ' ' + p.cacheKey) : [] }));
  results.push({ id: S.id, ...info }); log(JSON.stringify(info));
}
console.log(JSON.stringify({ results, errs }, null, 1));
fs.writeFileSync(path.join(OUT, 'capture.json'), JSON.stringify({ results, errs }, null, 1));
await browser.close(); srv.close();
