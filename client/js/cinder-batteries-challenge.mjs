import { createCityChallenge } from './cinder-batteries-challenge-core.mjs';

export function createChallengeHud() {
  const game = createCityChallenge();
  let root, button, notice, inZone = false, phase = 'idle', spoken = '', oldEnabled = false;
  function mount() {
    root = document.createElement('section');
    root.id = 'bcCinderChallenge';
    root.setAttribute('aria-label', 'BURN City arcade challenge');
    root.style.cssText = 'position:fixed;z-index:65;top:calc(env(safe-area-inset-top, 0px) + 156px);left:50%;transform:translateX(-50%);max-width:70vw;display:grid;justify-items:center;gap:5px;text-align:center;color:#fff4df;font:700 14px system-ui;pointer-events:none';
    notice = document.createElement('span');
    notice.setAttribute('role', 'status');
    notice.style.cssText = 'padding:5px 10px;border-radius:7px;background:#261709f5;border:1px solid #ffa759';
    button = document.createElement('button'); button.type = 'button';
    button.style.cssText = 'min-height:44px;padding:6px 14px;border:1px solid #ffbc75;border-radius:9px;background:#281c12f5;color:#fff1dd;font:700 14px system-ui;pointer-events:auto;touch-action:manipulation';
    for (const event of ['pointerdown', 'pointerup']) button.addEventListener(event, e => e.stopPropagation());
    button.addEventListener('click', e => {
      e.stopPropagation();
      const now = performance.now(), show = inZone && !document.hidden;
      if (game.act(show, now)) frame(show, now);
    });
    root.append(notice, button);
    document.body.append(root);
    document.addEventListener('visibilitychange', () => { if (document.hidden) frame(false, performance.now()); });
  }
  function frame(enabled, now) {
    inZone = Boolean(enabled);
    const next = game.advance(inZone, now);
    if (!root && !inZone) return;
    if (!root) mount();
    if (oldEnabled !== inZone) { root.style.display = inZone ? 'grid' : 'none'; oldEnabled = inZone; }
    if (button.textContent === '' || next !== phase) {
      root.dataset.phase = next;
      button.textContent = next === 'warning' ? 'Break off' : 'Provoke city defenses';
      button.disabled = next === 'repelled';
      button.hidden = next === 'repelled';
      notice.hidden = next === 'idle';
      notice.style.boxShadow = next === 'repelled' ? '0 0 24px #ff983b70' : 'none';
    }
    phase = next;
    const line = phase === 'warning' ? 'CITY DEFENSE · ' + game.seconds(now) + ' s'
      : phase === 'repelled' ? 'Repelled · boost recovering' : '';
    if (line !== spoken) { notice.textContent = line; spoken = line; }
  }
  return { frame, phase: () => phase, suppressBoost: () => phase === 'repelled' && inZone && !document.hidden };
}
