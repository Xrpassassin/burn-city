// node client/undercroft/ashwick-quests.test.mjs
import assert from 'node:assert/strict';
import * as Q from './ashwick-quests.mjs';
import * as R from './rpg-core.mjs';
import { heightAt, WATER } from './dawnmere-gen.mjs';
const hero = () => ({ hero: { race: 'human', gold: 25, inv: [], kills: {} }, world: { discovered: {} }, quests: {}, ruin: {} });

assert.ok(Object.keys(Q.QUESTS).length >= 3, 'at least three Ashwick quests');
for (const p of Q.PETALS) assert.ok(heightAt(p.x, p.z) > WATER, 'petals on dry land');

// bloom: gather, then branch give / keep / sell to Odran
for (const branch of ['give', 'keep', 'sell']) {
  const s = hero();
  assert.ok(Q.topics(s, 'millie').some(t => t.id === 'bloom'));
  Q.pick(s, 'millie', 'bloom', 'accept');
  assert.equal(Q.journal(s)[0].s, 'active');
  assert.equal(Q.markers(s).filter(m => m.q === 'bloom').length, 3);
  for (let i = 0; i < 3; i++) Q.event(s, { type: 'petal', i });
  Q.event(s, { type: 'petal', i: 0 });
  assert.equal(s.ashwick.bloom.n, 3); assert.equal(s.ashwick.bloom.step, 'return');
  const who = branch === 'sell' ? 'odran' : 'millie';
  assert.ok(Q.topics(s, who).some(t => t.id === 'bloom'));
  const r = Q.pick(s, who, 'bloom', branch);
  assert.ok(r.done); assert.equal(s.ashwick.bloom.s, 'done');
  if (branch === 'give') { assert.equal(s.hero.gold, 55); assert.equal(Q.relOf(s, 'millie'), 2); }
  if (branch === 'keep') { assert.equal(R.countItem(s.hero, 'potion_mp'), 2); assert.equal(Q.relOf(s, 'millie'), -1); }
  if (branch === 'sell') { assert.equal(s.hero.gold, 70); assert.equal(Q.relOf(s, 'millie'), -2); assert.ok(Q.questGossip(s).some(g => /furious/.test(g))); }
  assert.equal(Q.topics(s, 'millie').length, 0);
}

// debt: pay needs 40 gold; plead needs fame; side ends at once and angers Harl
{ const s = hero(); Q.pick(s, 'harl', 'debt', 'accept'); const o = Q.open(s, 'brenna', 'debt');
  assert.ok(o.choices.find(c => c.id === 'pay').dis, 'cannot pay with 25 gold'); assert.ok(o.choices.find(c => c.id === 'plead').dis, 'stranger cannot plead');
  s.hero.gold = 100; Q.pick(s, 'brenna', 'debt', 'pay'); assert.equal(s.hero.gold, 60); assert.equal(s.ashwick.debt.step, 'harl');
  assert.deepEqual(Q.markers(s).find(m => m.q === 'debt'), { q: 'debt', npc: 'harl' });
  const r = Q.pick(s, 'harl', 'debt', 'done'); assert.ok(r.done); assert.equal(R.countItem(s.hero, 'potion_hp'), 3); assert.equal(Q.relOf(s, 'harl'), 2); }
{ const s = hero(); s.hero.race = 'ironhide'; Q.pick(s, 'harl', 'debt', 'accept'); assert.ok(!Q.open(s, 'brenna', 'debt').choices.find(c => c.id === 'plead').dis); Q.pick(s, 'brenna', 'debt', 'plead'); Q.pick(s, 'harl', 'debt', 'done'); assert.equal(s.ashwick.debt.c, 'half'); }
{ const s = hero(); Q.pick(s, 'harl', 'debt', 'accept'); Q.pick(s, 'brenna', 'debt', 'side'); assert.equal(s.ashwick.debt.s, 'done'); assert.equal(Q.relOf(s, 'harl'), -3); assert.equal(Q.relNote(s, 'harl'), 'Oh. It\u2019s you. '); }

// watch: scout vs clear, and "already cleared"
{ const s = hero(); Q.pick(s, 'tamsin', 'watch', 'scout'); assert.ok(Q.markers(s).find(m => m.q === 'watch').x != null); assert.equal(Q.open(s, 'tamsin', 'watch').choices[0].id, 'ok');
  s.world.discovered.camp = true; assert.equal(Q.open(s, 'tamsin', 'watch').choices[0].id, 'report'); Q.pick(s, 'tamsin', 'watch', 'report'); assert.equal(s.ashwick.watch.c, 'scout'); }
{ const s = hero(); Q.pick(s, 'tamsin', 'watch', 'clear'); s.world.campCleared = true; Q.pick(s, 'tamsin', 'watch', 'steel'); assert.equal(R.countItem(s.hero, 'steel_sabre'), 1); }
{ const s = hero(); s.world.campCleared = true; assert.equal(Q.open(s, 'tamsin', 'watch').choices[0].id, 'already'); Q.pick(s, 'tamsin', 'watch', 'already'); assert.equal(s.ashwick.watch.s, 'done'); }

// letter: shrine choice, then honesty matters
{ const s = hero(); Q.pick(s, 'odran', 'letter', 'accept'); assert.ok(Q.topics(s, 'shrine').some(t => t.id === 'letter')); const r = Q.pick(s, 'shrine', 'letter', 'read'); assert.equal(r.lore, 'odran_letter');
  assert.deepEqual(Q.open(s, 'odran', 'letter').choices.map(c => c.id), ['told', 'lied']); Q.pick(s, 'odran', 'letter', 'lied'); assert.equal(Q.relOf(s, 'odran'), -2); }

// save round-trip keeps quest state; fame counts finished quests
{ const s = hero(); Q.pick(s, 'odran', 'letter', 'accept'); Q.pick(s, 'shrine', 'letter', 'sealed'); Q.pick(s, 'odran', 'letter', 'done');
  const v = R.validate(JSON.parse(JSON.stringify({ ...R.emptySave(), ashwick: s.ashwick, ashwickRel: s.ashwickRel })));
  assert.equal(v.ashwick.letter.s, 'done'); assert.equal(v.ashwickRel.odran, 2);
  const c = Q.clean({ ashwick: { letter: { s: 'done', c: 'sealed<script>' }, nope: { s: 'done' } }, ashwickRel: { odran: 99 } }); assert.deepEqual(Object.keys(c.ashwick), ['letter']); assert.equal(c.ashwickRel.odran, 5); assert.equal(c.ashwick.letter.c, 'sealedscript'); }
console.log('ashwick-quests ok');
