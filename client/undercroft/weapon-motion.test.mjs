import test from 'node:test';
import assert from 'node:assert/strict';
import { PoseBlend, approachMotion, carryBlend, gripTarget } from './weapon-motion.mjs';

const action = () => ({
  weight: 1,
  getEffectiveWeight() { return this.weight; },
  setEffectiveWeight(w) { this.weight = w; },
  stop() { this.stopped = true; },
});
test('one-shot hands off to the stance without leaving a weighted action', () => {
  const blend = new PoseBlend(), swing = action(), stance = action();
  blend.play(swing, .15);
  blend.play(stance, .15);
  assert.equal(swing.weight, 1);
  assert.equal(stance.weight, 0);
  blend.update(.075);
  assert.equal(stance.weight, .5);
  assert.equal(swing.weight, .5);
  blend.update(.075);
  assert.equal(stance.weight, 1);
  assert.ok(swing.stopped);
  assert.deepEqual([...blend.active.keys()], [stance]);
});
test('interrupted fades preserve the outgoing mix, including a previously active pose', () => {
  const blend = new PoseBlend(), run = action(), cut = action(), guard = action();
  blend.play(run, .12);
  blend.play(cut, .12);
  blend.update(.06);
  blend.play(guard, .12);
  assert.deepEqual([run.weight, cut.weight, guard.weight], [.5, .5, 0]);
  blend.update(.06);
  assert.deepEqual([run.weight, cut.weight, guard.weight], [.25, .25, .5]);
  blend.play(run, .12);
  assert.deepEqual([run.weight, cut.weight, guard.weight], [.25, .25, .5]);
  blend.update(.12);
  assert.equal(run.weight, 1);
  assert.ok(cut.stopped && guard.stopped && !run.stopped);
});
test('visual aiming blend ends well before the original shot-readiness thresholds', () => {
  assert.equal(carryBlend(0), 1);
  assert.equal(carryBlend(.2), .5);
  assert.equal(carryBlend(.4), 0);
  assert.equal(carryBlend(.8), 0);
  assert.ok(carryBlend(.01) > .99);
  assert.equal(gripTarget('Spellcast_Shoot'), 0);
  assert.equal(gripTarget('Sword_Regular_B'), 1);
});
test('grip and prop damping depends on elapsed time, not the display refresh rate', () => {
  const step = n => Array.from({ length: n }).reduce(v => approachMotion(v, 1, .1 / n, 18), 0);
  assert.ok(Math.abs(step(3) - step(12)) < 1e-12);
  assert.equal(approachMotion(.4, 1, 0, 18), .4);
});
