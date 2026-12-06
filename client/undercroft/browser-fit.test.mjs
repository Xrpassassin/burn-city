// browser-fit.mjs governor + touch-fit.css tap targets (no browser).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGovernor, AQ_LEVELS, softwareGL } from './browser-fit.mjs';

// ---- governor: slow frames step down one level per window (with a hold between steps), fast frames step back up
{
  const g = createGovernor(); const run = (ms, secs) => { const out = []; for (let t = 0; t < secs; t += ms / 1000) { const l = g.feed(ms / 1000); if (l != null) out.push(l); } return out; };
  assert.deepEqual(run(16.7, 20), [], 'steady 60 fps: no change');
  const down = run(33, 30); assert.deepEqual(down, [1, 2, 3, 4, 5], '30 fps: walks every level down ' + down);
  assert.equal(g.level, AQ_LEVELS.length - 1); assert.deepEqual(run(40, 10), [], 'floor holds');
  const up = run(14, 16); assert.equal(up[0], 4, 'headroom: one step back up after ~10 s');
  assert.equal(g.level, 4);
  // ping-pong guard: dropping again right after a step up doubles the wait before the next try
  run(33, 6); assert.equal(g.level, 5); const w = g.upWait; assert.ok(w >= 20, 'up wait doubled ' + w);
  assert.deepEqual(run(14, 12), [], 'no quick retry');
}
// stalls (tab switch, shader link) are ignored, and hold() pauses measuring
{
  const g = createGovernor(); for (let i = 0; i < 40; i++) { g.feed(.4); g.feed(.016); g.feed(.016); } assert.equal(g.level, 0, 'lone stalls ignored');
  const s = createGovernor(); for (let i = 0; i < 60; i++) s.feed(2.5); assert.ok(s.level >= 2, 'a 0.4 fps device still steps down ' + s.level);
  g.hold(5); for (let i = 0; i < 120; i++) g.feed(.033); assert.equal(g.level, 0, 'held during the realm change');
}
// level table: DPR first, then bloom, then the grass fade; every level keeps or lowers the one before
for (let i = 1; i < AQ_LEVELS.length; i++) { const a = AQ_LEVELS[i - 1], b = AQ_LEVELS[i]; assert.ok(b.dpr <= a.dpr && b.fade <= a.fade && (a.bloom || !b.bloom), 'monotonic ' + i); }
assert.ok(AQ_LEVELS[2].bloom && !AQ_LEVELS[3].bloom && AQ_LEVELS[3].fade === 1, 'order: DPR, bloom, grass');
assert.ok(softwareGL('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)') && softwareGL('llvmpipe (LLVM 15)') && !softwareGL('Apple GPU') && !softwareGL('ANGLE (NVIDIA GeForce RTX 3060)'));

// ---- touch-fit.css: every HUD control it sizes is at least 44 px, and the sheet is linked after style.css
{
  const css = readFileSync(new URL('./touch-fit.css', import.meta.url), 'utf8'), html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('href="touch-fit.css"') > html.indexOf('href="style.css"'), 'touch-fit.css after style.css');
  for (const id of ['bAtk', 'bBlk', 'bSpell', 'bDod', 'bMenu']) { const m = css.match(new RegExp('#' + id + '\\{[^}]*width:(\\d+)px;height:(\\d+)px')); assert.ok(m && +m[1] >= 44 && +m[2] >= 44, id + ' ' + (m && m[1])); }
  for (const sel of ['#qbar .tb', '#combat .tb.ab', '#spellPick .tb']) { const m = css.match(new RegExp(sel.replace(/[.#]/g, c => '\\' + c) + '\\{[^}]*width:(\\d+)px;height:(\\d+)px')); assert.ok(m && +m[1] >= 44, sel); }
  assert.match(css, /min-height:44px/); assert.match(css, /var\(--safe-l\)/); assert.match(css, /var\(--safe-r\)/); assert.match(css, /var\(--safe-b\)/);
  // combat cluster boxes never overlap (right/bottom/size from the sheet)
  const box = id => { const m = css.match(new RegExp('#' + id + '\\{right:(\\d+)(?:px)?;bottom:(\\d+)(?:px)?(?:;width:(\\d+)px;height:(\\d+)px)?')); assert.ok(m, id); const w = +(m[3] || 44); return { r: +m[1], b: +m[2], w }; };
  const B = ['bAtk', 'bBlk', 'bSpell', 'bDod', 'abT_cleave', 'abT_rally'].map(id => [id, box(id)]);
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const [ia, a] = B[i], [ib, b] = B[j]; const ox = Math.min(a.r + a.w, b.r + b.w) - Math.max(a.r, b.r), oy = Math.min(a.b + a.w, b.b + b.w) - Math.max(a.b, b.b); assert.ok(ox <= 0 || oy <= 0, ia + ' overlaps ' + ib); }
}
console.log('browser-fit ok: governor steps DPR → bloom → grass and back, stalls ignored, touch targets ≥ 44 px, no overlaps');
