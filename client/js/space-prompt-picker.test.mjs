import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSpacePromptPicker,promptId} from './space-prompt-picker.mjs';
import {nearbySpacePrompts,nearestPrompt} from './space-roam-core.mjs';
const dock={id:'iss',action:'dock'}, ground={id:'ash',action:'gof-war-ground'}, enter={id:'bst',action:'enter-station'};
test('single E does not require a separate confirm; multiple choices do',()=>{
  const p=createSpacePromptPicker(), called=[], run=x=>called.push(x);
  p.update([dock]); assert(p.activate(run)); assert.deepEqual(called,[dock]);
  p.update([enter,ground]); assert(p.activate(run)); assert.equal(called.length,1);
  assert(p.step(1)); assert.equal(p.active,promptId(ground));
  p.update([ground,enter]); assert.equal(p.active,promptId(ground));
  p.activate(run); assert.deepEqual(called,[dock,ground]); assert.equal(p.active,null);
});
test('range changes close a stale selection instead of firing a different action; touch uses the chosen ID',()=>{
  const p=createSpacePromptPicker(), called=[], run=x=>called.push(x);
  p.update([enter,ground]); p.activate(run); p.step(1);
  p.update([enter]); assert.equal(p.active,null); assert.equal(p.select(promptId(ground),run),false); assert.deepEqual(called,[]);
  p.update([enter,ground]); p.activate(run); assert(p.select(promptId(ground),run)); assert.deepEqual(called,[ground]);
});
test('all reachable body actions are returned with nearest non-scan first',()=>{
  const bodies=[{id:'a',action:'scan',x:0,y:0,z:0,radius:1,prompt:3},
    {id:'b',action:'dock-station',x:2,y:0,z:0,radius:1,prompt:3},
    {id:'c',action:'land-city',x:3,y:0,z:0,radius:1,prompt:3},
    {id:'d',action:'return',x:30,y:0,z:0,radius:1,prompt:3}];
  const pos={x:0,y:0,z:0};
  assert.deepEqual(nearbySpacePrompts(pos,0,bodies).map(p=>p.id),['b','c','a']);
  assert.equal(nearestPrompt(pos,0,bodies).id,'b');
});
