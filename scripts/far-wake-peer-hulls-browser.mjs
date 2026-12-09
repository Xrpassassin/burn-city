import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:8093').origin, require = createRequire(import.meta.url);
const roomServer = require('../server/space-mmo.js');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const urls = new URL('/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacemmotest=1&lastship=0&gof=0', origin);
async function pilot(ship, mobile) {
  const ctx = await browser.newContext({ viewport: mobile ? { width:390,height:844 } : { width:1000,height:680 }, isMobile: mobile, hasTouch: mobile, serviceWorkers:'block' });
  await ctx.addInitScript(ship => {
    localStorage.setItem('bc_name', ship === 'cb1' ? 'Explorer Test' : 'Talon Test');
    localStorage.setItem('burn-city.orbital-frontier.v1', JSON.stringify({ market:{ ship, inventory:{ [ship]:1 } } }));
  }, ship);
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status:404,json:{} });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.routeWebSocket(/mode=space/, wire => {
    const socket = Object.assign(new EventEmitter(), { readyState:1, bufferedAmount:0, send:m=>wire.send(m) });
    roomServer.attach(socket, new URL('/?mode=space', origin));
    wire.onMessage(m => socket.emit('message', m));
    const disconnect = () => { if (socket.readyState !== 1) return; socket.readyState=3; socket.emit('close'); };
    wire.onClose(disconnect);
    // Playwright can remove the routed transport without dispatching onClose on context teardown.
    ctx.once('close', disconnect);
  });
  await page.goto(urls.href, { waitUntil:'domcontentloaded' });
  await page.waitForFunction(() => window.__ready && window.__citySpace?.ready && document.querySelector('#loader.done'), null, { timeout:130000 });
  const press = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
  await press('#bcMoveGamesOpen');
  await press('#bcMgGamesTab');
  await press('[data-game=space-rpg]');
  await page.waitForFunction(() => window.__citySpace.roam?.toSpace(), null, { timeout:90000 });
  await page.waitForFunction(ship => window.__citySpace.roam?.state().stage==='space' && window.__citySpace.frontier()?.flying && window.__citySpace.state().stage==='space' &&
    window.__citySpace.frontier()?.credits != null && window.__citySpace.mmo?.stats().zone==='sys:burn', ship, { timeout:90000 });
  return { ctx, page };
}
try {
  const [a, b] = await Promise.all([pilot('talon', false), pilot('cb1', true)]);
  async function sees({page}, other) {
    await page.waitForFunction(ship => {
      const m = window.__citySpace.mmo, stats = m.stats();
      const mesh = window.__S.getObjectByName('space_mmo_' + ship);
      return m.peers().length === 1 && m.peers()[0]?.ship === ship && stats.real[ship] === 1 &&
        stats.ships === 0 && mesh?.visible && mesh.count === 1 && mesh.geometry.attributes.position.count > 50;
    }, other, { timeout:90000 });
    return page.evaluate(() => window.__citySpace.mmo.stats().room);
  }
  const [r1, r2] = await Promise.all([sees(a, 'cb1'), sees(b, 'talon')]);
  assert.ok(r1 > 0 && r1 === r2);
  assert.deepEqual(roomServer.stats()['sys:burn'], [2]);
  console.log('Actual desktop Talon and mobile CB1 peer meshes both verified.');
  await a.ctx.close();
  await b.page.waitForFunction(() => window.__citySpace.mmo.stats().roomN === 1 && window.__citySpace.mmo.peers().length === 0);
  assert.equal(await b.page.evaluate(() => window.__citySpace.mmo.stats().room), r2);
  assert.deepEqual(roomServer.stats()['sys:burn'], [1]);
  console.log('Two real city clients: desktop Talon and mobile CB1 saw the actual peer meshes; remaining pilot kept the same room.');
} finally {
  await browser.close();
}
