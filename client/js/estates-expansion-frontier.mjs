import {buildEstateExpansion, ESTATES_LEGACY_COUNTS, ESTATE_LOTS_PER_BLOCK, ESTATE_TIER_LIMIT} from './estates-expansion-layout.mjs';

// Budget one new Cedar row per survey. Existing streets and spot coordinates are
// fixed. Finish the open row first so the next row has a collector in every column.
const ROW_CAPACITY = 4 * ESTATE_LOTS_PER_BLOCK;
const LEGACY = ESTATES_LEGACY_COUNTS.trailer;

export function nextCedarSurvey(releasedTrailerTotal, unassigned = 0, requested = 1) {
  if (!Number.isSafeInteger(releasedTrailerTotal) || releasedTrailerTotal < LEGACY ||
      releasedTrailerTotal > ESTATE_TIER_LIMIT) throw new RangeError('Invalid trailer capacity');
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > 150 ||
      !Number.isSafeInteger(unassigned) || unassigned < 0 ||
      unassigned > releasedTrailerTotal - LEGACY) throw new RangeError('Invalid survey demand');
  const shortage = Math.max(0, requested - unassigned);
  const remainders = ESTATE_TIER_LIMIT - releasedTrailerTotal;
  if (!shortage || remainders < shortage) return null;

  const before = releasedTrailerTotal - LEGACY;
  const after = Math.min(ESTATE_TIER_LIMIT - LEGACY,
    Math.ceil((before + shortage) / ROW_CAPACITY) * ROW_CAPACITY);
  const preview = buildEstateExpansion({released:{trailer:LEGACY + after}});
  return Object.freeze({
    status:'survey-only', beforeTotal:releasedTrailerTotal, proposedTotal:LEGACY + after,
    shortage, added:after - before,
    firstBlockIndex:Math.floor(before / ESTATE_LOTS_PER_BLOCK),
    parcelIds:Object.freeze(preview.properties.slice(before).map(p=>p.id))
  });
}
