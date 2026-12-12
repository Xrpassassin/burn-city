// Loads every chain city from DESTINATIONS and checks the shared Games menu,
// Chicken Run, chicken fights and HUD. Market routes are stubbed.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chainCities } from '../client/js/chain-city.mjs';
import { planetUrl } from '../client/js/planet-city.mjs';
const require = createRequire((process.env.PLAYWRIGHT_DIR || process.cwd()) + '/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8080';
const shots = process.env.CHAIN_SHOTS || '';
if (shots) mkdirSync(shots, { recursive: true });
const cities = chainCities();
assert.ok(cities.length >= 1, 'no chain cities configured');
const ids = cities.map(c => c.id);
const common = '/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&hubtest=1&spacetest=1&skybox=0&spacegame=0&gof=0&spacemmo=0&props=1';
const launch = { args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] };
if (process.env.PW_EXEC) launch.executablePath = process.env.PW_EXEC;

function market(chain) {
  const sym = chain === 'sui' ? 'SUI' : chain === 'solana' ? 'SOL' : chain.toUpperCase();
  const native = { id: chain, name: sym, symbol: sym, marketCapUsd: 5e9, liquidityUsd: 400000, priceUsd: 12 };
  const projects = Array.from({ length: 8 }, (_, i) => ({ id: 'token' + i, name: sym + ' project ' + (i + 1), symbol: sym + (i + 1), marketCapUsd: 5e8 - i * 1e6, liquidityUsd: 57000, priceUsd: 1 }));
  const pools = projects.map((x, i) => ({ id: 'pool' + i, a: chain, b: x.id, liquidityUsd: 500000, volume24hUsd: 3000 + i }));
  return { chain, native, projects, pools, asOf: Date.now() };
}

function ignoreNoise(text) {
  return /goatcounter|gc\.zgo\.at|favicon|net::ERR_|Failed to load resource|GLTFLoader: Couldn't load texture/i.test(text);
}

async function watch(page) {
  const errors = [];
  page.on('pageerror', e => errors.push('page: ' + e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  return errors;
}

async function installRoutes(context) {
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== new URL(base).origin) return route.abort();
    if (u.pathname === '/api/universe/routes') return route.fulfill({ json: { landingCities: ids, railCities: ['xrpl', ...ids], fullCityPreview: ids } });
    if (u.pathname === '/api/universe/market') return route.fulfill({ json: market(u.searchParams.get('city') || '') });
    return route.continue();
  });
}

async function ready(page, id) {
  await page.waitForFunction(id => window.__ready && window.__planetCity === id && document.querySelector('#loader.done') && document.getElementById('bcMoveGamesOpen') && window.__bcHudZones && window.__cityProps?.chickenWaterfront && typeof window.__cityProps?.partyBarge?.openExhibition === 'function', id, { timeout: 150000 });
}

async function assertMounted(page, city) {
  const info = await page.evaluate(id => {
    const brand = document.querySelector('#hud .brand')?.innerText || '';
    const cur = document.getElementById('cityCurrency');
    const hud = document.getElementById('hud').getBoundingClientRect();
    const opener = document.getElementById('bcMoveGamesOpen').getBoundingClientRect();
    return {
      brand, currency: cur?.textContent || '', code: cur?.dataset.currency || '', placeholder: cur?.dataset.placeholder || '',
      island: document.documentElement.dataset.estateIsland || '',
      chain: document.documentElement.dataset.chainCity || '',
      ember: getComputedStyle(document.documentElement).getPropertyValue('--bc-ember').trim().toLowerCase(),
      menuAccent: getComputedStyle(document.getElementById('bcGameMenu')).getPropertyValue('--gm-accent').trim().toLowerCase(),
      menuCompanion: getComputedStyle(document.getElementById('bcGameMenu')).getPropertyValue('--gm-hot').trim().toLowerCase(),
      mountedOnce: document.querySelectorAll('#gmPane-destinations #bcMoveGamesPanel').length === 1,
      hud: hud.width > 20 && hud.height > 10,
      opener: opener.width >= 40 && opener.height >= 40,
      subtitle: document.querySelector('#bcMoveGamesPanel .bc-mg-sub')?.textContent || '',
      stay: document.querySelector('#bcMgGames [data-game=city] strong')?.textContent || '',
      games: [...document.querySelectorAll('#bcMgGames [data-game]')].map(b => b.dataset.game),
      hooked: window.getCityCurrency?.(id)?.code || '',
    };
  }, city.id);
  assert.match(info.brand, new RegExp(city.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), city.id + ' HUD brand');
  assert.equal(info.code, city.city.currency, city.id + ' currency chip');
  assert.equal(info.placeholder, 'true');
  assert.match(info.currency, new RegExp(city.city.currency));
  assert.equal(info.island, city.city.estateIslandId);
  assert.equal(info.chain, city.id);
  assert.equal(info.hooked, city.city.currency);
  assert.equal(info.ember.startsWith('#'), true);
  assert.equal(info.menuAccent, info.ember);
  assert.equal(info.menuCompanion, '#' + Number(city.city.theme.accent).toString(16).padStart(6,'0'));
  assert.equal(info.mountedOnce, true);
  assert.notEqual(info.ember, '#ff8b39', city.id + ' must not keep the BURN City ember');
  assert.equal(info.hud, true, city.id + ' HUD');
  assert.equal(info.opener, true, city.id + ' Games opener');
  assert.match(info.subtitle || '', new RegExp(city.name), city.id + ' games subtitle');
  assert.equal(info.stay, city.name, city.id + ' stay-in-city row');
  assert.ok(info.games.includes('chicken-run'), city.id + ' Games menu');
  assert.ok(info.games.includes('arena') && info.games.includes('fishing'), city.id + ' shared menu');
}

