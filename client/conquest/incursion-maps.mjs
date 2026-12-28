// Incursion map dressing (Dec 28, 2026; Derrik: "we should make our maps feel more like Enlisted maps or Battlefront II
// maps"). Pure layout: no three.js, no DOM. Turns an Incursion map (conquest-core makeMap with a terrain) into a war-torn
// Conquest battlefield: three lanes between the command posts, a landmark at every post you can see from across the map,
// sightline breakers on the centre lane, lane dividers, defensive lines (sandbags, wire, tank traps) in front of A and C,
// a staging zone behind each side, shell craters, and per-terrain set pieces (Ridge hill-top pillboxes + outcrops, Dunes
// buried ruins + half-sunk wrecks, Marsh boardwalks + flooded trenches + dead trees, Canyon catwalks + a cave flank,
// Crater rim fortifications, Flats trench network + craters). Ideas only; nothing is copied from the games named.
//
// Output (added to the map by dressMap):
//  - map.dress = { pieces, lanes, keep, stats }: pieces = what the page draws (map-dress.mjs), each with k (kind) and its
//    placement; lanes = the three lane polylines (tests check they stay connected).
//  - map.dents = shell craters / the crater bowl, read by conquest-core heightAt (soldiers walk down into them).
//  - extra cover in map.rocks: circles {x,z,r,h} or capsules {x,z,x2,z2,r,h} (walls, sandbag lines, wrecks) tagged with
//    kind; low: true = waist-high (blocks walking, not line of sight: soldiers shoot over sandbags and wire); cover: true =
//    AI may take cover behind it even when thin. conquest-core pushOut/solidAt/los and combat-core cover/steering read them.
// Lanes, post rings and the staging zones' front are kept clear by construction (line pieces are cut where they cross a
// lane; point pieces that would block one are dropped). Kill switch: page ?mapdress=0 (makeMap(..., { dress: false })).
import { TERRAIN } from './incursion-core.mjs';
export const DRESS_V = 1;
const A_LEN = Math.hypot(78, 62), AX = 78 / A_LEN, AZ = -62 / A_LEN, NX = -AZ, NZ = AX;   // lane axis A→C and its normal
export const AXIS = Object.freeze({ ax: AX, az: AZ, nx: NX, nz: NZ, angle: Math.atan2(AZ, AX) });
export const W = (u, v) => [AX * u + NX * v, AZ * u + NZ * v];   // lane frame (u along A→C, v across) → world x,z
export const UV = (x, z) => [x * AX + z * AZ, x * NX + z * NZ];
const LANE_W = 3.2, EDGE = 114;
// per terrain: landmarks at A/B/C, flank lane offset, divider/breaker kinds, crater count, natural rock share, haze
export const DRESS = Object.freeze({
  ridge: Object.freeze({ land: ['bunker', 'tower', 'bunker'], flank: 40, breaker: ['ruin', 'ruin'], divider: 'outcrop', craters: 6, rockK: .6, sink: 0, haze: { tint: 0x8a7a6a, k: .25, near: 60, far: 265 }, smoke: 6 }),
  dunes: Object.freeze({ land: ['tank', 'columns', 'dropship'], flank: 40, breaker: ['dropship', 'columns'], divider: 'buried', craters: 4, rockK: .4, sink: .9, haze: { tint: 0xd8b47a, k: .45, near: 42, far: 230 }, smoke: 5, dust: true }),
  marsh: Object.freeze({ land: ['outpost', 'tower', 'house'], flank: 40, breaker: ['house', 'ruin'], divider: 'swamp', craters: 5, rockK: .4, sink: 0, haze: { tint: 0x8a9a86, k: .45, near: 34, far: 205 }, smoke: 5 }),
  canyon: Object.freeze({ land: ['outpost', 'tower', 'bunker'], flank: 62, breaker: ['dropship', 'ruin'], divider: 'catwalks', craters: 4, rockK: .5, sink: 0, haze: { tint: 0xa07050, k: .3, near: 55, far: 255 }, smoke: 5 }),
  crater: Object.freeze({ land: ['outpost', 'tower', 'bunker'], flank: 40, breaker: ['ruin', 'tank'], divider: 'rim', craters: 8, rockK: .5, sink: 0, haze: { tint: 0x6a6a70, k: .35, near: 50, far: 250 }, smoke: 7 }),
  flats: Object.freeze({ land: ['bunker', 'house', 'outpost'], flank: 40, breaker: ['ruin', 'tank'], divider: 'trenches', craters: 16, rockK: .3, sink: 0, haze: { tint: 0xa09078, k: .3, near: 52, far: 250 }, smoke: 7 }),
});

