// Fernhollow story (vale-story.mjs): places are walkable, the Thorn Writ main chain plays through to the end (incl. the
// Thornmother contract it opens in vale-quests.mjs), side-quest choices and their consequences, dialogue regard, tracker,
// quest log, markers, vendor price multiplier, save migration and the ?story=0 kill switch.  node client/undercroft/vale-story.test.mjs
import assert from 'node:assert/strict';
import * as W from './dawnmere-gen.mjs';
import * as MM from './vale-mmo.mjs';
import * as MQ from './vale-quests.mjs';
import * as VS from './vale-story.mjs';
import * as R from './rpg-core.mjs';
import { cleanVale2 } from './vale-save.mjs';

const RD = await import('./ravine-deep.mjs');   // Thornback Deep foes (the 'deep' quest)
assert.equal(VS.ON, true, 'story is on by default');
// ---------- data integrity
for (const [k, P] of Object.entries(VS.PLACES)) assert.ok(MM.onVale(P.x, P.z), `story place ${k} is walkable vale ground`);
for (const id of VS.IDS) {
  const Q = VS.QUESTS[id]; assert.ok(VS.NAMES[Q.giver], `${id} giver has a name`); if (Q.ret) assert.ok(VS.NAMES[Q.ret], `${id} ret has a name`);
  for (const a of Q.after || []) assert.ok(VS.QUESTS[a] || MQ.QUESTS[a], `${id} after ${a} exists`);
  for (const S of Q.steps) { if (S.t === 'talk') assert.ok(VS.NAMES[S.to], `${id} talks to a known npc`); if (S.t === 'visit') assert.ok(VS.PLACES[S.at], `${id} visits a known place`); if (S.item) assert.ok(R.ITEMS[S.item], `${id} step item ${S.item}`);
    if (S.t === 'kill') for (const k of S.of) assert.ok(MM.ROSTER[k] || RD.ROSTER[k] || ['spider'].includes(k), `${id} kills a known kind ${k}`); }
  for (const tk of [Q.take, Q.take2]) if (tk) assert.ok(R.ITEMS[tk[0]], `${id} takes a known item`);
  for (const c of (Q.choices || []).concat(Q.alts || [])) for (const [it] of c.items || []) assert.ok(R.ITEMS[it], `${id} choice item ${it}`);
  for (const [it] of (Q.reward.items || [])) assert.ok(R.ITEMS[it], `${id} reward item ${it}`);
}
for (const id of Object.keys(VS.QITEMS)) assert.equal(R.ITEMS[id].t, 'quest', `${id} is a quest item`);
for (const n of VS.TALKERS) assert.ok(VS.TALK[n], `${n} has a dialogue tree`);
for (const F of VS.FOLK) assert.ok(!MM.NPCS.some(n => n.id === F.id), `${F.id} is new`);

// ---------- helpers
const newSave = () => { const s = R.validate({}); s.hero = R.newHero({ name: 'T', race: 'human', cls: 'warrior', sign: 'warrior' }); s.hero.lvl = 10; s.hero.gold = 100; return s; };
const say = (save, npc, qid, cid, alt) => { const o = VS.open(save, npc, qid, alt); assert.ok(o.choices.some(c => c.id === cid), `${npc}/${qid} offers ${cid} (got ${o.choices.map(c => c.id)})`); return VS.pick(save, npc, qid, cid); };
const kill = (save, k, n) => { const m = []; for (let i = 0; i < n; i++) m.push(...VS.onKill(save, k, () => 0)); return m; };
const goto = (save, at) => VS.onMove(save, VS.PLACES[at].x, VS.PLACES[at].z);

