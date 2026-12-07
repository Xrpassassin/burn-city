// node client/undercroft/talents.test.mjs: talents v1 rules (points, tiers, buy, respec), stat math, ability hooks, save
// migration (old saves, junk, over-budget, broken tiers), the kill switch and the game/ui wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as TAL from './talents.mjs';
import * as R from './rpg-core.mjs';
import * as AB from './abilities.mjs';

const hero = (lvl = 1, extra = {}) => { const H = R.newHero({ name: 'T', race: 'human', cls: 'sentinel', sign: 'bulwark' }); H.lvl = lvl; return Object.assign(H, extra); };
// ---------- data
assert.equal(TAL.ON, true);
assert.deepEqual(TAL.TREE_IDS, ['blade', 'warden', 'wild']);
for (const t of TAL.TREE_IDS) { const n = TAL.NODE_IDS.filter(id => TAL.NODES[id].tree === t); assert.ok(n.length >= 5 && n.length <= 6, t + ' has 5-6 nodes'); for (const tier of [1, 2, 3]) assert.ok(n.some(id => TAL.NODES[id].tier === tier), `${t} tier ${tier}`); }
for (const id of TAL.NODE_IDS) { const N = TAL.NODES[id]; assert.ok(N.max >= 1 && N.max <= 3); assert.equal(typeof N.d(1), 'string'); for (const k of Object.keys(N.fx)) assert.ok(k in TAL.mods(null), `${id} fx ${k} is a known mod`); }
assert.ok(TAL.NODE_IDS.filter(id => TAL.NODES[id].ab).length >= 2, 'ability upgrades/unlocks exist');
// ---------- points: one per level gained
assert.equal(TAL.points(hero(1)), 0); assert.equal(TAL.points(hero(5)), 4); assert.equal(TAL.points(hero(30)), 29);
const H = hero(8); assert.equal(TAL.free(H), 7);
assert.equal(TAL.blocked(H, 'b_tempo'), 'tier', 'tier 2 needs 3 points in the tree');
assert.ok(TAL.buy(H, 'b_edge') && TAL.buy(H, 'b_edge') && TAL.buy(H, 'b_edge')); assert.equal(TAL.blocked(H, 'b_edge'), 'max'); assert.equal(TAL.buy(H, 'b_edge'), false);
assert.equal(TAL.blocked(H, 'b_tempo'), null); assert.equal(TAL.blocked(H, 'w_wall'), 'tier', 'tiers are per tree');
assert.ok(TAL.buy(H, 'b_cleave')); assert.ok(TAL.buy(H, 'b_tempo')); assert.ok(TAL.buy(H, 'b_tempo')); assert.equal(TAL.spent(H), 6);
assert.equal(TAL.blocked(H, 'b_cry'), null, 'tier 3 opens at 6'); assert.ok(TAL.buy(H, 'b_cry')); assert.equal(TAL.free(H), 0); assert.equal(TAL.blocked(H, 'w_hide'), 'points');
// ---------- stats math
const base = R.stats(hero(8)), S = R.stats(H), M = TAL.mods(H);
assert.equal(M.meleePct, .12); assert.equal(M.spdPct, .08); assert.equal(M.cleaveCd, -2.5); assert.equal(M.cleaveDmg, .2); assert.equal(M.warcry, 1);
assert.ok(Math.abs(S.dmg - base.dmg * 1.12) < 1e-9, 'Honed Edge 3/3 = +12% melee damage');
assert.ok(Math.abs(S.atkSpd - base.atkSpd * 1.08) < 1e-9); assert.equal(S.hp, base.hp);
const W2 = hero(10); for (const id of ['w_hide', 'w_hide', 'w_hide', 'w_iron', 'w_iron', 'w_iron', 'w_wall', 'w_wind', 'w_stand']) assert.ok(TAL.buy(W2, id), id);
const SW = R.stats(W2), BW = R.stats(hero(10));
assert.equal(SW.hp, BW.hp + 24 + 20); assert.equal(SW.ar, Math.round(BW.ar * (1 + .18 + .08))); assert.ok(SW.armorRed > BW.armorRed); assert.ok(Math.abs(SW.blockRed - Math.min(.92, BW.blockRed + .03)) < 1e-9); assert.equal(SW.blockSt, Math.max(3, BW.blockSt - 1));
const G2 = hero(9); for (const id of ['g_fleet', 'g_fleet', 'g_fleet', 'g_lungs', 'g_lungs', 'g_lungs', 'g_hawk', 'g_grace']) assert.ok(TAL.buy(G2, id), id);
const SG = R.stats(G2), BG = R.stats(hero(9)); assert.ok(Math.abs(SG.spd - BG.spd * (1 + .09 + .05)) < 1e-9); assert.equal(SG.st, BG.st + 24); assert.ok(SG.dodgeCost < BG.dodgeCost); assert.ok(SG.stRegen > BG.stRegen);
// ranged weapons take Hawk Eye, not Honed Edge
const RH = hero(9); RH.eq.weapon = R.addItem(RH, 'hunting_bow').u; const rb = R.stats(RH).dmg; RH.tal = { g_fleet: 3, g_hawk: 2, b_edge: 3 }; assert.ok(Math.abs(R.stats(RH).dmg - rb * 1.12) < 1e-9);
// ---------- abilities: upgrades and the War Cry unlock
AB.setMods(TAL.abilityMods(hero(5))); const cd = AB.createCooldowns(), ctx = { canAct: true, ranged: false, heavy: true, st: 100, stCost: 10, hp: 50, hpMax: 100, stMax: 100 };
assert.equal(AB.blocked(cd, 'warcry', ctx), 'locked'); assert.equal(AB.cdOf('cleave'), 8); assert.equal(AB.swingMods('cleave').dmg, 1.35);
AB.setMods(TAL.abilityMods(H)); assert.equal(AB.blocked(cd, 'warcry', ctx), null); assert.equal(AB.cdOf('cleave'), 5.5); assert.ok(Math.abs(AB.swingMods('cleave').dmg - 1.55) < 1e-9);
AB.start(cd, 'cleave'); assert.equal(cd.cleave, 5.5); assert.equal(AB.frac(cd, 'cleave'), 1);
AB.setMods(TAL.abilityMods(W2)); assert.equal(AB.cdOf('rally'), 20); const P = { st: 0, hp: 10 }; AB.rally(P, { st: 100, hp: 100 }); assert.ok(Math.abs(P.hp - 30) < 1e-9, 'Deep Second Wind heals 20% instead of 12%');
assert.equal(AB.keyAbility('7'), 'warcry'); assert.equal(AB.keyAbility('t'), 'warcry'); assert.equal(AB.cryMul(3), 1.15); assert.equal(AB.cryMul(0), 1);
assert.deepEqual(AB.cryTargets({ x: 0, z: 0 }, [{ alive: true, x: 3, z: 0, r: .5 }, { alive: true, x: 9, z: 0 }, { alive: false, x: 1, z: 0 }]).length, 1);
AB.setMods({});
// ---------- respec
const RS = hero(10); RS.gold = 10; TAL.buy(RS, 'w_hide'); assert.deepEqual(TAL.respec(RS), { ok: false, why: 'gold', cost: TAL.respecCost(RS) });
RS.gold = 500; const rr = TAL.respec(RS); assert.ok(rr.ok); assert.equal(RS.gold, 500 - rr.cost); assert.equal(TAL.spent(RS), 0); assert.equal(TAL.free(RS), 9); assert.equal(TAL.respec(RS).why, 'nothing');
assert.ok(TAL.respecCost(hero(20)) > TAL.respecCost(hero(5)), 'retraining costs more at higher level');
// ---------- save migration
assert.deepEqual(TAL.cleanTalents(undefined, 9), {}); assert.deepEqual(TAL.cleanTalents([1, 2], 9), {});
assert.deepEqual(TAL.cleanTalents({ b_edge: 9, nope: 3, w_hide: -2, g_fleet: '2' }, 20), { b_edge: 3, g_fleet: 2 }, 'clamps ranks, drops unknown ids');
assert.deepEqual(TAL.cleanTalents({ b_tempo: 2, b_keen: 1 }, 20), { b_keen: 1 }, 'a tier-2 node without 3 points below it is dropped');
assert.deepEqual(TAL.cleanTalents({ b_edge: 3, b_keen: 3, b_cry: 1 }, 5), { b_edge: 3, b_keen: 1 }, 'over budget: refunds deepest tier, then later nodes');
assert.deepEqual(TAL.cleanTalents({ b_edge: 3, b_tempo: 2 }, 3), { b_edge: 2 }, 'refunds that break a tier drop the deeper node too');
// rpg-core round trip: an old save (no tal) gains an empty block and unspent points; a new save keeps its ranks
const old = JSON.parse(JSON.stringify({ ...R.emptySave(), hero: hero(7) })); delete old.hero.tal; const v = R.validate(old);
assert.deepEqual(v.hero.tal, {}); assert.equal(TAL.free(v.hero), 6); assert.equal(R.stats(v.hero).hp, R.stats(hero(7)).hp, 'old saves keep their stats');
const ns = { ...R.emptySave(), hero: H }; const back = R.validate(JSON.parse(JSON.stringify(ns))); assert.deepEqual(back.hero.tal, H.tal); assert.equal(R.stats(back.hero).dmg, S.dmg);
const mem = new Map(), st = { getItem: k => mem.get(k) || null, setItem: (k, x) => mem.set(k, x) }; R.store(st, ns); assert.deepEqual(R.load(st).hero.tal, H.tal);
// ---------- kill switch: a second instance with ?talents=0
globalThis.location = { search: '?talents=0' }; const OFF = await import('./talents.mjs?off'); delete globalThis.location;
assert.equal(OFF.ON, false); assert.equal(OFF.blocked(H, 'w_hide'), 'off'); assert.equal(OFF.mods(H).meleePct, 0); const so = { ...base }; assert.deepEqual(OFF.applyStats(so, H), so);
// ---------- wiring
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8'), game = read('./game.js'), ui = read('./ui.js'), town = read('./vale-town.js'), core = read('./rpg-core.mjs'), tui = read('./talents-ui.js');
assert.ok(core.includes('TAL.applyStats(') && core.includes('TAL.cleanTalents(h.tal, H.lvl)'), 'rpg-core applies + cleans talents');
assert.ok(game.includes('AB.setMods(TAL.abilityMods(') && game.includes("id === 'warcry'") && game.includes('AB.cryMul(G.cryT)'), 'game.js War Cry + ability mods');
assert.ok(ui.includes("TAL.ON ? [['tal'") && ui.includes('talentPanel('), 'menu tab');
assert.ok(town.includes("N.vendor === 'smith' && TAL.ON") && town.includes('TAL.respec('), 'the smith retrains');
assert.ok(/min-height:44px/.test(tui) && /min-height:52px/.test(tui), 'touch targets >= 44 px');
assert.ok(!/fetch\(|localStorage/.test(read('./talents.mjs')), 'pure: no network, no storage');
console.log('talents ok: points, tiers, stats, ability hooks, respec, migration, kill switch, wiring');
