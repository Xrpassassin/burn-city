// Dawnmere 2 quests: classic "!"-giver contracts for Fernhollow Crossing and Greywatch Outpost.
// Same shape as ashwick-quests (topics → open → pick, a journal and map markers), state in the local RPG save only:
//   save.vale2.q[questId] = { s: 'active' | 'ready' | 'done', n }.  Original writing. Nothing here touches XRP or paid items.
import * as R from './rpg-core.mjs';
import { poi, NPCS, SITES } from './vale-mmo.mjs';
import { cleanVale2 } from './vale-save.mjs';

const at = id => { const p = poi(id); return { x: p.x, z: p.z }; };
const site = id => { const S = SITES.find(s => s.id === id); return { x: S.x != null ? S.x : S.path[0][0], z: S.z != null ? S.z : S.path[0][1] }; };
export const QUESTS = {
  redcaps: { n: 'Redcaps on the East Road', giver: 'hale', town: 'crossing', of: ['brigand', 'cutthroat'], need: 6, xp: 140, gold: 45, items: [['potion_hp', 2]], where: site('m_road'), lvl: 3,
    d: 'Warden Hale wants the Redcap brigands who rob the East Road thinned out: six of them, on the road or at their hideout in Eldergrove.',
    offer: 'Redcaps. Bandits in red hoods, out of the Eldergrove. They rob the East Road between here and Hollow Ford, and my watch is four tired men. Put six of them in the dirt and the Crossing will pay you.',
    mid: n => `${n} of six. They keep a hideout south-east, deep in the wood. Watch the ones with crossbows.`, ready: 'Six? You look like you mean it. Here: the Crossing\u2019s bounty, and something for the cuts.' },
  grimjaw: { n: 'Grimjaw\u2019s Axe', giver: 'hale', town: 'crossing', after: 'redcaps', of: ['chief'], need: 1, xp: 300, gold: 90, items: [['bearded_axe', 1], ['potion_hp_greater', 1]], where: site('m_chief'), lvl: 7,
    d: 'Grimjaw, chief of the Redcaps, holds the hideout in Eldergrove. Warden Hale wants him dead and the road quiet.',
    offer: 'The Redcaps answer to Grimjaw: big, mean, and too proud to run. He sits in the Redcap Hideout, south-east in the Eldergrove. End him and the road is ours again. Bring a friend if you have one.',
    mid: () => 'Grimjaw still breathes. The hideout is south-east, past the tarn road, in the deep wood.', ready: 'Grimjaw\u2019s dead? Then you\u2019ve done what three wardens before me couldn\u2019t. Take his axe; it suits you better.' },
  ashmane: { n: 'The Ash-Maned Alpha', giver: 'wrenna', town: 'crossing', of: ['alpha'], need: 1, xp: 220, gold: 60, items: [['potion_hp_greater', 2]], where: site('m_den'), lvl: 5,
    d: 'Wrenna Thistle of the Gilded Acorn wants Ashmane, the grey pack alpha of the west wood, put down before winter.',
    offer: 'There\u2019s a wolf west of Ashwick with a mane like cold ash. Ashmane, the drovers call him. He leads a pack, and he\u2019s taken three of my brother\u2019s ewes. Kill him, and dinner\u2019s on the Acorn for a month.',
    mid: () => 'Ashmane\u2019s den is far west of Ashwick, in the trees. Kill the pack first if you can; he fights harder when they fall.', ready: 'Ashmane\u2019s pelt! My brother will cry. Here, you\u2019ve earned every coin.' },
  brood: { n: 'Thinning the Brood', giver: 'isolde', town: 'outpost', of: ['spider'], need: 8, xp: 160, gold: 50, items: [['potion_hp_greater', 1], ['arrows', 20]], where: site('m_brood1'), lvl: 6,
    d: 'Captain Isolde Varn needs the spiders at the mouth of Thornback Ravine culled: eight of them.',
    offer: 'Greywatch watches the ravine. The ravine watches back. Spiders, big as hounds, more every week. Cull eight at the mouth of Thornback Ravine and my outriders can sleep.',
    mid: n => `${n} of eight. The ravine mouth is just south of the outpost.`, ready: 'Eight. Good. You have a steady hand. Take these, and listen: something bigger lives deeper in.' },
  thornmother: { n: 'The Thornmother', giver: 'isolde', town: 'outpost', after: 'brood', alsoAfter: 'm6', of: ['thornmother'], need: 1, xp: 650, gold: 220, items: [['gilded_aegis', 1], ['moonstone', 1]], where: site('m_boss'), lvl: 10, boss: 1,
    d: 'The brood has a mother. Captain Varn wants the Thornmother killed in the hollow of Thornback Ravine. She is a world terror: bring friends.',
    offer: 'The brood has a mother. We call her the Thornmother; she nests where the ravine widens, and she is the size of a barn. No one hero should try this alone. If you find friends, Greywatch will make you rich.',
    mid: () => 'She nests where Thornback Ravine widens. Mind the green ground: it bursts. And she calls her brood when hurt.', ready: 'She\u2019s dead? Gods of the ember. Take the Aegis. Greywatch owes you a debt it cannot pay.' },
};
export const IDS = Object.keys(QUESTS);
export const GIVERS = [...new Set(IDS.map(id => QUESTS[id].giver))];
for (const g of GIVERS) if (!NPCS.some(n => n.id === g)) throw new Error('quest giver without an NPC: ' + g);

