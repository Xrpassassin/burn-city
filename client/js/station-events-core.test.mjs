// node client/js/station-events-core.test.mjs — Station Log journal, payout rules, no-exploit, input release, wiring.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EVENTS, EVENT_KINDS, EVENT_LIMITS, CONVOY_SPOTS, CACHE_SPOTS, buildEvent, validateEvent, decideEvent, createJournal, addEvent, expire, complete, bountyKill, pinned, hash32 } from './station-events-core.mjs';
import { createHeld, createHoldSet } from './flight-input-core.mjs';
import { DEFAULT_SPACE_SETTINGS } from './space-control-settings.mjs';
import { BODIES, BOUNDS } from './space-roam-core.mjs';
import { STATION_CREW, createNav, walkState, stepWalk, SPAWN } from './burn-station-core.mjs';

const T0 = Date.UTC(2026, 11, 6, 20, 0, 0);
let n = 0; const id = () => (++n).toString(16).padStart(20, 'a');
const ev = (kind, at = T0, npcId = EVENTS[kind].npcs[0], text = '') => ({ id: id(), ...buildEvent({ kind, npc: STATION_CREW.find(c => c.id === npcId), quote: 'a line', seed: hash32(kind + n), now: at, text }) });

// 1. Whitelist sanity: rewards modest, spots clear of every body and inside the flight bounds, NPCs exist.
for (const k of EVENT_KINDS) {
  const r = EVENTS[k].reward; assert.ok((r.credits || 0) <= 150, k + ' reward ≤150 cr');
  assert.ok(EVENTS[k].ttlMin >= 30 && EVENTS[k].ttlMin <= 120);
  for (const npc of EVENTS[k].npcs) assert.ok(STATION_CREW.some(c => c.id === npc), npc);
}
assert.ok(EVENTS.veteran.reward.price < EVENTS.veteran.reward.list && EVENTS.veteran.reward.price > 0, 'a discount, never free money');
for (const p of [...CONVOY_SPOTS, ...CACHE_SPOTS]) {
  assert.ok(Math.hypot(p.x - BOUNDS.x, p.y - BOUNDS.y, p.z - BOUNDS.z) < BOUNDS.soft, 'inside bounds');
  for (const b of BODIES) if (b.margin && b.id !== 'iss') assert.ok(Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) > b.radius + b.margin + 150, `${JSON.stringify(p)} clear of ${b.id}`);
}
// every crew member that gives events is reachable through decideEvent with a plain line
assert.equal(decideEvent({ npcId: 'bst-ace', text: 'any bounty work?' }).kind, 'bounty');
assert.equal(decideEvent({ npcId: 'bst-traveller', text: 'is there hidden salvage out there?' }).kind, 'cache');
assert.equal(decideEvent({ npcId: 'bst-engineer', text: 'my engine is busted, can you fix it' }).kind, 'repair');

