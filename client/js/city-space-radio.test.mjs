import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlightRadio } from './city-space-radio.mjs';

function fixture({ enabled = true, blocked = false } = {}) {
  const caption = { dataset:{}, hidden:true, textContent:'', removeAttribute(){ delete this.dataset.cue; } };
  const calls = [];
  const radio = createFlightRadio({ caption, soundOn:()=>enabled,
    cues:{ liftoff:{text:'Tower',ms:5000,src:'/assets/tower.mp3'}, docked:{text:'Clamps secure',ms:5000,src:null} },
    makeAudio:src=>({ play:()=>{calls.push(src);return blocked ? Promise.reject(Error('autoplay')) : Promise.resolve();},
      pause:()=>calls.push('pause'), removeAttribute:()=>{},load:()=>{} }) });
  return { caption,calls,radio };
}

test('unlicensed or muted cues are readable without media requests', () => {
  const { caption,calls,radio } = fixture({ enabled:false });
  radio.speak('liftoff');
  assert.equal(caption.dataset.cue,'liftoff');
  radio.speak('docked');
  assert.equal(caption.textContent,'Clamps secure');
  assert.deepEqual(calls,[]);
  radio.clear();
  assert.equal(caption.hidden,true);
  assert.equal(caption.dataset.cue,undefined);
});

test('autoplay rejection leaves the caption intact; the next cue stops old audio', async () => {
  const { caption,calls,radio } = fixture({ blocked:true });
  radio.speak('liftoff');
  await Promise.resolve();
  assert.equal(caption.hidden,false);
  radio.speak('docked');
  assert.deepEqual(calls,['/assets/tower.mp3','pause']);
  assert.equal(caption.dataset.cue,'docked');
  radio.clear();
});
