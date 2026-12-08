// Starline destinations. One row is enough to add a world.
//
//   id      stable id (session handoff, tests)
//   name    departures-board and picker label
//   planet  body id in client/js/space-roam-core.mjs BODIES
//           (position is read from that body; do not copy coordinates here)
//   entry   scene key the adapter already runs:
//           'pilot' | 'city' | 'memes-planet' | 'wallet-city' | 'undercroft' | 'space'
//           'pilot' reuses the public Starline landing(id) for that scene key.
//   spawn   {x,y,z} in that scene. y may be 0 when the scene snaps to its own floor.
//   href    optional page URL. Required when entry is not one of the keys above
//           (a later chain city that is its own page). Ignored for the keys above
//           except memes-planet and undercroft, which use href as the navigation target.
//   gate    short code on the departures board
//   place   board subtitle when the solar-system body name is not the place name
//   board   false hides the row (BURN City is already on the rail list while the pilot is on)
//
// Sol City and Sui City are not in space-roam BODIES. Their bodies are the public
// pilot landing bodies (universe-flight.mjs): civilization:solana at Solara and
// civilization:sui at Suiren. entry 'pilot' keeps the existing rail button and
// surface.land scene key. Both share the preview foot (universe-surface ORIGIN + 65 on z).
//
// A new chain city that copies BURN City's layout:
//   1. Add a body to BODIES only if its planet is not already there.
//   2. Append one object here. No other Starline file needs an edit
//      unless entry is a brand-new scene key (then teach planOf in starline-travel-core.mjs).
//
// Wallet City follow-up (PR #856, still open): do not edit wallet-city-*.mjs.
// The opener on main still forces explore. starline-travel.mjs reapplies the carried
// mode after the existing #walletCityBtn click. When #856 merges, that click stops
// changing mode and jumpWalletDistrict can replace this spawn placement.
import { STATION } from './universe-transit-core.mjs';
import { SPAWN as SPACE_SPAWN } from './space-roam-core.mjs';
import { PAD as MEME_PAD } from '../memes-planet/surface-core.mjs';
import { MOUTH } from '../undercroft/dawnmere-gen.mjs';

export const DESTINATIONS = Object.freeze([
  Object.freeze({
    id: 'burn-city', name: 'BURN City', planet: 'earth', entry: 'city', gate: 'BC', board: false,
    spawn: Object.freeze({ x: STATION.x, y: 0, z: STATION.z + 9 }),
  }),
  Object.freeze({
    id: 'solana', name: 'Sol City', planet: 'civilization:solana', place: 'Solara', entry: 'pilot', gate: 'SOL',
    spawn: Object.freeze({ x: -610, y: 0, z: 590 }),
  }),
  Object.freeze({
    id: 'sui', name: 'Sui City', planet: 'civilization:sui', place: 'Suiren', entry: 'pilot', gate: 'SUI',
    spawn: Object.freeze({ x: -610, y: 0, z: 590 }),
  }),
  Object.freeze({
    id: 'meme-planet', name: 'Meme Planet', planet: 'memes-planet', entry: 'memes-planet', gate: 'MP',
    href: 'memes-planet/?arrival=starline',
    spawn: Object.freeze({ x: MEME_PAD.x, y: 0, z: MEME_PAD.z }),
  }),
  Object.freeze({
    id: 'wallet-city', name: 'Wallet City', planet: 'earth', place: 'Ember Prime', entry: 'wallet-city', gate: 'WC',
    spawn: Object.freeze({ x: STATION.x + 8, y: 0, z: STATION.z + 10 }),
  }),
  Object.freeze({
    id: 'ithren', name: 'Ithren', planet: 'earth', place: 'Dawnmere Vale', entry: 'undercroft', gate: 'IT',
    href: 'undercroft/?from=crossroads&entry=vale',
    spawn: Object.freeze({ x: MOUTH.x, y: 0, z: MOUTH.z }),
  }),
  Object.freeze({
    id: 'space', name: 'Open Space', planet: 'iss', place: 'ISS orbit', entry: 'space', gate: 'OS',
    spawn: Object.freeze({ x: SPACE_SPAWN.x, y: SPACE_SPAWN.y, z: SPACE_SPAWN.z }),
  }),
]);

export const destination = id => DESTINATIONS.find(d => d.id === id) || null;
