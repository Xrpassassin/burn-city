// Seated traffic occupants + carjack animations (Dec 28, 2026): node client/js/traffic-occupants-core.test.mjs
// Covers: who sits in each car (deterministic, per-style seat limits, wire round trip), the real baked bodies decode
// (both LODs, budgets), tinted cabins on all street-fleet bodies (band triangles own their vertices, no body triangle
// touched), the jack / fight-back / exit choreography beats and their line-up with the server's knock-out time,
// the server taking the jacker's occupants (same driver model on the shared knock-out, passenger count, exit
// broadcast, late-joiner style), and the wiring / kill switches.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as O from './traffic-occupants-core.mjs';
import * as K from './carjack-core.mjs';
import { decodeStreetFleet, cabinGlass, streetFleetStyle } from './traffic-art.mjs';
const here = p => new URL(p, import.meta.url);
const read = p => readFileSync(here(p), 'utf8');
const buf = p => { const b = readFileSync(here(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
let n = 0; const test = (name, f) => { f(); n++; console.log('ok -', name); };

test('ambient occupants remain during a pending held car; disappear only when that ambient car leaves render eligibility', () => {
  const car={on:true,type:0,col:0x112233};
  assert.equal(O.ambientOccupantsVisible(car),true);
  assert.equal(O.ambientOccupantsVisible({...car,jackHeld:{s:0,d:0}}),true,'local braking is not a server handoff');
  for (const hidden of [{on:false},{noOccupants:true},{spec:{type:0}},{sharedTraffic:true}]) {
    assert.equal(O.ambientOccupantsVisible({...car,...hidden}),false,'do not add duplicate bodies to a removed, separately driven, or canonical vehicle');
  }
});

test('jack passenger presentation only: exact front/rear until bail, never a driver or stale shared seat', () => {
  for (let style=0;style<10;style++) {
    const car={publicId:'j1',on:true,jack:true,spec:{},driver:7,parked:false};
    const occ=O.cleanOccupants([3,1,2],style),scene={id:'j1',car,by:7,mode:'flee',occ,style,done:false,pax:false};
    const expected=O.occupantSeats(occ,style).filter(s=>s.role!=='driver');
    assert.deepEqual(O.jackPassengerSeats(scene,car),expected.length?expected:null);
    for (const mine of [true,false]) assert.deepEqual(O.jackPassengerSeats({...scene,mine},car),expected.length?expected:null,'observer and local receive the same seat transforms');
    for (const mode of ['yank','fight']) assert.deepEqual(O.jackPassengerSeats({...scene,mode},car),expected.length?expected:null);
    for (const end of [{pax:true},{done:true},{mode:'empty'},{id:'j2'},{by:9},{car:{...car}}]) assert.equal(O.jackPassengerSeats({...scene,...end},car),null);
    for (const end of [{on:false},{driver:0},{parked:true},{noOccupants:true},{sharedTraffic:true},{jack:false},{spec:null}]) {
      const stale={...car,...end};assert.equal(O.jackPassengerSeats({...scene,car:stale},stale),null);
    }
    assert.equal(O.jackPassengerSeats(null,car),null);
  }
});

test('occupant plans: deterministic, a driver always, 0–2 passengers within each style\'s seats', () => {
  const counts = [0, 0, 0];
  for (let style = 0; style < 10; style++) for (let i = 0; i < 400; i++) {
    const car = { i, col: 0x112233 * (i % 7), type: style > 7 ? (style === 8 ? 0 : 4) : style };
    const a = O.occupantPlan(car, style), b = O.occupantPlan({ ...car }, style);
    assert.deepEqual(a, b);
    assert.ok(Number.isInteger(a.driver) && a.driver >= 0 && a.driver < O.OCCUPANT_MODELS.length);
    assert.ok(a.pax.length <= O.OCCUPANT_SEATS[style][4], 'never more people than seats');
    if (style === 6 || style === 7) assert.equal(a.pax.length, 0, 'trucks / buses: driver only');
    counts[a.pax.length]++;
    const seats = O.occupantSeats(a, style);
    assert.equal(seats[0].role, 'driver'); assert.ok(seats[0].x > 0, 'driver on the left (local +x)');
    if (seats[1]) assert.ok(seats[1].x < 0, 'front passenger on the right');
    assert.ok(seats.length >= 1 && seats.length <= 3);
    assert.deepEqual(O.cleanOccupants(O.occupantsWire(a), style), a, 'wire round trip');
    // low tier: two models only
    assert.ok(O.occupantPlan(car, style, 2).driver < 2 && O.occupantPlan(car, style, 2).pax.every(k => k < 2));
  }
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > 0, 'mostly lone drivers, sometimes 1–2 passengers ' + counts);
  assert.equal(O.cleanOccupants([9], 0), null); assert.equal(O.cleanOccupants([0, 1, 2, 3], 0), null); assert.equal(O.cleanOccupants('x'), null);
  assert.deepEqual(O.cleanOccupants([1, 2, 3], 3), { driver: 1, pax: [2] }, 'a pickup seats one passenger');
});

test('baked bodies: both LODs decode, near textured + far vertex-coloured, sizes within budget', () => {
  const parts = O.decodeOccupants(buf('../assets/traffic/occupants.bin'));
  assert.equal(parts.length, O.OCCUPANT_MODELS.length);
  for (const p of parts) {
    const tris = p.indices.length / 3, far = p.far.indices.length / 3;
    assert.ok(tris > 600 && tris < 3600, p.id + ' near tris ' + tris);
    assert.ok(far > 150 && far <= 360, p.id + ' far tris ' + far);
    assert.ok(p.uvs.every(v => v >= 0 && v <= 1));
    let ymin = 9, ymax = -9; for (let i = 1; i < p.positions.length; i += 3) { ymin = Math.min(ymin, p.positions[i]); ymax = Math.max(ymax, p.positions[i]); }
    assert.ok(ymax > 1.1 && ymax < 1.6, p.id + ' seated head height ' + ymax);
    assert.ok(p.hipY > .5 && p.hipY < .85);
  }
  for (const [tier, b] of Object.entries(O.OCCUPANT_BUDGET)) {
    assert.ok(b.nearCap <= b.cap && b.near < b.range);
    const worst = b.nearCap * 3200 + (b.cap - b.nearCap) * 330 * b.models;
    assert.ok(worst < (tier === 'low' ? 30000 : 90000), tier + ' worst-case triangles ' + worst);
  }
  assert.ok(O.OCCUPANT_BUDGET.low.models === 2 && O.OCCUPANT_BUDGET.low.cap <= 16);
  assert.throws(() => O.decodeOccupants(new ArrayBuffer(8)));
  const bad = buf('../assets/traffic/occupants.bin').slice(0); new DataView(bad).setUint32(4, 1, true); assert.throws(() => O.decodeOccupants(bad));
});

test('tinted cabins: every street-fleet body gets see-through glass; band triangles own their vertices', () => {
  const fleet = decodeStreetFleet(buf('../assets/traffic/street-fleet.bin'));
  fleet.forEach((raw, type) => {
    const g = cabinGlass(raw);
    assert.ok(g.band && g.tinted > 10, 'type ' + type + ' has a tinted band');
    const nv = g.paint.length;
    assert.equal(g.positions.length, nv * 3); assert.equal(g.band.length, nv * 4); assert.ok(nv < 65536);
    // the original vertices / triangles of the body that are not glass keep a zero band
    const inBand = new Uint8Array(nv);
    for (let t = 0; t < g.indices.length; t += 3) {
      const v = [g.indices[t], g.indices[t + 1], g.indices[t + 2]], b = v.map(i => g.band[i * 4 + 1] > 0);
      assert.ok(b.every(x => x === b[0]), 'no triangle mixes band and body vertices (type ' + type + ')');
      if (b[0]) for (const i of v) inBand[i] = 1;
    }
    for (let t = 0; t < g.indices.length; t += 3) if (!inBand[g.indices[t]]) for (let j = 0; j < 3; j++) assert.equal(inBand[g.indices[t + j]], 0);
    // the roof stays solid: no band triangle faces straight up
    assert.ok(g.glassBand[1] <= Math.max(...raw.positions.filter((_, i) => i % 3 === 1)) + .01);
  });
  // closed-cabin bodies (sedan, pickup, taxi) open their painted greenhouse block too
  for (const t of [0, 3, 5]) { const g = cabinGlass(fleet[t]); let painted = 0; for (let i = 0; i < g.paint.length; i++) if (g.band[i * 4 + 1] > 0 && g.paint[i]) painted++; assert.ok(painted > 0, 'type ' + t); }
  assert.equal(streetFleetStyle({ spec: {}, type: 0, artStyle: 8 }), 8, 'a jacked car keeps its traffic body');
  assert.equal(streetFleetStyle({ spec: {}, type: 4 }), 4);
});

test('choreography: flee / yank / fight-back beats line up with the server knock-out; exit opens and shuts the door', () => {
  const at = (m, t) => K.jackChoreo(m, t);
  // flee: seated at 0 (same pose as the bake), door opens, out, player seated by the end
  assert.deepEqual([at('flee', 0).exit, at('flee', 0).rise, at('flee', 0).seat], [0, 0, 0]);
  assert.ok(at('flee', .5).door > .9 && at('flee', 1.0).exit > .9 && at('flee', K.JACK_ANIM.seat).seat === 1 && at('flee', K.JACK_ANIM.seat).done);
  assert.ok(at('flee', K.JACK_ANIM.seat).door < .01, 'door shut behind the player');
  // yank: dragged out and down before the shared knock-out lands
  const yk = K.jackFallMs('yank') / 1000; assert.ok(at('yank', yk).fall > .9 && at('yank', .4).flail > .5);
  // fight: out, square up, swing (I get rocked), I punch back, they drop at the server's fall time, then I take the seat
  const F = at('fight', 0); assert.equal(F.myPunch, 1.35);
  assert.ok(at('fight', .9).windup > .5 && at('fight', 1.12).punch > .9 && at('fight', 1.2).recoil > .5);
  assert.ok(at('fight', 1.3).fall === 0 && at('fight', K.JACK_ANIM.fightFall).fall > .8, 'drops after my punch, by the server fall time');
  assert.ok(at('fight', 1.9).seat === 0 && at('fight', 2.85).seat === 1 && at('fight', K.JACK_ANIM.fight).done && at('fight', K.JACK_ANIM.fight).door < .01);
  assert.equal(K.jackLength('fight'), K.JACK_ANIM.fight); assert.equal(K.jackLength('flee'), K.JACK_ANIM.seat);
  assert.equal(K.jackFallMs('fight'), 1900); assert.equal(K.jackFallMs('flee'), Math.round(K.JACK_ANIM.seat * 800));
  // driver root: seated = the occupant seat exactly, then out past the door
  const seat = O.OCCUPANT_SEATS[0], r0 = K.driverRoot(seat, 1.8, at('flee', 0), 'flee');
  assert.deepEqual([r0.x, r0.y, r0.z, r0.fold], [seat[0], seat[1], seat[2], 1]);
  const r1 = K.driverRoot(seat, 1.8, at('flee', K.JACK_ANIM.seat), 'flee'); assert.ok(r1.x > 1.8 && Math.abs(r1.y) < 1e-6 && r1.fold === 0);
  const rf = K.driverRoot(seat, 1.8, at('fight', 2), 'fight'); assert.ok(rf.x > .9 && rf.x < 2, 'the fighter stands at the door');
  // exit
  const e0 = K.exitChoreo(0), e1 = K.exitChoreo(.5), e2 = K.exitChoreo(K.JACK_ANIM.exit);
  assert.ok(e0.door === 0 && e1.door > .9 && e2.door < .02 && e2.out === 1 && e2.rise === 1 && e2.done);
});

test('server: the jacker\'s occupants ride the jack (same driver model knocked out), exit is broadcast, rows keep the style', () => {
  const require = createRequire(import.meta.url);
  const { makeCarjack } = require('../../server/city-carjack.js');
  const sent = [], downs = [], clients = new Map(), c = { id: 7, seen: true, posAt: Date.now(), md: 'w', x: 6.2, z: 52 };
  clients.set(7, c);
  const W = { carjack: () => true, position: () => c };
  const cj = makeCarjack({ clients, wanted: () => W, broadcast: m => sent.push(m), npcKo: () => ({ forceDown: (_, o) => { downs.push(o); return true; } }) });
  const now = Date.now(); c.posAt = now;
  // a moving car (yank): the driver always ends up on the road
  const r = cj.jack(c, { op: 'jack', x: 6.2, z: 54.5, yaw: 0, ty: 0, col: 0x123456, v: 5, oc: [2, 1, 3], st: 5 }, now), id = r.ok ? r.id : null;
  assert.ok(id, 'got a knock-out jack');
  const m = sent.filter(x => x.op === 'jack').at(-1);
  assert.deepEqual(m.oc, [2, 1, 3]); assert.equal(m.st, 5); assert.equal(m.pa, 2);
  const d = downs.at(-1); assert.equal(d.model, O.OCCUPANT_MODELS[2], 'the body on the road is the driver who sat there');
  assert.equal(d.at - m.at, K.jackFallMs(m.mode));
  const row = cj.snapshot().find(r => r[0] === id); assert.equal(row[8], 5); assert.equal(K.decodeRow(row).st, 5);
  assert.ok(cj.release(7)); assert.deepEqual(sent.at(-1).op === 'exit' && [sent.at(-1).id, sent.at(-1).by], [id, 7]);
  // junk occupants are ignored (server plan stands)
  assert.equal(K.cleanJackRequest({ op: 'jack', x: 1, z: 1, yaw: 0, ty: 0, v: 0, oc: [7, 'x'] }).oc, undefined);
});

test('wiring: traffic draws the occupants + tinted glass, carjack uses the rigs, flags, sw shell', () => {
  const tr = read('./traffic.mjs'), cj = read('./carjack.mjs'), an = read('./carjack-anim.mjs'), oc = read('./traffic-occupants.mjs'), lo = read('./city-loaners.mjs'), sw = read('../sw.js'), nk = read('./npc-takedown.mjs');
  assert.match(tr, /import\('\.\/traffic-occupants\.mjs'\)/); assert.match(tr, /seated\.add\(car,m4,streetFleetStyle\(car\)/); assert.match(tr, /seated\?\.commit\(\)/);
  assert.match(tr, /cabinGlass\(raw\)/); assert.match(tr, /cabinGlassGLSL/); assert.match(tr, /street-tint-/);
  assert.match(oc, /compileAsync/); assert.match(an, /compileAsync/); assert.match(an, /SkeletonUtils/);
  assert.doesNotMatch(oc + an, /PointLight|SpotLight|new THREE\.\w*Light\(/, 'no new lights');
  assert.match(cj, /import\('\.\/carjack-anim\.mjs'\)/); assert.match(cj, /exited: \(car, to\) => startExit/); assert.match(cj, /op === 'exit'/);
  assert.match(cj, /oc: occupantsWire\(planOf\(car\)\), st: styleOf\(car\)/);
  // a remote jack whose body is still loading attaches it when ready (not only in the first 0.2 s); all bodies preload
  assert.match(cj, /if \(rigs\.ready\(id\)\) \{ s\.actor = rigs\.acquire\(id\)/); assert.match(cj, /OCCUPANT_MODELS\.reduce\(\(p, id\) => p\.then\(\(\) => rigs\.prepare\(id\)\)/);
  assert.doesNotMatch(cj, /actorTried/);
  assert.match(lo, /window\.__carjack\?\.exited\?\.\(active,cPos\)/); assert.match(nk, /melee\(hit = true\)/);
  assert.ok(sw.includes("'js/traffic-occupants-core.mjs'"));
  assert.equal(O.occupantsOn(''), true); assert.equal(O.occupantsOn('?occupants=0'), false); assert.equal(O.occupantsOn('?caranim=0'), false); assert.equal(O.occupantsOn('?carjack=0'), true);
});
console.log(`\n${n} passed`);
