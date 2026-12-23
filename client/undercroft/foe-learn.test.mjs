// Self-learning foes (foe-learn.mjs pure core, foe-learn.js runtime, foe-learn-sim.mjs duel sim, hooks). Covers: Thompson
// sampling finds the best arm and re-adapts after the best arm changes (decay); posteriors stay bounded; the learner beats
// plain pressing against five scripted player styles in the duel sim and settles on a near-best tactic for each; the
// player model reads strafe side / heavy / ranged / block / dodge habits; the director's knobs stay inside their caps,
// show mercy after two deaths and recover; the Thornmother learns the wind-up timing a fixed-reaction dodger misses and
// never shortens a telegraph below T.minWind; save cleaning (old saves, garbage, bounds, size); the runtime with mock foes
// (windows open/close and learn, damage credit, tempo hook) and Adaptive-off / ?learnai=0 leaving foe-ai exactly as #774;
// per-foe cost; wiring.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const FL = await import('./foe-learn.mjs');
const SIM = await import('./foe-learn-sim.mjs');
const FA = await import('./foe-ai.mjs');
assert.equal(FL.LEARNAI, true);

// ---------- bandit core
{ const rand = FL.rng(3), means = { a: .2, b: .5, c: .75, d: .4 }, names = Object.keys(means), tb = FL.arms(names); const picks = [];
  for (let i = 0; i < 600; i++) { const n = FL.thompson(tb, names, rand); picks.push(n); FL.reward(tb, n, rand() < means[n] ? 1 : 0); }
  const late = picks.slice(-200).filter(p => p === 'c').length; assert.ok(late > 150, 'Thompson settles on the best arm: ' + late + '/200');
  // the world changes: d becomes best; decay lets it re-adapt
  const m2 = { a: .2, b: .5, c: .3, d: .85 }; const p2 = [];
  for (let i = 0; i < 500; i++) { const n = FL.thompson(tb, names, rand); p2.push(n); FL.reward(tb, n, rand() < m2[n] ? 1 : 0); }
  const late2 = p2.slice(-150).filter(p => p === 'd').length; assert.ok(late2 > 100, 're-adapts after the best tactic changes: ' + late2 + '/150'); }
{ const rand = FL.rng(9), names = ['x', 'y', 'z'], tb = FL.arms(names);
  for (let i = 0; i < 20000; i++) FL.reward(tb, names[i % 3], rand() * 1.4 - .2);
  for (const c of Object.values(tb)) { assert.ok(c[0] >= 1 && c[1] >= 1, 'never below the prior'); assert.ok(c[0] + c[1] <= FL.T.cap + 1e-9, 'capped: ' + c); } }
for (let i = 0; i < 200; i++) { const v = FL.sampleBeta(.7 + i % 5, 1 + i % 7, FL.rng(i + 1)); assert.ok(v >= 0 && v <= 1); }
assert.equal(FL.rewardOf({ dealtF: 5 }), 1); assert.equal(FL.rewardOf({ takenF: 1, died: true }), 0); assert.ok(FL.rewardOf({ heals: 1 }) > FL.rewardOf({}), 'forcing a heal is rewarded');

// ---------- duel sim: learner vs five scripted player styles
const t0 = performance.now(), table = {};
for (const s of SIM.STYLES) { table[s] = {}; for (const t of FL.TACTICS.redcap) table[s][t] = SIM.evalFixed(s, t, 150, 5); }
const summary = [];
for (const s of SIM.STYLES) {
  const press = table[s].press, best = Math.max(...Object.values(table[s]));
  let last = 0; const cnt = {}; let ctx = 0, style = [];
  for (const seed of [21, 22]) { const R = SIM.runLearner(s, 300, FL.newState(), seed); last += R.rs.slice(-100).reduce((a, b) => a + b, 0) / 200; for (const p of R.picks.slice(-100)) cnt[p] = (cnt[p] || 0) + 1; ctx = FL.ctxOf(R.S.m); style = FL.styleOf(R.S.m); }
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
  summary.push(`${s}: press ${press.toFixed(2)} -> learned ${last.toFixed(2)} (best fixed ${best.toFixed(2)}, mostly ${top})`);
  if (best - press > .15) assert.ok(last > press + .1, `${s}: learner (${last.toFixed(3)}) beats pressing (${press.toFixed(3)})`);
  else assert.ok(last > press - .03, `${s}: learner no worse than pressing`);
  assert.ok(table[s][top] >= best - .12, `${s}: settles on a near-best tactic (${top} ${table[s][top].toFixed(3)} vs best ${best.toFixed(3)})`);
  if (s === 'cleaver') assert.ok(ctx & 4, 'cleaver read as a heavy hitter: ' + style);
  if (s === 'turtle') assert.ok(ctx & 2, 'turtle read as a blocker: ' + style);
}
const simMs = performance.now() - t0;

