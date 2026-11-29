// Arena Zombies idle life (human motion pass B, Nov 29, 2026). VISUAL ONLY: the human infected's licensed Idle (also the
// Ashen Warden's) is a statue (joint motion 1.9/1000 leg lengths per frame, a frozen frame). While a zombie plays its Idle
// this adds a slow ragged breath (chest), a weight sway (spine) and a lolling, twitching head on top of the clip, after
// the mixer has written the pose, so nothing accumulates. Each zombie breathes on its own phase. It only reads the id and
// the clock it is given; it never touches the snapshot (position, yaw, speed, hitbox) or server state.
const TAU = Math.PI * 2;
export function idleBones(root) {
  const pick = re => { let b = null; root.traverse(o => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b; };
  const chest = pick(/^spine_0?3/i) || pick(/spine2|chest/i), spine = pick(/^spine_0?2/i) || pick(/^spine1?$/i), neck = pick(/^neck/i), head = pick(/^head/i);
  return chest && head ? { chest, spine, neck, head, w: 0 } : null;
}
const h = id => { let x = 7; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) | 0; return ((x >>> 0) % 997) / 997; };
// angles (radians, about each bone's local x = bend, z = side, y = turn) for time t and zombie id; exported for tests
export function idleOffsets(t, id) {
  const p = h(id), br = Math.sin(TAU * (t * .23 + p)), sway = Math.sin(TAU * (t * .11 + p * 1.7));
  const twitch = Math.max(0, Math.sin(TAU * (t * .07 + p * 3.1))) ** 24;   // a short jerk every ~14 s
  return { chest: [.035 * br, .02 * sway, 0], spine: [.015 * br, .03 * sway, .02 * sway], neck: [.04 + .03 * Math.sin(TAU * (t * .17 + p)), 0, .05 * sway],
    head: [.03 * Math.sin(TAU * (t * .29 + p * 2.3)) + .12 * twitch, .07 * Math.sin(TAU * (t * .13 + p)) - .15 * twitch, .08 * sway] };
}
const _e = { x: 0, y: 0, z: 0 };
export function applyIdleLife(THREE, life, t, id, target, dt) {
  if (!life) return;
  life.w += (target - life.w) * Math.min(1, Math.max(0, dt) * 4);   // eases in / out over ~0.25 s
  if (life.w < .002) return;
  const o = idleOffsets(t, id), q = life.q || (life.q = new THREE.Quaternion()), e = life.e || (life.e = new THREE.Euler());
  for (const k of ['chest', 'spine', 'neck', 'head']) { const b = life[k]; if (!b) continue; e.set(o[k][0] * life.w, o[k][1] * life.w, o[k][2] * life.w); b.quaternion.multiply(q.setFromEuler(e)); }
}
