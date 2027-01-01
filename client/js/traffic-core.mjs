// Burn City traffic realism, pure core (no three.js; node-testable): lane graph on the City street network,
// signal plans with a protected left arrow, IDM car-following, gap acceptance at junctions, time-of-day demand,
// pedestrian crosswalk rules and shop hours. client/js/traffic.mjs renders it; ?traffic=classic turns it all off.
// Conventions: x/z ground plane, y up. Right of a heading (hx,hz) is (-hz,hx). Traffic drives on the RIGHT.

export const LANE = 1.25;          // lane centre from the street centreline (asphalt is ±2.5)
export const STOP = 5.6;           // stop line / lane start, metres from the junction centre (painted bars sit at 4.95–5.4)
export const MPH = .44704;
export const LIMIT = { ring: 25 * MPH, line: 35 * MPH, link: 30 * MPH, market: 25 * MPH, quarter: 25 * MPH };
// signal plan per junction, two groups (group 0 = the first street, the ring; group 1 = the avenue):
// protected left arrow -> green (permissive left) -> yellow -> all red, then the other group.
export const SIG = { LEFT: 5, GREEN: 12, YELLOW: 3, ALLRED: 1.5, WALK: 8 };
export const CYCLE = 2 * (SIG.LEFT + SIG.GREEN + SIG.YELLOW + SIG.ALLRED);

// vehicle types: len/w metres, v = top-speed factor, a = accel m/s², w8 = share of the fleet, lights = [y front, y rear]
export const VEHICLES = [
  { id: 'sedan', len: 4.3, w: 1.8, v: 1, a: 1.5, w8: 30, ly: .66 },
  { id: 'hatch', len: 3.7, w: 1.72, v: 1, a: 1.6, w8: 17, ly: .66 },
  { id: 'suv', len: 4.6, w: 1.9, v: .97, a: 1.3, w8: 20, ly: .86 },
  { id: 'pickup', len: 5.2, w: 1.95, v: .96, a: 1.25, w8: 10, ly: .86 },
  { id: 'van', len: 5.0, w: 1.95, v: .9, a: 1.1, w8: 8, ly: .8 },
  { id: 'taxi', len: 4.3, w: 1.8, v: 1.03, a: 1.5, w8: 8, ly: .66 },
  { id: 'truck', len: 6.8, w: 2.3, v: .82, a: .85, w8: 4, ly: 1.0 },
  { id: 'bus', len: 9.0, w: 2.45, v: .78, a: .8, w8: 3, ly: 1.0 },
];
export const PAINT = { car: [0xc8ccd4, 0x1c1f26, 0xe8e8ea, 0x8a1020, 0x16325e, 0x2b3a2e, 0xb8860b, 0x5a5f68, 0x7a1e5a, 0x0f4a5a, 0x9aa3ad, 0x3a2418],
  taxi: [0xf2c018], truck: [0xeeeeea, 0xd8dade, 0xb0201a], bus: [0xd8541a, 0x1f5fae] };

// ---------------------------------------------------------------- small math
export const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; }; }
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const gauss = (x, m, s) => Math.exp(-((x - m) * (x - m)) / (2 * s * s));

// ---------------------------------------------------------------- time of day
/** City hour 0..24: Phoenix wall clock when "Real Phoenix day/night" drives the sky, else read back from the tod slider. */
export function cityHour({ day = 1, realtime = false, now = Date.now(), override = null } = {}) {
  if (override != null && isFinite(override)) return ((+override % 24) + 24) % 24;
  if (realtime) { const d = new Date(now - 7 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60; }
  if (day >= .985) return 12.5; if (day <= .015) return 23;
  const sun = Math.max(-1, Math.min(1, day * .75 - .15)); return 12.5 - Math.acos(sun) * 24 / (2 * Math.PI);   // the morning side of the curve
}
/** Share of the fleet on the road at this hour: overnight floor, morning + evening rush, lunch bump, evening out. */
export function demand(h) {
  const v = .16 + .62 * gauss(h, 8, 1.2) + .72 * gauss(h, 17.5, 1.5) + .34 * gauss(h, 12.5, 2.2) + .26 * gauss(h, 20.5, 1.8) + .26 * gauss(h, 24.5, 1.6) * 0;
  return Math.max(.16, Math.min(1, v + .18 * gauss(h, 10, 3) + .18 * gauss(h, 15, 3)));
}
export const rushHour = h => (h >= 7 && h < 9.5) || (h >= 16 && h < 19);
/** Downtown weight for spawning: the hub and inner districts carry more traffic. */
export const downtown = r => 1 / (1 + (r / 210) * (r / 210));
// shop hours (Phoenix clock). mart never closes.
export const HOURS = { mart: [0, 24], smoke: [8, 24], disp: [8, 22], coffee: [6, 16], arcade: [11, 24], pizza: [11, 23], pharmacy: [8, 21] };
export function shopOpen(id, h) { const o = HOURS[id]; if (!o) return true; const [a, b] = o; return b - a >= 24 || (a <= b ? h >= a && h < b : h >= a || h < b); }

// ---------------------------------------------------------------- signals
/** state for one approach group: thru 'g'|'y'|'r'; left 'g' (protected arrow) | 'p' (permissive, yield) | 'y' | 'r';
 * walk = pedestrians may START crossing this group's street (its traffic is held red); fdw = flashing don't walk. */
export function signalState(off, t, grp) {
  const k = (((t + off) % CYCLE) + CYCLE) % CYCLE, a = grp ? (k + CYCLE / 2) % CYCLE : k, b = (a + CYCLE / 2) % CYCLE;
  const { LEFT, GREEN, YELLOW, WALK } = SIG; let thru, left;
  if (a < LEFT) { thru = 'r'; left = 'g'; } else if (a < LEFT + GREEN) { thru = 'g'; left = 'p'; } else if (a < LEFT + GREEN + YELLOW) { thru = 'y'; left = 'y'; } else { thru = 'r'; left = 'r'; }
  // the OTHER group's clock decides when people walk across this street: during its through green (not its arrow)
  const walk = b >= LEFT && b < LEFT + WALK, fdw = b >= LEFT + WALK && b < LEFT + GREEN;
  return { thru, left, walk, fdw };
}
/** classic 3-lamp colour for the signal heads ('g' 'y' 'r'), plus whether the left arrow is lit */
export function lampState(off, t, grp) { const s = signalState(off, t, grp); return { ball: s.thru, arrow: s.left === 'g' ? 'g' : s.left === 'y' && s.thru !== 'y' ? 'y' : null }; }

// ---------------------------------------------------------------- IDM
export function idm(v, v0, gap, dv, p) {
  const { a, b = 2.6, T = 1.25, s0 = 2.0 } = p; const ss = s0 + Math.max(0, v * T + v * dv / (2 * Math.sqrt(a * b)));
  const free = 1 - Math.pow(Math.max(0, v) / Math.max(.1, v0), 4), inter = gap > .05 ? (ss / gap) * (ss / gap) : 1e3;
  return Math.max(-9, a * (free - (gap < 1e8 ? inter : 0)));
}
export const curveSpeed = (R, aLat = 2.6) => Math.sqrt(Math.max(.5, R) * aLat);

// ---------------------------------------------------------------- street geometry
export const streetLen = s => s.type === 'ring' ? 2 * Math.PI * s.r : Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z);
export function streetAt(s, m) {   // point + unit tangent at metre m along the street (rings: m = arc from angle 0, ccw in angle)
  if (s.type === 'ring') { const a = m / s.r; return { x: s.c.x + Math.cos(a) * s.r, z: s.c.z + Math.sin(a) * s.r, tx: -Math.sin(a), tz: Math.cos(a) }; }
  const L = streetLen(s), tx = (s.b.x - s.a.x) / L, tz = (s.b.z - s.a.z) / L; return { x: s.a.x + tx * m, z: s.a.z + tz * m, tx, tz };
}
export function mOn(s, x, z) { if (s.type === 'ring') { const a = Math.atan2(z - s.c.z, x - s.c.x); return ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * s.r; } const L = streetLen(s), vx = s.b.x - s.a.x, vz = s.b.z - s.a.z; return ((x - s.a.x) * vx + (z - s.a.z) * vz) / L; }
export function distToStreet(s, x, z) { if (s.type === 'ring') return Math.abs(Math.hypot(x - s.c.x, z - s.c.z) - s.r); const vx = s.b.x - s.a.x, vz = s.b.z - s.a.z, L2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((x - s.a.x) * vx + (z - s.a.z) * vz) / L2)); return Math.hypot(s.a.x + vx * t - x, s.a.z + vz * t - z); }
/** junctions = street crossings (same rule as citylife.js `intersections`, so signal poles and lanes agree) */
export function findJunctions(st) {
  const raw = [], add = (x, z, a, b) => raw.push({ x, z, s: [a, b] });
  for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
    const A = st[i], B = st[j];
    if (A.type === 'line' && B.type === 'line') {
      const r = { x: A.b.x - A.a.x, z: A.b.z - A.a.z }, s = { x: B.b.x - B.a.x, z: B.b.z - B.a.z }, den = r.x * s.z - r.z * s.x; if (Math.abs(den) < 1e-6) continue;
      const qx = B.a.x - A.a.x, qz = B.a.z - A.a.z, t = (qx * s.z - qz * s.x) / den, u = (qx * r.z - qz * r.x) / den;
      if (t > -.01 && t < 1.01 && u > -.01 && u < 1.01) add(A.a.x + r.x * t, A.a.z + r.z * t, i, j);
    } else if (A.type === 'ring' && B.type === 'ring') {
      const dx = B.c.x - A.c.x, dz = B.c.z - A.c.z, d = Math.hypot(dx, dz); if (d < 1 || d > A.r + B.r || d < Math.abs(A.r - B.r)) continue;
      const a = (A.r * A.r - B.r * B.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, A.r * A.r - a * a)), mx = A.c.x + dx * a / d, mz = A.c.z + dz * a / d;
      add(mx + h * dz / d, mz - h * dx / d, i, j); add(mx - h * dz / d, mz + h * dx / d, i, j);
    } else {
      const ri = A.type === 'ring' ? i : j, li = A.type === 'ring' ? j : i, R = st[ri], Ln = st[li], dx = Ln.b.x - Ln.a.x, dz = Ln.b.z - Ln.a.z, fx = Ln.a.x - R.c.x, fz = Ln.a.z - R.c.z;
      const a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - R.r * R.r, disc = b * b - 4 * a * c; if (disc < 0) continue;
      for (const sg of [-1, 1]) { const t = (-b + sg * Math.sqrt(disc)) / (2 * a); if (t > -.01 && t < 1.01) add(Ln.a.x + dx * t, Ln.a.z + dz * t, i, j); }
    }
  }
  const out = [];
  for (const p of raw) { const q = out.find(o => Math.hypot(o.x - p.x, o.z - p.z) < 8); if (q) { for (const s of p.s) if (!q.s.includes(s)) q.s.push(s); } else out.push({ x: p.x, z: p.z, s: [...p.s] }); }
  return out;
}

