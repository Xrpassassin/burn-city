import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { roomKey } = require('../server/city-room.js');
import { DESTINATIONS, destination } from '../client/js/starline-destinations.mjs';
import { HOME_CURRENCY, chainCities, chainCity, cityProfile, getCityCurrency, sharedRoomsFor } from '../client/js/chain-city.mjs';
import { loadPlanetCity } from '../client/js/planet-city.mjs';

const REQUIRED = ['chain', 'planet', 'theme', 'dataSource', 'estateIslandId', 'currency', 'sharedWorlds'];

test('each chain city is one destination entry and BURN City is not rethemed', () => {
  const cities = chainCities();
  assert.deepEqual(cities.map(c => c.id), ['solana', 'sui', 'ethereum', 'base']);
  assert.equal(destination('burn-city').city, undefined);
  assert.equal(chainCity('burn-city'), null);
  assert.equal(chainCity('ethereum').place, 'Argent');
  assert.equal(chainCity('base').place, 'Bluehaven');
  const islands = new Set();
  for (const row of cities) {
    assert.equal(DESTINATIONS.filter(d => d.id === row.id).length, 1);
    for (const key of REQUIRED) assert.ok(row.city[key], row.id + ' ' + key);
    assert.equal(row.city.chain, row.id);
    assert.equal(row.city.planet, row.place);
    assert.equal(typeof row.city.theme.color, 'number');
    assert.equal(typeof row.city.theme.accent, 'number');
    assert.equal(row.city.dataSource, '/api/universe/market?city=' + row.id);
    assert.equal(row.entry, 'pilot');
    assert.ok(!islands.has(row.city.estateIslandId));
    islands.add(row.city.estateIslandId);
    assert.notEqual(row.city.estateIslandId, 'burn-city-estates-island');
  }
  const css = readFileSync(new URL('../client/burn-ui-tokens.css', import.meta.url), 'utf8');
  assert.match(css, /--bc-ember:#ff8b39/);
});

test('getCityCurrency is the client hook and stays a placeholder', () => {
  assert.deepEqual(getCityCurrency('solana'), { code: 'SOL', label: 'SOL', placeholder: true });
  assert.deepEqual(getCityCurrency('sui'), { code: 'SUI', label: 'SUI', placeholder: true });
  assert.equal(getCityCurrency('xrpl'), HOME_CURRENCY);
  assert.equal(getCityCurrency('burn-city'), HOME_CURRENCY);
  assert.equal(getCityCurrency(), HOME_CURRENCY);
  for (const city of ['ethereum','base']) assert.deepEqual(getCityCurrency(city), { code: 'ETH', label: 'ETH', placeholder: true });
  const profile = cityProfile('solana');
  assert.equal(profile.planet, 'Solara');
  assert.equal(profile.label, 'Sol City');
  assert.equal(profile.estateIslandId, 'solana');
  assert.equal(profile.currency.code, 'SOL');
  assert.equal(profile.currency.placeholder, true);
});

test('every city resolves to the same Ithren and space rooms', () => {
  const expect = [
    { id: 'ithren', room: 'ithren', save: 'bcUndercroftRPG', mode: 'ithren' },
    { id: 'space', room: 'sys:burn', save: 'burn-city.orbital-frontier.v1', mode: 'space' },
  ];
  const seen = ['solana', 'sui', 'ethereum', 'base', 'burn-city', 'xrpl'].map(id => sharedRoomsFor(id).map(r => ({ id: r.id, room: r.room, save: r.save, mode: r.mode })));
  for (const rooms of seen) assert.deepEqual(rooms, expect);
  const packed = JSON.stringify(expect);
  assert.equal(packed.includes('solana'), false);
  assert.equal(packed.includes('sui'), false);
  assert.equal(sharedRoomsFor('solana').find(r => r.id === 'ithren').href, destination('ithren').href);
  assert.equal(sharedRoomsFor('sui').find(r => r.id === 'space').entry, 'space');
  const ithren = readFileSync(new URL('../client/undercroft/ithren-net.js', import.meta.url), 'utf8');
  const space = readFileSync(new URL('../client/space/space-mmo.mjs', import.meta.url), 'utf8');
  const rpg = readFileSync(new URL('../client/undercroft/rpg-core.mjs', import.meta.url), 'utf8');
  assert.match(ithren, /set\('mode', 'ithren'\)/);
  assert.match(space, /set\('mode', 'space'\)/);
  assert.match(rpg, /SAVE_KEY = 'bcUndercroftRPG'/);
  for (const src of [ithren, space, rpg]) assert.doesNotMatch(src, /planetCity|chainCity|__chainCity|sharedWorlds/);
});

test('presence rooms use only enabled chain ids and keep an isolated home default', () => {
  const routes = { landingCities: ['solana','sui','ethereum','base','not-configured'] };
  const key = s => roomKey(s,routes);
  assert.equal(key('/?mode=city'), 'xrpl');
  assert.equal(key('/?mode=city&city=burn-city'), 'xrpl');
  assert.equal(key('/?mode=city&city=solana'), 'solana');
  assert.equal(key('/?mode=city&city=sui'), 'sui');
  assert.equal(key('/?mode=city&city=ethereum'), 'ethereum');
  assert.equal(key('/?mode=city&city=base'), 'base');
  assert.equal(roomKey('/?mode=city&city=base',{landingCities:['solana','sui']}), 'xrpl');
  assert.equal(key('/?mode=city&city=not-configured'), 'xrpl');
  assert.equal(key('/?mode=city&city=../solana'), 'xrpl');
  assert.equal(key('/?mode=city&city=solana&city=sui'), 'xrpl');
  assert.equal(roomKey('/?mode=city&city=sui',{landingCities:[]}), 'xrpl');
});

test('shared-game exits preserve the departure city without accepting arbitrary destinations', async () => {
  const {enabledPlanet,visitSharedWorld,returnToOrigin}=await import('../client/js/planet-entry-policy.mjs');
  const base='https://pilot.test/?city=solana';
  assert.equal(enabledPlanet('sui',{landingCities:['sui']}),true);
  assert.equal(enabledPlanet('solana',{landingCities:['sui']}),false);
  assert.equal(enabledPlanet('other',{landingCities:['other']}),false);
  assert.equal(returnToOrigin(visitSharedWorld('undercroft/?entry=vale&from=starline','solana',base),'vale'),
    'https://pilot.test/?crossroads=vale&city=solana&from=starline');
  assert.equal(returnToOrigin('https://pilot.test/undercroft/?fromCity=sui','vale'),'https://pilot.test/?crossroads=vale&city=sui');
  assert.equal(returnToOrigin('https://pilot.test/undercroft/?fromCity=https://outside.test/','ruin'),'https://pilot.test/?crossroads=ruin');
  assert.equal(visitSharedWorld('https://outside.test/','sui',base),null);
});

test('full city load reads the destination data source', async () => {
  const urls = [];
  const sample = { chain: 'sui', asOf: Date.now(), native: { id: 'sui', symbol: 'SUI', name: 'Sui', marketCapUsd: 1e8 }, projects: [], pools: [] };
  const fetcher = async url => {
    urls.push(String(url));
    return { ok: true, json: async () => sample };
  };
  const loaded = await loadPlanetCity('?city=sui', fetcher);
  assert.deepEqual(urls, ['/api/universe/market?city=sui']);
  assert.equal(loaded.profile.chain, 'sui');
  assert.equal(loaded.profile.currency.placeholder, true);
  assert.equal(await loadPlanetCity('?planetary=1&city=unknown', async () => { throw new Error('no'); }), null);
});
