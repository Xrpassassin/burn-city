// NPC races + fleets + convoys (races-core.mjs): routes, world catch-up, raid rules, rep, witnesses, price shocks, board.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
const G = await import('./gof-core.mjs'), RC = await import('./races-core.mjs');
const { RACE_MODELS } = await import('./race-models.mjs'), { ENEMIES } = await import('./space-combat-core.mjs');
const ok = (n, f) => { f(); console.log('ok -', n); };
const T0 = Date.UTC(2026, 11, 7, 12, 0, 0), sec = T0 / 1000;

ok('two non-joinable races with a home base each, in different frontier systems', () => {
  assert.deepEqual(Object.keys(RC.RACES).sort(), ['lattice', 'vorr']);
  for (const r of Object.values(RC.RACES)) { assert.equal(r.joinable, false); assert.ok(G.SYSTEMS[r.home.system]); assert.ok(RACE_MODELS[r.home.model]?.file, r.id + ' base model'); assert.ok(!G.FACTIONS[r.id], 'races are not joinable factions'); }
  assert.notEqual(RC.RACES.vorr.home.system, RC.RACES.lattice.home.system);
  assert.equal(G.migrate(null).rep.vorr, -15); assert.equal(G.migrate(null).rep.lattice, 0);
});
ok('fleets: 6 patrols, every ship type has a model + combat stats; positions are a pure function of time', () => {
  assert.equal(RC.FLEETS.length, 6);
  for (const f of RC.FLEETS) { for (const id of f.ships) { assert.ok(RACE_MODELS[id], id); assert.ok(ENEMIES[id], id + ' stats'); } assert.deepEqual(RC.fleetAt(f, sec), RC.fleetAt(f, sec)); }
  const f = RC.FLEETS[0], a = RC.fleetAt(f, sec), b = RC.fleetAt(f, sec + 1); assert.ok(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= f.speed * 1.001 && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > f.speed * .5, 'moves at its speed');
  assert.equal(RC.BORDERS.length, 3);
});
ok('convoys: one per faction and race, each with its own freighter model, routes close and cross gates', () => {
  const owners = new Set(RC.CONVOYS.map(c => c.owner)); for (const o of ['league', 'covenant', 'corsairs', 'vorr', 'lattice']) assert.ok(owners.has(o), o);
  assert.ok(RC.CONVOYS.length >= 5 && new Set(RC.CONVOYS.map(c => c.freighter)).size === RC.CONVOYS.length, 'every convoy looks distinct');
  for (const cv of RC.CONVOYS) {
    assert.equal(RACE_MODELS[cv.freighter]?.role, 'freighter'); assert.equal(ENEMIES[cv.freighter]?.dps, 0, 'freighters are unarmed');
    for (const e of cv.escorts) assert.ok(ENEMIES[e], e);
    for (const g of cv.cargo) assert.ok(G.GOODS[g], g);
    const legs = RC.convoyLegs(cv); for (const l of legs) assert.ok(l.len > 500 && G.SYSTEMS[l.sys], cv.id);
    const T = RC.convoyCycle(cv), a = RC.convoyAt(cv, sec), b = RC.convoyAt(cv, sec + T); assert.equal(b.cycle, a.cycle + 1); assert.ok(Math.abs(a.x - b.x) < 1e-2);
  }
  assert.ok(RC.CONVOYS.some(cv => new Set(cv.stops.map(s => s[0])).size > 1), 'some cross a gate');
});
ok('world: regen + border skirmishes thin fleets but never wipe them; clean rejects junk', () => {
  let w = RC.newWorld(sec); w = RC.stepWorld(w, sec + 6 * 3600);
  for (const f of RC.FLEETS) assert.ok(w.alive[f.id] >= 1 && w.alive[f.id] <= f.max);
  assert.deepEqual(RC.cleanWorld({ alive: { 'vorr-guard': 99, x: 3 }, raided: { 'bad key': 1, 'cv-league:4': 5 }, shocks: [{ station: 'nope' }] }, sec).alive['vorr-guard'], 4);
  const c = RC.cleanWorld({ raided: { 'bad key': 1, 'cv-league:4': 5 } }, sec); assert.deepEqual(Object.keys(c.raided), ['cv-league:4']);
  const l = RC.fleetLoss(RC.newWorld(sec), 'vorr-guard', sec); assert.equal(l.alive['vorr-guard'], 3);
  assert.equal(RC.stepWorld(l, sec + RC.REGEN_S + 1).alive['vorr-guard'], 4, 'regenerates');
});
function raidSetup(cvId, at) {
  const cv = RC.CONVOYS.find(c => c.id === cvId); let t = at; let p = RC.convoyAt(cv, t / 1000);
  for (let i = 0; i < 400 && p.docked; i++) { t += 5000; p = RC.convoyAt(cv, t / 1000); }
  const s = { ...G.migrate({ rep: { league: 10, corsairs: 0 } }), system: p.system };
  return { cv, t, p, s, w: RC.newWorld(t / 1000) };
}
ok('raid: start near the convoy marks you hostile; destroy costs more rep than loot; rivals gain; cargo drops; prices shock at the destination', () => {
  const { cv, t, p, s, w } = raidSetup('cv-league', T0);
  assert.equal(RC.raidStart({ ...s, system: 'nowhere' }, w, cv.id, p, t).reason, 'wrong_system');
  assert.equal(RC.raidStart(s, w, cv.id, { x: p.x + 9000, y: p.y, z: p.z }, t).reason, 'too_far');
  const st = RC.raidStart(s, w, cv.id, p, t); assert.ok(st.ok); assert.ok(RC.isHostile(st.state, 'league', t + 1000), 'hostile at once');
  assert.equal(st.freighter, 'frt-star'); assert.deepEqual(st.escorts, cv.escorts);
  assert.equal(RC.raidFinish(st.state, w, cv.id, 'loot', t + 1000).reason, 'too_soon');
  const loot = RC.raidFinish(st.state, w, cv.id, 'loot', t + RC.RAID.minFightMs + 10);
  const dest = RC.raidFinish(st.state, w, cv.id, 'destroy', t + RC.RAID.minFightMs + 10);
  assert.ok(loot.ok && dest.ok);
  assert.ok(dest.state.rep.league < loot.state.rep.league && loot.state.rep.league < 10, 'destroy hurts more than loot');
  assert.ok(loot.state.rep.corsairs > 0 && loot.state.rep.vorr > -15, 'rivals gain rep');
  const n = o => Object.values(o).reduce((a, b) => a + b, 0); assert.ok(n(dest.got) > n(loot.got) && n(loot.got) > 0, 'cargo drops (more on destroy)');
  for (const g of Object.keys(loot.got)) assert.ok(cv.cargo.includes(g));
  assert.ok(loot.dest && G.STATIONS[loot.dest]); const shock = RC.shockAt(loot.world, loot.dest, cv.cargo[0], t + 20000); assert.ok(shock > 1, 'destination price shock');
  const q0 = G.quote(loot.dest, cv.cargo[0], t / 1000, null, 1), q1 = G.quote(loot.dest, cv.cargo[0], t / 1000, null, shock); assert.ok(q1.sell > q0.sell);
  assert.equal(RC.raidStart(loot.state, loot.world, cv.id, p, t + 13000).reason, 'already_raided', 'one raid per convoy pass');
  assert.ok(loot.state.hostile.league > t + RC.HOSTILE_MS - 1e5, 'hostile for a period');
});
ok('raid: witnesses (the owner race\'s patrol nearby) report you: extra rep loss + longer hostility', () => {
  const cv = RC.CONVOYS.find(c => c.id === 'cv-vorr'); let t = T0, hit = null, miss = null;
  for (let i = 0; i < 4000 && !(hit && miss); i++, t += 3000) { const p = RC.convoyAt(cv, t / 1000), q = RC.convoyAt(cv, (t + 12500) / 1000); if (p.docked || q.docked || q.cycle !== p.cycle) continue; (RC.witnesses(cv, q, (t + 12500) / 1000).length ? (hit ??= t) : (miss ??= t)); }
  assert.ok(hit && miss, 'both cases happen on the Vorr route');
  const run = t0 => { const p = RC.convoyAt(cv, t0 / 1000), s = { ...G.migrate(null), system: p.system }, w = RC.newWorld(t0 / 1000); const a = RC.raidStart(s, w, cv.id, p, t0); return RC.raidFinish(a.state, w, cv.id, 'loot', t0 + 12500); };
  const a = run(hit), b = run(miss); assert.ok(a.ok && b.ok); assert.ok(a.witnesses.length && !b.witnesses.length);
  assert.ok(a.state.rep.vorr < b.state.rep.vorr, 'witnessed raids cost more');
});
ok('raid: daily cap + unknown convoy + bad mode', () => {
  const { cv, t, p, s, w } = raidSetup('cv-covenant', T0);
  assert.equal(RC.raidStart({ ...s, day: { key: G.dayKey(t), raids: RC.RAID.perDay } }, w, cv.id, p, t).reason, 'daily_cap');
  assert.equal(RC.raidStart(s, w, 'cv-nope', p, t).reason, 'unknown');
  const a = RC.raidStart(s, w, cv.id, p, t); assert.equal(RC.raidFinish(a.state, w, cv.id, 'steal', t + 13000).reason, 'bad_mode');
});
ok('board: escort + raid + race bounty contracts; SPACE_RACES off keeps the v1 board', () => {
  const ep = G.boardEpoch(sec);
  assert.ok(G.board('burn-station', ep).some(m => m.type === 'escort')); assert.ok(G.board('redline', ep).some(m => m.type === 'raid'));
  assert.ok(G.board('burn-station', ep).some(m => m.foe === 'vorr')); assert.ok(G.board('ashfall-rig', ep).some(m => m.foe === 'lattice'));
  G.setRacesOn(false); assert.equal(G.board('burn-station', ep).length, 4); G.setRacesOn(true);
});
ok('kills: Vorr/Lattice kills move race rep + rivals; freighter kills leave rep to the raid', () => {
  let s = { ...G.migrate(null), system: 'crimson' };
  let r = G.kill(s, 'vorr', T0); assert.equal(r.state.rep.vorr, -18); assert.equal(r.state.rep.lattice, 1);
  r = G.kill(s, 'traders', T0); assert.deepEqual(r.state.rep, s.rep);
});
console.log('races-core: all ok');