async function openGames(page) {
  await page.locator('#bcMoveGamesOpen').click();
  await page.locator('#gmPane-destinations #bcMgGames [data-game=chicken-run]').waitFor();
  assert.equal(await page.locator('#gmTab-destinations').getAttribute('aria-selected'),'true');
}

async function openFights(page) {
  await page.evaluate(() => window.__cityProps.partyBarge.openExhibition());
  const card = page.locator('dialog.chicken-arena-card');
  await card.waitFor();
  assert.match(await card.innerText(), /Start exhibition/);
  assert.match(await card.innerText(), /Chicken Run/);
  await card.locator('.close').click();
  await page.waitForFunction(() => !document.querySelector('dialog.chicken-arena-card')?.open);
}

async function startChickenRun(page) {
  await page.evaluate(() => {
    const track = window.__cityProps.chickenWaterfront;
    const hit = track.interact({ x: track.gate.x, y: 0, z: track.gate.z });
    if (!hit) throw new Error('Chicken Run interact missing');
    hit.act();
  });
  await page.waitForFunction(() => document.body.classList.contains('chicken-run-open'), null, { timeout: 90000 });
  const start = page.getByRole('button', { name: 'Start race', exact: true });
  if (await start.count()) { await start.click(); await page.waitForTimeout(1200); }
}

async function assertOwnWorld(page, city) {
  const scene = await page.evaluate(() => ({
    planet: window.__planetCity || null,
    room: window.__cityRoom || null,
    scene: window.__cityScene || null,
    symbol: window.__city?.N?.XRP?.symbol || null,
    plots: (window.__S?.children || []).filter(o => String(o.name || '').startsWith('universe:')).length,
    island: document.documentElement.dataset.estateIsland || '',
    burnMap: !!window.ECO && window.__cityScene === 'xrpl',
  }));
  assert.equal(scene.planet, city.id, city.id + ' scene');
  assert.equal(scene.room, city.id, city.id + ' room');
  assert.equal(scene.scene, city.id);
  assert.equal(scene.symbol, city.city.currency);
  assert.equal(scene.plots, 0, city.id + ' still has a Burn City preview plot');
  assert.equal(scene.burnMap, false);
  assert.equal(scene.island, city.city.estateIslandId);
}

async function assertBackInBurn(page) {
  const back = planetUrl(page.url(), 'xrpl', 'orbit');
  assert.ok(back);
  await page.goto(back.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__ready && !window.__planetCity && window.__cityScene === 'xrpl' && window.__cityRoom === 'xrpl' && document.querySelector('#loader.done'), null, { timeout: 150000 });
  const left = await page.evaluate(() => ({
    planet: window.__planetCity || null,
    plots: (window.__S?.children || []).filter(o => String(o.name || '').startsWith('universe:')).length,
    symbol: window.__city?.N?.XRP?.symbol || null,
  }));
  assert.equal(left.planet, null);
  assert.equal(left.plots, 0);
  assert.equal(left.symbol, null);
}