// ---------- player model
{ const m = FL.newModel(); for (let i = 0; i < 120; i++) FL.observe(m, { dt: .25, atk: i % 4 === 0 ? 1 : 0, heavy: true, lat: -2.5, rad: 0, dist: 2, hpF: .9 });
  assert.ok(FL.styleOf(m).includes('strafes left') && FL.styleOf(m).includes('leans on heavy swings / Cleave'), FL.styleOf(m).join()); assert.equal(FL.ctxOf(m) & 4, 4);
  const k = FL.newModel(); for (let i = 0; i < 120; i++) FL.observe(k, { dt: .25, atk: i % 5 === 0 ? 1 : 0, rangedAtk: true, lat: 2, rad: 2, dist: 10, hpF: .3 });
  assert.equal(FL.ctxOf(k) & 8, 8, 'kiter'); assert.ok(FL.styleOf(k).includes('strafes right') && FL.styleOf(k).includes('backs off at low health'));
  const b = FL.newModel(); for (let i = 0; i < 120; i++) FL.observe(b, { dt: .25, blocking: i % 2 === 0, dodged: i % 3 === 0 ? 1 : 0, dist: 2, hpF: 1 }); assert.equal(FL.ctxOf(b) & 3, 3, 'blocker + dodger');
  // habits fade
  for (let i = 0; i < 200; i++) FL.observe(m, { dt: .25, atk: 0, lat: 0, dist: 2, hpF: 1 }); assert.ok(m.atk < .05, 'attack rate fades'); }

// ---------- director
{ const D = FL.newDirector(); for (let i = 0; i < 40; i++) FL.fightEnd(D, { won: true, hpF: 1 });
  let k = FL.knobs(D); assert.ok(D.L <= 1 && D.L > .5, 'stomping fights raises the level'); assert.ok(k.cdMul >= .88 - 1e-9 && k.dmgMul <= 1.08 + 1e-9 && k.tokens === 3, JSON.stringify(k));
  FL.fightEnd(D, { died: true }); FL.fightEnd(D, { died: true }); k = FL.knobs(D); assert.ok(D.L <= -.5 && k.explore === false && k.tokens === 1 && k.dmgMul < 1 && k.cdMul > 1, 'mercy after two deaths: ' + JSON.stringify(k));
  for (let i = 0; i < 6; i++) FL.fightEnd(D, { won: true, hpF: .9 }); k = FL.knobs(D); assert.equal(k.explore, true, 'learned tactics come back once fights are won again');
  for (let L = -1; L <= 1; L += .1) { const q = FL.knobs({ L }); assert.ok(q.cdMul >= .88 - 1e-9 && q.cdMul <= 1.12 + 1e-9 && q.dmgMul >= .92 - 1e-9 && q.dmgMul <= 1.08 + 1e-9 && [1, 2, 3].includes(q.tokens)); }
  assert.deepEqual(FL.knobs(D, false), { cdMul: 1, dmgMul: 1, tokens: 99, explore: true, L: 0 }, 'off = neutral'); }

// ---------- Thornmother tempo: a dodger who always rolls .38 s after the wind-up starts (i-frames .41-.81 s)
{ const S = FL.newState(), rand = FL.rng(4), BITE = { n: 'bite', wind: .5, hit: .66 }, POUNCE = { n: 'pounce', wind: .4, hit: .62 }; const late = [];
  for (let i = 0; i < 300; i++) { const A = i % 2 ? BITE : POUNCE, m = FL.tempoPick(S, A.n, A.wind, 1, rand);
    assert.ok(A.wind / m >= FL.T.minWind - 1e-9, 'telegraph never shorter than ' + FL.T.minWind + ' s'); if (A === POUNCE) assert.notEqual(m, 1.12, 'pounce never sped up past the floor');
    const hitT = A.hit / m, dodged = hitT > .41 && hitT < .81; FL.tempoLearn(S, A.n, m, dodged ? 0 : 1); if (i >= 200 && A === BITE) late.push(m); }
  const slow = late.filter(m => m === .76).length; assert.ok(slow > late.length * .7, 'learns to hold the bite past the roll: ' + slow + '/' + late.length);
  const ps = FL.pounceShare(S); assert.ok(ps >= .2 && ps <= .5); }

