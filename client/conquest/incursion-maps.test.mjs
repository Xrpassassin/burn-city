// Incursion map dressing (incursion-maps.mjs): layout sanity for every terrain on every sector.
// Posts reachable from each other, no prop in a post ring or on a spawn, the three lanes connected, waist-high cover does not
// block sight, walls do, the kill switch gives the plain layout back, and AI soldiers don't get stuck on the new walls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from './conquest-core.mjs';
import * as I from './incursion-core.mjs';
import * as M from './incursion-maps.mjs';

const page = readFileSync(new URL('./conquest.mjs', import.meta.url), 'utf8');
const secs = [...page.match(/const SECTORS = \{([^}]+)\}/)[1].matchAll(/'([a-z]+-[a-z]+)':/g)].map(m => m[1]);
assert.ok(secs.length >= 7);
const UNIT = .45, G = 1, N = Math.ceil(K.FIELD * 2 / G) + 1, idx = (x, z) => Math.round((z + K.FIELD) / G) * N + Math.round((x + K.FIELD) / G);
// walkable grid: a cell is blocked when a soldier standing there would overlap a solid (pushOut's radius)
function grid(map) {
  const g = new Uint8Array(N * N);
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) { const x = ix * G - K.FIELD, z = iz * G - K.FIELD; g[iz * N + ix] = map.rocks.some(o => M.solidGap(o, x, z) < UNIT) ? 0 : 1; }
  return g;
}
function bfs(g, x, z, inside = null) {
  const seen = new Uint8Array(N * N), q = [idx(x, z)]; seen[q[0]] = 1;
  for (let h = 0; h < q.length; h++) {
    const c = q[h], cx = c % N, cz = (c / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const n = nz * N + nx;
      if (seen[n] || !g[n] || (inside && !inside(nx * G - K.FIELD, nz * G - K.FIELD))) continue; seen[n] = 1; q.push(n);
    }
  }
  return seen;
}
const polyD = (pts, x, z) => { let b = 1e9; for (let i = 1; i < pts.length; i++) b = Math.min(b, Math.sqrt(M.segDist2(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]))); return b; };

