# Estates demand planning preview

Open `/estates-expansion-preview.html?preview=1` on a local static server rooted at
`client/`. This unlinked preview reads the same static baseline catalog as the
live island, but its scenarios are not production inventory and its layout module
does not call checkout or create reservations.

The 33 existing lots retain their IDs, catalog order, plot coordinates, shoreline,
and exterior access. Each future property has an explicit version-1 ordinal for
its exact tier. For example, the first newly planned trailer is `trailer-0011`
and the 1,000th trailer is `trailer-1000`. Raising a tier's total appends new
allocations without renumbering addresses or moving earlier allocations. There
is separate space for trailer parks, apartments, starter homes, family homes,
and mansions; any tier can grow to 1,000 total lots in this prototype.

The north causeway connects to the existing island geometry without filling the
lake. Districts are built from 40-lot blocks. Nearby blocks stream in and out
with independent navigation/collision indexing, at most four on desktop and
two on the standalone phone preview. The district selector and block controls
are jumps within the architectural preview, not player teleports. The farthest
future blocks can exceed today's live movement/presence extents.

Programmatic integration:
- `buildEstateExpansion({released, legacyProperties})`: counts are desired tier
  totals including existing lots, not new additions.
- `previewEstateExpansion(catalog, released)`: same plan with a combined
  read-only catalog whose sale status is `expansion_preview_not_for_sale`.
- `buildEstatesIslandScene({catalog, expansion: plan})`: pass the original
  33-lot catalog separately; expansion lots are available to navigation but
  deliberately absent from the base renderer object list.
- `createEstatesExpansionRenderer({THREE, scene, expansion: plan, preview:true})`;
  call `update(localPosition, {district})` during the view and `dispose()` on exit.
- The standalone page publishes `estate-expansion-preview-plan` with
  `event.detail.plan` and exports `getEstatesExpansionPreviewState()`.

Before connecting these plans to live sales, review approved release counts,
multiplayer and movement extents, the public directory, house/yard/upgrade
rendering, and all reservation and settlement safeguards. This prototype neither
publishes lots nor exposes checkout for them.
