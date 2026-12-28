import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PURSUIT, EVADE, newPursuit, stepPursuit, offence, patrolCanHit, evadeProgress } from './infamous-pursuit-core.mjs';
import { endKind, END_COPY } from './infamous-hud-fx.mjs';
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
ok('pursuit: plain sight follows you, walls start an evasion, staying hidden loses them', () => {
  const p = newPursuit({ x: 0, z: 0 }, 0);
  let wall = false; const blocked = () => wall;
  assert.equal(stepPursuit(p, { x: 5, z: 0 }, 1, 0, blocked), null);
  assert.ok(patrolCanHit(p));
  // Walk 30 m behind a wall: past closeSight and blocked → evading.
  wall = true;
  let t = 300; assert.equal(stepPursuit(p, { x: 40, z: 0 }, 1, t, blocked), 'evading');
  assert.equal(patrolCanHit(p), false);
  assert.ok(evadeProgress(p.state, 300, 1, 300 + PURSUIT.evadeMs[1] / 2) > .45);
  t += PURSUIT.evadeMs[1] + 300; assert.equal(stepPursuit(p, { x: 40, z: 0 }, 1, t, blocked), 'lost');
  assert.equal(p.state, EVADE.LOST);
  assert.equal(offence(p, { x: 41, z: 0 }, t + 10), 'spotted'); assert.ok(patrolCanHit(p));
});
ok('pursuit: coming back into view before the timer re-spots you', () => {
  const p = newPursuit({ x: 0, z: 0 }, 0); let wall = true;
  stepPursuit(p, { x: 30, z: 0 }, 2, 300, () => wall);
  assert.equal(p.state, EVADE.EVADING);
  wall = false; assert.equal(stepPursuit(p, { x: 30, z: 0 }, 2, 700, () => wall), 'spotted');
});
ok('pursuit: a runner cannot outrun heat 2 in the open, a car can outrun heat 1', () => {
  const run = newPursuit({ x: 0, z: 0 }, 0); let r = null;
  for (let t = 50; t <= 20000; t += 50) r = stepPursuit(run, { x: 11 * t / 1000, z: 0 }, 2, t, () => false) || r;
  assert.equal(run.state, EVADE.SEEN, 'runner still seen at heat 2');
  const car = newPursuit({ x: 0, z: 0 }, 0); let s = null;
  for (let t = 50; t <= 20000; t += 50) s = stepPursuit(car, { x: Math.min(35 * t / 1000, 400), z: 0 }, 1, t, () => false) || s;
  assert.equal(car.state, EVADE.LOST, 'a fast car escapes the heat-1 radius and loses them');
});
ok('end card: busted for the patrol, wasted for a rival, nothing for a stand down or timeout', () => {
  assert.equal(endKind({ active: false, why: 'caught', down: 'busted' }), 'busted');
  assert.equal(endKind({ active: false, why: 'caught', down: 'wasted' }), 'wasted');
  assert.equal(endKind({ active: false, why: 'caught' }), 'busted', 'older servers: caught = busted');
  for (const why of ['leave', 'clear', 'movement']) assert.equal(endKind({ active: false, why }), null);
  assert.equal(endKind({ active: true, why: 'caught' }), null);
  assert.ok(END_COPY.busted.title && END_COPY.wasted.title);
});
ok('wiring: kill switch, no WebGL in the HUD layer, server shares the rules', () => {
  const fx = readFileSync(new URL('./infamous-hud-fx.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(fx, /from 'three'|getContext\('webgl/);
  const cw = readFileSync(new URL('./city-wanted.mjs', import.meta.url), 'utf8');
  assert.match(cw, /get\('infamous'\)==='classic'/);
  const srv = readFileSync(new URL('../../server/city-wanted.js', import.meta.url), 'utf8');
  assert.match(srv, /infamous-pursuit-core\.mjs/);
});
console.log(n + ' infamous pursuit tests passed');
