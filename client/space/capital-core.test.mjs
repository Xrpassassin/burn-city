// node client/space/capital-core.test.mjs — pure capital-ship rules (capital-core.mjs): one flagship per power, stable
// placement, local<->world maths, shield/hull volumes, the phase machine (escort → board → reactor → escape → down),
// contribution + winner, views without other pilots' keys, a deterministic debris field and store hygiene.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as CB from './capital-core.mjs';
import { SECTOR, POWERS } from './war-core.mjs';

const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const SEC = CB.SECTOR_IDS[0];

test('every flagship belongs to a war power, has hardpoints inside its shield and a hangar', () => {
  for (const [power, c] of Object.entries(CB.CAPITALS)) {
    assert.ok(POWERS[power], power); assert.equal(c.power, power); assert.equal(CB.capitalOf(power), c);
    assert.ok(c.turrets.length >= 4 && c.escorts.length >= 2, c.id);
    for (const t of [...c.turrets, c.hangar]) assert.ok(Math.hypot(t[0] / c.shield[0], t[1] / c.shield[1], t[2] / c.shield[2]) < 1, `${c.id} part inside the shield`);
    assert.ok(/^(proc|glb):/.test(c.model));
  }
  assert.equal(CB.capitalOf('nobody'), null);
  assert.ok(CB.SECTOR_IDS.length > 0 && CB.SECTOR_IDS.every(s => !SECTOR[s].home), 'no home sectors');
});

test('placement is stable per sector and local<->world round-trips', () => {
  for (const s of CB.SECTOR_IDS) {
    const a = CB.capitalPose(s), b = CB.capitalPose(s);
    assert.deepEqual(a, b); assert.ok([a.x, a.y, a.z, a.yaw].every(Number.isFinite));
    const l = [37, -12, 210], w = CB.toWorld(a, l), back = CB.toLocal(a, w);
    l.forEach((v, i) => assert.ok(near(v, back[i], 1e-6), `${s} axis ${i}`));
  }
  assert.equal(CB.capitalPose('no-such-sector'), null);
  // nose (−Z local) points along the flight model's forward (sin yaw, 0, −cos yaw)
  const p = { x: 0, y: 0, z: 0, yaw: .7 }, n = CB.toWorld(p, [0, 0, -1]);
  assert.ok(near(n.x, Math.sin(.7)) && near(n.z, -Math.cos(.7)));
});

test('shield and hull volumes', () => {
  const c = CB.CAPITALS.league, pose = CB.capitalPose(SEC);
  assert.ok(CB.shieldK(pose, c, pose) < 1e-9);
  assert.ok(CB.shieldK(pose, c, CB.toWorld(pose, [c.shield[0] * 1.2, 0, 0])) > 1);
  assert.ok(CB.inHull(pose, c, pose));
  assert.ok(!CB.inHull(pose, c, CB.toWorld(pose, [0, 0, c.len])));
  assert.ok(!CB.inHull(pose, c, CB.toWorld(pose, [0, c.shield[1], 0])));
});

function fight(seed = 0) {
  const own = 'league', t0 = Date.UTC(2026, 11, 10, 12) + seed, pose = CB.capitalPose(SEC), hangar = CB.hangarAt(pose, CB.CAPITALS[own]);
  return { own, t0, pose, hangar, bat: CB.newBattle(SEC, own, t0) };
}

test('phase machine: kills open the hangar, boarding then generator then core, escape then down', () => {
  let { bat, t0, pose, hangar } = fight(); let t = t0;
  const at = (p, extra = {}) => ({ x: p.x, y: p.y, z: p.z, ...extra });
  assert.equal(bat.ph, 'escort'); assert.ok(CB.shieldUp('escort') && CB.shieldUp('board') && !CB.shieldUp('reactor'));
  // too far / bad position
  assert.equal(CB.syncBattle(bat, 'a', 'corsairs', { x: pose.x + 9000, y: pose.y, z: pose.z }, t).reason, 'too_far');
  assert.equal(CB.syncBattle(bat, 'a', 'corsairs', { x: NaN }, t).reason, 'bad_pos');
  // kills are capped per sync
  let r = CB.syncBattle(bat, 'a', 'corsairs', at(pose, { kills: 99 }), t += 1000); bat = r.bat;
  assert.equal(bat.pool, CB.CAP.pool - CB.CAP.killsPerSync);
  // boarding before the hangar is open does nothing; generator out of order is refused
  r = CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { board: true }), t += 1000); bat = r.bat; assert.equal(bat.by.a.b, 0);
  assert.equal(CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { part: 'gen' }), t += 1000).reason, 'phase');
  while (bat.ph === 'escort') { r = CB.syncBattle(bat, 'a', 'corsairs', at(pose, { kills: 3 }), t += 1000); bat = r.bat; }
  assert.equal(bat.ph, 'board'); assert.ok(r.events.some(e => e.e === 'hangar'));
  r = CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { board: true }), t += 1000); bat = r.bat;
  assert.ok(bat.by.a.b > 0 && r.events.some(e => e.e === 'boarded'));
  // generator needs a plausible time inside
  assert.equal(CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { part: 'gen' }), t += 1000).reason, 'too_soon');
  r = CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { part: 'gen' }), t += CB.CAP.genMinS * 1000); bat = r.bat;
  assert.equal(bat.ph, 'reactor'); assert.ok(r.events.some(e => e.e === 'shield'));
  assert.equal(CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { part: 'core' }), t += 1000).reason, 'too_soon');
  r = CB.syncBattle(bat, 'a', 'corsairs', at(hangar, { part: 'core' }), t += CB.CAP.coreMinS * 1000); bat = r.bat;
  assert.equal(bat.ph, 'escape'); assert.equal(bat.win, 'corsairs'); assert.ok(r.events.some(e => e.e === 'core' && e.win === 'corsairs'));
  assert.equal(CB.phaseAt(bat, t + CB.CAP.escapeS * 1000 - 1), 'escape');
  assert.equal(CB.phaseAt(bat, t + CB.CAP.escapeS * 1000), 'down');
  assert.ok(!CB.idle(bat, t + CB.CAP.idleMs * 2), 'a finishing battle never idles out');
  const v = CB.viewBattle(bat, t + 1000, 'a');
  assert.equal(v.ph, 'escape'); assert.ok(v.boomIn > 0 && v.boomIn <= CB.CAP.escapeS); assert.ok(v.me.b && v.me.d > 0);
  assert.ok(!JSON.stringify(CB.viewBattle(bat, t, 'zz')).includes('"a"'), 'no other pilot keys in a view');
  assert.equal(CB.viewBattle(null, t), null);
});

