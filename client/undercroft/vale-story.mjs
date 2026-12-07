// Fernhollow Crossing quest hub: the main story chain "The Thorn Writ" (leads into the Thornmother finale of vale-quests.mjs),
// side quests with choices and consequences, named townsfolk with branching dialogue trees and regard, and the quest tracker.
// Pure data + functions (no DOM, no three.js), Node-tested. Original writing, scripted (no AI).
// State lives in the local RPG save only (vale-save.mjs cleans it):
//   save.vale2.st[questId] = { s: 'active'|'ready'|'done', i: step, n: count, c: choice }
//   save.vale2.rel[npcId] = -5..5 (regard), save.vale2.fl[flag] = 1, save.vale2.tr = [tracked quest ids] (max 3)
// Kill switch: ?story=0 (no new townsfolk, no story, no tracker; the five Dawnmere 2 contracts work as before).
import * as R from './rpg-core.mjs';
import * as MQ from './vale-quests.mjs';
import { poi } from './vale-mmo.mjs';
import { cleanVale2 } from './vale-save.mjs';
import { ON as DEEP_ON } from './ravine-deep.mjs';   // Thornback Deep (?dungeon=0 = no 'deep' quest)

export const ON = (() => { try { return !/[?&]story=0\b/.test(globalThis.location ? globalThis.location.search : ''); } catch (e) { return true; } })();

// ---------- the townsfolk of Fernhollow Crossing (built by vale-town.js; Hale, Wrenna and Tobin already live in vale-mmo.js)
export const FOLK = [
  { id: 'maudry', n: 'Maudry Fenwick', role: 'miller\u2019s widow', look: { race: 'human', sex: 'f', skin: 2, hair: 2, hairCol: 3, armor: 'ragged_robe' } },
  { id: 'brannoc', n: 'Brannoc', role: 'smith of the Crossing', look: { race: 'ironhide', sex: 'm', skin: 1, hair: 0, hairCol: 0, armor: 'leather_cuirass' }, vendor: 'smith' },
  { id: 'tilda', n: 'Tilda Hobb', role: 'market trader', look: { race: 'gloomkin', sex: 'f', skin: 1, hair: 1, hairCol: 2, armor: 'ragged_robe' }, vendor: 'market' },
  { id: 'aldous', n: 'Aldous Reed', role: 'wandering minstrel', look: { race: 'skyborn', sex: 'm', skin: 0, hair: 3, hairCol: 1, armor: 'lumenweave_robe' } },
  { id: 'corvin', n: 'Corvin Sallow', role: 'peddler, mostly honest', look: { race: 'wildkin', sex: 'm', skin: 2, hair: 1, hairCol: 0, armor: 'leather_cuirass' } },
  { id: 'kit', n: 'Kit', role: 'stable hand', look: { race: 'human', sex: 'm', skin: 0, hair: 1, hairCol: 1, armor: 'ragged_robe' } },
];
export const NAMES = { hale: 'Warden Hale', wrenna: 'Wrenna Thistle', tobin: 'Tobin', isolde: 'Captain Isolde Varn', pell: 'Pell', ...Object.fromEntries(FOLK.map(f => [f.id, f.n])) };
export const TALKERS = Object.keys(NAMES);

// quest items live in rpg-core ITEMS (t: 'quest') so a save validated before this module loads keeps them
export const QITEMS = Object.fromEntries(['torn_writ', 'thorn_letter', 'grimjaw_ledger', 'hale_letter', 'thornsilk', 'maudry_ring'].map(id => [id, R.ITEMS[id]]));

// spots the story sends you to (world coordinates; tests check they are dry and walkable)
export const PLACES = {
  wagon: { x: 528, z: 198, r: 9, n: 'the broken wagon by Stillwater Tarn' },
  denEdge: { x: -700, z: 140, r: 22, n: 'the edge of Ashmane\u2019s Den' },
  overlook: { x: -720, z: 560, r: 20, n: 'the Thornback Ravine overlook' },
  deepGate: { x: -925, z: 466, r: 12, n: 'the thorn-sealed door in Thornback Ravine' },   // ravine-deep.mjs ENTRANCE
};

