const PATH = [
  [0, -220, 2.5, -610], [14, -360, 2.5, -672], [25, -480, 2.5, -720],
  [38, -170, 9, -700], [55, 80, 42, -570], [82, 260, 70, -240],
  [112, 160, 78, 160], [140, -140, 58, 330], [158, -520, 30, 100], [170, -900, 4, -300],
];
const CYCLE = 240, CLOCK_OFFSET = 1700000000 % CYCLE;
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => x * x * (3 - 2 * x);
const mod = (x, n) => ((x % n) + n) % n;
const yaw = (a, b) => Math.atan2(b[1] - a[1], b[3] - a[3]);
const blendAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const midAngle = (a, b) => blendAngle(a, b, .5);

export function bannerFlightPose(seconds, offset = 0) {
  const time = seconds + offset + CLOCK_OFFSET;
  const phase = mod(time, CYCLE), slot = mod(Math.floor(time / CYCLE), 2);
  if (phase >= PATH.at(-1)[0]) return { visible: false, phase, slot };
  const i = PATH.findIndex(frame => frame[0] > phase) - 1;
  const a = PATH[i], b = PATH[i + 1], before = PATH[i - 1], after = PATH[i + 2];
  const u = clamp((phase - a[0]) / (b[0] - a[0])), t = ease(u);
  const x = a[1] + (b[1] - a[1]) * t, y = a[2] + (b[2] - a[2]) * t, z = a[3] + (b[3] - a[3]) * t;
  const heading = yaw(a, b), taxi = y < 12;
  // Almost opposite taxi-to-runway headings need a brief pivot while movement slows at the waypoint.
  const entry = before ? midAngle(yaw(before, a), heading) : heading;
  const exit = after ? midAngle(heading, yaw(b, after)) : heading;
  const facing = u < .15 ? blendAngle(entry, heading, ease(u / .15))
    : u > .85 ? blendAngle(heading, exit, ease((u - .85) / .15)) : heading;
  const pitch = -Math.atan2(b[2] - a[2], Math.hypot(b[1] - a[1], b[3] - a[3])) * .8;
  return { visible: true, phase, slot, x, y, z, yaw: facing, pitch, showBanner: !taxi };
}
