import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DESTINATIONS, destination } from '../client/js/starline-destinations.mjs';
import { HOME_CURRENCY, chainCities, chainCity, cityProfile, getCityCurrency } from '../client/js/chain-city.mjs';
import { loadPlanetCity } from '../client/js/planet-city.mjs';

const REQUIRED = ['chain', 'planet', 'theme', 'dataSource', 'estateIslandId', 'currency'];

test('each chain city is one destination entry and BURN City is not rethemed', () => {
  const cities = chainCities();
  assert.deepEqual(cities.map(c => c.id), ['solana', 'sui']);
  assert.equal(destination('burn-city').city, undefined);
  assert.equal(chainCity('burn-city'), null);
  assert.equal(chainCity('ethereum'), null);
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
  assert.equal(getCityCurrency('ethereum'), null);
  const profile = cityProfile('solana');
  assert.equal(profile.planet, 'Solara');
  assert.equal(profile.label, 'Sol City');
  assert.equal(profile.estateIslandId, 'solara');
  assert.equal(profile.currency.code, 'SOL');
  assert.equal(profile.currency.placeholder, true);
});

test('full city load reads the destination data source', async () => {
  const urls = [];
  const sample = { chain: 'sui', asOf: Date.now(), native: { id: 'sui', symbol: 'SUI', name: 'Sui', marketCapUsd: 1e8 }, projects: [], pools: [] };
  const fetcher = async url => {
    urls.push(String(url));
    if (urls.length === 1) return { ok: true, json: async () => ({ fullCityPreview: ['sui'] }) };
    return { ok: true, json: async () => sample };
  };
  const loaded = await loadPlanetCity('?planetary=1&city=sui', fetcher);
  assert.deepEqual(urls, ['/api/universe/routes', '/api/universe/market?city=sui']);
  assert.equal(loaded.profile.chain, 'sui');
  assert.equal(loaded.profile.currency.placeholder, true);
  assert.equal(await loadPlanetCity('?planetary=1&city=ethereum', async () => { throw new Error('no'); }), null);
});
