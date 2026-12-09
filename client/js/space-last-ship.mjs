import { FLEET_HULLS } from './space-fleet-core.mjs';
import { createMarketState, fitItem } from '../space/pilot-market.mjs';

export const FRONTIER_SAVE = 'burn-city.orbital-frontier.v1';
const idOrNull = id => typeof id === 'string' && FLEET_HULLS.includes(id) ? id : null;
const owned = (market, id) => !!id && (id === 'cb1' || market?.inventory?.[id] === 1);

export function readFrontierSave(storage) {
  try {
    const v = JSON.parse(storage.getItem(FRONTIER_SAVE) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

// Older saves have only the fitted hull. If the previously flown hull has since
// been sold, use an owned fitted hull or the stock CB1, not a cosmetic claim.
export function airportHull(save) {
  const m = save?.market, last = idOrNull(save?.lastFlownShip), fitted = idOrNull(m?.ship);
  const usual = owned(m, fitted) ? fitted : 'cb1';
  if (!owned(m, last) || !last || usual === last) return usual;
  // A smaller saved hull may no longer be able to carry what was loaded
  // after the player docked. Never discard cargo just to restore a model.
  return fitItem(createMarketState(m),last).ok ? last : usual;
}

export function markFlown(storage, id) {
  const save = readFrontierSave(storage);
  const hull = idOrNull(id);
  if (!owned(save.market, hull) || save.lastFlownShip === hull) return false;
  try {
    storage.setItem(FRONTIER_SAVE, JSON.stringify({ ...save, lastFlownShip: hull }));
    return true;
  } catch { return false; }
}

export function preserveFlown(save, market, wing) {
  const id = idOrNull(save?.lastFlownShip);
  return { ...save, market, wing, ...(owned(market, id) ? { lastFlownShip: id } : { lastFlownShip: undefined }) };
}

export function closeToShip(camera, ship, alreadyNear = false) {
  if (!camera || !ship) return false;
  const distance = (camera.x - ship.x) ** 2 + (camera.y - ship.y) ** 2 + (camera.z - ship.z) ** 2;
  const limit = alreadyNear ? 235 : 170;
  return distance <= limit * limit;
}