const S = (t, o) => ({ t, ...o });
// ---------- quests. kind main|side. after: quest ids that must be done (from this file or vale-quests.mjs). steps are done in order;
// when the last is done the quest is 'ready' and is handed in to `ret` (default giver). choices: hand-in options (each its own reward).
// alts: other people who will take the hand-in instead (a different outcome). give: items handed to the hero on accept.
export const QUESTS = {
  m1: { n: 'A Watch Stretched Thin', kind: 'main', chap: 1, giver: 'hale', lvl: 2,
    d: 'Drovers on the Tarn road have stopped arriving at Fernhollow. Warden Hale wants to know why, and Wrenna Thistle hears every rumour that crosses her bar.',
    offer: 'You\u2019ve the look of someone who can walk a road. Three drovers due from the Tarn road this month; none arrived. My watch can\u2019t leave the gates. Start with Wrenna at the Acorn: every rumour in the vale buys a drink there first.',
    steps: [S('talk', { to: 'wrenna', label: 'The missing drovers', txt: 'Ask Wrenna Thistle about the missing drovers.',
      line: 'The drovers? Old Jessop swore he saw a wagon on its side by Stillwater Tarn, and red hoods in the reeds. He drank twice as fast telling it. Tell Hale. And mind yourself out there.' })],
    ready: 'A wagon by the Tarn, and red hoods. Redcaps, then. That\u2019s further east than they\u2019ve ever dared.', reward: { xp: 70, gold: 10 } },
  m2: { n: 'The Tarn Road Wagon', kind: 'main', chap: 1, giver: 'hale', after: ['m1'], lvl: 3,
    d: 'Find the overturned wagon by Stillwater Tarn, east of the Crossing, and bring back anything that says who did it.',
    offer: 'Go to the Tarn. Find Jessop\u2019s wagon. If there\u2019s anything left that tells us who did this, bring it to me. Don\u2019t fight the whole reed-bed alone.',
    steps: [S('visit', { at: 'wagon', txt: 'Search the overturned wagon by Stillwater Tarn.', find: 'Among the smashed crates: a drover\u2019s pass, torn, sealed with green wax pressed by a thorn.', item: 'torn_writ' })],
    ready: 'Green wax and a thorn. I\u2019ve never seen that seal. Redcaps don\u2019t write letters\u2026 so who is writing to them?', take: ['torn_writ', 1], reward: { xp: 130, gold: 25, items: [['potion_hp', 2]] } },
  m3: { n: 'Thorn-Sealed Letters', kind: 'main', chap: 2, giver: 'hale', after: ['m2'], lvl: 4,
    d: 'Redcaps on the East Road and in the Eldergrove carry letters sealed like the torn writ. Take three from their bodies.',
    offer: 'If the Redcaps are taking orders, they\u2019re carrying them. Cut down the ones on the East Road or at their hideout and search them. Three letters with that seal and we\u2019ll know who\u2019s paying.',
    steps: [S('kill', { of: ['brigand', 'cutthroat', 'chief'], need: 3, item: 'thorn_letter', p: .5, txt: 'Take thorn-sealed letters from Redcaps' })],
    ready: 'Three. Same hand, same seal. And here, in every one: \u201cthe Mother asks\u201d. Asks for what?', take: ['thorn_letter', 3], reward: { xp: 170, gold: 40 } },
  m4: { n: 'A Reader of Seals', kind: 'main', chap: 2, giver: 'hale', after: ['m3'], lvl: 4,
    d: 'Aldous Reed, the minstrel lodging at the Acorn, claims to know the old seals of the vale. See what he makes of the thorn.',
    offer: 'There\u2019s a minstrel at the Acorn who sings about every crest in Ithren and never stops talking about it. Show him the thorn seal. Try not to let him make you pay for it in verses.',
    steps: [S('talk', { to: 'aldous', label: 'The thorn seal', txt: 'Show the thorn seal to Aldous Reed.',
      line: 'Oh, that is not a crest. That is a prayer. The old ravine-folk pressed a thorn into wax for the Thornmother, the spider-queen of Thornback. The songs say she was a story to frighten children. Clearly someone has stopped finding her frightening. What is my price? Hm.',
      opts: [{ id: 'pay', label: 'Pay him for the lore. (10 gold)', gold: -10, rel: { aldous: 1 }, line: 'Generous! Then the rest is free: her worshippers feed her what the Redcaps steal. Grain, sheep, people. Their chief keeps the tally.' },
        { id: 'sing', label: 'Offer him your story for a song instead.', rel: { aldous: 2 }, line: 'A hero who barters in verses! Then hear this: her worshippers feed her what the Redcaps steal. Grain, sheep, people. Their chief keeps the tally, in a ledger, I would wager.' },
        { id: 'lean', label: 'Lean on him. This is the watch\u2019s business.', rel: { aldous: -2, hale: 1 }, line: 'Fine, fine! Her worshippers feed her what the Redcaps steal. Their chief keeps the tally. There. No song for you.' }] })],
    ready: 'A spider-cult feeding on my road. And Grimjaw keeps the books. Then Grimjaw is next.', reward: { xp: 130, gold: 15 } },
  m5: { n: 'Grimjaw\u2019s Ledger', kind: 'main', chap: 3, giver: 'hale', after: ['m4'], lvl: 6,
    d: 'Grimjaw, chief of the Redcaps, keeps a ledger of what they pay to the Thornmother\u2019s cult. Take it from him at the Redcap Hideout in the Eldergrove.',
    offer: 'Grimjaw keeps the tally. I want that ledger, and I don\u2019t much care what state Grimjaw\u2019s in when you take it. The hideout is south-east, in the Eldergrove. Take potions. Take friends.',
    steps: [S('kill', { of: ['chief'], need: 1, item: 'grimjaw_ledger', p: 1, txt: 'Take Grimjaw\u2019s ledger at the Redcap Hideout' })],
    ready: 'Gods. Twenty sheep a week, and \u201cthree for the Mother\u201d, every new moon. Three what? Greywatch must see this. Captain Varn watches that ravine.', take: ['grimjaw_ledger', 1], reward: { xp: 220, gold: 60, items: [['potion_hp_greater', 1]] } },
  m6: { n: 'Word to Greywatch', kind: 'main', chap: 3, giver: 'hale', after: ['m5'], lvl: 6, give: [['hale_letter', 1]], ret: 'isolde',
    d: 'Carry Warden Hale\u2019s letter to Captain Isolde Varn at Greywatch Outpost, then help her prove what lives in Thornback Ravine.',
    offer: 'Take this to Captain Varn at Greywatch, south-west, past Ashwick. She\u2019s hard, but she listens to proof. Whatever she needs after, give it to her. The Crossing\u2019s with you.',
    steps: [S('talk', { to: 'isolde', label: 'Warden Hale\u2019s letter', txt: 'Bring Hale\u2019s letter to Captain Isolde Varn at Greywatch Outpost.', take: ['hale_letter', 1],
      line: 'Hale writes like a man who has not slept. A cult. Tribute. \u201cThree for the Mother\u201d. My scouts have seen green silk on the ravine walls, thick as rope. Bring me thornsilk from her brood and my alchemist will tell us how big she has grown.' }),
      S('kill', { of: ['spider'], need: 4, item: 'thornsilk', p: .6, txt: 'Gather thornsilk glands from Thornback spiders' }),
      S('visit', { at: 'overlook', txt: 'Look down into Thornback Ravine from the overlook.', find: 'Far below, where the ravine widens, something the size of a barn shifts in a nest of green silk.' })],
    ready: 'Then she is real, and she is huge, and she is hungry. Hale was right to send you. Now we end it.', take: ['thornsilk', 4], reward: { xp: 240, gold: 60 } },
  // the Thornmother herself is vale-quests.mjs 'thornmother' (opened by m6 as well as by Thinning the Brood)
  m8: { n: 'Dawn over Fernhollow', kind: 'main', chap: 4, giver: 'isolde', after: ['thornmother'], lvl: 10, ret: 'hale',
    d: 'The Thornmother is dead. Warden Hale wants to see you at the Crossing.',
    offer: 'She is dead, and the brood is scattering. Ride to the Crossing: Hale should hear it from you, not from a rider.',
    steps: [], ready: 'You did it. You actually did it. The drovers are back on the road, and Wrenna has been pouring free ale since dawn. The Crossing owes you. Choose what you like.',
    choices: [{ id: 'blade', label: 'The Warden\u2019s old blade. (Lumen Edge)', items: [['lumen_edge', 1]], rel: { hale: 1 } },
      { id: 'purse', label: 'The Crossing\u2019s purse. (250 gold)', gold: 250 },
      { id: 'acorn', label: 'A room at the Acorn, and the town\u2019s thanks. (Warden\u2019s Heater)', items: [['wardens_heater', 1]], rel: { wrenna: 2, hale: 1 }, flag: 'acornfriend' }],
    reward: { xp: 400, gold: 0 }, end: 1 },

  // ---------- side quests with choices
  // Thornback Deep (ravine-deep.mjs): the ravine dungeon. Taking it opens the door; the Herald carries the sigil.
  deep: { n: 'Below the Thorn', kind: 'side', giver: 'isolde', lvl: 8, needs: 'dungeon',
    d: 'Greywatch scouts found a door of black wood and green wax in the floor of Thornback Ravine, and heard chanting below it. Captain Varn wants to know who keeps the Mother\u2019s faith down there, and wants them stopped.',
    offer: 'My scouts found a door in the ravine floor, near the west end, sealed in green wax. Two went down. One came back, talking about a woman in a hood who speaks for the Mother. Go down. Find her. Bring me proof she will not speak again.',
    steps: [S('visit', { at: 'deepGate', txt: 'Find the thorn-sealed door near the west end of Thornback Ravine.', find: 'Black wood, green wax, a thorn pressed into every seal. Cold air breathes up through the cracks. The wax gives way under your hand.' }),
      S('kill', { of: ['herald'], need: 1, item: 'thorn_sigil', p: 1, at: 'deepGate', txt: 'Descend into Thornback Deep and silence the Herald of the Mother' })],
    ready: 'Her sigil. Black iron, still warm. Then the Mother has one voice fewer. Greywatch will not forget this.', take: ['thorn_sigil', 1],
    choices: [{ id: 'gold', label: 'Greywatch\u2019s bounty. (180 gold)', gold: 180, rel: { isolde: 1 } },
      { id: 'mail', label: 'A Greywatch officer\u2019s kit. (Warden\u2019s Heater, 2 greater draughts)', items: [['wardens_heater', 1], ['potion_hp_greater', 2]], rel: { isolde: 2 } }],
    reward: { xp: 450, gold: 40 } },
  ring: { n: 'The Miller\u2019s Ring', kind: 'side', giver: 'maudry', lvl: 4,
    d: 'Redcaps robbed Maudry Fenwick on the road last spring and took her late husband\u2019s wedding ring. One of the brigands may still wear it.',
    offer: 'They took Jory\u2019s ring off my hand on the East Road. Laughed while they did it. He\u2019s three winters gone and it\u2019s the last of him I had. If you\u2019re killing Redcaps anyway\u2026 one of them has it. Plain gold. You\u2019ll know.',
    steps: [S('kill', { of: ['brigand'], need: 1, item: 'maudry_ring', p: .3, txt: 'Find Maudry\u2019s ring on a Redcap brigand' })],
    ready: 'Is that\u2026 let me see it. Oh, Jory.', take: ['maudry_ring', 1],
    choices: [{ id: 'give', label: 'Give it back. It\u2019s hers.', gold: 20, items: [['potion_hp_greater', 1]], rel: { maudry: 3 }, line: 'Thank you. I can\u2019t pay what it\u2019s worth, but the mill has bread for you any morning. Any morning at all.' },
      { id: 'price', label: 'Ask for a reward before you hand it over.', gold: 45, rel: { maudry: -1 }, line: 'Of course. Here. It\u2019s fair, I suppose. It\u2019s fair.' }],
    alts: [{ npc: 'corvin', id: 'sold', label: 'Sell Maudry\u2019s ring.', gold: 80, rel: { maudry: -3, corvin: 1 }, flag: 'ringsold', line: 'Eighty, and I don\u2019t ask whose it was. Pleasure, friend. Don\u2019t tell the widow where it went, eh?' }],
    reward: { xp: 110, gold: 0 } },
  kit: { n: 'The Stable Hand\u2019s Ambition', kind: 'side', giver: 'kit', lvl: 2,
    d: 'Kit, Tobin\u2019s stable hand, wants to join the Crossing watch. Tobin won\u2019t hear of it. Speak to them both and decide what you tell the boy.',
    offer: 'Can I ask you something? You fight, right? I want to join the watch. Warden Hale says he needs men, but Tobin says I\u2019m a stable hand and that\u2019s that. Would you talk to them? Please?',
    steps: [S('talk', { to: 'tobin', label: 'Kit and the watch', txt: 'Talk to Tobin about Kit.', line: 'The watch! His da died on that watch. I promised his mother I\u2019d keep him with the horses. But he\u2019s near grown, and he\u2019s not listening to me any more. What do you think?',
      opts: [{ id: 'let', label: 'He\u2019s old enough to choose.', rel: { tobin: -1 } }, { id: 'keep', label: 'Keep him safe. The road is getting worse.', rel: { tobin: 1 } }] }),
      S('talk', { to: 'hale', label: 'A recruit for the watch', txt: 'Ask Warden Hale about taking Kit on.', line: 'Kit? He\u2019s quick and he\u2019s honest. I\u2019d take him tomorrow, if Tobin can bear it. It\u2019s the boy\u2019s choice. Tell him what you think.' })],
    ready: 'Well? What did they say?',
    choices: [{ id: 'watch', label: 'Tell him to join the watch.', rel: { kit: 2, tobin: -1, hale: 1 }, flag: 'kitwatch', line: 'Really? I\u2019ll be the best they\u2019ve got. You\u2019ll see me on the west gate!' },
      { id: 'stable', label: 'Tell him to stay with Tobin, for now.', rel: { kit: -1, tobin: 2 }, flag: 'kitstable', items: [['lockpick', 3]], line: 'I suppose. Tobin\u2019s been good to me. Here, I found these in a saddlebag. Maybe you\u2019ll have more use for them.' }],
    reward: { xp: 90, gold: 10 } },
  song: { n: 'A Song for the Acorn', kind: 'side', giver: 'aldous', lvl: 5,
    d: 'Aldous Reed wants a new song for the Gilded Acorn: he needs someone to see Ashmane\u2019s Den and Thornback Ravine and tell him what they are really like.',
    offer: 'Every song in this tavern is twenty years old. I need new terror! New beauty! Go and look at Ashmane\u2019s Den, west of Ashwick, and the Thornback overlook, and come back with something to sing about.',
    steps: [S('visit', { at: 'denEdge', txt: 'Look over Ashmane\u2019s Den, west of Ashwick.', find: 'Bones in the bracken, and a grey shape watching you from under the pines.' }),
      S('visit', { at: 'overlook', txt: 'Look into Thornback Ravine from the overlook.', find: 'Green silk on the walls, and a sound from below like rain on leaves.' })],
    ready: 'You\u2019re back! Tell me everything, and tell me how to tell it.',
    choices: [{ id: 'brave', label: 'Make it heroic. Leave the fear out.', gold: 40, rel: { aldous: 1 }, flag: 'songbrave', line: '\u201cThe wolf bowed low, the spider fled\u2026\u201d Yes! They\u2019ll toast your name for a month.' },
      { id: 'true', label: 'Tell it true, fear and all.', gold: 15, items: [['moonstone', 1]], rel: { aldous: 2, wrenna: 1 }, flag: 'songtrue', line: 'A frightened hero is a real one. That is the best thing anyone has brought me in years. Take this, a stone I won from a liar.' }],
    reward: { xp: 150, gold: 0 } },
  forge: { n: 'Brannoc\u2019s Masterwork', kind: 'side', giver: 'brannoc', lvl: 3,
    d: 'Brannoc the smith wants three wolf pelts for grips and a lump of Dawnmere amber for a pommel stone. In return he will forge you something proper.',
    offer: 'Hah. That blade of yours is a butter knife. Bring me three wolf pelts for grip leather and one piece of Dawnmere amber for the pommel, and I\u2019ll make you something worth dying with.',
    steps: [S('have', { item: 'wolf_pelt', need: 3, txt: 'Bring three wolf pelts' }), S('have', { item: 'amber', need: 1, txt: 'Bring a piece of Dawnmere amber' })],
    ready: 'Good pelts. Good amber. Now, what do you want?', take: ['wolf_pelt', 3], take2: ['amber', 1],
    choices: [{ id: 'axe', label: 'A war axe.', items: [['bearded_axe', 1]], rel: { brannoc: 1 } }, { id: 'shield', label: 'A heater shield.', items: [['heater_shield', 1]], rel: { brannoc: 1 } }, { id: 'bow', label: 'A longbow.', items: [['ashwood_longbow', 1]], rel: { brannoc: 1 } }],
    reward: { xp: 120, gold: 0 } },
  debt: { n: 'Corvin\u2019s Bad Debt', kind: 'side', giver: 'corvin', lvl: 4,
    d: 'Corvin Sallow owes money to the Redcaps, and their crossbow-men come to collect. Deal with three Redcap cutthroats, then decide what Corvin owes you.',
    offer: 'Keep your voice down. I may have borrowed from the wrong people. Red-hooded people. With crossbows. They\u2019ll come for me at the next market. If three of their collectors happened to\u2026 stop collecting\u2026 I\u2019d be grateful. In coin.',
    steps: [S('kill', { of: ['cutthroat'], need: 3, txt: 'Deal with Redcap cutthroats' })],
    ready: 'Three? Then I\u2019m a free man, or at least a cheaper one.',
    choices: [{ id: 'free', label: 'Tell him he owes you nothing.', rel: { corvin: 3 }, items: [['lockpick', 4], ['potion_mp', 2]], flag: 'corvinfriend', line: 'Nothing? Friend, nobody says nothing. Here, take these, and you\u2019ll get my best prices from now on.' },
      { id: 'fee', label: 'Charge him the going rate.', gold: 60, rel: { corvin: -1 }, line: 'Sixty. Fair. Painful, but fair.' }],
    alts: [{ npc: 'hale', id: 'turnin', label: 'Tell Hale that Corvin owed the Redcaps.', gold: 30, rel: { corvin: -3, hale: 2 }, flag: 'corvinturned', line: 'Owed the Redcaps, did he? I\u2019ll have a word. A long one. Here, the watch pays for honesty.' }],
    reward: { xp: 130, gold: 0 } },
};
export const IDS = Object.keys(QUESTS);
export const MAIN = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'thornmother', 'm8'];
// vale-quests' Thornmother contract opens when the main chain reaches it, as well as after Thinning the Brood
export const BOSS_UNLOCK = 'm6';