// ---------- save cleaning / migration
const R = await import('./rpg-core.mjs');
{ const old = { hero: null, settings: { tier: 'low', sens: 1.2 }, world: { hour: 9 } }; const v = R.validate(old); assert.equal(v.learn, undefined, 'old saves have no learn block'); assert.equal(v.settings.adaptive, undefined, 'Adaptive foes defaults on');
  assert.equal(R.validate({ settings: { adaptive: false } }).settings.adaptive, false, 'off survives a reload'); assert.equal(R.validate({ settings: { adaptive: 'no' } }).settings.adaptive, undefined);
  const g = R.validate({ learn: { m: { atk: 'x', strafe: 9, heavy: -3 }, b: { redcap: { all: { press: [999, -4], bogus: [3, 3] }, c: { 4: { bait: [30, 50] }, 99: {}, x: {} } }, dragons: {} }, t: { bite: { '1': [2, 2], '7': [9, 9] }, laser: {} }, d: { L: 7, deaths: 40 } } }).learn;
  assert.equal(g.m.atk, 0); assert.equal(g.m.strafe, 1); assert.equal(g.m.heavy, 0); assert.deepEqual(Object.keys(g.b), ['redcap']); assert.equal(g.b.redcap.all.bogus, undefined);
  const pr = g.b.redcap.all.press; assert.ok(pr[0] + pr[1] <= FL.T.cap + .01 && pr[1] >= 1); assert.deepEqual(Object.keys(g.b.redcap.c), ['4']); assert.ok(g.b.redcap.c[4].bait[0] + g.b.redcap.c[4].bait[1] <= FL.T.cap + .01);
  assert.deepEqual(Object.keys(g.t), ['bite']); assert.equal(g.t.bite['7'], undefined); assert.equal(g.d.L, 1); assert.equal(g.d.deaths, 9);
  // a well-trained state round-trips and stays small
  const S = FL.newState(), rand = FL.rng(8);
  for (let i = 0; i < 4000; i++) { const grp = Object.keys(FL.TACTICS)[i % 6], ctx = (i * 7) % 16, tac = FL.pickTactic(S, grp, ctx, rand); FL.learn(S, grp, ctx, tac, rand()); FL.observe(S.m, { dt: .25, atk: i % 3 ? 0 : 1, lat: 1, dist: 3, hpF: .5 }); }
  for (let i = 0; i < 200; i++) { FL.tempoLearn(S, 'bite', FL.TEMPO[i % 4], i % 2); FL.tempoLearn(S, 'pounce', FL.TEMPO[i % 4], 1); FL.fightEnd(S.d, { won: true, hpF: .5 }); }
  for (const G of Object.values(S.b)) assert.ok(Object.keys(G.c).length <= FL.T.maxCtx, 'at most ' + FL.T.maxCtx + ' contexts kept per group');
  const packed = FL.packLearn(S), json = JSON.stringify(packed); assert.ok(json.length < 7000, 'learn block stays small: ' + json.length + ' B');
  const back = R.validate({ learn: JSON.parse(json) }).learn; assert.deepEqual(back, packed, 'round-trips through validate');
  assert.equal(FL.bestOf(back, 'redcap', 4) != null, true); }

// ---------- runtime with mock foes (foe-learn.js + foe-ai.mjs tick; actors.js ATK)
const { createFoeLearn } = await import('./foe-learn.js');
// The runtime seeds itself from the clock. Use one known encounter and tempo sequence in CI.
function seededFoeLearn(G) {
  const realNow = Date.now;
  try { Date.now = () => 1700000000000; return createFoeLearn(G); }
  finally { Date.now = realNow; }
}
const ATKS = (await import('./actors.js')).ATK;
class Foe { constructor(k, x, z, o = {}) { Object.assign(this, { k, x, z, hp: 60, max: 60, state: 'chase', aggro: true, called: true, alive: true, st: { spd: 4, reach: 2.1, dmg: 10, guard: k === 'brigand' ? 1 : 0 }, cd: 0, yaw: 0, r: .45, guard: 0, a: { curName: '', play(n) { this.curName = n; } } }, o); this.aiHome = [x, z]; }
  moveToward(tx, tz, dt, spd) { const dx = tx - this.x, dz = tz - this.z, l = Math.hypot(dx, dz); if (l < 1e-6) return; const s = Math.min(l, spd * dt); this.x += dx / l * s; this.z += dz / l * s; }
  faceTo(x, z) { this.yaw = Math.atan2(x - this.x, z - this.z); } place() { } startAttack(a) { this.state = 'attack'; this.atk = a; this.t = 0; this.started = (this.started || 0) + 1; this.G.atks.push(this.k + ':' + (a && a.clip)); } }
