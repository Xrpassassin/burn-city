// Dawnmere 2 (MMO-style zone pass): generator determinism + kill switch, towns/sites on walkable ground, foe AI rules
// (aggro / leash / respawn), quest wiring, deeds counting and save migration.  node client/undercroft/vale-mmo.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import * as W from './dawnmere-gen.mjs';
import * as MM from './vale-mmo.mjs';
import * as MQ from './vale-quests.mjs';
import * as VL from './vale-life.mjs';
import * as D from './deeds.mjs';
import * as R from './rpg-core.mjs';

assert.equal(W.VALE2, true, 'Dawnmere 2 is on by default');
// ---------- kill switch: ?vale2=0 restores the original vale exactly (fresh module instance with the query set)
globalThis.location = { search: '?tier=low&vale2=0' };
const OFF = await import('./dawnmere-gen.mjs?killswitch');
delete globalThis.location;
assert.equal(OFF.VALE2, false); assert.equal(OFF.POIS.length, W.POIS_BASE.length); assert.ok(W.POIS.length > W.POIS_BASE.length);
let same = 0, diff = 0;
for (let z = -1000; z <= 1000; z += 37) for (let x = -1000; x <= 1000; x += 37) {
  assert.equal(OFF.heightAt(x, z), W.heightAtBase(x, z)); assert.equal(OFF.biomeAt(x, z), W.biomeAtBase(x, z)); assert.equal(OFF.roadDist(x, z), W.roadDistBase(x, z));
  if (W.heightAt(x, z) === W.heightAtBase(x, z)) same++; else diff++;
}
assert.ok(diff > 40 && same > diff * 3, `Dawnmere 2 reshapes some of the vale, not all of it (${diff} changed / ${same} same)`);
const cOff = OFF.buildChunkData(3, 12, 'medium', 0), cOn = W.buildChunkData(3, 12, 'medium', 0);
assert.notDeepEqual([...cOff.heights], [...cOn.heights], 'the highland chunk differs with Dawnmere 2 on');
assert.ok(!OFF.BIOME_NAME.includes('crag') || [...cOff.biomes].every(b => b < 6), 'no new biomes with the kill switch');
// the chunk worker gets the switch through its own URL
assert.match(readFileSync(new URL('./chunks.js', import.meta.url), 'utf8'), /chunk-worker\.js' \+ \(W\.VALE2 \? '' : '\?vale2=0'\)/);

// ---------- determinism + vale-life tables never move
const a1 = W.buildChunkData(12, 11, 'medium', 0), a2 = W.buildChunkData(12, 11, 'medium', 0);
assert.deepEqual([...a1.heights], [...a2.heights]); assert.deepEqual([...a1.biomes], [...a2.biomes]); assert.deepEqual(a1.trees.map(t => [t.x, t.z]), a2.trees.map(t => [t.x, t.z]));
const VLoff = await import('./vale-life.mjs?killswitch');   // same base imports either way
assert.deepEqual(VL.CAMPS, VLoff.CAMPS); assert.deepEqual(VL.CACHES, VLoff.CACHES); assert.deepEqual(VL.GROTTOS, VLoff.GROTTOS);
assert.deepEqual(VL.CAMPS.slice(0, 3).map(c => [c.id, c.x, c.z]), [['c0', -809, 891], ['c1', 519, -27], ['c2', 557, 713]], 'camps pinned to their pre-Dawnmere 2 spots');
for (const c of [...VL.CAMPS, ...VL.CACHES, ...VL.GROTTOS]) assert.ok(W.heightAt(c.x, c.z) > W.WATER + .3, 'still dry under Dawnmere 2: ' + c.id);

// ---------- new places: dry, walkable, discoverable; roads dry; the ravine is a real ravine
for (const p of W.POIS2) { assert.ok(/^\w{1,24}$/.test(p.id)); if (p.kind === 'lake') { assert.ok(W.heightAt(p.x, p.z) < W.WATER, p.id + ' is water'); continue; } assert.ok(W.walkable(p.x, p.z), p.id + ' walkable'); assert.ok(W.heightAt(p.x, p.z) > W.WATER + 1, p.id + ' dry'); }
for (const p of W.POIS2) for (const q of W.POIS) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 90, `${p.id} keeps clear of ${q.id}`);
for (const r of W.ROADS2) for (let i = 0; i < r.length - 1; i++) for (let k = 0; k <= 10; k++) { const x = r[i][0] + (r[i + 1][0] - r[i][0]) * k / 10, z = r[i][1] + (r[i + 1][1] - r[i][1]) * k / 10; assert.ok(W.heightAt(x, z) > W.WATER + 1, `road dry at ${x | 0},${z | 0}`); assert.equal(W.biomeAt(x, z), 'road'); }
for (let i = 1; i < W.RAVINE.length - 1; i++) { const [x, z] = W.RAVINE[i]; assert.ok(W.walkable(x, z), 'ravine floor walkable ' + i); }
{ // walls: walking straight out of the ravine sideways hits unwalkable ground on both sides
  const [ax, az] = W.RAVINE[2], [bx, bz] = W.RAVINE[3], l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l, mx = (ax + bx) / 2, mz = (az + bz) / 2;
  for (const s of [1, -1]) { let blocked = false; for (let t = 0; t < 40; t += .5) if (!W.walkable(mx + nx * t * s, mz + nz * t * s)) { blocked = true; break; } assert.ok(blocked, 'ravine wall ' + s); }
}
assert.ok(W.heightAt(-700, 500) > W.heightAt(-770, 560) + 12, 'Thornback Heights stand well above the ravine floor');
let crag = 0, grove = 0; for (let z = 300; z < 800; z += 16) for (let x = -1000; x < -500; x += 16) if (W.biomeAt(x, z) === 'crag') crag++; for (let z = 250; z < 650; z += 16) for (let x = 330; x < 720; x += 16) if (W.biomeAt(x, z) === 'grove') grove++;
assert.ok(crag > 40, 'rocky highland biome present: ' + crag); assert.ok(grove > 40, 'deep wood biome present: ' + grove);
const gp = W.propsForChunk(...W.chunkOf(520, 520), 'medium'), mp = W.propsForChunk(...W.chunkOf(-300, 380), 'medium');
assert.ok(gp.trees.length > mp.trees.length, `Eldergrove is denser than open meadow (${gp.trees.length} vs ${mp.trees.length})`);
const lo = W.propsForChunk(...W.chunkOf(520, 520), 'low'); assert.ok(lo.trees.length < gp.trees.length, 'low tier thins the deep wood');

