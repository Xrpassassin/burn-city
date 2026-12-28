// Incursions (incursion-core.mjs + the conquest-core hooks): names, terrain layouts, battle rating, crits, squad swap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as I from './incursion-core.mjs';
import * as K from './conquest-core.mjs';
import * as SC from '../space/space-conquest-core.mjs';

// ---- names: "<Area> <Terrain> Incursion", one per war sector, every pool entry valid, rotates by day
const names = I.everyName();
for (const n of names) assert.match(n, /^[A-Z][a-z]+ (Ridge|Dunes|Marsh|Canyon|Crater|Flats) Incursion$/, n);
assert.equal(new Set(names).size, names.length, 'names are unique');
for (const ex of ['Ashen Ridge Incursion', 'Redline Dunes Incursion', 'Ember Marsh Incursion', 'Frost Canyon Incursion']) assert.ok(names.includes(ex), ex);
assert.notEqual(I.terrainFor('ash-field', 0), I.terrainFor('ash-field', 1), 'terrain rotates by day');
assert.equal(I.terrainFor('ash-field', 5, 'marsh'), 'marsh', '?terrain= forces');
assert.equal(I.terrainFor('ash-field', 5, 'lava'), I.terrainFor('ash-field', 5), 'unknown force ignored');
// every conquest sector has an area word (the page's SECTORS list)
const page = readFileSync(new URL('./conquest.mjs', import.meta.url), 'utf8');
const secs = [...page.match(/const SECTORS = \{([^}]+)\}/)[1].matchAll(/'([a-z]+-[a-z]+)':/g)].map(m => m[1]);
assert.ok(secs.length >= 7); for (const s of secs) assert.ok(I.AREAS[s], 'area for ' + s);

// ---- terrain: deterministic, posts stay clear, terrain changes the map, classic map unchanged without a terrain
const RING = K.RING;
for (const t of I.TERRAIN_IDS) for (const s of secs) {
  const a = K.makeMap(s, t, { dress: false }), b = K.makeMap(s, t, { dress: false });   // plain terrain layout (dressing: incursion-maps.test.mjs)
  assert.deepEqual(a, b, 'deterministic ' + s + t);
  assert.equal(a.terrain, t); assert.equal(a.hk, I.TERRAIN[t].hk);
  for (const p of a.posts) for (const o of a.rocks) assert.ok(Math.hypot(p.x - o.x, p.z - o.z) >= RING + o.r, `post ${p.id} clear on ${s}/${t}`);
  assert.ok(a.rocks.length >= 8 && a.rocks.length <= 60, `${t} rock count ${a.rocks.length}`);
}
const classic = K.makeMap('ash-field'); assert.equal(classic.terrain, undefined); assert.equal(classic.hk, undefined);
assert.equal(classic.rocks.length, 22, 'classic map keeps 22 rocks');
assert.ok(K.makeMap('ash-field', 'canyon', { dress: false }).rocks.length > K.makeMap('ash-field', 'flats', { dress: false }).rocks.length, 'canyon has walls');
const hR = Math.abs(K.heightAt(K.makeMap('ash-field', 'ridge'), 30, 10)), hM = Math.abs(K.heightAt(K.makeMap('ash-field', 'marsh'), 30, 10));
assert.ok(hR > hM, 'ridge is hillier than marsh');
assert.equal(K.heightAt(classic, 30, 10), K.heightAt({ sector: 'ash-field', posts: [], rocks: [] }, 30, 10), 'classic heights unchanged');

// ---- marsh slows, leg crit slows
const st = K.createBattle({ sector: 'ash-gate', terrain: 'marsh', me: 'league', foe: 'vorr', cap: 12, seed: 7 });
const u = st.units.find(x => x.side === 'p'), sp = K.speedOf(st, u);
const stC = K.createBattle({ sector: 'ash-gate', me: 'league', foe: 'vorr', cap: 12, seed: 7 }), uC = stC.units.find(x => x.side === 'p');
assert.ok(Math.abs(sp / K.speedOf(stC, uC) - I.TERRAIN.marsh.slow) < 1e-9, 'marsh mud');
u.slowT = st.t + 2; assert.ok(K.speedOf(st, u) < sp * .7, 'leg crit slows');

// ---- battle rating: grows with renown + class, scales enemy toughness/accuracy the right way
assert.equal(I.battleRating(0, 'trooper'), 1);
assert.ok(I.battleRating(900, 'trooper') > I.battleRating(0, 'trooper'));
assert.ok(I.battleRating(0, 'elite') > I.battleRating(0, 'trooper'));
assert.ok(I.battleRating(1e9, 'elite') <= 4);
const lo = I.scaleFor(1), hi = I.scaleFor(4);
assert.ok(lo.tough > 1 && lo.spread > 1, 'new players face softer enemies');
assert.ok(hi.tough < 1 && hi.spread < 1, 'veterans face tougher enemies');
const sb = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 12, seed: 3 }), e = sb.units.find(x => x.side === 'e');
const hp0 = e.hp; e.sh = 0; K.hurt(sb, e, 10); const plain = hp0 - e.hp; e.hp = hp0; e.sh = 0;
I.applyRating(sb, 4); K.hurt(sb, e, 10); assert.ok(plain > 0); assert.ok(hp0 - e.hp < plain, 'BR 4 enemy takes less damage');
const shooter = sb.units.find(x => x.side === 'e' && x !== e), tgt = sb.units.find(x => x.side === 'p');
const s5 = K.aimSpread(sb, shooter, tgt); sb.spreadK = null; assert.ok(s5 < K.aimSpread(sb, shooter, tgt), 'BR 4 enemy aims tighter');

