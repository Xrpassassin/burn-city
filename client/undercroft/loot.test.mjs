// Loot depth (loot.mjs + rpg-core hooks + vendor stock): tiers, affix rolls on instances, effective stats, save migration,
// prices, named-rare uniques, the ?loot2=0 kill switch.  node client/undercroft/loot.test.mjs
import assert from 'node:assert/strict';
import * as L from './loot.mjs';
import * as R from './rpg-core.mjs';
import * as VL from './vale-life.mjs';
import * as MM from './vale-mmo.mjs';
import { smithStock, MARKET_STOCK, dayOf } from './loot-ui.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
assert.equal(L.ON, true); assert.equal(L.TIERS.length, 5);
for (let i = 0; i < 5; i++) assert.equal(L.TIERS[i].c, R.RARITY[i].c, 'tier colours match the inventory rarity colours');

// ---------- rolls
const sword = R.ITEMS.iron_sword, bow = R.ITEMS.hunting_bow, plate = R.ITEMS.iron_plate, shield = R.ITEMS.heater_shield;
assert.equal(L.roll(R.ITEMS.potion_hp, 3), null, 'non-gear never rolls'); assert.equal(L.roll(R.ITEMS.gnarl_fang, 3), null, 'uniques never roll');
assert.deepEqual(L.roll(sword, 0, rnd(1)), { x: 0, a: [] }); assert.equal(L.roll(R.ITEMS.steel_sabre, 0, rnd(1)).x, 1, 'the base rarity is the floor');
const r = rnd(42); let n = 0;
for (let t = 0; t <= 4; t++) for (const D of [sword, bow, plate, shield, R.ITEMS.quarry_maul, R.ITEMS.lumenweave_robe]) for (let k = 0; k < 40; k++) {
  const inst = L.roll(D, t, r); assert.equal(inst.a.length, L.TIERS[Math.max(t, D.r)].aff, `${D.n} t${t} affix count`);
  assert.ok(inst.a.filter(([id]) => L.AFFIXES[id].pre).length <= 1, 'at most one prefix');
  assert.equal(new Set(inst.a.map(([id]) => L.AFFIXES[id].stat)).size, inst.a.length, 'no stat twice');
  for (const [id, v] of inst.a) { const A = L.AFFIXES[id]; assert.ok(A.slot === D.t || (A.slot === 'any' && A.notOn !== D.t), `${id} fits ${D.t}`); assert.ok(v > 0 && v <= L.maxOf(A), `${id} ${v} in range`); if (D.kind === 'bow') assert.ok(!A.melee, 'no melee affix on a bow'); }
  assert.deepEqual(L.cleanInst(inst, D), inst.a.length ? inst : { x: inst.x }, 'a fresh roll survives validation'); n++;
}
assert.ok(n > 1000);
const t0 = [0, 0, 0, 0]; const rr = rnd(7); for (let i = 0; i < 4000; i++) t0[L.rollTier(rr)]++; assert.ok(t0[0] > t0[1] && t0[1] > t0[2] && t0[2] > t0[3] && t0[3] > 0, 'tiers get rarer ' + t0);
const elite = [0, 0, 0, 0]; const re = rnd(7); for (let i = 0; i < 4000; i++) elite[L.rollTier(re, 2, .3)]++; assert.ok(elite[3] > t0[3] * 3, 'dangerous rings and elites roll better');

// ---------- effective definitions
const inst = { x: 3, a: [['heavy', 12], ['embers', 10], ['bear', 9]] }, D = L.apply(sword, inst);
assert.equal(D.n, 'Heavy Iron Sword of Embers'); assert.equal(D.base, 'Iron Sword'); assert.equal(D.dmg, Math.round(9 * 1.12)); assert.equal(D.spell, .1); assert.equal(D.hp, 9); assert.equal(D.x, 3);
assert.equal(D.val, Math.round(20 * L.TIERS[3].mul)); assert.equal(D.aff.length, 3); assert.equal(sword.n, 'Iron Sword', 'the base table is never mutated'); assert.equal(sword.dmg, 9);
assert.equal(L.apply(sword, null), sword, 'plain items are the table entry itself'); assert.equal(L.apply(sword, { x: 0, a: [] }), sword);
assert.equal(L.apply(R.ITEMS.gnarl_fang, null).x, 4, 'uniques are legendary');
const sh = L.apply(shield, { x: 2, a: [['warded', 3], ['braced', 15]] }); assert.equal(sh.n, 'Warded Iron Heater Shield'); assert.equal(sh.blk, .2); assert.equal(sh.ar, Math.round(8 * 1.15));

