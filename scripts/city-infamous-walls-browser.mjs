import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { CITY_CURB_FLEET, nearCityVehicle } from '../client/js/city-curb-fleet.mjs';
import { indexBoxes, isMapped, segmentBlocked } from '../client/js/city-layout-core.mjs';

const require = createRequire(import.meta.url);
const { WebSocket } = require('ws');
const origin = process.argv[2] || 'http://127.0.0.1:8382';
const shots = process.env.WALL_SHOTS || '/tmp/city-fight-walls';

function serverLayout() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/?mode=city');
    const timer = setTimeout(() => { ws.close(); reject(new Error('welcome layout missing')); }, 8000);
    ws.on('error', reject);
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.t !== 'w' || !m.fightLayout) return;
      clearTimeout(timer);
      ws.close();
      const view = m.fightLayout;
      view.index = indexBoxes(view.boxes);
      resolve(view);
    });
  });
}
async function waitForEco() {
  for (let i = 0; i < 40; i++) {
    try {
      const body = await fetch(origin + '/api/eco').then(r => r.json());
      if (body?.warm?.validated || (body?.ok && body.fixture === 'committed-city-snapshot')) return;
    } catch { /* the room is still opening */ }
    await new Promise(r => setTimeout(r, 1500));
  }
}
async function stableLayout() {
  await waitForEco();
  let previous = null, run = 0;
  for (let i = 0; i < 12; i++) {
    const next = await serverLayout();
    if (previous && previous.v === next.v && previous.boxes.length === next.boxes.length) {
      if (++run >= 2) return next;
    } else run = 0;
    previous = next;
    await new Promise(r => setTimeout(r, 1500));
  }
  return previous;
}
const view = await stableLayout();
let version = view.v;
const mapped = p => isMapped(view, p);
const cityBlocked = (a, b) => segmentBlocked(view.index, a, b);
const HARNESS = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/style.css">
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
const q=new URLSearchParams(location.search);
const x=Number(q.get('x')), z=Number(q.get('z'));
const C=new THREE.PerspectiveCamera(48,1,.1,1000);
C.position.set(x,9,z+30); C.lookAt(x,1,z); C.updateMatrixWorld();
window.__city={S:new THREE.Scene(),C,P:{pos:new THREE.Vector3(x,0,z),onGround:true},getMode:()=>'explore',isTour:()=>false,groundAt:()=>0,TIER:q.get('tier')||'low',MOBILE:matchMedia('(pointer:coarse)').matches};
window.__ready=true;
await import('/js/city.js');
</script>`;

function round1(n) { return Math.round(n * 10) / 10; }
function chain(from, to) {
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const n = Math.max(1, Math.ceil(dist / 2.8));
  const pts = [];
  for (let i = 1; i <= n; i++) pts.push({
    x: round1(from.x + (to.x - from.x) * i / n), y: 0,
    z: round1(from.z + (to.z - from.z) * i / n),
  });
  pts[pts.length - 1] = { x: round1(to.x), y: 0, z: round1(to.z) };
  return pts;
}
function wallLane(live) {
  for (const box of live.boxes) {
    if (Math.hypot(box.x, box.z - 52) < 140 || box.hx > 1.4 || box.district === 'street' || box.district === 'hub') continue;
    const west = { x: round1(box.x - box.hx - 0.7), y: 0, z: round1(box.z) };
    const east = { x: round1(box.x + box.hx + 0.7), y: 0, z: round1(box.z) };
    if (Math.hypot(west.x - east.x, west.z - east.z) > 4.5) continue;
    if (!mapped(west) || !mapped(east) || !cityBlocked(west, east)) continue;
    const around = [
      { x: west.x, y: 0, z: round1(box.z - box.hz - 1.2) },
      { x: east.x, y: 0, z: round1(box.z - box.hz - 1.2) },
      east,
    ];
    if (around.some(p => !mapped(p))) continue;
    if (cityBlocked(west, around[0]) || cityBlocked(around[0], around[1]) || cityBlocked(around[1], east)) continue;
    return { district: box.district, west, east, around, observer: { x: west.x, y: 0, z: round1(box.z + box.hz + 1.6) } };
  }
  throw new Error('no far building lane');
}
const inside = (p, d) => Math.hypot(p.x - d.x, p.z - d.z) <= d.r;

function crossLane(live) {
  // Sample the facing arcs rather than 16 compass points: market-dependent district
  // radii can leave a real, narrow crossing between samples on the committed map.
  const edge = (d, bearing) => [0.95, 0.97, 0.99].flatMap(scale =>
    Array.from({ length: 33 }, (_, i) => {
      const angle = bearing + (i - 16) * Math.PI / 96;
      return { x: round1(d.x + Math.cos(angle) * d.r * scale), y: 0,
        z: round1(d.z + Math.sin(angle) * d.r * scale) };
    }));
  for (const A of live.districts) for (const B of live.districts) {
    if (A.id >= B.id || Math.hypot(A.x - B.x, A.z - B.z) > Math.min(90, A.r + B.r + 4.5)) continue;
    if (Math.hypot(A.x, A.z - 52) < 100) continue;
    const bearing = Math.atan2(B.z - A.z, B.x - A.x);
    const a = edge(A, bearing), b = edge(B, bearing + Math.PI);
    for (const p of a) for (const q of b) {
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d > 4.5 || d < 1.2 || !inside(p, A) || inside(p, B) || !inside(q, B) || inside(q, A) ||
          !isMapped(live, p) || !isMapped(live, q) || segmentBlocked(live.index, p, q)) continue;
      return { A: A.id, B: B.id, p, q };
    }
  }
  throw new Error('no far cross-district lane for layout ' + live.v);
}
let wall = wallLane(view);
let cross = crossLane(view);
if (!mapped(wall.observer)) wall.observer = { x: wall.west.x, y: 0, z: round1(wall.west.z - 3.4) };
assert.equal(mapped(wall.observer), true);
function curbFixture(live) {
  for (const car of CITY_CURB_FLEET) {
    const curb = {
      x: round1(car.x + 2.15 * Math.cos(car.yaw)), y: 0,
      z: round1(car.z - 2.15 * Math.sin(car.yaw)),
    };
    if (nearCityVehicle(curb, car) && isMapped(live, curb)) return { car, curb };
  }
  assert.fail('a contested curb is on a mapped street');
}
let { car, curb } = curbFixture(view);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function session(mobile, x, z) {
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    viewport: mobile ? { width: 390, height: 660 } : { width: 900, height: 700 },
    isMobile: mobile, hasTouch: mobile,
  });
  await ctx.routeWebSocket(url => url.origin !== origin.replace(/^http/, 'ws'), socket => socket.close());
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== origin) return r.abort();
    if (u.pathname === '/__walls.html') return r.fulfill({ contentType: 'text/html', body: HARNESS });
    return r.continue();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const received = [];
  page.on('websocket', ws => {
    ws.on('framereceived', ({ payload }) => {
      try {
        const m = JSON.parse(payload);
        if (m.t === 'wanted' || m.t === 'w' || m.t === 'cv' || m.t === 's' || m.t === 'wanted-dialog') received.push(m);
      } catch { /* ignore non-json frames */ }
    });
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const q = new URLSearchParams({ citysrv: origin, x: String(x), z: String(z), tier: mobile ? 'low' : 'high' });
  await page.goto(origin + '/__walls.html?' + q, { waitUntil: 'domcontentloaded' });
  return { ctx, page, received, mobile, errors };
}
async function press(actor, name) {
  const button = actor.page.getByRole('button', { name, exact: true });
  if (actor.mobile) await button.tap(); else await button.click();
}
function holdsWall(live, lane) {
  const open = p => isMapped(live, p);
  const blocked = (a, b) => segmentBlocked(live.index, a, b);
  if (!open(lane.west) || !open(lane.east) || !blocked(lane.west, lane.east)) return false;
  if (lane.around.some(p => !open(p))) return false;
  if (blocked(lane.west, lane.around[0]) || blocked(lane.around[0], lane.around[1]) || blocked(lane.around[1], lane.east)) return false;
  return open(lane.observer);
}
function holdsCross(live, pair) {
  const open = p => isMapped(live, p);
  const d = Math.hypot(pair.p.x - pair.q.x, pair.p.z - pair.q.z);
  const A = live.districts.find(d => d.id === pair.A), B = live.districts.find(d => d.id === pair.B);
  return A && B && inside(pair.p, A) && !inside(pair.p, B) && inside(pair.q, B) && !inside(pair.q, A) &&
    d <= 4.5 && d >= 1.2 && open(pair.p) && open(pair.q) && !segmentBlocked(live.index, pair.p, pair.q);
}
async function place(actor, x, z) {
  const q = new URLSearchParams({ citysrv: origin, x: String(x), z: String(z), tier: actor.mobile ? 'low' : 'high' });
  actor.received.length = 0;
  await actor.page.goto(origin + '/__walls.html?' + q, { waitUntil: 'domcontentloaded' });
}
// Discovery can publish a new district after the snapshot. Follow the layout the
// room is enforcing now, and rejoin if this page's welcome is already stale.
async function adopt(specs, retarget) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await Promise.all(specs.map(s => s.actor.page.waitForFunction(() => Number.isInteger(window.__cityWanted?.layoutV), null, { timeout: 30000 })));
    const live = await serverLayout();
    const vs = await Promise.all(specs.map(s => s.actor.page.evaluate(() => window.__cityWanted.layoutV)));
    const moved = retarget(live);
    if (vs.every(v => v === live.v) && !moved) {
      version = live.v;
      console.log('layout settled v=' + version);
      return;
    }
    console.log('layout moved', JSON.stringify({ room: live.v, pages: vs, retargeted: moved }));
    await Promise.all(specs.map(s => place(s.actor, s.x(), s.z())));
  }
  throw new Error('fight layout did not settle on the derived lane');
}
async function optIn(actor) {
  try {
    await actor.page.waitForFunction(v => window.__cityWanted?.layoutV === v, version, { timeout: 30000 });
  } catch (err) {
    const state = await actor.page.evaluate(() => ({ v: window.__cityWanted?.layoutV ?? null, citywide: window.__cityWanted?.citywide ?? null })).catch(e => e.message);
    console.log('opt-in missed layout', version, JSON.stringify(state), actor.errors.slice(0, 4));
    throw err;
  }
  await actor.page.waitForTimeout(500);
  const originPose = await actor.page.evaluate(() => {
    const p = window.__city.P.pos;
    return { x: Math.round(p.x * 10) / 10, y: 0, z: Math.round(p.z * 10) / 10 };
  });
  await actor.page.evaluate(pose => window.__citySend({ t: 'wanted', op: 'street-start', origin: pose, layoutV: window.__cityWanted.layoutV }), originPose);
  await actor.page.waitForFunction(() => window.__cityWanted.active, null, { timeout: 8000 });
  const pose = await actor.page.evaluate(() => window.__cityWanted.streetPose);
  assert.ok(Math.hypot(pose.x - originPose.x, pose.z - originPose.z) < 0.45, 'same-spot entry');
  return pose;
}
async function walk(actor, points) {
  let at = await actor.page.evaluate(() => ({ x: window.__city.P.pos.x, y: 0, z: window.__city.P.pos.z }));
  for (const point of points) {
    for (const step of chain(at, point)) {
      await actor.page.evaluate(p => { window.__city.P.pos.set(p.x, 0, p.z); }, step);
      await actor.page.waitForFunction(p => {
        const s = window.__cityWanted.streetPose;
        return s && s.x === p.x && s.z === p.z;
      }, step, { timeout: 8000 });
    }
    at = point;
  }
}
const strikes = list => list.filter(m => m.t === 'wanted' && m.why === 'strike');
fs.mkdirSync(shots, { recursive: true });

try {
  console.log(JSON.stringify({ version, district: wall.district, west: wall.west, cross, curb }));
  const phone = await session(true, wall.west.x, wall.west.z);
  const rival = await session(false, wall.west.x, wall.west.z);
  const observer = await session(false, wall.observer.x, wall.observer.z);
  await adopt([
    { actor: phone, x: () => wall.west.x, z: () => wall.west.z },
    { actor: rival, x: () => wall.west.x, z: () => wall.west.z },
    { actor: observer, x: () => wall.observer.x, z: () => wall.observer.z },
  ], live => {
    if (holdsWall(live, wall)) return false;
    wall = wallLane(live);
    if (!isMapped(live, wall.observer)) wall.observer = { x: wall.west.x, y: 0, z: round1(wall.west.z - 3.4) };
    assert.equal(isMapped(live, wall.observer), true, 'observer spot stays on a mapped street');
    return true;
  });
  const phonePose = await optIn(phone);
  const rivalPose = await optIn(rival);
  assert.ok(Math.hypot(phonePose.x - rivalPose.x, phonePose.z - rivalPose.z) < 0.45);
  await observer.page.waitForFunction(v => window.__cityWanted?.layoutV === v, version);
  await observer.page.getByText('City streets · passive players are safe').waitFor();
  const observerId = observer.received.find(m => m.t === 'w').id;
  const rivalId = rival.received.find(m => m.t === 'w').id;
  await phone.page.evaluate(id => window.__citySend({ t: 'wanted', op: 'strike', target: id, layoutV: window.__cityWanted.layoutV, boxes: [] }), observerId);
  await phone.page.waitForTimeout(400);
  assert.equal(strikes(phone.received).some(m => m.id === observerId), false);
  assert.equal(await observer.page.getByRole('progressbar', { name: 'Shield' }).count(), 0);
  await observer.page.screenshot({ path: shots + '/passive-player-immune.png' });
  console.log('Far same-spot entry; passive observer at a far spot stayed immune');

  await walk(rival, wall.around);
  const before = strikes([...phone.received, ...rival.received]).length;
  const shield = () => rival.page.getByRole('progressbar', { name: 'Shield' }).evaluate(el => Number(el.value));
  await phone.page.waitForFunction(() => [...document.querySelectorAll('.bc-wanted-strike')].some(b => b.textContent === 'Attack' && b.dataset.ready === 'false'));
  const shieldBefore = await shield();
  await phone.page.evaluate(id => window.__citySend({ t: 'wanted', op: 'strike', target: id, layoutV: window.__cityWanted.layoutV, boxes: [] }), rivalId);
  await phone.page.waitForTimeout(400);
  assert.equal(strikes([...phone.received, ...rival.received]).length, before);
  assert.equal(await shield(), shieldBefore);
  await rival.page.screenshot({ path: shots + '/wall-blocked-hit-refused.png' });
  console.log('Far ' + wall.district + ' building refused the hit');
  await Promise.all([phone.ctx.close(), rival.ctx.close(), observer.ctx.close()]);

  const east = await session(true, cross.p.x, cross.p.z);
  const west = await session(false, cross.p.x, cross.p.z);
  const watch = await session(false, cross.q.x, cross.q.z);
  await adopt([
    { actor: east, x: () => cross.p.x, z: () => cross.p.z },
    { actor: west, x: () => cross.p.x, z: () => cross.p.z },
    { actor: watch, x: () => cross.q.x, z: () => cross.q.z },
  ], live => {
    if (holdsCross(live, cross)) return false;
    cross = crossLane(live);
    return true;
  });
  await optIn(east);
  await optIn(west);
  await watch.page.waitForFunction(v => window.__cityWanted?.layoutV === v, version);
  await watch.page.getByText('City streets · passive players are safe').waitFor();
  const westId = west.received.find(m => m.t === 'w').id;
  await walk(west, [cross.q]);
  let landed = false;
  for (let i = 0; i < 6 && !landed; i++) {
    await east.page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Attack' && b.dataset.ready === 'true'));
    await press(east, 'Attack');
    const until = Date.now() + 1800;
    while (Date.now() < until) {
      const text = await west.page.locator('.bc-wanted-status').textContent().catch(() => '');
      if (text === 'A rival hit you') { landed = true; break; }
      await west.page.waitForTimeout(80);
    }
  }
  assert.equal(landed, true, 'cross-district strike');
  await west.page.screenshot({ path: shots + '/cross-district-hit-lands.png' });
  assert.ok(strikes(west.received).some(m => m.id === westId));
  console.log('Far cross-district hit ' + cross.A + ' to ' + cross.B);
  await Promise.all([east.ctx.close(), west.ctx.close(), watch.ctx.close()]);

  const driver = await session(true, curb.x, curb.z);
  const other = await session(false, curb.x, curb.z);
  await adopt([
    { actor: driver, x: () => curb.x, z: () => curb.z },
    { actor: other, x: () => curb.x, z: () => curb.z },
  ], live => {
    if (isMapped(live, curb)) return false;
    ({ car, curb } = curbFixture(live));
    return true;
  });
  await optIn(driver);
  await optIn(other);
  const driverId = driver.received.find(m => m.t === 'w').id;
  const otherId = other.received.find(m => m.t === 'w').id;
  await Promise.all([driver, other].map(a => a.page.evaluate(id => window.__citySend({ t: 'cv', op: 'claim', id }), car.id)));
  await driver.page.waitForTimeout(700);
  const claims = [...driver.received, ...other.received].filter(m => m.t === 'cv' && m.id === car.id && (m.op === 'granted' || m.op === 'denied'));
  const granted = claims.filter(m => m.op === 'granted');
  assert.equal(granted.length, 1);
  assert.ok(claims.some(m => m.op === 'denied'));
  const winner = driver.received.includes(granted[0]) ? driver : other;
  const loser = winner === driver ? other : driver;
  const winnerId = winner === driver ? driverId : otherId;
  const loserId = loser === driver ? driverId : otherId;
  await press(winner, 'Stand down');
  await winner.page.waitForFunction(() => !window.__cityWanted.active);
  const leave = [...winner.received].reverse().find(m => m.t === 'wanted' && m.why === 'leave' && m.id === winnerId);
  assert.ok(Math.hypot(leave.pos.x - curb.x, leave.pos.z - curb.z) < 0.6);
  const stayed = await winner.page.evaluate(() => [window.__city.P.pos.x, window.__city.P.pos.y, window.__city.P.pos.z]);
  assert.ok(Math.hypot(stayed[0] - curb.x, stayed[2] - curb.z) < 0.6);
  let after;
  for (let i = 0; i < 40; i++) {
    after = [...loser.received].reverse().find(m => m.t === 's' && Array.isArray(m.wanted) && m.wanted.some(r => r[0] === loserId && r[4] >= 1) && !m.wanted.some(r => r[0] === winnerId));
    if (after) break;
    await new Promise(r => setTimeout(r, 50));
  }
  assert.ok(after, 'stand down cleared only the claimant');
  console.log('One curb winner; stand down stayed at the curb and cleared only that heat');
} finally { await browser.close(); }
