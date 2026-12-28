// node client/space/space-conquest-core.test.mjs — space Conquest rules (space-conquest-core.mjs) + the Space War core hooks it
// uses (goal AI, militia, crits) + a headless full battle on the real stepBattle + wiring (lazy import, kill switches,
// server flag, sw precache, HUD/budget rules).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from './space-conquest-core.mjs';
import * as W from './space-combat-core.mjs';
import * as WR from './war-core.mjs';
import { POCKETS, TRIGGER_R } from './space-encounters-core.mjs';
import { capitalPose } from './capital-core.mjs';
import { SYSTEMS, STATIONS } from './gof-core.mjs';
import { BODIES, BOUNDS, ISS_SPACE_ORBIT } from '../js/space-roam-core.mjs';
import { planTags } from './space-player-tags-core.mjs';
import { hudCss } from './space-hud-style.mjs';
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

// ---- the field: open Burn-system space, clear of everything that already fights or docks there
const F = K.FIELD;
assert.equal(F.beacons.length, 3); assert.deepEqual(F.beacons.map(b => b.start), ['ally', null, 'enemy']);
assert.ok(WR.SECTOR[F.sector] && !WR.SECTOR[F.sector].home && WR.SECTOR[F.sector].system === 'burn', 'token sector is a real non-home Burn sector');
for (const B of [F.at, ...F.beacons]) {
  assert.ok(d3(B, BOUNDS) < BOUNDS.soft - 2500, 'inside the soft flight bounds with room to fight');
  for (const z of W.ZONES) assert.ok(d3(B, z) > z.radius + 1500, `clear of patrol zone ${z.id}`);
  for (const k of POCKETS) assert.ok(d3(B, k) > TRIGGER_R + 600, `clear of pocket ${k.id}`);
  for (const s of WR.SECTORS.filter(s => s.system === 'burn' && !s.home)) assert.ok(d3(B, capitalPose(s.id)) > 3500, `clear of the ${s.id} flagship`);
  for (const g of Object.values(SYSTEMS.burn.gates)) assert.ok(d3(B, g) > 2500, 'clear of the jump gates');
  assert.ok(d3(B, STATIONS['burn-station'].pos) > 3000 && d3(B, { x: ISS_SPACE_ORBIT.cx, y: ISS_SPACE_ORBIT.y, z: ISS_SPACE_ORBIT.cz }) > 4000, 'clear of Burn Station and the ISS');
  for (const b of BODIES) if (Number.isFinite(b.x) && b.radius) assert.ok(d3(B, b) > b.radius + (b.margin || 0) + 1200, `clear of ${b.id}`);
}
assert.ok(d3(F.beacons[0], F.beacons[1]) > 2.5 * K.CQ.captureR && d3(F.beacons[1], F.beacons[2]) > 2.5 * K.CQ.captureR, 'rings never overlap');
assert.ok(K.nearField({ ...F.at, x: F.at.x + 2000 }) && !K.nearField({ ...F.at, x: F.at.x + 3000 }) && K.leftField({ ...F.at, x: F.at.x + 5300 }));

// ---- battle rating (War Thunder-style)
assert.equal(K.battleRating(1, 1), 1); assert.equal(K.battleRating(1, 5), 1.5); assert.equal(K.battleRating(3, 12), 4); assert.equal(K.battleRating(9, 99), 4); assert.equal(K.battleRating(), 1);
assert.equal(K.matchFor(1).faction, 'corsairs'); assert.equal(K.matchFor(2).faction, 'raiders'); assert.equal(K.matchFor(3).faction, 'syndicate'); assert.equal(K.matchFor(4).faction, 'syndicate');
assert.ok(K.matchFor(4).scale > K.matchFor(3).scale && K.matchFor(1).scale === 1 && K.matchFor(2).scale === 1);
let lastAlive = 0; for (const br of [1, 1.5, 2, 2.5, 3, 4]) { const m = K.matchFor(br); assert.ok(m.alive >= lastAlive && m.alive <= W.MAX_ENEMIES - 2); lastAlive = m.alive; for (const t of m.pool) assert.ok(W.ENEMIES[t], t); }
// Mount & Blade: the squadron fills the friendly side first
assert.equal(K.militiaWanted(4, 0), 3); assert.equal(K.militiaWanted(6, 3), 2); assert.equal(K.militiaWanted(4, 6), 1); assert.equal(K.militiaWanted(9, 0), 4);
assert.equal(K.militiaType('covenant'), 'cov-escort'); assert.equal(K.militiaType('corsairs'), 'lea-escort'); assert.equal(W.ENEMIES[K.militiaType('league')].credits, 0);

