import assert from 'node:assert/strict';
import { advanceFreeFlight, flightCourse, flightDirection, flightState, reachedDestination, FLIGHT_LIMITS } from './free-flight.mjs';
import { planetApproachPoint, planetDistricts, planetSurface, PLANET } from '../js/memes-planet-core.mjs';

const controls = { throttle: 1 };
const simulate = (state, input, frames = 120) => {
  for (let i = 0; i < frames; i++) state = advanceFreeFlight(state, 1 / 60, input);
  return state;
};
const spawn = flightState({ x: 0, y: 350, z: 0 }, 0);
const level = simulate(spawn, controls);
assert(level.z < -150);
assert.equal(level.y, spawn.y);
const steered = simulate(spawn, { ...controls, x: .4, y: .4 });
assert(steered.x > 0 && steered.y > spawn.y && steered.roll > 0);
const boosted = simulate(level, { ...controls, boost: true });
assert(boosted.speed > level.speed);
const braked = simulate(boosted, { ...controls, boost: true, brake: true });
assert(braked.speed < 1, 'the brake takes precedence over boost');
const edge = simulate(flightState({ x: 0, y: 350, z: -1445 }, 0), controls);
assert(edge.limited);
assert.equal(Math.hypot(edge.x, edge.z), FLIGHT_LIMITS.radius);
const top = simulate(spawn, { ...controls, boost: true, y: 1 }, 600);
assert(top.limited);
assert.equal(top.y, FLIGHT_LIMITS.maxY);
assert.deepEqual(flightDirection(0, 0), { x: 0, y: 0, z: -1 });
assert(flightCourse(spawn, { x: 30, y: 400, z: -50 }).yaw > 0);

const pad = { x: 205, y: 0, z: -622 };
assert.deepEqual(planetApproachPoint(pad, 0), pad);
assert.equal(reachedDestination(planetApproachPoint(pad, .9), PLANET), false);
assert.equal(reachedDestination(planetApproachPoint(pad, 1), PLANET), true);
const surface = planetSurface(90, 42, PLANET.radius);
assert(Math.abs(Math.hypot(surface.x, surface.y, surface.z) - PLANET.radius) < .001);
const [tower] = planetDistricts({ tokens: [{ name: 'BURN', key: 'burn', q: 'kings', rank: 1, mcap: 1000 }] });
assert.equal(tower.zone, 'kings');
assert(tower.x > 0 && tower.z < 0);
console.log('CB1 manual flight, braking, bounds, navigation and meme planet arrival passed');
