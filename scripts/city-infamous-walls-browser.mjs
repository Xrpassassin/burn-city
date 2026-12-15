import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { CITY_CURB_FLEET, nearCityVehicle } from '../client/js/city-curb-fleet.mjs';
const require = createRequire(import.meta.url);
const { LAYOUT, FIGHT } = require('../server/city-blockers.js');

const origin = process.argv[2] || 'http://127.0.0.1:8382';
const shots = process.env.WALL_SHOTS || '/tmp/city-fight-walls';
const HARNESS = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/style.css">
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
const x=Number(new URLSearchParams(location.search).get('x'));
const z=Number(new URLSearchParams(location.search).get('z')||54);
const C=new THREE.PerspectiveCamera(48,1,.1,1000);
C.position.set(x,9,z+30); C.lookAt(x,1,z); C.updateMatrixWorld();
window.__city={S:new THREE.Scene(),C,P:{pos:new THREE.Vector3(x,0,z),onGround:true},getMode:()=>'explore',isTour:()=>false,groundAt:()=>0,TIER:'low',MOBILE:matchMedia('(pointer:coarse)').matches};
window.__ready=true;
await import('/js/city.js');
</script>`;

function chain(from, to) {
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const n = Math.max(1, Math.ceil(dist / 2.8));
  const pts = [];
  for (let i = 1; i <= n; i++) pts.push({
    x: Math.round((from.x + (to.x - from.x) * i / n) * 10) / 10,
    y: 0,
    z: Math.round((from.z + (to.z - from.z) * i / n) * 10) / 10,
  });
  pts[pts.length - 1] = { x: Math.round(to.x * 10) / 10, y: 0, z: Math.round(to.z * 10) / 10 };
  return pts;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function session(mobile, x, z = 54) {
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    viewport: mobile ? { width: 390, height: 660 } : { width: 900, height: 700 },
    isMobile: mobile, hasTouch: mobile,
  });
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== origin) return r.abort();
    if (u.pathname === '/__walls.html') return r.fulfill({ contentType: 'text/html', body: HARNESS });
    return r.continue();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const received = [];
  page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
    try {
      const m = JSON.parse(payload);
      if (m.t === 'wanted' || m.t === 'w' || m.t === 'cv' || m.t === 's') received.push(m);
    } catch { /* ignore non-json frames */ }
  }));
  page.on('pageerror', e => console.warn('Page warning:', e.message));
  const q = new URLSearchParams({ citysrv: origin, x: String(x), z: String(z) });
  await page.goto(origin + '/__walls.html?' + q, { waitUntil: 'domcontentloaded' });
  return { ctx, page, received, mobile };
}
async function press(actor, name) {
  const b = actor.page.getByRole('button', { name, exact: true });
  if (actor.mobile) await b.tap(); else await b.click();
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
const car = CITY_CURB_FLEET[0];
const curb = {
  x: Math.round((car.x + 2.15 * Math.cos(car.yaw)) * 10) / 10,
  y: 0,
  z: Math.round((car.z - 2.15 * Math.sin(car.yaw)) * 10) / 10,
};
await import('node:fs').then(fs => fs.mkdirSync(shots, { recursive: true }));

try {
  assert.equal(nearCityVehicle(curb, car), true);
  const [phone, rival, observer] = await Promise.all([session(true, 4), session(false, 4), session(false, 6)]);
  await Promise.all([phone, rival, observer].map(a => a.page.waitForFunction(v => window.__cityWanted?.layoutV === v, LAYOUT.v, { timeout: 30000 })));
  await Promise.all([phone, rival].map(a => a.page.getByRole('button', { name: 'Speak to Marshal Vale' }).waitFor({ timeout: 30000 })));
  const before = await Promise.all([phone, rival].map(a => a.page.evaluate(() => [window.__city.P.pos.x, window.__city.P.pos.z])));
  await Promise.all([phone, rival].map(async a => {
    await press(a, 'Speak to Marshal Vale');
    await press(a, 'Defy the marshal · opt into PvP');
    await a.page.getByRole('progressbar', { name: 'Shield' }).waitFor();
  }));
  const poses = await Promise.all([phone, rival].map(a => a.page.evaluate(() => window.__cityWanted.streetPose)));
  for (const [pose, start] of poses.map((pose, i) => [pose, before[i]])) {
    assert.ok(Math.hypot(pose.x - start[0], pose.z - start[1]) < 0.45, 'same-spot entry keeps the street coordinate');
  }
  assert.ok(Math.hypot(poses[0].x - poses[1].x, poses[0].z - poses[1].z) < 0.45, 'both rivals entered the same spot');
  const idOf = a => a.received.find(m => m.t === 'w').id;
  const [phoneId, rivalId, observerId] = [phone, rival, observer].map(idOf);
  const strikes = () => [...phone.received, ...rival.received, ...observer.received].filter(m => m.t === 'wanted' && m.why === 'strike');
  await phone.page.evaluate(id => window.__citySend({ t: 'wanted', op: 'strike', target: id, layoutV: window.__cityWanted.layoutV, boxes: [] }), observerId);
  await observer.page.getByText('Plaza streets · passive players are safe').waitFor();
  await phone.page.waitForTimeout(400);
  assert.equal(strikes().some(m => m.id === observerId), false, 'server leaves the passive player untouched');
  assert.equal(await observer.page.getByRole('progressbar', { name: 'Shield' }).count(), 0);
  await observer.page.screenshot({ path: shots + '/passive-player-immune.png' });
  console.log('Same-spot entry kept both rivals put; passive observer took no hit');

  await Promise.all([
    walk(phone, [FIGHT.wall[0]]),
    walk(rival, [{ x: 17.8, y: 0, z: 54 }, FIGHT.wall[1]]),
  ]);
  const blockedShots = strikes().length;
  const shieldOf = () => rival.page.getByRole('progressbar', { name: 'Shield' }).evaluate(el => Number(el.value));
  await phone.page.waitForFunction(() => [...document.querySelectorAll('.bc-wanted-strike')].some(b => b.textContent === 'Attack' && b.disabled));
  const shieldBefore = await shieldOf();
  await phone.page.evaluate(id => window.__citySend({ t: 'wanted', op: 'strike', target: id, layoutV: window.__cityWanted.layoutV, boxes: [] }), rivalId);
  await phone.page.waitForTimeout(500);
  assert.equal(strikes().length, blockedShots, 'server refused the wall-blocked hit');
  assert.equal(await shieldOf(), shieldBefore);
  assert.notEqual(await rival.page.locator('.bc-wanted-status').textContent(), 'A rival hit you');
  await rival.page.screenshot({ path: shots + '/wall-blocked-hit-refused.png' });
  console.log('Wall-blocked hit refused');

  await Promise.all([
    walk(phone, [{ x: 14.2, y: 0, z: 54 }, FIGHT.open[0]]),
    walk(rival, [{ x: 17.8, y: 0, z: 54 }, FIGHT.open[1]]),
  ]);
  await phone.page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Attack' && !b.disabled));
  await press(phone, 'Attack');
  await rival.page.waitForFunction(() => document.querySelector('.bc-wanted-status')?.textContent === 'A rival hit you');
  await rival.page.screenshot({ path: shots + '/cross-district-hit-lands.png' });
  assert.ok(strikes().some(m => m.id === rivalId && m.why === 'strike'));
  console.log('Cross-district hit landed');

  await Promise.all([walk(phone, [curb]), walk(rival, [curb])]);
  await Promise.all([phone, rival].map(a => a.page.evaluate(id => window.__citySend({ t: 'cv', op: 'claim', id }), car.id)));
  await phone.page.waitForTimeout(600);
  const claims = [...phone.received, ...rival.received].filter(m => m.t === 'cv' && m.id === car.id && (m.op === 'granted' || m.op === 'denied'));
  const granted = claims.filter(m => m.op === 'granted');
  const denied = claims.filter(m => m.op === 'denied');
  assert.equal(granted.length, 1, 'one driver wins the curb car');
  assert.ok(denied.length >= 1, 'the other claim is refused');
  const winner = granted[0] && phone.received.includes(granted[0]) ? phone : rival;
  const loser = winner === phone ? rival : phone;
  const winnerId = winner === phone ? phoneId : rivalId;
  const loserId = loser === phone ? phoneId : rivalId;
  const loserHeat = () => {
    const row = [...loser.received].reverse().find(m => m.t === 's' && m.wanted?.some(r => r[0] === loserId));
    return row?.wanted?.find(r => r[0] === loserId)?.[4];
  };
  assert.ok(loserHeat() >= 1);
  await press(winner, 'Stand down');
  await winner.page.waitForFunction(() => !window.__cityWanted.active);
  const leave = [...winner.received].reverse().find(m => m.t === 'wanted' && m.why === 'leave' && m.id === winnerId);
  assert.deepEqual(leave.pos, curb);
  const stayed = await winner.page.evaluate(() => [window.__city.P.pos.x, window.__city.P.pos.y, window.__city.P.pos.z]);
  assert.ok(Math.hypot(stayed[0] - curb.x, stayed[2] - curb.z) < 0.6, 'stand down keeps the curb');
  assert.ok(Math.abs(stayed[1]) < 1);
  let after;
  for (let i = 0; i < 30; i++) {
    after = [...loser.received].reverse().find(m => m.t === 's' && Array.isArray(m.wanted) && m.wanted.some(r => r[0] === loserId) && !m.wanted.some(r => r[0] === winnerId));
    if (after) break;
    await new Promise(r => setTimeout(r, 50));
  }
  assert.ok(after, 'stand down cleared only the claimant');
  assert.ok(after.wanted.find(r => r[0] === loserId)[4] >= 1, 'the other rival keeps their heat');
  console.log('One curb claimant won; stand down held the curb and cleared only that heat');
} finally { await browser.close(); }
