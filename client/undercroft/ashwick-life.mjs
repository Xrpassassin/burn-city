// Ashwick's people: day schedules (work, inn, home/sleep), greetings that react to race and fame,
// and gossip about what the player has done. Pure data + functions so it can be tested in Node.
// Original writing. Progression is read from the local save only; nothing here writes it.
export const TOWN = { x: -180, z: -80 };
export const INN = { x: -200, z: -56 };

// spot offsets are relative to TOWN; inn seats relative to INN; homes are door fronts (indoors = hidden while asleep)
export const FOLK = [
  { id: 'millie', n: 'Millie', role: 'herb-seller', look: { race: 'human', sex: 'f', skin: 1, hair: 1, hairCol: 1, armor: 'ragged_robe' },
    work: [4, 3], home: [18, -14], seat: [-3, 2], wake: 6, toInn: 18, sleep: 22 },
  { id: 'harl', n: 'Harl', role: 'miller', look: { race: 'human', sex: 'm', skin: 2, hair: 0, hairCol: 0, armor: 'leather_cuirass' },
    work: [-8, -2], home: [-22, 10], seat: [3, 2], wake: 5.5, toInn: 19, sleep: 23 },
  { id: 'odran', n: 'Odran', role: 'keeper of the Pale Hart', look: { race: 'stonefolk', sex: 'm', skin: 3, hair: 0, hairCol: 2, armor: 'leather_cuirass' },
    work: null, home: null, seat: [0, -3], wake: 6, toInn: 6, sleep: 24.5, innWork: true },
  { id: 'brenna', n: 'Brenna', role: 'smith', look: { race: 'ironhide', sex: 'f', skin: 2, hair: 2, hairCol: 0, armor: 'leather_cuirass' },
    work: [10, -12], home: [24, 4], seat: [-4, -2], wake: 6.5, toInn: 19.5, sleep: 22.5 },
  { id: 'tamsin', n: 'Tamsin', role: 'watchwoman', look: { race: 'skyborn', sex: 'f', skin: 0, hair: 3, hairCol: 1, armor: 'leather_cuirass' },
    patrol: [[-14, 16], [16, 16], [16, -18], [-14, -18]], home: [-26, -16], seat: [4, -2], wake: 7, toInn: 21, sleep: 2.5 },
];

const inRange = (h, a, b) => a <= b ? h >= a && h < b : h >= a || h < b;   // wraps midnight
const wrap = h => ((h % 24) + 24) % 24;

// Where a villager is at `hour`: { act: 'work'|'patrol'|'inn'|'sleep', x, z, visible }
export function scheduleAt(f, hour) {
  const h = wrap(hour), sleepAt = wrap(f.sleep);
  const awake = inRange(h, f.wake, sleepAt);
  if (!awake) {
    if (f.innWork || !f.home) return { act: 'sleep', x: INN.x + f.seat[0], z: INN.z + f.seat[1], visible: false };
    return { act: 'sleep', x: TOWN.x + f.home[0], z: TOWN.z + f.home[1], visible: false };
  }
  if (f.innWork || inRange(h, f.toInn, sleepAt)) return { act: 'inn', x: INN.x + f.seat[0], z: INN.z + f.seat[1], visible: true };
  if (f.patrol) {
    const loop = f.patrol, seg = (h * 6) % loop.length, i = Math.floor(seg), k = seg - i, a = loop[i], b = loop[(i + 1) % loop.length];
    return { act: 'patrol', x: TOWN.x + a[0] + (b[0] - a[0]) * k, z: TOWN.z + a[1] + (b[1] - a[1]) * k, visible: true };
  }
  return { act: 'work', x: TOWN.x + f.work[0], z: TOWN.z + f.work[1], visible: true };
}

// Fame from the local save: deeds the village would plausibly hear about.
export function fameOf(save) {
  const s = save || {}, ruin = s.ruin || {}, kills = (s.hero && s.hero.kills) || {}, q = s.quests || {}, w = s.world || {};
  let f = 0;
  const totalKills = Object.values(kills).reduce((a, b) => a + (+b || 0), 0);
  f += Math.min(20, totalKills);
  if (ruin.solved) f += 5;
  if (ruin.slain) f += 25;
  if (s.tutorial && s.tutorial.done && !s.tutorial.skipped) f += 5;
  if (q.lumen && q.lumen.s === 'done') f += 10;
  if (w.campCleared) f += 15;
  for (const [, v] of Object.entries(s.ashwick || {})) if (v && v.s === 'done') f += 8;
  f += Object.keys(w.discovered || {}).length;
  return f;
}
export const fameTier = f => f >= 45 ? 'hero' : f >= 18 ? 'known' : 'stranger';

