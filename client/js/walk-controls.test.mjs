// Station interiors walk like the City (Dec 9, 2026): shared stick/look numbers, the DOM pad, and the wiring.
// node client/js/walk-controls.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_WALK, cityStick, cityStickForPad, cityLook, rightYawLook, clampPitch, lookRate, stickIntent, moving, stationControlsMode, stationControlsTest } from './walk-controls-core.mjs';
import { look as bstLook, walkState, SPAWN } from './burn-station-core.mjs';
import { look as issLook, lookDir, floatState } from './iss-interior-core.mjs';

const near = (a, b, e = 1e-12, msg) => assert.ok(Math.abs(a - b) <= e, `${msg || ''} ${a} vs ${b}`);
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

// ---- 1. the numbers are the City's (app.js before the extraction)
assert.equal(CITY_WALK.lookTouch, .005); assert.equal(CITY_WALK.lookMouse, .0028); assert.equal(CITY_WALK.lookLock, .0022);
assert.equal(CITY_WALK.pitchMin, -1.3); assert.equal(CITY_WALK.pitchMax, 1.3); assert.equal(CITY_WALK.stickRadius, 50); assert.equal(CITY_WALK.stickSize, 120);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 2000; i++) {
  // old app.js #joy: dx=(clientX-left-60)/50, dy=(clientY-top-60)/50, normalised when longer than 1
  const px = rnd() * 220 - 50, py = rnd() * 220 - 50; let dx = (px - 60) / 50, dy = (py - 60) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  const j = cityStick(px - 60, py - 60); assert.equal(j.x, dx); assert.equal(j.y, dy);
  const j2 = cityStickForPad(px - 60, py - 60, 120); assert.equal(j2.x, dx); assert.equal(j2.y, dy);
  // old touch look: yaw -= dx*.005; pitch = clamp(pitch - dy*.005, ±1.3)
  const mx = rnd() * 80 - 40, my = rnd() * 80 - 40, y0 = rnd() * 6 - 3, p0 = rnd() * 2.4 - 1.2;
  const d = cityLook(mx, my, 'touch');
  assert.equal(y0 + d.yaw, y0 - mx * .005); assert.equal(clampPitch(p0 + d.pitch), Math.max(-1.3, Math.min(1.3, p0 - my * .005)));
  const dm = cityLook(mx, my, 'mouse'), dl = cityLook(mx, my, 'lock');
  assert.equal(y0 + dm.yaw, y0 - mx * .0028); assert.equal(y0 + dl.yaw, y0 - mx * .0022);
}
assert.deepEqual(cityStick(500, 0), { x: 1, y: 0 }); assert.deepEqual(cityStick(NaN, undefined), { x: 0, y: 0 });
near(cityStickForPad(30, 0, 96).x, 30 / 40, 1e-12, 'a smaller pad keeps the same fraction');
assert.equal(lookRate('pen'), .005); assert.deepEqual(stickIntent({ x: .5, y: -1 }), { x: .5, forward: 1 });
assert.equal(moving(.04, 0), false); assert.equal(moving(.06, 0), true);

