# BURN Universe: Solara, Suiren, Argent and Bluehaven previews

**Do not merge or deploy until Hark's current build lands, this branch is rebased and CI and memory gates pass.**
The Solara and Suiren pilot is already live on the web. Wave two adds two separate planetary surfaces behind its own flag.

## Preview in the existing BURN City app

Launch the usual local server with `BURN_UNIVERSE_PILOT=1`. Open `/?universe=pilot`
and choose **Universe → Sol City** or **Sui City**. The selector is a development
shortcut. The legacy selector can mount one scoped surface on the shared renderer and use
the existing avatar, camera, collisions, controls and Games menu. One preview
surface is resident at a time; leaving frees its meshes, materials, colliders
and pending requests. The current implementation stages its landing plot on
the main map to test the engine; it does not claim that plot is another planet.

For the separate wave-two staging preview, start with both
`BURN_UNIVERSE_PILOT=1 BURN_UNIVERSE_WAVE_TWO=1` and open
`/?city=ethereum` (Argent) or `/?city=base` (Bluehaven). These are full shared-template surfaces, not previews nested in BURN City. Enabling the wave also adds both bodies to the existing free-flight map and, when rail is enabled, its Starline stops. Keep the wave flag off on production until CI, mobile travel, and memory pass. No new payment rails are enabled.

The normal BURN City entry does not import the pilot renderer. Preview does not
create separate match queues, save profiles, inventories, replicas of game
modules, wallets, or payment routes. Homefront and Blacktide preserve their
existing production gates. Eternal Grind likewise stays closed in production
unless explicitly opened. Existing game launch adapters can still return to the
original BURN City entrance; return-to-origin across actual interplanetary
travel needs the arriving/departing surface contract below.

## Hark: flight ↔ surface integration boundary

Keep persisted Space system keys, faction sectors, MMO shard routing and saves
untouched. Presentation metadata from `client/js/universe-catalog.mjs` separates
the chain ID, stable destination ID, system display name and planet display
name. Translate the existing Burn system's player-facing name to **X System**
through Hark's map and HUD layer, not by renaming the saved `burn` key.

| Planet | System shown | Surface | Destination ID |
| --- | --- | --- | --- |
| Ember Prime | X System | BURN City | `civilization:xrpl` |
| Solara | Solara System | Sol City | `civilization:solana` |
| Suiren | Suiren System | Sui City | `civilization:sui` |
| Argent | Aether System | Ethereum City | `civilization:ethereum` |
| Bluehaven | Cobalt System | Base City | `civilization:base` |

- Integrated on top of Ground Conquest and Space Fleet (#850/#851). With
  `BURN_UNIVERSE_PILOT=1`, the home flight map offers Solara and Suiren as
  distinct bodies. Approach their proximity prompt, then use the existing
  atmospheric glide to enter the shared ground renderer. Open **Universe →
  Launch to orbit** on arrival to climb back out by the matching planet.
  These two bodies are temporarily in X System; dedicated star systems and
  planetary persistence are not part of this pilot. Existing system IDs, orbit
  coordinates, combat, docking and room keys are unchanged.
- Argent and Bluehaven are separate bodies on the existing X System free-flight map. Both support descent, departure, Starline and direct links when wave two is enabled. A cold direct link loads just the selected ground scene. They reuse the existing shared RPG and Space rooms; city presence stays isolated.
- The landing bridge is presentation only. It grants no wallet, role, payment,
  item or progression authority. Existing gameplay returns still use their
  current routes. Verify cross-city parties and reconnects in a live multiplayer
  staging session before a public launch.
- [Steam release boundary](./steam-release-boundary.md): one source tree; distinct
  distributable output. The Dawnmere standalone scan is part of this PR's CI.
  There is no Space Steam build or new payment subsystem in this PR.
- Avalanche and BNB have catalog entries only. Validate the initial staging
  surfaces before expanding further. Do not provision additional Fly
  machines or introduce new financial features as part of this work.

## Metrics and resource bounds

The provider serves up to 50 positively reported circulating market caps
intersected with token contracts from a three-page GeckoTerminal network pool
sample, not a definitive top 50 for the entire blockchain. Global market cap
uses CoinGecko's circulating market cap, never FDV or a ticker match. Reserve
and volume use observed pools; duplicate pool addresses are counted once.
Width/height share the BURN City log-scale helpers with a USD ruler. Unknown
depth is not zero; missing volume uses neutral gray. Burn events and liquidity
locks have no verified adapter yet, so there are no black holes or gold rails
for those claims. No noncirculating supply is treated as burned.

Ethereum and Base use their own indexed pools; matching token symbols or
identical address strings across chains do not join their graphs. Both use ETH
as their native landmark. Canonical WETH connections are marked as wrapped and
do not create a second ETH project. Token market cap remains the provider's
global value; placement here does not imply total supply lives on the chain.

The first market read is on demand, two in-flight refreshes maximum, with
per-city coalescing, five-minute fresh cache, explicit stale timestamps, error
backoff, upper response caps and two pilot entries (four with wave two) / the same 256 KiB serialized budget.
There is no new scheduler. Client max: 50 projects plus native, 100 rails, three
shared geometry templates, six rendered sectors with distance-based visibility.
Orbital LOD and remote planet biome streaming remain separate flight work.

See `test/universe-*`, `scripts/universe-pilot-browser.mjs` and
`.github/workflows/burn-universe-pilot.yml`. Local fixture browser logs report
GPU resource counts and JS heap before, active and after; the same renderer is
used throughout. Compare Fly-equivalent peak RSS in staging and measure repeated
flight/landing on mobile before proceeding to wider rollout.

## Share a city or choose a home city

A city link uses one stable catalog ID, for example `/?city=solana`,
`/?city=sui`, `/?city=ethereum`, `/?city=base`, or `/?city=xrpl`.
Links describe an entry point only; they don't include account, camera,
room, or live-flight state. In staging, the endpoint flags above still apply.
Reserved IDs `avalanche` and `bnb` report that their cities aren’t open yet.

**Set as home** explicitly remembers the active city in this browser only.
**Reset home** restores BURN City. Opening someone’s link does not change home.
A saved preference does not override a returning game session or a shared view
URL. The plain city URL starts on foot when market data and the surface are
available. If unavailable, the regular BURN City remains usable.

The entry choice is not forwarded to RPG/Space room or progression logic. No
new copies of RPG or Space are created, and existing return adapters still
decide where an experience exits. Physical travel between planets and two-player
cross-origin RPG/Space acceptance still belong to the Hark integration.

## Starline optional transit pilot

In a separate staged build with `BURN_UNIVERSE_PILOT=1` and
`BURN_UNIVERSE_RAIL=1`, open **Universe → Walk to Starline** or approach
the cyan-lit station on foot. Board the personal pod and pick a city.
The short shared-scene ride uses the same arrival lifecycle as the flight
pilot. Failed market arrivals return the rider to their station. There are no
payments, alternate saves, additional room keys, or matchmaking changes.
Ethereum and Base appear only when the second wave is enabled. Not part of
the Steam artifact.
