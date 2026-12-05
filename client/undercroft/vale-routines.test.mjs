// Fernhollow routines (vale-routines.mjs): every spot is clear of building footprints, every walk between consecutive plan
// entries (and around every patrol loop) is routed clear of footprints and arrives, schedules cover the whole day,
// sleep hides, ?routines=0 pins everyone at their post.  node client/undercroft/vale-routines.test.mjs
import assert from 'node:assert/strict';
import * as VR from './vale-routines.mjs';
import * as MM from './vale-mmo.mjs';
import * as VS from './vale-story.mjs';

const F = VR.footprints(); assert.ok(F.length >= 5, 'the Crossing has building footprints');
const inside = (x, z, m = 0) => F.find(f => Math.hypot(x - f.x, z - f.z) < f.r + m);
for (const [k, s] of Object.entries(VR.SPOTS)) { assert.ok(!inside(s[0], s[1], .3), `spot ${k} is outside every building`); const [x, z] = VR.toWorld(s[0], s[1]); assert.ok(MM.onVale(x, z), `spot ${k} is walkable ground`); }
for (const h of VR.HUBS) assert.ok(!inside(h[0], h[1], .3), `hub ${h} is outside every building`);
// every townsperson in the story / Dawnmere 2 at the Crossing has a plan
for (const id of VS.FOLK.map(f => f.id).concat(MM.NPCS.filter(n => n.town === 'crossing').map(n => n.id))) assert.ok(VR.PLANS[id], `${id} has a routine`);
for (const [id, P] of Object.entries(VR.PLANS)) { assert.ok(VR.SPOTS[P.post], `${id} post`); for (const e of P.plan) for (const s of [].concat(e[2])) assert.ok(VR.SPOTS[s], `${id} spot ${s}`); }

// walk a -> b with the runtime stepper; never inside a footprint, arrives within a sane time
function walk(a, b, label) {
  const st = { x: a[0], z: a[1], yaw: 0, path: null, tk: null }; let t = 0;
  for (; t < 400; t += .1) {
    const r = VR.step(st, b, .1); if (r.path !== st.path) st.tk = b[0].toFixed(1) + ',' + b[1].toFixed(1); st.path = r.path; st.x = r.x; st.z = r.z;
    const f = inside(st.x, st.z, -.02); assert.ok(!f, `${label}: walked into a building at ${st.x.toFixed(2)},${st.z.toFixed(2)} (${f && f.x},${f && f.z} r${f && f.r})`);
    if (Math.hypot(st.x - b[0], st.z - b[1]) < .4 && !r.moving) break;
  }
  assert.ok(Math.hypot(st.x - b[0], st.z - b[1]) < .6, `${label}: arrives (ended ${st.x.toFixed(1)},${st.z.toFixed(1)} → ${b})`);
  return t;
}
let legs = 0, routed = 0;
for (const [id, P] of Object.entries(VR.PLANS)) {
  const seq = P.plan.slice().sort((a, b) => a[0] - b[0]).map(e => [].concat(e[2])[0]);
  for (let i = 0; i < seq.length; i++) { const a = VR.SPOTS[seq[i]], b = VR.SPOTS[seq[(i + 1) % seq.length]]; if (a === b) continue;
    const path = VR.route(a, b); let p0 = a; for (const w of path) { assert.ok(VR.clear(p0, w, F, .3), `${id} ${seq[i]}→${seq[(i + 1) % seq.length]} leg clear`); p0 = w; }
    if (path.length > 1) routed++; walk(a, b, `${id} ${seq[i]}→${seq[(i + 1) % seq.length]}`); legs++; }
  for (const e of P.plan) if (e[1] === 'patrol') { const L = e[2]; for (let i = 0; i < L.length; i++) { const a = VR.SPOTS[L[i]], b = VR.SPOTS[L[(i + 1) % L.length]]; walk(a, b, `${id} patrol ${L[i]}→${L[(i + 1) % L.length]}`); legs++; } }
}
assert.ok(legs > 30, `walked ${legs} legs`); assert.ok(routed > 0, 'some walks need a detour (the router is exercised)');
// the patrol target itself (the slowly moving post) never sits inside a building
for (const id of ['hale']) for (let h = 0; h < 24; h += .05) { const at = VR.scheduleAt(id, h); assert.ok(!inside(at.x, at.z, -.1) || !at.loop, `${id} patrol post at ${h.toFixed(2)}h inside a building`); }

// schedules: defined all day, sleep hides, wrap at midnight
for (const id of VR.IDS) for (let h = 0; h < 24; h += .25) { const at = VR.scheduleAt(id, h); assert.ok(at && Number.isFinite(at.x) && Number.isFinite(at.z), `${id} @${h}`); assert.equal(at.visible, at.act !== 'sleep'); }
assert.equal(VR.scheduleAt('hale', 3).act, 'sleep'); assert.equal(VR.scheduleAt('wrenna', 23).act, 'work'); assert.equal(VR.scheduleAt('brannoc', 20).act, 'inn');
assert.deepEqual(VR.entryAt(VR.PLANS.hale.plan, 0.5), [22, 'work', 'well'], 'before the first entry, the last one of the day still holds');
// Kit's routine follows the side-quest choice
assert.deepEqual([VR.scheduleAt('kit', 7, { kitWatch: true }).x, VR.scheduleAt('kit', 7, { kitWatch: true }).z], VR.SPOTS.gateW);
assert.deepEqual([VR.scheduleAt('kit', 7).x, VR.scheduleAt('kit', 7).z], VR.SPOTS.stable2);
// nobody stands on someone else's spot (two visible folk standing still less than 0.9 m apart), at any hour, either Kit
for (const kw of [false, true]) for (let h = 0; h < 24; h += .25) { const at = VR.IDS.map(id => [id, VR.scheduleAt(id, h, { kitWatch: kw })]).filter(([, a]) => a.visible && !a.loop);
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(at[i][1].x - at[j][1].x, at[i][1].z - at[j][1].z) > .9, `${at[i][0]} and ${at[j][0]} share a spot at ${h}h`); }
for (const id of VR.IDS) { const s = VR.SPOTS[VR.PLANS[id].post]; for (const k of VR.IDS) if (k < id && VR.SPOTS[VR.PLANS[k].post] === s) assert.fail(`${id} and ${k} share a post (routines=0)`); }
// ?routines=0
for (const id of VR.IDS) { const at = VR.scheduleAt(id, 3, { routines: false }), s = VR.SPOTS[VR.PLANS[id].post]; assert.deepEqual([at.x, at.z, at.visible], [s[0], s[1], true]); }
console.log(`vale-routines tests passed (${legs} walks, ${routed} detoured)`);
