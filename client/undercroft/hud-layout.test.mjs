// Compact Ithren mobile HUD: one Attack, Block + spell slot in a tight arc,
// Fire/Heal merged into the spell picker, potions/swap on a top-right strip,
// dodge is a tiny hint (swipe / double-tap do the real work).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, SPELLS } from './rpg-core.mjs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');
const touch = html.slice(html.indexOf('id="touch"'), html.indexOf('id="tut"'));

// required controls
for (const id of ['joy', 'bAtk', 'bBlk', 'bSpell', 'bSpellMore', 'spellPick', 'bDod', 'qbar', 'bSwap', 'bPot', 'bPotMp', 'bMenu']) {
  assert.match(touch, new RegExp('id="' + id + '"'), id);
}
// old separate Fire/Heal touch buttons are gone (desktop #acts may still mention them)
assert.doesNotMatch(touch, /id="bFire"/);
assert.doesNotMatch(touch, /id="bHeal"/);
assert.match(html, /id="acts"/);
assert.match(html, /id="aFire"/);

// attack is smaller than the old 84px control
const atk = css.match(/#bAtk\{[^}]*width:(\d+)px/);
assert.ok(atk && +atk[1] <= 64 && +atk[1] >= 48, 'attack size ' + (atk && atk[1]));
const joy = css.match(/#joy\{[^}]*width:(\d+)px/);
assert.ok(joy && +joy[1] <= 104, 'joy size ' + (joy && joy[1]));
assert.match(css, /#qbar\{/);
assert.match(css, /#combat\{/);
assert.match(css, /var\(--safe-r\)/);
assert.match(css, /var\(--safe-b\)/);
assert.match(css, /var\(--safe-t\)/);
assert.match(css, /var\(--safe-l\)/);
// overlays stay above the controls
const zTouch = css.match(/#touch\{[^}]*z-index:(\d+)/);
const zOv = css.match(/\.ov\{[^}]*z-index:(\d+)/);
assert.ok(zTouch && zOv && +zOv[1] > +zTouch[1], 'panel-over-controls');

// spell id is kept on the save; junk is dropped
const s = validate({ settings: { spell: 'heal', tier: 'medium', sens: 1 }, hero: { name: 'A', race: 'ashenborn', cls: 'spellblade', sign: 'kindled' } });
assert.equal(s.settings.spell, 'heal');
const s2 = validate({ settings: { spell: 'fireball-x' } });
assert.equal(s2.settings.spell, undefined);
assert.ok(SPELLS.firebolt && SPELLS.heal);
for (const id of Object.keys(SPELLS)) assert.match(id, /^\w{1,24}$/);

console.log('hud-layout ok');