// ---------- state helpers
// the story block, cleaned once (later calls return the same object, so references held during one pick stay live)
export function st(save) { const v = save.vale2; if (v && v.q && v.st && v.rel && v.fl && Array.isArray(v.tr)) return v; save.vale2 = cleanVale2(v); return save.vale2; }
const V = save => (save && save.vale2) || { q: {}, st: {}, rel: {}, fl: {} };
export const stateOf = (save, id) => (V(save).st && V(save).st[id]) || null;
export const relOf = (save, npc) => (V(save).rel && V(save).rel[npc]) || 0;
export const flag = (save, f) => !!(V(save).fl && V(save).fl[f]);
function rel(save, npc, d) { const s = st(save); s.rel[npc] = Math.max(-5, Math.min(5, (s.rel[npc] || 0) + d)); }
const doneAny = (save, id) => QUESTS[id] ? (stateOf(save, id) || {}).s === 'done' : (MQ.stateOf(save, id) || {}).s === 'done';
export const unlocked = (save, id) => (QUESTS[id].needs !== 'dungeon' || DEEP_ON) && (QUESTS[id].after || []).every(a => doneAny(save, a));
export const available = (save, id) => ON && !stateOf(save, id) && unlocked(save, id);
const heroLvl = save => (save && save.hero && save.hero.lvl) || 1;
export const has = (save, item) => (save && save.hero ? R.countItem(save.hero, item) : 0);
const ret = Q => Q.ret || Q.giver;
const stepOf = (save, id) => { const s = stateOf(save, id); return s && s.s === 'active' ? QUESTS[id].steps[s.i || 0] : null; };