const RACE_NOTE = {
  human: null,
  ashenborn: 'Ash on your skin and fire in your eyes. Ashenborn don\u2019t often come this far west.',
  stonefolk: 'A stonefolk! Mind the low beams in the Pale Hart, friend.',
  wildkin: 'Wildkin, is it? Keep your hounds out of Harl\u2019s grain.',
  gloomkin: 'Gloomkin walk soft. I\u2019ll keep a lamp lit for you.',
  ironhide: 'Ironhide. Brenna will want a look at whatever forged you.',
  skyborn: 'Skyborn. You must find our little vale cramped after the high places.',
  emberkin: 'Emberkin. Mind the thatch.',
};
const OPEN = {
  stranger: ['Morning.', 'Another one out of the ruin road.', 'Hm. A stranger.'],
  known: ['Ah, you again. Word travels.', 'Well met, wanderer.', 'Good to see you on your feet.'],
  hero: ['There they are \u2014 the one from the ruin!', 'Ashwick owes you a drink.', 'Mind if I say I knew you when?'],
};
const NIGHT = ['Late to be walking about.', 'The Pale Hart\u2019s still open, if you want a fire.'];

// pick is deterministic per (npc, day) so the same person doesn't change their mind every click
function pick(arr, seed) { return arr[Math.abs(seed | 0) % arr.length]; }
function seedOf(id, day) { let h = day * 31 | 0; for (const c of id) h = (h * 33 + c.charCodeAt(0)) | 0; return h; }

export function greeting(f, { race = 'human', fame = 0, hour = 12, day = 0 } = {}) {
  const tier = fameTier(fame), s = seedOf(f.id, day), night = !inRange(wrap(hour), 6, 20.5);
  const parts = [night && tier === 'stranger' ? pick(NIGHT, s) : pick(OPEN[tier], s)];
  if (RACE_NOTE[race] && (tier !== 'hero' || (s & 1))) parts.push(RACE_NOTE[race]);
  return parts.join(' ');
}

// Gossip: lines about the player's deeds (most notable first), then village chatter.
export function gossip(save, { day = 0, id = 'x' } = {}) {
  const s = save || {}, ruin = s.ruin || {}, w = s.world || {}, kills = (s.hero && s.hero.kills) || {}, d = w.discovered || {};
  const out = [];
  if (ruin.slain) out.push('They say the Hollow King is dust now. Someone walked out of Vael Ithren with his crown-light in their pack.');
  else if (ruin.boss) out.push('Folk heard a roar from under the hill. Whatever sleeps in Vael Ithren is awake.');
  if (w.campCleared) out.push('The reavers at Hollow Ford are gone. Harl swears he\u2019ll take the east road to market again.');
  else if (d.camp) out.push('You\u2019ve seen the camp at Hollow Ford, then. Smoke every night. Don\u2019t go alone.');
  if (ruin.solved) out.push('Old Ossia\u2019s glyph-gate is open, they say. Three stones, all burning at once.');
  const undead = (kills.skeleton || 0) + (kills.draugr || 0) + (kills.wraith || 0);
  if (undead >= 10) out.push(`Tamsin counted the bones on the road. ${undead} risen dead, put back to rest.`);
  if (d.waystone) out.push('The waystone hums when you pass. It never did that for me.');
  if (d.mirror) out.push('Fog sits on Mirrorwater most mornings. Fishermen say the lake remembers faces.');
  const chatter = [
    'Brenna\u2019s been at the forge since before dawn. Something big ordered from the east.',
    'Odran waters the ale. Don\u2019t tell him I said so.',
    'Rain\u2019s coming. My knee\u2019s never wrong.',
    'There was a light in the old shrine last night. Nobody tends it anymore.',
  ];
  out.push(pick(chatter, seedOf(id, day)));
  return out;
}