// ---------------------------------------------------------------- lane graph
function polyLen(xs, zs) { const cum = new Float32Array(xs.length); for (let i = 1; i < xs.length; i++) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]); return cum; }
function mkLane(G, o, pts) {
  const xs = new Float32Array(pts.map(p => p[0])), zs = new Float32Array(pts.map(p => p[1])), cum = polyLen(xs, zs);
  const lane = { id: G.lanes.length, xs, zs, cum, L: cum[cum.length - 1], outs: [], cars: [], ghosts: [], wantIn: new Set(), occ: 0, ...o }; G.lanes.push(lane); return lane;
}
function minRadius(xs, zs) { let m = 1e9; for (let i = 1; i + 1 < xs.length; i++) { const ax = xs[i] - xs[i - 1], az = zs[i] - zs[i - 1], bx = xs[i + 1] - xs[i], bz = zs[i + 1] - zs[i], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); const ang = Math.abs(wrapA(Math.atan2(bz, bx) - Math.atan2(az, ax))); if (ang > 1e-3) m = Math.min(m, ((la + lb) / 2) / ang); } return m; }
export function lanePoint(l, s, out) { // position + heading on a lane at metre s (clamped), using a cursor hint in out.i
  s = Math.max(0, Math.min(l.L, s)); let i = Math.min(out.i | 0, l.cum.length - 2); if (i < 0) i = 0;
  while (i > 0 && l.cum[i] > s) i--; while (i < l.cum.length - 2 && l.cum[i + 1] < s) i++;
  const seg = (l.cum[i + 1] - l.cum[i]) || 1, f = (s - l.cum[i]) / seg, hx = (l.xs[i + 1] - l.xs[i]) / seg, hz = (l.zs[i + 1] - l.zs[i]) / seg;
  out.i = i; out.x = l.xs[i] + (l.xs[i + 1] - l.xs[i]) * f; out.z = l.zs[i] + (l.zs[i + 1] - l.zs[i]) * f; out.hx = hx; out.hz = hz; return out;
}
/**
 * Build directed lanes: road lanes between junctions (right-hand offset), turn connectors inside every junction (cubic
 * curves stop line -> stop line), U-turn bulbs at dead ends, closed loops for rings with no junction.
 * streets: [{type:'ring',c:{x,z},r} | {type:'line',a:{x,z},b:{x,z}, kind?:'link'|'market'}]; junctions: [{x,z,s:[streetIdx], off?, signal?}]
 */
