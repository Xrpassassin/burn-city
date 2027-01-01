export const BASIC_MODEL = 'human';
export const SKIN_PRICE_DROPS = 2000000;
export const HUMAN_SKIN_TONES = Object.freeze(['Light', 'Medium', 'Deep']);
export const HUMAN_BODIES = Object.freeze({ m: 'Masculine', f: 'Feminine' });
export const FREE_HUMAN_LOOKS = Object.freeze(Object.keys(HUMAN_BODIES).flatMap(sex =>
  HUMAN_SKIN_TONES.map((tone, skin) => {
    const legacy = sex === 'm' && skin === 0;
    return Object.freeze({ id: legacy ? BASIC_MODEL : `human-${sex}-${skin}`,
      wire: legacy ? 'h' : `h${sex}${skin}`, label: `Human · ${HUMAN_BODIES[sex]} · ${tone}`, sex, skin, race: BASIC_MODEL });
  })
));
export const freeHumanLook = id => FREE_HUMAN_LOOKS.find(look => look.id === id);
// Free wolf looks: Mini Shini's obsidian-circuit Fire Wolf and the Firekeeper Wolf. Free for everyone (no shop item).
export const FREE_WOLF_LOOKS = Object.freeze([
  Object.freeze({ id: 'fire-wolf', label: 'Fire Wolf', wire: 'fwf', wolf: true }),
  Object.freeze({ id: 'firekeeper-wolf', label: 'Firekeeper Wolf', wire: 'fkw', wolf: true }),
  Object.freeze({ id: 'king-589', label: '589 Protocol King', wire: 'k89', wolf: true })
]);
export const freeWolfLook = id => FREE_WOLF_LOOKS.find(look => look.id === id);
export const freeLook = id => freeHumanLook(id) || freeWolfLook(id);
const WARDROBE_BASE = Object.freeze([
  ...FREE_HUMAN_LOOKS,
  { id: 'ashenborn', label: 'Ashenborn', wire: 'ash' },
  { id: 'stonefolk', label: 'Stonefolk', wire: 'sto' },
  { id: 'wildkin', label: 'Wildkin', wire: 'wil' },
  { id: 'gloomkin', label: 'Gloomkin', wire: 'glo' },
  { id: 'ironhide', label: 'Ironhide', wire: 'iro' },
  { id: 'skyborn', label: 'Skyborn', wire: 'sky' },
  { id: 'emberkin', label: 'Emberkin', wire: 'emb' }
].map(Object.freeze));
export const WARDROBE = Object.freeze([...WARDROBE_BASE, ...FREE_WOLF_LOOKS]);
export const wardrobeModel = id => WARDROBE.find(look => look.id === id);
export const wardrobeWire = wire => WARDROBE.find(look => look.wire === wire);
export const wardrobeItem = id => 'character_' + id;
export const OWNER_LOOK = Object.freeze({ id: 'hover-mage', label: 'Hover Mage', wire: 'm' });
export const selectableLook = id => id === OWNER_LOOK.id ? OWNER_LOOK : wardrobeModel(id);