// ---- capture: neutral → ours in ~5 s solo, crowds faster, contested freezes, neutralise before capture
const at = id => K.beaconAt(id), ship = (team, id, me = false) => ({ team, ...at(id), me });
let st = K.createConquest(); assert.deepEqual(st.tickets, { ally: 60, enemy: 60 }); assert.equal(K.owned(st, 'ally'), 1); assert.equal(K.owned(st, 'enemy'), 1);
for (let i = 0; i < 40; i++) K.stepConquest(st, .1, [ship('ally', 'B', true)]);   // countdown only
assert.equal(st.beacons[1].own, null, 'nothing counts during the drop-in countdown');
let ev = [], tB = 0; while (st.beacons[1].own !== 'ally' && tB < 20) { ev.push(...K.stepConquest(st, .1, [ship('ally', 'B', true)])); tB += .1; }
assert.ok(tB > 4.5 && tB < 5.6, 'solo capture ~5 s: ' + tB.toFixed(1));
assert.deepEqual(ev.filter(e => e.e === 'capture'), [{ e: 'capture', id: 'B', side: 'ally', me: true }]); assert.equal(st.caps, 1);
st = K.createConquest(); st.t = K.CQ.startS;
let tC = 0; while (st.beacons[1].own !== 'ally') { K.stepConquest(st, .1, [ship('ally', 'B'), ship('ally', 'B'), ship('ally', 'B')]); tC += .1; }
assert.ok(tC < 3.2, 'three ships capture faster: ' + tC.toFixed(1)); assert.equal(st.caps, 0, 'AI captures are not your renown');
const p0 = st.beacons[0].p; for (let i = 0; i < 30; i++) K.stepConquest(st, .1, [ship('ally', 'A'), ship('enemy', 'A')]);
assert.equal(st.beacons[0].p, p0); assert.ok(st.beacons[0].contested);
ev = []; let tN = 0; while (st.beacons[0].own !== 'enemy' && tN < 30) { ev.push(...K.stepConquest(st, .1, [ship('enemy', 'A')])); tN += .1; }
assert.deepEqual(ev.filter(e => e.e !== 'over').map(e => e.e + ':' + (e.side || e.from)), ['neutral:ally', 'capture:enemy'], 'neutralise first, then capture');
assert.ok(tN > 9 && tN < 11, 'full flip takes ~10 s solo');
// ---- bleed: fewer beacons bleeds 1 / bleedS × difference
st = K.createConquest(); st.t = K.CQ.startS; st.beacons[1].own = 'ally'; st.beacons[1].p = 1;
for (let i = 0; i < 300; i++) K.stepConquest(st, .1, []);
assert.equal(st.tickets.ally, 60); assert.ok(Math.abs(st.tickets.enemy - (60 - 10)) <= 1, 'enemy bled ~10 in 30 s: ' + st.tickets.enemy);
st.beacons[2].own = 'ally'; st.beacons[2].p = 1; for (let i = 0; i < 300; i++) K.stepConquest(st, .1, []);
assert.ok(Math.abs(st.tickets.enemy - 20) <= 1, 'three beacons bleed 1/s: ' + st.tickets.enemy);
// ---- tickets, wins, time cap
st = K.createConquest({ bonus: 99 }); assert.equal(st.tickets.ally, 80, 'bonus capped at +20');
st = K.createConquest(); st.tickets.enemy = 2; K.loss(st, 'enemy', true); assert.equal(st.kills, 1); assert.ok(!st.over); ev = K.loss(st, 'enemy');
assert.deepEqual(ev, [{ e: 'over', win: 'ally', why: 'tickets' }]); assert.deepEqual(K.report(st), { won: true, kills: 1, caps: 0 }); assert.deepEqual(K.loss(st, 'enemy'), [], 'nothing after the end');
st = K.createConquest(); st.tickets.ally = 1; K.loss(st, 'ally'); assert.equal(st.over.win, 'enemy');
st = K.createConquest(); st.t = K.CQ.maxS - .05; st.tickets.enemy = 59; ev = K.stepConquest(st, .1, []); assert.equal(st.over?.why, 'time'); assert.equal(st.over.win, 'ally');
st = K.createConquest(); st.t = K.CQ.maxS - .05; K.stepConquest(st, .1, []); assert.equal(st.over.win, 'enemy', 'a tie at the time cap is a loss');
// ---- your death: Enlisted swap → BFII redeploy at the nearest owned beacon → routed
st = K.createConquest(); let r = K.onPlayerDown(st, 2, at('C'));
assert.equal(r.mode, 'swap'); assert.equal(st.tickets.ally, 59); assert.equal(st.deaths, 1); assert.equal(st.swaps, 1);
st.beacons[1].own = 'ally'; r = K.onPlayerDown(st, 0, at('C')); assert.equal(r.mode, 'respawn'); assert.equal(r.at.id, 'B', 'nearest owned beacon to where you died');
st.beacons[0].own = st.beacons[1].own = 'enemy'; r = K.onPlayerDown(st, 0, at('A')); assert.equal(r.mode, 'over'); assert.equal(st.over.why, 'routed');
st = K.createConquest(); st.tickets.ally = 1; r = K.onPlayerDown(st, 3, at('A')); assert.equal(r.mode, 'over');
// ---- commander goals
st = K.createConquest();
assert.equal(K.aiGoal(st, 'ally', 0).id, 'B'); assert.equal(K.aiGoal(st, 'enemy', 0).id, 'B'); assert.equal(K.aiGoal(st, 'ally', 1).id, 'C', 'second wave pushes their end');
st.beacons[0].who = 'enemy'; assert.equal(K.aiGoal(st, 'ally', 2).id, 'A', 'one in three defends the beacon under attack');
st = K.createConquest(); st.beacons.forEach(b => { b.own = 'ally'; }); for (let i = 0; i < 6; i++) assert.ok(['B', 'C'].includes(K.aiGoal(st, 'ally', i).id), 'holding all: guard');
assert.equal(K.aiGoal(st, 'enemy', 0).id, 'C', 'enemies retake their own end first');
assert.deepEqual(K.dropPoint(K.createConquest(), 'enemy'), { x: at('C').x, y: at('C').y, z: at('C').z });
st = K.createConquest(); st.beacons[2].own = 'ally'; const dp = K.dropPoint(st, 'enemy'); assert.ok(d3(dp, at('C')) > 800, 'no beacon: they drop in beyond their end');
// ---- crits, credits
assert.equal(K.rollCrit(3, () => 0), null); assert.equal(K.rollCrit(10, () => .5), null); assert.equal(K.rollCrit(10, () => .1).kind, 'engine');
{ let n = 0; const seq = [.1, .9]; assert.equal(K.rollCrit(10, () => seq[n++]).kind, 'guns'); }
assert.equal(K.creditsFor({ renown: 34 }), 68); assert.equal(K.creditsFor({ renown: 500 }), 200); assert.equal(K.creditsFor(null), 0); assert.equal(K.creditsFor({ ok: false, renown: 9 }), 0); assert.equal(K.creditsFor({ renown: 'x' }), 0);
assert.equal(K.fmtClock(61.2), '1:02');