// ---------- the main chain plays through
const s = newSave();
assert.equal(VS.marker(s, 'hale'), '!', 'Hale offers the first chapter');
assert.deepEqual(VS.topics(s, 'hale').map(t => t.id), ['m1']);
let r = say(s, 'hale', 'm1', 'accept'); assert.ok(r.started); assert.deepEqual(VS.tracker(s).map(t => t.id), ['m1'], 'accepted quests are tracked');
assert.equal(VS.marker(s, 'wrenna'), '?', 'Wrenna has a story beat to deliver');
r = say(s, 'wrenna', 'm1', 'tell'); assert.ok(r.step); assert.equal(VS.stateOf(s, 'm1').s, 'ready');
r = say(s, 'hale', 'm1', 'turnin'); assert.ok(r.done); assert.equal(r.xp, 70); assert.equal(s.hero.gold, 110);
r = say(s, 'hale', 'm2', 'accept'); assert.equal(VS.markers(s)[0].x, VS.PLACES.wagon.x, 'map marker points at the wagon');
assert.equal(VS.onMove(s, 0, 0).length, 0, 'far away nothing happens');
let v = goto(s, 'wagon'); assert.equal(v.length, 1); assert.equal(R.countItem(s.hero, 'torn_writ'), 1);
r = say(s, 'hale', 'm2', 'turnin'); assert.ok(r.done); assert.equal(R.countItem(s.hero, 'torn_writ'), 0, 'the writ is handed over');
say(s, 'hale', 'm3', 'accept');
assert.equal(VS.onKill(s, 'brigand', () => .9).length, 0, 'a failed letter roll does not count');
kill(s, 'cutthroat', 3); assert.equal(R.countItem(s.hero, 'thorn_letter'), 3); assert.equal(VS.stateOf(s, 'm3').s, 'ready');
say(s, 'hale', 'm3', 'turnin');
say(s, 'hale', 'm4', 'accept'); const g0 = s.hero.gold;
r = say(s, 'aldous', 'm4', 'opt:pay'); assert.equal(s.hero.gold, g0 - 10); assert.equal(VS.relOf(s, 'aldous'), 1);
say(s, 'hale', 'm4', 'turnin');
say(s, 'hale', 'm5', 'accept'); kill(s, 'brigand', 2); assert.equal(VS.stateOf(s, 'm5').s, 'active', 'only Grimjaw carries the ledger'); kill(s, 'chief', 1);
say(s, 'hale', 'm5', 'turnin');
assert.equal(MQ.available(s, 'thornmother'), false, 'the boss contract is still closed');
r = say(s, 'hale', 'm6', 'accept'); assert.equal(R.countItem(s.hero, 'hale_letter'), 1, 'Hale hands over his letter');
assert.equal(VS.marker(s, 'isolde'), '?');
say(s, 'isolde', 'm6', 'tell'); assert.equal(R.countItem(s.hero, 'hale_letter'), 0);
kill(s, 'spider', 4); assert.equal(R.countItem(s.hero, 'thornsilk'), 4);
goto(s, 'overlook'); assert.equal(VS.stateOf(s, 'm6').s, 'ready');
assert.ok(VS.topics(s, 'isolde').some(t => t.id === 'm6' && t.s === 'ready'), 'm6 hands in to Isolde');
assert.equal(VS.topics(s, 'hale').some(t => t.id === 'm6'), false);
say(s, 'isolde', 'm6', 'turnin');
assert.equal(MQ.available(s, 'thornmother'), true, 'the main chain opens the Thornmother contract');
assert.ok(MQ.topics(s, 'isolde').some(t => t.id === 'thornmother'));
assert.equal(VS.mergeMarker(VS.marker(s, 'isolde'), MQ.marker(s, 'isolde')), '!');
assert.ok(VS.log(s).some(q => q.id === 'thornmother' && q.s === 'none'), 'the log lists the finale as next');
MQ.pick(s, 'isolde', 'thornmother', 'accept'); MQ.onKill(s, 'thornmother'); MQ.pick(s, 'isolde', 'thornmother', 'turnin');
assert.equal(MQ.stateOf(s, 'thornmother').s, 'done');
r = say(s, 'isolde', 'm8', 'accept'); assert.equal(VS.stateOf(s, 'm8').s, 'ready', 'the epilogue is a hand-in only');
assert.ok(VS.topics(s, 'hale').some(t => t.id === 'm8'));
r = say(s, 'hale', 'm8', 'ch:acorn'); assert.ok(r.done && r.end); assert.equal(R.countItem(s.hero, 'wardens_heater'), 1); assert.ok(VS.flag(s, 'acornfriend'));
for (const id of VS.MAIN) assert.equal((VS.stateOf(s, id) || MQ.stateOf(s, id)).s, 'done', `${id} done`);
assert.equal(VS.tracker(s).length, 0, 'nothing left to track');
assert.ok(VS.chat(s, 'hale', 'news', {}).line.includes('no spiders'), 'gossip reacts to the ending');

