// node client/js/blackhole-dive-core.test.mjs (in npm run test:orbital): dilation maths, state machine, wiring greps.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHADOW_K, APPROACH_K, LEAVE_K, RAMP_K, MAX_BLUE, rampK, TAU_FLOOR, HORIZON_S, RETURN_S, REARM_S, MAX_WARP, PAST_LEAD_DAYS,
  horizonRadius, dilation, blueshift, cityRate, timeWarp, shadowAngle, einsteinAngle, deflection, orbitBeta, driftSpeed,
  fmtClock, fmtSpan, pastDay, initial, step, visuals
} from './blackhole-dive-core.mjs';

const near = (a, b, e = 1e-9, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} != ${b}`);

// --- real Schwarzschild relations
near(SHADOW_K, 2.598076211, 1e-8, 'shadow = 3√3/2 rs');
near(horizonRadius(47.8), 47.8 / 2.598076211, 1e-8);
assert.equal(horizonRadius(0), 0); assert.equal(horizonRadius(NaN), 0);
near(dilation(2, 1), Math.sqrt(.5), 1e-12, 'τ at 2 rs');
near(dilation(4, 1), Math.sqrt(.75), 1e-12);
near(dilation(1.5, 1), Math.sqrt(1 / 3), 1e-12, 'photon sphere');
assert.equal(dilation(1, 1), 0, 'horizon'); assert.equal(dilation(.5, 1), 0, 'inside');
near(dilation(1e9, 1), 1, 1e-8, 'far away');
for (let r = 1.01; r < 50; r *= 1.3) assert.ok(dilation(r * 1.3, 1) > dilation(r, 1), 'monotonic: deeper = slower');
near(blueshift(2, 1), Math.SQRT2, 1e-12); assert.equal(blueshift(1, 1), Infinity);
near(cityRate(.5), 2, 1e-12); near(cityRate(0), 1 / TAU_FLOOR, 1e-9, 'capped at the horizon'); near(cityRate(NaN), 1 / TAU_FLOOR, 1e-9);
assert.equal(timeWarp(1), 1); near(timeWarp(.5), 2, 1e-12); assert.equal(timeWarp(.01), MAX_WARP);
// Synge shadow: far away ≈ 2.598 rs / r; exactly 90° at the photon sphere; > 90° inside it; whole sky at the horizon
near(shadowAngle(1e6, 1), Math.asin(SHADOW_K / 1e6), 1e-9);
near(shadowAngle(1.5, 1), Math.PI / 2, 1e-6, 'photon sphere 90°');
assert.ok(shadowAngle(1.2, 1) > Math.PI / 2 && shadowAngle(1.2, 1) < Math.PI);
assert.equal(shadowAngle(1, 1), Math.PI);
for (let r = 1.05; r < 60; r *= 1.2) assert.ok(shadowAngle(r * 1.2, 1) < shadowAngle(r, 1), 'shadow shrinks with distance');
// the game's black sphere (R = 2.598 rs) matches the shadow from far away
const R = 47.8, rs = horizonRadius(R), D = 2000;
near(shadowAngle(D, rs), Math.asin(R / D), 2e-4, 'sphere ≈ shadow at 2 km');
near(einsteinAngle(100, 2), Math.sqrt(.04), 1e-12); near(deflection(4, 1), .5, 1e-12); assert.equal(deflection(0, 1), Math.PI);
near(orbitBeta(3), .5, 1e-12, 'ISCO 0.5c'); assert.ok(orbitBeta(1) === .99 && orbitBeta(10) < orbitBeta(3));
assert.equal(driftSpeed(.5, 1), 0); assert.ok(driftSpeed(1.1, 1) <= 5 && driftSpeed(20, 1) < .02);

// --- formatting
assert.equal(fmtClock(0), '00:00.0'); assert.equal(fmtClock(12.44), '00:12.4'); assert.equal(fmtClock(185.25), '03:05.3'); assert.equal(fmtClock(3 * 3600 + 5 * 60 + 9), '3:05:09');
assert.equal(fmtSpan(12), '12.0 s'); assert.equal(fmtSpan(245), '4 m 05 s'); assert.equal(fmtSpan(3 * 3600 + 27 * 60), '3 h 27 m'); assert.equal(fmtSpan(2 * 86400 + 4 * 3600), '2 d 4 h');

// --- past day: two weeks before launch, clamped
const H = { d0: '2022-03-26', n: 1664, tok: { BURN: { l: 987 }, OLD: { l: 3 } } };
assert.equal(pastDay(H, 'BURN'), 987 - PAST_LEAD_DAYS); assert.equal(pastDay(H, 'OLD'), 0); assert.equal(pastDay(H, 'NOPE'), 0); assert.equal(pastDay(null, 'BURN'), 0);

// --- state machine: approach → horizon → past → return → approach (re-armed)
const hole = { token: 'BURN', R };
const run = (s, inp, secs, dt = 1 / 30) => { const evs = []; for (let t = 0; t < secs - 1e-9; t += dt) { const o = step(s, { dt, ...inp }); s = o.s; evs.push(...o.ev); } return { s, evs }; };
let s = initial();
assert.equal(s.phase, 'idle');
({ s } = run(s, { eligible: true, ...hole, dist: APPROACH_K * R + 5 }, .5)); assert.equal(s.phase, 'idle', 'outside the zone');
// close-up only: flying past at 2 R (well outside the sphere) or anywhere further does nothing
for (const k of [1.5, 2, 3, 5, 9]) assert.equal(step(initial(), { dt: .1, eligible: true, ...hole, dist: k * R }).s.phase, 'idle', `nothing at ${k} R`);
assert.ok(APPROACH_K <= 1.4 && APPROACH_K > 1 && LEAVE_K > APPROACH_K && LEAVE_K <= 1.5, 'trigger just outside the black sphere');
assert.equal(rampK(APPROACH_K * R, R), 0); assert.equal(rampK(1.1 * R, R), 1); near(rampK((APPROACH_K - RAMP_K / 2) * R, R), .5, 1e-12, 'smooth ramp');
let o = step(s, { dt: .1, eligible: true, ...hole, dist: 1.3 * R }); s = o.s; assert.deepEqual(o.ev, ['approach']); assert.equal(s.phase, 'approach');
assert.equal(step(s, { dt: .1, eligible: false, ...hole, dist: 1.3 * R }).s.phase, 'idle', 'leaving Fly / blocked ends it');
assert.equal(step(s, { dt: .1, eligible: true, ...hole, dist: (LEAVE_K + .1) * R }).s.phase, 'idle', 'flying away ends it');
assert.equal(step(s, { dt: .1, eligible: true, ...hole, dist: (APPROACH_K + LEAVE_K) / 2 * R }).s.phase, 'approach', 'hysteresis');
// in the hysteresis band and at the very edge everything is still off (no pop)
let v = visuals({ ...s, tau: dilation(1.4 * R, rs) }, { dist: 1.4 * R }); assert.ok(v.lens === 0 && v.k === 0 && v.warp === 1 && v.tauFx === 1 && !v.hud, 'edge: nothing yet');
v = visuals({ ...s, tau: dilation(1.25 * R, rs) }, { dist: 1.25 * R }); assert.ok(v.lens > .3 && v.lens < .7 && v.warp > 1 && v.warp < 1.2 && v.tauFx > .9 && v.hud, 'ramping in');
// rooftop safety: no hole's band ever reaches its own rooftop (+8 m standing camera) even at full burn
{ const { blackHoleRadius } = await import('./blackhole-radius.mjs'); const { blackHoleAltitude } = await import('./blackhole-altitude.mjs');
  for (const st of ['verified', 'partial', 'unverified']) for (const f of [0, .01, .2, .5, .9652, 1]) for (const token of ['BURN', 'IMM', 'XRPyro']) {
    const Rr = blackHoleRadius({ fraction: f, status: st, token }); const y = blackHoleAltitude({ rooftop: 100, radius: Rr, fraction: f, verified: st === 'verified' });
    assert.ok(y - LEAVE_K * Rr > 100 + 8, `${st} ${token} f=${f}: trigger band ${(y - LEAVE_K * Rr).toFixed(1)} clears roof`); } }
// hovering at 1.1 rs: your clock vs the City clock follow sqrt(1 − rs/r)
({ s } = run(s, { eligible: true, ...hole, dist: 1.1 * rs }, .2, .1));
const a0 = { p: s.proper, c: s.city };
({ s } = run(s, { eligible: true, ...hole, dist: 1.1 * rs }, 2, .1));
near(s.tau, dilation(1.1 * rs, rs), 1e-12);
assert.ok(s.proper - a0.p > 1.95 && s.proper - a0.p < 2.15, 'proper ≈ real time');
const ratio = (s.city - a0.c) / (s.proper - a0.p);
near(ratio, 1 / dilation(1.1 * rs, rs), 1e-6, 'City clock runs 1/τ faster');
v = visuals(s, { dist: 1.1 * rs }); assert.equal(v.lens, 1); assert.ok(v.warp > 2 && v.warp <= MAX_WARP && MAX_WARP <= 3 && v.hud, 'capped speed-up');
assert.ok(MAX_BLUE <= 2.5); assert.ok(s.tau < .31, 'HUD still gets the real τ');
// cross
o = step(s, { dt: .05, eligible: true, ...hole, dist: rs * .99 }); s = o.s; assert.deepEqual(o.ev, ['cross']); assert.equal(s.phase, 'horizon');
let r1 = run(s, { eligible: true, token: 'BURN', R, dist: 0 }, HORIZON_S - .1, .05); s = r1.s; assert.equal(s.phase, 'horizon');
v = visuals(s); assert.ok(v.tunnel > .9 && v.fade > .5);
o = step(s, { dt: .2, eligible: true, token: 'BURN', R, dist: 0 }); s = o.s; assert.deepEqual(o.ev, ['enterPast']); assert.equal(s.phase, 'past');
// in the past: stays while Replay is open, the City clock races at the cap
const c0 = s.city, p0 = s.proper;
({ s } = run(s, { eligible: true, token: 'BURN', R, dist: 0, pastOpen: true }, 3, .1)); assert.equal(s.phase, 'past');
near((s.city - c0) / (s.proper - p0), 1 / TAU_FLOOR, 1e-6);
// a Replay that never opened (pastOpen false right away) is given 1 s before falling back
assert.equal(step({ ...s, t: .2 }, { dt: .1, eligible: true, token: 'BURN', R, dist: 0, pastOpen: false }).s.phase, 'past');
assert.equal(step({ ...s, t: 1.2 }, { dt: .1, eligible: true, token: 'BURN', R, dist: 0, pastOpen: false }).s.phase, 'return', '✕ Live closes the past');
assert.equal(step(s, { dt: .1, eligible: true, token: 'BURN', R, dist: 0, pastFailed: true }).s.phase, 'return', 'history unavailable');
o = step(s, { dt: .1, eligible: true, token: 'BURN', R, dist: 0, pastOpen: true, escape: true }); s = o.s; assert.deepEqual(o.ev, ['leavePast']);
v = visuals({ ...s, t: RETURN_S * .2 }); assert.ok(v.flash > .9, 'white-hole flash');
r1 = run(s, { eligible: true, token: 'BURN', R, dist: 0 }, RETURN_S + .2, .1); s = r1.s;
assert.ok(r1.evs.includes('home')); assert.equal(s.phase, 'approach');
assert.ok(s.payoff && s.payoff.city > 200 * 3 && s.payoff.city > s.payoff.proper * 50, 'payoff: City aged far more than you');
assert.ok(s.proper < .3);
// re-armed: no instant second crossing
assert.equal(step(s, { dt: .1, eligible: true, ...hole, dist: rs * .5 }).s.phase, 'approach', 'rearm delay');
assert.equal(step({ ...s, rearm: 0 }, { dt: .1, eligible: true, ...hole, dist: rs * .5 }).s.phase, 'horizon');
// switching to another hole while approaching ends this session first
assert.equal(step(s, { dt: .1, eligible: true, token: 'IMM', R: 10, dist: 30 }).s.phase, 'idle');
// long frames are capped
assert.ok(step(initial(), { dt: 99, eligible: true, ...hole, dist: 3 * R }).s.t <= .25);
assert.equal(REARM_S > 0 && HORIZON_S > 1 && RETURN_S > 1, true);

// --- wiring
const src = readFileSync(new URL('./blackhole-dive.mjs', import.meta.url), 'utf8');
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const lock = readFileSync(new URL('./amm-lock.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const rep = readFileSync(new URL('./replay.js', import.meta.url), 'utf8');
assert.match(src, /Q\.get\('bhdive'\) !== '0'/, 'kill switch ?bhdive=0');
assert.match(src, /bhtest/); assert.match(src, /if \(TEST\) Object\.assign\(api/, 'test hooks gated');
assert.match(src, /compileAsync/, 'lens program warmed at boot');
assert.doesNotMatch(src, /new THREE\.(Point|Spot|Directional|Hemisphere|Ambient)Light/, 'no lights (tip 25)');
assert.doesNotMatch(src, /S\.fog\.(density|color)\s*=|U\.(storm|wet|day)\.value\s*=/, 'never writes market weather');
assert.match(src, /defines: \{ STEPS \}/, 'one program per session, step count chosen once by tier');
assert.match(src, /TIER === 'low' \? 0/, 'low tier: analytic lens, no ray march');
assert.match(src, /window\.__jet\?\.fly && !c\.P\?\.onGround/, 'jetpack must be airborne; walkers never trigger');
assert.match(src, /pass\.enabled = on;/, 'lens pass off (zero cost) when not active');
assert.match(app, /import '\.\/blackhole-dive\.mjs'/); assert.match(app, /window\.__timeWarp/); assert.match(app, /replay:async\(\)=>/);
assert.match(lock, /api\.holes = /); assert.match(lock, /st\.hidden !== k/);
assert.doesNotMatch(lock.split('api.holes')[1] || '', /blackHoleRadius\(/, 'hooks do not resize holes');
assert.match(sw, /'js\/blackhole-dive-core\.mjs', 'js\/blackhole-dive\.mjs'/, 'precached');
assert.match(rep, /o\.at!=null/); assert.match(rep, /cancelTween/);
console.log('blackhole-dive-core: ok');