// ---------- towns, sites, folk: on walkable ground, nothing stands inside a building
for (const id of Object.keys(MM.TOWNS)) for (const p of MM.townPieces(id)) { assert.ok(Math.abs(p.x) < W.HALF - 20 && Math.abs(p.z) < W.HALF - 20, p.n); assert.ok(W.heightAt(p.x, p.z) > W.WATER + 1, `${id}/${p.n} on dry ground`); }
const kit = JSON.parse(readFileSync(new URL('./assets/models/dawnmere/vale_town_kit.json', import.meta.url), 'utf8'));
for (const id of Object.keys(MM.TOWNS)) for (const p of MM.TOWNS[id].pieces) assert.ok(kit.pieces.includes(p.n), 'kit has ' + p.n);
for (const c of MM.CRAGS) assert.ok(kit.pieces.includes(c.n));
const inFoot = (x, z) => MM.FOOTPRINTS.some(f => Math.hypot(x - f.x, z - f.z) < f.r + .3);
for (const n of MM.NPCS) { assert.ok(MM.onVale(n.x, n.z), 'npc walkable ' + n.id); assert.ok(!inFoot(n.x, n.z), 'npc not inside a building ' + n.id); }
for (const g of MM.GUARDS) { assert.ok(MM.onVale(g.x, g.z), 'guard walkable'); assert.ok(!inFoot(g.x, g.z), 'guard clear'); }
for (const b of MM.BOARDS) { assert.ok(MM.onVale(b.x, b.z)); assert.ok(!inFoot(b.x, b.z)); }
for (const [id, a] of Object.entries(MM.ARRIVE)) { assert.ok(MM.onVale(a.x, a.z), 'arrival ' + id); assert.ok(!inFoot(a.x, a.z), 'arrival clear ' + id); assert.ok(W.POIS2.some(p => p.id === id)); }
for (const S of MM.SITES) { const at = MM.sitePos(S, 0); assert.ok(MM.onVale(at.x, at.z), 'site walkable ' + S.id); for (const [dx, dz] of MM.groupSpots(S)) assert.ok(MM.onVale(at.x + dx, at.z + dz) || MM.onVale(at.x, at.z)); assert.ok(!inFoot(at.x, at.z), 'site clear ' + S.id); }
for (const S of MM.SITES.filter(s => s.type === 'patrol')) for (let t = 0; t < 900; t += 7) { const q = MM.sitePos(S, t); assert.ok(MM.onVale(q.x, q.z), 'patrol path walkable at t=' + t); }
// pushOut: a point inside a footprint is pushed to its edge; outside points stay put
{ const f = MM.FOOTPRINTS[0]; const [x, z] = MM.pushOut(f.x + .5, f.z, .4); assert.ok(Math.hypot(x - f.x, z - f.z) >= f.r + .4 - 1e-9); assert.deepEqual(MM.pushOut(f.x + 50, f.z + 50), [f.x + 50, f.z + 50]); }
// the town's paths stay open: the well square and both road entrances of the Crossing are not blocked
{ const c = MM.poi('crossing'); for (const [dx, dz] of [[-6, 3], [-48, 2], [40, -36], [0, 10]]) assert.ok(!inFoot(c.x + dx, c.z + dz), 'open at ' + dx + ',' + dz); }