// 2. Journal: add once, validated, pinned waypoint, payout once, daily payout cap, expiry, bounty progress.
{
  let j = createJournal(null);
  const c = ev('convoy'); let r = addEvent(j, c, T0); j = r.journal; assert.ok(r.added); assert.equal(pinned(j).id, c.id, 'waypoint events pin themselves');
  r = addEvent(j, c, T0); j = r.journal; assert.equal(r.added, false, 'same id twice = one entry'); assert.equal(j.entries.length, 1);
  assert.equal(addEvent(j, { ...ev('convoy'), reward: { credits: 5000 } }, T0).added, false, 'tampered reward dropped');
  assert.equal(addEvent(j, { ...ev('cache'), params: { point: { x: 0, y: 0, z: 0 }, radius: 160 } }, T0).added, false, 'unknown waypoint dropped');
  const done = complete(j, c.id, T0 + 60000); j = done.journal; assert.equal(done.credits, 120); assert.equal(j.entries[0].status, 'done');
  const again = complete(j, c.id, T0 + 61000); assert.equal(again.credits, 0, 'paid once'); assert.equal(again.ok, false);
  // daily payout cap: a 4th completion the same day pays nothing (even if a forged save tried)
  for (const k of ['cache', 'bounty']) { const e = ev(k); j = addEvent(j, e, T0).journal; const x = complete(j, e.id, T0 + 120000); j = x.journal; assert.ok(x.credits > 0); }
  const e4 = ev('convoy'); j = addEvent(j, e4, T0).journal; const x4 = complete(j, e4.id, T0 + 180000); j = x4.journal;
  assert.equal(x4.credits, 0); assert.equal(x4.reason, 'daily-limit'); assert.ok(EVENT_LIMITS.claimPerDay === 3);
  const tomorrow = T0 + 86400000, e5 = ev('cache', tomorrow); j = addEvent(j, e5, tomorrow).journal; assert.ok(complete(j, e5.id, tomorrow + 1000).credits > 0, 'new day pays again');
  // expiry
  let k = createJournal(null); const old = ev('convoy'); k = addEvent(k, old, T0).journal;
  k = expire(k, T0 + 61 * 60000).journal; assert.equal(k.entries[0].status, 'expired'); assert.equal(pinned(k), null, 'expired waypoint unpinned');
  assert.equal(complete(k, old.id, T0 + 62 * 60000).credits, 0, 'expired pays nothing');
  // bounty progress only for the right faction, ready at the kill count
  let b = createJournal(null); const bo = ev('bounty', T0, 'bst-commander', 'veil raiders contract'); b = addEvent(b, bo, T0).journal; assert.equal(b.entries[0].params.faction, 'raiders');
  b = bountyKill(b, 'corsairs', T0).journal; assert.equal(b.entries[0].progress, 0);
  let rk; for (let i = 0; i < 3; i++) { rk = bountyKill(b, 'raiders', T0); b = rk.journal; } assert.deepEqual(rk.ready, [bo.id]);
  // round trip through storage + garbage in storage
  assert.deepEqual(createJournal(JSON.parse(JSON.stringify(j))).entries.map(e => e.id), j.entries.map(e => e.id));
  assert.equal(createJournal({ entries: [{ id: 'x', kind: 'convoy' }, null, 5] }).entries.length, 0);
  assert.ok(createJournal({ entries: Array.from({ length: 40 }, () => ev('repair')) }).entries.length <= EVENT_LIMITS.journalMax);
}

// 3. Held input: multi-touch in any lift order, keys independent, nothing stuck after clear / all fingers up.
{
  const h = createHeld();
  h.press(1, 'stick'); h.press(2, 'boost'); h.key('Space', true); h.key('KeyW', true); h.key('ShiftLeft', true);
  assert.ok(h.has('boost') && h.keyDown('Space') && h.keyDown('KeyW') && h.keyDown('ShiftLeft'), 'thrust + turn + fire keys all held');
  h.lift(1); assert.ok(h.has('boost'), 'lifting the stick finger keeps boost');
  h.press(3, 'boost'); h.lift(2); assert.ok(h.has('boost'), 'two fingers on boost: lift one, still held');
  h.lift(3); assert.ok(!h.has('boost'));
  h.press(4, 'brake'); h.press('k:boost', 'boost'); h.liftAllPointers(); assert.ok(!h.has('brake') && h.has('boost'), 'touchend with no touches frees pointers, keeps keyboard-button holds');
  h.clear(); assert.equal(h.size, 0, 'blur/visibility/pagehide clear everything');
  const f = createHoldSet(); assert.equal(f.down(7), true); assert.equal(f.down(8), false); assert.equal(f.up(7), false); assert.ok(f.on); assert.equal(f.up(8), true); assert.ok(!f.on);
  assert.equal(f.up(9), false, 'stray pointerup (never pressed) does nothing'); f.down(1); assert.equal(f.clear(), true); assert.ok(!f.on);
}

