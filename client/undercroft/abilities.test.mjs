// node client/undercroft/abilities.test.mjs: hotbar abilities (Cleave / Second Wind) data, cooldowns, gating and kill switch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as AB from './abilities.mjs';

assert.equal(AB.ON, true, 'on by default (no location in node)');
assert.equal(AB.enabledFor('?abilities=0'), false, '?abilities=0 kills it');
assert.equal(AB.enabledFor('?x=1'), true);
assert.equal(AB.keyAbility('5'), 'cleave'); assert.equal(AB.keyAbility('z'), 'cleave'); assert.equal(AB.keyAbility('6'), 'rally'); assert.equal(AB.keyAbility('v'), 'rally');
for (const k of ['1', '2', '3', '4', 'q', 'r', 'c', 'e', 'f', 'h', 'g', 'x', ' ', 'w', 'a', 's', 'd', 'i', 'j', 'm', 'tab']) assert.equal(AB.keyAbility(k), null, 'no clash with existing key ' + k);

const cd = AB.createCooldowns(), base = { canAct: true, ranged: false, heavy: true, st: 100, stCost: 20, hp: 50, hpMax: 100, stMax: 100 };
assert.equal(AB.blocked(cd, 'cleave', base), null);
assert.equal(AB.blocked(cd, 'cleave', { ...base, ranged: true }), 'weapon');
assert.equal(AB.blocked(cd, 'cleave', { ...base, heavy: false }), 'weapon');
assert.equal(AB.blocked(cd, 'cleave', { ...base, st: 10 }), 'stamina');
assert.equal(AB.blocked(cd, 'cleave', { ...base, canAct: false }), 'busy');
assert.equal(AB.blocked(cd, 'rally', { ...base, canAct: false }), null, 'Second Wind works mid-swing');
assert.equal(AB.blocked(cd, 'rally', { ...base, st: 100, hp: 100 }), 'full');
AB.start(cd, 'cleave'); assert.equal(AB.blocked(cd, 'cleave', base), 'cooldown'); assert.equal(AB.frac(cd, 'cleave'), 1);
AB.tick(cd, 4); assert.ok(Math.abs(AB.frac(cd, 'cleave') - .5) < 1e-9); AB.tick(cd, 5); assert.equal(cd.cleave, 0); assert.equal(AB.frac(cd, 'cleave'), 0);
const P = { st: 10, hp: 95 }, S = { st: 100, hp: 100 }; const r = AB.rally(P, S); assert.equal(P.st, 60); assert.equal(P.hp, 100); assert.equal(r.hp, 5);
const m = AB.swingMods('cleave'); assert.ok(m.arc > 1.3 && m.dmg > 1 && m.pierce); assert.equal(AB.swingMods(null), null); assert.equal(AB.swingMods('rally'), null);

// game.js wiring: kill switch guards every hook, cooldowns are never written to the save
const src = fs.readFileSync(new URL('./game.js', import.meta.url), 'utf8');
assert.ok(src.includes("import * as AB from './abilities.mjs'"));
for (const hook of ['AB.keyAbility(k)', 'AB.tick(', 'AB.mountHotbar(']) { const i = src.indexOf(hook); assert.ok(i > 0, hook); assert.ok(src.slice(Math.max(0, i - 200), i).includes('AB.ON'), hook + ' sits behind AB.ON'); }
assert.ok(!/save\.[a-zA-Z.]*abCd|abCd[^;\n]*persist/.test(src), 'ability cooldowns are runtime-only');
console.log('abilities ok');
