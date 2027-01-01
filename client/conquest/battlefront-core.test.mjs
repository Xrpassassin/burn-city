// node client/conquest/battlefront-core.test.mjs — Battlefront assaults (battlefront-core/-maps + the front commander)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as K from './conquest-core.mjs';
import * as B from './battlefront-core.mjs';
import { groundAssaultMap, invasionMap, bfMap, targetsOf, GROUND_FIELD, INVASION_FIELD } from './battlefront-maps.mjs';
import { createCommander } from './commander.mjs';
import { createFrontCommander } from './front-commander.mjs';
import * as I from './incursion-core.mjs';

const battle = (kind, o = {}) => {
  const map = bfMap(kind, o.sector || 'burn-drift', 'vorr');
  const st = K.createBattle({ sector: o.sector || 'burn-drift', me: 'league', foe: 'vorr', map, cap: o.cap ?? 36, capMax: 40, humans: 1, seed: o.seed || 7 });
  B.createFront(st, { stage: o.stage || 0, link: o.link || {} });
  const cmd = o.cmd === false ? null : createFrontCommander(st, { power: { p: 'league', e: 'vorr' }, front: B });
  return { st, cmd, run(t, dt = .1) { const end = st.t + t; while (!st.over && st.t < end) { cmd?.update(dt); K.step(st, dt); } return st; } };
};

// ---- maps: deterministic, large, posts + objectives clear, walls are real collision
{
  const a = JSON.stringify(groundAssaultMap('burn-drift')), b = JSON.stringify(groundAssaultMap('burn-drift'));
  assert.equal(a, b, 'ground map deterministic');
  assert.equal(JSON.stringify(invasionMap('ash-field', 'lattice')), JSON.stringify(invasionMap('ash-field', 'lattice')), 'invasion deterministic');
  for (const [m, F] of [[groundAssaultMap('burn-drift'), GROUND_FIELD], [invasionMap('burn-drift', 'vorr'), INVASION_FIELD]]) {
    assert.equal(m.field, F); assert.ok(F > K.FIELD, 'larger than the classic field');
    assert.equal(m.posts.length, 5); assert.equal(m.own.length, 5); assert.equal(m.own[0], 'p');
    assert.equal(m.bf.stages.length, 4, '4 stages');
    const span = Math.max(...m.posts.map(p => p.z)) - Math.min(...m.posts.map(p => p.z)); assert.ok(span > 280, 'long map ' + span);
    for (const p of m.posts) for (const o of m.rocks) { const c = K.nearOn(o, p.x, p.z); assert.ok(Math.hypot(c.x - p.x, c.z - p.z) > o.r + K.RING - 1.5, `${m.kind} post ${p.id} ring clear of ${o.kind || 'rock'} at ${o.x},${o.z}`); }
    for (const t of targetsOf(m)) for (const p of m.posts) assert.ok(Math.hypot(t.x - p.x, t.z - p.z) > K.RING + t.r + 1, `${t.id} clear of post ${p.id}`);
    assert.ok(m.rocks.length < 300, 'solids bounded ' + m.rocks.length);
    // every post reachable from the attackers' spawn on a 1.5 m walk grid (no soldier ever boxed out)
    const step = 1.5, key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step), seen = new Set(), q = [[m.posts[0].x, m.posts[0].z]];
    const free = (x, z) => Math.abs(x) < F - 1 && Math.abs(z) < F - 1 && m.rocks.every(o => { const c = K.nearOn(o, x, z); return Math.hypot(c.x - x, c.z - z) > o.r + .45; }) && targetsOf(m).every(t => Math.hypot(t.x - x, t.z - z) > t.r + .45);
    seen.add(key(...q[0]));
    while (q.length) { const [x, z] = q.pop(); for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const nx = x + dx, nz = z + dz, k = key(nx, nz); if (seen.has(k) || !free(nx, nz)) continue; seen.add(k); q.push([nx, nz]); } }
    for (const p of m.posts) assert.ok(seen.has(key(Math.round(p.x / step) * step, Math.round(p.z / step) * step)) || [...Array(9)].some((_, i) => seen.has(key(p.x + (i % 3 - 1) * step, p.z + (Math.floor(i / 3) - 1) * step))), `${m.kind}: post ${p.id} reachable`);
    for (const t of targetsOf(m)) assert.ok([...Array(16)].some((_, i) => { const a = i / 16 * Math.PI * 2, x = t.x + Math.cos(a) * (t.r + 1.5), z = t.z + Math.sin(a) * (t.r + 1.5); return seen.has(key(Math.round(x / step) * step, Math.round(z / step) * step)); }), `${m.kind}: ${t.id} reachable`);
    // nav graph connected
    const nav = B.buildNav(m); for (let i = 0; i < nav.N.length; i++) for (let j = 0; j < nav.N.length; j++) assert.ok(nav.D[i][j] < Infinity, `${m.kind} nav ${i}->${j}`);
  }
  // invasion: hull walls block sight and bullets; the hangar is open, corridors have a ceiling line
  const inv = invasionMap('burn-drift', 'vorr'), w = inv.rocks.find(o => o.kind === 'hull' && o.x2 !== undefined && Math.abs(o.x - o.x2) < .1 && Math.abs(o.x + 24) < .1);
  assert.ok(w, 'corridor wall'); assert.equal(K.los(inv, { x: -30, z: (w.z + w.z2) / 2 }, { x: -15, z: (w.z + w.z2) / 2 }), false, 'wall blocks sight');
  assert.ok(K.solidAt(inv, -24, 1.4, (w.z + w.z2) / 2), 'wall stops bullets');
  assert.ok(inv.bf.ceilingFrom < 100 && inv.bf.walls.length > 20);
  // ground: sandbags see-over / block-walk, dressed pieces map-dress can draw
  const g = groundAssaultMap('burn-drift'); assert.ok(g.rocks.some(o => o.low && o.kind === 'bags')); assert.ok(g.dress.pieces.length > 120); assert.ok(g.dents.some(d => d.d < 0), 'hills (raised ground) for overwatch');
}

