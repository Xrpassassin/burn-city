// Original procedural cockpit effects. Reuse the city's existing Web Audio
// context and master mute. No samples, fetches, or separate audio context.
const GUNS = Object.freeze({
  bolt: { wave: 'triangle', start: 700, end: 260, seconds: .10, level: .105, gap: .14 },
  plasma: { wave: 'sine', start: 310, end: 76, seconds: .23, level: .14, gap: .24 },
  acid: { wave: 'sine', start: 125, end: 475, seconds: .19, level: .11, gap: .22 },
  near: { wave: 'triangle', start: 480, end: 200, seconds: .14, level: .045, gap: .65 },
});
const mixes = new WeakMap();

const NOOP = Object.freeze({ stop() {}, propulsion() {}, beam() {}, shot() { return false; } });
const OFF = (() => { try { return new URLSearchParams(location.search).get('flightaudio') === '0'; } catch { return false; } })();   // ?flightaudio=0 kill switch

export function flightAudio(city) {
  if (OFF) return NOOP;
  if (!mixes.has(city)) mixes.set(city, createFlightAudio(() => city.audio?.()));
  return mixes.get(city);
}

export function createFlightAudio(readBus) {
  let engine, beam, beamOn = false, engineOn = false, updateAt = -Infinity;
  const ends = [], next = { own: -Infinity, near: -Infinity };
  const bus = () => {
    const b = readBus();
    return b?.on && b.master && b.AC?.state === 'running' ? b : null;
  };
  function route(b, type, hz) {
    const source = b.AC.createOscillator(), gain = b.AC.createGain();
    source.type = type;
    source.frequency.value = hz;
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(b.master);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    return { source, gain, now: () => b.AC.currentTime };
  }
  function drop(voice) {
    if (!voice) return;
    const now = voice.now();
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, .018);
    voice.source.stop(now + .1);
  }
  function stop() {
    drop(engine); drop(beam);
    engine = beam = null;
    updateAt = -Infinity;
    engineOn = beamOn = false;
  }
  return {
    stop,
    propulsion(power) {
      const b = bus();
      if (!b || !Number.isFinite(power)) { stop(); return; }
      const now = b.AC.currentTime;
      if (power <= .01) {
        if (engineOn) engine.gain.gain.setTargetAtTime(0, now, .06);
        engineOn = false; updateAt = -Infinity;
        return;
      }
      if (now < updateAt) return;
      updateAt = now + .08;
      const p = Math.min(power, 1);
      if (!engine) { engine = route(b, 'sine', 52); engine.source.start(now); }
      engineOn = true;
      engine.source.frequency.setTargetAtTime(52 + 48 * p, now, .14);
      engine.gain.gain.setTargetAtTime(.016 + .052 * p, now, .16);
    },
    beam(active) {
      const b = bus();
      if (!b) { stop(); return; }
      if (active === beamOn) return;
      const now = b.AC.currentTime;
      if (active && !beam) { beam = route(b, 'triangle', 185); beam.source.start(now); }
      beam.gain.gain.setTargetAtTime(active ? .060 : 0, now, .035);
      beamOn = active;
    },
    shot(kind, distance) {
      const b = bus();
      if (!b) return false;
      const remote = Number.isFinite(distance);
      if (remote && (distance < 0 || distance >= 480)) return false;
      const voice = remote ? GUNS.near : Object.hasOwn(GUNS, kind) && kind !== 'near' ? GUNS[kind] : null;
      if (!voice) return false;
      const lane = remote ? 'near' : 'own', now = b.AC.currentTime;
      for (let i = ends.length - 1; i >= 0; i--) if (ends[i] <= now) ends.splice(i, 1);
      if (now < next[lane] || ends.length >= 3 || (remote && ends.length >= 2)) return false;
      const s = route(b, voice.wave, voice.start);
      const end = now + voice.seconds;
      s.source.frequency.exponentialRampToValueAtTime(voice.end, end);
      const level = voice.level * (remote ? 1 - distance / 480 : 1);
      s.gain.gain.setValueAtTime(.0001, now);
      s.gain.gain.linearRampToValueAtTime(Math.max(.0002, level), now + .012);
      s.gain.gain.exponentialRampToValueAtTime(.0001, end);
      s.source.start(now);
      s.source.stop(end + .005);
      next[lane] = now + voice.gap;
      ends.push(end + .005);
      return true;
    },
  };
}
