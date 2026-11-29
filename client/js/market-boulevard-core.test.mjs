// node client/js/market-boulevard-core.test.mjs  (npm run test:boulevard; also in npm test and npm run test:traffic)
import fs from 'fs';
import assert from 'assert/strict';
import * as MB from './market-boulevard-core.mjs';
import * as TC from './traffic-core.mjs';

const here = new URL('.', import.meta.url), root = new URL('../../', here);
const F = JSON.parse(fs.readFileSync(new URL('test/market-boulevard-fixture.json', root)));
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('ok -', name); };
const read = p => fs.readFileSync(new URL(p, root), 'utf8');
const hitAt = (x, z, pad) => F.big.some(o => Math.hypot(o.x - x, o.z - z) < o.r + pad) ? ['building', Math.round(x), Math.round(z)] : F.taken.some(o => Math.hypot(o.x - x, o.z - z) < o.r + pad) ? ['lot', Math.round(x), Math.round(z)] : null;
const blvdOk = (x, z, pad) => hitAt(x, z, pad) || (MB.roadHits([{ x, z }, { x, z }], pad, F.marks).map(h => [h.id, x, z])[0] || null);
const plan = MB.planBoulevard({ base: F.base, junctions: F.junctions, cen: F.cen, R: F.R, mkt: F.mkt, ok: hitAt, blvdOk });
const ring = MB.quarterRing(F.cen, F.R);
const segD = (x, z, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l)); return Math.hypot(a.x + u * dx - x, a.z + u * dz - z); };

