export const BASIC_MODEL = 'human';
export const SKIN_PRICE_DROPS = 2000000;
export const WARDROBE = Object.freeze([
  { id: BASIC_MODEL, label: 'Basic human', wire: 'h' },
  { id: 'ashenborn', label: 'Ashenborn', wire: 'ash' },
  { id: 'stonefolk', label: 'Stonefolk', wire: 'sto' },
  { id: 'wildkin', label: 'Wildkin', wire: 'wil' },
  { id: 'gloomkin', label: 'Gloomkin', wire: 'glo' },
  { id: 'ironhide', label: 'Ironhide', wire: 'iro' },
  { id: 'skyborn', label: 'Skyborn', wire: 'sky' },
  { id: 'emberkin', label: 'Emberkin', wire: 'emb' }
].map(Object.freeze));
export const wardrobeModel = id => WARDROBE.find(look => look.id === id);
export const wardrobeWire = wire => WARDROBE.find(look => look.wire === wire);
export const wardrobeItem = id => 'character_' + id;
export const OWNER_LOOK = Object.freeze({ id: 'hover-mage', label: 'Hover Mage', wire: 'm' });
export const selectableLook = id => id === OWNER_LOOK.id ? OWNER_LOOK : wardrobeModel(id);