function advance(save, id, msgs) {
  const s = stateOf(save, id), Q = QUESTS[id]; s.i = (s.i || 0) + 1; s.n = 0;
  if (s.i >= Q.steps.length) { s.s = 'ready'; msgs && msgs.push(`${Q.n}: return to ${NAMES[ret(Q)]}.`); }
  else { const nx = Q.steps[s.i]; msgs && msgs.push(`${Q.n}: ${nx.txt}`); if (nx.t === 'have') checkHave(save, id, msgs); }
}
function checkHave(save, id, msgs) { const S2 = stepOf(save, id); if (S2 && S2.t === 'have' && has(save, S2.item) >= S2.need) advance(save, id, msgs); }

// ---------- topics an NPC offers right now: [{ id, label, s }] (s: new | ready | step | alt | active)
export function topics(save, npc) {
  if (!ON) return []; const out = [];
  for (const id of IDS) {
    const Q = QUESTS[id], s = stateOf(save, id);
    if (!s) { if (Q.giver === npc && unlocked(save, id)) out.push({ id, label: Q.n, s: 'new' }); continue; }
    if (s.s === 'done') continue;
    if (s.s === 'ready') { if (ret(Q) === npc) out.push({ id, label: Q.n + ' (complete)', s: 'ready' }); for (const a of Q.alts || []) if (a.npc === npc) out.push({ id, alt: a.id, label: a.label, s: 'alt' }); continue; }
    const S2 = Q.steps[s.i || 0]; if (S2 && S2.t === 'talk' && S2.to === npc) out.push({ id, label: S2.label, s: 'step' });
    else if (Q.giver === npc && id !== 'm6') out.push({ id, label: Q.n, s: 'active' });
  }
  return out;
}
// marker over a head: '?' something to hand in or a story beat to deliver here, '!' a new quest, '…' only work in progress
export function marker(save, npc) { let m = null; for (const t of topics(save, npc)) { if (t.s === 'ready' || t.s === 'step') return '?'; if (t.s === 'new') m = '!'; else if (!m && t.s === 'active') m = '\u2026'; } return m; }
export const mergeMarker = (a, b) => (a === '?' || b === '?') ? '?' : (a === '!' || b === '!') ? '!' : a || b || null;

