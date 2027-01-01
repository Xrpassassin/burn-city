import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionMotion, blendVisual, stepRecharge } from './weapon-motion.mjs';

const pose = changes => actionMotion({ swapAge:1, move:0, phase:0, ads:0, shotAge:Infinity, recovery:.2, ...changes }, {});
test('equip settles; motion and recovery are independently damped', () => {
  assert.equal(pose({swapAge:0}).raise,1);
  assert.equal(pose({swapAge:.32}).raise,0);
  assert.ok(Math.abs(blendVisual(blendVisual(0,1,.05,10),1,.05,10)-blendVisual(0,1,.1,10))<1e-9);
  const hip = pose({move:1, phase:Math.PI/2, shotAge:0});
  const aimed = pose({move:1, phase:Math.PI/2, ads:1, shotAge:.3});
  assert.equal(hip.kick,1); assert.ok(aimed.kick>0 && aimed.kick<.25);
  assert.ok(aimed.sway<hip.sway/5); assert.equal(pose({shotAge:.81}).kick,0);
});
test('cancelled recharge returns from its current pose without a snap', () => {
  const out = {load:0, settle:0};
  for(let i=0;i<14;i++) stepRecharge(out,1,2,false,1/60);
  assert.ok(out.load>.99);
  stepRecharge(out,0,2,false,1/60);
  assert.ok(out.load>.5 && out.load<1);
  for(let i=0;i<24;i++) stepRecharge(out,0,2,false,1/60);
  assert.ok(out.load<.001);
});
