import { createCityChallenge } from './cinder-batteries-challenge-core.mjs';

export function createChallengeHud(notify) {
  const game = createCityChallenge();
  let root, phase = 'idle', spoken = '';
  function show(line) {
    if (!root && line) {
      root = document.createElement('aside');
      root.id = 'bcCinderChallenge';
      root.setAttribute('role', 'status');
      root.style.cssText = 'position:fixed;z-index:65;top:calc(env(safe-area-inset-top, 0px) + 156px);left:50%;transform:translateX(-50%);width:max-content;max-width:75vw;padding:8px 12px;border-left:3px solid #ffa759;border-radius:3px;background:#261709f5;color:#fff4df;text-align:center;font:700 14px system-ui;pointer-events:none';
      document.body.append(root);
      document.addEventListener('visibilitychange', () => { if (document.hidden) frame(false, performance.now()); });
    }
    if (!root) return;
    root.hidden = !line;
    if (line !== spoken) { root.textContent = line; spoken = line; }
  }
  function frame(inZone, now) {
    phase = game.advance(inZone && !document.hidden, now);
    show(phase === 'warning' ? 'TOWER CONTROL: Cease fire and break off · ' + game.seconds(now) + ' s' : '');
    if (phase === 'intercepted') notify?.('Intercepted above BURN City · ship recovered near the ISS');
    return phase === 'intercepted';
  }
  return { frame, contact: (inZone, now) => !document.hidden && game.contact(inZone, now), phase: () => phase };
}
