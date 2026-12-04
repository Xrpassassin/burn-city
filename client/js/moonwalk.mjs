import { MOONWALK } from './emote-core.mjs';

export function installMoonwalk(canPlay, onUnavailable) {
  let until = 0, yaw = 0;
  function stop() { until = 0; }
  addEventListener('bc-moonwalk', () => {
    const facing = canPlay();
    if (facing == null) { onUnavailable(); return; }
    yaw = facing;
    until = performance.now() + MOONWALK.duration * 1000;
  });
  addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return {
    stop,
    get active() { return performance.now() < until; },
    get yaw() { return yaw; },
    speed: MOONWALK.speed
  };
}
