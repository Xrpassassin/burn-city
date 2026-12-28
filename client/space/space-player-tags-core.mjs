// Real-player tags in space (Dec 26 2026; Derrik: "specially label other real players when seen in space, distinct from
// NPC/pirate ships: a clean name tag/marker with player name (and holder flair), a distinct colour/icon, distance shown,
// fades/declutters at range, readable on phone without cluttering the minimal HUD"). Pure rules; DOM in space-mmo.mjs.
// - Players get a teal pin (▼, filled) + name pill; nav bodies keep their hollow diamonds and pirates/NPC Space War's square
//   brackets (red/faction) and never a name, so the three never look alike.
// - Detail by distance: full (name, flair, faction tag, distance) ≤ FULL_M; name + distance ≤ NAME_M; beyond that only the
//   pin + distance. Opacity fades from 1 at FADE_FROM to MIN_OPACITY at FADE_TO.
// - Declutter: at most MAX_TAGS tags (nearest first); in a fight only the nearest FIGHT_FULL keep their name; a tag whose
//   box overlaps a nearer tag's box drops to the pin (a pin that would overlap is hidden); inside the notify-lane centre
//   keep-out (where you aim, so most ships you chase sit there) a full tag shrinks to name + distance.
// Kill switch ?playertags=0 = the old name/tag labels.
export const PLAYER_TAGS_ON = (() => { try { return new URLSearchParams(globalThis.location?.search || '').get('playertags') !== '0'; } catch { return true; } })();
export const FULL_M = 2500, NAME_M = 6000, FADE_FROM = 1500, FADE_TO = 10000, MIN_OPACITY = .38, MAX_TAGS = 6, FIGHT_FULL = 2;
export const PLAYER_COLOR = '#46f0c8';
export const FLAIR = Object.freeze(['', 'holder', 'big holder', 'whale']);   // server/flair.js NAMES (BURN tier, server-verified)
export const fmtDist = m => !Number.isFinite(m) ? '' : m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`;
export const opacityAt = d => d <= FADE_FROM ? 1 : d >= FADE_TO ? MIN_OPACITY : +(1 - (1 - MIN_OPACITY) * (d - FADE_FROM) / (FADE_TO - FADE_FROM)).toFixed(3);
export const detailAt = d => d <= FULL_M ? 'full' : d <= NAME_M ? 'name' : 'dot';
// approximate tag box (px) per detail level, anchored bottom-centre at the projected point
export const BOX = Object.freeze({ full: [120, 44], name: [96, 30], dot: [44, 16] });
const overlap = (a, b) => Math.abs(a.x - b.x) * 2 < (a.w + b.w) && Math.abs(a.y - b.y) * 2 < (a.h + b.h);

// items: [{ id, d (metres), x, y (screen px of the anchor; null when off-screen/behind) }] → plan per id:
// { show, detail, opacity, dist } ; vw/vh = viewport; fight = body.bc-sw-fight; keepout = {x,y,w,h} centre rect (optional)
// obstacles = other HUD labels already on screen (space-roam nav markers) as centre boxes {x,y,w,h}: a tag that would cover
// one flips below its ship; if that is covered too it shrinks to the pin.
export const BELOW = 22;   // px from the anchor to the top of a flipped tag
export function planTags(items, { vw, vh, fight = false, keepout = null, obstacles = [] } = {}) {
  const out = new Map();
  const vis = items.filter(i => i.x != null && Number.isFinite(i.d)).sort((a, b) => a.d - b.d);
  const placed = [];
  let full = 0;
  vis.forEach((i, n) => {
    if (n >= MAX_TAGS) { out.set(i.id, { show: false }); return; }
    let detail = detailAt(i.d);
    if (fight && detail !== 'dot' && full >= FIGHT_FULL) detail = 'dot';
    let below = false;
    const box = d => ({ x: i.x, y: below ? i.y + BELOW + BOX[d][1] / 2 : i.y - BOX[d][1] / 2, w: BOX[d][0], h: BOX[d][1] });
    const hitsObs = d => obstacles.some(o => overlap(o, box(d)));
    if (detail === 'full' && keepout && overlap(keepout, box('full'))) detail = 'name';
    if (detail !== 'dot' && hitsObs(detail)) { below = true; if (hitsObs(detail)) { below = false; detail = 'dot'; } }
    if (detail !== 'dot' && placed.some(p => overlap(p, box(detail)))) detail = 'dot';
    if (detail === 'dot' && placed.some(p => overlap(p, box('dot')))) { out.set(i.id, { show: false, hidden: 'overlap' }); return; }
    if (detail === 'dot' && obstacles.some(o => o.hard && overlap(o, box('dot')))) { out.set(i.id, { show: false, hidden: 'obstacle' }); return; }   // a pin under a hard obstacle (action chip, log ticker, status card) hides; nav labels keep it (Dec 27 2026)
    if (detail !== 'dot') full++;
    const b = box(detail);
    // keep the box on screen (phones: 320 px wide) — the anchor still points at the ship
    const clampX = Math.min(Math.max(i.x, b.w / 2 + 4), (vw || 9999) - b.w / 2 - 4);
    placed.push({ ...b, x: clampX });
    out.set(i.id, { show: true, detail, below, opacity: opacityAt(i.d), dist: fmtDist(i.d), x: clampX, y: i.y });
  });
  for (const i of items) if (!out.has(i.id)) out.set(i.id, { show: false });
  return out;
}
// centre keep-out used by notify-lane (centerKeepout: middle 32% x 24%)
export const centreKeepout = (vw, vh) => ({ x: vw / 2, y: vh / 2, w: vw * .32, h: vh * .24 });