export function buildGraph(streets, junctions, opt = {}) {
  const G = { lanes: [], juncs: [], streets, links: [] }; const step = opt.step || 3;
  junctions.forEach((J, k) => G.juncs.push({ id: k, x: J.x, z: J.z, s: J.s, off: J.off ?? hash(J.x, J.z) * 26, signal: J.signal !== false, stop: J.stop || STOP, grp: new Map(J.s.map((s, i) => [s, i === 0 ? 0 : 1])), ins: [], outs: [], conns: [], via: [], xw: [], ped: new Float32Array(8) }));
  const limitOf = s => s.limit || (s.kind && LIMIT[s.kind]) || (s.type === 'ring' ? LIMIT.ring : LIMIT.line);
  // a street too short to hold a stopped car between its two junctions (the 11 m and 15 m connectors next to the small inner
  // ring at (-47,113)) gets no lanes of its own: its two junctions are wired together by through connectors instead
  const shortOf = new Map();
  streets.forEach((s, si) => {
    if (s.type === 'ring') return; const len = streetLen(s), js = G.juncs.filter(J => J.s.includes(si));
    const ja = js.find(J => Math.hypot(J.x - s.a.x, J.z - s.a.z) < 8), jb = js.find(J => Math.hypot(J.x - s.b.x, J.z - s.b.z) < 8);
    if (ja && jb && ja !== jb && len - ja.stop - jb.stop < 6) { shortOf.set(si, { si, Ja: ja, Jb: jb }); G.links.push(shortOf.get(si)); }
  });
  // a junction whose only side street is such a short link has nobody to give the side phase to: it becomes a priority junction
  // (the ring keeps going, through traffic from the link gives way); traffic.mjs shows its heads green on the ring, flashing amber on the link
  for (const K of G.links) for (const J of [K.Ja, K.Jb]) if (J.s.every(si => shortOf.has(si) || streets[si].type === 'ring')) { J.signal = false; J.flash = 1; }
  streets.forEach((s, si) => {
    if (shortOf.has(si)) return;
    const len = streetLen(s), ring = s.type === 'ring'; const marks = [];
    for (const J of G.juncs) if (J.s.includes(si)) marks.push({ m: mOn(s, J.x, J.z), J });
    if (!ring) for (const [m0, end] of [[0, 'a'], [len, 'b']]) if (!marks.some(k => Math.abs(k.m - m0) < 8)) marks.push({ m: m0, dead: end });
    marks.sort((a, b) => a.m - b.m);
    const segs = [];
    if (ring && !marks.length) segs.push({ m0: 0, m1: len, loop: true });
    else if (ring) for (let i = 0; i < marks.length; i++) { const A = marks[i], B = marks[(i + 1) % marks.length]; segs.push({ A, B, m0: A.m, m1: B.m + (i + 1 === marks.length ? len : 0) }); }
    else for (let i = 0; i + 1 < marks.length; i++) segs.push({ A: marks[i], B: marks[i + 1], m0: marks[i].m, m1: marks[i + 1].m });
    const offs = s.lanes && s.lanes.length ? s.lanes : [s.off || LANE];   // right-hand lane offsets, outer (right) lane first
    for (const sg of segs) {
      const t0 = sg.loop ? 0 : (sg.A.J ? sg.A.J.stop : 0), t1 = sg.loop ? 0 : (sg.B.J ? sg.B.J.stop : 0), a = sg.m0 + t0, b = sg.m1 - t1; if (b - a < 1) continue;
      for (const dir of [1, -1]) {
        const sib = [];
        offs.forEach((off, li) => {
          const n = Math.max(2, Math.ceil((b - a) / (ring ? step : 12))), pts = [];
          for (let i = 0; i <= n; i++) { const m = dir > 0 ? a + (b - a) * i / n : b - (b - a) * i / n; const p = streetAt(s, ring ? ((m % len) + len) % len : m), hx = p.tx * dir, hz = p.tz * dir; pts.push([p.x - hz * off, p.z + hx * off]); }
          if (sg.loop) pts[pts.length - 1] = [...pts[0]];
          const from = dir > 0 ? sg.A : sg.B, to = dir > 0 ? sg.B : sg.A;
          const lane = mkLane(G, { kind: 'road', street: si, dir, li, off, sib, limit: limitOf(s), loop: !!sg.loop, fromJ: from && from.J ? from.J.id : -1, toJ: to && to.J ? to.J.id : -1, dead: to && to.dead ? 1 : 0, r: ring ? s.r : 0, mid: streetAt(s, ring ? ((((a + b) / 2) % len) + len) % len : (a + b) / 2), ghosts: [] }, pts);
          sib.push(lane);
          if (lane.toJ >= 0) G.juncs[lane.toJ].ins.push(lane); if (lane.fromJ >= 0) G.juncs[lane.fromJ].outs.push(lane);
        });
      }
    }
  });
  // loops feed themselves (lane by lane); dead ends get a U-turn bulb onto the opposite lane (outer lane to outer lane)
  for (const l of G.lanes) if (l.kind === 'road' && l.loop) l.outs.push(l);
  for (const l of G.lanes) if (l.kind === 'road' && l.dead && l.li === 0) {
    const opp = G.lanes.find(o => o.kind === 'road' && o.li === 0 && o.street === l.street && o.dir === -l.dir && Math.hypot(o.xs[0] - l.xs[l.xs.length - 1], o.zs[0] - l.zs[l.zs.length - 1]) < 4 + 2 * l.off); if (!opp) continue;
    const ex = l.xs[l.xs.length - 1], ez = l.zs[l.zs.length - 1], n = l.xs.length, hx = (ex - l.xs[n - 2]), hz = (ez - l.zs[n - 2]), hl = Math.hypot(hx, hz) || 1, ux = hx / hl, uz = hz / hl, R = l.off, pts = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; pts.push([ex + ux * Math.sin(a) * R * 1.6 + uz * (1 - Math.cos(a)) * R, ez + uz * Math.sin(a) * R * 1.6 - ux * (1 - Math.cos(a)) * R]); }
    const c = mkLane(G, { kind: 'conn', move: 'U', in: l, out: opp, J: -1, vmax: 2.2, pri: 2, conf: [], wide: [], xw: [], R: R }, pts); l.outs.push(c); c.outs.push(opp);
  }

  // lane use on multi-lane approaches: rights from the outer lane, lefts from the inner lane, through lane to lane
  const laneOK = (move, li, lo) => { const nIn = li.sib.length, nOut = lo.sib.length;
    if (move === 'R') return li.li === 0 && lo.li === 0; if (move === 'L') return li.li === nIn - 1 && lo.li === nOut - 1; return lo.li === Math.min(li.li, nOut - 1); };
  const curve = (P0, h0, P3, h3, k, n, pts) => { for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * u * P0[0] + 3 * u * u * t * (P0[0] + h0[0] * k) + 3 * u * t * t * (P3[0] - h3[0] * k) + t * t * t * P3[0], u * u * u * P0[1] + 3 * u * u * t * (P0[1] + h0[1] * k) + 3 * u * t * t * (P3[1] - h3[1] * k) + t * t * t * P3[1]]); } return pts; };
  const moveOf = (h0, h3) => { const dt = h0[0] * h3[0] + h0[1] * h3[1], right = (-h0[1]) * h3[0] + h0[0] * h3[1]; return dt > .8 ? 'S' : right > 0 ? 'R' : 'L'; };
  const endOf = l => { const n = l.xs.length; return { P: [l.xs[n - 1], l.zs[n - 1]], h: norm(l.xs[n - 1] - l.xs[n - 2], l.zs[n - 1] - l.zs[n - 2]) }; };
  const startOf = l => ({ P: [l.xs[0], l.zs[0]], h: norm(l.xs[1] - l.xs[0], l.zs[1] - l.zs[0]) });
  for (const J of G.juncs) {
    for (const li of J.ins) for (const lo of J.outs) {
      if (li.street === lo.street && li.dir !== lo.dir) continue;   // no U-turns at junctions
      const { P: P0, h: h0 } = endOf(li), { P: P3, h: h3 } = startOf(lo), move = moveOf(h0, h3);
      if (!laneOK(move, li, lo)) continue;
      const D = Math.hypot(P3[0] - P0[0], P3[1] - P0[1]), pts = curve(P0, h0, P3, h3, D * (move === 'S' ? .36 : .52), 12, []);
      const c = mkLane(G, { kind: 'conn', move, in: li, out: lo, J: J.id, conf: [], wide: [], xw: [], xw2: [] }, pts);
      c.R = minRadius(c.xs, c.zs);
      c.vmax = move === 'S' ? Math.min(li.limit, lo.limit, curveSpeed(c.R, 3)) : Math.min(7, curveSpeed(c.R));
      c.pri = J.signal ? (move === 'L' ? 1 : 2) : li.street === J.s[0] ? (move === 'L' ? 2 : 3) : 1; c.grp = J.grp.get(li.street) ?? 0;
      li.outs.push(c); c.outs.push(lo); J.conns.push(c);
    }
  }
  // through connectors across a short street: approach lane at one junction -> along the short street -> exit lane at the other
  for (const K of G.links) {
    const s = streets[K.si];
    for (const [Ja, Jb] of [[K.Ja, K.Jb], [K.Jb, K.Ja]]) {
      const d = norm(Jb.x - Ja.x, Jb.z - Ja.z), rx = -d[1], rz = d[0], X1 = [Ja.x + rx * LANE + d[0] * 1.5, Ja.z + rz * LANE + d[1] * 1.5], X2 = [Jb.x + rx * LANE - d[0] * 1.5, Jb.z + rz * LANE - d[1] * 1.5];
      for (const li of Ja.ins) for (const lo of Jb.outs) {
        if (li.street === K.si || lo.street === K.si) continue;
        const { P: P0, h: h0 } = endOf(li), { P: P3, h: h3 } = startOf(lo), m1 = moveOf(h0, d), m2 = moveOf(d, h3);
        if (m1 === 'S' || m2 === 'S') continue;   // these streets meet the rings square-on: both ends are turns
        if (!laneOK(m1, li, { li: 0, sib: [0] }) || !laneOK(m2, { li: 0, sib: [0] }, lo)) continue;   // the short street is one lane each way
        const pts = curve(P0, h0, X1, d, Math.hypot(X1[0] - P0[0], X1[1] - P0[1]) * .52, 8, []); pts.pop(); curve(X2, d, P3, h3, Math.hypot(P3[0] - X2[0], P3[1] - X2[1]) * .52, 8, pts);
        const c = mkLane(G, { kind: 'conn', move: m1, move2: m2, thru: 1, in: li, out: lo, J: Ja.id, J2: Jb.id, conf: [], wide: [], xw: [], xw2: [] }, pts);
        c.R = minRadius(c.xs, c.zs); c.vmax = Math.min(6.5, curveSpeed(c.R)); c.pri = Ja.signal ? (m1 === 'L' ? 1 : 2) : li.street === Ja.s[0] ? (m1 === 'L' ? 2 : 3) : 1; c.grp = Ja.grp.get(li.street) ?? 0;
        li.outs.push(c); c.outs.push(lo); Ja.conns.push(c); Jb.via.push(c);
      }
    }
    void s;
  }
  for (const J of G.juncs) {
    // conflicts: two connectors whose swept paths come closer than a car width, or that merge into the same lane; `wide` = within
    // a long vehicle's swept width (buses and box trucks keep those clear too)
    const all = J.conns.concat(J.via);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const A = all[i], B = all[j]; if (A.in === B.in || A.conf.includes(B)) continue;
      let m = 1e9; if (A.out !== B.out) for (let p = 1; p < A.xs.length - 1; p++) for (let q = 1; q < B.xs.length - 1; q++) m = Math.min(m, Math.hypot(A.xs[p] - B.xs[q], A.zs[p] - B.zs[q]));
      const hit = A.out === B.out || m < 2.3 || (A.in.sib === B.in.sib && A.out.sib === B.out.sib && m < 2.4);
      if (hit) { A.conf.push(B); B.conf.push(A); } else if (m < 3.9 && !A.wide.includes(B)) { A.wide.push(B); B.wide.push(A); }
    }
    // crosswalks: one across each approach street, just outside the junction box (ring: both arms; avenue: its mouth). id = J.xw index
    for (const si of J.s) {
      if (shortOf.has(si)) continue;
      const s = streets[si], m = mOn(s, J.x, J.z), len = streetLen(s);
      for (const sg of [1, -1]) { const mm = m + sg * (J.stop - 1.6); if (s.type !== 'ring' && (mm < 0 || mm > len)) continue; const p = streetAt(s, ((mm % len) + len) % len); J.xw.push({ street: si, side: sg, x: p.x, z: p.z, tx: p.tx, tz: p.tz }); }
    }
  }
  const xwHits = (c, J, key) => { J.xw.forEach((w, k) => { for (let p = 0; p < c.xs.length; p++) { const dx = c.xs[p] - w.x, dz = c.zs[p] - w.z, along = Math.abs(dx * w.tx + dz * w.tz), across = Math.abs(-dx * w.tz + dz * w.tx); const wide = Math.max(...(streets[w.street].lanes || [streets[w.street].off || LANE])); if (along < 1.4 && across < 3 + Math.max(0, wide - LANE)) { c[key].push(k); break; } } }); };
  for (const J of G.juncs) { for (const c of J.conns) xwHits(c, J, 'xw'); for (const c of J.via) xwHits(c, J, 'xw2'); }
  // a lane with no movement of its own at the end (the inner lane where a boulevard meets a one-lane road): merge toward one that has
  for (const l of G.lanes) if (l.kind === 'road' && !l.outs.length && !l.loop && l.sib && l.sib.length > 1) { const t = l.sib.filter(o => o.outs.length).sort((a, b) => Math.abs(a.li - l.li) - Math.abs(b.li - l.li))[0]; if (t) l.mustLeave = t.li; }
  for (const l of G.lanes) if (l.kind === 'road' && !l.outs.length && !l.loop && l.mustLeave == null) l.stuck = 1;
  G.road = G.lanes.filter(l => l.kind === 'road');
  return G;
}
function norm(x, z) { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }

// ---------------------------------------------------------------- simulation
/**
 * createSim({ streets, junctions, cap, seed }) -> { G, cars, step(dt, env), ... }
 * env: { t (s, signal clock), hour, cam:{x,z}, units:[{x,z,hx,hz,siren}], player:{x,z}|null, ped(J, xwIndex) -> bool, frozen }
 */
export function createSim({ streets, junctions, cap = 120, seed = 7, minFill = .2 }) {
  const G = buildGraph(streets, junctions), R = rng(seed), cars = [];
  let reservedPreviewLoop=null;
  const W = VEHICLES.reduce((a, v) => a + v.w8, 0);
  const pickType = () => { let x = R() * W; for (let i = 0; i < VEHICLES.length; i++) { x -= VEHICLES[i].w8; if (x <= 0) return i; } return 0; };
  for (let i = 0; i < cap; i++) {
    const ti = pickType(), T = VEHICLES[ti], pal = T.id === 'taxi' ? PAINT.taxi : T.id === 'truck' ? PAINT.truck : T.id === 'bus' ? PAINT.bus : PAINT.car;
    cars.push({ i, type: ti, T, len: T.len, w: T.w, col: pal[(R() * pal.length) | 0], drv: .86 + R() * .24, on: false, lane: null, s: 0, v: 0, next: null, commit: false, cur: { i: 0 }, x: 0, z: 0, hx: 0, hz: 1, lat: 0, brake: 0, blink: 0, yieldT: 0, wait: 0, stopT: 0, lc: null, lcT: 0, lcCool: 0 });
  }
  const roadW = G.road.map(l => { const r = Math.hypot(l.mid.x, l.mid.z); return l.L * downtown(r) * (l.loop ? .6 : 1); }), roadWT = roadW.reduce((a, b) => a + b, 0);
  const pickRoad = () => { let x = R() * roadWT; for (let i = 0; i < G.road.length; i++) { x -= roadW[i]; if (x <= 0) return G.road[i]; } return G.road[0]; };
  const st = { active: 0, target: 0, spawned: 0, despawned: 0, entries: 0, redRuns: 0, yields: 0, pedYields: 0, pullovers: 0, maxWait: 0, rtor: 0, laneChanges: 0, lcGiveUp: 0, longTurns: 0, thru: 0 };
  const LONG = car => car.T.len > 6;
  // movement choice: every connector leaving this road segment (any of its lanes); a car not yet in the lane that movement
  // leaves from changes lanes first (signal, gap check) and gives up for another movement if it can't make it in time
  function chooseNext(car, lane, local) {
    const opts = !local && lane.sib && lane.sib.length > 1 ? lane.sib.flatMap(l => l.outs) : lane.outs;
    if (!opts.length) return null; if (opts.length === 1) return opts[0];
    let tot = 0; const w = opts.map(o => { let x = o.move === 'S' ? 1.5 : 1; const out = o.out || o;
      if (out && out.mid) x *= .55 + downtown(Math.hypot(out.mid.x, out.mid.z)); if (out) x /= 1 + 4 * fill(out);
      if (LONG(car) && o.kind === 'conn' && o.move !== 'S') x *= o.R >= 4 ? .45 : 0;   // buses + box trucks turn at corners with room for their swing
      const memory=car.mind?.places?.get('road:'+out?.id); if(memory)x/=1+Math.min(5,memory.blocked)*.25;
      if (o.in !== lane) x *= .7; if (o.thru) x *= .4; tot += x; return x; });
    if (tot <= 0) return opts.find(o => o.in === lane) || opts[0];
    let x = R() * tot; for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return opts[i]; } return opts[0];
  }
  const fill = l => { let m = 0; for (const q of l.cars) m += q.len + 2.5; return m / Math.max(1, l.L); };   // 0 empty .. 1 bumper to bumper
  function place(car, lane, s) { car.lane = lane; car.s = s; car.cur.i = 0; car.next = chooseNext(car, lane); car.commit = false; lane.cars.push(car); }
  function spawn(force) {
    const car = cars.find(c => !c.on); if (!car) return false;
    for (let tries = 0; tries < (LONG(car) ? 16 : 6); tries++) {
      const lane = pickRoad(); if (lane===reservedPreviewLoop||lane.L < car.len + 4 || fill(lane) > .3) continue; const s = car.len / 2 + R() * (lane.L - car.len - 1);
      if (lane.cars.some(o => Math.abs(o.s - s) < (o.len + car.len) / 2 + 7) || lane.ghosts.some(o => Math.abs(o.s * lane.L / o.lc.from.L - s) < (o.len + car.len) / 2 + 7)) continue;
      if (!force && env0.cam) { const p = lanePoint(lane, s, { i: 0 }); if (Math.hypot(p.x - env0.cam.x, p.z - env0.cam.z) < 70) continue; }
      car.on = true; car.v = lane.limit * .5 * car.drv; car.lat = 0; car.wait = 0; car.stopT = 0; car.lc = null; car.lcT = 0; car.lcCool = 3; place(car, lane, s); st.active++; st.spawned++; return true;
    }
    return false;
  }
  function endLC(car) { if (!car.lc) return; const g = car.lc.from.ghosts, k = g.indexOf(car); if (k >= 0) g.splice(k, 1); car.lc = null; }
  function remove(car) { endLC(car); if (car.mergeInto) { car.mergeInto.wantIn.delete(car); car.mergeInto = null; } const a = car.lane.cars, k = a.indexOf(car); if (k >= 0) a.splice(k, 1); if (car.lane.kind === 'conn') { car.lane.occ = Math.max(0, car.lane.occ - 1); if (LONG(car)) car.lane.big = Math.max(0, (car.lane.big || 0) - 1); } if (car.next && car.commit && car.next.kind === 'conn') { car.next.occ = Math.max(0, car.next.occ - 1); if (LONG(car)) car.next.big = Math.max(0, (car.next.big || 0) - 1); } car.on = false; car.lane = null; car.commit = false; car.jackHeld = null; car.honkT = 0; st.active--; st.despawned++; }
  let env0 = {}, stamp = 0;
  const sigOK = (J, c, t, car, dist) => {   // may this car enter connector c now (signal only)? true | false | 'yield' (permissive left) | 'rtor'
    if (!J || !J.signal) return true; const s = signalState(J.off, t, c.grp);
    if (c.move === 'L') { if (s.left === 'g') return true; if (s.left === 'p') return 'yield'; if (s.left === 'y') return dist < car.v * car.v / 6 + .5; return false; }
    if (s.thru === 'g') return true; if (s.thru === 'y') return dist < car.v * car.v / 6 + .5;
    if (c.move === 'R' && car && car.stopT >= 1.2 && dist < 3.2 && !c.thru) return 'rtor';   // right turn on red, after a full stop at the line
    return false;
  };
  const coming = (o, J, t, need) => { for (const q of o.in.cars) if (q.next === o) { const d = o.in.L - q.s; if (d < q.v * 3.2 + need && (!J || !J.signal || sigOK(J, o, t, q, d) === true)) return true; } return false; };
  function canEnter(car, c, t, dist, env) {
    const J = c.J >= 0 ? G.juncs[c.J] : null, J2 = c.J2 != null ? G.juncs[c.J2] : null;
    const sg = sigOK(J, c, t, car, dist); if (!sg) return false; car._rtor = sg === 'rtor';
    for (const o of c.conf) {
      if (o.occ > 0) return false;
      const far = J2 && o.J !== c.J;   // a through connector crossing the second junction: yield to whatever has a go there
      const prio = sg === 'yield' || sg === 'rtor' || far || (J && !J.signal && o.pri > c.pri) || (!J && o.pri > c.pri);
      if (prio || (J && !J.signal && o.pri === c.pri && o.in.street !== c.in.street && o.move === 'S' && c.move !== 'S')) {
        if (coming(o, far ? G.juncs[o.J] : J, t, sg === 'rtor' ? 9 : far ? 4 : 6)) return false;
      }
    }
    // buses and box trucks swing wide: they keep the neighbouring movements clear too, and nobody slips in beside them
    if (LONG(car)) { for (const o of c.wide) if (o.occ > 0) return false; } else for (const o of c.wide) if (o.big > 0) return false;
    const out = c.out; if (out) { let tail = 1e9; for (const q of out.cars) tail = Math.min(tail, q.s - q.len / 2); for (const q of out.ghosts) tail = Math.min(tail, q.s * out.L / q.lc.from.L - q.len / 2); if (tail < car.len + 2.5) return false; }
    if (env.ped && J) for (const k of c.xw) if (env.ped(J, k)) { st.pedYields++; return false; }
    if (env.ped && J2) for (const k of c.xw2) if (env.ped(J2, k)) { st.pedYields++; return false; }
    return true;
  }
  function step(dt, env) {
    env0 = env; const t = env.t;
    if (env.hour != null) { st.target = Math.round(cars.length * Math.max(minFill, demand(env.hour))); }
    else st.target = cars.length;
    if (!st.init) { st.init = 1; let k = 0; while (st.active < st.target && k++ < cars.length * 3) spawn(true); }
    else { for (let k = 0; k < 2 && st.active < st.target; k++) if (!spawn(false)) break; }
    for (const c of cars) if (c.on && !c.jackHeld && c.wait > 45 && c.lane.kind === 'road' && (!env.cam || Math.hypot(c.x - env.cam.x, c.z - env.cam.z) > 80)) { remove(c); st.cleared = (st.cleared || 0) + 1; break; }
    if (st.active > st.target * 1.04 + 1) { for (const c of cars) if (c.on && !c.jackHeld && c.lane.kind === 'road' && (!env.cam || Math.hypot(c.x - env.cam.x, c.z - env.cam.z) > 110)) { remove(c); break; } }
    for (const l of G.lanes) if (l.cars.length > 1) l.cars.sort((a, b) => a.s - b.s);
    const sub = Math.max(1, Math.ceil(dt / .05)), h = dt / sub;
    for (let it = 0; it < sub; it++) { stamp++; for (const l of G.lanes) for (let k = l.cars.length - 1; k >= 0; k--) { const car = l.cars[k]; if (car && car.lane === l && car.stamp !== stamp) { car.stamp = stamp; drive(car, k, h, env, t); } } }
    for (const c of cars) if (c.on) pose(c);
  }
  function leaderOn(lane, s0, me) { let best = null; for (const q of lane.cars) if (q !== me && q.s > s0 && (!best || q.s < best.s)) best = q; return best; }
  // ---- lane changes (multi-lane roads only): gap acceptance in the target lane, indicator on for >= 1.2 s first
  function gapsIn(tl, s, car) {   // leader / follower gaps in lane tl at position s (ghosts of cars still sliding over count too)
    let lead = 1e9, lv = 0, fol = 1e9, fv = 0;
    const look = (q, qs) => { const g = qs - s; if (g >= 0) { const gg = g - (q.len + car.len) / 2; if (gg < lead) { lead = gg; lv = q.v; } } else { const gg = -g - (q.len + car.len) / 2; if (gg < fol) { fol = gg; fv = q.v; } } };
    for (const q of tl.cars) if (q !== car) look(q, q.s); for (const q of tl.ghosts) if (q !== car) look(q, q.s * tl.L / q.lc.from.L);
    return { lead, lv, fol, fv };
  }
  function safeGap(car, g) { return g.lead > Math.max(car.v < 1 ? 2.2 : 3, car.v * .9) && g.fol > Math.max(g.fv < 1 ? 1.6 : 3.5, g.fv * 1.1 + Math.max(0, g.fv - car.v) * 1.6); }
  function laneChange(car, l, dt) {
    car.lcCool -= dt; if (car.lc || l.kind !== 'road' || l.sib.length < 2 || car.commit) { car.lcT = 0; return 0; }
    const toEnd = l.L - car.s - car.len / 2; if (car.mergeInto) { car.mergeInto.wantIn.delete(car); car.mergeInto = null; }
    if (car.s < 3 || toEnd < (l.mustLeave != null || (car.next && car.next.in && car.next.in !== l) ? .8 : 6)) { car.lcT = 0; return 0; }
    let want = null, mand = false;
    if (car.next && car.next.in && car.next.in !== l && car.next.in.sib === l.sib) { want = l.sib[l.li + Math.sign(car.next.in.li - l.li)]; mand = true; }
    else if (l.mustLeave != null) { want = l.sib[l.li + Math.sign(l.mustLeave - l.li)]; mand = true; }
    else if (car.lcCool <= 0) {
      const cur = gapsIn(l, car.s, car), v0 = l.limit * car.drv * car.T.v, needInner = car.next && car.next.move === 'L';
      for (const d of [1, -1]) { const tl = l.sib[l.li + d]; if (!tl) continue; const g = gapsIn(tl, car.s * tl.L / l.L, car);
        if (cur.lead < 30 && cur.lv < v0 * .7 && g.lead > cur.lead + 14 && toEnd > 40 && !(d < 0 && needInner)) { want = tl; break; }   // overtake a slow leader
        if (d < 0 && l.li > 0 && !needInner && g.lead > 45 && cur.lead > 20 && toEnd > 50) { want = tl; break; } }   // keep right
    }
    if (!want) { car.lcT = 0; return 0; }
    const side = want.li > l.li ? -1 : 1;   // toward the inner lane = left indicator
    car.lcT += dt;
    if (mand) { want.wantIn.add(car); car.mergeInto = want; }   // asking to get in: the car behind in that lane leaves room (zipper)
    if (car.lcT >= 1.2) { const s2 = car.s * want.L / l.L, g = gapsIn(want, s2, car);
      if (safeGap(car, g)) { if (car.mergeInto) { car.mergeInto.wantIn.delete(car); car.mergeInto = null; } const a = l.cars, k = a.indexOf(car); if (k >= 0) a.splice(k, 1); want.cars.push(car); l.ghosts.push(car); car.lc = { from: l, off0: (l.off - want.off), t: 0, dur: 2.4 + .3 * (car.len > 6) }; car.lane = want; car.s = s2; car.cur.i = 0; car.lcT = 0; car.lcCool = 8; st.laneChanges++;
        if (!(car.next && car.next.in === want) && !(car.next && car.next.kind !== 'conn')) car.next = car.next && car.next.in && car.next.in.sib === want.sib && car.next.in !== want ? car.next : chooseNext(car, want, true);
        return side; } }
    if (mand && toEnd < 14 && l.outs.length && l.mustLeave == null) { car.next = chooseNext(car, l, true); car.lcT = 0; st.lcGiveUp++; return 0; }   // can't get over in time: take a movement from this lane
    return side;
  }
  function drive(car, k, dt, env, t) {
    let l = car.lane; const T = car.T;
    if (car.jackHeld) { holdStep(car, l, k, dt); return; }
    const sig = laneChange(car, l, dt); if (car.lane !== l) { l = car.lane; k = l.cars.indexOf(car); l.cars.sort((a, b) => a.s - b.s); k = l.cars.indexOf(car); }
    let v0 = l.limit ? l.limit * car.drv * T.v : (l.vmax || 6);
    if (l.kind === 'conn') v0 = Math.min(v0, l.vmax);
    let gap = 1e9, dv = 0, stopAt = 1e9;
    const ahead = l.cars[k + 1];
    if (ahead) { gap = ahead.s - car.s - (ahead.len + car.len) / 2; dv = car.v - ahead.v; }
    else {
      let d = l.L - car.s, ln = car.next && (car.next.in === l || car.next.kind !== 'conn') ? car.next : null, guard = 0;
      while (ln && d < 70 && guard++ < 3) { const q = leaderOn(ln, -1, car); if (q) { gap = d + q.s - (q.len + car.len) / 2; dv = car.v - q.v; break; } d += ln.L; ln = ln.kind === 'conn' ? ln.out : null; }
    }
    if (l.wantIn && l.wantIn.size) for (const q of l.wantIn) { if (q === car || !q.on || q.mergeInto !== l) continue; const qs = q.s * l.L / q.lane.L; if (qs > car.s + 1 && qs - car.s < 18) { const g = qs - car.s - (q.len + car.len) / 2 - .6; if (g < gap) { gap = Math.max(.01, g); dv = car.v - q.v; } } }   // let a merging car in
    for (const q of l.ghosts) { if (q === car) continue; const qs = q.s * l.L / q.lc.from.L; if (qs > car.s) { const g = qs - car.s - (q.len + car.len) / 2; if (g < gap) { gap = g; dv = car.v - q.v; } } }   // a car sliding out of this lane still blocks it
    if (car.lc) { const fl = car.lc.from, fs = car.s * fl.L / l.L; for (const q of fl.cars) if (q !== car && q.s > fs) { const g = q.s - fs - (q.len + car.len) / 2; if (g < gap) { gap = g; dv = car.v - q.v; } } }   // ...and while sliding over, the old lane's leader still counts
    { const src = l.kind === 'conn' ? l.in : l, base = l.kind === 'conn' ? -car.s : l.L - car.s;
      if (src && base > -10 && base < 30) for (const sib of src.outs) if (sib !== l && sib.kind === 'conn') for (const q of sib.cars) { if (q === car || q.s > 10) continue; const g = base + q.s - (q.len + car.len) / 2; if (g < gap && base + q.s > 0) { gap = g; dv = car.v - q.v; } } }
    let blink = sig;
    if (l.kind === 'road' && !l.loop && (!car.next || (car.next.kind === 'conn' && car.next.in !== l))) stopAt = Math.min(stopAt, l.L - car.s - car.len / 2 - .6);   // nowhere to go from this lane yet: wait at its end
    if (l.kind === 'road' && car.next && car.next.kind === 'conn') {
      const c = car.next, dist = l.L - car.s - car.len / 2;
      if (c.in !== l) { if (!blink) blink = c.in.li > l.li ? -1 : 1; }   // still has to get over: never pass the stop line in the wrong lane
      else {
        if (!blink) { if (c.move === 'L' || c.move === 'U') blink = -1; else if (c.move === 'R') blink = 1; }
        if (dist < 45) { const vt = c.vmax; v0 = Math.min(v0, Math.sqrt(vt * vt + 2 * 2.2 * Math.max(0, dist))); }
        car.stopT = car.v < .2 && dist < 3.5 ? car.stopT + dt : 0;
        if (!car.commit && dist < 40) {
          // held at the line by cross traffic (not by the light) for a long time: take another movement from this lane
          if (car.stopT > 1 && sigOK(c.J >= 0 ? G.juncs[c.J] : null, c, t, car, dist)) car.blockT = (car.blockT || 0) + dt; else car.blockT = 0;
          if (car.blockT > 9 && l.outs.length > 1) { const alt = l.outs.filter(o => o !== c && !o.thru && (!LONG(car) || o.move === 'S' || o.R >= 4)); if (alt.length) { car.next = alt[(R() * alt.length) | 0]; car.blockT = 0; st.reroutes = (st.reroutes || 0) + 1; } }
          const ok = canEnter(car.next === c ? car : car, car.next, t, dist, env), cN = car.next;
          if (ok && dist < 2.5) { const c2 = cN; car.commit = true; c2.occ++; car.blockT = 0; if (LONG(car)) { c2.big = (c2.big || 0) + 1; if (c2.move !== 'S') st.longTurns++; } st.entries++; if (c2.thru) st.thru++;
            if (c2.J >= 0 && G.juncs[c2.J].signal) { const s = signalState(G.juncs[c2.J].off, t, c2.grp); if (car._rtor) st.rtor++; else if (c2.move === 'L' ? s.left === 'r' : s.thru === 'r') st.redRuns++; } }
          if (!ok) stopAt = Math.min(stopAt, dist - .4);
        }
      }
    } else if (l.kind === 'conn') { if (l.move === 'L' || l.move === 'U') blink = -1; else if (l.move === 'R') blink = 1; }
    let pull = 0, jam = 0;
    if (env.units) for (const u of env.units) {
      const dx = u.x - car.x, dz = u.z - car.z, d = Math.hypot(dx, dz); if (d > 40) continue;
      const fwd = dx * car.hx + dz * car.hz, side = Math.abs(-dx * car.hz + dz * car.hx);
      if (u.siren && d < 36) pull = 1;
      if (fwd > 0 && fwd < 18 && side < 1.7) { const g = fwd - car.len / 2 - (u.len || 5) / 2; if (g < gap) { gap = g; dv = car.v; } if (u.jack && g < 6) jam = 1; }
    }
    // stuck behind a jacked / abandoned car: lean on the horn after 1.5 s (one honk per 6 s per car; client plays it)
    if (jam && car.v < .4) { car.honkT = (car.honkT || 0) + dt; if (car.honkT > 1.5 && t - (car.honkAt ?? -1e9) > 6) { car.honkAt = t; st.honks = (st.honks || 0) + 1; } } else car.honkT = 0;
    if (env.player) { const dx = env.player.x - car.x, dz = env.player.z - car.z, fwd = dx * car.hx + dz * car.hz, side = Math.abs(-dx * car.hz + dz * car.hx); if (fwd > 0 && fwd < 14 && side < 1.7) { gap = Math.min(gap, fwd - car.len / 2 - .8); dv = car.v; } }
    for(const p of env.pedestriansNear?.(car.x,car.z)||[]) { const dx=p.x-car.x,dz=p.z-car.z,fwd=dx*car.hx+dz*car.hz,side=Math.abs(-dx*car.hz+dz*car.hx); if(fwd>0&&fwd<14&&side<1.7){gap=Math.min(gap,fwd-car.len/2-.8);dv=car.v;} }
    if (stopAt < 1e8) { const g2 = stopAt + 2.0; if (g2 < gap) { gap = Math.max(.01, g2); dv = car.v; } }
    let acc = idm(car.v, Math.max(.5, v0), gap, dv, { a: T.a, b: 2.6 });
    if (pull && l.kind === 'road') acc = Math.min(acc, -3);
    const nv = Math.max(0, car.v + acc * dt);
    car.brake = acc < -.6 || (nv < .3 && gap < 8) ? 1 : 0; car.blink = blink;
    let ds = (car.v + nv) / 2 * dt; car.v = nv;
    if (ahead && car.s + ds > ahead.s - (ahead.len + car.len) / 2 - .25) { ds = Math.max(0, ahead.s - (ahead.len + car.len) / 2 - .25 - car.s); car.v = Math.min(car.v, ahead.v); }
    if (gap < 1e8 && ds > gap - .2) { ds = Math.max(0, gap - .2); car.v = Math.min(car.v, Math.max(0, gap)); }
    if (stopAt < 1e8 && ds > stopAt + .3) { ds = Math.max(0, stopAt); car.v = 0; }
    car.lat += ((pull ? .75 : 0) - car.lat) * Math.min(1, dt * 1.5); if (pull) st.pullovers++;
    car.wait = car.v < .2 ? car.wait + dt : 0; st.maxWait = Math.max(st.maxWait, car.wait);
    car.s += ds;
    if (car.lc) { car.lc.t += dt; if (car.lc.t >= car.lc.dur) endLC(car); }
    let guard = 0;
    while (car.s > car.lane.L && guard++ < 4) {
      const cl = car.lane, nx = car.next;
      if (!nx || (cl.kind === 'road' && nx.kind === 'conn' && nx.in !== cl)) { car.s = cl.L; car.v = 0; break; }
      if (cl.kind === 'road' && nx.kind === 'conn' && !car.commit) { car.s = cl.L; car.v = 0; break; }
      endLC(car);
      const over = car.s - cl.L; const a = cl.cars, i = a.indexOf(car); if (i >= 0) a.splice(i, 1);
      if (cl.kind === 'conn') { cl.occ = Math.max(0, cl.occ - 1); if (LONG(car)) cl.big = Math.max(0, (cl.big || 0) - 1); }
      car.lane = nx; car.s = over; car.cur.i = 0; car.commit = false; nx.cars.push(car);
      car.next = nx.kind === 'conn' ? nx.out || nx.outs[0] : chooseNext(car, nx);
      if (nx.kind === 'conn') car.commit = true;
    }
  }
  const P = { i: 0 };
  function pose(car) {
    const l = car.lane; P.i = car.cur.i; lanePoint(l, car.s, P); car.cur.i = P.i;
    const Q = { i: P.i }; lanePoint(l, Math.min(l.L, car.s + 1.2), Q); const B = { i: P.i }; lanePoint(l, Math.max(0, car.s - 1.2), B);
    let hx = Q.x - B.x, hz = Q.z - B.z; const hl = Math.hypot(hx, hz); if (hl > .05) { hx /= hl; hz /= hl; } else { hx = P.hx; hz = P.hz; }
    let lat = car.lat;
    if (car.lc) {   // sliding over from the old lane: lateral offset eases out (smoothstep), the body yaws into the move
      const u = Math.min(1, car.lc.t / car.lc.dur), e = 1 - u * u * (3 - 2 * u), de = 6 * u * (1 - u) / car.lc.dur; lat += car.lc.off0 * e;
      const yaw = Math.atan2(-car.lc.off0 * de, Math.max(1.5, car.v)), cy = Math.cos(yaw), sy = Math.sin(yaw), rx = -hz, rz = hx; const nx = hx * cy + rx * sy, nz = hz * cy + rz * sy; hx = nx; hz = nz;
    }
    car.hx = hx; car.hz = hz; car.x = P.x - P.hz * lat; car.z = P.z + P.hx * lat;
  }
  function adopt(old) {
    const P2 = { i: 0 };
    for (const oc of old.cars) {
      if (!oc.on || !oc.lane) continue; const car = cars[oc.i]; if (!car || car.on) continue;
      const src = oc.lane.kind === 'conn' ? oc.lane.out : oc.lane; if (!src || src.street == null) continue;
      let best = null, bd = 2.5, bs = 0;
      for (const l of G.road) { if (l.street !== src.street || l.dir !== src.dir) continue; for (let i = 0; i + 1 < l.xs.length; i++) { const ax = l.xs[i], az = l.zs[i], vx = l.xs[i + 1] - ax, vz = l.zs[i + 1] - az, L2 = vx * vx + vz * vz || 1; const u = Math.max(0, Math.min(1, ((oc.x - ax) * vx + (oc.z - az) * vz) / L2)); const d = Math.hypot(ax + vx * u - oc.x, az + vz * u - oc.z); if (d < bd) { bd = d; best = l; bs = l.cum[i] + u * Math.sqrt(L2); } } }
      if (!best || best.cars.some(q => Math.abs(q.s - bs) < (q.len + car.len) / 2 + .5)) continue;
      Object.assign(car, { type: oc.type, T: oc.T, len: oc.len, w: oc.w, col: oc.col, drv: oc.drv, on: true, v: oc.v, lat: 0, wait: 0, stopT: 0, lc: null, lcT: 0, lcCool: 4 }); place(car, best, Math.min(bs, best.L - .1)); st.active++; P2.i = 0;
    }
    st.init = 1;
  }
  // ---- carjacking (carjack.mjs): a held car brakes at a constant rate to the stop point the jacker reported to the room
  // server, then is removed when the jack is granted (its slot frees for a later spawn); unhold lets it drive on.
  const HOLD_DECEL = 6.5, HOLD_MAX = 7;
  function holdPlan(car) {   // where would this car stop if held now? null when it can't be held (turning, too close to a lane end)
    const l = car.lane; if (!car.on || !l || l.kind !== 'road' || car.lc || car.commit) return null;
    const d = Math.min(HOLD_MAX, car.v * car.v / (2 * HOLD_DECEL)), end = l.L - car.len / 2 - .2;
    if (!l.loop && car.s + d > end) return null;
    let s = car.s + d; if (l.loop && s > l.L) s -= l.L;
    const p = lanePoint(l, s, { i: 0 }); return { s, d, x: p.x, z: p.z, yaw: Math.atan2(p.hx, p.hz) };
  }
  function hold(car) { const p = holdPlan(car); if (!p) return null; car.jackHeld = { s: car.s + p.d, d: p.d }; st.held = (st.held || 0) + 1; return p; }
  function unhold(car) { if (car.jackHeld) { car.jackHeld = null; car.lcCool = Math.max(car.lcCool, 3); } }
  function holdStep(car, l, k, dt) {
    const rem = car.jackHeld.s - car.s, ahead = l.cars[k + 1];
    let lim = rem; if (ahead && ahead !== car) lim = Math.min(lim, Math.max(0, (ahead.s < car.s ? ahead.s + l.L : ahead.s) - car.s - (ahead.len + car.len) / 2 - .25));
    const a = lim > .05 ? Math.min(12, car.v * car.v / (2 * lim)) : 1e3, nv = Math.max(0, car.v - a * dt);
    let ds = Math.min(Math.max(0, lim), (car.v + nv) / 2 * dt); car.v = lim <= .05 ? 0 : nv; if (car.v < .05 && lim < .3) car.v = 0;
    car.brake = 1; car.blink = 0; car.wait = car.v < .2 ? car.wait + dt : 0;
    car.s += ds; if (l.loop && car.s > l.L) { car.s -= l.L; car.jackHeld.s -= l.L; }
  }
  function reservePreviewLoop(lane) {
    const next=lane&&G.road.includes(lane)&&lane.loop&&lane.sib?.length===1&&lane.outs?.length===1&&lane.outs[0]===lane?lane:null;
    if(next===reservedPreviewLoop)return;
    reservedPreviewLoop=next;
    if(next)for(const car of [...next.cars])remove(car);
  }
  return { G, cars, st, step, spawn, remove, adopt, lanePoint, reservePreviewLoop, holdPlan, hold, unhold };
}