// ---- 2. the same drag turns the camera the same way and by the same amount everywhere
// City heading: forward = (-sin yaw, -cos yaw) => heading = yaw. Station code: forward = (sin yaw, -cos yaw).
const heading = (fx, fz) => Math.atan2(-fx, -fz);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
for (const dx of [-120, -33, 7, 60, 150]) {
  const cityTurn = cityLook(dx, 0).yaw;                                   // app.js
  // Burn Station (city mode): pointermove does dYaw -= d.yaw, frame() calls look(st, -dYaw, dPitch)
  const st0 = { ...walkState(SPAWN), pitch: 0 }; let dYaw = 0; dYaw -= rightYawLook(dx, 0).yaw;
  const st1 = bstLook(st0, -dYaw, 0);
  const bTurn = wrap(heading(Math.sin(st1.yaw), -Math.cos(st1.yaw)) - heading(Math.sin(st0.yaw), -Math.cos(st0.yaw)));
  near(bTurn, cityTurn, 1e-9, 'Burn Station turn = City turn');
  // the old Burn Station look turned the other way (finger right = look left) and faster
  const old = bstLook(st0, -(dx * .0065), 0);
  const oTurn = wrap(heading(Math.sin(old.yaw), -Math.cos(old.yaw)) - heading(Math.sin(st0.yaw), -Math.cos(st0.yaw)));
  assert.ok(Math.sign(oTurn) === -Math.sign(cityTurn), 'classic Burn Station was inverted vs the City');
  // ISS (city mode): dYaw += d.yaw; look(st, dYaw)
  const f0 = floatState(); const f1 = issLook(f0, rightYawLook(dx, 0).yaw, 0);
  const a0 = lookDir(f0.yaw, 0), a1 = lookDir(f1.yaw, 0);
  near(wrap(heading(a1[0], a1[2]) - heading(a0[0], a0[2])), cityTurn, 1e-9, 'ISS turn = City turn');
  // pilot ports (city mode): pos.yaw += d.yaw; camera looks at (sin yaw, -cos yaw)
  const py = 0.4, py1 = py + rightYawLook(dx, 0).yaw;
  near(wrap(heading(Math.sin(py1), -Math.cos(py1)) - heading(Math.sin(py), -Math.cos(py))), cityTurn, 1e-9, 'port turn = City turn');
}
// finger down = look down, at the City rate (pitch = up)
near(rightYawLook(0, 40).pitch, cityLook(0, 40).pitch); assert.ok(cityLook(0, 40).pitch < 0);
near(bstLook({ ...walkState(SPAWN), pitch: 0 }, 0, rightYawLook(0, 40).pitch).pitch, -.2, 1e-12);

// ---- 3. kill switch + test flag
assert.equal(stationControlsMode(''), 'city'); assert.equal(stationControlsMode('?stationcontrols=classic'), 'classic');
assert.equal(stationControlsMode('?stationcontrols=0'), 'classic'); assert.equal(stationControlsMode('?stationcontrols=city'), 'city');
assert.equal(stationControlsTest('?stationcontrolstest=1'), true); assert.equal(stationControlsTest('?debug=1'), true); assert.equal(stationControlsTest('?x=1'), false);