// ---------- validation / migration of saved entries
assert.deepEqual(L.cleanInst({ x: 9, a: [['heavy', 999], ['heavy', 3], ['bogus', 2], ['warded', 2], ['bear', -1], ['keen', 'x'], ['swift', 6], ['embers', 8], ['bear', 5], ['owl', 4]] }, sword), { x: 4, a: [['heavy', L.maxOf(L.AFFIXES.heavy)], ['embers', 8], ['bear', 5]] }, 'junk dropped, values clamped, one prefix, max 3');
assert.deepEqual(L.cleanInst({ x: 2, a: [['heavy', 5]] }, R.ITEMS.potion_hp), {}, 'non-gear keeps nothing');
assert.deepEqual(L.cleanInst({ a: [['long', .2]] }, bow), {}, 'melee affixes do not survive on a bow');

// ---------- rpg-core hooks
const save = R.validate({}); save.hero = R.newHero({ name: 'L', race: 'human', cls: 'warrior', sign: 'warrior' }); const H = save.hero;
const base = R.stats(H); const it = R.addItem(H, 'iron_sword', 1, { x: 3, a: [['keen', 5], ['bear', 10], ['embers', 8]] }); R.equip(H, it.u);
const plain = R.addItem(H, 'iron_sword', 1); assert.equal(plain.x, undefined, 'plain items stay plain');
const st = R.stats(H); assert.equal(R.equipped(H, 'weapon').n, 'Keen Iron Sword of the Bear'); assert.ok(st.hp > base.hp, 'bear adds health from the weapon');
R.equip(H, plain.u); const st2 = R.stats(H); assert.ok(st.crit > st2.crit && st.fire > st2.fire && st.dmg === st2.dmg, 'affixed weapon crits more and boosts Firebolt');
const hv = R.addItem(H, 'iron_sword', 1, { x: 1, a: [['heavy', 12]] }); R.equip(H, hv.u); assert.ok(R.stats(H).dmg > st2.dmg, 'heavy hits harder'); R.takeByU(H, hv.u); R.equip(H, it.u);
const arm = R.addItem(H, 'leather_cuirass', 1, { x: 1, a: [['drover', 8]] }); R.equip(H, arm.u); assert.equal(R.stats(H).st, st.st + 8, 'stamina affix on armor');
assert.equal(R.stats(H).wst, st.wst, 'stamina affixes never change a weapon\u2019s attack cost');
const back = R.validate(JSON.parse(JSON.stringify(save))); assert.deepEqual(back.hero.inv.find(i => i.u === it.u), it, 'instances round-trip through the save'); assert.equal(R.equipped(back.hero, 'weapon').n, 'Keen Iron Sword of the Bear');
const old = R.validate(JSON.parse(JSON.stringify({ ...save, hero: { ...save.hero, inv: save.hero.inv.map(({ id, u, q }) => ({ id, u, q })) } }))); assert.equal(R.equipped(old.hero, 'weapon').n, 'Iron Sword', 'a save from before loot depth loads with plain gear');
const junk = R.validate(JSON.parse(JSON.stringify({ ...save, hero: { ...save.hero, inv: [{ id: 'iron_sword', u: 'zz', q: 1, x: 'nope', a: 'bad' }, { id: 'potion_hp', u: 'p1', q: 2, x: 4, a: [['bear', 3]] }] } }))); assert.deepEqual(junk.hero.inv, [{ id: 'iron_sword', u: 'zz', q: 1 }, { id: 'potion_hp', u: 'p1', q: 2 }]);
assert.ok(R.takeByU(H, plain.u)); assert.equal(H.inv.some(i => i.u === plain.u), false); assert.equal(R.takeByU(H, 'nope'), null);
const items = [['iron_axe', 1], ['potion_hp', 1], ['arrows', 8]]; R.rollItems(items, { r: seq(.99, .1, .5, .3, .7) }); assert.ok(items[0][2] && items[0][2].x === 3, 'gear in a drop rolls a tier'); assert.equal(items[1][2], undefined); assert.equal(items[2][2], undefined);
assert.equal(VL.rarityOf(items, R.ITEMS), 3, 'the drop glow follows the rolled tier'); assert.equal(VL.rarityOf([['iron_axe', 1]], R.ITEMS), 0);
assert.equal(R.itemName('iron_axe', items[0][2]), L.apply(R.ITEMS.iron_axe, items[0][2]).n);

