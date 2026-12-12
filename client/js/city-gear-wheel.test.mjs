import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleGear } from './city-gear-wheel.mjs';
const gear = Array.from({length:10},(_,i)=>({id:'gear-'+i,label:'Gear '+i}));

test('the wheel cannot display unowned gear, inherited keys, duplicates or malformed data',()=>{
  assert.deepEqual(visibleGear([...gear, gear[2], {id:'bad',label:12},null],['gear-2','bad','constructor']),[gear[2]]);
  assert.deepEqual(visibleGear(gear,null),[]);
});

test('slot order remains deterministic, and excess slots do not crowd the wheel',()=>{
  assert.deepEqual(visibleGear(gear,[...gear].reverse().map(item=>item.id)),gear.slice(0,8));
});
