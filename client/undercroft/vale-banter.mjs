// Fernhollow small talk (Dec 5, 2026 polish): a few short lines per named townsperson that react to the time of day and to how
// far the Thorn Writ has gone. Used for the barks they call out as you pass, and for "How goes it?" in the talk view (and as
// the fallback whenever free talk has no model behind it). Pure data + functions, Node-tested in vale-banter.test.mjs.
import * as VS from './vale-story.mjs';
import * as MQ from './vale-quests.mjs';

// time of day buckets (game hours): m 5-11, d 11-17, e 17-21, n 21-5
export const bucket = h => { const x = ((h % 24) + 24) % 24; return x >= 5 && x < 11 ? 'm' : x < 17 && x >= 11 ? 'd' : x >= 17 && x < 21 ? 'e' : 'n'; };
const done = (save, q) => ((VS.stateOf(save, q) || MQ.stateOf(save, q) || {}).s === 'done');
// story stage 0..4: 0 drovers missing, 1 thorn seals found (m2), 2 Grimjaw's ledger read (m5), 3 the Thornmother slain, 4 dawn over Fernhollow (m8)
export function stageOf(save) { return done(save, 'm8') ? 4 : done(save, 'thornmother') ? 3 : done(save, 'm5') ? 2 : done(save, 'm2') ? 1 : 0; }

