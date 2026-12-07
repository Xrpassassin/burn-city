// node client/undercroft/ravine-deep.test.mjs: Thornback Deep (the ravine dungeon) rules: layout reachability and the gate
// puzzle, collision, checkpoints / run progression, save migration, the Herald's phases and telegraphed specials, the loot
// tier, the story quest that opens the door, the kill switch and the runtime wiring (no lights, warm compile).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from './ravine-deep.mjs';
import * as R from './rpg-core.mjs';
import * as W from './dawnmere-gen.mjs';
import * as VS from './vale-story.mjs';
import * as LOOT from './loot.mjs';

assert.equal(D.ON, true);
// ---------- space: parked off the vale's map, the door on walkable dry ravine floor
assert.ok(D.ORIGIN.x - 40 > W.HALF + 400 && D.ORIGIN.z - 8 > W.HALF + 400, 'the dungeon box is far outside the 2 km vale');
for (const p of [D.ENTRANCE, D.ENTRANCE.out]) { assert.ok(W.walkable(p.x, p.z), 'door spot walkable'); assert.ok(W.heightAt(p.x, p.z) > W.WATER + .3, 'door spot dry'); assert.ok(!D.inBox(p.x, p.z)); }
assert.ok(W.ravineDist(D.ENTRANCE.x, D.ENTRANCE.z) < 12, 'the door is in Thornback Ravine');
assert.ok(Math.hypot(D.ENTRANCE.x - VS.PLACES.deepGate.x, D.ENTRANCE.z - VS.PLACES.deepGate.z) < 1, 'the quest visit spot is the door');
// ---------- layout: flood fill on a 0.5 m grid
const reach = (st, from = D.SPOTS.spawn) => { const seen = new Set(), q = [[Math.round(from.x * 2), Math.round(from.z * 2)]], k = (a, b) => a + ',' + b; seen.add(k(...q[0]));
  while (q.length) { const [a, b] = q.pop(); for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = a + da, z = b + db; if (seen.has(k(x, z)) || !D.walkL(x / 2, z / 2, st)) continue; seen.add(k(x, z)); q.push([x, z]); } }
  return (x, z) => seen.has(k(Math.round(x * 2), Math.round(z * 2))); };
const open = reach({ lever: 1 }), shut = reach({ lever: 0 });
for (const R2 of D.ROOMS) assert.ok(open((R2.x0 + R2.x1) / 2, (R2.z0 + R2.z1) / 2), R2.id + ' reachable with the lever pulled');
assert.ok(shut(D.SPOTS.lever.x + 1.2, D.SPOTS.lever.z), 'the lever crypt is reachable before the gate'); assert.ok(shut(D.SPOTS.cp1.at.x, D.SPOTS.cp1.at.z));
assert.ok(!shut(0, 60) && !shut(0, 95), 'the Briar Gate blocks the gallery and the altar until the lever is pulled');
const fight = reach({ lever: 1, fight: true }, D.SPOTS.boss); assert.ok(!fight(0, 60) && !fight(0, 3), 'the arena gate seals the fight'); assert.ok(fight(D.SPOTS.chest.x, D.SPOTS.chest.z - 1.5));
for (const [n, s] of [['spawn', D.SPOTS.spawn], ['cp1', D.SPOTS.cp1.at], ['cp2', D.SPOTS.cp2.at], ['boss', D.SPOTS.boss], ['exit', D.SPOTS.exit]]) assert.ok(D.walkL(s.x, s.z, { lever: 1 }), n + ' walkable');
for (const id of ['lever', 'cp1', 'cp2', 'chest', 'up', 'exit']) { const s = D.SPOTS[id]; let ok = false; for (let a = 0; a < 6.28 && !ok; a += .2) for (let r = .4; r < s.r - .3 && !ok; r += .2) ok = open(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r); assert.ok(ok, id + ' can be used from a walkable spot'); }
assert.ok(D.SPOTS.cp1.z < D.GATES.briar.z0 && D.SPOTS.cp2.z > D.GATES.briar.z1, 'checkpoint 1 before the gate, 2 after it');
for (const P of D.PACKS) for (const [k, x, z] of P.foes) { assert.ok(D.ROSTER[k] && R.ENEMY[k], k + ' known'); assert.ok(D.walkL(x, z, { lever: 1 }), `${P.id} ${k} stands on the floor`); }
assert.ok(D.SPOTS.arenaIn > D.GATES.arena.z1 + 1, 'the Herald wakes only once you are past the arena gate');
// collision: random walks never end inside a wall, pillar or shut gate
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const st of [{ lever: 0 }, { lever: 1 }, { lever: 1, fight: true }]) { let [x, z] = D.toWorld(0, 4), bad = 0; if (st.fight) [x, z] = D.toWorld(0, 95);
  for (let i = 0; i < 6000; i++) { const a = rnd() * 6.28, s = rnd() * .45, [nx, nz] = D.collide(x + Math.sin(a) * s, z + Math.cos(a) * s, .4, x, z, st); x = nx; z = nz; if (!D.walkable(x, z, st)) bad++; }
  assert.equal(bad, 0, 'collide keeps the hero on the floor ' + JSON.stringify(st)); }
