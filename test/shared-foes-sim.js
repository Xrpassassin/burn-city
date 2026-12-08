'use strict';
// server/shared-foes.js: spawn in interest, validated hits, per-contributor death flags, respawn timer.
const assert = require('assert');
const { FoeWorld } = require('../server/shared-foes');
const site = { id: 'camp', x: 0, y: 0, z: 0, kinds: () => ['a', 'b'] };
const w = new FoeWorld({ dims: 2, sites: () => [site], site: () => site, near: (p, f) => Math.hypot(p.x - f.x, p.z - f.z) < 100,
  spread: () => 4, stat: () => ({ max: 100, spd: 3 }), reach: 10, hitCap: 40, dpsCap: 90, aggroR: 13, leash: 48, stop: 1.6, respawnS: 60, idleS: 30 });
const P = (id, x) => ({ id, x, z: 0, seenPos: true, ws: { readyState: 1 } });
const a = P(1, 3), b = P(2, 5), far = P(3, 500);
let t = 1e6;
w.step(.2, [a, b, far], t);
const fa = w.frameFor(a), fb = w.frameFor(b);
assert.strictEqual(fa.s.length, 2); assert.deepStrictEqual(fa.s.map(x => x[0]), fb.s.map(x => x[0]), 'same ids for both players');
assert.strictEqual(w.frameFor(far), null, 'out of interest: nothing sent');
const id = fa.s[0][0];
assert.strictEqual(w.hit(far, id, 10, t), null, 'out of reach rejected');
assert.strictEqual(w.hit(a, id, NaN, t), null, 'bad amount rejected');
w.hit(a, id, 1000, t); assert.strictEqual(w.foes.get(id).hp, 60, 'per-hit cap');
w.hit(a, id, 40, t + 10); w.hit(a, id, 40, t + 20); assert.strictEqual(w.foes.get(id).hp, 10, 'dps cap (90/s)');
w.step(.2, [a, b], t + 200);
const u = w.frameFor(b).u.find(x => x[0] === id); assert.strictEqual(u[4], 10, 'HP broadcast to the other player');
w.frameFor(a);
w.hit(b, id, 30, t + 1500);   // b finishes it: both contributed
const da = w.frameFor(a).d, db = w.frameFor(b).d; w.endTick();
assert.deepStrictEqual(da, [[id, 1]]); assert.deepStrictEqual(db, [[id, 1]]);
const id2 = fa.s[1][0]; w.hit(a, id2, 40, t + 3000); w.hit(a, id2, 40, t + 3100); w.hit(a, id2, 40, t + 4200);
assert.deepStrictEqual(w.frameFor(a).d, [[id2, 1]], 'killer gets the drop'); assert.deepStrictEqual(w.frameFor(b).d, [[id2, 0]], 'bystander sees the death only'); w.endTick();
w.step(.2, [a, b], t + 30e3); assert.strictEqual(w.foes.size, 0, 'cleared camp waits for respawn');
w.step(.2, [a, b], t + 70e3); assert.strictEqual(w.foes.size, 2, 'respawned after the timer');
console.log('shared-foes-sim ok');