// open a quest topic: { line, choices: [{ id, label, dis, why }] }
export function open(save, npc, id, alt) {
  const Q = QUESTS[id], s = stateOf(save, id), C = (cid, label, dis, why) => ({ id: cid, label, dis: !!dis, why: why || '' }); if (!Q) return { line: '', choices: [] };
  if (alt) { const A = (Q.alts || []).find(a => a.id === alt && a.npc === npc); return A ? { line: A.label, choices: [C('alt:' + A.id, A.label + (A.gold ? ` (+${A.gold} gold)` : '')), C('back', 'Not yet.')] } : { line: '', choices: [] }; }
  if (!s) return { line: Q.offer + (heroLvl(save) < Q.lvl ? ` (Recommended level ${Q.lvl}.)` : ''), choices: [C('accept', 'I\u2019ll do it.'), C('decline', 'Not now.')] };
  if (s.s === 'ready' && ret(Q) === npc) {
    if (Q.choices) return { line: Q.ready, choices: Q.choices.map(c => C('ch:' + c.id, c.label)) };
    return { line: Q.ready, choices: [C('turnin', 'Hand it in.')] };
  }
  const S2 = Q.steps[s.i || 0];
  if (S2 && S2.t === 'talk' && S2.to === npc) {
    if (S2.opts) return { line: S2.line, choices: S2.opts.map(o => { const poor = o.gold < 0 && ((save.hero && save.hero.gold) || 0) < -o.gold; return C('opt:' + o.id, o.label, poor, poor ? 'not enough gold' : ''); }) };
    return { line: S2.line, choices: [C('tell', 'I\u2019ll pass it on.')] };
  }
  return { line: midLine(save, id), choices: [C('ok', 'I\u2019m on it.')] };
}
export function midLine(save, id) { const S2 = stepOf(save, id), s = stateOf(save, id); if (!S2) return 'Come back when it\u2019s done.'; return S2.txt.replace(/\.$/, '') + (S2.need ? ` (${s.n || 0}/${S2.need})` : '') + '.'; }

function pay(save, r, rw, npc) {
  const H = save.hero; if (!rw) return;
  if (rw.gold) { if (H) H.gold = Math.max(0, (H.gold || 0) + rw.gold); r.gold += rw.gold; }
  if (rw.xp) r.xp += rw.xp;
  for (const [it, n] of rw.items || []) { if (H) R.addItem(H, it, n); r.items.push([it, n]); }
  for (const [k, d] of Object.entries(rw.rel || {})) { rel(save, k, d); r.rel.push([k, d]); }
  if (rw.flag) st(save).fl[rw.flag] = 1;
  if (rw.line) r.line = rw.line; void npc;
}
// mutate the save: returns { line, started, done, step, xp, gold, items, rel, msgs, end }
export function pick(save, npc, id, cid) {
  const Q = QUESTS[id], v = st(save), H = save.hero, r = { line: '', started: false, done: false, step: false, xp: 0, gold: 0, items: [], rel: [], msgs: [], end: false };
  if (!Q || !ON) return r; const s = v.st[id];
  if (cid === 'decline' || cid === 'ok' || cid === 'back') { r.line = cid === 'decline' ? 'Suit yourself. The offer stands.' : cid === 'back' ? 'Another time, then.' : 'Good. Come back when it\u2019s done.'; return r; }
  if (cid === 'accept' && Q.giver === npc && available(save, id)) {
    v.st[id] = { s: 'active', i: 0, n: 0 }; r.started = true; r.line = 'Good. You\u2019ll find it in your quest log.';
    for (const [it, n] of Q.give || []) if (H && !R.countItem(H, it)) { R.addItem(H, it, n); r.items.push([it, n]); }
    if (!Q.steps.length) v.st[id].s = 'ready'; else if (Q.steps[0].t === 'have') checkHave(save, id, r.msgs);
    track(save, id, true); return r;
  }
  if (!s) return r;
  const S2 = s.s === 'active' ? Q.steps[s.i || 0] : null;
  if (S2 && S2.t === 'talk' && S2.to === npc && (cid === 'tell' || cid.startsWith('opt:'))) {
    if (cid.startsWith('opt:')) { const o = (S2.opts || []).find(x => 'opt:' + x.id === cid); if (!o) return r; if (o.gold < 0 && ((H && H.gold) || 0) < -o.gold) return r; pay(save, r, o, npc); s.c = o.id; r.line = o.line || r.line; }
    if (S2.take && H) R.takeItem(H, S2.take[0], S2.take[1]);
    r.step = true; advance(save, id, r.msgs); if (!r.line) r.line = 'Go on, then.'; return r;
  }
  if (s.s !== 'ready') return r;
  let out = null;
  if (cid.startsWith('alt:')) { out = (Q.alts || []).find(a => a.npc === npc && 'alt:' + a.id === cid); if (!out) return r; }
  else if (ret(Q) !== npc) return r;
  else if (cid.startsWith('ch:')) { out = (Q.choices || []).find(c => 'ch:' + c.id === cid); if (!out) return r; }
  else if (cid !== 'turnin' || Q.choices) return r;
  for (const tk of [Q.take, Q.take2]) if (tk && H) { if (R.countItem(H, tk[0]) < tk[1]) { r.line = `You need ${R.ITEMS[tk[0]].n}${tk[1] > 1 ? ' ×' + tk[1] : ''}.`; return r; } }
  for (const tk of [Q.take, Q.take2]) if (tk && H) R.takeItem(H, tk[0], tk[1]);
  s.s = 'done'; s.c = out ? out.id : s.c; r.done = true; r.end = !!Q.end; r.line = 'Well done.';
  pay(save, r, Q.reward, npc); if (out) pay(save, r, out, npc);
  if (H && r.xp) { /* XP is granted by the caller (it drives level-ups) */ }
  v.tr = (v.tr || []).filter(x => x !== id); autoTrack(save);
  return r;
}