// ---- Space War core hooks: militia (kind ally), goal AI, jam
let b = W.createBattle();
W.setPlayer(b, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0 }, W.playerLoadout({ hull: 100, weapon: 10 }, 'talon'));
const mil = W.spawnTypes(b, Array(9).fill('lea-escort'), { x: 0, y: 0, z: -300 }, 1, 3, { team: 'ally' });
assert.equal(mil.length, W.MAX_ALLY_AI); assert.ok(mil.every(s => s.kind === 'ally' && s.team === 'ally' && s.credits === 0 && s.xp === 0));
const foesS = W.spawnTypes(b, ['cor-skiff'], { x: 0, y: 0, z: -2000 }, 1, 3, { scale: 1.3 });
assert.equal(foesS[0].maxHull, Math.round(W.ENEMIES['cor-skiff'].hull * 1.3)); assert.equal(W.spawnTypes(W.createBattle(), ['cor-skiff'], { x: 0, y: 0, z: 0 })[0].maxHull, W.ENEMIES['cor-skiff'].hull, 'unscaled by default (other callers)');
const kev = []; for (let i = 0; i < 12 && !kev.some(e => e.type === 'allyDown'); i++) {   // a heavy bolt fired straight through the militia hull
  const v = mil[1].vel || { x: 0, y: 0, z: 0 }; b.bolts.push({ x: mil[1].x + v.x * .05, y: mil[1].y + v.y * .05 + 40, z: mil[1].z + v.z * .05, d: { x: 0, y: -1, z: 0 }, speed: 1600, life: 1, team: 'enemy', dmg: 9999, from: foesS[0].uid, owner: foesS[0] });
  kev.push(...W.stepBattle(b, .05, {})); }
