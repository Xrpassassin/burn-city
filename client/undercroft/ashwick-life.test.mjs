import assert from 'node:assert/strict';
import { FOLK, scheduleAt, fameOf, fameTier, greeting, gossip, TOWN, INN } from './ashwick-life.mjs';
const by = id => FOLK.find(f => f.id === id);
// schedules
const m = by('millie');
assert.equal(scheduleAt(m, 10).act, 'work');
assert.equal(scheduleAt(m, 19).act, 'inn');
assert.equal(scheduleAt(m, 3).act, 'sleep');
assert.equal(scheduleAt(m, 3).visible, false);
assert.equal(scheduleAt(by('odran'), 23).act, 'inn', 'innkeeper works late');
assert.equal(scheduleAt(by('tamsin'), 1).act, 'inn', 'watch drinks past midnight');
assert.equal(scheduleAt(by('tamsin'), 4).act, 'sleep');
const p1 = scheduleAt(by('tamsin'), 12), p2 = scheduleAt(by('tamsin'), 12.05);
assert.equal(p1.act, 'patrol'); assert.ok(Math.hypot(p1.x - p2.x, p1.z - p2.z) > 0, 'patrol moves');
for (const f of FOLK) for (let h = 0; h < 24; h += .5) { const s = scheduleAt(f, h); assert.ok(Math.hypot(s.x - TOWN.x, s.z - TOWN.z) < 60 || Math.hypot(s.x - INN.x, s.z - INN.z) < 10, f.id + ' stays in Ashwick'); }
// fame
const empty = { hero: { kills: {} }, ruin: {}, world: { discovered: {} }, quests: {} };
assert.equal(fameTier(fameOf(empty)), 'stranger');
const hero = { hero: { kills: { skeleton: 30 } }, ruin: { solved: true, slain: true, boss: true }, world: { discovered: { camp: 1, mirror: 1 }, campCleared: true }, quests: {} };
assert.equal(fameTier(fameOf(hero)), 'hero');
// greetings react to race and fame
const g1 = greeting(m, { race: 'stonefolk', fame: 0, hour: 10 });
assert.match(g1, /stonefolk/i);
assert.doesNotMatch(greeting(m, { race: 'human', fame: 0, hour: 10 }), /stonefolk/i);
assert.notEqual(greeting(m, { fame: 0, hour: 10, day: 1 }), greeting(m, { fame: 99, hour: 10, day: 1 }));
// gossip reflects deeds
const gs = gossip(hero, { day: 2, id: 'harl' });
assert.ok(gs.some(l => /Hollow King/.test(l)));
assert.ok(gs.some(l => /Hollow Ford/.test(l)));
assert.ok(gossip(empty).length >= 1);
assert.ok(!gossip(empty).some(l => /Hollow King is dust/.test(l)));
console.log('ashwick-life ok');
