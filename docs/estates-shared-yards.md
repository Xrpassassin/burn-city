# Shared Estates yards: placement foundation

Players build on the actual shared island. Visitors should see the last saved
layout without signing in, even when the owner is offline. Existing verified
prestige levels (not local appearance previews) unlock progressively larger
buildable areas with no new checkout. Existing plot anchors stay fixed.

This first slice has no production wiring. It plans disjoint 1 m build cells
for all 33 catalog lots and composes starter prop layouts and move/rotate
overrides without changing a prop's ID. It does not modify the rendered island,
purchase or ownership logic, prices, upgrades, or payouts. The current prop
catalog now maps to credited Kenney pieces; it is not wired into the island renderer.

## Before enabling saves

- Check the per-plot footprint in the live renderer: house access and curb
  dressing, tree and street collisions, fences and other permanent features,
  plus tycoon fixtures (including the helipad/landing path and hatch). This
  planner reserves manifest geometry, not the dynamic upgrade geometry.
- Freeze the reviewed allocation with a versioned manifest. New plots or
  changes to roads, trees, and setbacks must not implicitly move existing saved
  cells. Before enabling edits, check the authoritative owner and verified
  prestige level. Save by property ID with a compare-and-swap revision in the
  same write transaction as the owner check. Decide the resale handoff
  separately; no automatic ownership changes.
- Assign stable IDs to the existing **movable** cosmetic upgrade props and
  replace their default rendering when an override exists. Keep structures,
  access, and functional fixtures in place. A later upgrade adds only newly
  unlocked props, never replaces player-edited ones. If a default location is
  occupied, don't overwrite the player's build; offer that item unplaced.
- Build a phone-first edit mode with grid preview, rotate/move/confirm/cancel,
  and undo; never intercept walking controls outside edit mode. Keep guest
  reads separate from authenticated saves. Use bounded, nearby rendering and
  match visual props to collision. Reuse the credited Estates assets where
  their actual footprints fit.
- Verify two clients: an owner's edit survives sign-out, refresh, and restart;
  a signed-out visitor sees it; non-owners can't save; stale revisions don't
  overwrite edits; a newly earned upgrade preserves the existing layout.
  Sculpted terrain and vertical stacking are separate from this first
  ground-level footprint contract.

Run `node --test client/js/estates-yard-grid.test.mjs`.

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