// ---------- world events
// a kill: kill/collect steps advance; collect steps roll their item (r = random source). Returns HUD messages.
export function onKill(save, kind, r = Math.random) {
  const msgs = []; if (!ON || !save || !save.vale2 || !save.vale2.st) return msgs;
  for (const id of IDS) {
    const S2 = stepOf(save, id); if (!S2 || S2.t !== 'kill' || !S2.of.includes(kind)) continue; const s = stateOf(save, id), Q = QUESTS[id];
    if (S2.item) { if (r() >= S2.p) continue; if (save.hero) R.addItem(save.hero, S2.item, 1); msgs.push(`Found ${R.ITEMS[S2.item].n}.`); }
    s.n = Math.min(S2.need, (s.n || 0) + 1); if (s.n >= S2.need) advance(save, id, msgs); else msgs.push(`${Q.n}: ${s.n}/${S2.need}`);
  }
  return msgs;
}
// the hero is at (x, z): visit steps complete inside their radius. Returns [{ msg, find, item }]
export function onMove(save, x, z) {
  const out = []; if (!ON || !save || !save.vale2 || !save.vale2.st) return out;
  for (const id of IDS) { const S2 = stepOf(save, id); if (!S2 || S2.t !== 'visit') continue; const P = PLACES[S2.at]; if (Math.hypot(P.x - x, P.z - z) > P.r) continue;
    if (S2.item && save.hero) R.addItem(save.hero, S2.item, 1); const msgs = []; advance(save, id, msgs); out.push({ q: id, find: S2.find, item: S2.item, msgs }); }
  return out;
}
// inventory changed (loot taken, items bought): 'have' steps re-check
export function onItems(save) { const msgs = []; if (!ON || !save || !save.vale2 || !save.vale2.st) return msgs; for (const id of IDS) checkHave(save, id, msgs); return msgs; }

// ---------- tracker + log
export function track(save, id, on) { const v = st(save); v.tr = (v.tr || []).filter(x => x !== id); if (on) v.tr.unshift(id); v.tr = v.tr.slice(0, 3); return v.tr; }
function autoTrack(save) { const v = st(save); if (v.tr.length) return; const next = MAIN.find(id => QUESTS[id] ? (stateOf(save, id) || {}).s && stateOf(save, id).s !== 'done' : (MQ.stateOf(save, id) || {}).s && MQ.stateOf(save, id).s !== 'done'); if (next) v.tr.push(next); }
// one line per tracked quest: { id, n, kind, txt, done }
export function tracker(save, max = 3) {
  if (!ON) return []; const v = V(save), ids = (v.tr || []).slice(0, max), out = [];
  for (const id of ids) {
    if (QUESTS[id]) { const s = stateOf(save, id); if (!s || s.s === 'done') continue; const Q = QUESTS[id];
      out.push({ id, n: Q.n, kind: Q.kind, txt: s.s === 'ready' ? `Return to ${NAMES[ret(Q)]}` : midLine(save, id).replace(/\.$/, ''), done: s.s === 'ready' }); continue; }
    if (MQ.QUESTS[id]) { const s = MQ.stateOf(save, id); if (!s || s.s === 'done') continue; const Q = MQ.QUESTS[id];
      out.push({ id, n: Q.n, kind: id === 'thornmother' ? 'main' : 'side', txt: s.s === 'ready' ? `Return to ${NAMES[Q.giver]}` : `${Q.of.length > 1 ? 'Slay Redcaps' : 'Slay ' + (id === 'brood' ? 'Thornback spiders' : 'the target')} (${s.n || 0}/${Q.need})`, done: s.s === 'ready' }); }
  }
  return out;
}
export const trackable = save => IDS.filter(id => { const s = stateOf(save, id); return s && s.s !== 'done'; }).concat(MQ.IDS.filter(id => { const s = MQ.stateOf(save, id); return s && s.s !== 'done'; }));
// the quest log: main chain (with chapters) first, then side quests; [{ id, n, kind, s, step, d, giver, tracked, chap }]
export function log(save) {
  const v = V(save), tr = v.tr || [], out = [];
  for (const id of MAIN) {
    if (QUESTS[id]) { const s = stateOf(save, id), Q = QUESTS[id]; if (!s) { if (unlocked(save, id)) out.push({ id, n: Q.n, kind: 'main', s: 'none', step: `Speak with ${NAMES[Q.giver]}.`, d: Q.d, giver: NAMES[Q.giver], chap: Q.chap }); continue; }
      out.push({ id, n: Q.n, kind: 'main', s: s.s, step: s.s === 'done' ? 'Completed.' : s.s === 'ready' ? `Return to ${NAMES[ret(Q)]}.` : midLine(save, id), d: Q.d, giver: NAMES[Q.giver], tracked: tr.includes(id), chap: Q.chap }); }
    else { const s = MQ.stateOf(save, id), Q = MQ.QUESTS[id]; const open2 = (stateOf(save, BOSS_UNLOCK) || {}).s === 'done' || (MQ.stateOf(save, 'brood') || {}).s === 'done';
      if (!s) { if (open2) out.push({ id, n: Q.n, kind: 'main', s: 'none', step: `Speak with ${NAMES[Q.giver]}.`, d: Q.d, giver: NAMES[Q.giver], chap: 4 }); continue; }
      out.push({ id, n: Q.n, kind: 'main', s: s.s, step: s.s === 'done' ? 'Completed.' : s.s === 'ready' ? `Return to ${NAMES[Q.giver]}.` : `${s.n || 0}/${Q.need}`, d: Q.d, giver: NAMES[Q.giver], tracked: tr.includes(id), chap: 4 }); }
  }
  for (const id of IDS.filter(i => QUESTS[i].kind === 'side')) { const s = stateOf(save, id), Q = QUESTS[id]; if (!s) continue;
    out.push({ id, n: Q.n, kind: 'side', s: s.s, step: s.s === 'done' ? outcome(save, id) : s.s === 'ready' ? `Return to ${NAMES[ret(Q)]}.` : midLine(save, id), d: Q.d, giver: NAMES[Q.giver], tracked: tr.includes(id) }); }
  return out;
}
export function outcome(save, id) { const s = stateOf(save, id) || {}, Q = QUESTS[id]; const o = (Q.choices || []).concat(Q.alts || []).find(c => c.id === s.c); return o ? 'Completed: ' + o.label.replace(/\s*\(.*\)$/, '') : 'Completed.'; }
// map / compass markers: the current target of every active quest, or its hand-in NPC
export function markers(save, npcPos = () => null) {
  const out = []; if (!ON) return out;
  for (const id of IDS) { const s = stateOf(save, id); if (!s || s.s === 'done') continue; const Q = QUESTS[id];
    if (s.s === 'ready') { const p = npcPos(ret(Q)); if (p) out.push({ q: id, x: p.x, z: p.z, label: Q.n }); continue; }
    const S2 = Q.steps[s.i || 0]; if (!S2) continue;
    if (S2.t === 'visit') out.push({ q: id, x: PLACES[S2.at].x, z: PLACES[S2.at].z, label: Q.n });
    else if (S2.t === 'talk') { const p = npcPos(S2.to); if (p) out.push({ q: id, x: p.x, z: p.z, label: Q.n }); }
    else if (S2.t === 'kill') { const w = S2.at ? PLACES[S2.at] : S2.of.includes('spider') ? poi('ravine') : poi('hideout'); out.push({ q: id, x: w.x, z: w.z, label: Q.n }); }
  }
  return out;
}

