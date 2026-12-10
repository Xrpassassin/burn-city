// node client/conquest/conquest-core.test.mjs — Ground Conquest rules + commander AI (pure, no DOM):
// classes/unlocks/guns, posts + capture + bleed + tickets, abilities, humans taking AI slots, bot class picks, snapshot,
// medals, the Yuka goals excerpt vs the full Yuka build, commander orders + per-faction character, file sizes.
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import * as K from './conquest-core.mjs';
import { createCommander, WEIGHTS, CLASS_MIX } from './commander.mjs';
import * as Y from '../vendor/yuka/goals.mjs';
const here = p => new URL(p, import.meta.url);

// ---- classes: 3 open + 3 unlockable, one ability each, a baked gun for every power × class, one elite per side
assert.equal(K.CLASS_IDS.length, 6);
assert.deepEqual(K.CLASS_IDS.filter(c => K.unlocked(c, 0)), ['trooper', 'heavy', 'sniper']);
for (const c of Object.values(K.CLASSES)) { assert.ok(c.ab && c.ab.cd > 0 && c.ab.name && c.ab.text, c.id + ' has one ability'); assert.ok(c.hp > 0 && c.speed > 0 && c.mag > 0); }
for (const [pw, m] of Object.entries(K.GUNS)) for (const c of K.CLASS_IDS) { assert.ok(m[c], `${pw}/${c} gun`); for (const s of ['', '-lo']) assert.ok(existsSync(here(`../assets/guns/${m[c]}${s}.glb`)), `${m[c]}${s}.glb shipped`); }
assert.equal(K.OLD_CLASS.rifleman, 'trooper'); assert.equal(K.addUnit(K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr' }), 'p', 'scout', true).cls, 'sniper', 'old saved class ids map');
const credits = readFileSync(here('../city-credits.html'), 'utf8');
for (const a of ['hunter26', 'pixelgrapher', 'valerij1987', 'BloedSkrif', 'Pieter Ferreira', 'wburton']) assert.ok(credits.includes(a), 'credit ' + a);
assert.ok(credits.includes('id="guns"'));

// ---- battle setup: 3 posts (A ours, B neutral, C theirs), AI fills both sides, bots spread over classes, elite ≤ 1 per side
const st = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 24, seed: 7 });
assert.deepEqual(st.posts.map(p => p.own), ['p', null, 'e']); assert.equal(st.tickets.p, K.TICKETS);
assert.equal(st.units.filter(u => u.side === 'e').length, 12); assert.equal(st.units.filter(u => u.side === 'p').length, 11, 'one slot left for the player');
for (const s of ['p', 'e']) { assert.ok(st.units.filter(u => u.side === s && u.cls === 'elite').length <= 1); assert.ok(new Set(st.units.filter(u => u.side === s).map(u => u.cls)).size >= 5, 'bots use most classes'); }
assert.ok(st.units.every(u => u.alive), 'everyone spawned');
const def = K.createBattle({ sector: 'ash-field', me: 'covenant', foe: 'corsairs', defend: true, bonus: 20 });
assert.deepEqual(def.posts.map(p => p.own), ['e', 'p', 'p']); assert.equal(def.tickets.p, K.TICKETS + 20);
assert.deepEqual(K.makeMap('cri-gate'), K.makeMap('cri-gate'), 'maps are deterministic');