// ---------- foes: every kind is a real enemy with drops and attacks, bands are sane
const actors = readFileSync(new URL('./actors.js', import.meta.url), 'utf8');
for (const [k, F] of Object.entries(MM.ROSTER)) {
  assert.ok(R.ENEMY[k], 'ENEMY ' + k); assert.ok(R.DROPS[k], 'DROPS ' + k); assert.match(actors, new RegExp('\\n  ' + k + ': \\[\\{ clip'), 'ATK ' + k);
  assert.ok(F.band[0] <= F.band[1] && F.aggroR > 8 && F.leash > F.aggroR * 2, k + ' aggro < leash');
  assert.equal(MM.bandLevel(k, 1), F.band[0]); assert.equal(MM.bandLevel(k, 99), F.band[1]); for (const [, id] of R.DROPS[k]) assert.ok(R.ITEMS[id], k + ' drop ' + id);
}
assert.equal(new Set(Object.values(MM.ROSTER).map(f => f.model + f.size)).size, 5, 'five distinct foes');
assert.ok(R.ENEMY.brigand.foe && R.ENEMY.cutthroat.foe && R.ENEMY.chief.foe && !R.ENEMY.alpha.foe && !R.ENEMY.thornmother.undead);
for (const S of MM.SITES) for (const k of S.kinds) assert.ok(R.ENEMY[k], S.id + ':' + k);
assert.ok(MM.SITES.find(s => s.persist === 'boss').respawn >= 1200, 'world boss respawns slowly');
assert.ok(R.rollDrops('thornmother', () => 0).length >= 4, 'boss drops are not trimmed to two');

// ---------- AI: aggro radius, leash home with evade + heal, respawn timers
assert.equal(MM.shouldAggro({ state: 'idle', d: 10, aggroR: 15 }), true); assert.equal(MM.shouldAggro({ state: 'idle', d: 16, aggroR: 15 }), false); assert.equal(MM.shouldAggro({ state: 'chase', d: 1, aggroR: 15 }), false);
assert.equal(MM.shouldLeash({ homeD: 49, leash: 48, d: 2, aggroR: 15 }), true, 'dragged too far');
assert.equal(MM.shouldLeash({ homeD: 30, leash: 48, d: 40, aggroR: 15 }), true, 'target ran off');
assert.equal(MM.shouldLeash({ homeD: 20, leash: 48, d: 3, aggroR: 15 }), false, 'still fighting near home');
assert.equal(MM.shouldLeash({ homeD: 2, leash: 48, d: 800, aggroR: 15 }), true, 'target travelled away');
let st = 'idle'; const seq = [['idle', { d: 30, aggroR: 15, homeD: 0, leash: 48 }], ['chase', { d: 10, aggroR: 15, homeD: 0, leash: 48 }], ['chase', { d: 3, aggroR: 15, homeD: 20, leash: 48 }], ['leash', { d: 3, aggroR: 15, homeD: 50, leash: 48 }], ['leash', { home: false }], ['idle', { home: true }], ['chase', { hit: true, d: 99, aggroR: 15, homeD: 0, leash: 48 }], ['dead', { killed: true }], ['dead', {}], ['idle', { respawn: true }]];
for (const [want, ev] of seq) { st = MM.aiNext(st, ev); assert.equal(st, want, JSON.stringify(ev)); }
{ let e = { x: 40, z: 0, hx: 0, hz: 0, hp: 10, max: 100, spd: 3, dt: .1 }, n = 0, done = false; while (!done && n++ < 400) { const r = MM.leashStep(e); done = r.done; e = { ...e, x: r.x, z: r.z, hp: r.hp }; }
  assert.ok(done && n < 120, 'leash run home ends: ' + n); assert.equal(e.hp, 100, 'healed to full at home'); }
