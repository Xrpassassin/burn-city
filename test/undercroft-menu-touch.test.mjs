import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Exercise the actual gameplay input bindings with Android's pointer/tap order.
// In particular, no overlay may be inserted before the compatibility click.
const source = readFileSync(new URL('../client/undercroft/game.js', import.meta.url), 'utf8');
const input = source.split('// ------------------------------------------------------------------ input')[1]
  .split('// ------------------------------------------------------------------ helpers')[0];
class Control extends EventTarget {
  classList = { add() {}, remove() {} };
  style = {};
  querySelector() { return new Control(); }
  setPointerCapture() {}
}
const controls = new Map();
const el = id => { if (!controls.has(id)) controls.set(id, new Control()); return controls.get(id); };
const G = { mode: 'play', modal: null, sens: 1 };
let opens = 0;
const UI = {
  menu() { G.modal = 'menu'; opens++; },
  close() { G.modal = null; },
};
vm.runInNewContext(input, {
  G, UI, window: new Control(), canvas: new Control(),
  document: { getElementById: el },
  THREE: { Vector3: class {} }, SFX: { initAudio() {} }, touch: true,
  on: (target, type, listener, options) => target.addEventListener(type, listener, options),
});
const menu = el('bMenu');
const send = (type, id = 1) => {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, { pointerType: 'touch', pointerId: id });
  menu.dispatchEvent(event);
  return event;
};
for (let i = 0; i < 5; i++) {
  const previous = opens;
  assert.equal(send('pointerdown').defaultPrevented, false, 'do not suppress the native tap');
  assert.equal(G.modal, null, 'keep overlay out of the active touch sequence');
  send('pointerup');
  assert.equal(G.modal, null);
  send('click');
  assert.equal(G.modal, 'menu', 'one completed tap opens the menu');
  assert.equal(opens, previous + 1, 'tap opens exactly once');
  UI.close();
}
send('pointerdown'); send('pointercancel');
assert.equal(G.modal, null, 'cancelled gesture must not open the menu');
G.modal = 'loot'; send('click');
assert.equal(G.modal, 'loot', 'do not replace another active panel');
G.modal = null; G.mode = 'create'; send('click');
assert.equal(G.modal, null, 'do not open during character creation');
G.mode = 'play'; send('click');
assert.equal(G.modal, 'menu', 'native keyboard/accessibility activation also works');
send('click'); assert.equal(G.modal, null, 'menu toggle closes an open menu');
const html = readFileSync(new URL('../client/undercroft/index.html', import.meta.url), 'utf8');
assert.match(html, /<button\b[^>]*type="button"[^>]*id="bMenu"[^>]*aria-label=/);
console.log('Undercroft menu touch lifecycle passed');
