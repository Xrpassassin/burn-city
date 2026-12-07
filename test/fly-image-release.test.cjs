'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const { deployVersion } = require('../server/deploy-version');

test('legacy boot still reports only the active volume commit', t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-version-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, 'gh'));
  const sha = 'a'.repeat(40);
  fs.writeFileSync(path.join(d, 'gh/SHA'), sha + '\n');
  assert.deepEqual(deployVersion(path.join(d, 'gh/cur'), d, { BURN_IMAGE_RELEASE: '1' }), { source: 'github-volume', commit: sha });
  assert.equal(deployVersion(path.join(d, 'gh/prev'), d).commit, null);
});

test('image startup ignores the old volume script, verifies its marker and does not change default boot', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-image-cmd-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const raw = /^CMD (\[.*\])$/m.exec(fs.readFileSync('Dockerfile', 'utf8'))[1];
  const [, flag, script] = JSON.parse(raw);
  fs.writeFileSync(path.join(dir, 'boot.sh'), 'echo old-boot');
  const call = enabled => spawnSync('sh', [flag, script.replaceAll('/data/boot.sh', dir + '/boot.sh')
    .replaceAll('/app/.burn-image-commit', dir + '/stamp').replaceAll('exec node --disable-warning=ExperimentalWarning server/server.js', "printf 'image-boot\\n'")],
  { encoding: 'utf8', env: { ...process.env, BURN_IMAGE_RELEASE: enabled } });
  assert.equal(call('1').status, 78);
  assert.equal(call('0').stdout.trim(), 'old-boot');
  fs.writeFileSync(path.join(dir, 'stamp'), '1'.repeat(40));
  assert.equal(call('1').stdout.trim(), 'image-boot');
  assert.equal(call('').stdout.trim(), 'old-boot');
});

test('CI is credential-free and the operator deploy is constrained to the isolated preview', () => {
  const cfg = fs.readFileSync('fly.image-release-preview.toml','utf8');
  const workflow = fs.readFileSync('.github/workflows/fly-private-release-preview.yml','utf8');
  const script = fs.readFileSync('scripts/deploy-image-release-preview.sh','utf8');
  assert.match(cfg, /^app = "burn-city-image-release-preview"$/m);
  assert.match(cfg, /^\s*DRY_RUN = "true"$/m);
  assert.match(cfg, /^\s*XRPL_NETWORK = "testnet"$/m);
  assert.doesNotMatch(cfg, /\[+mounts|bcg_data|burn-city-game/);
  assert.match(workflow, /--network none/);
  assert.doesNotMatch(workflow, /secrets\.|flyctl deploy/);
  assert.match(script, /FLY_IMAGE_RELEASE_PREVIEW_API_TOKEN/);
  assert.match(script, /^APP=burn-city-image-release-preview$/m);
  assert.doesNotMatch(script, /FLY_IOV2|--app burn-city-game/);
  const bad = spawnSync('bash', ['scripts/deploy-image-release-preview.sh'], {
    encoding: 'utf8', env: { ...process.env, FLY_IMAGE_RELEASE_PREVIEW_API_TOKEN: '' }
  });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /preview-only Fly token/);
});