// 4. Wiring: every hold control releases on all the paths; kill switch; sw precache; no fixed mid-screen popups.
{
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const pilot = read('./city-space-pilot.mjs'), war = read('../space/space-combat.mjs'), inside = read('./burn-station-interior.mjs'), space = read('./city-space.mjs'), se = read('./station-events.mjs'), chat = read('./npc-chat.mjs'), sw = read('../sw.js');
  for (const [name, src] of [['pilot', pilot], ['war', war], ['interior', inside]]) {
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchcancel', "'blur'", 'visibilitychange', 'pagehide', '__flightRelease']) assert.ok(src.includes(ev), `${name} releases on ${ev}`);
  }
  assert.match(space, /pagehide', clearControls/); assert.match(space, /__flightRelease\?\.\(\); pilot\.show\(true\)/, 'undock releases held input');
  assert.match(chat, /__flightRelease\?\.\(\)/, 'opening the chat sheet releases held input'); assert.match(se, /releaseHeld\(\)/, 'opening the log releases held input');
  assert.match(inside, /if \(chatting\) clearInput\(\)/, 'a sheet open inside the station clears the stick');
  assert.match(pilot, /fire: !!\(war && \(on\(s,'fire'\) \|\| mouse\)\)/, 'remappable key / left mouse fire in Space War');
  assert.ok(DEFAULT_SPACE_SETTINGS.bindings.fire.includes('Space'),'Space is still a default fire key');
  assert.match(pilot, /brake: !!\(on\(s,'brake'\)/, 'brake uses the Space bindings');
  assert.deepEqual(DEFAULT_SPACE_SETTINGS.bindings.brake,['KeyX']);
  assert.match(pilot, /autoOn/, 'auto-thrust toggle'); assert.match(war, /createHoldSet\(\)/, 'FIRE tracks pointer ids');
  assert.match(war, /click', e => e\.preventDefault\(\)/, 'no ghost click after a touch on the weapon buttons');
  assert.match(se, /npcevents'\) === '0'/); assert.match(chat, /events: false/);
  for (const f of ['js/station-events.mjs', 'js/station-events-core.mjs', 'js/flight-input-core.mjs']) assert.ok(sw.includes(`'${f}'`), 'precached ' + f);
  assert.doesNotMatch(se, /top:\s*50%/, 'no fixed mid-screen popup'); assert.match(se, /__bcNotify/, 'toasts go through the notify lane');
  assert.doesNotMatch(se, /new THREE\.(Point|Spot|Directional)Light/, 'no lights');
}
// 5. Walking is frame-rate independent (same ease-in / ease-out at 20, 60 and 144 fps; no jitter from big dt).
{
  const nav = createNav(JSON.parse(readFileSync(new URL('../assets/space/burn-station/burn-station-nav.json', import.meta.url))));
  const run = fps => { let st = walkState(SPAWN); const dt = 1 / fps, sp = []; for (let t = 0; t < 1.5; t += dt) { st = stepWalk(nav, st, t < 1 ? { x: 0, y: 1 } : { x: 0, y: 0 }, dt); sp.push([t, st.speed]); } return { st, sp }; };
  const a = run(20), b = run(60), c = run(144);
  assert.ok(Math.abs(a.st.dist - c.st.dist) / c.st.dist < .08 && Math.abs(b.st.dist - c.st.dist) / c.st.dist < .03, `distance ~same at any fps: ${a.st.dist.toFixed(2)} ${b.st.dist.toFixed(2)} ${c.st.dist.toFixed(2)}`);
  // speed rises smoothly (no single-frame jump to full speed) and settles to rest after release
  const first = b.sp[0][1], peak = Math.max(...b.sp.map(x => x[1])); assert.ok(first < peak * .3, 'eases in'); assert.ok(b.st.speed < .05, 'eases to a stop');
}
console.log('station-events-core: whitelist, journal (once, daily cap, expiry, bounty, tamper), held input, wiring passed');
