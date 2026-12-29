// npc-gait.mjs (City events' responders / suspects / show crowd; Nov 29, 2026) + the citizens idle sway + kill switch.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGait, stepGait, strideAt, GAIT } from './npc-gait.mjs';
import { citizenRenderYaw, SHARED_OFFICER } from './citizens-core.mjs';
const dt = 1 / 60;
// 1) no instant start, no snap turn, stops on the spot, cadence follows distance
{ const g = makeGait(.3); let x = 0, z = 0, prevYaw = null, maxTurn = 0, vs = [];
  for (let i = 0; i < 60 * 8; i++) { const r = stepGait(g, x, z, 6, 6, 1.6, dt); if (prevYaw !== null) maxTurn = Math.max(maxTurn, Math.abs(Math.atan2(Math.sin(r.yaw - prevYaw), Math.cos(r.yaw - prevYaw)))); prevYaw = r.yaw; x = r.x; z = r.z; vs.push(g.v); }
  assert.ok(vs[1] < .1, 'speed eases in (' + vs[1] + ')'); assert.ok(Math.max(...vs) > 1.4, 'reaches walking pace');
  assert.ok(maxTurn <= GAIT.turn * dt + 1e-9, 'heading never snaps'); assert.ok(Math.hypot(x - 6, z - 6) < .1, 'arrives'); assert.ok(g.v < .05, 'and stops');
}
{ // a target behind: pivots first (no walking backwards), then walks
  const g = makeGait(.1); g.yaw = 0; const r = stepGait(g, 0, 0, 0, -5, 1.5, dt); assert.ok(Math.hypot(r.x, r.z) < 1e-3, 'pivot before walking off');
}
{ // phase advances by distance / stride: half the speed = half the cadence (no foot sliding look)
  const run = sp => { const g = makeGait(0); let x = 0, z = 0; for (let i = 0; i < 120; i++) { const r = stepGait(g, x, z, 0, 100, sp, dt); x = r.x; z = r.z; } const p0 = g.ph, z0 = z; let r; for (let i = 0; i < 30; i++) { r = stepGait(g, x, z, 0, 100, sp, dt); x = r.x; z = r.z; } return { dph: (g.ph - p0 + 1) % 1, d: z - z0, v: g.v }; };
  for (const sp of [.9, 1.6]) { const o = run(sp); assert.ok(Math.abs(o.dph - o.d / strideAt(o.v)) < 1e-6, 'cycle = distance / stride at ' + sp + ' m/s'); }
  assert.ok(strideAt(.7) < strideAt(1.4) && strideAt(1.4) < strideAt(2.2), 'shorter steps when slower');
}
{ // footfall bob twice per cycle, roll to the stance side, idle sway when standing; two people out of step
  const a = makeGait(.0), b = makeGait(.37); let xa = 0, xb = 0, za = 0, zb = 0, same = 0;
  for (let i = 0; i < 300; i++) { const ra = stepGait(a, xa, za, 0, 50, 1.4, dt), rb = stepGait(b, xb, zb, 0, 50, 1.4, dt); xa = ra.x; za = ra.z; xb = rb.x; zb = rb.z; if (i > 120 && Math.abs(ra.y - rb.y) < .002) same++; }
  assert.ok(same < 60, 'two walkers do not bob in lockstep');
  const s = makeGait(.5); const p1 = stepGait(s, 0, 0, 0, 0, 1.4, dt); let p2; for (let i = 0; i < 60; i++) p2 = stepGait(s, 0, 0, 0, 0, 1.4, dt);
  assert.ok(p1.arrived && p2.y === 0 && Math.abs(p2.roll - p1.roll) + Math.abs(p2.pitch - p1.pitch) > 1e-4, 'standing people breathe/sway, no bob');
}
// 2) wiring + kill switch
const ev = readFileSync(new URL('./events.js', import.meta.url), 'utf8'), cz = readFileSync(new URL('./citizens.mjs', import.meta.url), 'utf8');
assert.match(ev, /GAIT_ON = new URLSearchParams\(location\.search\)\.get\('gait'\) !== 'classic'/);
assert.match(ev, /if \(!GAIT_ON\) for \(const p of people\) \{ if \(!p\.tgt\) continue;.*Math\.abs\(Math\.sin\(t \* 9 \+ p\.ph\)\) \* \.05/, 'the old slide + bob stays behind ?gait=classic');
assert.match(ev, /stepGait\(g, q\.x, q\.z, to\.x, to\.z, p\.sp, dt\)/); assert.match(ev, /rotation\.order = 'YXZ'/);
assert.match(cz, /const GAIT_ON = Q\.get\('gait'\) !== 'classic'/);
// Both render LODs must retain idle sway and route lean. The selected-only visual
// conversation heading takes precedence, including a valid zero yaw; all other
// actors (and the selected actor after release) fall back to their route yaw.
// A server-confirmed startle overrides the local gaze with the shared heading,
// as does the shared officer’s authoritative route. Bounded shared recoil and the optional ambient crowd root term are identical in both LODs.
assert.match(cz, /idleSway\(a, now, _sw\); s\.root\.rotation\.set\(\(a\.scuffling \? Math\.sin\(now \* \.009\) \* \.13 : 0\) \+ _sw\.x - \.18\*\(a\.sharedReactionW\|\|0\) \+ \(a\.crowdPanicPose\?\.root\|\|0\), citizenRenderYaw\(a\), a\.lean \+ _sw\.z\)/, 'near LOD keeps sway and route lean with the conversation heading');
assert.match(cz, /idleSway\(a, now, _sw\); q\.setFromEuler\(eu\.set\(_sw\.x - \.18\*\(a\.sharedReactionW\|\|0\) \+ \(a\.crowdPanicPose\?\.root\|\|0\), citizenRenderYaw\(a\), a\.lean \+ _sw\.z\)\)/, 'far LOD keeps sway and route lean with the same heading fallback');
// Exercise the actual shared near/far heading behavior, including a zero
// conversation yaw, release, authority precedence, and preview-off fallback.
{
  const route={yaw:1.23,chatYaw:0};
  assert.equal(citizenRenderYaw(route),0);
  assert.equal(citizenRenderYaw({...route,chatYaw:null}),route.yaw);
  assert.equal(citizenRenderYaw({...route,sharedSocial:true}),route.yaw);
  assert.equal(citizenRenderYaw({...route,sharedSocial:false}),0);
  assert.equal(citizenRenderYaw({...route,sharedResidentState:'startled'}),route.yaw);
  assert.equal(citizenRenderYaw({...route,named:SHARED_OFFICER}),route.yaw);
  assert.equal(citizenRenderYaw({...route,sharedResidentState:'normal'}),0);
}
assert.doesNotMatch(cz, /customProgramCacheKey = \(\) => 'vat-(?!shared)/, 'still ONE shared citizens program');
console.log('npc-gait: eased starts/stops, rate-limited turns, distance-driven cadence, no lockstep, idle sway, kill switch wired');
