// Space HUD diet + typography (Dec 27 2026, Derrik: "audit the space HUD for anything too invasive … tone it down in size
// while keeping it legible (≥ ~11 px text on phones, 44 px taps) … give the HUD and combat log a bit of typographic
// character"). One stylesheet, injected by Space War, only while flying in space (body.bc-space.bc-sw-on).
// Faces: Barlow Condensed (self-hosted in client/fonts/barlow via burn-ui-tokens.css, SIL OFL 1.1) for labels/buttons —
// condensed, so the same text takes ~20 % less width — and the system monospace stack for numbers/distances (tabular).
// No network fonts, CSP unchanged. Kill switch: ?hudtype=0 (old sizes and faces).
export const HUDTYPE_ON = (() => { try { return new URLSearchParams(location.search).get('hudtype') !== '0'; } catch { return true; } })();
export const DISPLAY = '"Barlow Condensed","Arial Narrow",system-ui,sans-serif';
export const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace';
const S = 'body.bc-space.bc-sw-on';

// Each rule lists what it changed (before → after), checked by space-hud-style.test.mjs for the 11 px / 44 px floors.
export const RULES = [
  // status card (top-right): 340 px max → 250 px, condensed small-caps title, mono speed/range line
  [`${S} #bcSpaceHud .top`, `max-width:min(calc(100vw - 172px),250px);padding:3px 9px;background:#040d1594`],
  [`${S} #bcSpaceHud .top b`, `font:700 13px/1.15 ${DISPLAY};letter-spacing:.05em;font-variant:small-caps`],
  [`${S} #bcSpaceHud .top small`, `font:500 11px/1.25 ${MONO};font-variant-numeric:tabular-nums;letter-spacing:-.01em`],
  // waypoint picker: min(210px,56vw) → min(168px,46vw), 13 px system → 13 px condensed (still 44 px tall)
  // Dec 27 2026: right-aligned under the status card (.top, top-right) instead of centred: centred, its left edge (111 px
  // on an iPhone 13) ran under the Space War status/credits card (top-left, ~122 px wide, taller with wingmen/Conquest rows)
  [`${S} #bcSpaceHud .pilot-select`, `width:min(168px,46vw);left:auto;right:max(10px,env(safe-area-inset-right));transform:none;justify-items:end`],
  [`${S} #bcSpaceHud .pilot-select select`, `font:600 13px ${DISPLAY};letter-spacing:.03em;background:#06141eb3;width:100%;min-width:0;box-sizing:border-box`],   // width: the select's intrinsic 176 px ran past a 147 px box (off an SE screen)
  [`${S} #bcSpaceHud #bcSpCue`, `font:600 11px ${MONO};font-variant-numeric:tabular-nums`],
  // nav body labels in the view: lighter plate (c4 → 7a alpha), tighter padding, condensed face (narrower)
  [`${S} #bcSpRoam .sr-m span`, `font:600 12px/1.2 ${DISPLAY};letter-spacing:.03em;background:#04121d7a;padding:0 4px`],
  // autopilot pill: condensed 13 px (≈ 239 → 185 px wide on iPhone 13), still 44 px tall
  [`${S} #bcSpaceHud .ret`, `font:700 13px ${DISPLAY};letter-spacing:.05em;padding:4px 12px`],
  // throttle: small-caps label, condensed buttons
  [`${S} .pilot-power label`, `font:700 11px ${DISPLAY};letter-spacing:.16em;font-variant:small-caps;text-transform:lowercase;opacity:.78`],
  [`${S} .pilot-power button`, `font:700 14px ${DISPLAY};letter-spacing:.06em;text-transform:uppercase`],
  // combat buttons: FIRE 66 → 60 px, TGT 40 → 44 px (tap floor), special stays 44 px
  [`${S} #bcSw .wpn`, `width:112px;height:112px`],
  [`${S} #bcSw .wpn .fire`, `width:60px;height:60px;font:800 15px ${DISPLAY};letter-spacing:.12em`],
  [`${S} #bcSw .wpn .tg`, `width:44px;height:44px;right:10px;top:-4px;font:700 12px ${DISPLAY};letter-spacing:.08em`],
  // status corner: condensed tabular credits, condensed caption
  [`${S} #bcSw .cr`, `font:700 13px ${DISPLAY};letter-spacing:.04em;font-variant-numeric:tabular-nums`],
  [`${S} #bcSw .feed`, `font:600 12px/1.25 ${DISPLAY};letter-spacing:.03em`],
  [`${S} #bcSw .tac .cur`, `font-family:${DISPLAY};letter-spacing:.05em;min-height:44px`],   // squadron orders: 42 → 44 px (shows once wingmen/raccoons launch)
  // real-player tags: 9.5–10 px → 11 px floor (flair, faction line, distance)
  [`${S} .bcMmoTag small`, `font:700 11px/1.2 ${DISPLAY};letter-spacing:.07em`],
  [`${S} .bcMmoTag em`, `font-size:11px`],
  [`${S} .bcMmoTag .ds`, `font-size:11px`],
  [`${S} .bcMmoTag .fx`, `font:700 11px/1.2 ${DISPLAY};letter-spacing:.08em`],   // holder flair 9 → 11 px
  // flight action chip ("Raid the …"): 40 → 44 px, system 14 px → condensed 15/12 px (≈20 % narrower, so the sub-line
  // fits more often); placed clear of the fight HUD by space-prompt-place.mjs
  [`${S} #bcSpPrompt`, `min-height:44px;font:700 15px/1.15 ${DISPLAY};letter-spacing:.04em;padding:5px 12px`],
  [`${S} #bcSpPrompt small`, `font:500 12px ${MONO};font-variant-numeric:tabular-nums;letter-spacing:-.01em;margin-left:6px;opacity:.82`],
];
export function hudCss() { return RULES.map(([sel, body]) => `${sel}{${body.split(';').map(d => d + '!important').join(';')}}`).join('\n'); }
export function installHudStyle() {
  if (!HUDTYPE_ON || typeof document === 'undefined' || document.getElementById('bcSpHudType')) return false;
  const st = document.createElement('style'); st.id = 'bcSpHudType'; st.textContent = hudCss(); document.head.append(st); return true;
}