assert.equal(MM.respawnReady(null, 5, 300), true); assert.equal(MM.respawnReady(100, 399, 300), false); assert.equal(MM.respawnReady(100, 400, 300), true);
const now = Date.UTC(2026, 11, 3, 12);
assert.equal(MM.bossUp({}, now), true); assert.equal(MM.bossUp({ vale2: { boss: now - 60e3 } }, now), false); assert.equal(MM.bossUp({ vale2: { boss: now - 31 * 60e3 } }, now), true);
assert.ok(MM.bossEta({ vale2: { boss: now - 60e3 } }, now) > 25 * 60e3);
for (const S of MM.SITES.filter(s => s.type === 'patrol')) { const p0 = MM.sitePos(S, 10), p1 = MM.sitePos(S, 10); assert.deepEqual(p0, p1); assert.notDeepEqual(MM.sitePos(S, 10), MM.sitePos(S, 40)); }

// ---------- quests: givers exist, accept → kills → ready → hand in → rewards + contract deed
assert.ok(MQ.IDS.length >= 2 * 2); for (const t of ['crossing', 'outpost']) { const n = MQ.IDS.filter(id => MQ.QUESTS[id].town === t).length; assert.ok(n >= 2 && n <= 4, t + ' has 2-4 quests'); }
for (const id of MQ.IDS) { const Q = MQ.QUESTS[id]; assert.ok(MM.NPCS.some(n => n.id === Q.giver && n.town === Q.town)); for (const k of Q.of) assert.ok(R.ENEMY[k]); for (const [it] of Q.items) assert.ok(R.ITEMS[it], id + ' reward ' + it); assert.ok(!Q.after || MQ.QUESTS[Q.after]); }
const s = R.emptySave(); s.hero = R.newHero({ name: 'Ash', race: 'human', cls: 'sentinel', sign: 'bulwark' }); s.hero.created = 77;
assert.equal(MQ.marker(s, 'hale'), '!'); assert.deepEqual(MQ.topics(s, 'hale').map(t => t.id), ['redcaps'], 'Grimjaw waits for the first contract');
assert.ok(MQ.open(s, 'hale', 'redcaps').line.length > 40);
assert.equal(MQ.pick(s, 'hale', 'redcaps', 'accept').started, true); assert.equal(MQ.marker(s, 'hale'), '…');
assert.equal(MQ.pick(s, 'hale', 'redcaps', 'turnin').done, false, 'cannot hand in early');
for (let i = 0; i < 3; i++) MQ.onKill(s, 'brigand'); MQ.onKill(s, 'wolf'); for (let i = 0; i < 2; i++) MQ.onKill(s, 'cutthroat');
assert.equal(MQ.stateOf(s, 'redcaps').n, 5); const last = MQ.onKill(s, 'brigand'); assert.match(last[0], /Return to Warden Hale/); assert.equal(MQ.marker(s, 'hale'), '?');
MQ.onKill(s, 'brigand'); assert.equal(MQ.stateOf(s, 'redcaps').n, 6, 'capped at need');
const g0 = s.hero.gold, r = MQ.pick(s, 'hale', 'redcaps', 'turnin'); assert.ok(r.done && r.xp > 0); assert.equal(s.hero.gold, g0 + MQ.QUESTS.redcaps.gold); assert.ok(R.countItem(s.hero, 'potion_hp') >= 2);
assert.deepEqual(MQ.topics(s, 'hale').map(t => t.id), ['grimjaw'], 'follow-up unlocked'); assert.equal(MQ.pick(s, 'hale', 'redcaps', 'turnin').done, false, 'no double reward');
assert.ok(MQ.journal(s).some(j => j.id === 'redcaps' && j.s === 'done'));
MQ.pick(s, 'isolde', 'brood', 'accept'); assert.ok(MQ.markers(s).some(m => m.q === 'brood'));
assert.equal(MQ.pick(s, 'hale', 'brood', 'accept').started, false, 'only the giver hands out a quest');
// contracts feed the Ledger of Deeds and the saved state survives validate()
D.tally(s, 'contract'); assert.equal(D.contractsLeft(s), D.CONTRACTS.length - 1);
const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
s.vale2.boss = now; R.store(store, s); const back = R.load(store); assert.deepEqual(back.vale2, { q: { redcaps: { s: 'done', n: 6 }, brood: { s: 'active', n: 0 } }, boss: now, st: {}, rel: {}, fl: {}, tr: [] }, 'story fields start empty');
mem.set(R.SAVE_KEY, JSON.stringify({ v: 1, hero: null })); assert.equal(R.load(store).vale2, undefined, 'older saves have no block');
mem.set(R.SAVE_KEY, JSON.stringify({ v: 1, hero: null, vale2: { q: { '<x>': { s: 'done' }, ok: { s: 'weird' }, brood: { s: 'ready', n: 1e9 } }, boss: 'soon' } }));
assert.deepEqual(R.load(store).vale2, { q: { brood: { s: 'ready', n: 99 } }, st: {}, rel: {}, fl: {}, tr: [] }, 'malformed entries dropped');

