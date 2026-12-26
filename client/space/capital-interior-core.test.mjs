// node client/space/capital-interior-core.test.mjs — flagship boarding rules (capital-interior-core.mjs) + the shared
// boarding guns (boarding-gunplay.mjs over Conquest's PUBG-style gunplay-core): floor plan reachability, cover + LOS, Halo-style shields/health,
// squads + leaders + flee, cover seeking, grenades, melee, pickups, objectives and a scripted bot that clears the ship.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from './capital-interior-core.mjs';
import * as A from './boarding-gunplay.mjs';

const seeded = seed => { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };

test('boarding guns reuse Conquest gunplay: bloom grows and recovers, sights zoom + tighten, recoil climbs and partly returns', () => {
  const a = A.newAim('rifle'), s0 = A.spreadOf(a, 0), rnd = seeded(1); let climb = 0;
  for (let i = 0; i < 6; i++) { a.cool = 0; const s = A.fireAim(a, { rnd }); if (s) climb += s.kick.pitch; A.stepAim(a, .02, {}); }
  assert.ok(A.spreadOf(a, 0) > s0 * 1.5, 'bloom after a spray'); assert.ok(climb > 0, 'view climbed');
  const g1 = A.crosshairGapPx(a, 0, 72, 800); let back = 0;
  for (let i = 0; i < 30; i++) back += A.stepAim(a, .1, {}).pitch;
  assert.ok(A.spreadOf(a, 0) <= s0 * 1.01, 'bloom recovered'); assert.ok(back < 0 && -back < climb, 'part of the climb comes back, the rest is yours to pull down');
  assert.ok(A.crosshairGapPx(a, 0, 72, 800) < g1, 'crosshair closes again');
  assert.ok(A.spreadOf(a, 1) > A.spreadOf(a, 0), 'moving widens the circle');
  for (let i = 0; i < 5; i++) A.stepAim(a, .1, { ads: true });
  assert.equal(a.ads, 1); assert.ok(A.spreadOf(a, 0) < s0 * .6, 'ADS tightens'); assert.equal(A.fovOf(a, 72), 50, 'red dot');
  const m = A.newAim('marksman'); m.ads = 1; assert.equal(A.fovOf(m, 72), 8, '8× scope'); assert.ok(A.FPS_WEAPONS.marksman.scope);
  const sg = A.newAim('shotgun'), shot = A.fireAim(sg, { rnd }); assert.equal(shot.dirs.length, 6, 'shotgun pellets');
  const r = A.newAim('pistol'); r.ammo = 1; A.fireAim(r, { rnd }); assert.ok(r.reload > 0, 'auto reload on empty'); assert.equal(A.fireAim(r, { rnd }), null);
  assert.ok(A.falloff('shotgun', 30) < A.falloff('marksman', 30), 'falloff per gun'); assert.ok(A.headMul('marksman') > A.headMul('shotgun'));
});

test('floor plan: hangar → corridors → generator → bridge → (blast door) → reactor are connected; crates are cover', () => {
  const w = I.createWorld('league', 1);
  assert.ok(I.walkable(w, I.SPAWN.x, I.SPAWN.z)); assert.ok(I.walkable(w, 0, -60)); assert.ok(I.walkable(w, -20, -80)); assert.ok(I.walkable(w, 15, -104));
  assert.ok(!I.walkable(w, 0, -120), 'blast door shut'); const shut = { x: 0, z: -112 }; I.move(w, shut, 0, -40); assert.ok(shut.z > -118, 'the shut blast door stops you');
  I.setPhase(w, 'reactor'); assert.ok(w.blastOpen); assert.ok(I.walkable(w, 0, -120)); assert.ok(I.walkable(w, 10, -150));
  assert.ok(!I.walkable(w, 0, -151), 'core pit'); assert.ok(!I.walkable(w, 40, 0), 'outside the hull');
  // a crate blocks sight between two points either side of it
  const c = I.CRATES[0], mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
  assert.ok(!I.los(w, { x: mx - 3, z: mz }, { x: mx + 3, z: mz })); assert.ok(I.los(w, { x: 0, z: 20 }, { x: 0, z: 0 }));
  // every waypoint link is walkable in a straight line (the crews and the test bot path along them)
  for (const [a, b] of I.NAV_LINKS) assert.ok(I.los(w, I.NAV[a], I.NAV[b]), `nav link ${a}-${b}`);
  // walls stop movement without tunnelling
  const b = { x: 0, z: -40 }; I.move(w, b, 20, 0); assert.ok(b.x < 3, 'corridor wall'); const b2 = { x: 0, z: 0 }; I.move(w, b2, 0, 200); assert.ok(b2.z < 35);
});

