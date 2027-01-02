'use strict';
const assert = require('node:assert/strict');
const origin = process.argv[2], expected = process.argv[3];
assert.match(expected || '', /^[0-9a-f]{40}$/);
async function check() {
  const get = path => fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(5000) });
  const [health, version, status, holders] = await Promise.all([
    get('/health'), get('/api/deploy-version'), get('/api/status'), get('/api/wallet-city/report')
  ]);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
  assert.equal(version.status, 200);
  assert.deepEqual(await version.json(), { source: 'image-release', commit: expected });
  assert.equal(status.status, 200);
  const { dryRun, signin, shop } = await status.json();
  assert.equal(dryRun, true);
  assert.equal(signin, false);
  assert.equal(shop, false);
  assert.equal(holders.status, 401);
  assert.equal(holders.headers.get('cache-control'), 'no-store');
  console.log('Isolated image release verified:', expected);
}
check().catch(e => { console.error(e.message); process.exitCode = 1; });