// ---- capture: standing in a ring moves it; contested freezes; captures credit the soldiers in the ring
const c1 = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 3 });
for (const u of c1.units) { u.alive = false; u.respawn = 1e9; }
const me = K.addUnit(c1, 'p', 'trooper', false); me.alive = true; me.hp = 100; const B = c1.posts[1]; me.x = B.x; me.z = B.z;
for (let i = 0; i < 200 && B.own !== 'p'; i++) K.step(c1, .1);
assert.equal(B.own, 'p'); assert.equal(me.caps, 1, 'capture credited');
const foe = K.addUnit(c1, 'e', 'trooper', true); foe.alive = true; foe.x = B.x + 1; foe.z = B.z; foe.ai = false;
const prog = B.prog; K.step(c1, 1); assert.equal(B.who, 'both'); assert.equal(B.prog, prog, 'contested post frozen');
// bleed: holding more posts drains the other side
const bl = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4 }); for (const u of bl.units) { u.alive = false; u.respawn = 1e9; u.ai = false; }
bl.posts[1].own = 'p'; bl.posts[1].prog = 1; const e0 = bl.tickets.e; for (let i = 0; i < 100; i++) K.step(bl, .1);
assert.equal(bl.tickets.e, e0 - Math.floor(10 / K.BLEED_S)); assert.equal(bl.tickets.p, K.TICKETS);
// tickets out ends the battle
bl.tickets.e = 0; K.step(bl, .1); assert.deepEqual([bl.over.win, bl.over.why], ['p', 'tickets']);

// ---- abilities
const ab = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 9 }); for (const u of ab.units) { u.alive = false; u.respawn = 1e9; u.ai = false; }
const mk = (side, cls, x, z) => { const u = K.addUnit(ab, side, cls, false); u.alive = true; u.hp = K.CLASSES[cls].hp; u.x = x; u.z = z; return u; };
const tr = mk('p', 'trooper', 0, 0); assert.ok(K.ability(ab, tr)); assert.ok(K.speedOf(ab, tr) > K.CLASSES.trooper.speed * 1.5); assert.equal(K.ability(ab, tr), false, 'cooldown');
ab.t += K.CLASSES.trooper.ab.cd + .1; assert.equal(K.speedOf(ab, tr), K.CLASSES.trooper.speed, 'sprint wore off'); assert.ok(K.ability(ab, tr), 'ready again after the cooldown');
const hv = mk('p', 'heavy', 0, 5), t1 = mk('e', 'trooper', 20, 5), t2 = mk('e', 'trooper', 22, 6), far = mk('e', 'trooper', 40, 5);
K.ability(ab, hv); assert.ok(hv.rocket); hv.cd = 0; const dealt = K.shoot(ab, hv, t1); assert.ok(dealt > K.ROCKET_DMG, 'rocket splash hits both clustered foes');
assert.ok(t1.hp < 100 && t2.hp < 100 && far.hp === 100); assert.equal(hv.rocket, false);
const en = mk('p', 'engineer', 30, 30), hurtAlly = mk('p', 'sniper', 33, 30); hurtAlly.hp = 10; hurtAlly.mag = 0;
K.ability(ab, en); assert.equal(hurtAlly.hp, 50); assert.equal(hurtAlly.mag, K.CLASSES.sniper.mag);
const of = mk('p', 'officer', -30, -30), buddy = mk('p', 'trooper', -26, -30);
assert.equal(K.aura(ab, buddy), .1, 'officer aura'); assert.equal(K.aura(ab, of), 0, 'not on himself'); K.ability(ab, of); assert.equal(buddy.buff, 'rally');
const el = mk('p', 'elite', 60, 60); K.ability(ab, el); K.hurt(ab, el, 100); assert.equal(el.hp, K.CLASSES.elite.hp - 40, 'overshield takes 60 % off');
const sn = mk('p', 'sniper', 80, 80), tgt = mk('e', 'heavy', 85, 80); K.ability(ab, sn); assert.ok(sn.focus); sn.cd = 0; ab.rand = () => 0; K.shoot(ab, sn, tgt); assert.equal(tgt.hp, 150 - 88, 'focused shot = double damage');

// ---- real players take AI slots on their side; AI comes back when they leave
const hu = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 12 });
assert.equal(K.setHumans(hu, 3), 3); assert.equal(hu.units.filter(u => u.side === 'p' && u.ai && !u.bench).length, 3);
for (let i = 0; i < 100; i++) K.step(hu, .1); assert.ok(hu.units.filter(u => u.bench).every(u => !u.alive), 'benched AI stay off the field');
assert.equal(K.setHumans(hu, 1), 5); for (let i = 0; i < 20; i++) K.step(hu, .1); assert.equal(hu.units.filter(u => u.side === 'p' && u.ai && !u.bench).length, 5); assert.ok(hu.units.filter(u => u.side === 'p' && u.ai && u.alive).length >= 4, 'AI back on the field');

