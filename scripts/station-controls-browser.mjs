// Stations walk like the City (Dec 9, 2026): phone-size smoke with real CDP touch drags.
//   node scripts/station-controls-browser.mjs http://127.0.0.1:8091 [ports|city|all]
// Serve client/ statically (python3 -m http.server 8091 --directory client); /api/* is answered 404 here.
// 1. Orbital Frontier walk-in port (harness page, no City): pad + » sit in the City's spots, a 120 px swipe turns the
//    view by the City's 0.6 rad the City's way, the stick walks.
// 2. City explore: the same 120 px swipe on the 3D view -> camera heading change (the reference).
// 3. Burn Station interior (City -> CB1 -> space -> dock -> enter): same swipe -> same heading change; pad/» boxes equal
//    the City's #joy/#tRun boxes; the stick walks; » runs.
// 4. ISS interior (dock -> enter): same swipe -> same heading change; same pad box.
// STATION_CONTROLS=classic runs with ?stationcontrols=classic and only checks that the old controls are back.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:8091').origin;
const parts = (process.argv[3] || 'all').split(',');
const classic = process.env.STATION_CONTROLS === 'classic';
const W = 390, H = 664, DRAG = 120, TURN = -DRAG * .005;   // City heading change for a finger moved 120 px right
const T0 = Date.now(), log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0).padStart(4) + 's', ...a);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const errors = [], SHOTS = process.env.SHOTS || '';
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/${classic ? 'classic' : 'city'}-${name}.png` }).catch(() => {}) : null;

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'] });
const newPage = async () => {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  await ctx.addInitScript(() => { try { localStorage.setItem('bc_guide', '1'); } catch {} window.__bcFr = 0; const tick = () => { window.__bcFr++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/__ports.html') return route.fulfill({ status: 200, contentType: 'text/html', body: PORTS_HTML });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => { errors.push(e.message); log('PAGEERROR', e.message.slice(0, 200)); });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
  // one finger: down at (x,y), move by (dx,dy) in `steps`, optionally hold, lift
  page.swipe = async (x, y, dx, dy, { steps = 8, hold = 0, id = 1 } = {}) => {
    await touch('touchStart', [[x, y, id]]); await page.waitForTimeout(40);
    for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x + dx * i / steps, y + dy * i / steps, id]]); await page.waitForTimeout(40); }
    if (hold) await page.waitForTimeout(hold);
    await page.waitForTimeout(120); await touch('touchEnd', []);
  };
  page.box = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width && c.display !== 'none' && c.visibility !== 'hidden' ? { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } : null; }, sel);
  // a screen point whose top element is the look surface (canvas in the City, the station's look layer inside)
  page.lookPoint = sel => page.evaluate(s => { for (const [fx, fy] of [[.5, .42], [.5, .55], [.35, .45], [.65, .5], [.5, .3], [.3, .62]]) { const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy), e = document.elementFromPoint(x, y); if (e && e.matches(s)) return [x, y]; } return null; }, sel);
  return page;
};
const heading = page => page.evaluate(() => { const C = window.__city.C, d = C.getWorldDirection(new C.position.constructor()); return Math.atan2(-d.x, -d.z); });
// heading once the camera has stopped moving (the City camera eases its position)
// SwiftShader runs the City at ~1-5 fps (sometimes no frame for a second), so count rendered frames: three calm reads in
// a row, each at least 6 frames after the last, up to two minutes
const frames = page => page.evaluate(() => window.__bcFr | 0);
const settled = async (page, get = () => heading(page)) => {
  let a = await get(), f = await frames(page), calm = 0; const end = Date.now() + 120000;
  while (calm < 3 && Date.now() < end) { await page.waitForTimeout(500); const f2 = await frames(page); if (f2 - f < 6) continue; const b = await get(); calm = Math.abs(wrap(b - a)) < .002 ? calm + 1 : 0; a = b; f = f2; }
  return a;
};
const until = async (page, fn, label, ms = 60000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await page.evaluate(fn).catch(e => ({ err: e.message })); if (v && v.ok) { log(label, JSON.stringify(v).slice(0, 300)); return v; } await page.waitForTimeout(700); } throw new Error('timeout: ' + label + ' ' + JSON.stringify(v).slice(0, 400)); };
const q = '?noguide=1&noenv=1&skybox=0&live=0&noaegis=1&synccompile=1&weather=clear&spacetest=1&stationtest=1&isstest=1&stationcontrolstest=1&war=0&races=0&spacegame=0' + (classic ? '&stationcontrols=classic' : '');
const results = {};
const CITY_JOY = { x: 22, y: H - 26 - 120, w: 120, h: 120 }, CITY_RUN = { x: W - 30 - 60, y: H - 116 - 60, w: 60, h: 60 };
const sameBox = (a, b, label) => { assert.ok(a && b, label + ' missing ' + JSON.stringify({ a, b })); for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(a[k] - b[k]) <= 2, `${label}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };

