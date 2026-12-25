import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { POST } from '../client/js/city-wanted-rules.mjs';
import { CITY_PULSE } from '../client/js/city-pulse-spec.mjs';
import { indexBoxes, isMapped, segmentBlocked } from '../client/js/city-layout-core.mjs';

const origin = process.argv[2] || 'http://127.0.0.1:8385';
const round1 = n => Math.round(n * 10) / 10;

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
      resolve(m.fightLayout);
    });
  });
}

async function stableLayout() {
  for (let i = 0; i < 40; i++) {
    try {
      const body = await fetch(origin + '/api/eco').then(r => r.json());
      if (body?.warm?.validated || (body?.ok && body.fixture === 'committed-city-snapshot')) break;
    } catch { /* the room is still opening */ }
    await new Promise(r => setTimeout(r, 1500));
  }
  let previous = null, run = 0;
  for (let i = 0; i < 12; i++) {
    const next = await serverLayout();
    if (previous && previous.v === next.v && previous.boxes.length === next.boxes.length) {
      if (++run >= 2) return next;
    } else run = 0;
    previous = next;
    await new Promise(r => setTimeout(r, 1000));
  }
  return previous;
}

function withIndex(view) {
  return { ...view, index: indexBoxes(view.boxes) };
}

function openGround(layout, p) {
  if (!isMapped(layout, p)) return false;
  return [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].every(([dx, dz]) =>
    isMapped(layout, { x: round1(p.x + dx), y: 0, z: round1(p.z + dz) }));
}

function pulseLane(view) {
  const layout = withIndex(view);
  const reach = CITY_PULSE.range - 1.6;
  const found = [];
  for (let dx = -8; dx <= 8; dx += 0.5) {
    for (let dz = -8; dz <= 8; dz += 0.5) {
      if (Math.hypot(dx, dz) > 6) continue;
      const player = { x: round1(POST.x + dx), y: 0, z: round1(POST.z + dz) };
      if (!openGround(layout, player)) continue;
      for (let i = 0; i < 16; i++) {
        const ang = i / 16 * Math.PI * 2;
        const rival = {
          x: round1(player.x + Math.cos(ang) * 4.2), y: 0,
          z: round1(player.z + Math.sin(ang) * 4.2),
        };
        const d = Math.hypot(player.x - rival.x, player.z - rival.z);
        if (d < 2.4 || d > reach) continue;
        if (Math.hypot(rival.x - POST.x, rival.z - POST.z) > POST.range - 1) continue;
        if (!openGround(layout, rival) || segmentBlocked(layout.index, player, rival)) continue;
        found.push({ player, rival, v: view.v, d, rank: Math.hypot(dx, dz) });
      }
    }
  }
  found.sort((a, b) => a.rank - b.rank);
  if (!found.length) throw new Error('no open pulse lane on the live layout');
  return found[0];
}

