import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightAudio, flightAudio } from './flight-audio.mjs';

function fixture(on = true) {
  const oscillators = [], gains = [];
  const param = () => ({
    value: 0, targets: [], sweeps: [],
    setTargetAtTime(value) { this.targets.push(value); },
    exponentialRampToValueAtTime(value) { this.sweeps.push(value); },
    cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {},
  });
  const master = {};
  const AC = {
    state:'running', currentTime:0,
    createOscillator() {
      const node = {
        frequency:param(), starts:0, stops:[], connected:null,
        start() { this.starts++; }, stop(time) { this.stops.push(time); },
        connect(to) { this.connected = to; }, disconnect() {},
      };
      oscillators.push(node); return node;
    },
    createGain() {
      const node = { gain:param(), output:null, connect(to){ this.output=to; }, disconnect() {} };
      gains.push(node); return node;
    },
  };
  const bus = { AC, master, on };
  return { bus, AC, master, audio:createFlightAudio(() => bus), oscillators, gains };
}

test('shares one mixer per city; muted or suspended creates no audio graph', () => {
  const f = fixture(false), city = { audio:() => f.bus };
  const mix = flightAudio(city);
  assert.equal(mix,flightAudio(city));
  mix.propulsion(1); mix.beam(true); assert.equal(mix.shot('bolt'),false);
  f.bus.on = true; f.AC.state = 'suspended';
  mix.propulsion(1); mix.beam(true); assert.equal(mix.shot('bolt'),false);
  assert.equal(f.oscillators.length,0);
});

test('one soft thruster ramps with applied power and stops when flight ends', () => {
  const f = fixture();
  f.audio.propulsion(.2);
  f.AC.currentTime = .04; f.audio.propulsion(1); // no per-frame automation buildup
  f.AC.currentTime = .09; f.audio.propulsion(1);
  assert.equal(f.oscillators.length,1);
  assert.equal(f.gains[0].output,f.master);
  assert.ok(f.gains[0].gain.targets[1] > f.gains[0].gain.targets[0]);
  assert.ok(f.gains[0].gain.targets[1] < .07);
  f.audio.propulsion(0); assert.equal(f.gains[0].gain.targets.at(-1),0);
  f.audio.propulsion(null); assert.equal(f.oscillators[0].stops.length,1);
});

test('beam ramps in and out on one voice, even when tapped quickly', () => {
  const f = fixture();
  for (let i=0; i<60; i++){ f.audio.beam(true); f.audio.beam(false); }
  assert.equal(f.oscillators.length,1);
  assert.equal(f.gains[0].gain.targets.at(-1),0);
  f.audio.beam(true); f.bus.on = false; f.audio.beam(true);
  assert.equal(f.oscillators[0].stops.length,1);
});

test('weapon signatures differ, AI distant shots are silent and fire holds are throttled', () => {
  const f = fixture();
  assert.equal(f.audio.shot('bolt'),true);
  assert.equal(f.audio.shot('acid'),false);
  assert.equal(f.audio.shot('bolt',620),false);
  assert.equal(f.audio.shot('bolt',120),true);
  for(let i=0;i<60;i++) assert.equal(f.audio.shot('bolt',120),false);
  f.AC.currentTime = .16;
  assert.equal(f.audio.shot('plasma'),true);
  f.AC.currentTime = .41;
  assert.equal(f.audio.shot('acid'),true);
  assert.deepEqual([0,2,3].map(i=>f.oscillators[i].frequency.sweeps[0]),[260,76,475]);
  assert.ok(f.oscillators.every(o=>o.stops.length===1));
});
