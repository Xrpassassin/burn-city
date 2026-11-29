// Market Street boulevard + the quarter ring road (Nov 28, 2026; Derrik: "run Market Street as a proper boulevard into the
// Circle of Memes hub, then a ring road around the quarter connecting Kings Row, Grinder Yards and Degen Strip").
// Pure (no three.js, no DOM): corridor planning, clearance against the City's landmarks, the streets + junctions the traffic graph
// needs, and the minimap paths. client/js/market-boulevard.mjs renders it; client/js/traffic.mjs drives on it.
// Rule (Derrik, Nov 27, 2026): keep everything that exists. Nothing here moves a building; a corridor that is not clear is skipped.
// Conventions: x/z ground plane. Right of a heading (hx,hz) is (-hz,hx). Traffic drives on the RIGHT.

export const BLVD = {
  MEDIAN: 1.6,       // half width of the planted median (trees + double-arm lamps stand on it)
  CURB: .28,         // curb band between the median / sidewalk and the asphalt
  CARR: 5,           // asphalt width of ONE carriageway (two 2.5 m lanes, same as two City lanes)
  WALK: 2.64,        // sidewalk outside each carriageway
  PAD_B0: 10,        // junction pad radius where the link road widens into the boulevard
  PAD_Q: 12,         // junction pad radius where the boulevard meets the quarter ring
  TREE_STEP: 12, LAMP_STEP: 24,
};
export const CW = BLVD.MEDIAN + BLVD.CURB + BLVD.CARR / 2;          // carriageway centre from the boulevard centreline (4.38 m)
export const HALF = CW + BLVD.CARR / 2 + BLVD.CURB + BLVD.WALK;      // boulevard half width incl. sidewalks (9.8 m)
export const LANES_BLVD = [CW + 1.25, CW - 1.25];                    // right-hand lane offsets, outer (right) lane first
export const LANES_MARKET = [3.75, 1.25];                            // inner Market Street (the quarter's avenue is 12 m wide)
export const RING_OFF = 5.5;                                         // quarter ring centreline = quarter radius + 5.5 (asphalt 153-158 for R 150)
export const ROAD_HW = 4.8;                                          // a City street incl. sidewalks

const segD = (x, z, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l)); return Math.hypot(a.x + u * dx - x, a.z + u * dz - z); };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const streetDist = (s, x, z) => s.type === 'ring' ? Math.abs(Math.hypot(x - s.c.x, z - s.c.z) - s.r) : segD(x, z, s.a, s.b);

/** the quarter ring road: a circle around the quarter just outside its disc (R + 5.5) */
export const quarterRing = (cen, R) => ({ type: 'ring', c: { x: cen.x, z: cen.z }, r: R + RING_OFF, kind: 'quarter' });
/** where the quarter ring crosses Market Street (on the axis from the quarter centre toward downtown) */
export const ringJunction = (cen, R, mkt) => ({ x: cen.x + Math.cos(mkt) * (R + RING_OFF), z: cen.z + Math.sin(mkt) * (R + RING_OFF) });

/**
 * Sweep each district's OUTER ring for a link road toward E (radial stem off the ring, then at most one bend), the same rule
 * Market Street used since #715. ok(x, z, pad) -> null | [reason, x, z]. inDir (optional unit vector): the link must reach E
 * heading roughly along it (no hairpin onto the boulevard). Returns { best, why }.
 */