test('Halo vitals: shields soak and recharge after a quiet spell, health slower; going down respawns you at your ship', () => {
  const w = I.createWorld('corsairs', 2); w.rnd = seeded(2);
  for (const sq of I.SQUADS) w.squads[sq.id] = { leaderId: 0 };   // empty ship
  const p = w.player; p.shield = 10; p.hp = 60; p.lastHit = w.t;
  for (let i = 0; i < 10; i++) I.step(w, .1, {}); assert.ok(p.shield <= 10.1, 'no recharge right after a hit');
  for (let i = 0; i < 60; i++) I.step(w, .1, {}); assert.ok(p.shield > 95, 'shields back'); assert.ok(p.hp > 60, 'health recharges too (after longer)');
  w.foes = []; p.hp = 1; p.shield = 0; p.lastHit = w.t;
  w.foes.push({ id: 99, squad: 'x', x: p.x + 1, z: p.z, yaw: 0, hp: 50, maxHp: 50, shield: 0, maxShield: 0, lastHit: -99, weapon: 'rifle', state: 'fight', alert: true, cool: 9, burst: 0, react: 0, nades: 0, nadeCd: 99, coverT: 0, fleeT: 0, strafe: 1, ph: 0 });
  w.squads.hangar = w.squads.corA = { leaderId: 0 };
  I.step(w, .1, {}); assert.ok(p.down > 0, 'melee from point blank put you down');
  for (let i = 0; i < 40; i++) I.step(w, .1, {}); assert.equal(p.hp, 100); assert.ok(Math.hypot(p.x - I.SPAWN.x, p.z - I.SPAWN.z) < 1, 'back at the ship');
});

test('squads: leader down → the crew flee and stop shooting; hurt crew seek cover behind crates', () => {
  const w = I.createWorld('league', 3); w.rnd = seeded(3);
  I.step(w, .05, {});   // hangar squad spawns
  const sq = w.foes.filter(f => f.squad === 'hangar'); assert.equal(sq.length, 4); const lead = sq.find(f => f.leader); assert.ok(lead);
  // aim at the leader and fire until it drops
  for (let i = 0; i < 400 && lead.state !== 'dead'; i++) { const p = w.player, dx = lead.x - p.x, dz = lead.z - p.z, d = Math.hypot(dx, dz); w.god = true;
    I.step(w, 1 / 30, { look: { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(1.1 - I.TUNE.eye, d) }, fire: true }); }
  assert.equal(lead.state, 'dead'); assert.ok(sq.filter(f => f !== lead && f.state !== 'dead').every(f => f.state === 'flee'), 'crew broke');
  assert.ok(w.drops.some(d => d.nade), 'leaders drop a grenade + their gun');
  const shotsBefore = w.events.length; void shotsBefore;
  // fleeing crew don't shoot
  let fleeShots = 0; for (let i = 0; i < 60; i++) for (const e of I.step(w, 1 / 30, { look: { yaw: w.player.yaw, pitch: 0 } })) if (e.e === 'foeShot' && w.foes.find(f => f.id === e.id)?.state === 'flee') fleeShots++;
  assert.equal(fleeShots, 0);
  // cover: a crew member with popped shields heads for a crate that blocks your sight
  const w2 = I.createWorld('league', 4); w2.rnd = seeded(4); w2.god = true; I.step(w2, .05, {});
  const f = w2.foes.find(x => !x.leader); f.alert = true; f.state = 'fight'; f.shield = 0; f.hp = f.maxHp * .4; f.coverT = 0;
  I.step(w2, .05, {}); assert.equal(f.state, 'cover'); assert.ok(!I.los(w2, w2.player, f.moveTo), 'cover spot is out of your sight');
});

test('grenades and melee: splash kills a bunched squad; melee from behind is an instant kill; pickups swap guns', () => {
  const w = I.createWorld('vorr', 5); w.rnd = seeded(5); w.god = true; I.step(w, .05, {});
  const sq = w.foes.filter(f => f.squad === 'hangar'); for (const [i, f] of sq.entries()) { f.x = 2 + (i % 2); f.z = -6 - (i >> 1); f.alert = false; f.state = 'idle'; f.shield = f.maxShield = 0; f.hp = 40; }
  w.player.x = 2; w.player.z = 4; const dz = -6 - 4, pitch = .25;
  I.step(w, .05, { look: { yaw: 0, pitch }, nade: true }); assert.equal(w.nades.length, 1); assert.equal(w.player.nades, I.TUNE.nade.n - 1);
  for (let i = 0; i < 60; i++) { const g = w.nades[0]; if (g && g.t < .12) sq.forEach((f, k) => { f.x = g.x + (k % 2 ? 1.2 : -1.2); f.z = g.z + (k > 1 ? 1 : -1); }); I.step(w, .05, { look: { yaw: 0, pitch } }); }
  assert.ok(sq.filter(f => f.state === 'dead').length >= 2, 'grenade splash'); void dz;
  const w2 = I.createWorld('league', 6); w2.rnd = seeded(6); w2.god = true; I.step(w2, .05, {});
  const f = w2.foes.find(x => !x.leader); f.yaw = 0; f.state = 'idle'; f.alert = false; f.react = 99; w2.player.x = f.x; w2.player.z = f.z + 1.4;   // behind it, it faces −z
  I.step(w2, .05, { look: { yaw: 0, pitch: 0 }, melee: true }); assert.equal(f.state, 'dead', 'assassination');
  w2.drops.push({ id: 1, x: w2.player.x, z: w2.player.z, weapon: 'shotgun', ammo: 6, nade: 0, t: w2.t });
  assert.equal(I.pickupOffer(w2)?.weapon, 'shotgun'); I.step(w2, .05, { use: true, look: { yaw: 0, pitch: 0 } }); assert.equal(w2.player.aim.id, 'shotgun');
});

