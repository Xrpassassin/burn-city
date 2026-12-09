import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createSpaceGof } from '../server/space-gof.mjs';
import { defaultState } from '../client/space/gof-core.mjs';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:8080').origin;
const require = createRequire(import.meta.url), rooms = require('../server/space-mmo.js');
const guest = 'farWakeTestPilot', dir = mkdtempSync(join(tmpdir(), 'far-wake-browser-'));
const file = join(dir, 'pilot.json');
let clock = Date.UTC(2026, 11, 8, 16);
const key = createSpaceGof({ now: () => clock }).playerKey({ guest });
writeFileSync(file, JSON.stringify({ players: { [key]: { s: { ...defaultState(), credits: 1200 }, at: clock } } }));
const gof = createSpaceGof({ file, now: () => clock });
const socket = send => Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, send });
const probes = ['burn', 'ashfall', 'crimson'].map(id => {
  const ws = socket(() => {});
  rooms.attach(ws, new URL(origin + '/?mode=space'));
  ws.emit('message', JSON.stringify({ t: 'st', zone: 'sys:' + id, n: 'Pilot ' + id }));
  return ws;
});
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  const mobile = process.env.FAR_VIEW !== 'desktop';
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1180, height: 760 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  await ctx.addInitScript(guest => localStorage.setItem('bc_npc_guest', guest), guest);
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/space/gof') {
      const method = req.method();
      if (method === 'POST') clock += 15000;
      let out;
      await gof.handle({ method, headers: { 'x-bc-guest': guest } }, {}, url, {
        json: (_r, status, json) => { out = { status, json }; }, body: async () => req.postDataJSON(), ip: 'test', who: () => null,
      });
      return route.fulfill(out);
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, json: {} });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.routeWebSocket(/mode=space/, wire => {
    const ws = socket(message => wire.send(message));
    rooms.attach(ws, new URL(origin + '/?mode=space'));
    wire.onMessage(m => ws.emit('message', m));
    wire.onClose(() => { ws.readyState = 3; ws.emit('close'); });
  });
  const press = loc => mobile ? loc.tap() : loc.click();
  await page.goto(origin + '/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacegame=0&ships=0&races=0&war=0&spacemmotest=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready && window.__citySpace?.ready && document.querySelector('#loader.done'), null, { timeout: 120000 });
  await page.evaluate(() => window.__citySpace.roam.load());
  await page.waitForFunction(() => window.__citySpace.gof && window.__citySpace.mmo, null, { timeout: 60000 });
  assert.equal(await page.evaluate(() => window.__citySpace.gof.stats().resident), null, 'no sector assets allocated before entering orbit');
  await press(page.locator('#bcMoveGamesOpen'));
  await press(page.locator('#bcMgGamesTab'));
  await press(page.locator('[data-game=space-rpg]'));
  await page.waitForFunction(() => window.__citySpace.roam.toSpace(), null, { timeout: 60000 });
  async function inspect(id) {
    await page.waitForFunction(id => {
      const { gof, mmo } = window.__citySpace;
      return gof.stats().resident === id && mmo.stats().zone === 'sys:' + id && mmo.stats().peers === 1;
    }, id, { timeout: 55000 });
    const state = await page.evaluate(() => {
      const { gof, mmo } = window.__citySpace;
      const { system, rocks, view } = gof.stats();
      return { system, rocks, credits: view?.credits, peer: mmo.peers()[0]?.n, mounted: gof.root.children.map(o => o.name).filter(n => /^gof_(burn|ashfall|crimson)$/.test(n)),
        gpuGeometries: window.__R.info.memory.geometries };
    });
    assert.deepEqual(state.mounted, ['gof_' + id]);
    assert.equal(state.rocks, id === 'ashfall' ? 36 : 0);
    assert.equal(state.credits, 1200);
    assert.equal(state.peer, 'Pilot ' + id);
    for (const z of ['burn', 'ashfall', 'crimson']) assert.deepEqual(rooms.stats()['sys:' + z], [z === id ? 2 : 1]);
    return state;
  }
  const observations = [await inspect('burn')];
  for (const dest of ['ashfall','crimson','burn','ashfall','burn']) {
    // Observe releases on the actual WebGL objects, not just visibility.
    const old = await page.evaluateHandle(() => {
      const g = window.__citySpace.gof.root.children.find(o => /^gof_(burn|ashfall|crimson)$/.test(o.name));
      const watched = { g, instanced:0, unique:0, expectUnique:0 };
      g.traverse(o => {
        if (o.isInstancedMesh) o.addEventListener('dispose', () => watched.instanced++);
        else if (o.geometry) { watched.expectUnique++; o.geometry.addEventListener('dispose', () => watched.unique++); }
      });
      return watched;
    });
    assert(await page.evaluate(dest => window.__citySpace.gof.tp('gate', dest), dest));
    await press(page.locator('#bcSpPrompt[data-action=gof-jump]'));
    observations.push(await inspect(dest));
    const released = await old.evaluate(x => ({ removed: !x.g.parent && !x.g.children.length, instanced: x.instanced, unique: x.unique, expectUnique: x.expectUnique }));
    assert.ok(released.removed && released.instanced >= 2 && released.unique === released.expectUnique, JSON.stringify(released));
    await old.dispose();
  }
  await press(page.locator('#bcSpRet'));
  await page.waitForFunction(() => window.__citySpace.gof.stats().resident === null && window.__citySpace.mmo.stats().zone === null);
  await page.waitForTimeout(250);
  assert.deepEqual(rooms.stats(), { 'sys:burn':[1], 'sys:ashfall':[1], 'sys:crimson':[1] }, 'city return leaves room without waiting for socket timeout');
  assert(observations.at(-1).gpuGeometries <= observations[3].gpuGeometries + 6, 'repeated visits do not accumulate GPU geometries');
  console.log(JSON.stringify(observations));
} finally {
  await browser.close();
  for (const ws of probes) ws.emit('close');
  gof.flush(); rmSync(dir, { recursive:true, force:true });
}
