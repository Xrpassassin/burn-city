import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyGearPress} from './city-settings-gear-hold.mjs';

const sampled={x:518,y:112,w:44,h:44,spot:'r0.42'};
const trusted={type:'pointerdown',trusted:true,clientX:540,clientY:134,target:'bcMenuGear',...sampled};
test('the exact short-landscape logged stale coordinate is not a held gear press',()=>{
  const actual={...trusted,target:'minimap',x:264,y:6,spot:'sweep-band'};
  assert.equal(classifyGearPress(sampled,actual),'stale');
});
test('only a trusted actual hit can establish the baseline, even if its rectangle changed just before touch',()=>{
  assert.equal(classifyGearPress(sampled,trusted),'hit');
  assert.equal(classifyGearPress(sampled,{...trusted,x:510}),'hit');
  assert.equal(classifyGearPress(sampled,{...trusted,x:264,y:6}),'invalid','a purported gear event outside the actual rect is not accepted');
  assert.equal(classifyGearPress(sampled,{...trusted,clientX:536}),'invalid','wrong native coordinate');
  assert.equal(classifyGearPress(sampled,{...trusted,trusted:false}),'invalid','synthetic input cannot admit hold');
});
test('a real obstruction or miss while the sampled point remains on the gear fails, not retries',()=>{
  assert.equal(classifyGearPress(sampled,{...trusted,target:'minimap'}),'invalid');
  assert.equal(classifyGearPress(sampled,{...trusted,x:520,target:'minimap'}),'invalid','point still inside actual gear');
  assert.equal(classifyGearPress(sampled,{...trusted,target:'minimap',x:264,y:6,w:0,h:0}),'invalid','hidden or collapsed gear cannot classify as a stale placement');
  assert.equal(classifyGearPress(sampled,{...trusted,target:'minimap',x:NaN}),'invalid');
});