function board(seed) {
  const w = I.createWorld('covenant', seed); w.rnd = seeded(seed);
  const route = [[0, -20], [0, -50], [0, -82], [-14, -84], [-23, -75], [-32, -84], [-23, -93], [-14, -84], [0, -95], [16, -105], [0, -112], [0, -125], [0, -138], [-8, -146]];
  let wp = 0, gen = false, core = false, shots = 0, hits = 0, deaths = 0, t = 0;
  const dt = 1 / 20;
  while (t < 900 && !core) {
    t += dt; const p = w.player;
    // target: nearest visible foe, else an emitter / the core in sight, else walk the route (along the nav graph)
    let tgt = null, bd = 40;
    for (const f of w.foes) { if (f.state === 'dead') continue; const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < bd && I.los(w, p, f)) { bd = d; tgt = { x: f.x, y: 1.2, z: f.z }; } }
    if (!tgt) for (const n of w.nodes) if (n.hp > 0 && Math.hypot(n.x - p.x, n.z - p.z) < 30 && I.los(w, p, n)) tgt = n;
    if (!tgt && w.phase === 'reactor' && Math.hypot(I.CORE.x - p.x, I.CORE.z - p.z) < 25) tgt = I.CORE;
    let inp;
    if (tgt) { const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz); inp = { look: { yaw: Math.atan2(dx, -dz), pitch: Math.atan2((tgt.y ?? 1.2) - I.TUNE.eye, d) }, fire: true, ads: d > 14, mx: Math.sin(t * 1.7) * .6 }; }
    else { const goal = route[Math.min(wp, route.length - 1)], g = { x: goal[0], z: goal[1] }; if (Math.hypot(g.x - p.x, g.z - p.z) < 1.5) wp++;
      const to = I.nextStep(w, p, g) || g, dx = to.x - p.x, dz = to.z - p.z; inp = { look: { yaw: Math.atan2(dx, -dz), pitch: 0 }, mz: 1, run: true }; }
    for (const e of I.step(w, dt, inp)) { if (e.e === 'foeShot') { shots++; if (e.hit) hits++; } if (e.e === 'down') deaths++; if (e.e === 'gen') { gen = true; I.setPhase(w, 'reactor'); } if (e.e === 'core') core = true; }
  }
  return { w, secs: Math.round(t), gen, core, deaths, shots, hits, kills: w.player.kills };
}
test('a scripted boarding party clears the ship: generator, blast door, core; foes land a fair share of shots', () => {
  let shots = 0, hits = 0;
  for (const seed of [7, 8, 9]) {
    const r = board(seed); shots += r.shots; hits += r.hits;
    console.log('boarding bot', JSON.stringify({ seed, secs: r.secs, gen: r.gen, core: r.core, deaths: r.deaths, foeShots: r.shots, foeHits: r.hits, kills: r.kills }));
    assert.ok(r.gen, 'shield generator destroyed'); assert.ok(r.core, 'reactor core destroyed'); assert.ok(r.deaths <= 6, 'a reasonable fight, not a slaughter');
    assert.equal(I.objective(r.w).text, 'Get back to your ship!');
  }
  const rate = hits / Math.max(1, shots); console.log('foe hit rate', rate.toFixed(2));
  assert.ok(shots >= 30 && rate > .08 && rate < .5, `enemy hit rate ${rate}`);
});

test('scoped guns sway while aimed (Conquest swayAt), red dots and hip fire do not', () => {
  const m = A.newAim('marksman'), r = A.newAim('rifle');
  for (let i = 0; i < 20; i++) { A.stepAim(m, .1, { ads: true }); A.stepAim(r, .1, { ads: true }); }
  const mags = [1, 2.5, 4, 7].map(t => Math.hypot(...A.swayOf(m, t)));
  assert.ok(Math.max(...mags) > 1e-4, 'marksman scope sways'); assert.ok(Math.max(...mags) < .01, 'sway stays small');
  assert.deepEqual(A.swayOf(r, 3), [0, 0]);
  const h = A.newAim('marksman'); assert.deepEqual(A.swayOf(h, 3), [0, 0], 'no sway from the hip');
});