const { Vector3, Euler } = await import('three');
const { setFlightEuler, fleetFormationOffset } = await import('./ship-facing.mjs');
const { spaceDirection } = await import('../js/space-roam-core.mjs');
ok('fleet and convoy nose matrices point along travel in 3D, and escorts trail rather than lead', () => {
  function check(a, b) {
    const delta = new Vector3(b.x-a.x,b.y-a.y,b.z-a.z).normalize();
    const nose = new Vector3(0,0,-1).applyEuler(setFlightEuler(new Euler(),a.yaw,a.pitch));
    assert.ok(nose.dot(delta) > .999999, 'nose tracks actual trajectory');
    const front = spaceDirection(a.yaw,a.pitch);
    assert.ok(nose.distanceTo(new Vector3(front.x,front.y,front.z)) < 1e-8, 'matches player and peer heading convention');
    for (const i of [1,2,3,4]) {
      const flank = fleetFormationOffset(i,a.yaw,a.pitch,70);
      assert.ok(new Vector3(flank.x,flank.y,flank.z).dot(nose) < -80, 'escort remains behind');
    }
  }
  const sample = (at, usable) => {
    let n = 0;
    for (let t = sec; t < sec + 1200; t += 11) {
      const a = at(t), b = at(t+.001);
      if (!usable(a,b) || Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)<.01) continue;
      check(a,b); n++;
    }
    assert.ok(n > 5);
  };
  for (const f of RC.FLEETS) sample(t=>RC.fleetAt(f,t), (a,b)=>a.yaw===b.yaw);
  for (const c of RC.CONVOYS) sample(t=>RC.convoyAt(c,t), (a,b)=>!a.docked&&!b.docked&&a.leg===b.leg&&a.cycle===b.cycle);
});