assert.ok(kev.some(e => e.type === 'allyDown' && e.ship === mil[1]), 'a militia kill is an allyDown'); assert.ok(!kev.some(e => e.type === 'playerDown'), 'never a playerDown');
b = W.createBattle(); W.setPlayer(b, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0 }, W.playerLoadout({ hull: 100, weapon: 10 }, 'talon'));
const [g1] = W.spawnTypes(b, ['lea-escort'], { x: 5000, y: 0, z: 0 }, 1, 1, { team: 'ally' }); g1.goal = { x: 5000, y: 0, z: 0 };
let i0 = W.goalIntent(g1, b); assert.equal(i0.target, null); assert.ok(d3(i0.point, g1.goal) < W.GOAL_ORBIT + 100, 'idle: circles its beacon');
const [e1] = W.spawnTypes(b, ['cor-skiff'], { x: 5000, y: 0, z: 600 }, 1, 1); e1.x = 5000; e1.z = 700;
assert.equal(W.goalIntent(g1, b).target, e1, 'engages a hostile at its beacon'); e1.goal = { x: 5000, y: 0, z: 0 };
assert.ok([g1, b.player].includes(W.goalIntent(e1, b).target), 'enemy goal ships hunt allies too');
for (let i = 0; i < 400; i++) W.stepBattle(b, .05, {}); assert.ok([g1, e1].every(s => [s.x, s.y, s.z].every(Number.isFinite)));
b = W.createBattle(); W.setPlayer(b, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0 }, W.playerLoadout({ hull: 100, weapon: 10 }, 'talon'));
b.player.jam = 1; let shots = 0; for (let i = 0; i < 10; i++) shots += W.stepBattle(b, .05, { fire: true }).filter(e => e.type === 'shot').length;
assert.equal(shots, 0, 'jammed guns do not fire'); for (let i = 0; i < 20; i++) shots += W.stepBattle(b, .05, { fire: true }).filter(e => e.type === 'shot').length;
assert.ok(shots > 0 && b.player.jam === 0, 'the jam clears');