// t: one line per time bucket; s: lines by story stage (the highest stage at or below the current one is used)
export const LINES = {
  hale: { t: { m: 'Morning. Gates open at first light, close at the last.', d: 'Eyes on the road. The Redcaps like a busy market day.', e: 'Changing the watch soon. Then an ale, if the vale allows.', n: 'Late to be wandering. Keep to the lamplight.' },
    s: ['Three drovers gone on the Tarn road. I want them found.', 'Thorn seals on Redcap letters. Someone is paying them.', 'Greywatch knows now. Isolde will not sit on this.', 'The ravine is quiet. First time in nine years.', 'Fernhollow owes you a debt. I keep a ledger too.'] },
  wrenna: { t: { m: 'Bread\u2019s in the oven. Come back in an hour.', d: 'Quiet before the evening rush. Sit while you can.', e: 'Stew\u2019s on and the fiddle\u2019s tuned. Mostly.', n: 'Last call was an hour ago. I\u2019m only pouring for friends.' },
    s: ['Drovers drank here the night before they vanished.', 'Everyone\u2019s whispering about those thorn seals.', 'Soldiers from Greywatch? In my tavern? Bless us.', 'They\u2019re singing about the Thornmother already. Badly.', 'Drinks are on the house for you. One drink.'] },
  tobin: { t: { m: 'Feed first, brush second, gossip never.', d: 'Grey mare threw a shoe again. Third time this month.', e: 'Horses are settled. Now me.', n: 'Stable\u2019s shut. The horses are sleeping, unlike me.' },
    s: ['The Redcaps took four of my horses this year.', 'Thorn seals, Hale says. Thorn or no, I want my horses.', 'Greywatch riders came through. Good horses. Tired.', 'Roads are safe enough to ride at dusk again.', 'Pick of the stable is yours. Not the grey. The grey bites.'] },
  maudry: { t: { m: 'The wheel turns before the sun. Jory always said so.', d: 'Flour on everything. I\u2019ve stopped minding.', e: 'Market\u2019s done. My feet are done.', n: 'I don\u2019t sleep much since Jory. The mill talks at night.' },
    s: ['Grain carts don\u2019t come down the Tarn road anymore.', 'Thorn letters. Jory would have known what they meant.', 'Soldiers buy a lot of bread. I\u2019m not complaining.', 'The carts are back on the Tarn road. Jory would be glad.', 'I baked you a loaf. Don\u2019t tell the others.'] },
  brannoc: { t: { m: 'Forge takes an hour to wake. Like me.', d: 'Hear that? Good steel sings. Bad steel whines.', e: 'Quenching the last of the day. Mind the steam.', n: 'Fire\u2019s banked. Come back when I\u2019ve had my sleep.' },
    s: ['Everyone wants a blade and nobody wants to pay.', 'Redcap blades are cheap iron. Thorn-sealed or not.', 'Greywatch ordered forty spearheads. Forty!', 'Spider silk makes a fine grip wrap, did you know?', 'Your name is on my wall. Best customer of the year.'] },
  tilda: { t: { m: 'Early! The best prices go to early birds. And worms.', d: 'Potions, arrows, lockpicks. Lockpicks are for locksmiths. Officially.', e: 'Packing up. Buy something so I don\u2019t have to carry it.', n: 'Shop\u2019s shut. Unless you\u2019re bleeding. Are you bleeding?' },
    s: ['Nobody buys arrows when the roads are closed. They should.', 'Thorn seals? I could sell those. I won\u2019t. Probably.', 'Soldiers! Soldiers buy everything twice.', 'Spider-silk thread is all the rage in Ashwick now.', 'My best customer! Ten percent off, and I mean it this time.'] },
  aldous: { t: { m: 'Too early for verse. The muse sleeps late.', d: 'I\u2019m writing a ballad. It needs a hero. Hmm.', e: 'The Acorn awaits! Second verse is the good one.', n: 'Hush. The best songs are written at this hour.' },
    s: ['A song needs an ending. The drovers don\u2019t have one yet.', 'Thorn and wax, wax and thorn. Rhymes with nothing.', 'I\u2019m composing a march for Greywatch. They hate it.', 'The Ballad of the Thornmother. Fourteen verses so far.', 'You\u2019re in my song now. Don\u2019t blame me for the rhymes.'] },
  corvin: { t: { m: 'Morning. I\u2019m not here. You haven\u2019t seen me.', d: 'Rare goods! Fair prices! Questions cost extra.', e: 'Business is better after dark. For some businesses.', n: 'Can\u2019t sleep. Debts are louder at night.' },
    s: ['Bad roads are bad for honest trade. Also the other kind.', 'Thorn seals? Never seen one. Never. Why?', 'Soldiers everywhere. Very bad for business.', 'Trade\u2019s up. Even mine. Especially mine.', 'You\u2019ve done well, friend. Remember who sold you things.'] },
  kit: { t: { m: 'Mucked out three stalls already!', d: 'One day I\u2019ll have a sword like yours.', e: 'Tobin says I can ride the grey tomorrow. Maybe.', n: 'I\u2019m not out late. I\u2019m guarding. Sort of.' },
    s: ['Are the drovers dead? Tobin won\u2019t say.', 'Thorn letters! Like in Aldous\u2019s songs!', 'I saw a real Greywatch soldier! She had a scar!', 'You killed a giant spider! Was it really giant?', 'When I grow up I want to be you. Or Hale. Mostly you.'] },
  isolde: { t: { m: 'Dawn watch. The ravine is loudest now.', d: 'Drill, patrol, drill. A quiet day is a good day.', e: 'Torches up on the wall. The brood moves at dusk.', n: 'I don\u2019t sleep when the ravine is awake.' },
    s: ['Greywatch watches. That is all we do.', 'Greywatch watches. That is all we do.', 'Hale\u2019s letter changes things. We march soon.', 'The brood is broken. My soldiers can sleep.', 'Fernhollow and Greywatch, one shield. Well done.'] },
  pell: { t: { m: 'First run of the day. Hop on.', d: 'Tracks are clear. Mostly.', e: 'Last run before dark.', n: 'No runs at night. Spiders.' },
    s: ['Greywatch and back, every day.', 'Greywatch and back, every day.', 'Carrying soldiers now. Heavier than letters.', 'No spiders on the tracks lately. Strange feeling.', 'You\u2019re the one, aren\u2019t you? Ride\u2019s free.'] },
};
export const IDS = Object.keys(LINES);

// a quiet line for the talk view ("How goes it?"): stage first (it is news), then the time of day; seeded so it does not
// change on every click inside one conversation
export function smallTalk(save, npc, hour, seed = 0) {
  const L = LINES[npc]; if (!L) return null; const st = stageOf(save), s = L.s[Math.min(st, L.s.length - 1)], t = L.t[bucket(hour)];
  return (seed & 1) ? t + ' ' + s : s + ' ' + t;
}
// a bark called out as the hero passes (one short line): mixes time and story, never the same twice in a row
export function bark(save, npc, hour, last = '', r = Math.random) {
  const L = LINES[npc]; if (!L) return null; const st = stageOf(save), pool = [L.t[bucket(hour)], L.s[Math.min(st, L.s.length - 1)]].filter(x => x && x !== last);
  return pool.length ? pool[Math.floor(r() * pool.length) % pool.length] : null;
}
// context for free talk: what the townsperson knows right now (sent to the server as short codes, never free text)
export function talkContext(save, npc, hour) { return { h: Math.max(0, Math.min(23, Math.floor(((hour % 24) + 24) % 24))), st: stageOf(save), rel: Math.max(-5, Math.min(5, Math.round(VS.relOf ? VS.relOf(save, npc) : 0))) }; }