export function planLink({ base, junctions, E, ok, inDir = null, maxLen = 300, stems = [0, 24, 40, 60] }) {
  let best = null; const why = [];
  const clearSeg = (A, B, from, skipSi) => { const dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz); for (let m = from; m <= l; m += 2) { const x = A.x + dx / l * m, z = A.z + dz / l * m;
    const b = ok(x, z, 5.2); if (b) return b; if (base.some((o, oi) => oi !== skipSi && streetDist(o, x, z) < 10.2)) return ['street', Math.round(x), Math.round(z)]; } return null; };
  base.forEach((s, si) => {
    if (s.type !== 'ring' || s.kind) return;
    if (base.some(o => o.type === 'ring' && o !== s && !o.kind && Math.hypot(o.c.x - s.c.x, o.c.z - s.c.z) < 1 && o.r > s.r)) return;   // only a district's OUTER ring
    const th0 = Math.atan2(E.z - s.c.z, E.x - s.c.x);
    for (let k = 0; k <= 30; k++) {
      const th = th0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .07, ux = Math.cos(th), uz = Math.sin(th), P = { x: s.c.x + ux * s.r, z: s.c.z + uz * s.r };
      if (junctions.some(J => J.s.includes(si) && Math.abs(wrapA(Math.atan2(J.z - s.c.z, J.x - s.c.x) - th)) * s.r < 24)) { why.push([si, 'junction too close']); continue; }
      for (const w of stems) {
        const W = w ? { x: P.x + ux * w, z: P.z + uz * w } : null, A = W || P, lenB = Math.hypot(E.x - A.x, E.z - A.z), len = w + lenB; if (lenB < 12 || len > maxLen) continue;
        const bx = (E.x - A.x) / lenB, bz = (E.z - A.z) / lenB;
        if (W) { if (bx * ux + bz * uz < .35) continue; } else if (bx * ux + bz * uz < .97) continue;   // a single straight stem leaves the ring square-on; no hairpin at a bend
        if (inDir && bx * inDir.x + bz * inDir.z < .2) continue;                                     // meets the boulevard at <= 78 degrees (the junction pad takes the turn)
        const b1 = W ? clearSeg(P, W, 6, si) : null, b2 = b1 ? null : clearSeg(A, E, W ? 0 : 6, W ? -1 : si);
        if (b1 || b2) { why.push([si, ...(b1 || b2)]); continue; }
        const score = len + (inDir ? 60 * (1 - (bx * inDir.x + bz * inDir.z)) : 0);   // with a boulevard ahead: prefer a link that already points along it
        if (!best || score < best.score) best = { si, P, W, ux, uz, len, th, score, end: { x: E.x, z: E.z } };
      }
    }
  });
  return { best, why };
}

/**
 * Plan the boulevard: a straight divided road on the Market Street axis from the quarter ring junction Jq back toward downtown
 * to B0, then a City-width link road from the nearest clear district ring to B0. Candidates: B0 at d metres from Jq (longest
 * clear boulevard wins; ties -> shorter link). blvdOk(x, z, pad) checks the wide corridor (buildings, landmarks, streets).
 */
export function planBoulevard({ base, junctions, cen, R, mkt, ok, blvdOk, lengths = [150, 130, 115, 100, 85, 70, 55] }) {
  const Jq = ringJunction(cen, R, mkt), ux = Math.cos(mkt), uz = Math.sin(mkt);   // unit vector from the quarter toward downtown (mkt points at the City)
  const tried = [];
  for (const d of lengths) {
    const B0 = { x: Jq.x + ux * d, z: Jq.z + uz * d };
    let blk = null; for (let m = BLVD.PAD_Q; m <= d + BLVD.PAD_B0 * .5 && !blk; m += 2) { const x = Jq.x + ux * m, z = Jq.z + uz * m; blk = blvdOk(x, z, HALF + .4, m); if (!blk && base.some(o => !o.kind && streetDist(o, x, z) < HALF + ROAD_HW + .5)) blk = ['street', Math.round(x), Math.round(z)]; }
    if (blk) { tried.push({ d, blk }); continue; }
    const L = planLink({ base, junctions, E: B0, ok, inDir: { x: -ux, z: -uz }, maxLen: 240 });
    if (!L.best) { tried.push({ d, blk: 'no link', why: L.why.slice(0, 4) }); continue; }
    return { ok: true, Jq, B0, d, dir: { x: -ux, z: -uz }, link: L.best, tried };
  }
  return { ok: false, Jq, tried };
}

/**
 * Streets + junctions for the traffic graph (appended to the City's). Order: link stem/bend (kind 'link'), boulevard (kind
 * 'market', two lanes each way), inner Market Street (Jq -> turnaround), quarter ring.
 * Junctions carry a pad radius as their stop distance (`stop`), signal false (yield: side streets give way to the main road).
 */
