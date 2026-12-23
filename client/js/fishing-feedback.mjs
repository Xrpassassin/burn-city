// Presentation only: does not change the server landing window or reel result.
export const BITE_MS = 2400;
const clip = x => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
export const biteRemaining = (now, started) => clip(1 - (now - started) / BITE_MS);

export function lineFeedback({ bite = false, reeling = false, running = false, tension = 0, distance = 0 } = {}) {
  const pull = reeling ? clip(tension + (running ? .56 : .2)) : bite ? .67 : 0;
  return {
    pull,
    sag: (1 - pull) * Math.min(1.8, .22 + .05 * Math.max(0, distance)),
    shiver: pull * (running ? .058 : .025),
    cue: pull >= .75 ? 'strain' : pull >= .42 ? 'tight' : 'slack',
  };
}