const view = await stableLayout();
const lane = pulseLane(view);
assert.equal(lane.v, view.v);
assert.ok(lane.d < CITY_PULSE.range);
console.log('pulse lane v=' + lane.v + ' player=' + lane.player.x + ',' + lane.player.z + ' rival=' + lane.rival.x + ',' + lane.rival.z);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const mobile = process.env.PULSE_DESKTOP !== '1';
const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 960, height: 700 }, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
await ctx.routeWebSocket(url => url.origin !== origin.replace(/^http/, 'ws'), socket => socket.close());
await ctx.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
const page = await ctx.newPage();
const received = [];
let rivalId, layoutV, ownId, phase = 'connect';
const traffic = [], rosters = [], poses = [];
let challengeWire = null;
const recent = (list, value, max) => {
  list.push(value);
  if (list.length > max) list.shift();
};
const record = (side, m) => {
  const { t, op, id, target, why, active, health, shield, event, rounds, reserve,
    reloading, pos, origin, layoutV, fightLayout } = m;
  recent(traffic, { at: Date.now(), side, t, op, id, target, why, active, health, shield, event,
    rounds, reserve, reloading, pos, origin, layoutV: layoutV ?? fightLayout?.v }, 60);
};
// Keep compact in-memory observations; print only in the failure path. No extra
// page actions, deliberate delays, clicks or retries in the gameplay assertions.
page.on('websocket', ws => {
  let priorFrame = null;
  ws.on('framesent', ({ payload }) => {
    try {
      const m = JSON.parse(payload);
      if (m.t === 'wanted' && m.op === 'challenge') challengeWire = { prior: priorFrame, request: m };
      priorFrame = m;
      if (m.t === 'wanted') record('page sent', m);
      if (m.t === 'p') recent(poses, { at: Date.now(), side: 'page', x: m.x, y: m.y, z: m.z, md: m.md, layoutV: m.layoutV }, 70);
    } catch { /* ignore non-json frames */ }
  });
  ws.on('framereceived', ({ payload }) => {
    try {
      const m = JSON.parse(payload);
      if (m.t === 'w') ownId = m.id;
      if (m.t === 'wanted' || m.t === 'wanted-kit' || m.t === 'w') received.push(m);
      if (['wanted', 'wanted-kit', 'wanted-correct', 'wanted-dialog', 'w'].includes(m.t)) record('page received', m);
      if (m.t === 's') {
        const selected = id => id != null && (id === ownId || id === rivalId);
        const snapshot = {
          players: (m.p || []).filter(row => selected(row[0])).map(row => [row[0], row[3], row[4], row[5], row[9]]),
          wanted: (m.wanted || []).filter(row => selected(row[0])),
        };
        // Coalesce identical roster heartbeats while retaining both timestamps.
        const last = rosters.at(-1);
        const at = Date.now();
        if (last && JSON.stringify(last.snapshot) === JSON.stringify(snapshot)) { last.lastAt = at; last.count++; }
        else recent(rosters, { at, lastAt: at, count: 1, snapshot }, 40);
      }
    } catch { /* ignore non-json frames */ }
  });
  ws.on('close', () => record('page socket closed', { t: 'close' }));
});
await page.addInitScript(() => {
  const events = [];
  const describe = el => el instanceof Element
    ? { tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 160) }
    : null;
  const state = () => {
    const b = document.querySelector('.bc-wanted-strike');
    const r = b?.getBoundingClientRect();
    const w = window.__cityWanted, city = window.__city, p = city?.P?.pos;
    return {
      active: w?.active, layoutV: w?.layoutV, mode: city?.getMode?.(),
      pos: p && [p.x, p.y, p.z], streetPose: w?.streetPose,
      disabled: b?.disabled, hidden: b?.hidden, label: b?.textContent,
      rect: r && [r.x, r.y, r.width, r.height],
      centerHit: r && describe(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
      panelHidden: document.querySelector('.bc-wanted-panel')?.hidden,
      status: document.querySelector('.bc-wanted-status')?.textContent,
      ammo: document.querySelector('.bc-wanted-ammo')?.textContent,
      dialogs: [...document.querySelectorAll('dialog[open]')].map(describe),
      chat: !!window.__npcChatOpen, use: describe(document.querySelector('#tUse')),
      ws: window.__cityNet?.ws?.readyState,
      peers: [...(window.__peers || [])].slice(0, 12).map(([id,q]) => [id,q.tx,q.ty,q.tz,q.md]),
    };
  };
  window.__pulseBrowserDiagnostic = () => ({ events, current: state() });
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'click']) {
    document.addEventListener(type, e => {
      // Keep the actual hit target (including overlays) and state at native
      // input time; an end-of-test screenshot alone cannot prove dispatch.
      if (!document.querySelector('.bc-wanted-strike')) return;
      const point = e.changedTouches?.[0] || e;
      events.push({ at: Date.now(), type, trusted: e.isTrusted, target: describe(e.target),
        xy: [point.clientX, point.clientY], cancelled: e.defaultPrevented, state: state() });
      if (events.length > 40) events.shift();
    }, { capture: true, passive: true });
  }
});
const peer = new WebSocket(origin.replace(/^http/, 'ws') + '/?mode=city');
const send = o => {
  if (peer.readyState !== 1) return;
  if (o.t === 'wanted') record('rival sent', o);
  if (o.t === 'p') recent(poses, { at: Date.now(), side: 'rival', x: o.x, y: o.y, z: o.z, md: o.md, layoutV: o.layoutV }, 70);
  peer.send(JSON.stringify(o));
};
const pose = () => send({
  t: 'p', x: lane.rival.x, y: 0, z: lane.rival.z, r: 0, md: 'w',
  ...(Number.isInteger(layoutV) ? { layoutV } : {}),
});
peer.on('message', data => {
  const m = JSON.parse(data);
  if (m.t === 'w') { rivalId = m.id; layoutV = m.fightLayout?.v; pose(); }
  if (['wanted', 'wanted-kit', 'wanted-correct', 'wanted-dialog', 'w'].includes(m.t)) record('rival received', m);
});
const heartbeat = setInterval(pose, 650);
const act = async name => {
  phase = 'native ' + name;
  const b = page.getByRole('button', { name, exact: true });
  if (mobile) await b.tap(); else await b.click();
};
async function until(fn) {
  for (let i = 0; i < 120; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 90)); }
  assert.fail('server did not confirm requested state ' + JSON.stringify(received.slice(-8).map(m => ({ t: m.t, id: m.id, why: m.why, event: m.event, shield: m.shield, rounds: m.rounds }))));
}
try {
  let spawn = lane.player;
  let synced = null;
  let pageV, roomV;
  for (let i = 0; i < 3; i++) {
    const pos = spawn.x + ',' + spawn.z + ',0';
    await page.goto(origin + '/?' + new URLSearchParams({ mode: 'explore', pos, q: 'low', noguide: '1', citysrv: origin }), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Number.isInteger(window.__cityWanted?.layoutV), null, { timeout: 90000 });
    pageV = await page.evaluate(() => window.__cityWanted.layoutV);
    const live = await serverLayout();
    roomV = live.v;
    if (roomV === pageV) { synced = live; break; }
    // The browser got an older welcome snapshot while discovery published a new map.
    // Rejoin on the current layout instead of waiting on the old version.
    spawn = pulseLane(live).player;
  }
  assert.ok(synced, 'page layout ' + pageV + ' is not the layout the room is serving (' + roomV + ')');
  const fresh = pulseLane(synced);
  lane.player = fresh.player;
  lane.rival = fresh.rival;
  lane.v = fresh.v;
  lane.d = fresh.d;
  layoutV = fresh.v;
  console.log('pulse aim v=' + lane.v + ' player=' + lane.player.x + ',' + lane.player.z + ' rival=' + lane.rival.x + ',' + lane.rival.z);
  await page.evaluate(p => {
    const body = window.__city;
    body.P.pos.set(p.x, 0, p.z);
    body.P.onGround = true;
    body.P.vel?.set?.(0, 0, 0);
    body.P.spawned = 1;
  }, lane.player);
  pose();
  await new Promise(r => setTimeout(r, 700));
  await page.getByRole('button', { name: 'Speak to Marshal Vale' }).waitFor({ timeout: 90000 });
  await act('Speak to Marshal Vale');
  await act('Defy the marshal · opt into PvP');
  await until(() => rivalId && received.some(m => m.t === 'wanted-kit' && m.event === 'ready'));
  assert.ok(challengeWire, 'trusted marshal challenge sent a real request');
  const { prior, request } = challengeWire;
  assert.equal(prior?.t, 'p', 'same socket refreshes real presence immediately before challenge');
  assert.equal(prior.md, 'w'); assert.ok(!prior.b && !prior.j && !prior.sh, 'walking pose only');
  assert.equal(prior.layoutV, request.layoutV, 'challenge and presence use the same map');
  assert.ok(Math.hypot(prior.x-request.origin.x,prior.z-request.origin.z)<=1.1 && Math.abs(prior.y-request.origin.y)<=.1, 'refreshed truthful position matches requested origin');

  await act('Gear'); await act('Pulse sidearm');
  const fire = page.getByRole('button', { name: 'Fire', exact: true });
  await fire.waitFor();
  assert.equal(await fire.getAttribute('data-ready'), 'false', 'passive peer is not an eligible opponent');
  await page.waitForFunction(() => window.__city.S.getObjectByName('infamous-pulse-view')?.visible, null, { timeout: 18000 });
  assert.equal(layoutV, lane.v, 'rival layout matches the open lane');
  send({ t: 'wanted', op: 'street-start', origin: lane.rival, layoutV });
  await until(() => received.some(m => m.id === rivalId && m.why === 'street-start'));
  await act('Fire');
  phase = 'await Fire confirmation';
  await until(() => received.some(m => m.t === 'wanted-kit' && m.event === 'fired' && m.rounds === 5) && received.some(m => m.id === rivalId && m.why === 'strike' && Math.abs(m.shield - 45.2) < 0.05));
  await act('Reload');
  await until(() => received.some(m => m.t === 'wanted-kit' && m.event === 'reloading'));
  await until(() => received.some(m => m.t === 'wanted-kit' && m.event === 'loaded' && m.rounds === 6 && m.reserve === 11));
  await act('Stand down');
  await page.waitForFunction(() => !window.__cityWanted.active && !window.__city.S.getObjectByName('infamous-pulse-view')?.visible);
  console.log((mobile ? 'Mobile touch' : 'Desktop') + ': equipped existing Pulse model, denied passive target, accepted rival strike, reload resolved on server, weapon hidden on Stand down.');
} catch (error) {
  // Best-effort diagnostics must not hide the original assertion or leave a
  // stuck renderer blocking CI. No additional gameplay input is sent.
  const bounded = (promise, ms, fallback) => new Promise(resolve => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); },
      reason => { clearTimeout(timer); resolve(String(reason)); });
  });
  const [pageState, roomLayoutV] = await Promise.all([
    bounded(page.evaluate(() => window.__pulseBrowserDiagnostic?.()), 2500, 'page unavailable'),
    bounded(serverLayout().then(layout => layout.v), 2000, 'room layout unavailable'),
  ]);
  console.error('PULSE_FAILURE_DIAGNOSTIC ' + JSON.stringify({
    at: Date.now(), phase, mobile, ownId, rivalId, layoutV, lane, roomLayoutV,
    page: pageState, traffic, rosters, poses,
  }));
  throw error;
} finally { clearInterval(heartbeat); peer.close(); await browser.close(); }
