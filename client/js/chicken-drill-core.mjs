// Chicken Academy training drills: pure rules shared by the browser (live feedback) and the server (re-judging the input log).
// A drill is 12 obstacles on a fixed schedule. The client sends the taps it recorded; the server replays them through
// judge() and ignores any "score" the client might claim. Taps: {t: seconds since the drill started, k: 'a' | 'l' | 'r'}.
export const DRILLS = Object.freeze(['run', 'swim', 'fly', 'climb']);
export const STAT_OF = Object.freeze({ run: 'run', swim: 'swim', fly: 'fly', climb: 'climb' });
export const OBSTACLES = 12;
export const DURATION = 14;                    // seconds, last obstacle at 12.8 s + a short cool-down
export const MAX_TAPS = 80, MIN_TAP_GAP = 0.06;
export const hitTime = i => 1.8 + i;
const SWIM = 'LNNLNLLNLNNL';                   // L = log overhead (dive), N = net below (surface)
const CLIMB = 'LRRLRLLRLRRL';                  // which hand-hold comes next
const GAPS = [.5, .62, .42, .55, .68, .45, .38, .6, .5, .7, .52, .44];
export const pattern = { swim: SWIM, climb: CLIMB, fly: GAPS };

const clean = taps => {
  if (!Array.isArray(taps) || taps.length > MAX_TAPS) return null;
  let last = -1; const out = [];
  for (const x of taps) {
    if (!x || typeof x.t !== 'number' || !Number.isFinite(x.t) || x.t < 0 || x.t > DURATION + 1) return null;
    if (x.k !== 'a' && x.k !== 'l' && x.k !== 'r') return null;
    if (x.t < last + MIN_TAP_GAP && out.length) return null;            // faster than a thumb can tap
    last = x.t; out.push({ t: x.t, k: x.k });
  }
  return out;
};

// -> { cleared, hits:boolean[] } or null when the tap log is impossible
export function judge(drill, rawTaps) {
  if (!DRILLS.includes(drill)) return null;
  const taps = clean(rawTaps); if (!taps) return null;
  const hits = [];
  if (drill === 'run') {
    let jumpAt = -9; const jumps = [];
    for (const x of taps) if (x.t - jumpAt >= 0.6) { jumpAt = x.t; jumps.push(x.t); }
    for (let i = 0; i < OBSTACLES; i++) hits.push(jumps.some(j => j >= hitTime(i) - 0.52 && j <= hitTime(i) - 0.08));
  } else if (drill === 'swim') {
    for (let i = 0; i < OBSTACLES; i++) {
      const flips = taps.filter(x => x.t <= hitTime(i) - 0.12).length;
      hits.push((flips % 2 === 1) === (SWIM[i] === 'L'));           // odd flips = diving
    }
  } else if (drill === 'climb') {
    const used = new Set();
    for (let i = 0; i < OBSTACLES; i++) {
      const j = taps.findIndex((x, n) => !used.has(n) && x.t >= hitTime(i) - 0.4 && x.t <= hitTime(i) + 0.25);
      if (j >= 0) used.add(j);
      hits.push(j >= 0 && taps[j].k === (CLIMB[i] === 'L' ? 'l' : 'r'));
    }
  } else {
    const dt = 1 / 120; let y = 0.5, vy = 0, n = 0, i = 0;
    for (let t = 0; t <= hitTime(OBSTACLES - 1) + dt && i < OBSTACLES; t += dt) {
      while (n < taps.length && taps[n].t <= t) { vy = 0.7; n++; }
      vy -= 1.4 * dt; y = Math.min(1, Math.max(0, y + vy * dt)); if (y === 0 || y === 1) vy = 0;
      if (t >= hitTime(i)) { hits.push(Math.abs(y - GAPS[i]) < 0.18); i++; }
    }
  }
  return { cleared: hits.filter(Boolean).length, hits };
}