async function assertSharedRooms(page, city) {
  const rooms = await page.evaluate(id => ({
    here: (window.sharedRoomsFor(id) || []).map(r => ({ id: r.id, room: r.room, save: r.save, mode: r.mode })),
    burn: (window.sharedRoomsFor('burn-city') || []).map(r => ({ id: r.id, room: r.room, save: r.save, mode: r.mode })),
  }), city.id);
  assert.deepEqual(rooms.here, rooms.burn, city.id + ' shares Burn City rooms');
  assert.deepEqual(rooms.here.map(r => r.room), ['ithren', 'sys:burn']);
  assert.deepEqual(rooms.here.map(r => r.save), ['bcUndercroftRPG', 'burn-city.orbital-frontier.v1']);
  for (const r of rooms.here) {
    assert.equal(r.room.includes(city.id), false, r.id + ' room namespaced');
    assert.equal(r.save.includes(city.city.chain), false, r.id + ' save namespaced');
  }
}

async function arriveInSpace(page) {
  await page.waitForFunction(() => typeof window.__citySpace?.launch === 'function', null, { timeout: 40000 });
  const launched = await page.evaluate(() => !!window.__citySpace.launch({ destination: 'free-flight' }));
  assert.equal(launched, true, 'shared space launch');
  await page.waitForFunction(() => window.__citySpace?.roam?.toSpace?.(), null, { timeout: 50000 });
  await page.waitForFunction(() => window.__citySpace.roam.state().stage === 'space', null, { timeout: 50000 });
  await page.waitForTimeout(800);
}

function assertQuiet(errors, where) {
  const bad = errors.filter(e => !ignoreNoise(e));
  assert.deepEqual(bad, [], where + ' console errors:\n' + bad.join('\n'));
}

const browser = await chromium.launch(launch);
try {
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await installRoutes(desk);
  const page = await desk.newPage();
  const errors = await watch(page);
  let raced = false;
  for (const city of cities) {
    errors.length = 0;
    await page.goto(base + common + '&city=' + encodeURIComponent(city.id), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await ready(page, city.id);
    await assertOwnWorld(page, city);
    await assertMounted(page, city);
    await assertSharedRooms(page, city);
    if (shots) await page.screenshot({ path: shots + '/' + (city.id === 'solana' ? 'solara' : 'suiren') + '-landing.png' });
    await openGames(page);
    if (shots) await page.screenshot({ path: shots + '/' + city.id + '-games-menu.png' });
    await page.locator('#gmClose').click();
    await openFights(page);
    if (!raced) {
      await startChickenRun(page);
      if (shots) await page.screenshot({ path: shots + '/chicken-run-' + city.id + '.png' });
      raced = true;
    }
    if (city.id === 'sui') {
      await arriveInSpace(page);
      if (shots) await page.screenshot({ path: shots + '/sui-shared-space.png' });
    }
    assertQuiet(errors, city.id + ' desktop');
    await assertBackInBurn(page);
    console.log(city.id, 'own world, then unloaded back in BURN City');
  }
  await desk.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await installRoutes(phone);
  const mobile = await phone.newPage();
  const mobileErrors = await watch(mobile);
  const city = cities[0];
  await mobile.goto(base + common + '&mobile=1&city=' + encodeURIComponent(city.id), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await ready(mobile, city.id);
  await assertOwnWorld(mobile, city);
  await assertMounted(mobile, city);
  await assertSharedRooms(mobile, city);
  if (shots) await mobile.screenshot({ path: shots + '/solara-landing-mobile.png' });
  await mobile.evaluate(() => { document.getElementById('bcMoveGamesPanel')?.classList.remove('on'); });
  const tier = await mobile.evaluate(() => window.__city?.TIER);
  assert.equal(tier, 'low', 'low-tier mobile');
  if (shots) await mobile.screenshot({ path: shots + '/' + city.id + '-hud-mobile.png' });
  assertQuiet(mobileErrors, city.id + ' mobile');
  console.log(city.id, 'low-tier mobile HUD mounted', tier);
  await phone.close();
  console.log('All configured chain cities mounted the shared Games menu and HUD');
} finally { await browser.close(); }
