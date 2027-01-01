// NPC takedowns: hit detection, down → hospital → respawn timeline, damage/rate rules, wiring + kill switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from './npc-takedown-core.mjs';

const P = (x, z, extra = {}) => ({ x, z, y: 0, ...extra });

test('melee picks the person in front within reach, not the one behind or out of reach', () => {
  const me = { x: 0, y: 0, z: 0 }, yaw = 0;   // facing +z
  const front = P(0, 1.5), behind = P(0, -1), far = P(0, 3.2), side = P(1.4, .3);
  assert.equal(K.meleeTarget(me, yaw, [behind, far, front, side]), front);
  assert.equal(K.meleeTarget(me, yaw, [behind, far]), null, 'behind and too far are misses');
  assert.equal(K.meleeTarget(me, yaw, [front], { eligible: p => p !== front }), null, 'ineligible (down / exempt) skipped');
  assert.equal(K.meleeTarget(me, yaw, [P(0, 1.5, { y: 4 })]), null, 'a balcony above is out of reach');
  assert.equal(K.meleeTarget(me, Math.PI, [behind], { cone: 1.2 }), behind, 'turning around finds them');
});

test('shots hit the first capsule along the ray, respect range, height and walls', () => {
  const o = { x: 0, y: 1.4, z: 0 }, dir = { x: 0, y: 0, z: 1 };
  const near = P(.2, 10), far = P(0, 20), offLine = P(1.5, 6);
  assert.equal(K.rayTarget(o, dir, [far, offLine, near]).person, near);
  assert.ok(Math.abs(K.rayTarget(o, dir, [near]).dist - (10 - Math.sqrt(.4 ** 2 - .2 ** 2))) < 1e-9);
  assert.equal(K.rayTarget(o, dir, [far], { range: 15 }), null, 'out of range');
  assert.equal(K.rayTarget(o, { x: 0, y: .5, z: 1 }, [far]), null, 'aimed over their head');
  assert.equal(K.rayTarget(o, dir, [near, far], { blocked: (a, b) => b === near }).person, far, 'a wall hides the near one');
  assert.equal(K.rayTarget(o, { x: 0, y: 1, z: 0 }, [near]), null, 'straight up');
});

test('car sweep hits people in its path and lane, not beside it', () => {
  const a = { x: 0, z: 0 }, b = { x: 0, z: 1 };
  const inPath = P(.5, 1.8), beside = P(2.2, 1), behind = P(0, -2.5);
  assert.deepEqual(K.carHits(a, b, [inPath, beside, behind]), [inPath]);
  assert.deepEqual(K.carHits(a, a, [inPath]), [], 'a parked car hits nobody');
  assert.equal(K.damageFor('car', 3), 0); assert.equal(K.damageFor('car', 6), K.DAMAGE.carSlow); assert.equal(K.damageFor('car', 14), K.DAMAGE.car);
});

test('damage: two punches, two baton strikes, one Lancer shot; health regenerates when left alone', () => {
  let r = K.applyHit(null, K.DAMAGE.fist, 400); assert.ok(r.hp > 0);
  r = K.applyHit(r, K.DAMAGE.fist, 800); assert.equal(r.hp, 0);
  r = K.applyHit(null, K.DAMAGE.baton, 0); r = K.applyHit(r, K.DAMAGE.baton, 500); assert.equal(r.hp, 0);
  assert.equal(K.applyHit(null, K.DAMAGE.lancer, 0).hp, 0);
  r = K.applyHit(null, K.DAMAGE.fist, 0);
  assert.equal(K.applyHit(r, K.DAMAGE.fist, K.KO.regenMs).hp, K.KO.hp - K.DAMAGE.fist, 'quiet for regenMs = full health again');
});

