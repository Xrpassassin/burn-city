// Ember Bar idle life (human motion pass C, Nov 29, 2026). The bartender's and Blackbeard's Idle clips are near-statues
// (joint motion ~4/1000 leg lengths per frame). On top of the clip (and Blackbeard's seat) this returns small bone bends
// for a ragged breath, a weight shift and a look-around with holds, each character on its own phase; ember-bar.mjs applies
// them with its bend() helper (character space: x = left/right, y = up, z = forward). Pure, no allocations per call.
// ?gait=classic: off.
export const on = typeof location === 'undefined' || new URLSearchParams(location.search).get('gait') !== 'classic';
const TAU = Math.PI * 2, ease = u => u * u * (3 - 2 * u);
// a look target that holds, then turns (eased) to the next spot every few seconds
function look(t, seed, span) {
  const per = 3.7 + (seed % 5) * .3, k = Math.floor(t / per), f = (t - k * per) / per;
  const r = n => { const x = Math.sin((n + seed) * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const a = (r(k) - .5) * 2 * span, b = (r(k + 1) - .5) * 2 * span;
  return a + (b - a) * ease(Math.min(1, Math.max(0, (f - .7) / .3)));
}
// standing (bartender): chest breath, hips weight shift with a counter-lean, head glance
export function standing(t, seed = 1) {
  const br = Math.sin(TAU * (t / 4.1 + seed * .13)), sh = Math.sin(TAU * (t / 7.3 + seed * .29));
  return { chestX: .022 * br, spineZ: .028 * sh, chestZ: -.018 * sh, headY: look(t, seed, .45), headX: .03 * Math.sin(TAU * (t / 5.3 + seed)), armL: .025 * br, armR: -.025 * br };
}
// seated (Blackbeard between sips): slower heavier breath, shoulders rise with it, a drowsy look-around
export function seated(t, seed = 2) {
  const br = Math.sin(TAU * (t / 4.8 + seed * .17));
  return { chestX: .03 * br, spineZ: .012 * Math.sin(TAU * (t / 9.1 + seed)), headY: look(t, seed, .55), headX: .05 + .03 * Math.sin(TAU * (t / 6.1 + seed)), armL: .03 * br, armR: 0 };
}
