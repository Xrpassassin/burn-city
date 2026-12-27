// Where the flight action chip (#bcSpPrompt: "Raid the …", "Dock at …", "Nearby actions") goes (Dec 27 2026).
// Pure + unit-tested (space-prompt-place.test.mjs). Derrik saw the Raid prompt sit on the credits card during fights:
// the chip must never cover the Space War status card, the combat log tab/ticker/panel, the target picker or the
// FIRE column. Order: the notify lane's top-most free slot at full, 200 px and 150 px widths; if nothing is free,
// the spot with the least overlap among a few safe lanes (centre keep-out last); `hide` when even that would cover
// a tappable control (e.g. the open combat log on a 320 px phone) — the chip returns as soon as there is room.
import { pickLaneSlot, centerKeepout } from './notify-lane.mjs';

// The HUD the chip has to stay clear of. Size-exempt (the open combat log panel can take >40 % of an SE screen).
export const PROMPT_AVOID = [
  '#bcSpaceHud #bcSpRadio', '#bcSpaceHud .top', '#bcSpaceHud .pilot-select', '#bcSpaceHud .pilot-steer', '#bcSpaceHud .pilot-power', '#bcSpaceHud .bot > button', '#bcSpRet',
  '#fwCrateOpen', '#bcIssEnter', '#bcStLogBtn', '#bcWarBadge',
  '#bcSw .vit', '#bcSw .tac', '#bcSw .wpn', '#bcSw .chip',
  '#bcCLog .cl-row', '#bcCLog .cl-tab', '#bcCLog .cl-tick.on', '#bcCLog .cl-panel'
].join(', ');
// The status card grows with its feed lines and the combat log row is re-docked under it every 0.5 s, so their
// boxes are padded below by GROW px: a chip placed between two re-checks never ends up under the moving column.
export const GROWS = '#bcSw .vit, #bcCLog .cl-row, #bcCLog .cl-tab, #bcCLog .cl-tick.on';
export const GROW = 28;

// A new radio caption is visible before the next paint. Its cue is a
// discrete layout invalidation, not a reason to change the radio timer.
export const flightRadioKey = caption => caption && !caption.hidden ? caption.dataset?.cue || '' : '';

const over = (a, b, gap = 0) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + gap) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + gap);

export function placePromptSlot(reserved, { vw, vh, w, h, edge = 12 }) {
  const wFull = Math.min(260, Math.max(120, w)), widths = [wFull, 200, 150].filter((x, i, a) => x <= wFull && a.indexOf(x) === i);
  const slot = pickLaneSlot(reserved, { vw, vh, widths, aligns: ['center', 'right', 'left'], heightFor: () => h, top: 8, bottom: vh - 8, edge });
  if (slot) return { x: slot.x, y: slot.y, w: slot.w, overlap: 0, hide: false };
  // no clean slot: least-overlap scan (HUD hits cost full, the centre keep-out costs a quarter)
  const keep = centerKeepout(vw, vh); let best = null;
  for (const ww of widths) {
    const xs = [Math.round((vw - ww) / 2), edge, Math.round(vw - edge - ww)];
    for (const x of xs) for (let y = 8; y + h <= vh - 8; y += 6) {
      const box = { x, y, width: ww, height: h };
      let hud = 0; for (const r of reserved) hud += over(box, r);
      const cost = hud + over(box, keep) * .25;
      if (!best || cost < best.cost - .5) best = { x, y, w: ww, cost, hud };
    }
  }
  if (!best) return { x: Math.round((vw - 150) / 2), y: 8, w: 150, overlap: 1, hide: true };
  return { x: best.x, y: best.y, w: best.w, overlap: Math.round(best.hud), hide: best.hud > 0 };
}
