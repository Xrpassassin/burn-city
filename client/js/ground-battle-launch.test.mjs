// node client/js/ground-battle-launch.test.mjs — the space → ground entry point: plan (war vs practice, refusals), URL shape.
import assert from 'node:assert/strict';
import { launchPlan, groundBattleUrl } from './ground-battle-launch.mjs';
assert.equal(launchPlan({ sector: 'burn-home', faction: 'league' }), null, 'home sectors never host a ground battle');
assert.equal(launchPlan({ sector: 'nowhere', faction: 'league' }), null);
assert.deepEqual(launchPlan({ sector: 'burn-drift', faction: 'league', foe: 'vorr', from: 'capital' }), { sector: 'burn-drift', war: true, me: 'league', foe: 'vorr', from: 'capital' });
assert.deepEqual(launchPlan({ sector: 'ash-field', faction: '', foe: 'lattice' }), { sector: 'ash-field', war: false, me: 'league', foe: 'lattice', from: '' }, 'no faction = practice');
assert.equal(launchPlan({ sector: 'ash-field', faction: 'covenant', foe: 'covenant' }).foe, null, 'never your own faction (server picks)');
assert.equal(launchPlan({ sector: 'ash-field', faction: 'covenant', from: '<script>' }).from, '', 'from is a short slug');
const u = new URL(groundBattleUrl('https://x.test/', { sector: 'burn-drift', me: 'league', foe: 'vorr', token: 'abc123def456', defend: true, bonus: 5, from: 'capital', orbit: 'o1' }));
assert.equal(u.pathname, '/conquest/'); assert.deepEqual(Object.fromEntries(u.searchParams), { sector: 'burn-drift', me: 'league', foe: 'vorr', token: 'abc123def456', defend: '1', bonus: '5', from: 'capital', orbit: 'o1' });
const p = new URL(groundBattleUrl('https://x.test/', { sector: 'ash-field', me: 'league', foe: 'vorr', defend: true, bonus: 5 }));
assert.equal(p.searchParams.has('defend') || p.searchParams.has('bonus') || p.searchParams.has('token'), false, 'practice carries no war params');
// capital-battle.mjs (the only caller) passes the flight pose (on-site war battle + orbit return) and honours ?conquest=0
{ const src = (await import('node:fs')).readFileSync(new URL('../space/capital-battle.mjs', import.meta.url), 'utf8');
  assert.match(src, /__groundBattleLaunch\(\{[^}]*flight: f/, 'capital launch carries the flight pose');
  assert.match(src, /CONQUEST_OFF \|\|/, 'capital ground prompt hidden with ?conquest=0'); }
console.log('ground battle launch tests passed');
