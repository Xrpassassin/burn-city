import test from 'node:test';
import assert from 'node:assert/strict';
import {pirateLanternParts,pirateLanternEnabled} from './pirate-lantern-art.mjs';
test('lanterns default on and allow explicit rollback',()=>{
  assert.equal(pirateLanternEnabled(''),true);
  assert.equal(pirateLanternEnabled('?piratelantern=1'),true);
  assert.equal(pirateLanternEnabled('?piratelantern=0'),false);
});
test('one glowing core, bounded iron geometry and exact old deck envelope',()=>{
  const parts=pirateLanternParts();
  assert.equal(parts.filter(p=>p[6]==='lamp').length,1);
  assert.ok(parts.length<=20);
  for(const [w,h,d,x,y,z,role] of parts){
    assert.ok([w,h,d,x,y,z].every(Number.isFinite));
    assert.ok(w>0&&h>0&&d>0);
    assert.ok(Math.abs(x)+w/2<=.35&&Math.abs(z)+d/2<=.35);
    assert.ok(y-h/2>=-1e-6&&y+h/2<=3.8+1e-6);
    if(y+h/2<3)assert.ok(Math.abs(x)+w/2<=.125&&Math.abs(z)+d/2<=.125);
    assert.ok(['iron','lamp'].includes(role));
  }
  const [w,h,d]=parts.find(p=>p[6]==='lamp');
  assert.ok(w*h*d<.7*.8*.7);
  assert.ok(4*(parts.length-2)*12<=800);
});