// ---- 4. the DOM pad (fake elements)
function element(tag) {
  const listeners = new Map(), props = {};
  const el = { tagName: tag, hidden: false, children: [], attrs: {}, listeners, className: '', textContent: '', id: '', type: '',
    style: { setProperty(k, v) { props[k] = v; } }, props,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, on) { on ? this.set.add(c) : this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.children.push(...c); }, remove() { this.removed = true; },
    addEventListener(k, fn) { listeners.set(k, fn); }, setPointerCapture() {},
    getBoundingClientRect() { return { left: 22, top: 500, width: 120, height: 120 }; } };
  return el;
}
const styles = [];
globalThis.document = { createElement: element, head: { append: s => styles.push(s) } };
const { createCityStick } = await import('./walk-controls.mjs');
const host = element('div'); const cs = createCityStick(host, { id: 'padX', runId: 'runX', className: 'stick' });
assert.equal(styles.length, 1); assert.match(styles[0].textContent, /\.bc-wstick\.bc-wstick\{position:absolute!important;left:calc\(env\(safe-area-inset-left,0px\) \+ 22px\)!important;bottom:calc\(env\(safe-area-inset-bottom,0px\) \+ 26px\)!important/);
assert.match(styles[0].textContent, /\.bc-wrun\.bc-wrun\{position:absolute!important;right:calc\(env\(safe-area-inset-right,0px\) \+ 30px\)!important;bottom:calc\(env\(safe-area-inset-bottom,0px\) \+ 116px\)!important/);
assert.ok(!/!important!important/.test(styles[0].textContent));
createCityStick(element('div'), { run: false }); assert.equal(styles.length, 1, 'css injected once');
const [padEl, runEl] = host.children; assert.equal(padEl.id, 'padX'); assert.equal(runEl.id, 'runX'); assert.equal(runEl.textContent, '»'); assert.match(padEl.className, /bc-wstick stick/);
const ev = (id, x, y, extra = {}) => ({ pointerId: id, clientX: x, clientY: y, pointerType: 'touch', preventDefault() {}, stopPropagation() {}, ...extra });
const cx = 22 + 60, cy = 500 + 60;
padEl.listeners.get('pointerdown')(ev(1, cx + 25, cy));
near(cs.x, .5); near(cs.forward, 0); assert.equal(cs.active, true); assert.equal(padEl.children[0].props.left, 35 + .5 * 40 + 'px');
padEl.listeners.get('pointermove')(ev(2, cx, cy - 200)); near(cs.x, .5, 1e-12, 'another finger cannot move the pad');
padEl.listeners.get('pointermove')(ev(1, cx, cy - 200)); near(cs.forward, 1); near(cs.x, 0); assert.deepEqual(cs.vector, { x: 0, z: 1 });
padEl.listeners.get('pointermove')(ev(1, cx + 30, cy - 40)); near(cs.x, .6); near(cs.forward, .8);
padEl.listeners.get('pointerup')(ev(1, 0, 0)); assert.equal(cs.x, 0); assert.equal(cs.forward, 0); assert.equal(cs.active, false);
assert.equal(cs.run, false); runEl.listeners.get('pointerdown')(ev(5, 0, 0)); assert.equal(cs.run, true); assert.ok(runEl.classList.contains('on'));
runEl.listeners.get('pointerup')(ev(5, 0, 0)); assert.equal(cs.run, false);
runEl.listeners.get('pointerdown')(ev(6, 0, 0)); cs.setVisible(false); assert.equal(cs.run, false, 'hiding releases run'); assert.equal(padEl.hidden, true);
let fired = 0; cs.onInput = () => fired++; padEl.listeners.get('pointerdown')(ev(9, cx, cy)); assert.equal(fired, 1);
cs.set(3, 4); near(cs.x, .6); near(cs.y, .8);

// ---- 5. wiring
const app = read('./app.js');
assert.match(app, /import \{CITY_WALK,cityStick,cityLook,clampPitch\} from '\.\/walk-controls-core\.mjs'/);
assert.ok(!/yp\.yaw-=\(t\.clientX-look\.x\)\*\.005/.test(app) && /cityLook\(t\.clientX-look\.x,t\.clientY-look\.y,'touch'\)/.test(app), 'City touch look goes through the shared module');
assert.match(app, /cityLook\(e\.movementX,e\.movementY,rl\?'mouse':'lock'\)/);
assert.match(app, /j=cityStick\(t\.clientX-r\.left-CITY_WALK\.stickSize\/2,t\.clientY-r\.top-CITY_WALK\.stickSize\/2\)/);
for (const [file, id] of [['./burn-station-interior.mjs', 'bcBstStick'], ['./iss-interior.mjs', 'bcIssStick'], ['../space/pilot-station.mjs', 'bcPortStick']]) {
  const src = read(file);
  assert.match(src, /from '(\.\.\/js|\.)\/walk-controls\.mjs'/, file + ' uses the shared controls');
  assert.match(src, /stationControlsMode\(location\.search\)/, file + ' honours ?stationcontrols=classic');
  assert.match(src, /rightYawLook\(/, file + ' looks at the City rate');
  assert.match(src, new RegExp(`createCityStick\\([^)]*id: ?'${id}'`), file + ' builds the City pad');
}
assert.match(read('./burn-station-interior.mjs'), /cs \? cs\.run : stickRaw > \.92/, 'Burn Station runs with » (City) instead of a rim push');
assert.match(read('../space/pilot-station.mjs'), /pressed\.has\('shift'\)\|\|!!pad\.run/);
const sw = read('../sw.js');
assert.match(sw, /'js\/walk-controls-core\.mjs'/); assert.match(sw, /'js\/walk-controls\.mjs'/);
assert.ok(read('../../HANDOFF.md').includes('?stationcontrols=classic'), 'HANDOFF section');
console.log('walk-controls: ok');
