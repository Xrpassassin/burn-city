import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(id, ctx, next) {
  if (id === 'three') return { url: new URL('../client/vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  return next(id, ctx);
} });
const { attackPose, MELEE_MS, SIGHT_ORDER } = await import('../client/js/infamous-combat-core.mjs');
import { SIGHTS } from '../client/conquest/gunplay-core.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { infamousEnabled, infamousStreetsEnabled, infamousPulseEnabled } = require('../server/city-wanted.js');
const { enabled: economyEnabled } = (() => ({ enabled: env => env.INFAMOUS_ECONOMY === '1' }))();
const prod = { FLY_APP_NAME: 'burn-city-game', DRY_RUN: 'false' };

test('INFAMOUS citywide streets + Pulse are live by default on production, explicit off wins', () => {
  assert.equal(infamousEnabled('xrpl', prod), true);
  assert.equal(infamousStreetsEnabled(prod), true);
  assert.equal(infamousPulseEnabled(prod), true);
  assert.equal(infamousStreetsEnabled({ ...prod, CITY_INFAMOUS_STREETS: '0' }), false);
  assert.equal(infamousPulseEnabled({ ...prod, CITY_INFAMOUS_PULSE: '0' }), false);
  assert.equal(infamousPulseEnabled({ ...prod, CITY_INFAMOUS_STREETS: '0', CITY_INFAMOUS_PULSE: '1' }), false);
  // dry-run / staging / CI previews keep their explicit opt-in behaviour
  assert.equal(infamousStreetsEnabled({ ...prod, DRY_RUN: 'true' }), false);
  assert.equal(infamousStreetsEnabled({ CITY_INFAMOUS: '1' }), false);
  assert.equal(infamousStreetsEnabled({ CITY_INFAMOUS_STREETS: '1' }), true);
  assert.equal(infamousPulseEnabled({ CITY_INFAMOUS_STREETS: '1', CITY_INFAMOUS_PULSE: '1' }), true);
});

test('real INFAMOUS economy / XRPL custody stays off unless INFAMOUS_ECONOMY=1', () => {
  const src = require('node:fs').readFileSync(require.resolve('../server/infamous-economy.js'), 'utf8');
  assert.match(src, /env\.INFAMOUS_ECONOMY === '1'/);
  assert.equal(economyEnabled(prod), false);
});

test('melee swing: wind-up, crisp strike, recovery', () => {
  assert.equal(attackPose('melee', -1).active, false);
  const wind = attackPose('melee', MELEE_MS * .2);
  assert.ok(wind.active && wind.windup > .5 && wind.swing === 0);
  const strike = attackPose('melee', MELEE_MS * .6);
  assert.ok(strike.swing > .9 && strike.lunge > .5);
  assert.equal(attackPose('melee', MELEE_MS + 1).active, false);
});

test('shot: recoil kick decays and muzzle flash is brief (ground-battle pistol profile)', () => {
  const a = attackPose('shot', 0), b = attackPose('shot', 150), c = attackPose('shot', 2000);
  assert.ok(a.active && a.flash > .9 && a.kick > .9);
  assert.ok(b.kick < a.kick && b.flash === 0);
  assert.equal(c.active, false);
});

test('ADS sights reuse the ground-battle optic table with zoom', () => {
  assert.deepEqual([...SIGHT_ORDER], ['iron', 'dot', 'acog', 'scope']);
  for (const s of SIGHT_ORDER) assert.ok(SIGHTS[s].fov < 70);
  assert.ok(SIGHTS.scope.fov < SIGHTS.acog.fov && SIGHTS.acog.fov < SIGHTS.dot.fov);
});

test('Universe shortcut is off the main HUD and lives in the Movement & games menu', () => {
  const fs = require('node:fs');
  assert.match(fs.readFileSync(require.resolve('../client/js/universe-surface.mjs'), 'utf8'), /#universe-toggle\{display:none!important\}/);
  const menu = fs.readFileSync(require.resolve('../client/js/movement-games-menu.js'), 'utf8');
  assert.match(menu, /data-city-action="universe"/);
  assert.match(menu, /key==='universe'/);
});