// ---- rules: stages, captures, destroy targets, locks, reinforcements, time, links
{
  const { st } = battle('ground', { cmd: false });
  assert.equal(st.bf.stage, 0); assert.equal(st.tickets.e, B.BF.INF); assert.ok(st.tickets.p >= 150);
  assert.equal(st.posts.find(p => p.id === 'T').lock, true, 'later posts locked'); assert.equal(st.posts.find(p => p.id === 'F').lock, false);
  const onDuty = st.units.filter(u => u.side === 'e' && !u.bench).length; assert.ok(onDuty <= Math.round(36 * B.BF.DEF_SHARE) && onDuty < 18, 'defenders outnumbered ' + onDuty);
  // a locked post can't be taken even with soldiers on it
  const T = st.posts.find(p => p.id === 'T'); for (const u of st.units.filter(u => u.side === 'p' && u.ai).slice(0, 3)) { u.alive = true; u.x = T.x; u.z = T.z; u.ai = false; }
  K.step(st, 1); assert.equal(T.prog, -1, 'locked post frozen');
  // destroy objective: only the current stage's, only the attackers
  assert.equal(B.hitObjective(st, -44, 1, 6, 500, 'p'), null, 'AA is stage 2');
  const F = st.posts.find(p => p.id === 'F'); F.own = 'p'; F.prog = 1; for (const u of st.units) if (u.side === 'e') { u.alive = false; u.respawn = 99; }
  K.step(st, .1); assert.equal(st.bf.stage, 1, 'stage 2 after F'); assert.equal(F.lock, true, 'taken post stays ours');
  assert.equal(B.hitObjective(st, -44, 1, 6, 100, 'e'), null, 'defenders cannot damage');
  const aa = B.hitObjective(st, -44, 1, 6, 300, 'p'); assert.equal(aa.id, 'aa1'); assert.equal(aa.hp, aa.max - 300);
  assert.ok(st.map.rocks.some(o => o.obj === 'aa1'), 'AA solid'); B.hitObjective(st, -44, 1, 6, 1e4, 'p'); assert.ok(!st.map.rocks.some(o => o.obj === 'aa1'), 'wreck no longer solid');
  B.hitObjective(st, 46, 1, 14, 1e4, 'p'); T.own = 'p'; T.prog = 1; for (const u of st.units) if (u.side === 'e') { u.alive = false; u.respawn = 99; }
  K.step(st, .1); assert.equal(st.bf.stage, 2); assert.equal(st.bf.air, true, 'AA down = air support');
  // orbital strike: warning, delay, then blast (enemies + objective)
  assert.ok(B.strikeReady(st)); const e = st.units.find(u => u.side === 'e' && !u.bench); e.alive = true; e.hp = 100; e.sh = 0; e.x = 6; e.z = -76; e.respawn = 99;
  assert.ok(B.callStrike(st, 6, -80)); assert.equal(B.strikeReady(st), false, 'cooldown');
  const hp0 = st.bf.targets.get('gen').hp; K.step(st, B.BF.STRIKE_DELAY + .2);
  assert.ok(st.bf.targets.get('gen').hp < hp0, 'strike hits the generator'); assert.ok(st.bf.fx.some(f => f.k === 'strike'));
  // generator down → phase break to the invasion
  B.hitObjective(st, 6, 1, -86, 1e5, 'p'); K.step(st, .1);
  assert.deepEqual([st.over.why, st.over.next, st.over.stage], ['phase', 'invasion', 3]);
  const next = new URL(B.nextPhaseUrl('https://x/conquest/?sector=burn-drift&bf=1&terrain=ridge', st.over, st.bf.link, 'abc123x'));
  assert.equal(next.searchParams.get('phase'), 'invasion'); assert.equal(next.searchParams.get('link'), 'as'); assert.equal(next.searchParams.get('terrain'), null); assert.equal(next.searchParams.get('camp'), 'abc123x');
}
// the invasion's reactor sends you back to the ground with the reactor link; a ground battle with link r has cut reinforcements
{
  const { st } = battle('invasion', { cmd: false, link: { s: true, a: true } });
  assert.equal(st.bf.air, false, 'no orbital strikes inside the flagship'); assert.equal(st.bf.stages[3].brk, 'ground');
  for (let i = 0; i < 3; i++) { for (const o of B.activeObjectives(st)) { if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); p.own = 'p'; p.prog = 1; } else B.hitObjective(st, o.x, null, o.z, 1e5, 'p'); } for (const u of st.units) if (u.side === 'e') { u.alive = false; u.respawn = 99; } K.step(st, .1); }
  assert.equal(st.bf.stage, 3); B.hitObjective(st, 0, null, -118, 1e5, 'p'); K.step(st, .1);
  assert.deepEqual([st.over.next, st.over.stage], ['ground', 3]);
  const u = new URL(B.nextPhaseUrl('https://x/conquest/?bf=1&phase=invasion&link=as', st.over, st.bf.link, null));
  assert.equal(u.searchParams.get('link'), 'asr'); assert.equal(u.searchParams.get('stage'), '3');
  const c = B.parseCampaign(u.searchParams); assert.deepEqual([c.phase, c.stage, c.link.r, c.link.s], ['ground', 3, true, true]);
  const g = battle('ground', { cmd: false, stage: c.stage, link: c.link }).st;
  assert.equal(g.bf.stage, 3, 'resumes at the bunker'); assert.equal(g.bf.cut, true, 'reinforcements cut'); assert.ok(g.tickets.e < 40, 'finite defenders ' + g.tickets.e);
  assert.equal(g.posts.find(p => p.id === 'F').own, 'p'); assert.equal(g.posts.find(p => p.id === 'T').own, 'p'); assert.ok(g.bf.targets.get('gen').dead);
  assert.equal(B.strikeReady(g), true, 'air support carried over');
  // a flagship destroyed in space (from=capital → link r) skips the invasion after the generator
  const sp = battle('ground', { cmd: false, stage: 2, link: { r: true } }).st; B.hitObjective(sp, 6, null, -86, 1e5, 'p'); K.step(sp, .1);
  assert.equal(sp.over, null, 'no phase break'); assert.equal(sp.bf.stage, 3);
  // cut reinforcements + everyone down = the attackers win; attackers out of tickets = defeat; the clock = defeat
  for (const u of g.units) if (u.side === 'e') { u.alive = false; u.respawn = 99; } g.tickets.e = 0; K.step(g, .1); assert.equal(g.over.win, 'p');
  const d = battle('ground', { cmd: false }).st; d.tickets.p = 0; for (const u of d.units) if (u.side === 'p') { u.alive = false; u.respawn = 99; } K.step(d, .1); assert.deepEqual([d.over.win, d.over.why], ['e', 'tickets']);
  const tm = battle('ground', { cmd: false }).st; tm.t = tm.bf.tEnd; K.step(tm, .1); assert.equal(tm.over.why, 'time');
}
// ---- AI: squads get roles + waypoints from the Yuka front commander, regroup when shattered, defenders repair, AI fires at targets
{
  const b = battle('ground'); b.run(8);
  const roles = new Set(b.st.units.filter(u => u.ai && !u.bench && u.bfRole).map(u => u.side + ':' + u.bfRole));
  assert.ok([...roles].some(r => r.startsWith('p:')) && [...roles].some(r => r.startsWith('e:')), 'both sides ordered ' + [...roles]);
  const s = b.cmd.stats(); assert.ok(B.ROLES.p[s.p.strategy] && B.ROLES.e[s.e.strategy], JSON.stringify(s));
  assert.ok(b.st.units.filter(u => u.ai && !u.bench).every(u => u.wp && Number.isFinite(u.wp.x)), 'every AI has a waypoint');
  // a shattered squad regroups at its own front
  const sq = [...B.squadsOf(b.st, 'p')].find(([, m]) => m.length >= 3 && m.every(u => u.ai));
  sq[1].slice(1).forEach(u => { u.alive = false; u.respawn = 99; }); B.assignSquads(b.st, 'p', 'push');
  assert.equal(b.st.bf.squads.get(sq[0]).role, 'regroup'); assert.equal(sq[1][0].wp.id.slice(0, 2), 'rg');
  // the player's squad escorts the player
  const P = K.addUnit(b.st, 'p', 'trooper', false); I.leadSquad(b.st, P); K.spawn(b.st, P, 'L'); B.assignSquads(b.st, 'p', 'push');
  assert.ok(b.st.units.filter(u => u.ai && u.squad === P.squad).every(u => u.bfRole === 'escort' && u.wp.id === 'esc'));
  // overwatch spots see the objective
  const f = battle('ground', { cmd: false }); f.run(2); B.assignSquads(f.st, 'p', 'siege'); const ow = f.st.units.find(u => !u.bench && u.bfRole === 'overwatch');
  assert.ok(ow && K.los(f.st.map, ow.wp, B.activeObjectives(f.st)[0]), 'overwatch spot has sight of the objective');
  // AI shoots at the open destroy target; engineers repair
  const g = battle('ground', { stage: 1, cmd: false }).st, aa = g.bf.targets.get('aa1');
  for (const u of g.units) { u.alive = false; u.respawn = 999; }
  const sh = g.units.find(u => u.side === 'p' && u.ai); Object.assign(sh, { alive: true, x: aa.x, z: aa.z + 16, hp: 100, cd: 0, reload: 0, mag: 30, target: null }); sh.respawn = 0;
  for (let i = 0; i < 40; i++) K.step(g, .1); assert.ok(aa.hp < aa.max, 'AI damages the AA battery');
  const en = g.units.find(u => u.side === 'e' && !u.bench); Object.assign(en, { alive: true, cls: 'engineer', x: aa.x + 4, z: aa.z - 3, hp: 110, target: null }); sh.alive = false; sh.respawn = 999;
  const h0 = aa.hp; g.t += 3; for (let i = 0; i < 20; i++) K.step(g, .1); assert.ok(aa.hp > h0, 'engineer repairs');
}
// ---- routing: a soldier behind a wall is routed through a door, not into the wall
{
  const b = battle('invasion', { cmd: false }), u = b.st.units.find(v => v.ai && v.side === 'p');
  Object.assign(u, { x: -30, z: 70 }); u.rt = null; const to = b.st.route(u, { x: 0, z: 70 });
  assert.ok(Math.hypot(to.x - 0, to.z - 70) > 1, 'routed via a node'); assert.ok(K.los(b.st.map, u, to), 'next node in sight');
}
// ---- full AI battles: each phase finishes (AI only, no player) within its clock on desktop and phone caps
{ let wins = 0; const out = [];
  for (const [kind, cap, seed] of [['ground', 36, 7], ['invasion', 36, 11], ['ground', 22, 3], ['invasion', 16, 5]]) {
    const b = battle(kind, { cap, seed }); b.run(1600);
    assert.ok(b.st.over, `${kind}/${cap} ended`); out.push(`${kind}/${cap}: ${b.st.over.win} ${b.st.over.why} @${Math.round(b.st.t)}s stage ${b.st.bf.stage}`);
    if (b.st.over.win === 'p') { wins++; assert.ok(b.st.units.some(u => u.side === 'p' && u.kills > 0) && b.st.units.some(u => u.side === 'e' && u.kills > 0), 'both sides fought'); }
  }
  assert.ok(wins >= 3, 'AI attackers finish most phases without the player: ' + out.join(' | ')); }
