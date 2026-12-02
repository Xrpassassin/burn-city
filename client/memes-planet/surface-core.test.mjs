import assert from 'node:assert/strict';
import { planetDistricts, planetSurface } from '../js/memes-planet-core.mjs';
import { DIRECTORY, PAD, PAD_Y, SURFACE_RADIUS, WALK_EDGE, groundHeight, landingStart, moveWalker, nearestLandmark, overPlaza, stepLanding, surfaceZone } from './surface-core.mjs';

const simulate = (state, controls, frames) => {
  for (let i = 0; i < frames; i++) state = stepLanding(state, controls, 1 / 60);
  return state;
};
const missed = simulate(landingStart(), { lift: -1 }, 600);
assert.equal(missed.landed, false);
assert.equal(missed.height, landingStart().height, 'outside the plaza the ship holds above the district');
const low = simulate({ ...landingStart(), x: 0, z: 13 }, { lift: -1 }, 600);
const plazaEdge = simulate(low, { z: 1 }, 600);
assert(overPlaza(plazaEdge.x, plazaEdge.z), 'an approaching ship cannot leave the plaza below roof height');
const manualAligned = simulate(simulate(missed, { x: -1 }, 87), { z: -1 }, 143);
const touchdown = simulate(manualAligned, { lift: -1 }, 450);
assert.equal(touchdown.landed, true);
assert.equal(touchdown.height, 0);
assert(Math.hypot(touchdown.x - PAD.x, touchdown.z - PAD.z) <= PAD.touchdown);
assert.equal(stepLanding(touchdown, { lift: 1 }, .05), touchdown);
assert.equal(simulate(landingStart(), { assist: true }, 700).landed, true);
assert.equal(groundHeight(PAD.x, PAD.z), PAD_Y);

const data = { tokens: [
  { name: 'BURN', key: 'burn', q: 'kings', rank: 1, mcap: 1000 },
  { name: 'GROW', key: 'grow', q: 'grinders', rank: 2, mcap: 1000 },
  { name: 'WATCH', key: 'watch', q: 'watchline', ms: 10, mcap: 1000 },
  { name: 'DEGEN', key: 'degen', q: 'degens', rank: 3, mcap: 1000 }
] };
const towers = planetDistricts(data).map(row => ({
  ...planetSurface(row.x, row.z, SURFACE_RADIUS), radius: row.w * .44, row
}));
for (const tower of towers) {
  const start = { x: tower.x * .6, z: tower.z * .6 };
  const result = moveWalker(start, tower.x - start.x, tower.z - start.z, towers);
  assert.equal(nearestLandmark(result, towers), tower, tower.row.zone + ' tower can be approached and inspected');
  assert(Math.hypot(result.x - tower.x, result.z - tower.z) >= tower.radius + .38);
  assert.equal(surfaceZone(result.x, result.z), tower.row.zone);
}
const shore = moveWalker({ x: WALK_EDGE - 1, z: 0 }, 50, 0, []);
assert(shore.x <= WALK_EDGE);
assert.equal(nearestLandmark({ x: 3.7, z: 10 }, [{ ...PAD, radius: 2.75, type: 'ship' }, DIRECTORY]).type, 'ship');
console.log('Meme Planet: manual and assisted landings, collision, district approach and boarding range passed');
