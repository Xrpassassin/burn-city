import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { UG, inUndercroft, walkableLocal, floorLocal, slideLocal, SPOTS, pillarSpots, entranceLot, lotClear, L } from './underground-layout.mjs';
import { board, pick, DAILY, WEEKLY, dayKey, weekKey, rpgFrom, RPG_KEY } from './underground-quests.mjs';
// realm is off the city map and inside the server's ±2000 clamp, and never overlaps the Wilds deep realm (x>940 && z>900)
assert.ok(inUndercroft(UG.x, UG.z)); assert.ok(!inUndercroft(0, 0)); assert.ok(!inUndercroft(1400, 1370));
assert.ok(Math.abs(UG.x) + 120 < 2000 && Math.abs(UG.z) + 120 < 2000);
// every named spot a player stands on is walkable; the halls connect the plaza to every chamber
for (const k of ['arrive', 'fromGate', 'fromVale', 'fromRuin', 'warden', 'scribe']) assert.ok(walkableLocal(SPOTS[k].x, SPOTS[k].z), k);
for (let z = 44; z > -55; z -= .5) if (Math.hypot(0, z) > L.DAIS_R + 1) assert.ok(walkableLocal(0, z) || walkableLocal(3, z), 'north-south path at ' + z);
for (let x = -50; x < 52; x += .5) if (Math.abs(x) > L.DAIS_R + 1) assert.ok(walkableLocal(x, 0) || walkableLocal(x, 3), 'east-west path at ' + x);
assert.ok(!walkableLocal(30, 30) && !walkableLocal(0, 0) && !walkableLocal(0, 60));
// sunken plaza: 0 in the middle, four .45 m steps, 1.8 on the gallery and in the halls
assert.equal(floorLocal(5, 0), 0); assert.equal(floorLocal(12.5, 0), .45); assert.equal(floorLocal(14.5, 0), 1.35); assert.equal(floorLocal(0, 30), 1.8);
// sliding never leaves the walkable area
assert.deepEqual(slideLocal(0, 30, 10, 30.2), [0, 30.2]);
for (const p of pillarSpots()) assert.ok(Math.hypot(p.x, p.z) < L.GALLERY_R && Math.hypot(p.x, p.z) > 15);
// entrance lot: deterministic, clear of streets / rings / colliders, and steps aside when something lands on the anchor
const city = { colliders: [{ x: -318, z: -92, r: 3, h: 5 }], streets: [{ type: 'ring', c: { x: -175, z: 0 }, r: 36 }, { type: 'line', a: { x: -62, z: 0 }, b: { x: -139, z: 0 } }], nodes: [{ pos: { x: -175, z: 0 }, w: 3, distR: 37 }] };
const a = entranceLot(city), b = entranceLot(city);
assert.ok(a); assert.deepEqual(a, b); assert.ok(lotClear(city, a.x, a.z)); assert.ok(Math.hypot(a.x + 318, a.z + 92) > 8);
assert.equal(entranceLot({ colliders: [], streets: [], nodes: [] }).ring, 0);
// Ledger of Deeds: Dawnmere Vale / Undercroft RPG deeds, read-only from the RPG save (bcUndercroftRPG), frozen picks per day/week
assert.deepEqual(pick(DAILY, 'd2026-11-27', 3), pick(DAILY, 'd2026-11-27', 3));
assert.equal(new Set(pick(WEEKLY, 'wx', 3).map(q => q.id)).size, 3);
assert.equal(dayKey(new Date(Date.UTC(2026, 10, 27, 23))), '2026-11-27'); assert.equal(weekKey(new Date(Date.UTC(2026, 0, 1))), '2026-W01');
assert.equal(rpgFrom('{bad'), null); assert.equal(rpgFrom(null), null); assert.equal(rpgFrom('{"hero":null}'), null);
assert.equal(RPG_KEY, 'bcUndercroftRPG');
for (const q of [...DAILY, ...WEEKLY]) assert.ok(!/eternal grind|floor|ore|codex|shard/i.test(q.text), 'Dawnmere deed: ' + q.text);
const t = new Date(Date.UTC(2026, 10, 27, 12)), dk = dayKey(t), wk = weekKey(t);
const rpg = (deeds, extra = {}) => JSON.stringify({ v: 1, hero: { name: 'Ash', created: 77 }, deeds, quests: { lumen: { s: 'none' }, tithe: { s: 'active', n: 2 } }, ...extra });
const full = { undead: 99, beast: 99, camp: 9, rest: 9, contract: 9, foe: 99, v: { shrine: 1, ashwick: 1, inn: 1, camp: 1, waystone: 1, mirror: 1 } };
const b0 = board(null, rpg({ h: 77, d: dk, w: wk, day: {}, week: {} }), t); assert.ok(b0.hasChar); assert.equal(b0.name, 'Ash'); assert.equal(b0.daily.length, 3); assert.equal(b0.weekly.length, 3);
assert.ok(b0.daily.every(r => r.got === 0 && !r.done));
const b1 = board(b0.state, rpg({ h: 77, d: dk, w: wk, day: full, week: full }), t); assert.ok(b1.daily.every(r => r.done)); assert.ok(b1.weekly.every(r => r.done));
assert.deepEqual(b1.daily.map(r => r.id), b0.daily.map(r => r.id), 'picks frozen for the day');
// partial progress: each row shows the counter for its own metric
const b1p = board(b0.state, rpg({ h: 77, d: dk, w: wk, day: { undead: 2, beast: 1, camp: 0, rest: 0, contract: 0, v: { shrine: 1 } }, week: {} }), t);
const exp = { 'd-undead': 2, 'd-beast': 1, 'd-camp': 0, 'd-visit': 1, 'd-rest': 0, 'd-contract': 0, 'd-foe': 0 };
for (const r of b1p.daily) assert.equal(r.got, exp[r.id], r.id);
// stale counters (yesterday / last week / another hero) read as zero
assert.ok(board(b1.state, rpg({ h: 77, d: '2026-11-26', w: wk, day: full, week: full }), t).daily.every(r => r.got === 0), 'yesterday counts nothing today');
assert.ok(board(b1.state, rpg({ h: 77, d: dk, w: '2026-W47', day: full, week: full }), t).weekly.every(r => r.got === 0), 'last week counts nothing');
assert.ok(board(null, rpg({ h: 5, d: dk, w: wk, day: full, week: full }), t).daily.every(r => r.got === 0), 'another hero');
const b2 = board(b1.state, rpg({ h: 77, d: dk, w: wk, day: full, week: full }), new Date(Date.UTC(2026, 10, 28, 0, 0, 1))); assert.ok(b2.daily.every(r => r.got === 0), 'new UTC day -> fresh deeds');
assert.ok(b2.weekly.every(r => r.done), 'same ISO week keeps the weekly');
// contract deeds are only offered while contracts remain
const allDone = Object.fromEntries(['lumen', 'tithe'].map(k => [k, { s: 'done' }])), ashDone = Object.fromEntries(['bloom', 'debt', 'watch', 'letter'].map(k => [k, { s: 'done', step: 'x' }])), valeDone = Object.fromEntries(['redcaps', 'grimjaw', 'ashmane', 'brood', 'thornmother'].map(k => [k, { s: 'done', n: 1 }]));
for (let i = 0; i < 40; i++) { const d = new Date(Date.UTC(2026, 0, 1 + i * 3, 9)); const bb = board(null, rpg({}, { quests: allDone, ashwick: ashDone, vale2: { q: valeDone } }), d); assert.ok(![...bb.daily, ...bb.weekly].some(r => /contract/.test(r.id)), 'no contract deed when none are left'); }
// old Eternal Grind-era board state (baseline snapshots) migrates to fresh picks
const bm = board({ daily: { key: dk, who: 'Ash', base: { lvl: 3 } }, weekly: { key: wk, who: 'Ash', base: {} } }, rpg({}), t); assert.equal(bm.daily.length, 3); assert.ok(bm.daily.every(r => DAILY.some(q => q.id === r.id)));
const bn = board(null, null, t); assert.equal(bn.hasChar, false); assert.ok(bn.daily.every(r => !r.done));
// the hub never reads Eternal Grind's save any more, and never writes the RPG save from the board
const quests = readFileSync(new URL('./underground-quests.mjs', import.meta.url), 'utf8');
// Dec 2026: Eternal Grind is not reachable from the Undercroft; the Descent Gate is the RPG's open-world entrance (no tutorial)
const hub = readFileSync(new URL('./underground-hub.js', import.meta.url), 'utf8'), gate = readFileSync(new URL('./underground-gate.js', import.meta.url), 'utf8');
const code = t => t.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
for (const [n, t] of [['hub', code(hub)], ['gate', code(gate)]]) {
  assert.ok(!/egSave/.test(t), n + ': no Eternal Grind save reads (egSave)');
  assert.ok(!/dungeon\//.test(t), n + ': no link into Eternal Grind (dungeon/)');
  assert.ok(!/launch\(\s*'(gate|side)'\s*\)/.test(t), n + ': no gate/side Eternal Grind launch');
  assert.ok(!/label:\s*'Eternal Grind'/.test(t), n + ': no Eternal Grind button');
  assert.ok(!/(gateway to|way into|descend and create)[^'`]*Eternal Grind/i.test(t), n + ': no wording that promises Eternal Grind');
}
for (const [n, t] of [['quests', code(quests)], ['hub', code(hub)]]) assert.ok(!/egSave|Eternal Grind/.test(t), n + ': the Ledger of Deeds tracks Dawnmere, not Eternal Grind');
assert.ok(!/setItem\(\s*RPG_KEY/.test(hub), 'the board never writes the RPG save');
const launches = [...code(hub).matchAll(/launch\(\s*'(\w+)'\s*\)/g)].map(m => m[1]);
assert.ok(launches.length >= 4 && launches.every(k => k === 'vale' || k === 'ruin'), 'hub launches only the RPG: ' + launches);
assert.match(hub, /id: 'gate'[^\n]*title: 'Dawnmere Vale'[^\n]*launch\('vale'\)/, 'the Descent Gate opens Dawnmere Vale');
assert.match(hub, /id: 'side'[^\n]*launch\('ruin'\)/, 'the Ember Stair still opens the ruin');
assert.match(gate, /vale: \{ url: 'undercroft\/\?from=crossroads&entry=vale'/); assert.match(gate, /ruin: \{ url: 'undercroft\/\?from=crossroads'/);
assert.match(gate, /crossroads'\) === 'vale'[^\n]*enter\('fromVale'\)/, '?crossroads=vale lands in front of the gate');
assert.ok(Math.hypot(SPOTS.fromVale.x - SPOTS.gate.x, SPOTS.fromVale.z - SPOTS.gate.z) < 15, 'fromVale is in front of the gate');
const game = readFileSync(new URL('../undercroft/game.js', import.meta.url), 'utf8');
assert.match(game, /returnToOrigin\(location\.href, ENTRY\.back === 'vale'/, 'leaving the RPG through the gate returns to ?crossroads=vale');
{ const { returnToOrigin } = await import('./planet-entry-policy.mjs');
  assert.equal(new URL(returnToOrigin('https://x.test/undercroft/?entry=vale', 'vale')).search, '?crossroads=vale', 'returnToOrigin keeps ?crossroads=vale'); }
console.log('underground layout + quests ok');