// ---- tiers, switches, snapshot
{
  assert.equal(B.tierCap({ touch: true, w: 320, h: 568 }), 16); assert.equal(B.tierCap({ touch: true, w: 390, h: 844 }), 22);
  assert.equal(B.tierCap({ cores: 4 }), 26); assert.equal(B.tierCap({ cores: 8 }), 36);
  const q = s => new URLSearchParams(s);
  assert.equal(B.bfWanted(q('bf=1')), true); assert.equal(B.bfWanted(q('bf=1&battlefront=0')), false); assert.equal(B.bfWanted(q('')), false);
  const a = battle('ground', { cmd: false }).st, s = B.frontSnapshot(a); assert.ok(JSON.stringify(s).length < 200);
  const g2 = battle('ground', { cmd: false }).st; s.s = 1; s.h[0] = 123; B.applyFrontSnapshot(g2, s); assert.equal(g2.bf.stage, 1); assert.equal(g2.bf.targets.get('aa1').hp, 123);
  // full snapshot stays under the relay's 2,000 bytes with 40 soldiers
  const big = battle('ground', { cap: 40 }); big.run(30); const snap = K.snapshot(big.st); snap.bf = B.frontSnapshot(big.st); assert.ok(JSON.stringify({ ...snap, nd: [], dr: [] }).length < 1900, 'snapshot size ' + JSON.stringify(snap).length);
}
// ---- classic battles untouched: no st.rules, 3 posts, the plain commander
{
  const st = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 20, seed: 3 }); assert.equal(st.rules, undefined); assert.equal(st.posts.length, 3);
  const c = createCommander(st, { power: { p: 'league', e: 'vorr' } }); for (let i = 0; i < 300; i++) { c.update(.1); K.step(st, .1); } assert.ok(st.posts.every(p => !p.lock));
}
// ---- wiring: page, launchers, server, kill switches, no lights, credits-free procedural art
{
  const page = fs.readFileSync(new URL('./conquest.mjs', import.meta.url), 'utf8');
  for (const s of ['BFC.bfWanted(Q)', 'createFrontCommander(st', 'buildFrontArt(S, map, gy', 'mountFrontHud(', 'BFC.applyFrontSnapshot(st, d.s.bf)', "w?.battlefront === false", 'phaseBreak(over)', ':bf${INV ?'])
    assert.ok(page.includes(s), 'page wiring: ' + s);
  const art = fs.readFileSync(new URL('./battlefront-art.mjs', import.meta.url), 'utf8');
  assert.ok(!/new THREE\.(Point|Spot|Directional|Hemisphere)Light/.test(art), 'no lights');
  const launch = fs.readFileSync(new URL('../js/ground-battle-launch.mjs', import.meta.url), 'utf8'); assert.ok(launch.includes("u.searchParams.set('bf', '1')") && launch.includes("battlefront') === '0'"));
  const fw = fs.readFileSync(new URL('../space/faction-war.mjs', import.meta.url), 'utf8'); assert.ok(fw.includes('view?.battlefront !== false'));
  const gof = fs.readFileSync(new URL('../../server/space-gof.mjs', import.meta.url), 'utf8'); assert.ok(gof.includes("battlefront:process.env.BATTLEFRONT!=='0'"));
  const pvp = fs.readFileSync(new URL('../../server/space-war-pvp.js', import.meta.url), 'utf8'); assert.ok(pvp.includes("process.env.BATTLEFRONT === '0' ? []"));
}
console.log('battlefront-core tests passed');