// ---------- side quests: choices + alternates + consequences
const t = newSave();
say(t, 'maudry', 'ring', 'accept'); kill(t, 'brigand', 1); assert.equal(VS.stateOf(t, 'ring').s, 'ready');
assert.ok(VS.topics(t, 'corvin').some(x => x.alt === 'sold'), 'Corvin will buy the ring');
r = say(t, 'corvin', 'ring', 'alt:sold', 'sold'); assert.ok(r.done); assert.equal(r.gold, 80); assert.ok(VS.flag(t, 'ringsold')); assert.equal(VS.relOf(t, 'maudry'), -3);
assert.match(VS.greet(t, 'maudry'), /ring went/, 'Maudry remembers'); assert.match(VS.chat(t, 'wrenna', 'rumour', {}).line, /widow/);
assert.equal(VS.log(t).find(q => q.id === 'ring').step, 'Completed: Sell Maudry\u2019s ring.');
// kit: both talks, then the choice changes Kit's routine flag
say(t, 'kit', 'kit', 'accept'); say(t, 'tobin', 'kit', 'opt:keep'); assert.equal(VS.relOf(t, 'tobin'), 1); say(t, 'hale', 'kit', 'tell');
say(t, 'kit', 'kit', 'ch:watch'); assert.ok(VS.flag(t, 'kitwatch'));
// forge: 'have' steps complete from the inventory (onItems after loot)
say(t, 'brannoc', 'forge', 'accept'); R.addItem(t.hero, 'wolf_pelt', 3); assert.equal(VS.stateOf(t, 'forge').i, 0);
const im = VS.onItems(t); assert.ok(im.length >= 1); assert.equal(VS.stateOf(t, 'forge').i, 1);
R.addItem(t.hero, 'amber', 1); VS.onItems(t); assert.equal(VS.stateOf(t, 'forge').s, 'ready');
R.takeItem(t.hero, 'amber', 1); r = say(t, 'brannoc', 'forge', 'ch:axe'); assert.equal(r.done, false, 'hand-in refused without the amber'); assert.match(r.line, /Amber/);
R.addItem(t.hero, 'amber', 1); r = say(t, 'brannoc', 'forge', 'ch:axe'); assert.ok(r.done); assert.equal(R.countItem(t.hero, 'bearded_axe'), 1); assert.equal(R.countItem(t.hero, 'wolf_pelt'), 0);
// debt: Hale alternate
say(t, 'corvin', 'debt', 'accept'); kill(t, 'cutthroat', 3); r = say(t, 'hale', 'debt', 'alt:turnin', 'turnin'); assert.ok(VS.flag(t, 'corvinturned')); assert.match(VS.greet(t, 'corvin'), /honest one/);
// song
say(t, 'aldous', 'song', 'accept'); goto(t, 'overlook'); assert.equal(VS.stateOf(t, 'song').i, 0, 'steps go in order'); goto(t, 'denEdge'); goto(t, 'overlook'); say(t, 'aldous', 'song', 'ch:true'); assert.equal(R.countItem(t.hero, 'moonstone'), 1);
// paying for lore needs gold
const u = newSave(); u.hero.gold = 3; for (const q of ['m1', 'm2', 'm3']) u.vale2 = { ...cleanVale2(u.vale2) }, VS.st(u).st[q] = { s: 'done', i: 0, n: 0 };
say(u, 'hale', 'm4', 'accept'); const op = VS.open(u, 'aldous', 'm4').choices.find(c => c.id === 'opt:pay'); assert.ok(op.dis); assert.equal(VS.pick(u, 'aldous', 'm4', 'opt:pay').step, false);

