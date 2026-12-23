// node client/js/cutscene.test.mjs — shared letterbox cutscenes (cutscene.mjs): full first run per session, short after,
// one at a time, skip, step timing, body classes, kill switch (?cutscenes=0).
import test from 'node:test';
import assert from 'node:assert/strict';

// minimal DOM + sessionStorage stubs
const classes = new Set(), store = new Map(), listeners = {};
const el = () => { const e = { style: { setProperty() {} }, children: [], textContent: '', id: '', setAttribute() {}, append(...c) { e.children.push(...c); },
  _h: {}, addEventListener(t, f) { e._h[t] = f; }, querySelector(sel) { return (e._q ||= {})[sel] ||= el(); }, set innerHTML(v) { e._html = v; } }; return e; };
globalThis.document = { createElement: el, head: el(), body: { ...el(), classList: { add: c => classes.add(c), remove: c => classes.delete(c) } } };
globalThis.addEventListener = (t, f) => { listeners[t] = f; };
globalThis.sessionStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
globalThis.location = { search: '' };

const CS = await import('./cutscene.mjs');

test('full the first time per session, short after; skip and step', () => {
  assert.equal(CS.CUTSCENES_ON, true);
  assert.equal(CS.runLength('x', 6, 1.5, false), 6); assert.equal(CS.runLength('x', 6, 1.5, true), 1.5);
  let ended = null;
  const a = CS.playCutscene({ id: 'enter', full: 6, short: 1.5, title: 'T', bodyClass: 'bc-x', onEnd: r => { ended = r; } });
  assert.ok(a && a.full && a.len === 6); assert.ok(classes.has('bc-cut') && classes.has('bc-x')); assert.ok(CS.cutsceneActive());
  assert.equal(CS.playCutscene({ id: 'other' }), null, 'one at a time');
  assert.ok(a.step(1)); assert.ok(Math.abs(a.t - .1) < 1e-9, 'dt is capped at .1 s per step (a hitch never eats the scene)'); assert.ok(a.step(.05));
  let n = 0; while (a.step(.1)) n++;
  assert.ok(n > 0 && a.done); assert.deepEqual(ended, { skipped: false }); assert.ok(!classes.has('bc-cut') && !classes.has('bc-x'));
  const b = CS.playCutscene({ id: 'enter', full: 6, short: 1.5, onEnd: r => { ended = r; } });
  assert.equal(b.len, 1.5); assert.equal(b.full, false);
  listeners.keydown({ key: 'Escape', preventDefault() {} });
  assert.ok(b.done); assert.deepEqual(ended, { skipped: true }); assert.equal(b.step(.1), false);
  // short 0 = no scene on repeats, onEnd fires at once
  CS.markSeen('z'); let inst = null; assert.equal(CS.playCutscene({ id: 'z', short: 0, onEnd: r => { inst = r; } }), null); assert.ok(inst.instant);
  // force pre-empts the running one
  const c = CS.playCutscene({ id: 'c1' }), d = CS.playCutscene({ id: 'c2', force: true }); assert.ok(c.done && c.skipped && d && !d.done); d.skip();
});

test('path helpers', () => {
  assert.equal(CS.ease(0), 0); assert.equal(CS.ease(1), 1); assert.equal(CS.ease(.5), .5);
  assert.deepEqual(CS.lerp3({ x: 0, y: 0, z: 0 }, { x: 2, y: 4, z: 6 }, .5), { x: 1, y: 2, z: 3 });
  const o = CS.orbit({ x: 1, y: 2, z: 3 }, 0, 10, 5); assert.deepEqual(o, { x: 11, y: 7, z: 3 });
  assert.equal(CS.clamp01(-1), 0); assert.equal(CS.clamp01(2), 1);
});

test('?cutscenes=0 turns every scene off', async () => {
  globalThis.location = { search: '?cutscenes=0' };
  const off = await import('./cutscene.mjs?off');
  assert.equal(off.CUTSCENES_ON, false); assert.equal(off.playCutscene({ id: 'enter', full: 6 }), null);
});
