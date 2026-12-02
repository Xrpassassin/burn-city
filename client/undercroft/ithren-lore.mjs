// Ithren lore and loot for Dawnmere Vale: readable books and notes, containers you open, and the
// physical drop helpers. Pure data + functions (Node-testable). All writing is original.
// State: save.world.opened[id] (containers) and save.lore[id] (books read). Local save only.
import { POIS } from './dawnmere-gen.mjs';
import { GROTTOS } from './vale-life.mjs';
const P = id => POIS.find(p => p.id === id);
const at = (id, dx, dz) => ({ x: P(id).x + dx, z: P(id).z + dz });

export const BOOKS = {
  mossback: { n: 'Scratched on the Mossback stones', kind: 'note', where: 'Mossback Grotto', pages: ['The spiders came after the lumen-miners left. They like the warmth the stones still keep.', 'Under it, smaller: \u201cWe hid the payroll in the dry corner. Whoever finds it, drink to the Mossback crew.\u201d'] },
  barrow: { n: 'Barrow-Thane\u2019s Tablet', kind: 'note', where: 'Hollow Barrow', pages: ['HERE LIES ULF, THANE OF THE EAST FORD, WHO HELD THE BRIDGE NINE DAYS AGAINST THE SEA-RAIDERS.', 'A newer scrawl: \u201cHe did not stay lying. When the Heartstone dimmed, the barrow doors opened from the inside.\u201d'] },
  foxglove: { n: 'A Hunter\u2019s Tally', kind: 'note', where: 'Foxglove Hollow', pages: ['Seven wolves this winter, two of them as big as ponies. Greyjaw is the worst. He does not hunt alone, and he does not forget a face.', 'Left my good bow in the hollow when the pack came. If you find it, it\u2019s yours. I\u2019m done with the marches.'] },
  lumenwrights: { n: 'The Lumenwrights of Vael Ithren', kind: 'book', where: 'The Pale Hart', pages: [
    'Before the Hollow King, Vael Ithren was a city of lamps. Its lumenwrights grew light in stone the way farmers grow barley: slowly, by patience and by song.',
    'Every hall had its lumen, and every lumen had a keeper who knew its name. The greatest of them, the Heartstone, hung above the throne and lit the whole Undercroft.',
    'When King Vaelor grew old he feared the dark more than death. He bound himself to the Heartstone, so that neither would ever go out. The stone dimmed. The king did not die. The keepers called him hollow, and fled up the Ember Stair.' ] },
  notice: { n: 'Notice on the Ashwick well', kind: 'note', where: 'Ashwick', pages: [
    'BY ORDER OF THE WATCH. The east road past Hollow Ford is closed after dusk. Do not speak to anything in old mail that walks the ford. It is not your cousin. \u2014 Tamsin, for the Ashwick watch.',
    'Below, in a different hand: \u201cLost: one grey goat, answers to Biscuit. Reward from Harl at the mill.\u201d' ] },
  reaver: { n: 'Reaver\u2019s Journal', kind: 'note', where: 'Hollow Ford Camp', pages: [
    'Day 9. The ford is ours. Good water, good ambush. Brannoc says the farmers will pay to cross.',
    'Day 14. Found a lamp in the mud, old work, hart on the handle. It glows when nobody looks at it. Brannoc wants to sell it in the east.',
    'Day 15. Brannoc didn\u2019t wake. Nor did the others. I hear them walking at night, and they keep calling my name.' ] },
  prayer: { n: 'A Pilgrim\u2019s Prayer', kind: 'note', where: 'Wayside Shrine', pages: [
    'Ember, small and stubborn, keep the road. Keep the traveller warm and the dead asleep. Keep a little light for those still under the hill.',
    'Scratched under the prayer: \u201cThe ember was lit by the last lumenwright to climb out. She said it would burn as long as one keeper lived.\u201d' ] },
  stair: { n: 'Inscription at the Ember Stair', kind: 'note', where: 'Mouth of Vael Ithren', pages: [
    'Carved over the stair, worn almost smooth: WHO CLIMBS TOWARD THE LIGHT CARRIES IT.',
    'Lower, newer and rougher: \u201cTwelve went down to tend the lamps. One came up. \u2014 I.\u201d' ] },
  waystone: { n: 'Rubbing from the Dawnmere Waystone', kind: 'note', where: 'Dawnmere Waystone', pages: [
    'The waystones were raised by the lumenwrights to carry light between the halls and the surface. A traveller who touches one is remembered by all the others.',
    'The stone names the places it knows: the Stair, the Shrine, Ashwick, the Ford, and a sixth name that has been chiselled away.' ] },
};

