import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = String(probe.address().port);
await new Promise(resolve => probe.close(resolve));
const base = 'http://127.0.0.1:' + port;
const data = await mkdtemp(join(tmpdir(), 'estates-arrival-'));
const server = spawn(process.execPath, [
  '-r', './scripts/city-officer-mart-visit-local-only.cjs', 'scripts/city-preview-server.cjs'
], { env: { ...process.env, PORT: port, DATA_DIR: data, DRY_RUN: 'true',
  BURN_JOB_IN_SERVER: 'false', MARKET_HOLOGRAM: '0', XRPL_WSS: 'ws://127.0.0.1:1' },
  stdio: ['ignore', 'pipe', 'inherit'] });
const exited = once(server, 'exit');
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Preview startup timeout')), 30000);
    server.stdout.on('data', chunk => {
      if (String(chunk).includes('burn-city-game :' + port + ' ')) {
        clearTimeout(timer);
        resolve();
      }
    });
    exited.then(() => { clearTimeout(timer); reject(Error('Preview stopped')); }, reject);
  });
  const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  try {
    console.log('Chromium', browser.version());
    for (const mode of ['direct', 'retry', 'dismiss']) await check(browser, mode);
  } finally { await browser.close(); }
} finally {
  server.kill();
  const force = setTimeout(() => server.kill('SIGKILL'), 5000);
  await exited;
  clearTimeout(force);
  await rm(data, {recursive:true, force:true});
}

async function check(browser, mode) {
  const phone = mode !== 'direct';
  const page = await browser.newPage({
    viewport: phone ? {width:390,height:844} : {width:960,height:640},
    isMobile:phone, hasTouch:phone, serviceWorkers:'block'
  });
  page.setDefaultTimeout(120000);
  const shot = label => page.screenshot({path:'estates-gameplay-preview-output/arrival/'+mode+'-'+label+'.png'});
  let attempts = 0, admitted = 0, leaves = 0;
  const reads = [];
  const enter = '/api/estates/instance/enter';
  await page.routeWebSocket(u => u.origin !== 'ws://127.0.0.1:'+port, ws => ws.close());
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === enter) {
      attempts++;
      console.log(mode, 'attempt', attempts);
      if (attempts === 1 && mode === 'retry') return route.abort('connectionfailed');
    }
    if (request.method() === 'GET' && url.pathname.startsWith('/api/estates/')) reads.push(url.pathname);
    return route.continue();
  });
  page.on('response', response => {
    if (response.url() === base+enter && response.status() === 200) admitted++;
    if (response.url() === base+'/api/estates/instance/leave' && response.ok()) leaves++;
  });
  await page.addInitScript(hold => {
    // Capture the actual departure pose without changing the request or response.
    const original = window.fetch;
    performance.setResourceTimingBufferSize(5000);
    window.departures = [];
    window.fetch = function(url, ...args) {
      if (String(url).endsWith('/api/estates/instance/enter')) {
        departures.push({ready:!!window.__ready, visible:!document.hidden, pos:__city.P.pos.toArray()});
      }
      return original.call(this, url, ...args);
    };
    if (!hold) return;
    // Force a late idle delivery after the player dismisses the trip.
    const idle = window.requestIdleCallback.bind(window);
    window.requestIdleCallback = (callback, options) => {
      if (callback.name !== 'arrive') return idle(callback, options);
      window.deliverLate = () => callback();
      return -1;
    };
  }, mode === 'dismiss');
  try {
    console.log('Starting', mode);
    await page.goto(base+'/?mode=explore&noguide=1&q=low&view=street&live=0&noenv=1&estateProperty=starter-04', {waitUntil:'commit'});
    await page.waitForFunction(() => window.__ready && window.__estatesIslandLive &&
      getComputedStyle(document.querySelector('#loader')).visibility === 'hidden', null, {timeout:180000});
    console.log('Ready', mode);
    const button = name => page.getByRole('button', {name, exact:true});
    if (mode === 'dismiss') {
      await page.waitForFunction(() => !!window.deliverLate);
      await button('Dismiss').tap();
      await page.evaluate(() => deliverLate());
      await page.waitForFunction(() => !document.querySelector('#bcEstatesExit')?.offsetWidth);
      await shot('cancelled');
      assert.deepEqual(await page.evaluate(() => [departures.length,__estatesIslandLive.active]), [0,false]);
      assert.equal(attempts, 0);
      console.log('Cancelled without admission');
      return;
    }
    if (mode === 'retry') {
      await page.getByText('ESTATES CONNECTION FAILED', {exact:true}).waitFor();
      assert.equal(await page.evaluate(() => __estatesIslandLive.active), false);
      assert.equal(admitted, 0);
      await shot('failed');
      await button('Retry entry').tap();
    }
    await page.waitForFunction(() => __estatesIslandLive.active &&
      document.querySelector('#bcEstatesWalkingGuidance')?.innerText.includes('Arrived at Starter Lane 04'));
    // Wait through both initial responses and the next tick so a duplicate
    // catalog-triggered world load would be counted before periodic refresh.
    await page.waitForFunction(() => ['catalog','world'].every(path =>
      performance.getEntriesByType('resource').some(r => r.name.endsWith('/api/estates/settlement/'+path))));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    console.log(mode, reads);
    const count = path => reads.filter(value => value === '/api/estates/'+path).length;
    assert.equal(count('ownership'), mode === 'retry' ? 3 : 2);
    assert.equal(count('settlement/world'), 1);
    const {trips, pos} = await page.evaluate(() => ({trips:departures, pos:__city.P.pos.toArray()}));
    assert.ok(trips.every(t => t.ready && t.visible));
    assert.ok(Math.hypot(pos[0]-713,pos[1],pos[2]-1.3) < 0.001);
    await shot('admitted');
    const exit = page.locator('#bcEstatesExit');
    await (phone ? exit.tap() : exit.click());
    await page.waitForFunction(() => !__estatesIslandLive.active && !window.__estatesCityPresencePaused &&
      __city.N.BURN.group.visible && __city.S.getObjectByName('burn-city-estates-island')?.visible === false);
    await shot('returned');
    const returned = await page.evaluate(() => __city.P.pos.toArray());
    assert.deepEqual(returned, trips.at(-1).pos);
    assert.equal(attempts, mode === 'retry' ? 2 : 1);
    assert.equal(admitted, 1);
    assert.equal(leaves, 1);
    console.log({mode, attempts, admitted, leaves, pos, returned});
  } catch (error) {
    await shot('failure').catch(() => {});
    throw error;
  } finally { await page.close(); }
}
