import { wardrobeModel, wardrobeWire, BASIC_MODEL, OWNER_LOOK } from './wardrobe-catalog.mjs';
export { getWardrobeModel as getPlayerModel } from './wardrobe-state.mjs';
// Legacy model and wire identifiers remain readable for old clients and peers.
export const PLAYER_MODELS = Object.freeze([
  Object.freeze({ id: 'hover-mage', label: 'Hover Mage' }),
  Object.freeze({ id: 'gas-mask-guy', label: 'Gas Mask Guy' })
]);
export const DEFAULT_PLAYER_MODEL = 'hover-mage';
export const isPlayerModel = id => PLAYER_MODELS.some(m => m.id === id) || Boolean(wardrobeModel(id));
export const playerModelOr = (id, fallback = DEFAULT_PLAYER_MODEL) => isPlayerModel(id) ? id : fallback;
export const modelToWire = id => id === OWNER_LOOK.id ? OWNER_LOOK.wire : wardrobeModel(id)?.wire || 'h';
export const modelFromWire = code => code === OWNER_LOOK.wire ? OWNER_LOOK.id : wardrobeWire(code)?.id || BASIC_MODEL;
