import { wardrobeModel, wardrobeWire } from './wardrobe-catalog.mjs';
export { getWardrobeModel as getPlayerModel } from './wardrobe-state.mjs';
// Legacy model and wire identifiers remain readable for old clients and peers.
export const PLAYER_MODELS = Object.freeze([
  Object.freeze({ id: 'hover-mage', label: 'Hover Mage' }),
  Object.freeze({ id: 'gas-mask-guy', label: 'Gas Mask Guy' })
]);
export const DEFAULT_PLAYER_MODEL = 'hover-mage';
export const isPlayerModel = id => PLAYER_MODELS.some(m => m.id === id) || Boolean(wardrobeModel(id));
export const playerModelOr = (id, fallback = DEFAULT_PLAYER_MODEL) => isPlayerModel(id) ? id : fallback;
export const modelToWire = id => wardrobeModel(id)?.wire || (id === 'gas-mask-guy' ? 'g' : 'm');
export const modelFromWire = code => wardrobeWire(code)?.id || (code === 'g' ? 'gas-mask-guy' : DEFAULT_PLAYER_MODEL);