// ---- headless battle on the real stepBattle: a passive player at A, militia + pirates with goals, ends cleanly
{
  for (const seed of [1, 2, 3]) {
    W.AIM.rand = (() => { let s = seed * 9301; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    const bb = W.createBattle(), A = at('A');
    W.setPlayer(bb, { x: A.x, y: A.y + 200, z: A.z + 600, yaw: 0, pitch: 0, speed: 0 }, W.playerLoadout({ hull: 140, weapon: 12 }, 'talon'));
    bb.player.hull = bb.player.maxHull = 1e9;   // the player is a spectator here
    const s0 = K.createConquest(), m = K.matchFor(2), side = { ally: [], enemy: [] }; s0.me = 'league';
    let t = 0, spawnIn = 0, goalIn = 0;
    while (!s0.over && t < K.CQ.maxS + 5) {
      if ((spawnIn -= .05) <= 0) { spawnIn = K.CQ.reinforceS;
        const nE = Math.min(m.alive - side.enemy.filter(s => s.hull > 0).length, 2), nA = Math.min(K.militiaWanted(m.alive, 0) - side.ally.filter(s => s.hull > 0).length, 2);
        if (nE > 0) side.enemy.push(...W.spawnTypes(bb, Array.from({ length: nE }, (_, i) => m.pool[(i + (t | 0)) % m.pool.length]), K.dropPoint(s0, 'enemy'), 1, seed + t | 0, { scale: m.scale }));
        if (nA > 0) side.ally.push(...W.spawnTypes(bb, Array(nA).fill('lea-escort'), K.dropPoint(s0, 'ally'), 1, seed + 7 + t | 0, { team: 'ally' })); }
      if ((goalIn -= .05) <= 0) { goalIn = K.CQ.aiEveryS; for (const k of ['ally', 'enemy']) side[k].filter(s => s.hull > 0).forEach((s, i) => { s.goal = K.aiGoal(s0, k, i); }); }
      W.stepBattle(bb, .05, {});
      for (const k of ['ally', 'enemy']) for (let i = side[k].length - 1; i >= 0; i--) if (side[k][i].hull <= 0) { side[k].splice(i, 1); K.loss(s0, k); }
      K.stepConquest(s0, .05, [...side.ally, ...side.enemy].filter(s => s.hull > 0)); t += .05;
      assert.ok(bb.ships.every(s => [s.x, s.y, s.z].every(Number.isFinite)), 'no NaN poses');
      assert.ok(bb.ships.filter(s => s.team === 'enemy').length <= W.MAX_ENEMIES && bb.ships.filter(s => s.kind === 'ally').length <= W.MAX_ALLY_AI);
    }
    assert.ok(s0.over, `seed ${seed}: battle ends (${t.toFixed(0)} s, tickets ${JSON.stringify(s0.tickets)})`);
    assert.ok(s0.beacons.some(b => b.own !== K.FIELD.beacons.find(x => x.id === b.id).start), `seed ${seed}: beacons changed hands`);
  }
  W.AIM.rand = Math.random;
}

// ---- wiring
const gof = src('./gof.mjs'), rt = src('./space-conquest.mjs'), sc = src('./space-combat.mjs'), sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), srv = readFileSync(new URL('../../server/space-gof.mjs', import.meta.url), 'utf8');
assert.match(gof, /import\('\.\/space-conquest\.mjs'\)/, 'lazy import from gof.mjs'); assert.ok(!/^import .*space-conquest/m.test(gof), 'never a static import');
assert.match(gof, /spaceconquest'\) !== '0' && Q\.get\('conquest'\) !== '0'/, 'gof honours both kill switches');
assert.match(rt, /SPACE_CONQUEST_ON = Q\.get\('spaceconquest'\) !== '0' && Q\.get\('conquest'\) !== '0'/);
assert.match(rt, /op: 'war-battle-start', sector: K\.FIELD\.sector, practice: true, space: true/, 'server token (renown only)');
assert.match(rt, /op: 'war-battle-end', token: tk, won: rep\.won, kills: rep\.kills, caps: rep\.caps/);
assert.match(rt, /K\.creditsFor\(r\.result\)/, 'the credit bonus comes from the server result only');
assert.ok(!/new THREE\.(Point|Spot|Directional|Hemisphere|Ambient)Light/.test(rt), 'no lights');
assert.match(rt, /compileAsync\(group, C, S\)/, 'warmed before use');
assert.ok((rt.match(/new THREE\.InstancedMesh/g) || []).length === 1 && /rings = inst\(ringGeo, 3\), cores = inst\(coreGeo, 9\)/.test(rt), '2 instanced draws');
assert.match(rt, /querySelector\('#bcSw \.vit'\)/, 'HUD row lives inside the Space War status card (no new screen corner)');
assert.match(sc, /for \(const h of downHooks\)/, 'Space War death goes through the Conquest hook first');
assert.match(srv, /process\.env\.SPACE_CONQUEST_SPACE === '0'/); assert.match(srv, /rec\.sc >= WR\.WAR\.spaceDay/);
assert.ok(sw.includes("'space/space-conquest-core.mjs'") && sw.includes("'space/space-conquest.mjs'"), 'precached');
// ---- HUD fixes in the same PR: player tags vs the action chip / log ticker, picker placement, two-line chip
{
  const it = [{ id: 1, d: 9000, x: 200, y: 40 }], hardO = [{ x: 230, y: 40, w: 150, h: 63, hard: true }], navO = [{ x: 200, y: 32, w: 90, h: 16 }];
  assert.equal(planTags(it, { vw: 320, vh: 568, obstacles: hardO }).get(1).show, false, 'a pin under the action chip hides');
  assert.equal(planTags(it, { vw: 320, vh: 568, obstacles: navO }).get(1).show, true, 'a pin under a nav label stays (old rule)');
  const full = [{ id: 2, d: 900, x: 200, y: 120 }], p2 = planTags(full, { vw: 320, vh: 568, obstacles: [{ x: 200, y: 98, w: 150, h: 44, hard: true }] }).get(2);
  assert.ok(p2.show && (p2.below || p2.detail === 'dot'), 'a full tag under the chip flips below or shrinks');
  const mmo = src('./space-mmo.mjs'); assert.match(mmo, /TAG_AVOID = '#bcSpRoam \.sr-m:not\(\.off\), #bcSpPrompt, #bcCLog \.cl-tick\.on, #bcCLog \.cl-tab, #bcSw \.vit, #bcSw \.wpn, #bcSw \.tac, \.pilot-power, #bcSpaceHud \.bot > button, #bcSpaceHud \.top, #bcSpaceHud \.pilot-select'/);
  const css = hudCss(), sel = css.split('\n').find(l => l.includes('#bcSpaceHud .pilot-select{'));
  assert.ok(sel && /right:max\(10px/.test(sel) && /transform:none/.test(sel), 'waypoint picker right-aligned (clear of the status card)');
  assert.ok(/#bcSpaceHud \.pilot-select select\{[^}]*width:100%!important;min-width:0/.test(css), 'picker select never wider than its box');
  const roam = readFileSync(new URL('../js/space-roam.mjs', import.meta.url), 'utf8'); assert.match(roam, /classList\.add\('sp-2l'\)/); assert.match(roam, /#bcSpPrompt\.sp-2l\{white-space:normal/);
}
console.log('space-conquest-core: ok');
