import assert from 'node:assert/strict';
import {
  STATIC_LANDMARKS,
  resolveGhostLandmarks,
  findNearestLandmark,
  formatDistance,
  ghostContextLine,
  ghostOfflineReply,
  computeTransmatPose,
  shouldHideGhost,
  easeInOutCubic,
} from './city-ghost-core.mjs';

// 1. Easing boundaries
assert.equal(easeInOutCubic(0), 0);
assert.equal(easeInOutCubic(0.5), 0.5);
assert.equal(easeInOutCubic(1), 1);

// 2. Landmark resolution overrides live coordinates from scene nodes
const resolved = resolveGhostLandmarks({
  nodes: { BURN: { pos: { x: 111, z: -222 }, h: 90 }, XRP: { pos: { x: 0, z: 0 }, h: 75 } },
  estate: { islandEntrance: { x: 300, z: 150 } },
  undercroft: { ready:true,spot:()=>({x:-90,z:80}) },
  fish:{dock:{base:{x:210,z:30},dir:{x:1,z:0}}},airport:{ready:true,citizenPosts:{west:{x:-120,z:-526}}},
});
assert.equal(resolved.length, STATIC_LANDMARKS.length);
assert.equal(resolved.find((l) => l.id === 'burn').x, 111);
assert.equal(resolved.find((l) => l.id === 'burn').z, -222);
assert.equal(resolved.find((l) => l.id === 'estates').x, 300);
assert.equal(resolved.find((l) => l.id === 'undercroft').x, -90);
assert.equal(resolved.find(l=>l.id==='beach').x,226);
assert.equal(resolved.find(l=>l.id==='airport').z,-526);
assert.equal(resolved.find(l=>l.id==='golf').navigable,false);
assert.equal(resolved.find(l=>l.id==='homefront').x,null);
const zero=resolveGhostLandmarks({nodes:{BURN:{pos:{x:0,z:0}}},undercroft:{ready:true,spot:()=>({x:0,z:0})}});
assert.equal(zero.find(l=>l.id==='burn').x,0);
assert.equal(zero.find(l=>l.id==='undercroft').z,0);
assert.equal(findNearestLandmark({x:0,z:0},resolveGhostLandmarks({})).landmark,null);
assert.equal(ghostOfflineReply('where is golf',{landmarks:resolved}).suggestWaypoint,undefined);
assert.equal(ghostOfflineReply('how does an AMM burn work',{landmarks:resolved}).suggestWaypoint,undefined);
assert.equal(ghostOfflineReply('where can I go fishing?',{landmarks:resolved}).suggestWaypoint,'beach');

// 3. Nearest landmark detection
const nearBurn = findNearestLandmark({ x: 115, z: -220 }, resolved);
assert.equal(nearBurn.landmark.id, 'burn');
assert.equal(nearBurn.inside, true);
assert.equal(nearBurn.zoneName, 'BURN Tower');
assert.equal(formatDistance(42), '42 m');
assert.equal(formatDistance(1500), '1.5 km');

// 4. Context lines & offline Q&A
const line = ghostContextLine({ mode: 'explore', nearest: nearBurn });
assert.ok(line.includes('BURN Tower'));
const wpLine = ghostContextLine({ mode: 'explore', waypoint: resolved[0], waypointDist: 120 });
assert.ok(wpLine.includes('120 m'));
const droneReply = ghostOfflineReply('how do I launch my drone?', { mode: 'explore', landmarks: resolved });
assert.equal(droneReply.suggestAction, 'fly');
const estateReply = ghostOfflineReply('where is estates island?', { mode: 'explore', landmarks: resolved });
assert.equal(estateReply.suggestWaypoint, 'estates');

// 5. Transmat pose interpolation endpoints & mid-point portal visibility
const startCam = { x: 0, y: 3, z: 10 }, endCam = { x: 0, y: 38, z: 22 };
const startLook = { x: 0, y: 2, z: 0 }, endLook = { x: 0, y: 12, z: -20 };
const p0 = computeTransmatPose({ direction: 'ascend', progress: 0, startCam, endCam, startLook, endLook });
const pMid = computeTransmatPose({ direction: 'ascend', progress: 0.5, startCam, endCam, startLook, endLook });
const p1 = computeTransmatPose({ direction: 'ascend', progress: 1, startCam, endCam, startLook, endLook });
assert.equal(p0.cam.y, 3);
assert.equal(p1.cam.y, 38);
assert.equal(pMid.portalScale, 1);
assert.ok(pMid.beamIntensity > 0.99);
assert.ok(pMid.fovOffset > 5);
assert.equal(p0.avatarDissolve, 0);
assert.equal(p1.avatarDissolve, 1);

// 6. Visibility rules
assert.equal(shouldHideGhost({ mode: 'explore' }), false);
assert.equal(shouldHideGhost({ mode: 'fly' }), true);
assert.equal(shouldHideGhost({ mode: 'fly', transmatActive: true }), false);
assert.equal(shouldHideGhost({ mode: 'explore', undercroftActive: true }), true);

console.log('city-ghost-core.test.mjs: ALL PASSED');