// ---------- deeds: brigands are foes, wolves beasts, the dead undead; new landmarks count
assert.equal(D.killMetric(R.ENEMY.brigand.undead, R.ENEMY.brigand.foe), 'foe'); assert.equal(D.killMetric(R.ENEMY.alpha.undead, R.ENEMY.alpha.foe), 'beast'); assert.equal(D.killMetric(1, 0), 'undead');
const t = new Date(Date.UTC(2026, 11, 3, 10)); assert.ok(D.tally(s, 'foe', 1, t)); assert.equal(D.progress(s, t).day.foe, 1);
for (const id of ['crossing', 'outpost', 'tarn', 'ravine']) { assert.ok(D.LANDMARKS.includes(id)); assert.ok(W.POIS.some(p => p.id === id)); }
assert.ok(D.visit(s, 'crossing', t)); assert.equal(D.progress(s, t).day.visit, 1);
assert.deepEqual(D.cleanDeeds({ h: 1, d: '2026-12-03', w: '2026-W49', day: { foe: 3, nope: 4 }, week: {} }).day, { foe: 3 });

// ---------- game wiring + assets: credits, budget, lazy loading, no lights after boot, kill switch
const game = readFileSync(new URL('./game.js', import.meta.url), 'utf8'), rt = readFileSync(new URL('./vale-mmo.js', import.meta.url), 'utf8');
assert.match(game, /if \(DW\.VALE2 && !G\.mm\) \{ try \{ const MMR = await import\('\.\/vale-mmo\.js'\)/, 'runtime is lazy and behind the switch');
assert.match(game, /G\.mm\.onKill\(e\)/); assert.match(game, /it\.kind\)\.startsWith\('mm-'\)/); assert.match(game, /G\.mm\.update\(dt\)/); assert.match(game, /G\.mm\.dispose\(\)/);
assert.ok(!/new THREE\.(Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light/.test(rt), 'Dawnmere 2 adds no lights');
assert.match(rt, /compileAsync/); assert.match(rt, /LOAD_R/);
const credits = readFileSync(new URL('./assets/CREDITS.md', import.meta.url), 'utf8');
let total = 0; for (const f of ['vale_town_kit.glb']) { const u = new URL('./assets/models/dawnmere/' + f, import.meta.url); assert.ok(existsSync(u), f); total += statSync(u).size; assert.ok(credits.includes(f), 'credited: ' + f); }
assert.ok(total < 1.2e6, 'new downloads stay modest (Redcaps and guards reuse the folk bodies): ' + total); assert.match(credits, /CC0/); for (const row of credits.split('\n').filter(l => /^\| `/.test(l))) assert.match(row, /\| CC0 1\.0/, 'every new asset row is CC0: ' + row.slice(0, 40));
console.log('vale-mmo ok', { changed: diff, crag, grove, kb: Math.round(total / 1024) });