// ---- snapshot round trip for co-op guests
const s1 = K.createBattle({ sector: 'cri-shoals', me: 'corsairs', foe: 'lattice', cap: 24, seed: 2 }); for (let i = 0; i < 200; i++) K.step(s1, .1);
const s2 = K.createBattle({ sector: 'cri-shoals', me: 'corsairs', foe: 'lattice', cap: 24, seed: 99 }); K.applySnapshot(s2, JSON.parse(JSON.stringify(K.snapshot(s1))));
assert.deepEqual(s2.tickets, s1.tickets); assert.deepEqual(s2.posts.map(p => p.own), s1.posts.map(p => p.own));
assert.deepEqual(s2.units.filter(u => u.ai).map(u => [u.id, u.cls, +u.x.toFixed(1)]), s1.units.filter(u => u.ai).map(u => [u.id, u.cls, +u.x.toFixed(1)]));

// ---- medals
const md = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr' }), hero = K.addUnit(md, 'p', 'trooper', false); hero.kills = 12; hero.caps = 2; md.over = { win: 'p' }; md.tickets.p = 10;
assert.deepEqual(K.medals(md, hero), ['🎖 Top gun', '⚑ Post taker', '🛡 Untouchable', '★ Veteran', '⏳ Last stand']);

// ---- Yuka excerpt behaves like the full Yuka 0.7.8 build (same arbitration and goal processing)
const full = await import('../vendor/yuka/build/yuka.module.js');
for (const Lib of [Y, full]) {
  const owner = { log: [] }, brain = new Lib.Think(owner);
  class G extends Lib.Goal { constructor(o, n) { super(o); this.n = n; } activate() { owner.log.push('on:' + this.n); } execute() { this.status = Lib.Goal.STATUS.COMPLETED; } }
  const ev = (n, d, bias) => { const e = new Lib.GoalEvaluator(bias); e.calculateDesirability = () => d; e.setGoal = o => { brain.clearSubgoals(); brain.addSubgoal(new G(o, n)); }; return e; };
  brain.addEvaluator(ev('a', .5, 1)).addEvaluator(ev('b', .4, 1.5)).addEvaluator(ev('c', .9, .5));
  brain.execute(); brain.execute(); brain.execute();
  (Lib === Y ? globalThis.__yA = owner.log : globalThis.__yB = owner.log);
}
assert.deepEqual(globalThis.__yA, globalThis.__yB); assert.equal(globalThis.__yA[0], 'on:b', 'bias 1.5 × 0.4 beats 0.5 and 0.45');

