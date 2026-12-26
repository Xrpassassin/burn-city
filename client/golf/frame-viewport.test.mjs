import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameViewport} from './frame-viewport.mjs';
test('layout changes never clear the buffer outside a render frame; coalesce and skip repeats',()=>{
  const calls=[],renderer={setSize:(...a)=>calls.push(['resize',...a]),render:()=>calls.push(['draw'])};
  const camera={aspect:1,updateProjectionMatrix:()=>calls.push(['project'])};
  const viewport=createFrameViewport(renderer,camera);
  const render=()=>{viewport.apply();renderer.render()};
  viewport.queue(960,294);assert.deepEqual(calls,[]);render();
  assert.deepEqual(calls,[['resize',960,294,false],['project'],['draw']]);
  viewport.queue(960,163.98);viewport.queue(320.2,124.9);
  assert.equal(calls.length,3,'observer may not resize between draws');
  render();assert.deepEqual(calls.slice(3),[['resize',320,124,false],['project'],['draw']]);
  assert.equal(camera.aspect,320/124);assert.deepEqual(viewport.size,{width:320,height:124});
  viewport.queue(320.8,124.1);render();assert.deepEqual(calls.slice(6),[['draw']]);
  render();assert.deepEqual(calls.slice(7),[['draw']]);
});
