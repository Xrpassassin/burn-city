import { CINDER_BEATS, CINDER_CYCLE, CINDER_VISUAL_MS, cinderSample } from './cinder-batteries-core.mjs';

// One optional, local salvage assist per shared wave. Never modifies a shared beat.
export function createCinderAssist() {
  let waveAt = -1, eventId = '', selected = -1;
  function offer(scene, t) {
    if (!scene?.lanes?.length || !Number.isFinite(t) || t < scene.at || t >= scene.until) return false;
    const base = scene.at + Math.floor((t - scene.at) / CINDER_CYCLE) * CINDER_CYCLE;
    if (base !== waveAt || scene.id !== eventId) {
      eventId = scene.id;
      waveAt = base;
      selected = -1;
    }
    return true;
  }
  function next(scene, t) {
    if (!offer(scene, t) || selected !== -1) return -1;
    for (let index = 0; index < CINDER_BEATS.length; index++) {
      const start = waveAt + CINDER_BEATS[index];
      const round = (waveAt - scene.at) / CINDER_CYCLE;
      // Skip the barrage beat: the sweep is a salvage interaction only.
      if ((round + index) % 3 !== 1 && t < start + 480 &&
          start + CINDER_VISUAL_MS < scene.until && cinderSample(scene, start)) return index;
    }
    return -1;
  }
  return {
    canAssist: (scene, t) => next(scene, t) !== -1,
    engage(scene, t) {
      const index = next(scene, t);
      if (index === -1) return false;
      selected = index;
      return true;
    },
    active(scene, t, index) { return offer(scene, t) && selected !== -1 && selected === index; },
    reset() { eventId = ''; waveAt = -1; selected = -1; },
  };
}