// ---- commander: valid orders for both sides, bots take orders + re-pick classes, per-faction character shows
for (const [pw, w] of Object.entries(WEIGHTS)) assert.ok(w.assault > 0 && w.defend > 0 && w.centre > 0 && w.rally > 0 && w.focus > 0 && w.focus <= 1, pw);
assert.ok(Object.values(CLASS_MIX).every(m => K.CLASS_IDS.every(c => m[c] > 0)));
function run(pw, foe, seed) {
  const b = K.createBattle({ sector: ['burn-drift', 'ash-field', 'cri-gate'][seed % 3], me: pw, foe, cap: 12, seed }); K.addUnit(b, 'p', 'sniper', true); K.spawn(b, b.units.at(-1));
  const cm = createCommander(b, { power: { p: pw, e: foe } }), kinds = {}; let ordered = 0, classes = new Set();
  for (let i = 0; i < 4800 && !b.over; i++) { cm.update(.1); K.step(b, .1); if (i % 20 === 0) { const o = cm.order('p'); if (o) kinds[o.kind] = (kinds[o.kind] || 0) + 1; ordered = Math.max(ordered, b.units.filter(u => u.side === 'p' && u.post).length); } for (const u of b.units) classes.add(u.cls); }
  const o = cm.order('e'); assert.ok(o && b.posts.some(p => p.id === o.post), 'enemy commander has a real order');
  return { b, kinds, ordered, classes };
}
const cors = run('corsairs', 'covenant', 1), cov = run('covenant', 'corsairs', 1);
assert.ok(cors.b.over && cov.b.over, 'battles end'); assert.ok(cors.ordered >= 3, 'soldiers follow posts from the commander');
assert.ok(cors.classes.size >= 5, 'bots re-pick classes on respawn');
const share = (k, x) => (k[x] || 0) / Object.values(k).reduce((a, b) => a + b, 0);
assert.ok(share(cors.kinds, 'assault') > share(cov.kinds, 'assault'), 'Corsairs lean on assault more than the Covenant');
// fairness guard: over 24 seeds the commander side is not worse than plain nearest-post AI by more than noise. The extra
// soldier is an officer so both sides field the same opening mix (with the aim model a second sniper vs an officer swung the
// base win rate to ~10 %, where 24 seeds are pure noise)
let withCmd = 0, without = 0;
for (let s = 1; s <= 24; s++) {
  const a = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 12, seed: s }); K.addUnit(a, 'p', 'officer', true); K.spawn(a, a.units.at(-1)); const ca = createCommander(a, { power: { p: 'league', e: 'vorr' } });
  for (let i = 0; i < 4800 && !a.over; i++) { ca.update(.1); for (const u of a.units) if (u.side === 'e') u.post = null; K.step(a, .1); } if (a.over?.win === 'p') withCmd++;
  const n = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 12, seed: s }); K.addUnit(n, 'p', 'officer', true); K.spawn(n, n.units.at(-1));
  for (let i = 0; i < 4800 && !n.over; i++) K.step(n, .1); if (n.over?.win === 'p') without++;
}
assert.ok(withCmd >= without - 3, `commander side wins ${withCmd}/24 vs ${without}/24 without`);
// a few KB on disk (the excerpt keeps phones from downloading the 443 KB library)
assert.ok(statSync(here('./commander.mjs')).size < 9000 && statSync(here('../vendor/yuka/goals.mjs')).size < 7000);
console.log(`conquest core + commander tests passed (commander side ${withCmd}/24 vs ${without}/24 plain)`);

// Solo Loadout Lab: independent magazines, class profiles, cover and finite throw stock.
{
  const s = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', seed: 1 });
  s.map.rocks.length = 0;
  const u = K.addUnit(s, 'p', 'heavy', false);
  const v = s.units.find(x => x.side === 'e');
  const ally = s.units.find(x => x !== u && x.side === 'p');
  Object.assign(u, { alive: true, x: 0, z: 0, mag: 12 });
  Object.assign(v, { x: 0, z: -20, hp: 100, alive: true, sh: 0, shMax: 0 });   // no Halo shield: this checks raw Lab damage
  Object.assign(ally, { x: 0, z: -20, hp: 100, alive: true });
  assert.equal(K.swapSandbox(u), false);
  K.equipSandbox(u);
  assert.equal(K.swapSandbox(u), true);
  assert.equal(K.weaponOf(u).name, 'Scatter backup');
  assert.equal(u.mag, 4);
  u.mag = 1;
  K.reload(u);
  assert.equal(K.swapSandbox(u), false);
  u.reload = 0;
  assert.equal(K.swapSandbox(u), true);
  assert.equal(u.mag, 12);
  assert.equal(K.swapSandbox(u), true);
  assert.equal(u.mag, 1);
  assert.equal(K.queueSandboxThrow(s, u, 0), true);
  assert.equal(K.queueSandboxThrow(s, u, 0), false);
  K.tickSandboxThrow(s, u);
  assert.equal(v.hp, 100);
  s.t += 1;
  K.tickSandboxThrow(s, u);
  assert.equal(v.hp, 76);
  assert.equal(ally.hp, 100);
  s.map.rocks.push({ x: 0, z: -12, r: 2 });
  assert.equal(K.queueSandboxThrow(s, u, 0), true);
  s.t += 1;
  K.tickSandboxThrow(s, u);
  assert.equal(v.hp, 76);
  assert.equal(K.queueSandboxThrow(s, u, 0), false);
  u.cls = 'sniper';
  K.equipSandbox(u);
  s.map.rocks.length = 0;
  assert.equal(K.queueSandboxThrow(s, u, 0), true);
  s.t += 1;
  K.tickSandboxThrow(s, u);
  assert.ok(v.cd >= 1.6);
  assert.equal(v.hp, 76);
}

