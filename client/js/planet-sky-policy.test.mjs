import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planetSkyPolicy, planetLaunchRoute } from './planet-sky-policy.mjs';
const d = planetSkyPolicy('');
assert.equal(d.citySky, false, 'no planet in the City sky by default');
assert.equal(planetLaunchRoute(d, 'memes-planet'), 'space', 'City → Meme Planet goes through space');
assert.equal(planetLaunchRoute(d, 'free-flight'), 'other');
assert.equal(planetLaunchRoute(planetSkyPolicy('?planetsky=1'), 'memes-planet'), 'direct', '?planetsky=1 = old view');
assert.equal(planetSkyPolicy('?planetsky=1').citySky, true);
assert.equal(planetLaunchRoute(planetSkyPolicy('?roam=0'), 'memes-planet'), 'refuse', 'no open space: no way to the planet');
assert.equal(planetLaunchRoute(planetSkyPolicy('?memes=0&planetsky=1'), 'memes-planet'), 'refuse');
// city-space.mjs must gate the City-sky globe and the in-atmosphere destination on the policy
const src = readFileSync(new URL('./city-space.mjs', import.meta.url), 'utf8');
assert.match(src, /const destinations = PLANET_SKY\.citySky \? \[PLANET_DESTINATION\] : \[\]/);
assert.match(src, /if \(PLANET_SKY\.citySky\) \{\s*\n\s*const globe = buildMemesGlobe/);
console.log('planet sky policy: planets only from space by default, ?planetsky=1 restores the City-sky globe');
