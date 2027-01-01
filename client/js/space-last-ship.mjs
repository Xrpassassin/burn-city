import { FLEET_HULLS } from './space-fleet-core.mjs';
import { createMarketState, fitItem } from '../space/pilot-market.mjs';
import { guardStorage } from './safe-save-core.mjs';   // validated saves + backup slot (Jan 1, 2027)

export const FRONTIER_SAVE = 'burn-city.orbital-frontier.v1';
const idOrNull = id => typeof id === 'string' && FLEET_HULLS.includes(id) ? id : null;
const owned = (market, id) => !!id && (id === 'cb1' || market?.inventory?.[id] === 1);

export function readFrontierSave(storage) {
  storage = guardStorage(storage);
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
  storage = guardStorage(storage);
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

// ---- ship choice persistence (Dec 9, 2026; Derrik: "make sure it saves my ship choice on my wallet, and players' saved
// browsers"). The choice lives in the Orbital Frontier save above (this browser's localStorage; #848 progress sync carries
// `burn-city.orbital-*` to the signed-in wallet's cloud copy, cloud wins per its rules). Two gaps closed here:
//  1. an explicit pick (Space War hangar "Fly", frontier port "Fit / fly", GoF hangar "Fly"/buy) is the ship waiting at the
//     airport next time (`lastFlownShip`), not only a hull flown at speed (#869);
//  2. the GoF server's ship (gof.mjs syncFrontier) used to overwrite `market.ship` on every page load, so a hull chosen on
//     the frontier side (e.g. the Vanguard, which GoF does not sell) reverted on reload. Now GoF's ship is mirrored only
//     when it CHANGED since the last view this save saw (`gofShip`), i.e. a GoF hangar pick on any device.
// Ownership never widens: a kept/restored hull must be owned in the save's inventory (GoF ships are server-owned).
// ?shipsave=0 = the old behaviour (GoF ship mirrored on every view, picks are not remembered until flown).
export const SHIP_SAVE_ON = (() => { try { return new URLSearchParams(location.search).get('shipsave') !== '0'; } catch { return true; } })();

export function chooseShip(storage, id, on = SHIP_SAVE_ON) {
  return on ? markFlown(storage, id) : false;
}

// which hull the frontier should fly after a GoF view whose ship is `gofShip`; `seen` = save.gofShip (last GoF ship mirrored)
export function gofShipPlan(market, seen, gofShip, on = SHIP_SAVE_ON) {
  const local = idOrNull(market?.ship), gof = idOrNull(gofShip);
  if (!gof) return { ship: local || 'cb1', chosen: false };
  if (!on) return { ship: gof, chosen: false };
  if (seen === gof) return { ship: owned(market, local) ? local : gof, chosen: false };          // GoF unchanged: keep the local pick
  if (seen == null && local && local !== 'cb1' && owned(market, local)) return { ship: local, chosen: false };   // first view after this update: the frontier pick is the newer one
  return { ship: gof, chosen: seen != null };                                                       // GoF hangar pick (here or on another device)
}

export function noteGofShip(storage, id, on = SHIP_SAVE_ON) {
  storage = guardStorage(storage);
  const hull = idOrNull(id); if (!on || !hull) return false;
  const save = readFrontierSave(storage); if (save.gofShip === hull) return false;
  try { storage.setItem(FRONTIER_SAVE, JSON.stringify({ ...save, gofShip: hull })); return true; } catch { return false; }
}

export function savedChoice(storage) {
  const s = readFrontierSave(storage);
  return { ship: s.market?.ship ?? null, lastFlownShip: s.lastFlownShip ?? null, gofShip: s.gofShip ?? null, airport: airportHull(s), on: SHIP_SAVE_ON };
}