// ---- AI aim model (Dec 10, 2026): reaction delay, settle with time on target, penalties, real misses, hit-rate band
{
  function duel(cls, d, { moving = false, secs = 6, seeds = 60, aim = true } = {}) {
    let shots = 0, hits = 0; const first = [];
    for (let s = 1; s <= seeds; s++) {
      const b = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: s * 7, aim }); b.map.rocks.length = 0;
      for (const u of b.units) { u.alive = false; u.respawn = 1e9; u.ai = false; }
      b.posts.forEach(p => { p.x = 500; p.z = 500; });
      const a = K.addUnit(b, 'e', cls, true); K.spawn(b, a); const v = K.addUnit(b, 'p', 'trooper', false); Object.assign(v, { alive: true, hp: 1e9 });
      let mag = a.mag, hp = v.hp, t0 = null;
      for (let i = 0; i < secs * 20; i++) { K.step(b, .05); a.x = a.z = 0; v.x = d; v.z = 0; v.moving = moving;
        if (a.mag < mag) { shots += mag - a.mag; t0 ??= b.t; } if (v.hp < hp) hits++; mag = a.mag; hp = v.hp; }
      if (t0 !== null) first.push(t0);
    }
    return { rate: hits / Math.max(1, shots), first: Math.min(...first) };
  }
  const mid = duel('trooper', 30), mov = duel('trooper', 30, { moving: true }), close = duel('trooper', 10), far = duel('trooper', 50);
  assert.ok(mid.rate >= .22 && mid.rate <= .4, `trooper @30 m hits ${mid.rate.toFixed(3)} (want ~25-40 %)`);
  assert.ok(mov.rate < mid.rate && close.rate > mid.rate && far.rate < mid.rate, 'moving targets and range cost hits; close range helps');
  assert.ok(close.rate < .7, `close range is not a laser (${close.rate.toFixed(3)})`);
  assert.ok(mid.first >= K.SPAWN_REACT, `no instant shot on spawn (first at ${mid.first.toFixed(2)} s)`);
  const classic = duel('trooper', 30, { aim: false, seeds: 10 });
  assert.ok(classic.first < K.SPAWN_REACT, '?groundaim=0 keeps the classic instant engagement');
  // spread: wide on acquisition, settles with time on target; moving, suppression and bloom widen it; Focus tightens it
  const b = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 5 }), a = b.units.find(u => u.side === 'e'), v = b.units.find(u => u.side === 'p');
  Object.assign(a, { cls: 'trooper', react: .5, aimT: .5, moving: false, sup: 0, bloom: 0, focus: false }); for (const u of b.units) if (u.cls === 'officer') u.alive = false;
  const wide = K.aimSpread(b, a, v); a.aimT = 3; const settled = K.aimSpread(b, a, v);
  assert.ok(wide > settled * 2.5 && Math.abs(settled - K.AIM.trooper.s0) < .002, `settles ${wide.toFixed(3)} → ${settled.toFixed(3)}`);
  a.moving = true; assert.ok(K.aimSpread(b, a, v) > settled); a.moving = false; a.sup = 1; assert.ok(K.aimSpread(b, a, v) > settled * 1.4); a.sup = 0;
  a.focus = true; assert.ok(K.aimSpread(b, a, v) < settled * .5); a.focus = false;
  // reaction delay before the first shot on a new target (alive for a while, not fresh off the dropship)
  b.t = 30; a.spawnT = 0; v.spawnT = 0; const rs = Array.from({ length: 200 }, () => K.reactionFor(b, a, v));
  assert.ok(Math.min(...rs) >= K.AIM.trooper.react * .74 && Math.max(...rs) <= K.AIM.trooper.react * 1.26 + .01, 'reaction 0.75-1.25 x');
  // misses land away from the target (the bolt flies past), hits on it; every AI shot is logged for the FX
  const lg = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 11 }); lg.map.rocks.length = 0;
  for (const u of lg.units) { u.alive = false; u.respawn = 1e9; u.ai = false; }
  const sh = K.addUnit(lg, 'e', 'heavy', true); K.spawn(lg, sh); const tg = K.addUnit(lg, 'p', 'trooper', false); Object.assign(tg, { alive: true, hp: 1e9, x: 25, z: 0 }); sh.x = sh.z = 0;
  let n = 0, hit = 0, miss = 0; for (let i = 0; i < 400; i++) { Object.assign(sh, { cd: 0, reload: 0, mag: 60, aimT: 5, react: .5, bloom: 0, moving: false }); const before = lg.shotSeq; K.shoot(lg, sh, tg); if (lg.shotSeq > before) { n++; const s = lg.shots.at(-1), off = Math.hypot(s.to[0] - tg.x, s.to[2] - tg.z);
    if (s.hit) { hit++; assert.ok(off < K.HITBOX.w + .01, "a hit lands on the body"); } else { miss++; assert.ok(off > K.HITBOX.w * .5 || Math.abs(s.to[1] - (K.heightAt(lg.map, tg.x, tg.z) + 1.15)) > K.HITBOX.h * .5, 'a miss ends off the body'); } } }
  assert.equal(n, 400); assert.ok(hit > 20 && miss > 150, `hits ${hit} misses ${miss}`); assert.ok(lg.shots.length <= 48, 'shot log is bounded');
  console.log(`aim model: trooper @10/30/50 m ${[close, mid, far].map(x => (x.rate * 100).toFixed(0) + '%').join(' / ')} (moving @30 ${(mov.rate * 100).toFixed(0)}%), first shot after spawn ${mid.first.toFixed(2)} s`);
}

