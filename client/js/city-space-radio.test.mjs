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

function signalFixture({enabled=true, state='running', fail=false}={}) {
  const caption = {dataset:{},hidden:true,textContent:'',removeAttribute(){delete this.dataset.cue;}};
  const events = [], master = {};
  const param = name => ({setValueAtTime:(...a)=>events.push([name,'set',...a]),linearRampToValueAtTime:(...a)=>events.push([name,'ramp',...a])});
  const source = {frequency:param('hz'), connect:()=>{}, disconnect:()=>events.push(['disconnect','source']),start:t=>{ events.push(['start',t]); if(fail) throw Error('blocked'); },stop:t=>events.push(['stop',t])};
  const gain = {gain:param('gain'),connect:m=>{assert.equal(m,master);events.push(['master']);},disconnect:()=>events.push(['disconnect','gain'])};
  const AC = {state,currentTime:2,createOscillator:()=>{events.push(['oscillator']);return source;},createGain:()=>gain};
  const radio = createFlightRadio({caption,soundOn:()=>enabled,readAudio:()=>({AC,master,on:enabled})});
  return {caption,events,radio,source};
}
test('original acknowledgements use the existing bus and a bounded quiet envelope', () => {
  const {caption,events,radio,source}=signalFixture();
  try {
    radio.speak('liftoff');
    assert.equal(caption.dataset.cue,'liftoff');
    assert.deepEqual(events.filter(e=>e[0]==='hz').map(e=>e[2]),[740,880]);
    assert.deepEqual(events.filter(e=>e[0]==='gain').map(e=>e[2]),[0,.05,0,0,.045,0]);
    assert.deepEqual(events.find(e=>e[0]==='start'),['start',2]);
    assert.deepEqual(events.find(e=>e[0]==='stop'),['stop',2.27]);
    source.onended();
    assert.deepEqual(events.filter(e=>e[0]==='disconnect'),[['disconnect','source'],['disconnect','gain']]);
    radio.speak('docked');
    assert.deepEqual(events.filter(e=>e[0]==='hz').slice(-2).map(e=>e[2]),[530,660]);
    radio.mute();
    assert.equal(caption.dataset.cue,'docked');
    assert.equal(source.onended,null);
    assert.deepEqual(events.filter(e=>e[0]==='disconnect').slice(-2),[['disconnect','source'],['disconnect','gain']]);
  } finally { radio.clear(); }
});
test('muted or suspended audio never starts and blocked signal playback still displays caption', () => {
  for (const options of [{enabled:false},{state:'suspended'},{fail:true}]) {
    const {caption,events,radio}=signalFixture(options);
    try {
      radio.speak('docked');
      assert.equal(caption.hidden,false);
      assert.equal(caption.dataset.cue,'docked');
      if (!options.fail) assert.deepEqual(events,[]);
      else assert.deepEqual(events.filter(e=>e[0]==='disconnect'),[['disconnect','source'],['disconnect','gain']]);
    } finally { radio.clear(); }
  }
});
