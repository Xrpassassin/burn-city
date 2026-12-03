// Ledger of Deeds counters in the Undercroft RPG save (node client/undercroft/deeds.test.mjs)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from './deeds.mjs';
import * as R from './rpg-core.mjs';
import * as AQ from './ashwick-quests.mjs';
import * as MQ from './vale-quests.mjs';
import { POIS } from './dawnmere-gen.mjs';

// contract + landmark lists match the real game data
assert.deepEqual([...D.CONTRACTS].sort(), [...Object.keys(R.QUESTS), ...Object.keys(AQ.QUESTS), ...Object.keys(MQ.QUESTS)].sort());
for (const id of D.LANDMARKS) assert.ok(POIS.some(p => p.id === id), 'landmark ' + id);
assert.ok(!D.LANDMARKS.includes('mouth'), 'the gate spawn never counts as a visit');
// reset boundaries: 00:00 UTC daily, Monday 00:00 UTC weekly (ISO week)
assert.equal(D.dayKey(new Date(Date.UTC(2026, 11, 2, 23, 59, 59))), '2026-12-02'); assert.equal(D.dayKey(new Date(Date.UTC(2026, 11, 3, 0, 0, 0))), '2026-12-03');
assert.equal(D.weekKey(new Date(Date.UTC(2026, 11, 6, 23, 59, 59))), D.weekKey(new Date(Date.UTC(2026, 11, 1, 0, 0, 0))), 'Tue..Sun same week');
assert.notEqual(D.weekKey(new Date(Date.UTC(2026, 11, 7, 0, 0, 0))), D.weekKey(new Date(Date.UTC(2026, 11, 6, 23, 59, 59))), 'Monday 00:00 UTC rolls');
assert.equal(D.weekKey(new Date(Date.UTC(2027, 0, 1))), '2026-W53'); assert.equal(D.weekKey(new Date(Date.UTC(2026, 0, 1))), '2026-W01');

const mem = new Map(), st = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)) };
// older saves (no deeds block) load fine and have none
mem.set(R.SAVE_KEY, JSON.stringify({ v: 1, hero: null })); assert.equal(R.load(st).deeds, undefined);
const s = R.load(st); assert.equal(D.tally(s, 'undead'), false, 'no hero, no deeds');
s.hero = R.newHero({ name: 'Ash', race: 'human', cls: 'sentinel', sign: 'bulwark' }); s.hero.created = 1234;
const t = new Date(Date.UTC(2026, 11, 2, 18)), t2 = new Date(Date.UTC(2026, 11, 3, 0, 0, 1)), t8 = new Date(Date.UTC(2026, 11, 7, 0, 0, 1));
for (let i = 0; i < 5; i++) D.tally(s, D.killMetric(1), 1, t);
D.tally(s, D.killMetric(0), 1, t); D.tally(s, 'camp', 1, t); D.tally(s, 'rest', 1, t);
assert.equal(D.tally(s, 'bogus', 1, t), false); assert.equal(D.tally(s, 'visit', 1, t), false, 'visits go through visit()');
assert.ok(D.visit(s, 'ashwick', t)); assert.ok(!D.visit(s, 'ashwick', t), 'distinct per day'); assert.ok(D.visit(s, 'shrine', t)); assert.ok(!D.visit(s, 'mouth', t));
let p = D.progress(s, t); assert.deepEqual(p.day, { undead: 5, beast: 1, camp: 1, visit: 2, rest: 1, contract: 0, foe: 0 }); assert.deepEqual(p.week, p.day);
// save roundtrip through rpg-core validate
assert.ok(R.store(st, s)); const s2 = R.load(st); assert.deepEqual(D.progress(s2), D.progress(s)); assert.equal(s2.deeds.h, 1234);
// next UTC day: daily resets, weekly keeps; a visit yesterday can be made again today
assert.deepEqual(D.progress(s2, t2).day, { undead: 0, beast: 0, camp: 0, visit: 0, rest: 0, contract: 0, foe: 0 }); assert.equal(D.progress(s2, t2).week.undead, 5);
const s3 = R.load(st); D.tally(s3, 'undead', 1, t2); assert.ok(D.visit(s3, 'ashwick', t2)); p = D.progress(s3, t2); assert.equal(p.day.undead, 1); assert.equal(p.week.undead, 6); assert.equal(p.week.visit, 2, 'weekly visits are distinct');
// next Monday: both reset
D.tally(s3, 'camp', 1, t8); p = D.progress(s3, t8); assert.equal(p.week.camp, 1); assert.equal(p.week.undead, 0); assert.equal(p.day.camp, 1);
// a new hero starts from zero
s3.hero.created = 999; assert.equal(D.progress(s3, t8).day.camp, 0); D.tally(s3, 'rest', 1, t8); assert.equal(D.progress(s3, t8).day.rest, 1); assert.equal(D.progress(s3, t8).day.camp, 0);
// malformed blocks are dropped / clamped
const bad = D.cleanDeeds({ h: 'x', d: 'yesterday', w: '2026-W49', day: { undead: 5 }, week: { undead: -3, camp: 1e9, rest: 'nope', v: { ashwick: 1, evil: 1 } } });
assert.equal(bad.d, ''); assert.deepEqual(bad.day, {}); assert.deepEqual(bad.week, { camp: 9999, v: { ashwick: 1 } });
assert.deepEqual(D.cleanDeeds(null), { h: 0, d: '', w: '', day: {}, week: {} });
mem.set(R.SAVE_KEY, JSON.stringify({ v: 1, hero: null, deeds: 'garbage' })); assert.equal(R.load(st).deeds, undefined);
// turning in a contract counts (rpg-core turnIn, real clock)
const s5 = R.emptySave(); s5.hero = R.newHero({}); assert.equal(D.contractsLeft(s5), D.CONTRACTS.length);
R.acceptQuest(s5, 'tithe'); for (let i = 0; i < 8; i++) R.questEvent(s5, { type: 'kill', undead: 1 }); assert.ok(R.turnIn(s5, 'tithe'));
assert.equal(D.progress(s5).day.contract, 1); assert.equal(D.progress(s5).week.contract, 1); assert.equal(D.contractsLeft(s5), D.CONTRACTS.length - 1);
// Eternal Grind's save is never touched by the deeds
mem.set('egSave', '{"untouched":true}'); const s4 = R.load(st); s4.hero = R.newHero({}); D.tally(s4, 'undead'); R.store(st, s4); assert.equal(mem.get('egSave'), '{"untouched":true}');
// the game wires every metric
const src = ['game.js', 'pale-hart.js', 'rpg-core.mjs'].map(f => readFileSync(new URL('./' + f, import.meta.url), 'utf8')).join('\n');
assert.match(src, /Deeds\.tally\(G\.save, Deeds\.killMetric\(e\.st\.undead, e\.st\.foe\)\)/); assert.match(src, /Deeds\.tally\(G\.save, 'camp'\)/); assert.match(src, /Deeds\.visit\(G\.save, p2\.id\)/);
assert.match(src, /Deeds\.tally\(G\.save, 'contract'\)/); assert.match(src, /tallyDeed\(save, 'contract'\)/); assert.match(src, /tallyDeed\(G\.save, 'rest'\)/);
console.log('rpg deeds ok');