// ---------------------------------------------------------------- pedestrians at crosswalks
/** ring street index -> [{ th (junction angle), side (+1 = the avenue joins on the outside), J, xs: [stem crosswalk index], xr: [ring crosswalk index -side, +side] }] */
export function pedCrossings(G) {
  const out = new Map();
  for (const J of G.juncs) {
    const ringI = J.s.find(si => G.streets[si].type === 'ring'); if (ringI == null) continue; const R = G.streets[ringI];
    for (const si of J.s) { if (si === ringI) continue; const L = G.streets[si]; const far = Math.hypot(L.a.x - J.x, L.a.z - J.z) > Math.hypot(L.b.x - J.x, L.b.z - J.z) ? L.a : L.b;
      const rOut = Math.hypot(far.x - R.c.x, far.z - R.c.z) > R.r ? 1 : -1, th = Math.atan2(J.z - R.c.z, J.x - R.c.x);
      const xs = J.xw.findIndex(w => w.street === si), xr = [J.xw.findIndex(w => w.street === ringI && w.side === -1), J.xw.findIndex(w => w.street === ringI && w.side === 1)];
      if (!out.has(ringI)) out.set(ringI, []); out.get(ringI).push({ th, side: rOut, J, xs, xr, stem: si }); }
  }
  return out;
}
export const angDiff = (a, b) => wrapA(a - b);
