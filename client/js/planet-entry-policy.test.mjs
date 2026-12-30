import test from 'node:test';
import assert from 'node:assert/strict';

const open = { landingCities: ['solana'], railCities: ['xrpl', 'solana'], fullCityPreview: [] };
const timeout = () => { throw new DOMException('deadline', 'TimeoutError'); };
const offline = () => { throw new TypeError('fetch failed'); };
const ok = () => Response.json(open);

for (const [name, replies, expected] of [
  ['timely', [ok], open],
  ['timeout then success', [timeout, ok], open],
  ['network then success', [offline, ok], open],
  ['persistent failure', [offline, timeout], null],
  ['retry denied', [timeout, () => new Response(null, {status:403})], null],
  ['disabled', [() => Response.json(false)], false],
  ['empty lists', [() => Response.json({landingCities:[], railCities:[]})], {landingCities:[], railCities:[]}],
  ['landing only', [() => Response.json({landingCities:['solana']})], {landingCities:['solana']}],
  ['bad JSON', [() => new Response('{')], null],
  ['bad list', [() => Response.json({...open, railCities:[42]})], null],
  ['missing landing list', [() => Response.json({railCities:open.railCities})], null],
  ...[401,403,429,503].map(status => [String(status), [() => new Response(null,{status})], null]),
]) test(name + ' shares one cached decision', async t => {
  const {universeRoutes, enabledPlanet} = await import('./planet-entry-policy.mjs?' + encodeURIComponent(name));
  let next = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async () => replies[next++]());
  const first = universeRoutes();
  assert.equal(universeRoutes(), first);
  const result = await first;
  assert.deepEqual(result, expected);
  assert.equal(enabledPlanet('solana', result), !!expected?.landingCities?.includes('solana'));
  assert.equal(universeRoutes(), first);
  assert.equal(fetch.mock.callCount(), replies.length);
  for (const {arguments:[url, options]} of fetch.mock.calls) {
    assert.equal(url, '/api/universe/routes');
    assert.equal(options.cache, 'no-store');
    assert(options.signal instanceof AbortSignal);
  }
  if (replies.length === 2) assert.notEqual(fetch.mock.calls[0].arguments[1].signal, fetch.mock.calls[1].arguments[1].signal);
});
