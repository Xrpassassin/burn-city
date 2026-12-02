// Ithren soundscape: wind, birds, river/lake water, night insects, rain, and adaptive music
// (explore / combat / inn / dungeon). All procedural WebAudio, original to BURN City: no sample files.
import { audio } from './sfx.js';

const CHORDS = {   // root-relative semitones; each state has its own progression and colour
  explore: [[0, 7, 16], [5, 12, 21], [-3, 7, 12], [2, 9, 17]],
  inn: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]],
  dungeon: [[0, 3, 10], [-2, 3, 8], [-4, 0, 7], [-5, 2, 7]],
  combat: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [-2, 2, 5]],
};
const ROOT = { explore: 146.83, inn: 196, dungeon: 110, combat: 98 };
const VOL = { explore: .05, inn: .06, dungeon: .045, combat: .07 };

export function createSoundscape({ tier = 'medium' } = {}) {
  let A = null, L = null, state = 'none', chordI = 0, chordT = 0, birdT = 2, bugT = 1, beatT = 0, lute = 0;
  const S = { music: true };
  function init() {
    A = audio(); if (!A) return false;
    const { AC, master, noise } = A;
    const loop = (dur, type, f, q, g0) => { const n = noise(dur); n.loop = true; const bq = AC.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q; const g = AC.createGain(); g.gain.value = g0; n.connect(bq); bq.connect(g); g.connect(master); n.start(); return { n, bq, g }; };
    L = {
      wind: loop(5, 'bandpass', 420, .6, 0),
      water: loop(3, 'lowpass', 700, .5, 0),
      rain: loop(4, 'highpass', 2600, .3, 0),
      mus: AC.createGain(),
      voices: [],
    };
    L.mus.gain.value = 0;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; L.mus.connect(lp); lp.connect(master); L.musLp = lp;
    for (let i = 0; i < 3; i++) { const o = AC.createOscillator(), o2 = AC.createOscillator(), g = AC.createGain(); o.type = 'triangle'; o2.type = 'sine'; o2.detune.value = 7; g.gain.value = .33; o.connect(g); o2.connect(g); g.connect(L.mus); o.start(); o2.start(); L.voices.push({ o, o2, g }); }
    return true;
  }
  const ramp = (p, v, tc = .8) => p.setTargetAtTime(v, A.AC.currentTime, tc);
  function setChord(name) {
    const c = CHORDS[name][chordI % CHORDS[name].length], r = ROOT[name];
    L.voices.forEach((v, i) => { const f = r * Math.pow(2, c[i] / 12); ramp(v.o.frequency, f, .4); ramp(v.o2.frequency, f * (name === 'dungeon' ? .5 : 1), .4); });
  }
  function chirp(pan, vol) {   // a short two-note bird call
    const { AC, master } = A, t = AC.currentTime, f = 2600 + Math.random() * 1800, n = 2 + (Math.random() * 3 | 0);
    for (let i = 0; i < n; i++) { const o = AC.createOscillator(), g = AC.createGain(), p = AC.createStereoPanner ? AC.createStereoPanner() : null; o.type = 'sine'; const t0 = t + i * (.09 + Math.random() * .05);
      o.frequency.setValueAtTime(f * (i % 2 ? 1.18 : 1), t0); o.frequency.exponentialRampToValueAtTime(f * (i % 2 ? .9 : 1.3), t0 + .07);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.0005, t0 + .08);
      if (p) { p.pan.value = pan; o.connect(g); g.connect(p); p.connect(master); } else { o.connect(g); g.connect(master); } o.start(t0); o.stop(t0 + .1); }
  }
  function trill(pan, vol) {   // cricket: fast amplitude-modulated high tone
    const { AC, master } = A, t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
    o.frequency.value = 4200 + Math.random() * 900; lfo.frequency.value = 28 + Math.random() * 10; lg.gain.value = vol; lfo.connect(lg); lg.connect(g.gain); g.gain.value = 0;
    const p = AC.createStereoPanner ? AC.createStereoPanner() : null; o.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
    const d = .4 + Math.random() * .7; o.start(t); lfo.start(t); o.stop(t + d); lfo.stop(t + d);
  }
  function pluck(f, vol) {   // inn lute / combat drum accents
    const { AC, master } = A, t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0005, t + .7); o.connect(g); g.connect(master); o.start(t); o.stop(t + .75);
  }
  function drum(vol) { const { AC, master } = A, t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + .18); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0005, t + .25); o.connect(g); g.connect(master); o.start(t); o.stop(t + .3); }

  // ctx: { realm, hour, water (0..1 proximity), rain (0..1), wind (0..1), combat, inn, muted, dt }
  S.update = ctx => {
    if (!L && !init()) return;
    const dt = Math.min(.1, ctx.dt || 0), world = ctx.realm === 'world', h = ctx.hour ?? 12;
    const day = h > 5.5 && h < 19.5, night = h < 5 || h > 20.5;
    ramp(L.wind.g.gain, world ? .035 + (ctx.wind || .3) * .07 + (ctx.rain || 0) * .03 : .0, 1.5);
    L.wind.bq.frequency.setTargetAtTime(320 + Math.sin(performance.now() / 3100) * 140 + (ctx.wind || 0) * 200, A.AC.currentTime, 1.2);
    ramp(L.water.g.gain, world ? (ctx.water || 0) * .14 : 0, 1);
    ramp(L.rain.g.gain, world ? (ctx.rain || 0) * (ctx.inn ? .04 : .11) : 0, 1.2);
    if (world && !ctx.muted) {
      if (day && (ctx.rain || 0) < .3 && !ctx.inn && (birdT -= dt) < 0) { birdT = 1.5 + Math.random() * (tier === 'low' ? 6 : 4); chirp(Math.random() * 1.6 - .8, .02 + Math.random() * .025); }
      if (night && (ctx.rain || 0) < .5 && !ctx.inn && (bugT -= dt) < 0) { bugT = .5 + Math.random() * (tier === 'low' ? 2.5 : 1.4); trill(Math.random() * 1.6 - .8, .012); }
    }
    const want = ctx.combat ? 'combat' : ctx.inn ? 'inn' : world ? 'explore' : 'dungeon';
    if (want !== state) { state = want; chordI = 0; chordT = 0; setChord(state); ramp(L.musLp.frequency, state === 'combat' ? 2400 : state === 'dungeon' ? 900 : 1500, .5); }
    ramp(L.mus.gain, S.music && !ctx.muted ? VOL[state] * (state === 'explore' && night ? .7 : 1) : 0, state === 'combat' ? .3 : 1.6);
    const bar = state === 'combat' ? 2.4 : state === 'inn' ? 3.2 : 7;
    if ((chordT += dt) > bar) { chordT = 0; chordI++; setChord(state); }
    if (!ctx.muted && S.music) {
      if (state === 'combat' && (beatT -= dt) < 0) { beatT = .6; drum(.18); }
      if (state === 'inn' && (lute -= dt) < 0) { lute = .4 + (Math.random() < .3 ? .4 : 0); const c = CHORDS.inn[chordI % 4]; pluck(ROOT.inn * 2 * Math.pow(2, c[Math.random() * 3 | 0] / 12), .05); }
    }
  };
  S.state = () => state;
  S.dispose = () => { if (!L) return; try { L.wind.n.stop(); L.water.n.stop(); L.rain.n.stop(); for (const v of L.voices) { v.o.stop(); v.o2.stop(); } L.mus.disconnect(); } catch (e) { } L = null; };
  return S;
}
