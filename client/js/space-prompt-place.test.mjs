// The flight action chip ("Raid the …") never covers the fight HUD (Dec 27 2026): unit test for space-prompt-place.mjs
// on the three audited viewports, with HUD boxes approximated from the live audit on main (iPhone 13 390x664, iPhone SE 320x568, desktop).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placePromptSlot, PROMPT_AVOID, flightRadioKey } from './space-prompt-place.mjs';
const R = (x, y, width, height) => ({ x, y, width, height });
const hit = (a, b) => a.x < b.x + b.width && a.x + a.w > b.x && a.y < b.y + b.height && a.y + 44 > b.y;
const HUD = {
  iphone: { vw: 390, vh: 664, boxes: [R(10, 8, 112, 65), R(10, 79, 360, 44), R(12, 358, 72, 44), R(208, 340, 168, 128), R(208, 480, 170, 80), R(208, 540, 170, 46)] },
  se: { vw: 320, vh: 568, boxes: [R(10, 8, 112, 65), R(10, 79, 304, 44), R(12, 262, 72, 44), R(160, 250, 150, 120), R(164, 400, 150, 76), R(164, 446, 150, 44)] },
  desktop: { vw: 1280, vh: 800, boxes: [R(10, 8, 120, 65), R(10, 79, 420, 44), R(1000, 10, 270, 52), R(1100, 520, 168, 128), R(980, 660, 290, 120)] }
};
for (const [name, { vw, vh, boxes }] of Object.entries(HUD)) {
  for (const w of [260, 216, 150]) {
    const s = placePromptSlot(boxes, { vw, vh, w, h: 44 });
    assert.equal(s.hide, false, `${name} w${w}: should find room`);
    assert.ok(s.x >= 0 && s.x + s.w <= vw && s.y >= 0 && s.y + 44 <= vh, `${name}: on screen`);
    for (const b of boxes) assert.ok(!hit(s, b), `${name} w${w}: chip ${JSON.stringify(s)} covers ${JSON.stringify(b)}`);
  }
}
// combat log panel open on a 320 px phone (304x331 panel + status card + FIRE column + throttle): never drawn on top of it
{
  const boxes = [R(10, 8, 112, 65), R(10, 79, 304, 331), R(160, 400, 150, 120), R(160, 520, 150, 44), R(12, 420, 140, 140)];
  const s = placePromptSlot(boxes, { vw: 320, vh: 568, w: 260, h: 44 });
  if (!s.hide) for (const b of boxes) assert.ok(!hit(s, b), 'log open: chip covers ' + JSON.stringify(b));
}
// Reproduce the actual cold SE docking caption footprint (320×568),
// not an inferred text width. Both action controls must find a real slot.
{
  const caption = R(9.40625, 357.4375, 301.1875, 72.5625);
  const busy = [R(80,64,160,105), R(8,62,65,44), R(6,262,44,44), R(15,506,44,44), R(68,506,237,44), caption];
  const nearby=placePromptSlot(busy,{vw:320,vh:568,w:161,h:44});
  assert.equal(nearby.hide,false);assert.ok(!hit(nearby,caption));
  const enter=placePromptSlot([...busy,R(nearby.x,nearby.y,nearby.w,44)],{vw:320,vh:568,w:168,h:44});
  assert.equal(enter.hide,false);assert.ok(!hit(enter,caption)&&!hit(enter,R(nearby.x,nearby.y,nearby.w,44)));
  assert.equal(flightRadioKey({hidden:false,dataset:{cue:'docked'}}),'docked');
  assert.equal(flightRadioKey({hidden:true,dataset:{cue:'docked'}}),'');
  assert.equal(flightRadioKey(null),'');
}
// a screen with no free pixel: hidden rather than drawn over a control
assert.equal(placePromptSlot([R(0, 0, 390, 664)], { vw: 390, vh: 664, w: 200, h: 44 }).hide, true);
// the avoid list covers the fight HUD pieces Derrik named, and space-roam uses it (size-exempt) at ~7 Hz, padding the moving left column
for (const sel of ['#bcSw .vit', '#bcSw .wpn', '#bcSw .tac', '#bcCLog .cl-tab', '#bcCLog .cl-tick', '#bcCLog .cl-panel', '#bcStLogBtn', '#bcSpaceHud .top', '#bcSpRadio'])
  assert.ok(PROMPT_AVOID.includes(sel), 'avoids ' + sel);
const city = readFileSync(new URL('./city-space.mjs', import.meta.url), 'utf8');
assert.ok(city.includes('#bcSpaceHud #bcSpRadio') && /flightRadioKey\(\$\('bcSpRadio'\)\)!==issChipRadio/.test(city),'direct dock entrance also reserves/invalidate on caption cue');
const roam = readFileSync(new URL('./space-roam.mjs', import.meta.url), 'utf8');
assert.ok(/placePromptSlot\(reserved/.test(roam) && /PROMPT_AVOID/.test(roam) && /radioKey\(\)!==placedRadio\|\|performance\.now\(\)-placedAt>150\)\) placePrompt\(\)/.test(roam) && /el\.matches\(GROWS\) \? GROW/.test(roam), 'space-roam places the chip with placePromptSlot');
// type: Barlow Condensed label, ≥ 11 px, 44 px tall while flying
const css = (await import('../space/space-hud-style.mjs')).hudCss();
const rule = css.split('\n').find(l => l.startsWith('body.bc-space.bc-sw-on #bcSpPrompt{'));
assert.ok(rule && /Barlow Condensed/.test(rule) && /min-height:44px/.test(rule), 'chip uses the HUD face and 44 px');
console.log('space-prompt-place: ok');