export function qs(save) { save.vale2 = cleanVale2(save.vale2); return save.vale2.q; }
export const stateOf = (save, id) => (save && save.vale2 && save.vale2.q && save.vale2.q[id]) || null;
// alsoAfter: a Fernhollow story quest (vale-story.mjs, save.vale2.st) that opens this contract too
const unlocked = (save, id) => { const Q = QUESTS[id], a = Q.after, b = Q.alsoAfter; return !a || (stateOf(save, a) || {}).s === 'done' || (!!b && ((save && save.vale2 && save.vale2.st && save.vale2.st[b]) || {}).s === 'done'); };
export const available = (save, id) => !stateOf(save, id) && unlocked(save, id);

// quests a giver offers right now: [{ id, label, s }]
export function topics(save, npc) {
  const out = [];
  for (const id of IDS) { const Q = QUESTS[id]; if (Q.giver !== npc) continue; const s = stateOf(save, id); if (s && s.s === 'done') continue; if (!s && !unlocked(save, id)) continue; out.push({ id, label: Q.n + (s && s.s === 'ready' ? ' (complete)' : ''), s: s ? s.s : 'new' }); }
  return out;
}
// the marker over a giver's head: '!' a new quest, '?' one to hand in, '…' only quests in progress, null nothing
export function marker(save, npc) {
  let m = null; for (const t of topics(save, npc)) { if (t.s === 'ready') return '?'; if (t.s === 'new') m = '!'; else if (!m) m = '…'; } return m;
}
export function open(save, npc, id) {
  const Q = QUESTS[id], s = stateOf(save, id), C = (cid, label) => ({ id: cid, label, dis: false, why: '' });
  if (!Q || Q.giver !== npc) return { line: '', choices: [] };
  if (!s) return { line: Q.offer + (Q.lvl && (save.hero && save.hero.lvl || 1) < Q.lvl ? ` (Recommended level ${Q.lvl}.)` : ''), choices: [C('accept', 'I\u2019ll do it.'), C('decline', 'Not now.')] };
  if (s.s === 'ready') return { line: Q.ready, choices: [C('turnin', 'Hand it in.')] };
  return { line: Q.mid(s.n || 0), choices: [C('ok', 'I\u2019m on it.')] };
}
// mutate the save; returns { line, started, done, xp, gold, items }
export function pick(save, npc, id, cid) {
  const q = qs(save), Q = QUESTS[id], H = save.hero, r = { line: '', started: false, done: false, xp: 0, gold: 0, items: [] };
  if (!Q || Q.giver !== npc) return r;
  if (cid === 'decline' || cid === 'ok') { r.line = cid === 'decline' ? 'Suit yourself. The offer stands.' : 'Good. Come back when it\u2019s done.'; return r; }
  if (cid === 'accept' && available(save, id)) { q[id] = { s: 'active', n: 0 }; r.started = true; r.line = 'Good luck. You\u2019ll find it marked in your journal.'; return r; }
  if (cid === 'turnin' && q[id] && q[id].s === 'ready') {
    q[id].s = 'done'; r.done = true; r.xp = Q.xp; r.gold = Q.gold; r.items = Q.items.slice(); r.line = 'Well done.';
    if (H) { H.gold = (H.gold || 0) + Q.gold; for (const [it, n] of Q.items) R.addItem(H, it, n); }
  }
  return r;
}
// a kill: advance matching active quests. Returns messages for the HUD.
export function onKill(save, kind) {
  const msgs = []; if (!save || !save.vale2) return msgs;
  for (const id of IDS) { const Q = QUESTS[id], s = save.vale2.q[id]; if (!s || s.s !== 'active' || !Q.of.includes(kind)) continue;
    s.n = Math.min(Q.need, (s.n || 0) + 1);
    if (s.n >= Q.need) { s.s = 'ready'; msgs.push(`${Q.n}: done. Return to ${NPCS.find(n => n.id === Q.giver).n}.`); } else msgs.push(`${Q.n}: ${s.n}/${Q.need}`); }
  return msgs;
}
export function journal(save) {
  return IDS.filter(id => stateOf(save, id)).map(id => { const Q = QUESTS[id], s = stateOf(save, id), giver = NPCS.find(n => n.id === Q.giver);
    return { id, n: Q.n, s: s.s, giver: giver.n, town: poi(Q.town).n, d: Q.d, step: s.s === 'done' ? 'Completed.' : s.s === 'ready' ? `Return to ${giver.n} at ${poi(Q.town).n}.` : `${s.n || 0}/${Q.need}` }; });
}
// map / compass markers for quests in progress (targets) and hand-ins (the giver)
export function markers(save) {
  const out = [];
  for (const id of IDS) { const s = stateOf(save, id); if (!s || s.s === 'done') continue; const Q = QUESTS[id];
    if (s.s === 'ready') { const g = NPCS.find(n => n.id === Q.giver); out.push({ q: id, x: g.x, z: g.z, label: Q.n }); } else out.push({ q: id, x: Q.where.x, z: Q.where.z, label: Q.n }); }
  return out;
}
export { at as townAt };