function world(enemies, settings = {}) { const G = { t: 0, realm: 'world', vale: {}, atks: [], stats: { hp: 100, kind: 'one' }, save: { settings, hero: {} }, player: { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, alive: true, hp: 100, state: 'move' }, enemies, sfx() { }, foeSay() { } };
  G.enemyStrike = (e, a) => { G.player.hp -= a.dmg; }; for (const e of enemies) e.G = G; return G; }
function run(G, secs, dt = 1 / 30, after) { for (let i = 0; i < secs / dt; i++) { G.t += dt; if (G.foeLearn) G.foeLearn.update(dt);
  for (const e of G.enemies) { if (!e.alive) continue; if (e.state === 'attack') { e.t += dt; if (e.t > .5 && !e.hit) { e.hit = 1; G.enemyStrike(e, { dmg: e.st.dmg, reach: 2, arc: 1 }); } if (e.t > 1) { e.state = 'chase'; e.hit = 0; e.cd = 1.2; } continue; }
    const d = Math.hypot(e.x - G.player.x, e.z - G.player.z); e.cd -= dt; if (!FA.tick(e, dt, d) && e.state === 'chase' && d > e.st.reach * .85) e.moveToward(G.player.x, G.player.z, dt, e.st.spd); }
  if (after) after(G); } }
{ // windows open on engagement, close + learn on death; damage is credited to the foe that dealt it
  const es = [new Foe('brigand', 8, 0), new Foe('wolf', -8, 1)], G = world(es); G.foeLearn = seededFoeLearn(G); assert.ok(G.foeLearn && G.foeLearn.on);
  run(G, 3); const inf = G.foeLearn.info(); assert.equal(inf.active.length, 2, 'both foes have a tactic: ' + JSON.stringify(inf.active));
  assert.ok(FL.TACTICS.redcap.includes(es[0].lrn.tac) && FL.TACTICS.beast.includes(es[1].lrn.tac));
  run(G, 6); assert.ok(G.player.hp < 100, 'foes fought'); es[0].hp = 0; es[0].alive = false; run(G, .1);
  const st = G.foeLearn.info().stats; assert.ok(st.windows >= 1 && st.last, 'a window closed and was learned from: ' + JSON.stringify(st));
  const sum = Object.values(G.save.learn.b).reduce((n, g) => n + Object.values(g.all).reduce((m, c) => m + c[0] + c[1] - 2, 0), 0); assert.ok(sum > .5, 'evidence recorded in the save block');
  // the hero dies: windows close with the kill, the director records a death
  G.player.alive = false; run(G, .3); assert.equal(G.save.learn.d.deaths, 1); G.foeLearn.dispose(); }
{ // Thornmother tempo hook + pounce share
  const tm = new Foe('thornmother', 3, 0), G = world([tm]); G.foeLearn = seededFoeLearn(G); const seen = new Set();
  for (let i = 0; i < 200; i++) { const a = ATKS.thornmother[i % 2], m = G.foeLearn.tempo(tm, a); seen.add(m); assert.ok(a.wind / m >= FL.T.minWind - 1e-9); G.enemyStrike(tm, { dmg: 5, name: a.n }); }
  assert.ok(seen.size >= 2, 'tries different timings'); G.foeLearn.update(.3); assert.ok(tm.aiPounceP >= .2 && tm.aiPounceP <= .5); assert.equal(G.foeLearn.tempo(new Foe('brigand', 0, 0), ATKS.brigand[0]), 1, 'only the Thornmother varies timing'); }