assert.ok(D.inBox(...D.toWorld(0, 50)) && !D.inBox(0, 0));
// ---------- progression rules
const save = R.emptySave(); assert.equal(D.canEnter(save), false, 'the door is sealed before the quest'); assert.equal(D.canEnter(save, false), true, 'story off: the door is open');
const s = D.cleanDeep(null); assert.deepEqual(s, { cp: 0, lever: 0, runs: 0 });
assert.deepEqual(D.packsFor(0).map(p => p.id), ['hall', 'crypt', 'gallery', 'altar']); assert.deepEqual(D.packsFor(1).map(p => p.id), ['gallery', 'altar']); assert.deepEqual(D.packsFor(2).map(p => p.id), ['altar']);
assert.equal(D.entrySpot(0), D.SPOTS.spawn); assert.equal(D.entrySpot(2), D.SPOTS.cp2.at);
assert.ok(D.kindle(s, 1)); assert.ok(!D.kindle(s, 1)); assert.ok(D.kindle(s, 2)); assert.ok(!D.kindle(s, 1), 'checkpoints only move forward'); assert.equal(s.cp, 2);
assert.ok(D.pullLever(s)); assert.ok(!D.pullLever(s)); assert.equal(D.gateClosed('briar', s), false);
assert.equal(D.cleared(s, 1234), 1); assert.deepEqual(s, { cp: 0, lever: 0, runs: 1, first: 1234 }, 'a clear resets the run'); D.cleared(s, 9999); assert.equal(s.first, 1234); assert.equal(s.runs, 2);
assert.deepEqual(D.cleanDeep({ cp: 9, lever: 'y', runs: -4, first: 'x', junk: 1 }), { cp: 2, lever: 1, runs: 0 });
// save migration: old saves have no deep block; a deep block round-trips through rpg-core validate / store / load
assert.equal(R.validate(JSON.parse(JSON.stringify(R.emptySave()))).deep, undefined, 'old saves stay as they were');
const sv = { ...R.emptySave(), deep: { cp: 1, lever: 1, runs: 3, first: 77 } }, mem = new Map(), stor = { getItem: k => mem.get(k) || null, setItem: (k, x) => mem.set(k, x) };
R.store(stor, sv); assert.deepEqual(R.load(stor).deep, { cp: 1, lever: 1, runs: 3, first: 77 }); assert.deepEqual(R.validate({ deep: 'junk' }).deep, undefined);
// ---------- the Herald: phases and specials
assert.equal(D.phaseOf(1), 1); assert.equal(D.phaseOf(.67), 1); assert.equal(D.phaseOf(.66), 2); assert.equal(D.phaseOf(.34), 2); assert.equal(D.phaseOf(.33), 3); assert.equal(D.phaseOf(0), 3);
assert.equal(D.nextSpecial(2, D.phaseTimers(2)), 'summon', 'phase 2 opens with a summon'); assert.equal(D.nextSpecial(2, D.phaseTimers(2), { adds: 2 }), null, 'no summons past the cap');
const sim = phase => { const T = D.phaseTimers(phase), n = {}; let cd = 0; for (let t = 0; t < 120; t += .1) { D.tickTimers(T, .1); cd -= .1; const k = cd <= 0 ? D.nextSpecial(phase, T, { adds: 0, d: 4 }) : null; if (k) { n[k] = (n[k] || 0) + 1; T[k] = D.resetTimer(phase, k); cd = 2; } } return n; };
const p1 = sim(1), p2 = sim(2), p3 = sim(3);
assert.deepEqual(Object.keys(p1), ['line'], 'phase 1: Thorn Line only'); assert.ok(p1.line >= 11 && p1.line <= 15);
assert.ok(p2.snare >= 8 && p2.summon >= 4 && !p2.nova, 'phase 2 adds Briar Snare + summons'); assert.ok(p3.nova >= 10 && p3.snare >= 12, 'phase 3: Thorn Nova');
assert.equal(D.nextSpecial(1, { line: 0 }, { d: 30 }), null, 'no Thorn Line from across the room');
assert.ok(D.ENRAGE.dmg > 1 && D.ENRAGE.spd > 1);
for (const k of ['line', 'snare', 'nova']) assert.ok(D.SPECIAL[k].wind >= 1.1, k + ' gives at least 1.1 s to react (dodge roll i-frames ~0.35 s)');
assert.ok(D.inLine(0, 6, 0, 0, 0, 13, 2.6) && !D.inLine(2, 6, 0, 0, 0, 13, 2.6) && !D.inLine(0, -3, 0, 0, 0, 13, 2.6) && D.inLine(6, 0, 0, 0, Math.PI / 2, 13, 2.6));
assert.ok(D.inRing(1, 1, 0, 0, 2) && !D.inRing(3, 0, 0, 0, 2)); assert.equal(D.snareSpots(0, 0, 0, 0).length, 3);
// ---------- foes and loot tier
for (const k of D.KINDS) { assert.ok(R.ENEMY[k], k + ' stats'); assert.ok(R.DROPS[k], k + ' drops'); for (const [, id] of R.DROPS[k]) assert.ok(R.ITEMS[id], `${k} drops ${id}`); assert.ok(D.ATK[k] && D.ATK[k].length, k + ' attacks'); }
assert.ok(R.ENEMY.herald.hp > R.ENEMY.chief.hp * 3 && R.ENEMY.herald.hp < R.ENEMY.thornmother.hp, 'boss sits between Grimjaw and the Thornmother');
const hd = R.rollDrops('herald', () => 0); assert.ok(hd.some(([id]) => id === 'heralds_thorn') && hd.length > 2, 'the Herald always drops her unique, and more than two items');
assert.equal(R.ITEMS.heralds_thorn.r, 4); assert.equal(R.ITEMS.briarsteel_plate.r, 4, 'deep-only pieces never enter surface loot pools');
const hero = R.newHero({ name: 'D', race: 'human', cls: 'sentinel', sign: 'bulwark' }); assert.equal(D.lvlFor('zealot', 1), 7); assert.equal(D.lvlFor('herald', 30), 14);
// the deep tier rolls better than a surface camp
let r0 = 0, r3 = 0; seed = 11; for (let i = 0; i < 4000; i++) { r0 += LOOT.rollTier(rnd, 0, 0); r3 += LOOT.rollTier(rnd, D.DEEP_RING, D.BONUS.warden); } assert.ok(r3 > r0 * 1.4, 'deeper ring + bonus: better tiers');
seed = 5; const L = D.chestLoot(rnd); assert.ok(L.gold >= D.CHEST.gold[0] && L.gold <= D.CHEST.gold[1]); assert.equal(L.items.length, D.CHEST.sure.length + D.CHEST.pick); R.rollItems(L.items, { ring: D.DEEP_RING, bonus: D.CHEST.bonus, r: rnd }); for (const [id, q, inst] of L.items) { assert.ok(R.ITEMS[id]); if (inst) assert.ok(inst.x >= (R.ITEMS[id].r || 0)); }
void hero;
// ---------- the story quest opens the door (Captain Isolde Varn, "Below the Thorn")
const qs = R.emptySave(); qs.hero = R.newHero({ name: 'Q', race: 'human', cls: 'sentinel', sign: 'bulwark' }); qs.hero.lvl = 8;
assert.ok(VS.topics(qs, 'isolde').some(t => t.id === 'deep'), 'Isolde offers it');
let r = VS.pick(qs, 'isolde', 'deep', 'accept'); assert.ok(r.started); assert.ok(D.canEnter(qs), 'taking the quest opens the door');
assert.equal(VS.onMove(qs, D.ENTRANCE.x + 2, D.ENTRANCE.z).length, 1, 'finding the door completes the first step');
assert.ok(VS.markers(qs).some(m => m.q === 'deep' && Math.hypot(m.x - D.ENTRANCE.x, m.z - D.ENTRANCE.z) < 1), 'the map marker points at the door');
VS.onKill(qs, 'zealot', () => 0); assert.equal(VS.stateOf(qs, 'deep').s, 'active');
VS.onKill(qs, 'herald', () => .99); assert.equal(VS.stateOf(qs, 'deep').s, 'ready'); assert.equal(R.countItem(qs.hero, 'thorn_sigil'), 1, 'the Herald drops her sigil');
const g0 = qs.hero.gold; r = VS.pick(qs, 'isolde', 'deep', 'ch:gold'); assert.ok(r.done); assert.equal(qs.hero.gold, g0 + 40 + 180); assert.equal(r.xp, 450); assert.equal(R.countItem(qs.hero, 'thorn_sigil'), 0);
assert.ok(D.canEnter(qs), 'the Deep stays open for more runs');
// ---------- kill switch: ?dungeon=0 (second instances)
globalThis.location = { search: '?dungeon=0' }; const OFF = await import('./ravine-deep.mjs?off'); delete globalThis.location;
assert.equal(OFF.ON, false); assert.equal(OFF.canEnter(qs), false); assert.equal(VS.QUESTS.deep.needs, 'dungeon'); assert.ok(/needs !== 'dungeon' \|\| DEEP_ON/.test(fs.readFileSync(new URL('./vale-story.mjs', import.meta.url), 'utf8')), 'no quest without the dungeon');
// ---------- runtime wiring
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8'), rt = read('./ravine-deep.js'), game = read('./game.js'), hero2 = read('./hero.js');
assert.ok(!/new THREE\.\w*Light\(/.test(rt), 'no lights added (the hero\'s fill light is the lantern)');
assert.ok(rt.includes('G.compileFor(S.group') && /visible = true[\s\S]{0,200}compileFor/.test(rt), 'warm-compiles the dungeon with everything visible');
assert.ok(rt.includes('V2.heightAt = (x, z) => D.inBox(x, z)') && rt.includes('V2.heightAt = baseH'), 'height/walk/collide wrapped and restored');
assert.ok(game.includes("if (DEEP.ON && DW.VALE2 && G.mm && !G.deep)") && game.includes("G.deep.use(it)") && game.includes('G.deep.onKill(e)') && game.includes('G.deep.respawn()') && game.includes('G.deep.anchor') && game.includes('G.deep.outSpot'), 'game.js hooks');
for (const k of ['zealot', 'warden', 'herald']) for (const a of D.ATK[k]) assert.ok(hero2.includes(`'${a.clip}'`) || hero2.includes(`${a.clip}:`), `${k} clip ${a.clip} maps to the folk rig`);
assert.ok(!/localStorage|fetch\(/.test(read('./ravine-deep.mjs')), 'pure module');
console.log('ravine-deep ok: layout + gate puzzle, collision, checkpoints, runs, migration, boss phases/specials, loot tier, story quest, kill switch, wiring', JSON.stringify({ p1, p2, p3 }));
