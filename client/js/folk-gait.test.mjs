import {test} from 'node:test';
import assert from 'node:assert/strict';
import {folkClip} from './folk-gait.mjs';
test('movement rate picks a natural walk, jog or sprint, independent of input label',()=>{
  assert.deepEqual(folkClip('Walk',1.2,false),['Walking_A',2.6]);
  assert.deepEqual(folkClip('Walk',4,false),['Running_A',4.4]);
  assert.deepEqual(folkClip('Walk',5,false),['Running_A',4.4]);
  assert.deepEqual(folkClip('Run',11,false),['Sprint_Loop',7]);
  assert.deepEqual(folkClip('Sprint',1,false),['Walking_A',2.6]);
});
test('small speed changes do not thrash clip crossfade',()=>{
  assert.equal(folkClip('Walk',2.4,false,'Walking_A')[0],'Walking_A');
  assert.equal(folkClip('Walk',2.4,false,'Running_A')[0],'Running_A');
  assert.equal(folkClip('Walk',2.1,false,'Running_A')[0],'Walking_A');
  assert.equal(folkClip('Run',6.75,false,'Sprint_Loop')[0],'Sprint_Loop');
  assert.equal(folkClip('Run',6.75,false,'Running_A')[0],'Running_A');
});
test('preserve explicit non-ground poses and motion fallback',()=>{
  for(const state of ['Idle','Jump','Air','Swing','Moonwalk'])assert.equal(folkClip(state,5,false,'Running_A')[0],'Idle');
  assert.deepEqual(folkClip('Walk',.1,false,'Running_A'),['Idle',0]);
  assert.deepEqual(folkClip('Climb',5,false,'Running_A'),['Walking_A',3]);
  assert.deepEqual(folkClip('Run',5,true,'Running_A'),['2H_Melee_Idle',0]);
  assert.deepEqual(folkClip('Sit',0,false),['2H_Melee_Idle',0]);
  assert.deepEqual(folkClip('Sprint',undefined,false),['Sprint_Loop',7]);
});