// world placements: kind 'book' (read) or a container (open). Offsets keep them on open ground near each place.
export const PLACES = [
  { id: 'lumenwrights', kind: 'book', ...at('inn', -3, -4) },
  { id: 'notice', kind: 'book', ...at('ashwick', 2, 4) },
  { id: 'reaver', kind: 'book', ...at('camp', -5, -2) },
  { id: 'prayer', kind: 'book', ...at('shrine', -4, 4) },
  { id: 'stair', kind: 'book', ...at('mouth', 6, -10) },
  { id: 'waystone', kind: 'book', ...at('waystone', 5, 4) },
  ...GROTTOS.map(g => ({ id: { g0: 'mossback', g1: 'barrow', g2: 'foxglove' }[g.id], kind: 'book', x: g.x + 3, z: g.z - 3 })),
  { id: 'forge_crate', kind: 'crate', n: 'Forge crate', ...at('ashwick', 13, -15) },
  { id: 'mill_sack', kind: 'sack', n: 'Flour sack', ...at('ashwick', -11, -5) },
  { id: 'inn_barrel', kind: 'barrel', n: 'Ale barrel', ...at('inn', 6, 3) },
  { id: 'camp_chest', kind: 'chest', n: 'Reaver strongbox', ...at('camp', 3, 6) },
  { id: 'shrine_box', kind: 'crate', n: 'Offering box', ...at('shrine', 4, 4) },
  { id: 'ford_barrel', kind: 'barrel', n: 'Waterlogged barrel', ...at('camp', -9, 7) },
];

export const LOOT = {
  forge_crate: { gold: 12, items: [['lockpick', 3]] },
  mill_sack: { gold: 6, items: [['potion_hp', 1]] },
  inn_barrel: { gold: 0, items: [['potion_mp', 1], ['potion_hp', 1]] },
  camp_chest: { gold: 40, items: [['lumen_shard', 1], ['potion_hp', 2]] },
  shrine_box: { gold: 8, items: [['potion_mp', 1]] },
  ford_barrel: { gold: 3, items: [['arrows', 12]] },
};

export const isOpened = (save, id) => !!(save.world && save.world.opened && save.world.opened[id]);
// open a container once: returns { gold, items } or null if already opened
export function openContainer(save, id) {
  if (!LOOT[id] || isOpened(save, id)) return null;
  save.world = save.world || {}; save.world.opened = save.world.opened || {}; save.world.opened[id] = true;
  const L = LOOT[id]; return { gold: L.gold, items: L.items.map(([i, q]) => [i, q]) };
}
export function read(save, id) { if (!BOOKS[id]) return null; save.lore = save.lore || {}; const first = !save.lore[id]; save.lore[id] = true; return { ...BOOKS[id], id, first }; }
export const loreRead = save => Object.keys(BOOKS).filter(id => save.lore && save.lore[id]);

// physical drops: a launch arc for a dropped bundle (deterministic with a seed for tests)
export function dropArc(seed = Math.random()) { const a = seed * Math.PI * 2, sp = 1.6 + (seed * 7 % 1) * 1.2; return { vx: Math.cos(a) * sp, vy: 3.6, vz: Math.sin(a) * sp }; }
// integrate one bundle step; returns true once it has come to rest on the ground
export function stepDrop(d, dt, groundY) {
  if (d.rest) return true;
  d.vy -= 14 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
  if (d.y <= groundY) { d.y = groundY; if (Math.abs(d.vy) < 1.4) { d.vx = d.vz = d.vy = 0; d.rest = true; } else { d.vy = -d.vy * .35; d.vx *= .5; d.vz *= .5; } }
  return !!d.rest;
}