test('timeline: down → pickup → hospital → back; key NPCs get back up in place', () => {
  const ph = a => K.koPhase(a).phase;
  assert.equal(ph(0), 'down'); assert.equal(ph(K.KO.pickupMs - 1), 'down');
  assert.equal(ph(K.KO.pickupMs + 10), 'pickup'); assert.equal(ph(K.KO.pickupMs + K.KO.loadMs + 10), 'hospital');
  assert.equal(ph(K.KO.respawnMs), 'back');
  assert.equal(K.koPhase(K.KO.fallMs / 2).fall, .5);
  const q = a => K.koPhase(a, true).phase;
  assert.equal(q(100), 'down'); assert.equal(q(K.KO.quickUpMs + 10), 'getup'); assert.equal(q(K.KO.quickUpMs + K.KO.getUpMs), 'back');
  assert.ok(!K.koDone(K.KO.respawnMs - 1, false) && K.koDone(K.KO.respawnMs, false));
  assert.ok(K.koDone(K.KO.quickUpMs + K.KO.getUpMs, true));
  // pose: falls flat on the back, bounces a little, getting up returns upright
  assert.ok(Math.abs(K.koPitch(K.koPhase(K.KO.fallMs)) + Math.PI / 2) < 1e-9);
  assert.equal(K.koPitch(K.koPhase(0)), 0);
  assert.ok(K.koPitch(K.koPhase(K.KO.fallMs * .85)) > -Math.PI / 2, 'bounce');
  assert.ok(Math.abs(K.koPitch(K.koPhase(K.KO.quickUpMs + K.KO.getUpMs - 1, true))) < .01);
  assert.equal(K.staggerPitch(K.KO.staggerMs), 0); assert.ok(K.staggerPitch(K.KO.staggerMs / 2) < 0);
  // falls away from the attacker: faces them (atan2 yaw), then tips backwards
  assert.ok(Math.abs(K.fallYaw({ x: 0, z: 0 }, { x: 0, z: -3 }) - Math.PI) < 1e-9);
});

test('rate limits: min gap, burst cap, downs per minute', () => {
  const b = K.newBucket();
  assert.ok(K.allowHit(b, 0)); assert.ok(!K.allowHit(b, 100), 'gap');
  let t = 0; const at = [0]; for (let i = 0; i < 60; i++) { t += K.LIMITS.gapMs; if (K.allowHit(b, t)) at.push(t); }
  for (const s of at) assert.ok(at.filter(x => x >= s && x < s + K.LIMITS.burstMs).length <= K.LIMITS.burst, 'never more than the burst in one window');
  assert.ok(at.length > K.LIMITS.burst, 'but a steady pace keeps working');
  for (let i = 0; i < K.LIMITS.downsPerMin; i++) b.downs.push(1000 + i);
  assert.ok(!K.allowDown(b, 5000)); assert.ok(K.allowDown(b, 70000));
  assert.ok(K.validId('resident-12') && K.validId('x7.e3') && !K.validId('a b') && !K.validId('x'.repeat(41)) && !K.validId(7));
  assert.ok(K.inBounds({ x: 0, z: 0 }) && !K.inBounds({ x: 5000, z: 0 }) && !K.inBounds({ x: NaN, z: 0 }));
});

test('wiring: citizens draw ko bodies, city routes nko, kill switch, wording never says killed/dead', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  const cz = read('./citizens.mjs'), rt = read('./npc-takedown.mjs'), city = read('./city.js'), cw = read('./city-wanted.mjs'), ev = read('./events.js'), sw = read('../sw.js');
  assert.match(cz, /koView\(a, now\)/); assert.match(cz, /KO_ON && a\.ko\) \{ clearCrowdPanicPose\(a\); const k = a\.ko; a\.x = k\.x; a\.z = k\.z; a\.y = k\.y \|\| 0; a\.yaw = k\.yaw; a\.v = 0; a\.walkWeight = 0; a\.hidden = !!k\.gone;/); assert.match(cz, /window\.__npcThreats/);
  assert.match(cz, /get\('npctakedown'\) !== '0'/); assert.match(rt, /get\('npctakedown'\) !== '0'/);
  assert.match(city, /m\.t==='nko'\)\{npcKo\.event\(m\)\}/); assert.match(city, /npcKo\.welcome\(m\.npcKo\)/);
  assert.match(cw, /window\.__npcTakedown\?\.attack\?\.\(npcW/);
  assert.match(ev, /EV\.ambulanceRun = \(x, z\)/);
  assert.match(sw, /'js\/npc-takedown\.mjs', 'js\/npc-takedown-core\.mjs'/);
  assert.match(rt, /Sent to hospital/);
  for (const [name, src] of [['runtime', rt], ['core', read('./npc-takedown-core.mjs')], ['server', read('../../server/city-npc-takedown.js')]]) {
    const strings = src.match(/'[^'\n]*'|`[^`\n]*`/g) || [];
    assert.ok(!strings.some(s => /\b(killed|kill|dead|died|death|murder)\b/i.test(s)), name + ': player-facing text never says killed / dead');
  }
});
