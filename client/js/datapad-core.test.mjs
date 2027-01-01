// node client/js/datapad-core.test.mjs — datapad rules + the Burn Station area (points reachable, tour, tracker, bearing) + wiring
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from './datapad-core.mjs';
import { SYSTEMS, STATIONS } from '../space/gof-core.mjs';
import { OBJECTIVES, objectives, newSaga } from '../space/saga-core.mjs';
import { createNav, nearestFit, reachable, datapadArea, STATION_POINTS, promptAt, SPAWN } from './burn-station-core.mjs';
const nav = createNav(JSON.parse(fs.readFileSync(new URL('../assets/space/burn-station/burn-station-nav.json', import.meta.url), 'utf8')));
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

const area = D.registerArea(datapadArea());
assert.equal(D.getArea('burn-station'), area);
assert.throws(() => D.registerArea({ id: 'x' }));
for (const k of ['market', 'hangar', 'board', 'cantina', 'crew', 'exit']) assert.ok(area.points.some(p => p.kind === k), 'labels a ' + k);
// every terminal point has a reachable standing spot within prompt range on its deck
const from = { 0: [SPAWN.x, SPAWN.z], 1: [-6.97, 14.5], 2: [-6.97, 14.5] };
for (const p of STATION_POINTS) {
  const f = nearestFit(nav, p.level, p.x, p.z, .34, 2); assert.ok(f, p.id + ' fits'); assert.ok(Math.hypot(f.x - p.x, f.z - p.z) < 2.2, p.id + ' in prompt range');
  assert.ok(reachable(nav, p.level, ...from[p.level]).has2(f.x, f.z), p.id + ' reachable from the lift/spawn');
  assert.equal(promptAt(nav, { level: p.level, x: f.x, z: f.z }, [], STATION_POINTS).point, p.id);
}
for (const L of area.levels) for (const p of area.points.filter(q => q.level === L.id)) assert.ok(p.x >= L.bounds.x0 && p.x <= L.bounds.x1 && p.z >= L.bounds.z0 && p.z <= L.bounds.z1, p.id + ' inside map bounds');
// map fit round-trips and taps pick the nearest point
const L1 = area.levels[1], fit = D.mapFit(L1.bounds, 520, 374, 14), m = area.points.find(p => p.id === 'market'), q = fit.to(m.x, m.z);
const back = fit.from(q.u, q.v); assert.ok(Math.abs(back.x - m.x) < 1e-9 && Math.abs(back.z - m.z) < 1e-9);
assert.equal(D.pickPoint(area.points, 1, fit, q.u + 4, q.v - 3).id, 'market');
assert.equal(D.pickPoint(area.points, 1, fit, 2, 2), null);
// bearing: forward = (sin yaw, -cos yaw)
assert.ok(Math.abs(D.bearing({ x: 0, z: 0, yaw: 0 }, { x: 0, z: -5 })) < 1e-9);
assert.ok(Math.abs(D.bearing({ x: 0, z: 0, yaw: 0 }, { x: 5, z: 0 }) - Math.PI / 2) < 1e-9);
const gd = D.guide({ level: 0, x: 0, z: 0, yaw: 0 }, { ...m }, () => ({ x: -6.97, z: 14.5 })); assert.equal(gd.via, 'lift');
// tour: market -> board -> meet Sela (done by saga state, not by walking)
assert.equal(D.tourStep(area, 0).id, 'market');
let k = D.advanceTour(area, 0, { level: 1, x: m.x + .5, z: m.z }); assert.equal(k, 1);
assert.equal(D.advanceTour(area, 1, { level: 1, x: m.x, z: m.z }), 1);
const b = area.points.find(p => p.id === 'board'); k = D.advanceTour(area, 1, { level: 2, x: b.x, z: b.z }); assert.equal(k, 2);
const sela = area.points.find(p => p.id === 'crew:sela'); assert.equal(D.advanceTour(area, 2, { level: 2, x: sela.x, z: sela.z }), 2, 'Sela step needs the conversation');
assert.equal(D.advanceTour(area, 2, { level: 2, x: 0, z: 0 }, { sela: true }), 3); assert.equal(D.tourStep(area, 3), null);
// tracker priority
assert.equal(D.trackerLine({ tour: D.tourStep(area, 0), saga: [{ main: true, text: 'x', kind: 'talk' }] }).kind, 'tour');
assert.equal(D.trackerLine({ saga: [{ main: true, text: 'Talk', kind: 'talk', npc: 'sela', mission: { title: 'M' } }] }).point, 'crew:sela');
assert.equal(D.trackerLine({ saga: [{ main: true, kind: 'done', text: '' }], missions: [{ title: 'Job', ready: true }] }).text, 'Turn in: Job');
assert.equal(D.trackerLine({}), null);
// wiring: kill switch, M key, 44 px targets, interior + space hooks, sw precache
const pad = read('./datapad.mjs'), inter = read('./burn-station-interior.mjs'), gof = read('../space/gof.mjs'), sw = read('../sw.js');
assert.match(pad, /get\('datapad'\) !== '0'/); assert.match(pad, /KeyM/); assert.match(pad, /min-height:44px/);
assert.match(inter, /registerArea\(datapadArea\(\)\)/); assert.match(inter, /pad\.setContext/); assert.match(gof, /registerArea\(\{ id: 'galaxy'/);
for (const f of ['js/datapad-core.mjs', 'js/datapad.mjs', 'space/gof.mjs', 'space/gof-core.mjs', 'space/saga-core.mjs', 'space/gof-ui.mjs', 'space/gof-net.mjs', 'space/space-mmo.mjs']) assert.ok(sw.includes(`'${f}'`), 'sw precaches ' + f);
// NPC glitch fix stays in: no in-view swaps, damped yaw, models shown only once mounted
assert.match(inter, /npcFrustum\.containsPoint/); assert.match(inter, /cm\.yawS \+= dy/); assert.match(inter, /defaultAvatar\?\.ready/);
console.log('datapad-core: all passed');

// The story guide is navigation-only and never trusts client text/coordinates.
const story = (obj, system, ore = 0) => ({ system, cargo: ore ? { ore } : {}, saga: { obj, objectives: objectives({ ...newSaga(), obj }) } });
const data = { systems: SYSTEMS, stations: STATIONS, objectives: OBJECTIVES };
const plot = (obj, system, ore = 0, opts = {}) => D.storyLeg(story(obj, system, ore), system, { ...data, ...opts })?.waypoint;
for (const system of Object.keys(SYSTEMS)) {
  for (const o of ['m1','m1_dax','m5']) assert.equal(plot(o, system), system === 'burn' ? 'burn-station' : 'gof:gate:burn');
  assert.equal(plot('m2', system), system === 'ashfall' ? 'gof:st:ashfall-rig' : 'gof:gate:ashfall');
  assert.equal(plot('m2_ore', system, 5), system === 'ashfall' ? 'gof:field' : 'gof:gate:ashfall');
  assert.equal(plot('m2_ore', system, 6), system === 'ashfall' ? 'gof:st:ashfall-rig' : 'gof:gate:ashfall');
  assert.equal(plot('m3', system), system === 'crimson' ? 'gof:saga' : 'gof:gate:crimson');
  assert.equal(plot('m4', system), system === 'crimson' ? 'gof:st:redline' : 'gof:gate:crimson');
  assert.equal(plot('done', system), undefined);
  assert.equal(plot('m1', system, 0, { stationEnabled:false }), undefined);
}
assert.equal(D.storyLeg(null, 'burn', data), null);
assert.equal(D.storyLeg(story('m2','burn'), 'ashfall', data), null);
assert.equal(D.storyLeg(story('m2','bogus'), 'bogus', data), null);
assert.equal(D.storyLeg({ ...story('m2','burn'), saga:{ obj:'m2', objectives:[{id:'m2_ore',main:true}] } }, 'burn', data), null);
assert.equal(D.storyLeg({ ...story('m2_ore','ashfall'), cargo:{ore:-1} }, 'ashfall', data), null);
assert.equal(D.storyLeg({ ...story('m2_ore','ashfall'), cargo:{ore:'6'} }, 'ashfall', data), null);
assert.equal(D.storyLeg({ ...story('m2_ore','ashfall'), cargo:null }, 'ashfall', data), null);
assert.equal(D.storyLeg(story('m2','burn'), 'burn', { ...data, systems:{...SYSTEMS,burn:{...SYSTEMS.burn,gates:{}}} }), null);
const immutable = story('m2','burn'), beforePlot = JSON.stringify(immutable);
assert.deepEqual(D.storyLeg(immutable, 'burn', data), { objective:'m2', waypoint:'gof:gate:ashfall', label:'Ashfall Belt gate' });
assert.equal(JSON.stringify(immutable), beforePlot);
console.log('read-only story routes: all canonical legs, disabled/malformed/stale receipts and ore threshold passed');

function loyaltyView(system, side, obj = 'done', recruited = true) {
  const saga = newSaga();
  Object.assign(saga, { obj, side });
  saga.comp.recruited = recruited;
  return { system, saga: { ...saga, objectives: objectives(saga) } };
}
const track = v => D.trackerLine({ saga: v.saga.objectives });
for (const system of Object.keys(SYSTEMS)) {
  const offer = loyaltyView(system, 'l_offer'), go = loyaltyView(system, 'l_go');
  const before = JSON.stringify([offer, go]);
  assert.equal(track(offer).point, 'crew:dax');
  assert.equal(track(go).text, OBJECTIVES.l_go.text);
  assert.equal(D.storyLeg(offer, system, data).waypoint, system === 'burn' ? 'burn-station' : 'gof:gate:burn');
  assert.equal(D.storyLeg(offer, system, { ...data, stationEnabled:false })?.waypoint,
    system === 'burn' ? undefined : 'gof:gate:burn');
  assert.deepEqual(D.storyLeg(go, system, data), { objective:'l_go',
    waypoint:system === 'crimson' ? 'gof:saga' : 'gof:gate:crimson',
    label:system === 'crimson' ? "Lio's recorder" : 'Crimson Veil gate' });
  assert.equal(JSON.stringify([offer, go]), before);
  const active = loyaltyView(system, 'l_go', 'm3');
  assert.deepEqual(D.storyLeg(active, system, data), D.storyLeg(story('m3', system), system, data));
  assert.deepEqual(track(active), track(story('m3', system)));
  for (const v of [loyaltyView(system, 'l_done'), loyaltyView(system, 'l_go', 'done', false)]) {
    assert.equal(track(v), null);
    assert.equal(D.storyLeg(v, system, data), null);
  }
}
const stale = loyaltyView('burn', 'l_go');
assert.equal(D.storyLeg(stale, 'ashfall', data), null);
assert.equal(D.storyLeg(stale, 'burn', { ...data, systems:{ ...SYSTEMS, burn:{ ...SYSTEMS.burn, gates:{} } } }), null);
delete stale.saga.comp;
assert.equal(D.storyLeg(stale, 'burn', data), null);
stale.saga.comp = { recruited:true };
stale.saga.side = 'l_offer';
assert.equal(D.storyLeg(stale, 'burn', data), null);
console.log('Dax loyalty tracker, route priority, stale receipts and disabled destinations passed');