// ---- geometry helpers (2D, x/z)
export function segDist2(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / L)) : 0;
  const ex = x1 + dx * t - px, ez = z1 + dz * t - pz; return ex * ex + ez * ez;
}
export function segSeg2(a1x, a1z, a2x, a2z, b1x, b1z, b2x, b2z) {   // squared distance between two segments
  const cr = (ox, oz, px, pz, qx, qz) => (px - ox) * (qz - oz) - (pz - oz) * (qx - ox);
  const d1 = cr(b1x, b1z, b2x, b2z, a1x, a1z), d2 = cr(b1x, b1z, b2x, b2z, a2x, a2z), d3 = cr(a1x, a1z, a2x, a2z, b1x, b1z), d4 = cr(a1x, a1z, a2x, a2z, b2x, b2z);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(segDist2(a1x, a1z, b1x, b1z, b2x, b2z), segDist2(a2x, a2z, b1x, b1z, b2x, b2z), segDist2(b1x, b1z, a1x, a1z, a2x, a2z), segDist2(b2x, b2z, a1x, a1z, a2x, a2z));
}
// distance from a point to a solid's footprint edge (negative = inside)
export const solidGap = (o, x, z) => Math.sqrt(o.x2 === undefined ? (x - o.x) ** 2 + (z - o.z) ** 2 : segDist2(x, z, o.x, o.z, o.x2, o.z2)) - o.r;
const polyDist2 = (pts, x, z) => { let b = 1e18; for (let i = 1; i < pts.length; i++) b = Math.min(b, segDist2(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])); return b; };
const polySeg2 = (pts, x1, z1, x2, z2) => { let b = 1e18; for (let i = 1; i < pts.length; i++) b = Math.min(b, segSeg2(x1, z1, x2, z2, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])); return b; };