const PORTS_HTML = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="margin:0;background:#000">
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three'; import { createStationWalk } from '/space/pilot-station.mjs';
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 100);
const walk = createStationWalk({ scene, camera, onAction() {} }); walk.enter('cinder');
let last = performance.now(); const loop = t => { walk.frame(Math.min(.05, Math.max(0, (t - last) / 1000))); last = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
window.__pw = walk; window.__heading = () => { const d = camera.getWorldDirection(new THREE.Vector3()); return Math.atan2(-d.x, -d.z); };
</script>`;

try {
  if (parts.includes('ports') || parts.includes('all')) {
    const page = await newPage();
    await page.goto(origin + '/__ports.html' + (classic ? '?stationcontrols=classic' : ''), { waitUntil: 'domcontentloaded' });
    await until(page, () => ({ ok: !!window.__pw?.stats() }), 'port: inside Cinder Gate', 30000);
    const st = await page.evaluate(() => window.__pw.stats());
    assert.equal(st.controls, classic ? 'classic' : 'city');
    await page.waitForTimeout(1500); await shot(page, 'port');
    const pt = await page.lookPoint('.walk-look'); assert.ok(pt, 'port look layer reachable');
    const h0 = await settled(page, () => page.evaluate(() => window.__heading()));
    await page.swipe(pt[0], pt[1], DRAG, 0);
    const h1 = await settled(page, () => page.evaluate(() => window.__heading()));
    const turn = wrap(h1 - h0); results.port = { turn: +turn.toFixed(4) }; log('port swipe turn', turn.toFixed(4), 'City', TURN);
    if (!classic) {
      assert.ok(Math.abs(turn - TURN) < .02, `port turn ${turn} vs City ${TURN}`);
      sameBox(await page.box('#bcPortStick'), CITY_JOY, 'port pad = City #joy spot');
      sameBox(await page.box('#bcPortRun'), CITY_RUN, 'port » = City #tRun spot');
      const a = await page.evaluate(() => window.__pw.stats()); const b0 = await page.box('#bcPortStick');
      await page.swipe(b0.x + 60, b0.y + 60, 0, -50, { steps: 4, hold: 1200, id: 3 });
      const b = await page.evaluate(() => window.__pw.stats()); const moved = Math.hypot(b.x - a.x, b.z - a.z);
      results.port.walked = +moved.toFixed(2); log('port stick walk', moved.toFixed(2), 'm'); assert.ok(moved > .5, 'port stick walks');
    } else assert.ok(Math.abs(turn - (-DRAG * .009)) < .03 && turn < 0, 'classic port turn restored');
    await page.context().close();
  }

  if (parts.includes('city') || parts.includes('all')) {
    const page = await newPage();
    await page.goto(origin + '/' + q, { waitUntil: 'domcontentloaded' });
    await until(page, () => ({ ok: !!(window.__ready && window.__citySpace?.ready && document.querySelector('#loader.done')) }), 'city ready', 240000);
    // ---- City reference
    await page.evaluate(() => window.__walkTo(0, 52));
    await page.waitForTimeout(2500);
    const joy = await page.box('#joy'), run = await page.box('#tRun'); log('City #joy', JSON.stringify(joy), '#tRun', JSON.stringify(run));
    await shot(page, 'city');
    const cpt = await page.lookPoint('canvas'); assert.ok(cpt, 'City canvas reachable');
    const c0 = await settled(page); await page.swipe(cpt[0], cpt[1], DRAG, 0); const c1 = await settled(page);
    const cityTurn = wrap(c1 - c0); results.city = { turn: +cityTurn.toFixed(4), joy, run }; log('City swipe turn', cityTurn.toFixed(4), 'expected', TURN);
    assert.ok(Math.abs(cityTurn - TURN) < .03, `City turn ${cityTurn} (expected ${TURN})`);
    // ---- to space, dock at Burn Station, enter
    await page.evaluate(() => window.__citySpace.launch({ destination: 'free-flight' }));
    await until(page, () => { const s = window.__citySpace.roam.state(); return { ok: s.stage === 'pilot' && s.ready, stage: s.stage }; }, 'pilot', 90000);
    await page.evaluate(() => window.__citySpace.roam.toSpace());
    await until(page, () => { const s = window.__citySpace.roam.state(); return { ok: s.stage === 'space' && s.active, stage: s.stage }; }, 'in space', 90000);
    await until(page, () => ({ ok: !!window.__citySpace.station.state().exterior?.loaded }), 'station exterior', 60000);
    await page.evaluate(() => window.__citySpace.roam.tp('burn-station', 300));
    await until(page, () => { const s = window.__citySpace.roam.state(); return { ok: s.prompt?.action === 'dock-station', p: s.prompt?.action }; }, 'dock prompt', 30000);
    await page.evaluate(() => window.__citySpace.roam.act());
    await until(page, () => { const s = window.__citySpace.station.state(); return { ok: s.stage === 'bst-docked', stage: s.stage }; }, 'docked', 60000);
    await page.evaluate(() => window.__citySpace.station.enter());
    await until(page, () => { const s = window.__citySpace.station.state(); return { ok: s.stage === 'bst-inside', stage: s.stage, err: s.error }; }, 'inside Burn Station', 120000);
    await page.waitForTimeout(2500);
    await shot(page, 'burn-station');
    const spt = await page.lookPoint('#bcBst .look'); assert.ok(spt, 'station look layer reachable');
    const s0 = await settled(page); await page.swipe(spt[0], spt[1], DRAG, 0); const s1 = await settled(page);
    const bTurn = wrap(s1 - s0); results.burnStation = { turn: +bTurn.toFixed(4) }; log('Burn Station swipe turn', bTurn.toFixed(4), 'City', cityTurn.toFixed(4));
    if (!classic) {
      assert.ok(Math.abs(bTurn - cityTurn) < .03, `Burn Station turn ${bTurn} vs City ${cityTurn}`);
      const pad = await page.box('#bcBstStick'), brun = await page.box('#bcBstRun'); results.burnStation.pad = pad; results.burnStation.run = brun;
      sameBox(pad, joy || CITY_JOY, 'Burn Station pad = City #joy'); sameBox(brun, run || CITY_RUN, 'Burn Station » = City #tRun');
      // stick walk, then » run (hold both)
      await page.evaluate(() => window.__citySpace.station.tp(0, -7, 8, 0, -.12)); await page.waitForTimeout(1200);
      const w0 = (await page.evaluate(() => window.__citySpace.station.state())).inside;
      await page.swipe(pad.x + 60, pad.y + 60, 0, -50, { steps: 4, hold: 1500, id: 4 });
      const w1 = (await page.evaluate(() => window.__citySpace.station.state())).inside;
      results.burnStation.walked = +(w1.dist ?? Math.hypot(w1.x - w0.x, w1.z - w0.z)).toFixed(2) - +(w0.dist ?? 0).toFixed(2);
      log('Burn Station stick walk', JSON.stringify({ from: [w0.x, w0.z], to: [w1.x, w1.z] }));
      assert.ok(Math.hypot(w1.x - w0.x, w1.z - w0.z) > .8, 'Burn Station stick walks');
    } else assert.ok(Math.sign(bTurn) === -Math.sign(cityTurn), 'classic Burn Station look restored (old direction)');
    await page.evaluate(() => window.__citySpace.station.leave());
    await until(page, () => { const s = window.__citySpace.station.state(); return { ok: s.stage === 'bst-docked', stage: s.stage }; }, 'back on the ship', 30000);
    await page.context().close();

    // ---- ISS (fresh page: dock there from open space)
    const p2 = await newPage();
    await p2.goto(origin + '/' + q, { waitUntil: 'domcontentloaded' });
    await until(p2, () => ({ ok: !!(window.__ready && window.__citySpace?.ready && document.querySelector('#loader.done')) }), 'city ready (ISS run)', 240000);
    await p2.evaluate(() => window.__citySpace.launch({ destination: 'free-flight' }));
    await until(p2, () => { const s = window.__citySpace.roam.state(); return { ok: s.stage === 'pilot' && s.ready, stage: s.stage }; }, 'pilot', 90000);
    await p2.evaluate(() => window.__citySpace.roam.toSpace());
    await until(p2, () => { const s = window.__citySpace.roam.state(); return { ok: s.stage === 'space' && s.active }; }, 'in space', 90000);
    await p2.evaluate(() => window.__citySpace.roam.tp('iss', 140));
    await until(p2, () => { const s = window.__citySpace.roam.state(); return { ok: s.prompt?.action === 'dock', p: s.prompt?.action }; }, 'ISS dock prompt', 30000);
    await p2.evaluate(() => window.__citySpace.roam.act());
    await until(p2, () => { const s = window.__citySpace.iss.state(); return { ok: s.stage === 'docked', stage: s.stage }; }, 'docked at the ISS', 90000);
    await p2.evaluate(() => window.__citySpace.iss.enter());
    await until(p2, () => { const s = window.__citySpace.iss.state(); return { ok: s.stage === 'iss-inside', stage: s.stage, err: s.error }; }, 'inside the ISS', 120000);
    await p2.waitForTimeout(2500);
    await shot(p2, 'iss');
    const ipt = await p2.lookPoint('#bcIss .look'); assert.ok(ipt, 'ISS look layer reachable');
    const i0 = await settled(p2); await p2.swipe(ipt[0], ipt[1], DRAG, 0); const i1 = await settled(p2);
    const iTurn = wrap(i1 - i0); results.iss = { turn: +iTurn.toFixed(4), controls: (await p2.evaluate(() => window.__citySpace.iss.state().inside.controls)) };
    log('ISS swipe turn', iTurn.toFixed(4), 'City', cityTurn.toFixed(4));
    if (!classic) {
      assert.ok(Math.abs(iTurn - cityTurn) < .03, `ISS turn ${iTurn} vs City ${cityTurn}`);
      const pad = await p2.box('#bcIssStick'); results.iss.pad = pad; sameBox(pad, joy || CITY_JOY, 'ISS pad = City #joy');
      const f0 = (await p2.evaluate(() => window.__citySpace.iss.state())).inside;
      await p2.swipe(pad.x + 60, pad.y + 60, 0, -50, { steps: 4, hold: 1500, id: 5 });
      const f1 = (await p2.evaluate(() => window.__citySpace.iss.state())).inside;
      const moved = Math.hypot(f1.p[0] - f0.p[0], f1.p[1] - f0.p[1], f1.p[2] - f0.p[2]); results.iss.floated = +moved.toFixed(2);
      log('ISS stick float', moved.toFixed(2), 'm'); assert.ok(moved > .3, 'ISS stick floats');
    } else assert.ok(Math.abs(iTurn - (DRAG * .0065)) < .03 || Math.abs(iTurn + DRAG * .0065) < .03, 'classic ISS rate restored');
    await p2.context().close();
  }
  const bad = errors.filter(e => !/WebSocket|Failed to fetch|NetworkError|404/.test(e));
  assert.deepEqual(bad, [], 'no page errors');
  console.log('station-controls browser:', classic ? 'classic' : 'city', 'ok', JSON.stringify(results));
} finally { await browser.close(); }