// ---------- dialogue trees: personality, gossip that reacts to the story, regard
// node: { line: string | ctx => string, opts: [{ label, to?, if?(ctx), rel?, once?, line? }] }. ctx = { save, hour, fame, night }
const night = c => c.night;
const tier = (c, id) => relOf(c.save, id) >= 3 ? 'friend' : relOf(c.save, id) <= -2 ? 'cold' : 'plain';
const did = (c, q) => (stateOf(c.save, q) || MQ.stateOf(c.save, q) || {}).s === 'done';
export const TALK = {
  hale: { greet: c => tier(c, 'hale') === 'friend' ? 'There\u2019s my right hand. Road quiet?' : night(c) ? 'Late rounds. Keep your blade sheathed inside the Crossing.' : 'Keep your blade sheathed inside the Crossing and we\u2019ll get on.',
    nodes: { root: [{ label: 'How long have you been warden?', to: 'self' }, { label: 'What\u2019s the news?', to: 'news' }],
      self: { line: 'Nine years. Three wardens before me died on that East Road. I intend to be the one that retires. My wife says that\u2019s the funniest thing I\u2019ve ever said.', opts: [{ label: 'You\u2019ll make it.', rel: 1, once: 'halecheer', line: 'From your mouth to the ember\u2019s ear.' }, { label: 'Back to business.', to: 'root' }] },
      news: { line: c => did(c, 'm8') ? 'News? Drovers on the road, sheep in the pens, and no spiders. Best news in nine years.' : did(c, 'm5') ? 'Greywatch is our best hope now. Isolde Varn has never lost that ravine.' : did(c, 'm2') ? 'Thorn seals. Someone is paying the Redcaps, and I mean to find out who.' : 'Drovers missing on the Tarn road, Redcaps bolder every week. Same as last week, only worse.', opts: [{ label: 'Back.', to: 'root' }] } } },
  wrenna: { greet: c => night(c) ? 'Fire\u2019s lit and the stew\u2019s still hot. Sit, before Aldous starts singing.' : tier(c, 'wrenna') === 'friend' ? 'Your usual corner\u2019s free, love.' : 'Welcome to the Gilded Acorn. Hot pot, cold cellar, and only some of the gossip is true.',
    nodes: { root: [{ label: 'Any rumours?', to: 'rumour' }, { label: 'Tell me about the Acorn.', to: 'acorn' }],
      rumour: { line: c => flag(c.save, 'ringsold') ? 'They say a certain widow\u2019s ring turned up on Corvin\u2019s table. You wouldn\u2019t know anything about that.' : flag(c.save, 'kitwatch') ? 'Kit\u2019s on the west gate now, proud as a rooster. Tobin hasn\u2019t smiled since.' : flag(c.save, 'songbrave') || flag(c.save, 'songtrue') ? 'Aldous sings your song every night. I\u2019ve heard it forty times. It\u2019s still good.' : 'Maudry\u2019s been crying at the mill again. Brannoc\u2019s short of pelts. And Corvin\u2019s jumpy, which means he owes someone.', opts: [{ label: 'Back.', to: 'root' }] },
      acorn: { line: 'My grandmother built it on the crossing of two roads and a stream. She said a tavern should be where people can\u2019t avoid it. She was right.', opts: [{ label: 'Best tavern in the vale.', rel: 1, once: 'wrennaflatter', line: 'Flattery gets you a second ladle. Just the one.' }, { label: 'Back.', to: 'root' }] } } },
  tobin: { greet: c => flag(c.save, 'kitwatch') ? 'You\u2019re the one who told Kit to join the watch. Horses are that way.' : 'Need to be somewhere fast? My horses know every road that has a name.',
    nodes: { root: [{ label: 'How are the horses?', to: 'horse' }],
      horse: { line: 'Seven in the stable and two that think they\u2019re dogs. The Redcaps took four this year. I\u2019d like them back, or the Redcaps buried. Either.', opts: [{ label: 'I\u2019ll see what I can do.', rel: 1, once: 'tobinhorse', line: 'Huh. People say that. You might mean it.' }, { label: 'Back.', to: 'root' }] } } },
  isolde: { greet: c => did(c, 'thornmother') ? 'The ravine is quiet. I do not trust quiet, but I will take it.' : 'Greywatch. We watch the ravine so the vale can sleep.',
    nodes: { root: [{ label: 'What is Greywatch?', to: 'gw' }],
      gw: { line: 'Forty soldiers, one tower, and a ravine that eats scouts. The crown forgot us twelve years ago. We did not forget the ravine.', opts: [{ label: 'You\u2019re not forgotten now.', rel: 1, once: 'isoldecheer', line: 'Hm. Prove it with a blade, not a sentence.' }, { label: 'Back.', to: 'root' }] } } },
  pell: { greet: () => 'I ride the tracks between Greywatch and the Crossing. Need a lift?', nodes: { root: [] } },
  maudry: { greet: c => flag(c.save, 'ringsold') ? 'I know where my ring went. Don\u2019t speak to me.' : relOf(c.save, 'maudry') >= 3 ? 'There\u2019s bread on the sill. Take two, you\u2019re thin.' : night(c) ? 'Go home, traveller. It\u2019s late.' : 'Mind the flour. It gets everywhere.',
    nodes: { root: [{ label: 'You run the mill alone?', to: 'mill', if: c => !flag(c.save, 'ringsold') }],
      mill: { line: 'Since Jory passed. Tilda helps with the market sacks and Brannoc mends the wheel when it cracks. The Crossing looks after its own. Mostly.', opts: [{ label: 'I\u2019m sorry about Jory.', rel: 1, once: 'maudrysorry', line: 'So am I. Every morning.' }, { label: 'Back.', to: 'root' }] } } },
  brannoc: { greet: c => tier(c, 'brannoc') === 'friend' ? 'Ah, my best customer. What have you broken?' : 'Hammer\u2019s hot. Buying, selling, or wasting my time?',
    nodes: { root: [{ label: 'Where did you learn the forge?', to: 'learn' }],
      learn: { line: 'In the war camps, east of the mountains. Ironhide smiths are worth three human ones, and I say that as a modest man.', opts: [{ label: 'You don\u2019t sound modest.', rel: 1, once: 'brannocjoke', line: 'Hah! No. No, I don\u2019t.' }, { label: 'Your work looks it.', rel: 1, once: 'brannocpraise', line: 'It does, doesn\u2019t it.' }, { label: 'Back.', to: 'root' }] } } },
  tilda: { greet: c => night(c) ? 'Stall\u2019s shut, but I\u2019ll sell you a potion if you\u2019re bleeding.' : 'Potions, arrows, rope, and the best gossip at half price. Buy something!',
    nodes: { root: [{ label: 'You\u2019re a long way from the tunnels.', to: 'home' }],
      home: { line: 'Gloomkin go where the trade is. Down there it\u2019s mushrooms and quarrels. Up here it\u2019s sunlight and quarrels. Sunlight sells better.', opts: [{ label: 'Fair point.', to: 'root' }] } } },
  aldous: { greet: c => flag(c.save, 'songbrave') || flag(c.save, 'songtrue') ? 'My muse! Sit, I\u2019ll sing it again.' : night(c) ? 'Ah, an audience! Sit, sit. The second verse is the good one.' : 'Aldous Reed, minstrel, scholar of crests, terrible at cards. And you are a story waiting to be sung.',
    nodes: { root: [{ label: 'Sing something.', to: 'sing' }, { label: 'Why Fernhollow?', to: 'why' }],
      sing: { line: '\u201cOh the drovers went out on the Tarn road at dawn, with their sheep and their song and their sorrow\u2026\u201d That\u2019s all I have. The rest has not happened yet.', opts: [{ label: 'Beautiful.', rel: 1, once: 'aldousclap', line: 'You have taste. Rare in a sword-carrier.' }, { label: 'Please stop.', rel: -1, once: 'aldousboo', line: 'Philistine.' }, { label: 'Back.', to: 'root' }] },
      why: { line: 'Every road in the vale crosses here, and every story walks one of them. Also Wrenna gives me a room for singing. Also I owe money in Ashwick.', opts: [{ label: 'Back.', to: 'root' }] } } },
  corvin: { greet: c => flag(c.save, 'corvinturned') ? 'Oh. The honest one. Watch has been at my stall all week, thanks to you.' : flag(c.save, 'corvinfriend') ? 'My saviour! Best prices for you, always.' : 'Corvin Sallow, peddler. Rare goods, fair prices, short questions.',
    nodes: { root: [{ label: 'Where do your goods come from?', to: 'goods' }],
      goods: { line: 'Here and there. Mostly there. Nothing that was nailed down, I promise you. Nothing heavy, anyway.', opts: [{ label: 'I\u2019ll be watching you.', rel: -1, once: 'corvinwarn', line: 'Everyone is. It\u2019s very tiring.' }, { label: 'I like a man with a flexible past.', rel: 1, once: 'corvinlike', line: 'Ha! You\u2019ll go far. Or at least, quickly.' }, { label: 'Back.', to: 'root' }] } } },
  kit: { greet: c => flag(c.save, 'kitwatch') ? 'West gate\u2019s mine tonight! Warden says I\u2019m a natural.' : flag(c.save, 'kitstable') ? 'Morning. Tobin\u2019s teaching me to shoe the grey.' : 'Hello! Are you a real adventurer? You have a real sword.',
    nodes: { root: [{ label: 'What do you do here?', to: 'job' }],
      job: { line: 'Muck out, brush down, feed, water, repeat. Tobin says it\u2019s honest work. It\u2019s also very smelly work.', opts: [{ label: 'Every hero starts somewhere.', rel: 1, once: 'kitcheer', line: 'Really? Where did you start?' }, { label: 'Back.', to: 'root' }] } } },
};
// greeting line for an NPC (talk view header)
export function greet(save, npc, ctx = {}) { const T = TALK[npc]; if (!T) return null; const c = { save, night: !!ctx.night, hour: ctx.hour || 12, fame: ctx.fame || 0 }; return typeof T.greet === 'function' ? T.greet(c) : T.greet; }
// chat options for a node (root by default): [{ id, label }] ids are 'n:<node>' or 'o:<node>:<i>'
export function chat(save, npc, node = 'root', ctx = {}) {
  const T = TALK[npc]; if (!T || !ON) return { line: null, opts: [] }; const c = { save, night: !!ctx.night };
  if (node === 'root') return { line: null, opts: (T.nodes.root || []).map((o, i) => ({ o, i })).filter(({ o }) => !o.if || o.if(c)).map(({ o, i }) => ({ id: `o:root:${i}`, label: o.label })) };
  const N = T.nodes[node]; if (!N) return { line: null, opts: [] };
  return { line: typeof N.line === 'function' ? N.line(c) : N.line, opts: N.opts.map((o, i) => ({ id: `o:${node}:${i}`, label: o.label })).filter((o, i) => !N.opts[i].once || !flag(save, N.opts[i].once) || !N.opts[i].rel) };
}
// pick a chat option: returns { node, line, rel }
export function chatPick(save, npc, id, ctx = {}) {
  const T = TALK[npc], m = /^o:(\w+):(\d+)$/.exec(id); if (!T || !m) return { node: 'root', line: null, rel: 0 };
  const list = m[1] === 'root' ? T.nodes.root : (T.nodes[m[1]] || {}).opts || [], o = list[+m[2]]; if (!o) return { node: 'root', line: null, rel: 0 };
  let d = 0; if (o.rel && !(o.once && flag(save, o.once))) { rel(save, npc, o.rel); d = o.rel; if (o.once) st(save).fl[o.once] = 1; }
  if (o.to) { const v = chat(save, npc, o.to, ctx); return { node: o.to, line: v.line, rel: d }; }
  return { node: m[1], line: o.line || null, rel: d };
}
// vendors give better prices to people who like you: multiplier on buy prices (sell is the inverse)
export const priceMul = (save, npc) => { const r = relOf(save, npc) + (npc === 'corvin' && flag(save, 'corvinfriend') ? 2 : 0); return Math.max(.8, Math.min(1.2, 1 - r * .04)); };