// ---------- dialogue regard: one-shot warmth, clamped, vendor prices
const c = newSave(); let cp = VS.chatPick(c, 'brannoc', 'o:root:0'); assert.equal(cp.node, 'learn'); assert.ok(cp.line);
cp = VS.chatPick(c, 'brannoc', 'o:learn:0'); assert.equal(cp.rel, 1); cp = VS.chatPick(c, 'brannoc', 'o:learn:0'); assert.equal(cp.rel, 0, 'flattery works once');
assert.equal(VS.chat(c, 'brannoc', 'learn').opts.length, 2, 'the used warm option is hidden');
for (let i = 0; i < 12; i++) VS.st(c).rel.corvin = 9; assert.equal(VS.relOf(c, 'corvin'), 9); const cl = cleanVale2(c.vale2); assert.equal(cl.rel.corvin, 5, 'regard clamps to ±5 on load');
assert.ok(VS.priceMul(cl && { vale2: cl }, 'corvin') >= .8); assert.equal(VS.priceMul(newSave(), 'tilda'), 1);
assert.ok(VS.priceMul({ vale2: { rel: { tilda: 3 } } }, 'tilda') < 1 && VS.priceMul({ vale2: { rel: { tilda: -5 } } }, 'tilda') > 1);
assert.match(VS.greet(c, 'wrenna', { night: true }), /Fire/, 'night greetings');

// ---------- tracker cap + log ordering
const k = newSave(); say(k, 'hale', 'm1', 'accept'); say(k, 'maudry', 'ring', 'accept'); say(k, 'corvin', 'debt', 'accept'); say(k, 'aldous', 'song', 'accept');
assert.equal(VS.st(k).tr.length, 3, 'at most three tracked'); assert.equal(VS.st(k).tr[0], 'song', 'newest first');
assert.equal(VS.tracker(k, 2).length, 2, 'phones show two');
VS.track(k, 'm1', true); assert.equal(VS.st(k).tr[0], 'm1');
const lg = VS.log(k); assert.equal(lg[0].kind, 'main'); assert.ok(lg.findIndex(q => q.kind === 'side') > lg.findIndex(q => q.kind === 'main'));

// ---------- save migration: an old Dawnmere 2 save keeps its contracts and gains empty story state; junk is dropped
const old = { q: { redcaps: { s: 'ready', n: 6 } }, boss: 123 };
const m = cleanVale2(old); assert.deepEqual(m.q, old.q); assert.equal(m.boss, 123); assert.deepEqual([m.st, m.rel, m.fl, m.tr], [{}, {}, {}, []]);
const junk = cleanVale2({ st: { m1: { s: 'done', i: 99, n: -4, c: '<b>x' }, 'bad id!': { s: 'done' }, m2: { s: 'nope' } }, rel: { hale: 'x', kit: 2.6 }, fl: { kitwatch: 1, '..': 1 }, tr: ['m1', 'm1', 'x y', 'ring', 'song', 'forge'] });
assert.deepEqual(junk.st, { m1: { s: 'done', i: 12, n: 0, c: 'bx' } }); assert.deepEqual(junk.rel, { kit: 3 }); assert.deepEqual(junk.fl, { kitwatch: 1 }); assert.deepEqual(junk.tr, ['m1', 'ring', 'song']);
// round trip through the full save validator (bcUndercroftRPG)
const full = R.validate(JSON.parse(JSON.stringify(s))); assert.deepEqual(full.vale2.st, s.vale2.st); assert.deepEqual(full.vale2.fl, s.vale2.fl); assert.equal(R.countItem(full.hero, 'wardens_heater'), 1);
const pre = R.validate({ ...JSON.parse(JSON.stringify(newSave())), vale2: undefined }); assert.equal(pre.vale2, undefined); assert.deepEqual(VS.tracker(pre), []); assert.deepEqual(VS.topics(pre, 'hale').map(x => x.id), ['m1'], 'a save from before the story starts at chapter one');
// MQ.qs (contracts) keeps the story block
const keep = newSave(); say(keep, 'hale', 'm1', 'accept'); MQ.pick(keep, 'hale', 'redcaps', 'accept'); assert.equal(VS.stateOf(keep, 'm1').s, 'active');

// ---------- kill switch ?story=0
globalThis.location = { search: '?story=0' };
const OFF = await import('./vale-story.mjs?killswitch'); delete globalThis.location;
assert.equal(OFF.ON, false); const o = newSave(); assert.deepEqual(OFF.topics(o, 'hale'), []); assert.equal(OFF.marker(o, 'hale'), null); assert.deepEqual(OFF.tracker(o), []);
assert.equal(OFF.pick(o, 'hale', 'm1', 'accept').started, false); assert.deepEqual(MQ.topics(o, 'hale').map(x => x.id), ['redcaps'], 'contracts are untouched');
void W;
console.log('vale-story tests passed');