// ---- the dresser
export function dressMap(map, r, { RING, FIELD, heightAt }) {
  const T = DRESS[map.terrain]; if (!T) return map;
  const [A, B, C] = map.posts, [uB, vB] = UV(B.x, B.z), F = T.flank;
  const pieces = [], solids = [], foot = [];   // foot: circles {x,z,r} of placed point pieces (no overlaps)
  // lanes (polylines in world x,z): centre weaves round the two sightline breakers; flanks swing out ±F
  const BRK = [[-50, 4], [50, -4]];
  const lanes = {
    centre: [[A.x, A.z], W(-72, -2), W(-50, -10), W(-28, -3), [B.x, B.z], W(28, 3), W(50, 10), W(72, 2), [C.x, C.z]],
    left: [[A.x, A.z], W(-86, F * .45), W(-55, F), W(uB, vB + F - 4), W(55, F), W(86, F * .45), [C.x, C.z]],
    right: [[A.x, A.z], W(-86, -F * .45), W(-55, -F), W(uB, vB - F + 4), W(55, -F), W(86, -F * .45), [C.x, C.z]],
  };
  const laneList = Object.values(lanes);
  const inField = (x, z, m = 0) => Math.abs(x) < Math.min(EDGE, FIELD) - m && Math.abs(z) < Math.min(EDGE, FIELD) - m;
  const nearPost = (x, z, m) => map.posts.some(p => Math.hypot(p.x - x, p.z - z) < RING + m);
  const laneClear = (x, z, rad) => laneList.every(L => polyDist2(L, x, z) > (LANE_W + rad) ** 2);
  const shapedRocks = map.terrain === 'canyon' || map.terrain === 'crater' ? map.rocks.slice(0, map.rocks.length - (TERRAIN[map.terrain]?.rocks || 0)) : [];
  const freeSpot = (x, z, rad) => inField(x, z, rad) && !nearPost(x, z, rad + 2.5) && laneClear(x, z, rad) && foot.every(f => Math.hypot(f.x - x, f.z - z) > f.r + rad + .6)
    && shapedRocks.every(o => Math.hypot(o.x - x, o.z - z) > o.r + rad + .5) && solids.every(o => solidGap(o, x, z) > rad * .7);
  const hy = (x, z) => heightAt(map, x, z);
  const solid = (o) => { solids.push(o); return o; };
  const cap = (kind, x1, z1, x2, z2, rad, h, extra = {}) => solid({ x: +x1.toFixed(2), z: +z1.toFixed(2), x2: +x2.toFixed(2), z2: +z2.toFixed(2), r: rad, h, kind, ...extra });
  const circ = (kind, x, z, rad, h, extra = {}) => solid({ x: +x.toFixed(2), z: +z.toFixed(2), r: rad, h, kind, ...extra });
  const rot = (a, lx, lz) => [Math.cos(a) * lx - Math.sin(a) * lz, Math.sin(a) * lx + Math.cos(a) * lz];
  // a line piece (sandbags, wire, wall, fence, trench parapet): cut where it would block a lane or a post ring, each kept run
  // becomes one capsule + one drawn piece; gapEvery opens a crossing every n metres (trench lines), keepLanes=false skips
  // the lane cut (only for pieces that are lanes' own edges)
  function line(k, x1, z1, x2, z2, rad, h, extra = {}, opt = {}) {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(L / 1.5)), keep = [];
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, ax = x1 + (x2 - x1) * t0, az = z1 + (z2 - z1) * t0, bx = x1 + (x2 - x1) * t1, bz = z1 + (z2 - z1) * t1, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      let ok = inField(mx, mz, rad) && !nearPost(mx, mz, rad + 2.5);
      if (ok && opt.lanes !== false) ok = laneList.every(Lp => polySeg2(Lp, ax, az, bx, bz) > (LANE_W + rad) ** 2);
      if (ok && rad > 0) ok = foot.every(f => segDist2(f.x, f.z, ax, az, bx, bz) > (f.r + rad) ** 2);
      if (ok && opt.gapEvery) { const s = (t0 + t1) / 2 * L; ok = (s % opt.gapEvery) > 3.2; }
      keep.push(ok);
    }
    const out = [];
    for (let i = 0; i < n;) {
      if (!keep[i]) { i++; continue; }
      let j = i; while (j + 1 < n && keep[j + 1]) j++;
      const t0 = i / n, t1 = (j + 1) / n, ax = x1 + (x2 - x1) * t0, az = z1 + (z2 - z1) * t0, bx = x1 + (x2 - x1) * t1, bz = z1 + (z2 - z1) * t1;
      if (Math.hypot(bx - ax, bz - az) >= (opt.min ?? 1.4)) { pieces.push({ k, x1: +ax.toFixed(2), z1: +az.toFixed(2), x2: +bx.toFixed(2), z2: +bz.toFixed(2), h, ...extra }); if (rad > 0) cap(k, ax, az, bx, bz, rad, h, extra.solid || {}); out.push([ax, az, bx, bz]); }
      i = j + 1;
    }
    return out;
  }
  // a point piece: placed only on a free spot; a = facing angle (radians in the x/z plane); returns the piece or null
  function point(k, x, z, a, rad, make, extra = {}) {
    if (!freeSpot(x, z, rad)) return null;
    foot.push({ x, z, r: rad });
    const p = { k, x: +x.toFixed(2), z: +z.toFixed(2), a: +a.toFixed(3), ...extra }; pieces.push(p); make?.(p); return p;
  }
  // try a point piece near (x, z), nudging outward a few times when the spot is taken
  function near(k, x, z, a, rad, make, extra) {
    for (let i = 0; i < 8; i++) { const ang = i * 2.4, d = i ? 2 + i * 1.6 : 0, p = point(k, x + Math.cos(ang) * d, z + Math.sin(ang) * d, a, rad, make, extra); if (p) return p; }
    return null;
  }
  const sink = T.sink;
  // ---- per-kind builders (footprint radius + solids)
  const K = {
    bunker: (x, z, a) => near('bunker', x, z, a, 4.4, p => { const [dx, dz] = rot(a, 1.4, 0); cap('bunker', x - dx, z - dz, x + dx, z + dz, 2.5, 2.7, { cover: true }); }),
    tower: (x, z, a) => near('tower', x, z, a, 3.2, p => circ('tower', p.x, p.z, 2.3, 22)),
    tank: (x, z, a, s = sink) => near('tank', x, z, a, 3.6, p => { p.sink = s; const [dx, dz] = rot(a, 1.5, 0); cap('tank', p.x - dx, p.z - dz, p.x + dx, p.z + dz, 1.75, 2.4 - s, { cover: true }); }),
    truck: (x, z, a, s = sink) => near('truck', x, z, a, 3.4, p => { p.sink = s; const [dx, dz] = rot(a, 1.9, 0); cap('truck', p.x - dx, p.z - dz, p.x + dx, p.z + dz, 1.2, 2.6 - s, { cover: true }); }),
    dropship: (x, z, a, s = sink) => near('dropship', x, z, a, 9.5, p => { p.sink = s; const [dx, dz] = rot(a, 6.5, 0); cap('dropship', p.x - dx, p.z - dz, p.x + dx, p.z + dz, 2.6, 4.6 - s, { cover: true });
      const [wx, wz] = rot(a, -1, 5.5); cap('dropship', p.x + wx * .35, p.z + wz * .35, p.x + wx, p.z + wz, .9, 1.6, { low: true, cover: true }); }),
    columns: (x, z, a, s = sink) => near('columns', x, z, a, 6.5, p => { p.sink = s; p.cols = []; for (let i = 0; i < 5; i++) { const [cx, cz] = rot(a, (i - 2) * 2.8, (i % 2) * 3.2 - 1.6); if (i === 3) continue; p.cols.push([+(p.x + cx).toFixed(2), +(p.z + cz).toFixed(2), +(3.4 + r() * 1.8 - s).toFixed(2)]); circ('columns', p.x + cx, p.z + cz, .75, 4 - s, { cover: true }); } }),
    tent: (x, z, a) => near('tent', x, z, a, 2.3, p => circ('tent', p.x, p.z, 1.7, 2.3)),
    crates: (x, z, a) => near('crates', x, z, a, 1.6, p => circ('crates', p.x, p.z, 1.25, 1.7, { cover: true })),
    traps: (x, z, a) => point('traps', x, z, a, 1.1, p => circ('traps', p.x, p.z, .85, 1.3, { low: true })),
    tree: (x, z, a) => point('tree', x, z, a, .8, p => { p.h = +(5.5 + r() * 3).toFixed(2); circ('tree', p.x, p.z, .35, p.h); }),
    mast: (x, z, a) => near('mast', x, z, a, 1, p => circ('mast', p.x, p.z, .5, 15)),
    watchtower: (x, z, a) => near('watchtower', x, z, a, 2.6, p => { for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) { const [dx, dz] = rot(a, lx, lz); circ('watchtower', p.x + dx, p.z + dz, .3, 8); } }),
    // a ruined building: walls round a w × d footprint with a doorway on each long side and broken stretches; solids =
    // one capsule per standing wall run (drawn from the same runs, so the walls you see are the walls you hit)
    ruin: (x, z, a, w = 9, d = 7, hMax = 4.2, kind = 'ruin') => near(kind, x, z, a, Math.hypot(w, d) / 2 + .4, p => {
      p.w = w; p.d = d; p.walls = [];
      const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
      for (let s = 0; s < 4; s++) {
        const [ax, az] = corners[s], [bx, bz] = corners[(s + 1) % 4], len = Math.hypot(bx - ax, bz - az), long = len >= Math.max(w, d) - .01;
        const door = long ? .35 + r() * .3 : (s === 1 ? .5 : -1), gap = long ? 2.2 : 1.8;   // doorways: both long sides + one end
        const cuts = [[0, 1]]; if (door > 0) { const c = door * len; cuts.splice(0, 1, [0, (c - gap / 2) / len], [(c + gap / 2) / len, 1]); }
        if (r() < .3) { const last = cuts.pop(), mid = last[0] + (last[1] - last[0]) * (.4 + r() * .3); cuts.push([last[0], mid - .12], [mid + .1, last[1]]); }   // a shell-blown breach
        for (const [t0, t1] of cuts) { if ((t1 - t0) * len < 1) continue;
          const [p0x, p0z] = rot(a, ax + (bx - ax) * t0, az + (bz - az) * t0), [p1x, p1z] = rot(a, ax + (bx - ax) * t1, az + (bz - az) * t1), h = +(hMax * (.55 + r() * .45) - sink * .5).toFixed(2);
          p.walls.push([+(p.x + p0x).toFixed(2), +(p.z + p0z).toFixed(2), +(p.x + p1x).toFixed(2), +(p.z + p1z).toFixed(2), h]);
          cap(kind, p.x + p0x, p.z + p0z, p.x + p1x, p.z + p1z, .42, h, { cover: true }); }
      }
    }),
    house: (x, z, a) => K.ruin(x, z, a, 10, 8, 6.2, 'house'),
    outpost: (x, z, a) => { const p = K.ruin(x, z, a, 8, 6, 3.6, 'outpost'); if (p) { const [dx, dz] = rot(a, 0, -6.5); K.watchtower(p.x + dx, p.z + dz, a); } return p; },
    // decor-only
    debris: (x, z, a, s = 1) => { if (inField(x, z) && !nearPost(x, z, 0)) pieces.push({ k: 'debris', x: +x.toFixed(2), z: +z.toFixed(2), a: +a.toFixed(3), s: +s.toFixed(2), n: 3 + Math.floor(r() * 4), sink }); },
    flag: (x, z, side) => pieces.push({ k: 'flag', x: +x.toFixed(2), z: +z.toFixed(2), side }),
  };
  const bags = (x1, z1, x2, z2, opt) => line('bags', x1, z1, x2, z2, .55, 1.05, { solid: { low: true, cover: true } }, opt);
  const wire = (x1, z1, x2, z2, opt) => line('wire', x1, z1, x2, z2, .45, .9, { solid: { low: true } }, opt);
  const wall = (x1, z1, x2, z2, h, opt) => line('wall', x1, z1, x2, z2, .42, h, { solid: { cover: true } }, opt);
  const fence = (x1, z1, x2, z2, opt) => line('fence', x1, z1, x2, z2, .2, 1.2, { solid: { low: true } }, opt);
  // an arc of sandbags (u/v lane frame centre, radius, from/to angle in the lane frame), cut by lanes like any line
  const arcBags = (cu, cv, rad, a0, a1, n = 6) => { for (let i = 0; i < n; i++) { const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n, [x1, z1] = W(cu + Math.cos(t0) * rad, cv + Math.sin(t0) * rad), [x2, z2] = W(cu + Math.cos(t1) * rad, cv + Math.sin(t1) * rad); bags(x1, z1, x2, z2); } };
  // trench: two sandbag parapets 3.2 m apart (low cover, gaps every gapEvery m to cross) + a dug floor strip (wet = flooded)
  const trench = (x1, z1, x2, z2, wet = false, gapEvery = 14) => { const L = Math.hypot(x2 - x1, z2 - z1) || 1, ox = -(z2 - z1) / L * 1.6, oz = (x2 - x1) / L * 1.6;
    pieces.push({ k: 'trench', x1: +x1.toFixed(2), z1: +z1.toFixed(2), x2: +x2.toFixed(2), z2: +z2.toFixed(2), wet });
    for (const s of [-1, 1]) line('bags', x1 + ox * s, z1 + oz * s, x2 + ox * s, z2 + oz * s, .55, 1.05, { solid: { low: true, cover: true }, parapet: true }, { gapEvery }); };
  const dents = [];
  const crater = (x, z, rad, d) => { if (!inField(x, z, rad) || nearPost(x, z, rad + 1)) return false; dents.push({ x: +x.toFixed(2), z: +z.toFixed(2), r: rad, d }); pieces.push({ k: 'crater', x: +x.toFixed(2), z: +z.toFixed(2), r: rad }); return true; };

  // ---- 0. terrain bowls first (they change heights the props sit on)
  if (map.terrain === 'crater') dents.push({ x: +B.x.toFixed(2), z: +B.z.toFixed(2), r: 36, d: 3.2, rim: .22 });
  for (let i = 0, n = 0; n < T.craters && i < 80; i++) { const u = (r() - .5) * 180, v = (r() - .5) * 120, [x, z] = W(u, v), rad = 3.2 + r() * 3.4; if (dents.some(o => Math.hypot(o.x - x, o.z - z) < o.r + rad + 3) || !freeSpot(x, z, rad)) continue; if (crater(x, z, rad, .9 + rad * .14)) n++; }
  map.dents = dents;
  // ---- 1. post landmarks (lateral of each post, away from the style's small props) + radio masts at A and C
  const side = [-1, 1, 1];
  map.posts.forEach((p, i) => {
    const [pu, pv] = UV(p.x, p.z), off = (T.land[i] === 'tower' ? 15 : T.land[i] === 'dropship' ? 22 : 18) * side[i], [x, z] = W(pu + (i === 0 ? -3 : i === 2 ? 3 : 0), pv + off);
    const k = T.land[i], fa = AXIS.angle + (i === 2 ? Math.PI : 0);
    const lp = K[k]?.(x, z, k === 'dropship' ? fa + .5 : fa);
    if (lp) { lp.post = p.id; lp.landmark = true; }
    if (i !== 1) { const [mx, mz] = W(pu + (i === 0 ? -14 : 14), pv - 12 * side[i]); K.mast(mx, mz, 0); }
  });
  // ---- 2. staging zones behind A and C: tents, crate stacks, a truck, a flag, a sandbag front with a gap
  for (const [i, s] of [[0, -1], [2, 1]]) {
    const p = map.posts[i], [pu, pv] = UV(p.x, p.z), bu = pu + s * 19;
    const at = (du, dv) => W(bu + s * du, pv + dv), fa = AXIS.angle + (s < 0 ? 0 : Math.PI);
    K.tent(...at(4, -7), fa + Math.PI / 2); K.tent(...at(4, 7), fa + Math.PI / 2); K.tent(...at(9, 0), fa);
    K.crates(...at(-1, -11), 0); K.crates(...at(1, 11), 1); K.truck(...at(10, -10), fa + .3, 0);
    K.flag(...at(-2, 0), i === 0 ? 'A' : 'C');
    arcBags(bu - s * 4, pv, 14, s < 0 ? -.65 : Math.PI - .65, s < 0 ? .65 : Math.PI + .65, 6);
  }
  // ---- 3. front defences of A and C (toward B): sandbag arcs, a belt of wire, tank traps; lanes punch through
  for (const [i, s] of [[0, 1], [2, -1]]) {
    const p = map.posts[i], [pu, pv] = UV(p.x, p.z);
    arcBags(pu, pv, RING + 5, s > 0 ? -1.1 : Math.PI - 1.1, s > 0 ? 1.1 : Math.PI + 1.1, 8);
    const wu = pu + s * 27; for (let v = -36; v < 36; v += 6) { const [x1, z1] = W(wu + Math.sin(v) * 1.5, pv + v), [x2, z2] = W(wu + Math.sin(v + 6) * 1.5, pv + v + 6); wire(x1, z1, x2, z2); }
    for (let v = -30; v <= 30; v += 7.5) { const [x, z] = W(pu + s * 32 + (r() - .5) * 2, pv + v + (r() - .5) * 2); K.traps(x, z, r() * 3); }
  }
  // ---- 4. sightline breakers on the centre lane
  BRK.forEach(([u, v], i) => { const [x, z] = W(u, v), k = T.breaker[i]; K[k]?.(x, z, AXIS.angle + (i ? .35 : -.35)); for (let j = 0; j < 3; j++) K.debris(x + (r() - .5) * 14, z + (r() - .5) * 14, r() * 6); });
  // ---- 5. per-terrain lane dividers and set pieces
  const divU = [-70, -40, -12, 16, 44, 72];
  const D = T.divider, flank = F;
  if (D === 'outcrop') {   // Ridge: rock outcrops along the dividers, sandbagged pillboxes on the high ground
    for (const s of [-1, 1]) divU.forEach((u, j) => {
      let best = null; for (let k = 0; k < 6; k++) { const v = s * (17 + r() * 8), [x, z] = W(u + (r() - .5) * 10, v), h = hy(x, z); if (!best || h > best.h) best = { x, z, h }; }
      if ((j + (s > 0 ? 1 : 0)) % 2 === 0) { const pb = K.bunker(best.x, best.z, AXIS.angle + Math.PI / 2 * s); if (pb) pb.pill = true; }
      else for (let k = 0; k < 3; k++) { const rad = 1.8 + r() * 1.6, x = best.x + (r() - .5) * 6, z = best.z + (r() - .5) * 6; if (freeSpot(x, z, rad)) { foot.push({ x, z, r: rad }); circ('outcrop', x, z, rad, (3.2 + r() * 2.6), { rock: true }); } }
    });
    for (const u of [-30, 30]) { const [x1, z1] = W(u, -14), [x2, z2] = W(u + 4, 14); wall(x1, z1, x2, z2, 2.4); }
  } else if (D === 'buried') {   // Dunes: low buried walls and half-sunk wrecks between lanes
    for (const s of [-1, 1]) for (const u of divU) {
      const v = s * (18 + r() * 6), [x, z] = W(u, v), pick = r();
      if (pick < .35) { const [dx, dz] = rot(AXIS.angle + (r() - .5), 5, 0); wall(x - dx, z - dz, x + dx, z + dz, 1.4 + r() * .8); }
      else if (pick < .6) K.truck(x, z, r() * 6, 1.1); else if (pick < .8) K.tank(x, z, r() * 6, 1); else K.columns(x, z, AXIS.angle + r(), 1.2);
      K.debris(x + 4, z - 3, r() * 6, .8);
    }
  } else if (D === 'swamp') {   // Marsh: water pools on the dividers, boardwalks across them, dead trees, flooded trenches
    for (const s of [-1, 1]) for (const u of divU) {
      const v = s * (20 + r() * 4), [x, z] = W(u, v), rad = 6 + r() * 4;
      if (!nearPost(x, z, rad + 2)) pieces.push({ k: 'water', x: +x.toFixed(2), z: +z.toFixed(2), r: +rad.toFixed(2) });
      const [bx1, bz1] = W(u - rad * .9, v - s * 1), [bx2, bz2] = W(u + rad * .9, v + s * 1.5);
      line('boardwalk', bx1, bz1, bx2, bz2, 0, .35, {}, { lanes: false });
      for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = rad + 1 + r() * 3; K.tree(x + Math.cos(a) * d, z + Math.sin(a) * d, r() * 6); }
    }
    for (const u of [-32, 32]) { const [x1, z1] = W(u, -flank - 6), [x2, z2] = W(u + 3, flank + 6); trench(x1, z1, x2, z2, true, 13); }
    for (let k = 0; k < 10; k++) { const [x, z] = W((r() - .5) * 200, (r() < .5 ? -1 : 1) * (48 + r() * 20)); K.tree(x, z, r() * 6); }
  } else if (D === 'catwalks') {   // Canyon: catwalks/rope bridges overhead across the wall gaps, a cave flank behind each wall
    const walls = map.rocks.filter(o => !o.kind), bySide = s => walls.filter(o => Math.sign(UV(o.x, o.z)[1]) === s).sort((a, b) => UV(a.x, a.z)[0] - UV(b.x, b.z)[0]);
    for (const s of [-1, 1]) {
      const ws = bySide(s);
      for (let i = 1; i < ws.length; i++) { const a = ws[i - 1], b = ws[i], gap = Math.hypot(b.x - a.x, b.z - a.z) - a.r - b.r; if (gap > 4 && gap < 22) pieces.push({ k: 'catwalk', x1: a.x, z1: a.z, x2: b.x, z2: b.z, y1: +(hy(a.x, a.z) + a.h * .8).toFixed(2), y2: +(hy(b.x, b.z) + b.h * .8).toFixed(2), rope: gap > 11 }); }
      // the cave: an overhead rock slab on pillars over the flank lane, its sides lined with rock (natural cover)
      for (const u of [-34, -8, 22]) { const [x, z] = W(u, s * flank); pieces.push({ k: 'slab', x: +x.toFixed(2), z: +z.toFixed(2), a: +AXIS.angle.toFixed(3), L: 20, w: 9, y: +(hy(x, z) + 4.6).toFixed(2) });
        for (const dv of [-5.6, 5.6]) for (const du of [-8, 0, 8]) { const [rx, rz] = W(u + du, s * flank + dv), rad = 1.5 + r() * .6; if (freeSpot(rx, rz, rad)) { foot.push({ x: rx, z: rz, r: rad }); circ('cave', rx, rz, rad, 5.2, { rock: true }); } } }
    }
    for (const u of [-66, 66]) { const [x, z] = W(u, 22 * Math.sign(u)); K.truck(x, z, r() * 6); }
  } else if (D === 'rim') {   // Crater: fortifications on the rim round B (bunkers between the rim rocks, sandbags, wire + traps outside)
    for (let k = 0; k < 4; k++) { const a = (k + .3) / 4 * Math.PI * 2, x = B.x + Math.cos(a) * 40, z = B.z + Math.sin(a) * 40; K.bunker(x, z, a + Math.PI / 2); }
    for (let k = 0; k < 16; k++) { const a0 = k / 16 * Math.PI * 2, a1 = (k + .8) / 16 * Math.PI * 2; bags(B.x + Math.cos(a0) * 23, B.z + Math.sin(a0) * 23, B.x + Math.cos(a1) * 23, B.z + Math.sin(a1) * 23); }
    for (let k = 0; k < 24; k++) { const a0 = k / 24 * Math.PI * 2, a1 = (k + .7) / 24 * Math.PI * 2; wire(B.x + Math.cos(a0) * 48, B.z + Math.sin(a0) * 48, B.x + Math.cos(a1) * 48, B.z + Math.sin(a1) * 48); }
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + .13; K.traps(B.x + Math.cos(a) * 52, B.z + Math.sin(a) * 52, a); }
    for (const s of [-1, 1]) for (const u of [-62, 62]) { const [x, z] = W(u, s * 20); K.ruin(x, z, AXIS.angle + r(), 7, 6, 3.2); }
  } else if (D === 'trenches') {   // Flats: a zig-zag trench network across the field, wire in front, craters everywhere
    for (const u0 of [-60, -26, 26, 60]) {
      let prev = W(u0, -58);
      for (let v = -46; v <= 58; v += 12) { const cur = W(u0 + ((v / 12) % 2 ? 3.5 : -3.5), v); trench(prev[0], prev[1], cur[0], cur[1], false, 22); prev = cur; }
      const s = u0 < 0 ? 1 : -1; for (let v = -50; v < 50; v += 8) { const [x1, z1] = W(u0 + s * 8, v), [x2, z2] = W(u0 + s * 8, v + 8); wire(x1, z1, x2, z2); }
    }
    for (const u of [-43, 43]) { const [x1, z1] = W(u, -3), [x2, z2] = W(u, 26); trench(x1, z1, x2, z2, false, 30); }   // communication trench
    for (let k = 0; k < 8; k++) { const [x, z] = W((r() - .5) * 170, (r() - .5) * 90); K.debris(x, z, r() * 6, 1.2); }
  }
  // ---- 6. cover along every lane (Battlefront II: something to move between every ~18 m), alternating sides, themed
  const laneCover = { ridge: ['rock', 'nest', 'crates', 'wallbit'], dunes: ['wallbit', 'columns1', 'nest', 'crates'], marsh: ['tree', 'nest', 'crates', 'wallbit'],
    canyon: ['rock', 'crates', 'nest', 'traps'], crater: ['nest', 'traps', 'crates', 'wallbit'], flats: ['nest', 'crates', 'wallbit', 'traps'] }[map.terrain];
  for (const L of laneList) {
    let carry = 9, n = 0;
    for (let i = 1; i < L.length; i++) {
      const [x0, z0] = L[i - 1], [x1, z1] = L[i], len = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / len, tz = (z1 - z0) / len;
      for (let d = carry; d < len; d += 18) {
        const sd = n++ % 2 ? 1 : -1, off = LANE_W + 2.4 + r() * 2.5, x = x0 + tx * d - tz * off * sd, z = z0 + tz * d + tx * off * sd, a = Math.atan2(tz, tx), kind = laneCover[n % laneCover.length];
        if (kind === 'rock') { const rad = 1.4 + r() * 1.1; if (freeSpot(x, z, rad)) { foot.push({ x, z, r: rad }); circ('outcrop', x, z, rad, 2 + r() * 1.8, { rock: true }); } }
        else if (kind === 'nest') { if (freeSpot(x, z, 2.2)) { const [ax, az] = rot(a + Math.PI / 2 * sd, -1.6, -1.2), [bx, bz] = rot(a + Math.PI / 2 * sd, 1.6, -1.2); bags(x + ax, z + az, x + bx, z + bz); K.debris(x, z, r() * 6, .5); } }
        else if (kind === 'wallbit') { if (freeSpot(x, z, 2.4)) { const [dx, dz] = rot(a, 2.2, 0); wall(x - dx, z - dz, x + dx, z + dz, 1.6 + r() * 1.4 - sink * .5); } }
        else if (kind === 'columns1') { if (freeSpot(x, z, 1.2)) { foot.push({ x, z, r: 1 }); pieces.push({ k: 'columns', x: +x.toFixed(2), z: +z.toFixed(2), a: +a.toFixed(3), sink, cols: [[+x.toFixed(2), +z.toFixed(2), +(2.6 + r() * 1.5).toFixed(2)]] }); circ('columns', x, z, .75, 3.5 - sink, { cover: true }); } }
        else K[kind]?.(x, z, a + r());
      }
      carry = Math.max(0, 18 - ((len - carry) % 18));
    }
  }
  // ---- 7. scattered wrecks / fences / debris everywhere (all terrains)
  for (let k = 0, placed = 0; placed < 3 && k < 30; k++) { const [x, z] = W((r() - .5) * 160, (r() < .5 ? -1 : 1) * (8 + r() * 50)); if (K[r() < .5 ? 'truck' : 'tank'](x, z, r() * 6)) placed++; }
  for (let k = 0; k < 4; k++) { const [x, z] = W((r() - .5) * 170, (r() - .5) * 130), a = r() * 3.14, [dx, dz] = rot(a, 5 + r() * 4, 0); fence(x - dx, z - dz, x + dx, z + dz); }
  for (let k = 0; k < 14; k++) { const [x, z] = W((r() - .5) * 190, (r() - .5) * 140); K.debris(x, z, r() * 6, .7 + r() * .6); }
  // ---- 8. battle smoke: plumes on the horizon and from a few wrecks (drawn as billboards; no collision)
  const smoke = [];
  for (let k = 0; k < T.smoke; k++) { const a = k / T.smoke * Math.PI * 2 + r() * .6, d = 150 + r() * 40; smoke.push({ x: +(Math.cos(a) * d).toFixed(1), z: +(Math.sin(a) * d).toFixed(1), s: +(10 + r() * 10).toFixed(1), h: +(45 + r() * 35).toFixed(1), dark: r() < .6 }); }
  for (const p of pieces) if ((p.k === 'tank' || p.k === 'dropship' || p.k === 'truck') && smoke.length < T.smoke + 4) smoke.push({ x: p.x, z: p.z, s: p.k === 'dropship' ? 4 : 2.5, h: p.k === 'dropship' ? 22 : 14, dark: true, near: true });
  // natural rocks: keep the terrain's walls/rim, thin the random ones, drop any that block a lane or sit in a placed prop
  const natural = map.rocks.filter(o => !o.kind), nWall = shapedRocks.length, want = Math.round((natural.length - nWall) * T.rockK);
  const keptRocks = natural.filter((o, i) => i < nWall || i - nWall < want).filter(o => (shapedRocks.includes(o) || laneClear(o.x, o.z, o.r * .9)) && foot.every(f => Math.hypot(f.x - o.x, f.z - o.z) > f.r + o.r * .6) && solids.every(s => solidGap(s, o.x, o.z) > o.r * .6));
  map.rocks = [...keptRocks, ...solids];
  map.dress = { v: DRESS_V, pieces, lanes, smoke, haze: T.haze, stats: { pieces: pieces.length, solids: solids.length, rocks: keptRocks.length, dents: dents.length } };
  return map;
}
// crater height offset at (x, z) for conquest-core heightAt: a smooth bowl with a raised lip
export function dentAt(dents, x, z) {
  let h = 0;
  for (const o of dents) {
    const dx = x - o.x, dz = z - o.z, R = o.r * 1.45; if (dx > R || dx < -R || dz > R || dz < -R) continue;
    const q2 = (dx * dx + dz * dz) / (o.r * o.r); if (q2 > 2.1) continue;
    const q = Math.sqrt(q2); if (q < 1) h -= o.d * (1 - q2) * (1 - q2);
    h += o.d * (o.rim ?? .32) * Math.exp(-(((q - 1) / .22) ** 2));
  }
  return h;
}
