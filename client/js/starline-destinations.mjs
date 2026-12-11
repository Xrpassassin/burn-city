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
// Chain cities are not in space-roam BODIES. Their bodies are the public pilot
// landing bodies (universe-flight.mjs): civilization:solana at Solara,
// civilization:sui at Suiren and, only with wave two on (server BURN_UNIVERSE_WAVE_TWO=1),
// civilization:ethereum at Argent and civilization:base at Bluehaven.
// entry 'pilot' keeps the existing rail button and
// surface.land scene key. Both share the preview foot (universe-surface ORIGIN + 65 on z).
//
// A new chain city that runs the shared BURN City template (games, HUD, menus):
//   1. Add a body to BODIES only if its planet is not already there.
//   2. Append one object here. Put the template on `city` in that same object:
//      chain, planet, theme, dataSource, estateIslandId, currency,
//      sharedWorlds (destination ids for the one Ithren world and the one space).
//      No second registry, and no copied game or HUD module.
//      Starline and orbital landing open that city as its own world (?city=id).
//      They do not stage a plot on the BURN City map.
//   3. No other Starline file needs an edit unless entry is a brand-new scene key
//      (then teach planOf in starline-travel-core.mjs).
//
// Wallet City stop is OFF for now (Derrik, Dec 9 2026: "We don't need to add Wallet City
// to the Starline pods (yet)"). WALLET_CITY below is kept whole. Re-enable it with
// ?starlinewallet=1 (one session) or by setting STARLINE_WALLET_DEFAULT = true (everyone).
// When on, arrival uses window.__city.jumpWalletDistrict (PR #856) with this spawn's
// x/z plus inner/outer, and starline-travel.mjs reapplies the carried movement mode after
// that jump. Do not edit wallet-city files for this.
import { STATION } from './universe-transit-core.mjs';
import { SPAWN as SPACE_SPAWN } from './space-roam-core.mjs';
import { PAD as MEME_PAD } from '../memes-planet/surface-core.mjs';
import { MOUTH } from '../undercroft/dawnmere-gen.mjs';

const STARLINE_WALLET_DEFAULT = false;
function walletFlag() {
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('starlinewallet');
    return v == null ? STARLINE_WALLET_DEFAULT : v === '1';
  } catch { return STARLINE_WALLET_DEFAULT; }
}
export const STARLINE_WALLET = walletFlag();

export const WALLET_CITY = Object.freeze({
  id: 'wallet-city', name: 'Wallet City', planet: 'earth', place: 'Ember Prime', entry: 'wallet-city', gate: 'WC',
  spawn: Object.freeze({ x: STATION.x + 8, y: 0, z: STATION.z + 10, inner: 0, outer: 18 }),
});

export const DESTINATIONS = Object.freeze([
  Object.freeze({
    id: 'burn-city', name: 'BURN City', planet: 'earth', entry: 'city', gate: 'BC', board: false,
    spawn: Object.freeze({ x: STATION.x, y: 0, z: STATION.z + 9 }),
    sharedWorlds: Object.freeze(['ithren', 'space']),
  }),
  Object.freeze({
    id: 'solana', name: 'Sol City', planet: 'civilization:solana', place: 'Solara', entry: 'pilot', gate: 'SOL',
    spawn: Object.freeze({ x: -610, y: 0, z: 590 }),
    city: Object.freeze({
      chain: 'solana',
      planet: 'Solara',
      theme: Object.freeze({
        color: 0x9858ff, accent: 0x36fabb,
        orbit: Object.freeze({ ocean: Object.freeze([.028, .008, .13]), shore: Object.freeze([.11, .016, .3]), terrain: Object.freeze([.07, .25, .12]), high: Object.freeze([.23, .42, .17]), cityLight: Object.freeze([.5, .98, .45]), beacon: Object.freeze([.75, .5, 1]), freq: 16 }),
      }),
      dataSource: '/api/universe/market?city=solana',
      estateIslandId: 'solana',
      currency: 'SOL',
      sharedWorlds: Object.freeze(['ithren', 'space']),
    }),
  }),
  Object.freeze({
    id: 'sui', name: 'Sui City', planet: 'civilization:sui', place: 'Suiren', entry: 'pilot', gate: 'SUI',
    spawn: Object.freeze({ x: -610, y: 0, z: 590 }),
    city: Object.freeze({
      chain: 'sui',
      planet: 'Suiren',
      theme: Object.freeze({
        color: 0x419bf5, accent: 0xe0f7ff,
        orbit: Object.freeze({ ocean: Object.freeze([.005, .08, .2]), shore: Object.freeze([.022, .2, .52]), terrain: Object.freeze([.08, .19, .35]), high: Object.freeze([.42, .57, .7]), cityLight: Object.freeze([.23, .8, 1]), beacon: Object.freeze([.45, .88, 1]), freq: 12 }),
      }),
      dataSource: '/api/universe/market?city=sui',
      estateIslandId: 'sui',
      currency: 'SUI',
      sharedWorlds: Object.freeze(['ithren', 'space']),
    }),
  }),
  Object.freeze({
    id: 'ethereum', name: 'Ethereum City', planet: 'civilization:ethereum', place: 'Argent', entry: 'pilot', gate: 'ETH',
    spawn: Object.freeze({ x: -610, y: 0, z: 590 }),
    city: Object.freeze({
      chain: 'ethereum', planet: 'Argent',
      theme: Object.freeze({
        color: 0xaebfd6, accent: 0x9a7afe,
        orbit: Object.freeze({ ocean: Object.freeze([.045, .036, .105]), shore: Object.freeze([.15, .115, .23]), terrain: Object.freeze([.21, .225, .29]), high: Object.freeze([.52, .57, .68]), cityLight: Object.freeze([.79, .74, 1]), beacon: Object.freeze([.68, .49, 1]), freq: 14 }),
      }),
      dataSource: '/api/universe/market?city=ethereum',
      estateIslandId: 'ethereum', currency: 'ETH',
      sharedWorlds: Object.freeze(['ithren', 'space']),
    }),
  }),
  Object.freeze({
    id: 'base', name: 'Base City', planet: 'civilization:base', place: 'Bluehaven', entry: 'pilot', gate: 'BASE',
    spawn: Object.freeze({ x: -610, y: 0, z: 590 }),
    city: Object.freeze({
      chain: 'base', planet: 'Bluehaven',
      theme: Object.freeze({
        color: 0x1765ff, accent: 0x7cd8ff,
        orbit: Object.freeze({ ocean: Object.freeze([.007, .025, .16]), shore: Object.freeze([.02, .11, .39]), terrain: Object.freeze([.055, .12, .36]), high: Object.freeze([.25, .38, .68]), cityLight: Object.freeze([.29, .75, 1]), beacon: Object.freeze([.23, .63, 1]), freq: 19 }),
      }),
      dataSource: '/api/universe/market?city=base',
      estateIslandId: 'base', currency: 'ETH',
      sharedWorlds: Object.freeze(['ithren', 'space']),
    }),
  }),
  Object.freeze({
    id: 'meme-planet', name: 'Meme Planet', planet: 'memes-planet', entry: 'memes-planet', gate: 'MP',
    href: 'memes-planet/?arrival=starline',
    spawn: Object.freeze({ x: MEME_PAD.x, y: 0, z: MEME_PAD.z }),
  }),
  ...(STARLINE_WALLET ? [WALLET_CITY] : []),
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
