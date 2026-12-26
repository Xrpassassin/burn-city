// Notification lane: one queue (priority, dedupe, low-priority rate limit, staleness), placement that
// never overlaps reserved UI, and every legacy toast surface routed through it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNotifyQueue, findLaneSlot, PRIORITY } from './notify-lane.mjs';

// --- queue
{
  const q = createNotifyQueue({ lowGapMs: 5000 });
  assert.equal(q.push({ text: 'swap A', priority: 'low' }, 0), 'queued');
  assert.equal(q.push({ text: 'swap A', priority: 'low' }, 10), 'merged', 'queued duplicate merges (counter) instead of stacking');
  assert.equal(q.items[0].count, 2);
  assert.equal(q.push({ text: 'Link copied' }, 20), 'queued');
  assert.equal(q.push({ text: 'Payment failed', priority: 'critical' }, 30), 'queued');
  assert.equal(q.next(40).text, 'Payment failed', 'critical first');
  assert.equal(q.next(41).text, 'Link copied', 'then normal');
  assert.equal(q.next(42).text, 'swap A', 'then low');
  q.push({ text: 'swap B', priority: 'low' }, 100);
  assert.equal(q.next(200), null, 'low priority is rate-limited (one per 5s)');
  assert.equal(q.next(5100).text, 'swap B');
  assert.equal(q.push({ text: 'swap A', priority: 'low' }, 6000), 'deduped', 'same ambient message within 30s is dropped');
  assert.equal(q.push({ text: 'swap A', priority: 'low' }, 50000), 'queued', 'and allowed again later');
}
{
  const q = createNotifyQueue();
  for (let i = 0; i < 6; i++) q.push({ text: 'feed ' + i, priority: 'low' }, i);
  assert.equal(q.size, 3, 'low backlog capped at 3 (oldest dropped)');
  assert.deepEqual(q.items.map(i => i.text), ['feed 3', 'feed 4', 'feed 5']);
  assert.equal(q.next(60000), null, 'stale ambient items are dropped, not flushed late');
  q.push({ text: 'Payment confirmed', priority: 'critical' }, 0);
  q.push({ text: 'hello' }, 0);
  assert.equal(q.next(1, { onlyCritical: true }).text, 'Payment confirmed', 'quiet mode only releases critical');
  assert.equal(q.next(2, { onlyCritical: true }), null);
  assert.equal(q.next(3).text, 'hello');
  q.push({ text: 'hello' }, 4000); // normal dedupe window is short
  assert.equal(q.push({ text: 'again' }, 4100), 'queued');
  assert.equal(q.push({ text: 'oops', priority: 'critical' }, 4200), 'queued');
  assert.equal(q.push({ text: 'oops', priority: 'critical' }, 4300), 'merged');
  assert.ok(PRIORITY.critical > PRIORITY.normal && PRIORITY.normal > PRIORITY.low);
}
// --- placement
{
  const vw = 390, vh = 844;
  const hud = [{ x: 0, y: 0, width: 390, height: 186 }, { x: 284, y: 186, width: 90, height: 140 }, { x: 8, y: 186, width: 103, height: 130 }];
  const joy = { x: 22, y: 698, width: 120, height: 120 }, use = { x: 290, y: 670, width: 90, height: 150 };
  const s = findLaneSlot([...hud, joy, use], { vw, vh, w: 340, h: 48, align: 'center', top: 8, bottom: vh * .62 });
  assert.ok(s, 'phone finds a slot');
  const box = { x: s.x, y: s.y, width: s.w, height: 48 };
  for (const r of [...hud, joy, use]) assert.ok(!(box.x < r.x + r.width && box.x + box.width > r.x && box.y < r.y + r.height && box.y + box.height > r.y), 'slot overlaps nothing reserved');
  assert.ok(s.y >= 326 + 8, 'below the HUD + side buttons');
  assert.equal(findLaneSlot([{ x: 0, y: 0, width: vw, height: vh }], { vw, vh, w: 300, h: 40 }), null, 'no free space -> null (caller defers)');
  const d = findLaneSlot([{ x: 900, y: 80, width: 370, height: 40 }], { vw: 1280, vh: 800, w: 300, h: 40, align: 'right', top: 30, edge: 16 });
  assert.equal(d.x, 1280 - 16 - 300, 'desktop lane hugs the right edge');
  assert.ok(d.y + 40 <= 80 - 8 || d.y >= 128, 'and never overlaps the status row');
}
// --- HUD panels are no-go zones (follow-up: toast landed over the City recap on phones)
{
  const { HUD_PANELS } = await import('./notify-lane.mjs');
  for (const id of ['#recap', '#info', '#music', '#keysBox', '#rPanel', '.bc-wanted-panel[data-active="true"]:not([hidden])']) assert.ok(HUD_PANELS.includes(id), id + ' reserved');
  // phone: HUD rows + recap panel (top 180..390) -> lane goes below the recap, never on it
  const recap = { x: 12, y: 180, width: 366, height: 210 };
  const s = findLaneSlot([{ x: 0, y: 0, width: 390, height: 170 }, recap], { vw: 390, vh: 844, w: 340, h: 48, align: 'center', top: 8, bottom: 844 * .62 });
  assert.ok(s && s.y >= 390 + 8, 'lane slot below the recap panel');
  // a recap that fills the lane band -> no slot (toast waits instead of covering it)
  assert.equal(findLaneSlot([{ x: 0, y: 0, width: 390, height: 523 }], { vw: 390, vh: 844, w: 340, h: 48, align: 'center', top: 8, bottom: 844 * .62 }), null);
}
// --- compact lane, never mid-screen (Dec 2026: "HUD feels congested when alerts pop up in the middle")
{
  const { pickLaneSlot, centerKeepout } = await import('./notify-lane.mjs');
  const inter = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  const hFor = w => (w >= 290 ? 40 : w >= 250 ? 44 : 58); // narrower card wraps to more lines
  // iPhone 390x664 in Explore (measured on main): HUD rows to y=135, BOARD/WEB column x>=282 y 190..290,
  // joystick + USE/jump/run from y=488, district banner under the rows
  const vw = 390, vh = 664;
  const res = [{ x: 0, y: 0, width: 390, height: 135 }, { x: 282, y: 190, width: 100, height: 100 }, { x: 22, y: 516, width: 122, height: 122 },
    { x: 210, y: 488, width: 170, height: 150 }];
  const s = pickLaneSlot(res, { vw, vh, heightFor: hFor, widths: [300, 256, 220, 184], aligns: ['left', 'right', 'center'], top: 30, bottom: vh * .84, edge: 10 });
  assert.ok(s, 'phone finds a compact slot');
  const box = { x: s.x, y: s.y, width: s.w, height: s.h };
  assert.ok(!inter(box, centerKeepout(vw, vh)), 'never over the middle of the screen');
  for (const r of res) assert.ok(!inter(box, r), 'never over the HUD, side buttons or controls');
  assert.ok(s.y < vh * .36, 'takes the top band when it fits');
  // top band full (recap open) -> the slot just above the controls, still not mid-screen
  const s2 = pickLaneSlot([...res, { x: 0, y: 0, width: 390, height: 250 }], { vw, vh, heightFor: hFor, widths: [300, 256, 220, 184], aligns: ['left', 'right', 'center'], top: 30, bottom: vh * .84, edge: 10 });
  assert.ok(s2 && !inter({ x: s2.x, y: s2.y, width: s2.w, height: s2.h }, centerKeepout(vw, vh)) && s2.y >= vh * .62, 'falls back below the middle, above the controls');
  // iPhone SE 320x568: still fits somewhere off-centre
  const se = pickLaneSlot([{ x: 0, y: 0, width: 320, height: 130 }, { x: 230, y: 170, width: 84, height: 90 }, { x: 14, y: 430, width: 110, height: 110 }, { x: 170, y: 410, width: 140, height: 140 }],
    { vw: 320, vh: 568, heightFor: hFor, widths: [300, 256, 220, 184], aligns: ['left', 'right', 'center'], top: 30, bottom: 568 * .84, edge: 10 });
  assert.ok(se && !inter({ x: se.x, y: se.y, width: se.w, height: se.h }, centerKeepout(320, 568)), 'SE: off-centre slot');
  // desktop: right edge, never the centre
  const d = pickLaneSlot([], { vw: 1280, vh: 800, heightFor: () => 40, widths: [280], aligns: ['right'], top: 30, bottom: 704, edge: 16 });
  assert.equal(d.x, 1280 - 16 - 280); assert.equal(d.y, 30);
  // a narrow desktop window where the right column crosses the middle: the lane stays above or below it
  const n = pickLaneSlot([{ x: 0, y: 0, width: 820, height: 290 }], { vw: 820, vh: 700, heightFor: () => 60, widths: [280], aligns: ['right'], top: 30, bottom: 604, edge: 16 });
  assert.ok(n && !inter({ x: n.x, y: n.y, width: n.w, height: 60 }, centerKeepout(820, 700)), 'narrow desktop: not mid-screen');
  assert.equal(pickLaneSlot([{ x: 0, y: 0, width: vw, height: vh }], { vw, vh, heightFor: hFor, widths: [300], aligns: ['left'], top: 0, bottom: vh }), null, 'no room -> null (toast waits)');
}
// --- wiring: every legacy surface goes through the lane
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const app = src('./app.js'), events = src('./events.js'), retain = src('./retain.js'), menu = src('./movement-games-menu.js'), fx2 = src('./fx2.js'), lane = src('./notify-lane.mjs');
assert.match(app, /const notifyLane=installNotifyLane\(window\);/);
assert.match(app, /function toast\(html,col,opts=\{\}\)\{return notifyLane\(/, 'app toasts use the lane');
assert.match(app, /function evBanner\(html,col\)\{if\(laneCompact\(\)&&!Q\.has\('shot'\)\)return void toast\(html,col,/, 'phones: event banners ride the compact lane');
assert.match(app, /return void toast\([^;]*\);notifyLane\.banner\(/, 'desktop event banners are gated by the lane');
assert.match(app, /function tipToast\(t\)\{notifyLane\(\{text:t,[^}]*key:'taptip'/, 'tap hints use the lane, not a mid-screen #tapTip');
assert.match(app, /const tip=m=>\{if\(laneCompact\(\)\)\{notifyLane\(\{text:'Tap ✕ Exit to change view'/, 'phones: the exit-view hint uses the lane');
assert.match(app, /priority:'low',key:'swap:'/, 'swap feed is low priority, deduped per pool');
assert.ok(!/id='whaleToast'/.test(app), 'whale alert no longer has its own fixed button');
assert.match(app, /window\.__bcToast=\(text,col,opts\)=>notifyLane\(/);
assert.ok(!/id = 'cityToast'/.test(events) && /notify\(\{ text: txt/.test(events), 'city incidents use the lane');
assert.ok(!/toastEl/.test(retain) && /notify\(\{ text: t/.test(retain), 'streak/coin messages use the lane');
assert.match(menu, /priority:mustAct\?'critical':'normal'/, 'menu blockers are critical (shown inline in the menu sheet)');
assert.match(fx2, /__bcNotify\?\.isQuiet\?\.\(\)/, 'burn camera sweep waits for quiet');
for (const sel of ['#loader:not(.done)', '#bcEstatesXaman', '#bcEstatesLivePrompt', '#bcMoveGamesPanel', '[aria-modal="true"]', '#aegisNews[data-expanded]'])
  assert.ok(lane.includes(`'${sel}'`), 'quiet while ' + sel);
for (const sel of ['#joy', '#tbtns', '#aegisNews', '#status', "'button'"]) assert.ok(lane.includes(sel), 'lane avoids ' + sel);
assert.match(lane, /pointer-events:none/); assert.match(lane, /#bcNotifyLane>\.toast\{pointer-events:auto/);
assert.match(lane, /'typing'/); assert.match(lane, /'moving'/);
console.log('Notification lane: queue/dedupe/rate-limit/quiet, collision-free placement, all surfaces routed');