ok('plan: a clear divided boulevard on the Market Street axis, a link road from a district ring, deterministic', () => {
  assert.ok(plan.ok, JSON.stringify(plan.tried)); assert.ok(plan.d >= 55, 'boulevard length ' + plan.d);
  const ax = Math.cos(F.mkt), az = Math.sin(F.mkt), dx = plan.B0.x - plan.Jq.x, dz = plan.B0.z - plan.Jq.z;
  assert.ok(Math.abs(-dx * az + dz * ax) < .01, 'on the axis'); assert.ok(dx * ax + dz * az > 0, 'B0 is on the downtown side of the ring junction');
  assert.ok(Math.hypot(plan.Jq.x - F.cen.x, plan.Jq.z - F.cen.z) - (F.R + MB.RING_OFF) < .01);
  const again = MB.planBoulevard({ base: F.base, junctions: F.junctions, cen: F.cen, R: F.R, mkt: F.mkt, ok: hitAt, blvdOk }); assert.deepEqual(again.B0, plan.B0); assert.equal(again.link.si, plan.link.si);
  const L = plan.link, A = L.W || L.P, bx = plan.B0.x - A.x, bz = plan.B0.z - A.z, bl = Math.hypot(bx, bz); assert.ok((bx * plan.dir.x + bz * plan.dir.z) / bl >= .2, 'link meets the boulevard at <= 78 degrees');
  assert.equal(F.base[L.si].type, 'ring');
});
ok('clearance: boulevard (incl. sidewalks + pads) and quarter ring keep clear of every building, claimed lot and landmark', () => {
  for (let m = MB.BLVD.PAD_Q; m <= plan.d; m += 1) { const x = plan.Jq.x + (plan.B0.x - plan.Jq.x) * m / plan.d, z = plan.Jq.z + (plan.B0.z - plan.Jq.z) * m / plan.d; assert.equal(hitAt(x, z, MB.HALF), null, `boulevard at ${m}`); }
  for (const [p, r] of [[plan.B0, MB.BLVD.PAD_B0], [plan.Jq, MB.BLVD.PAD_Q]]) for (const o of F.big) assert.ok(Math.hypot(o.x - p.x, o.z - p.z) > o.r + r, 'pad');
  const rp = MB.ringPts(ring, 360); for (const p of rp) assert.equal(hitAt(p.x, p.z, MB.ROAD_HW), null, `ring at ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
  assert.deepEqual(MB.roadHits(rp, MB.ROAD_HW, F.marks, { closed: true }), [], 'ring vs lake, airport, power station, wind farm, Wilds gate, Estates bridge, AEGIS, promoted districts');
  assert.deepEqual(MB.roadHits([plan.B0, plan.Jq], MB.HALF, F.marks), [], 'boulevard vs landmarks');
  const ids = new Set(F.marks.discs.map(d => d.id)); for (const id of ['power', 'wilds-gate', 'lake', 'estates-bridge', 'aegis']) assert.ok(ids.has(id), 'landmark in the check: ' + id);
  assert.ok(F.marks.districts.length >= 20, 'promoted districts in the check: ' + F.marks.districts.length); assert.ok(F.marks.turbines.length > 0, 'wind turbines in the check');
  // the boulevard never runs over an existing City street (link aside); the ring stays outside the quarter disc
  for (const s of F.base) for (let m = MB.BLVD.PAD_Q; m <= plan.d - MB.BLVD.PAD_B0; m += 2) { const x = plan.Jq.x + (plan.B0.x - plan.Jq.x) * m / plan.d, z = plan.Jq.z + (plan.B0.z - plan.Jq.z) * m / plan.d; const dd = s.type === 'ring' ? Math.abs(Math.hypot(x - s.c.x, z - s.c.z) - s.r) : segD(x, z, s.a, s.b); assert.ok(dd > MB.HALF + MB.ROAD_HW, 'street overlap'); }
  assert.ok(ring.r - MB.ROAD_HW > F.R, 'ring outside the quarter disc');
});
ok('roadHits flags each landmark class (lake, airport, wind band, turbines, promoted districts)', () => {
  const M = { discs: [{ id: 'lake', x: 0, z: 0, r: 10 }], bands: [{ id: 'wind-farm', a0: 1, a1: 2, r0: 100, r1: 200 }], zmin: -50, turbines: [{ x: 300, z: 0 }], districts: [{ id: 'ARMY', x: 0, z: 300, r: 20 }] };
  const ids = pts => MB.roadHits(pts, 4, M).map(h => h.id).sort();
  assert.deepEqual(ids([{ x: 12, z: 0 }, { x: 13, z: 0 }]), ['lake']); assert.deepEqual(ids([{ x: 0, z: -48 }, { x: 1, z: -48 }]), ['airport']);
  assert.deepEqual(ids([{ x: Math.cos(1.5) * 150, z: Math.sin(1.5) * 150 }, { x: Math.cos(1.5) * 151, z: Math.sin(1.5) * 151 }]), ['wind-farm']);
  assert.deepEqual(ids([{ x: 302, z: 0 }, { x: 303, z: 0 }]), ['turbine']); assert.deepEqual(ids([{ x: 0, z: 276 }, { x: 0, z: 277 }]), ['district:ARMY']);
});
ok('graph: boulevard lanes sit on the carriageways, the ring joins at a yield, cars reach the boulevard, the ring and the quarter', () => {
  const g = MB.graphFor(plan, { base: F.base, ring, turn: F.turn, i0: F.base.length });
  const J = F.junctions.map(j => ({ ...j, signal: true })).concat(g.junctions), streets = [...F.base, ...g.streets];
  const sim = TC.createSim({ streets, junctions: J, cap: 120, seed: 3 });
  const bl = sim.G.road.filter(l => l.street === g.idx.blvd); assert.equal(bl.length, 4, 'two lanes each way on the boulevard');
  for (const l of bl) { const k = (l.xs.length / 2) | 0, s = streets[g.idx.blvd], d = segD(l.xs[k], l.zs[k], s.a, s.b); assert.ok(Math.abs(d - MB.LANES_BLVD[l.li]) < .05, 'lane offset ' + d); }
  assert.equal(sim.G.road.filter(l => l.street === g.idx.inner).length, 4, 'two lanes each way on inner Market Street');
  const Jq = sim.G.juncs[sim.G.juncs.length - 1]; assert.equal(Jq.signal, false); assert.equal(Jq.stop, MB.BLVD.PAD_Q + 2.8);
  assert.ok(Jq.conns.filter(c => c.in.street === g.idx.ring).every(c => c.pri <= 2), 'ring traffic gives way to the boulevard');
  assert.ok(sim.G.road.some(l => l.street === g.idx.ring), 'ring lanes');
  const seen = new Set(); let red = 0;
  const sat = (a, b) => { let best = 1e9; for (const [ux, uz] of [[a.hx, a.hz], [-a.hz, a.hx], [b.hx, b.hz], [-b.hz, b.hx]]) { const pr = c => { const e = Math.abs(c.hx * ux + c.hz * uz) * c.len / 2 + Math.abs(-c.hz * ux + c.hx * uz) * c.w / 2, m = c.x * ux + c.z * uz; return [m - e, m + e]; }; const A = pr(a), B = pr(b), o = Math.min(A[1], B[1]) - Math.max(A[0], B[0]); if (o <= 0) return 0; best = Math.min(best, o); } return best; };
  let over = 0;
  for (let f = 0; f < 4800; f++) { sim.step(.05, { t: f * .05, hour: 17.5 }); if (f % 10 === 0) { const on = sim.cars.filter(c => c.on); for (const c of on) if (c.lane.street != null) seen.add(c.lane.street); for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) if (Math.abs(on[i].x - on[j].x) < 11 && Math.abs(on[i].z - on[j].z) < 11 && sat(on[i], on[j]) > .35) over++; } }
  assert.ok(over <= 2, 'overlaps ' + over);
  red = sim.st.redRuns; assert.equal(red, 0); assert.ok(sim.st.laneChanges > 0, 'lane changes on the boulevard');
  for (const k of ['link', 'blvd', 'inner', 'ring']) assert.ok(seen.has(g.idx[k]), 'traffic uses the ' + k);
  assert.ok(sim.cars.filter(c => c.on).every(c => c.wait < 60), 'no gridlock');
});
ok('dressing stations: trees and lamps stand on the median, never on the asphalt; minimap paths cover link, boulevard and ring', () => {
  const s = MB.stations({ x: 0, z: 0 }, { x: 100, z: 0 }, 12, 0); assert.ok(s.pts.length >= 8); assert.ok(s.pts.every(p => p.z === 0 && p.x >= 0 && p.x <= 100));
  assert.ok(MB.BLVD.MEDIAN + MB.BLVD.CURB <= MB.LANES_BLVD[1] - 1.25 + .01, 'median ends where the inner lane begins');
  const mp = MB.minimapPaths(plan, ring); assert.deepEqual(mp.map(p => p.kind), ['link', 'blvd', 'ring']);
});
ok('wiring: app.js imports the module, traffic.mjs waits for its plan, kill switch, sw precache, landmarks shared with the promoted districts', () => {
  const app = read('client/js/app.js'); assert.match(app, /import '\.\/market-boulevard\.mjs'/); assert.ok(app.indexOf("import './market-boulevard.mjs'") < app.indexOf("import './traffic.mjs'"));
  const tr = read('client/js/traffic.mjs'); assert.match(tr, /window\.__boulevard/); assert.match(tr, /BV\.graph\(i0\)/);
  const mb = read('client/js/market-boulevard.mjs'); assert.match(mb, /get\('boulevard'\) === '0'/); assert.match(mb, /LANDMARKS/); assert.match(mb, /__mmHooks/); assert.match(mb, /compileAsync/);
  for (const [re, what] of [[/\bU\.day\.value\s*=/, 'time of day'], [/\bS\.fog\b\s*=/, 'fog'], [/U\.(storm|wet)\.value\s*=/, 'weather']]) assert.ok(!re.test(mb), 'market-boulevard.mjs must not write ' + what);
  assert.ok(!/new THREE\.(Point|Spot)Light/.test(mb), 'no real-time lights after boot (take a light slot instead)');
  const sw = read('client/sw.js'); assert.match(sw, /'js\/market-boulevard\.mjs'/); assert.match(sw, /'js\/market-boulevard-core\.mjs'/);
  const mc = read('client/js/memes-circle.mjs'); assert.match(mc, /market = \{ roadEnd, road,/);
});
console.log(`market-boulevard-core: ${pass} checks passed`);