// ---- crits: rolled through st.crit, jam forces a reload, leg slows, cooldown, never on a dead soldier
const sc = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 12, seed: 4 }); let n = 0, jam = 0, leg = 0;
sc.crit = (s, v, d) => { const k = I.critHook(s, v, d); if (k) { n++; k === 'jam' ? jam++ : leg++; } return k; };
for (let i = 0; i < 400; i++) { const v = sc.units[i % sc.units.length]; v.alive = true; v.hp = 999; v.sh = 0; v.critCd = 0; K.hurt(sc, v, 20); }
assert.ok(n > 15 && n < 120, `crit rate sane (${n}/400)`); assert.ok(jam && leg, 'both crit kinds');
const v = sc.units[0]; v.hp = 999; v.sh = 0; v.critCd = sc.t + 10; const before = v.crit; K.hurt(sc, v, 50); assert.equal(v.crit, before, 'cooldown');
assert.equal(I.critHook(sc, { alive: false }, 50), null);
assert.equal(I.critText('jam'), 'Weapon jammed');
// shared with Space Conquest: same BR function and crit roll (imported, not copied)
assert.equal(I.battleRating(0, 'elite'), SC.battleRating(3, 1)); assert.equal(I.battleRating(450, 'officer'), SC.battleRating(2, 5));
assert.match(readFileSync(new URL('./incursion-core.mjs', import.meta.url), 'utf8'), /from '\.\.\/space\/space-conquest-core\.mjs'/);

// ---- Mount & Blade party + Enlisted swap
const sq = K.createBattle({ sector: 'cri-gate', terrain: 'dunes', me: 'league', foe: 'vorr', cap: 12, seed: 9, halo: true });
const P = K.addUnit(sq, 'p', 'trooper', false); K.spawn(sq, P);
const id = I.leadSquad(sq, P); assert.ok(id && P.lead, 'player leads a squad');
const party = I.party(sq, P); assert.ok(party.length >= 2, 'party has squadmates');
assert.ok(party.every(x => !x.lead), 'old leader stood down');
// grunts follow the player: put a mate 40 m away, no enemies near, step: it heads toward the player
for (const x of sq.units) if (x.side === 'e') { x.alive = false; x.respawn = 1e9; }
const m = party[0]; m.x = P.x + 40; m.z = P.z; m.goal = null; m.goalT = 0; m.target = null; const d0 = Math.hypot(m.x - P.x, m.z - P.z);
for (let i = 0; i < 20; i++) K.step(sq, .1);
assert.ok(Math.hypot(m.x - P.x, m.z - P.z) < d0 - 2, 'squadmate closes on the leader');
// player dies → swap into the nearest living squadmate; tickets cost only for the player's own fall
const tk = sq.tickets.p; P.hp = 1; P.sh = 0; K.hurt(sq, P, 50); assert.equal(P.alive, false); assert.equal(sq.tickets.p, tk - 1);
const mate = I.swapTarget(sq, P); assert.ok(mate && mate.alive, 'a mate to take over');
const at = [mate.x, mate.z], kills = (P.kills = 3), name = P.name;
I.takeOver(sq, P, mate);
assert.ok(P.alive && P.x === at[0] && P.z === at[1], 'you stand where the mate stood');
assert.equal(P.kills, kills); assert.equal(P.name, name); assert.equal(P.ai, false); assert.ok(P.lead);
assert.equal(mate.alive, false); assert.equal(mate.respawn, I.REFILL_S); assert.equal(sq.tickets.p, tk - 1, 'swap costs no extra ticket');
assert.equal(sq.units.filter(x => x.squad === P.squad && x.lead).length, 1, 'one leader');
// no mates left → no swap target
for (const x of I.party(sq, P)) x.alive = false; P.alive = false; assert.equal(I.swapTarget(sq, P), null);

// ---- page wiring + kill switches
assert.match(page, /Q\.get\('incursion'\) !== '0'/);
assert.match(page, /incursionOff\(\)/);
assert.match(page, /I\.swapTarget\(st, P\)/);
const fw = readFileSync(new URL('../space/faction-war.mjs', import.meta.url), 'utf8');
assert.match(fw, /incursion: 0/); assert.match(fw, /Practice incursion: /);
const srv = readFileSync(new URL('../../server/space-gof.mjs', import.meta.url), 'utf8');
assert.match(srv, /incursion:process\.env\.INCURSIONS!=='0'/);
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
assert.match(html, /id="cqInc"/); assert.doesNotMatch(html, /Ground Conquest/);
console.log('incursion tests passed:', I.allNames().join(', '));
