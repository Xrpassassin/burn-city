# Shared Estates yards: placement foundation

Players build on the actual shared island. Visitors should see the last saved
layout without signing in, even when the owner is offline. Existing verified
prestige levels (not local appearance previews) unlock progressively larger
buildable areas with no new checkout. Existing plot anchors stay fixed.

## In-world preview

Set `ESTATES_SHARED_YARDS_ENABLED=1` on a local or isolated preview server.
Inspect a catalog home from its street-side Edit prompt and choose **Edit yard**.
An owning wallet can choose, place, move, rotate, remove, and save items; other
players see the last saved arrangement without connecting a wallet. The 64-piece
limit keeps the whole save within the existing request limit. The canonical Burn City Fly app on mainnet defaults yards on. Set
`ESTATES_SHARED_YARDS_ENABLED=0` to disable only shared yards. Preview and
local servers remain off by default. If storage cannot initialize, the game
continues and serves yards as unavailable.

The versioned v1 zones are shared by server and editor. They keep roads,
landmarks, door approaches, vegetation, curb dressing and reserved exterior
upgrade fixtures clear. Existing verified prestige levels (not local upgrade
previews) unlock more of the reserved grid. The owner and expected revision
are checked in the same SQLite transaction as the write. The saved build belongs to the lot, not the owner wallet. A new verified owner
inherits the same public arrangement and its revision; the former owner can
no longer edit. Clear Lot removes player-placed pieces only, not the house or
upgrades. It requires confirmation, and the Undo arrow restores the entire
build in one step. Clearing is private until saved. Public reads return only visible placements, not wallet
identity or pending edits. Models load from the existing credited kit; the
client renders nearby saved yards only.

This slice does not move existing upgrade fixtures, stack blocks, sculpt
terrain, host custom graphics, or implement art cubes. Release checks cover model integrity, all 33 lot boundaries, and owner / visitor
access on mobile. No price, payout, or ownership mutation occurs on this path.

```sh
node scripts/build-estates-yard-zones.mjs --check
node --test client/js/estates-yard-*.test.mjs server/estate-shared-yard.test.js
node scripts/estates-shared-yard-browser.mjs
```

## Editor rehearsal

Serve the repository root locally (e.g. `python3 -m http.server 8091`) and
open `/tools/estates-yard-rehearsal/`. It uses an actual Starter Home footprint,
a fixed level 3, and a sample movable upgrade planter. Select a piece, tap
the map to preview, rotate if needed, then confirm. Tap an existing piece (or
choose it in the placed list) to move it. Cancel, remove, undo and redo are
available; existing upgrade pieces can move but not be removed. Nudge enables
cell-by-cell movement when the map is small. Nothing is saved or published.

The pick/rotate/commit pattern is inspired by [The Sims 4 Build Mode](https://help.ea.com/en/articles/the-sims/the-sims-4/how-to-rotate-sims-4/),
not copied UI or code. Deliberate second-tap confirmation replaces instant
placement on the map. The top-down rehearsal exercises the same pure editor
state that a future in-world viewport can drive. The Canvas Screen and Art
Cube would use the same placement flow and add a separate Edit Artwork action
once public uploads, storage and moderation are designed.