// ---------- prices
const fine = L.apply(sword, { x: 2, a: [['heavy', 10], ['bear', 6]] });
assert.ok(L.buyPrice(fine) > L.buyPrice(sword) && L.sellPrice(fine) > L.sellPrice(sword), 'better tiers cost and fetch more');
assert.ok(L.sellPrice(sword) < L.buyPrice(sword), 'no buy-low-sell-high loop at a single vendor'); for (const m of [.8, 1, 1.2]) assert.ok(L.sellPrice(fine, m) < L.buyPrice(fine, m));
assert.ok(L.buyPrice(sword, .8) < L.buyPrice(sword, 1.2) && L.sellPrice(sword, .8) >= L.sellPrice(sword, 1.2), 'regard helps both ways');
assert.equal(L.sellPrice(R.ITEMS.torn_writ), 0, 'quest items cannot be sold'); assert.equal(L.sellPrice(R.ITEMS.heartstone), 0);

// ---------- vendor stock
const day = dayOf(Date.UTC(2026, 11, 5)); const s1 = smithStock(R.ITEMS, day, 3), s2 = smithStock(R.ITEMS, day, 3), s3 = smithStock(R.ITEMS, day + 1, 3);
assert.deepEqual(s1, s2, 'a day\u2019s stock is stable'); assert.notDeepEqual(s1, s3, 'a new day brings new stock'); assert.equal(s1.length, 7);
assert.ok(s1.slice(0, 2).every(o => (o.inst.x || 0) === (R.ITEMS[o.id].r || 0)), 'the first two pieces are plain');
for (let d0 = 0; d0 < 60; d0++) for (const o of smithStock(R.ITEMS, day + d0, 9)) { assert.ok(L.GEAR.includes(R.ITEMS[o.id].t)); assert.ok((R.ITEMS[o.id].r || 0) <= 2 && (o.inst.x || 0) <= 3, 'the smith never sells uniques or legendaries'); }
for (const [id, q] of MARKET_STOCK) assert.ok(R.ITEMS[id] && q >= 1 && !L.GEAR.includes(R.ITEMS[id].t));

// ---------- named rares
for (const [id, D] of Object.entries(MM.RARES)) { const S = MM.SITES.find(s => s.rare === id); assert.ok(S, id + ' has a site'); assert.equal(S.kinds.length, 1); assert.ok(R.ENEMY[S.kinds[0]]);
  assert.equal(R.ITEMS[D.drop].r, 4, id + ' drops a legendary unique'); assert.ok(D.p > 0 && D.p < 1 && D.lvl[0] <= D.lvl[1] && S.respawn >= 600); }
assert.ok(!VL.poolFrom(R.ITEMS).flat().some(id => R.ITEMS[id].r >= 4), 'uniques never show up in random loot');
assert.equal(MM.rareReady(() => .1, 'gnarl'), true); assert.equal(MM.rareReady(() => .9, 'gnarl'), false);

// ---------- kill switch ?loot2=0
globalThis.location = { search: '?loot2=0' }; const OFF = await import('./loot.mjs?killswitch'); delete globalThis.location;
assert.equal(OFF.ON, false); assert.equal(OFF.roll(sword, 3), null); assert.equal(OFF.apply(sword, inst), sword, 'affixes are ignored (but kept in the save)'); assert.equal(OFF.tierOf(sword, inst), 0);
console.log('loot tests passed');