let checked = 0;
for (const t of I.TERRAIN_IDS) for (const s of secs) {
  const map = K.makeMap(s, t), tag = `${s}/${t}`;
  assert.deepEqual(map, K.makeMap(s, t), 'deterministic ' + tag);
  assert.ok(map.dress && map.dress.v === M.DRESS_V, 'dressed ' + tag);
  const D = map.dress, kinds = new Set(D.pieces.map(p => p.k));
  // a landmark at every post (visible set piece) and both staging zones
  assert.equal(D.pieces.filter(p => p.landmark).length, 3, 'three post landmarks ' + tag);
  assert.equal(D.pieces.filter(p => p.k === 'flag').length, 2, 'two staging zones ' + tag);
  for (const k of ['wire', 'traps', 'tent', 'crates', 'debris', 'crater']) assert.ok(kinds.has(k), `${k} on ${tag}`);
  // budget: cover pieces the AI loops over every frame stay bounded
  assert.ok(map.rocks.length <= 260, `solid count ${map.rocks.length} on ${tag}`);
  assert.ok(D.pieces.length <= 320, `piece count ${D.pieces.length} on ${tag}`);
  // posts: nothing in the ring (plus a step), spawn points stay where they were picked
  for (const p of map.posts) for (const o of map.rocks) assert.ok(M.solidGap(o, p.x, p.z) >= K.RING + .5, `post ${p.id} ring clear of ${o.kind || 'rock'} on ${tag}`);
  for (const p of map.posts) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, d = 2 + (k % 6) / 5 * (K.RING - 3), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, [px, pz] = K.pushOut(map, x, z); assert.ok(Math.hypot(px - x, pz - z) < 1e-9, `spawn ${p.id} not pushed on ${tag}`); }
  // inside the field
  for (const o of map.rocks) { assert.ok(Math.abs(o.x) <= K.FIELD && Math.abs(o.z) <= K.FIELD, 'solid in field ' + tag); if (o.x2 !== undefined) assert.ok(Math.abs(o.x2) <= K.FIELD && Math.abs(o.z2) <= K.FIELD); }
  // reachability: every post from every post, each post ring enterable from ≥ 3 of 8 sides
  const g = grid(map), [A, B, C] = map.posts, fromA = bfs(g, A.x, A.z);
  for (const p of [B, C]) assert.ok(fromA[idx(p.x, p.z)], `post ${p.id} reachable from A on ${tag}`);
  for (const p of map.posts) { let open = 0; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, x = p.x + Math.cos(a) * (K.RING + 3), z = p.z + Math.sin(a) * (K.RING + 3); if (Math.abs(x) < K.FIELD && Math.abs(z) < K.FIELD && fromA[idx(x, z)]) open++; } assert.ok(open >= 3, `post ${p.id} open from ${open}/8 sides on ${tag}`); }
  // the three lanes: A → C connected while staying within 7 m of each lane line
  for (const [name, L] of Object.entries(D.lanes)) { const seen = bfs(g, A.x, A.z, (x, z) => polyD(L, x, z) < 7); assert.ok(seen[idx(C.x, C.z)], `lane ${name} connected on ${tag}`); }
  // the lanes really are three routes: the flanks keep ≥ 25 m from the centre line mid-field
  for (const side of ['left', 'right']) { const mid = D.lanes[side][3]; assert.ok(polyD(D.lanes.centre, mid[0], mid[1]) > 25, `${side} flank is its own lane on ${tag}`); }
  // most of the open field is walkable (no maze)
  let free = 0; for (const v of g) free += v; assert.ok(free / g.length > .9, `walkable ${(free / g.length).toFixed(2)} on ${tag}`);
  checked++;
}
// cover rules: sandbags/wire are waist-high (see + shoot over, can't walk through), walls block sight and bullets
{
  const map = K.makeMap('ash-field', 'flats'), bag = map.rocks.find(o => o.kind === 'bags' && o.low), wall = K.makeMap('ash-field', 'ridge').rocks.find(o => (o.kind === 'ruin' || o.kind === 'wall') && o.x2 !== undefined);
  assert.ok(bag && wall);
  const across = (o, d) => { const mx = (o.x + o.x2) / 2, mz = (o.z + o.z2) / 2, L = Math.hypot(o.x2 - o.x, o.z2 - o.z), nx = -(o.z2 - o.z) / L, nz = (o.x2 - o.x) / L; return [{ x: mx + nx * d, z: mz + nz * d }, { x: mx - nx * d, z: mz - nz * d }, { x: mx, z: mz }]; };
  const [a, b, m] = across(bag, 3); assert.ok(K.los(map, a, b), 'sight over sandbags');
  const q = across(bag, .2)[0], [px, pz] = K.pushOut(map, q.x, q.z); assert.ok(Math.hypot(px - q.x, pz - q.z) > .5, 'cannot stand inside sandbags');
  const wmap = K.makeMap('ash-field', 'ridge'), [c, d, wm] = across(wall, 3); assert.ok(!K.los(wmap, c, d), 'walls block sight');
  assert.ok(K.solidAt(wmap, wm.x, K.heightAt(wmap, wm.x, wm.z) + 1, wm.z), 'walls stop bullets');
  assert.ok(!K.solidAt(map, (bag.x + bag.x2) / 2, K.heightAt(map, (bag.x + bag.x2) / 2, (bag.z + bag.z2) / 2) + 1.4, (bag.z + bag.z2) / 2), 'chest-high shots clear the sandbags');
}
// craters are real dips; classic + kill switch untouched
{
  const map = K.makeMap('ash-field', 'flats'), c = map.dents[0], plain = K.makeMap('ash-field', 'flats', { dress: false });
  assert.ok(K.heightAt(map, c.x, c.z) < K.heightAt(plain, c.x, c.z) - c.d * .9, 'crater floor is lower');
  assert.equal(plain.dress, undefined); assert.equal(plain.dents, undefined); assert.ok(plain.rocks.every(o => !o.kind && o.x2 === undefined), 'kill switch: plain rocks only');
  const classic = K.makeMap('ash-field'); assert.equal(classic.dress, undefined); assert.equal(classic.rocks.length, 22);
  const crat = K.makeMap('burn-moon', 'crater'), B = crat.posts[1]; assert.ok(K.heightAt(crat, B.x, B.z) < K.heightAt(K.makeMap('burn-moon', 'crater', { dress: false }), B.x, B.z) - 2, 'crater terrain: B sits in the bowl');
  assert.ok(page.includes("Q.get('mapdress') !== '0'"), 'page kill switch ?mapdress=0');
}
// AI: on every terrain, bots that want to move keep moving (walls + the unstick detour), and both sides still reach posts
for (const t of I.TERRAIN_IDS) {
  const st = K.createBattle({ sector: 'ash-field', terrain: t, me: 'league', foe: 'vorr', cap: 12, seed: 11, humans: 1 });
  const me = st.units.find(u => !u.ai); if (me) { me.alive = false; me.respawn = 1e9; }
  const last = new Map(); let samples = 0, stuck = 0, inside = 0;
  for (let i = 0; i < 1200 && !st.over; i++) {
    K.step(st, .1);
    if (i % 20 === 0) for (const u of st.units) { if (!u.ai || !u.alive) { last.delete(u.id); continue; } const l = last.get(u.id);
      if (l && !u.target && u.goal && Math.hypot(u.goal.x - u.x, u.goal.z - u.z) > 4) { samples++; if (Math.hypot(u.x - l.x, u.z - l.z) < .5) stuck++; }
      if (st.map.rocks.some(o => M.solidGap(o, u.x, u.z) < 0)) inside++;   // centre inside a footprint = walked through it
      last.set(u.id, { x: u.x, z: u.z }); }
  }
  const caps = st.posts.filter(p => p.own !== (p.id === 'A' ? 'p' : p.id === 'C' ? 'e' : null)).length + st.units.reduce((n, u) => n + u.caps, 0);
  assert.ok(samples > 50 && stuck / samples < .08, `${t}: stuck ${stuck}/${samples}`);
  assert.equal(inside, 0, `${t}: nobody stands inside a wall`);
  assert.ok(caps > 0, `${t}: posts change hands`);
  console.log(`  ${t}: moving bots stuck ${(stuck / samples * 100).toFixed(1)} % of ${samples} samples, ${st.map.rocks.length} solids, ${st.map.dress.pieces.length} pieces`);
}
console.log(`incursion-maps: ${checked} sector/terrain layouts sane`);