// ---- near-LOD troopers (Dec 10, 2026): two shared baked soldiers, compressed, with Walk/Idle; one far crowd model on phones
{
  const { conquestInfantryRoster, conquestInfantrySkin } = await import('./infantry-model.mjs').catch(() => ({}));
  for (const id of ['army-officer', 'patrol-officer']) { const f = here(`../assets/conquest/troops/${id}.glb`); assert.ok(existsSync(f), id + ' near model shipped'); assert.ok(statSync(f).size < 320000, `${id}.glb stays slim (${statSync(f).size} B)`);
    const b = readFileSync(f), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    assert.deepEqual(j.animations.map(a => a.name).sort(), ['Idle', 'Walk']); assert.ok(j.extensionsUsed.includes('EXT_meshopt_compression') && j.extensionsUsed.includes('EXT_texture_webp'));
    assert.ok(j.materials.every(m => m.normalTexture && m.pbrMetallicRoughness.baseColorTexture), 'PBR base colour + normal map'); }
  assert.ok(existsSync(here('../vendor/meshopt/meshopt_decoder.mjs')) && readFileSync(here('../vendor/meshopt/LICENSE.md'), 'utf8').includes('MIT'));
  if (conquestInfantryRoster) {   // infantry-model imports three; skipped when three is not resolvable from node
    assert.ok(conquestInfantryRoster('league', 'vorr').length <= 2, 'two shared soldier models'); assert.equal(conquestInfantryRoster('corsairs', 'covenant', { low: true }).length, 1, 'one far model on phones');
    assert.equal(conquestInfantrySkin('league', 4), conquestInfantrySkin('league', 4), 'stable skin per bot id');
  }
}
