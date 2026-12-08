import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SPACE_SETTINGS, SPACE_ACTIONS, assignSpaceKey, analogSpaceAim, cleanSpaceSettings,
  matchesSpaceKey, keyNames } from './space-control-settings.mjs';

test('Space keeps the existing steering, brake, fire, boost, dock and squadron defaults',()=>{
  const s=DEFAULT_SPACE_SETTINGS;
  assert.equal(Object.keys(s.bindings).length,16);
  for(const [action,keys] of Object.entries({up:['KeyW','ArrowUp'],down:['KeyS','ArrowDown'],left:['KeyA','ArrowLeft'],
    right:['KeyD','ArrowRight'],rollLeft:['KeyQ'],rollRight:['KeyE'],boost:['ShiftLeft','ShiftRight'],brake:['KeyX'],
    fire:['KeyF','Space'],special:['KeyR'],target:['KeyT'],wingFollow:['Digit1'],wingAttack:['Digit2'],wingHold:['Digit3'],
    wingFree:['Digit4'],approach:['Space']})){
    assert.deepEqual(s.bindings[action],keys);
    for(const k of keys)assert.equal(matchesSpaceKey(action,k,s),true);
  }
  assert.equal(keyNames('boost',s),'Shift');assert.equal(keyNames('up',s),'W / ↑');
  assert.deepEqual(analogSpaceAim(.5,.3,s),[.5,.3]);assert.equal(s.assist,true);
});
test('rebind rejects active flight conflicts and browser controls, not shared keys across disjoint contexts',()=>{
  const s=DEFAULT_SPACE_SETTINGS;
  assert.deepEqual(assignSpaceKey(s,'fire','KeyW'),{ok:false,error:'key_conflict',conflict:'up'});
  assert.deepEqual(assignSpaceKey(s,'fire','ArrowLeft'),{ok:false,error:'key_conflict',conflict:'left'});
  for(const k of ['Escape','Tab','Backspace','Enter','F11','AltRight','ControlLeft','MediaPlayPause','KeyXYZ'])
    assert.equal(assignSpaceKey(s,'fire',k).error,'reserved_key');
  const bound=assignSpaceKey(s,'fire','KeyK');
  assert.equal(bound.ok,true);assert.equal(matchesSpaceKey('fire','KeyK',bound.settings),true);
  assert.equal(matchesSpaceKey('fire','KeyF',bound.settings),false);
  assert.equal(matchesSpaceKey('fire','Space',bound.settings),false);
  assert.equal(matchesSpaceKey('approach','Space',bound.settings),true);
  assert.equal(assignSpaceKey(bound.settings,'approach','KeyK').ok,true);
  assert.equal(assignSpaceKey(bound.settings,'approach','KeyW').error,'key_conflict');
});
test('invalid saved values recover safely; mouse and stick scaling does not change key bindings',()=>{
  const dirty=cleanSpaceSettings({invert:'true',sensitivity:900,assist:'false',bindings:{fire:['KeyW'],up:['ArrowDown'],left:['Escape'],boost:[],'x':[],'__proto__':{}}});
  assert.equal(dirty.invert,false);assert.equal(dirty.sensitivity,150);assert.equal(dirty.assist,true);
  assert.deepEqual(dirty.bindings.fire,SPACE_ACTIONS.fire.keys);
  assert.deepEqual(dirty.bindings.up,SPACE_ACTIONS.up.keys);
  assert.deepEqual(dirty.bindings.left,SPACE_ACTIONS.left.keys);
  assert.deepEqual(dirty.bindings.boost,SPACE_ACTIONS.boost.keys);
  const prefs=cleanSpaceSettings({sensitivity:147,invert:true,assist:false});
  assert.equal(prefs.sensitivity,145);assert.equal(prefs.assist,false);
  assert.deepEqual(analogSpaceAim(.8,.5,prefs),[1,-.725]);
  assert.deepEqual(analogSpaceAim(.5,.5,cleanSpaceSettings({sensitivity:0})),[.25,.25]);
});
