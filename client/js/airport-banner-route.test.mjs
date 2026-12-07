import test from 'node:test';
import assert from 'node:assert/strict';
import { bannerFlightPose } from './airport-banner-route.mjs';
const time = phase => phase - (1700000000 % 240) + 240 * 200;
test('aerial plane follows its shared path, points along the airborne legs and keeps tow gear airborne', () => {
  for (const phase of [45, 66, 99, 125, 145, 162]) {
    const pose = bannerFlightPose(time(phase)), next = bannerFlightPose(time(phase) + .01);
    const motion = Math.atan2(next.x - pose.x, next.z - pose.z);
    assert.ok(Math.cos(pose.yaw - motion) > .999, 'nose must follow travel');
    assert.ok(pose.showBanner);
    assert.equal(bannerFlightPose(time(phase) + 480).slot, pose.slot);
  }
  for (const phase of [0, 14, 27, 38, 169]) assert.equal(bannerFlightPose(time(phase)).showBanner, false);
  for (const phase of [170, 170.3, 200]) assert.equal(bannerFlightPose(time(phase)).visible, false);
});
test('heading stays continuous across all visible waypoints without swiveling through the back', () => {
  for (const phase of [14, 25, 38, 55, 82, 112, 140, 158]) {
    const l = bannerFlightPose(time(phase) - 1e-4), r = bannerFlightPose(time(phase) + 1e-4);
    assert.ok(Math.cos(l.yaw - r.yaw) > .999999);
    assert.ok(Math.hypot(l.x-r.x,l.y-r.y,l.z-r.z) < .001);
  }
});