export function graphFor(plan, { base, ring, turn, i0 }) {
  const L = plan.link, add = [], J = [];
  if (L.W) { add.push({ type: 'line', a: L.P, b: L.W, kind: 'link' }, { type: 'line', a: L.W, b: plan.B0, kind: 'link' }); J.push({ x: L.P.x, z: L.P.z, s: [L.si, i0], signal: false }, { x: L.W.x, z: L.W.z, s: [i0, i0 + 1], signal: false }); }
  else { add.push({ type: 'line', a: L.P, b: plan.B0, kind: 'link' }); J.push({ x: L.P.x, z: L.P.z, s: [L.si, i0], signal: false }); }
  const iLink = i0 + add.length - 1, iB = i0 + add.length;
  add.push({ type: 'line', a: plan.B0, b: plan.Jq, kind: 'market', lanes: LANES_BLVD, blvd: 1 });   // two lanes each way (lane changes in traffic-core)
  add.push({ type: 'line', a: plan.Jq, b: turn, kind: 'market', lanes: LANES_MARKET });                 // the quarter's 12 m avenue: two lanes each way
  add.push({ ...ring });
  J.push({ x: plan.B0.x, z: plan.B0.z, s: [iB, iLink], signal: false, stop: BLVD.PAD_B0 });
  J.push({ x: plan.Jq.x, z: plan.Jq.z, s: [iB, iB + 2, iB + 1], signal: false, stop: BLVD.PAD_Q + 2.8 });   // zebra + stop bar just outside the pad
  return { streets: add, junctions: J, idx: { link: iLink, blvd: iB, inner: iB + 1, ring: iB + 2 } };
}

/**
 * Clearance of a road (polyline or ring, half width hw incl. sidewalks) against the City's fixed landmarks and districts.
 * marks: { discs:[{id,x,z,r}], bands:[{id,a0,a1,r0,r1}], zmin, turbines:[{x,z}], districts:[{id,x,z,r}] }. Returns the hits.
 */
export function roadHits(pts, hw, marks, { closed = false, step = 2 } = {}) {
  const hits = new Map(), hit = (id, d) => { if (!hits.has(id) || hits.get(id) > d) hits.set(id, +d.toFixed(2)); };
  const n = pts.length, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const A = pts[i], B = pts[(i + 1) % n], l = Math.hypot(B.x - A.x, B.z - A.z), k = Math.max(1, Math.ceil(l / step));
    for (let j = 0; j <= k; j++) {
      const x = A.x + (B.x - A.x) * j / k, z = A.z + (B.z - A.z) * j / k, r = Math.hypot(x, z), a = ((Math.atan2(z, x) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      for (const d of marks.discs || []) { const g = Math.hypot(x - d.x, z - d.z) - d.r - hw; if (g < 0) hit(d.id, g); }
      for (const b of marks.bands || []) if (a > b.a0 && a < b.a1 && r + hw > b.r0 && r - hw < b.r1) hit(b.id, -1);
      if (marks.zmin != null && z - hw < marks.zmin) hit('airport', z - hw - marks.zmin);
      for (const t of marks.turbines || []) { const g = Math.hypot(x - t.x, z - t.z) - hw - (t.r || 2); if (g < 0) hit('turbine', g); }
      for (const d of marks.districts || []) { const g = Math.hypot(x - d.x, z - d.z) - d.r - hw; if (g < 0) hit('district:' + d.id, g); }
    }
  }
  return [...hits].map(([id, d]) => ({ id, d }));
}
/** ring as a closed polyline */
export const ringPts = (ring, n = 160) => [...Array(n)].map((_, i) => ({ x: ring.c.x + Math.cos(i / n * 2 * Math.PI) * ring.r, z: ring.c.z + Math.sin(i / n * 2 * Math.PI) * ring.r }));

/** evenly spaced stations along a segment (both ends excluded by `inset`) */
export function stations(A, B, step, inset = 0) { const l = Math.hypot(B.x - A.x, B.z - A.z), ux = (B.x - A.x) / l, uz = (B.z - A.z) / l, out = []; const n = Math.floor((l - 2 * inset) / step); const s0 = (l - n * step) / 2; for (let i = 0; i <= n; i++) { const m = s0 + i * step; out.push({ x: A.x + ux * m, z: A.z + uz * m, m }); } return { pts: out, ux, uz, l }; }

/** minimap polylines: [{ pts, w (metres), kind }] */
export function minimapPaths(plan, ring) {
  const L = plan.link, link = L.W ? [L.P, L.W, plan.B0] : [L.P, plan.B0];
  return [{ kind: 'link', w: 9.6, pts: link }, { kind: 'blvd', w: 2 * HALF, pts: [plan.B0, plan.Jq] }, { kind: 'ring', w: 9.6, ring }];
}
