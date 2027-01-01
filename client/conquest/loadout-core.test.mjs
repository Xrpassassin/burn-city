// node client/conquest/loadout-core.test.mjs — weapon loadouts: 4 slots with trade-offs, renown unlocks, small per-class
// upgrade trees (exclusive tiers, capstone), clean() of bad saves, applyLoadout folding into gunplay + weapon stats.
import assert from 'node:assert/strict';
import * as L from './loadout-core.mjs';
import * as K from './conquest-core.mjs';
import { GUNPLAY, SIGHTS } from './gunplay-core.mjs';
assert.deepEqual(L.SLOTS, ['optic', 'muzzle', 'grip', 'mag']);
for (const s of L.SLOTS) { const o = Object.values(L.ATTACHMENTS[s]); assert.ok(o.length >= 3 && o.length <= 4, s + ': a few options'); assert.ok(o.some(a => a.unlock === 0), s + ': a free default'); }
assert.deepEqual(Object.keys(L.ATTACHMENTS.optic), Object.keys(SIGHTS), 'optic options = the gunplay optics');
// every non-default attachment trades something: at least one stat gets better and one worse (or a noted perk)
for (const s of ['muzzle', 'grip', 'mag']) for (const [id, a] of Object.entries(L.ATTACHMENTS[s])) if (Object.keys(a.m).length) assert.ok(Object.keys(a.m).length >= 2 || a.m.loud, `${s}/${id} has a trade-off`);
// trees: 5 nodes per class, two exclusive tiers + capstone, costs rise
for (const c of K.CLASS_IDS) { const T = L.TREES[c]; assert.deepEqual(Object.keys(T), L.TREE_IDS); assert.ok(T.a1.cost < T.b1.cost && T.b1.cost < T.cap.cost); }
const lo = { tree: [] };
assert.ok(!L.canBuy('trooper', lo, 'b1', 999), 'tier b needs tier a'); assert.ok(!L.canBuy('trooper', lo, 'cap', 999));
assert.ok(!L.canBuy('trooper', lo, 'a1', 10), 'needs the XP'); assert.ok(L.canBuy('trooper', lo, 'a1', 40));
lo.tree.push('a1'); assert.ok(!L.canBuy('trooper', lo, 'a2', 999), 'tier a is one pick'); assert.ok(L.canBuy('trooper', lo, 'b2', 90));
lo.tree.push('b2'); assert.ok(!L.canBuy('trooper', lo, 'b1', 999)); assert.ok(L.canBuy('trooper', lo, 'cap', 160)); assert.equal(L.treeSpent('trooper', lo), 130);
// clean(): defaults per class, locked/foreign/invalid entries dropped, tree order/exclusivity enforced
assert.deepEqual(L.clean('sniper'), { optic: 'scope', muzzle: 'none', grip: 'none', mag: 'std', tree: [] });
assert.equal(L.clean('trooper', { optic: 'acog' }, 0).optic, 'dot', 'ACOG is locked at 0 renown');
assert.equal(L.clean('trooper', { optic: 'acog' }, 60).optic, 'acog');
assert.equal(L.clean('engineer', { optic: 'scope' }, 999).optic, 'iron', 'no scope on a shotgun');
assert.equal(L.clean('heavy', { optic: 'scope' }, 999).optic, 'iron', 'scope only on long guns');
assert.equal(L.clean('trooper', { muzzle: 'laser' }, 999).muzzle, 'none');
assert.deepEqual(L.clean('trooper', { tree: ['a1', 'a2', 'cap', 'b1', 'zz'] }, 0).tree, ['a1', 'b1', 'cap']);
assert.deepEqual(L.clean('trooper', { tree: ['b1', 'cap'] }, 0).tree, [], 'no tier b without tier a');
// applyLoadout: base tables untouched, modifiers fold in
const base = K.CLASSES.trooper, def = L.applyLoadout('trooper', base, L.clean('trooper'));
assert.equal(def.w.mag, base.mag); assert.equal(def.g.climb, GUNPLAY.trooper.climb); assert.equal(def.g.sight, 'dot');
const ext = L.applyLoadout('trooper', base, L.clean('trooper', { mag: 'ext', muzzle: 'comp', grip: 'vert' }, 999));
assert.equal(ext.w.mag, 45); assert.ok(ext.w.reload > base.reload, 'extended mags reload slower');
assert.ok(Math.abs(ext.g.climb - GUNPLAY.trooper.climb * .75 * 1.08) < 1e-12, 'compensator + vertical grip climb');
assert.ok(ext.g.pat.every((p, i) => Math.abs(p - GUNPLAY.trooper.pat[i] * .7) < 1e-12), 'vertical grip tames side recoil');
assert.ok(ext.g.flashK > 1); assert.equal(GUNPLAY.trooper.climb, .0085, 'frozen base untouched'); assert.equal(K.CLASSES.trooper.mag, 30);
const tr = L.applyLoadout('trooper', base, { ...L.clean('trooper'), tree: ['a1', 'b1', 'cap'] });
assert.ok(tr.w.rate < base.rate && tr.g.fire > GUNPLAY.trooper.fire && tr.w.dmg > base.dmg && tr.g.head > GUNPLAY.trooper.head);
const eng = L.applyLoadout('engineer', K.CLASSES.engineer, { ...L.clean('engineer'), tree: ['a1', 'b1'] }); assert.equal(eng.w.mag, K.CLASSES.engineer.mag + 2);
// the battle uses the loadout weapon: magazine on spawn, damage via playerDamage, speed via stock
const bt = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 3 }), P = K.addUnit(bt, 'p', 'trooper', false);
P.wx = ext.w; K.spawn(bt, P); assert.equal(P.mag, 45); assert.equal(K.weaponOf(P), ext.w);
P.cls = 'heavy'; assert.equal(K.weaponOf(P), K.CLASSES.heavy, 'a stale loadout never applies to another class'); P.cls = 'trooper';
const st2 = L.applyLoadout('trooper', base, L.clean('trooper', { grip: 'stock' }, 999)); P.wx = st2.w; assert.ok(K.speedOf(bt, P) < base.speed);
assert.equal(L.xpFor({ kills: 100, caps: 10, won: true }), 120, 'XP per battle is capped'); assert.equal(L.xpFor({}), 5);
console.log('loadout core tests passed');