// Adaptive off and ?learnai=0 leave the #774 foe AI exactly as it was
function trace(mk) { const es = [new Foe('brigand', 12, .5), new Foe('brigand', 12.5, 0), new Foe('wolf', 11, -2), new Foe('skeleton', -9, 3)], G = world(es, mk === 'off' ? { adaptive: false } : {}); for (const e of es) { e.cd = 9; e.aiSeed = 5; }
  if (mk !== 'none') G.foeLearn = seededFoeLearn(G); const out = []; run(G, 4, 1 / 30, g => out.push(g.enemies.map(e => e.x.toFixed(6) + ',' + e.z.toFixed(6) + ',' + e.state).join(';'))); return { out, G }; }
{ const base = trace('none'), off = trace('off'); assert.equal(off.G.foeLearn.on, false); assert.deepEqual(off.out, base.out, 'Adaptive foes off = #774 behaviour, frame for frame');
  assert.equal(off.G.foeLearn.tempo(new Foe('thornmother', 0, 0), ATKS.thornmother[0]), 1); off.G.foeLearn.update(.3); assert.equal(off.G.enemies.some(e => e.lrn), false);
  const on = trace('on'); assert.notDeepEqual(on.out, base.out, 'with Adaptive foes on, the same fight plays out differently'); }
{ globalThis.location = { search: '?entry=vale&learnai=0' }; const off = await import('./foe-learn.mjs?killswitch'); assert.equal(off.LEARNAI, false);
  assert.match(read('./foe-learn.js'), /if \(!FL\.LEARNAI\) return null;/, 'runtime is not created with ?learnai=0 (so G.foeLearn is false and every hook falls through)'); globalThis.location = undefined; }
{ // toggling at runtime
  const es = [new Foe('brigand', 5, 0)], G = world(es); G.foeLearn = seededFoeLearn(G); run(G, 1); assert.ok(es[0].lrn); G.foeLearn.setOn(false); assert.equal(es[0].lrn, null); assert.equal(G.foeLearn.steer(es[0], .03, 5), false); G.foeLearn.setOn(true); assert.equal(G.foeLearn.on, true); }

// ---------- cost: steering + decisions for 12 engaged foes
{ const es = Array.from({ length: 12 }, (_, i) => new Foe(['brigand', 'wolf', 'spider', 'skeleton', 'cutthroat'][i % 5], Math.sin(i) * 9, Math.cos(i) * 9)), G = world(es); G.foeLearn = seededFoeLearn(G); G.player.hp = 1e9;
  run(G, 2); const t1 = performance.now(), frames = 900; run(G, frames / 30); const per = (performance.now() - t1) / frames / es.length;
  assert.ok(per < .05, 'per foe per frame ' + per.toFixed(4) + ' ms (incl. the foe-ai tick and the mock sim)'); summary.push(`cost: ${(per * 1000).toFixed(1)} µs per foe per frame in node (foe-ai tick + learner + mock)`); }

// ---------- wiring
const act = read('./actors.js'), game = read('./game.js'), ai = read('./foe-ai.mjs'), mmo = read('./vale-mmo.js'), core = read('./rpg-core.mjs'), ui = read('./ui.js');
assert.match(ai, /if \(G\.foeLearn && G\.foeLearn\.steer\(e, dt, d\)\) return true;/); assert.ok(ai.indexOf('G.foeLearn.steer') > ai.indexOf('shouldFlee({') && ai.indexOf('G.foeLearn.steer') < ai.indexOf('if (NO_FLANK.has(e.k) || e.think) return false;'), 'after flee/leash/pounce, before flanks');
assert.match(act, /this\.G\.foeLearn \? this\.G\.foeLearn\.tempo\(this, atk\) : 1/); assert.match(mmo, /this\.aiPounceP \|\| \.35/);
assert.match(game, /import \{ createFoeLearn \} from '\.\/foe-learn\.js';/); assert.match(game, /G\.foeLearn = createFoeLearn\(G, \{ persist \}\) \|\| false;/); assert.match(game, /G\.foeLearn\.dispose\(\)/); assert.match(game, /G\.setAdaptive = /);
assert.match(core, /s\.learn = cleanLearn\(raw\.learn\)/); assert.match(ui, /id="oAdapt">Adaptive foes: /);
assert.doesNotMatch(read('./foe-learn.js'), /new THREE\.|Light\(|Material\(/, 'no meshes, materials or lights (no new shader programs)');
assert.match(read('./assets/CREDITS.md'), /self-learning foes/i);
for (const src of [act, game, ai, mmo]) for (const line of src.split('\n')) if (/foeLearn|aiPounceP/.test(line)) { const code = line.replace(/\/\/[^'"`]*$/, ''); assert.doesNotMatch(code, /\/\/ .*\b(this|G)\./, 'no mid-line // swallowing code: ' + line.slice(0, 80)); }
console.log('foe-learn ok: bandit, bounds, duel sim (' + Math.round(simMs) + ' ms), model, director, tempo, save, runtime, kill switches, cost, wiring\n  ' + summary.join('\n  '));