test('more pilots grow the pool (capped); the defender cannot score; practice battles have no winner', () => {
  let { bat, t0, pose } = fight(1); let t = t0;
  for (let i = 0; i < 12; i++) bat = CB.syncBattle(bat, 'p' + i, null, { ...pose }, t += 100).bat;
  assert.equal(bat.pool0, CB.CAP.poolMax); assert.equal(bat.pool, CB.CAP.poolMax);
  bat = CB.syncBattle(bat, 'def', 'league', { ...pose, kills: 3 }, t += 100).bat;
  assert.equal(bat.by.def.f, null, 'defender counts as factionless');
  assert.equal(CB.winnerOf(bat), null);
  bat = CB.syncBattle(bat, 'cov', 'covenant', { ...pose, kills: 2 }, t += 100).bat;
  bat = CB.syncBattle(bat, 'cor', 'corsairs', { ...pose, kills: 3 }, t += 100).bat;
  assert.equal(CB.winnerOf(bat), 'corsairs');
  assert.ok(CB.idle(bat, t + CB.CAP.idleMs + 1) && !CB.idle(bat, t + 1000));
  // pilot cap
  let full = CB.newBattle(SEC, 'league', t);
  for (let i = 0; i < CB.CAP.pilotsMax; i++) full = CB.syncBattle(full, 'k' + i, null, { ...pose }, t).bat;
  assert.equal(CB.syncBattle(full, 'late', null, { ...pose }, t).reason, 'full');
});

test('debris field is deterministic, near the wreck, and expires', () => {
  const d = { s: SEC, own: 'league', at: 1000, seed: 4242, win: 'corsairs' };
  const a = CB.debrisField(d), b = CB.debrisField(d), pose = CB.capitalPose(SEC);
  assert.equal(a.length, CB.CHUNKS); assert.deepEqual(a, b);
  for (const c of a) assert.ok(Math.hypot(c.x - pose.x, c.y - pose.y, c.z - pose.z) < CB.CAPITALS.league.len * 1.6);
  assert.notDeepEqual(CB.debrisField({ ...d, seed: 7 }), a);
  assert.deepEqual(CB.debrisField({ ...d, own: 'nobody' }), []);
  assert.ok(CB.debrisLive(d, 1000 + CB.CAP.debrisMs - 1) && !CB.debrisLive(d, 1000 + CB.CAP.debrisMs));
});

test('cleanCap keeps valid state and drops junk', () => {
  const ms = Date.UTC(2026, 11, 10);
  assert.deepEqual(CB.cleanCap(null, ms), { b: {}, d: [], cd: {}, won: {} });
  const good = CB.newBattle(SEC, 'league', ms); good.by = { k1: { f: 'corsairs', d: 3, b: 0, n: 3 }, k2: { f: 'martians', d: -5, b: 0, n: -1 } };
  const raw = {
    b: { [SEC]: good, 'no-sector': good, [CB.SECTOR_IDS[1] || SEC]: { ...good, own: 'nobody' } },
    d: [{ s: SEC, own: 'league', at: ms - 1000, seed: 5, win: 'corsairs' }, { s: SEC, own: 'league', at: ms - CB.CAP.debrisMs - 1, seed: 5 }, { s: 'x', own: 'league', at: ms }],
    cd: { [SEC]: ms + 5000, x: ms + 5000, [CB.SECTOR_IDS[1] || SEC]: ms - 1 },
    won: { [SEC]: { f: 'corsairs', foe: 'league', until: ms + 1000 }, x: { f: 'corsairs', until: ms + 1000 } },
  };
  const c = CB.cleanCap(raw, ms);
  assert.deepEqual(Object.keys(c.b), [SEC]);
  assert.equal(c.b[SEC].by.k2.f, null); assert.equal(c.b[SEC].by.k2.d, 0); assert.equal(c.b[SEC].by.k2.n, 0);
  assert.equal(c.d.length, 1); assert.deepEqual(Object.keys(c.cd), [SEC]); assert.deepEqual(Object.keys(c.won), [SEC]);
  assert.equal(JSON.stringify(CB.cleanCap(JSON.parse(JSON.stringify(c)), ms)), JSON.stringify(c), 'idempotent');
});
