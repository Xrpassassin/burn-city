# BURN Universe: Solara, Suiren, Argent and Bluehaven previews

**Do not merge or deploy until Hark's current build lands, this branch is rebased and CI and memory gates pass.**
This is a staging preview, not orbital travel or a complete civilization rollout.

## Preview in the existing BURN City app

Launch the usual local server with `BURN_UNIVERSE_PILOT=1`. Open `/?universe=pilot`
and choose **Universe → Sol City** or **Sui City**. The selector is a development
shortcut. Both options mount one scoped surface on the shared renderer and use
the existing avatar, camera, collisions, controls and Games menu. One preview
surface is resident at a time; leaving frees its meshes, materials, colliders
and pending requests. The current implementation stages its landing plot on
the main map to test the engine; it does not claim that plot is another planet.

For the separate wave-two staging preview, start with both
`BURN_UNIVERSE_PILOT=1 BURN_UNIVERSE_WAVE_TWO=1` and open
`/?universe=pilot&universeWave=2`. This unlocks Ethereum City and Base City
only in the staging workflow. No orbit transforms or physical routes are
specified by the catalog.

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

- Hark owns positions, low-poly bodies in orbit, approach vectors, gravity and
  atmosphere, discovery, navigation, validated landing triggers and departure.
  This PR does not touch the orbit physics or world authority.
- Surface owns market data, graphics and landing spawn, collider cleanup, and
  shared gameplay launchers. Preview exposes `land(id)`
  and `close()` for prototype testing. Production should use an internal
  one-owner surface lifecycle adapter after a completed landing, not a global
  browser hook that grants authority or the preview selector. Release that
  lease before returning to orbital flight or handing off to an experience.
- Define one return destination context for the existing experience registry.
  Reuse real experience launchers, gate availability once and keep shared
  matchmaker/authoritative saves. Test running two players from different
  planets through real game entry and reconnects before enabling travel.
- In a separate Steam build profile, use fictional system names and strip
  wallet connections, token/NFT purchases, pay-to-upgrade, payout screens and
  settlement endpoints from the player flow. Renaming alone is not a release
  compliance check. This PR does not package or publish a Steam build.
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
