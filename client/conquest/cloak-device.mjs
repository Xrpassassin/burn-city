// Optional solo-practice gadget. All timing uses the existing paused battle clock.
export const CLOAK_RULES = Object.freeze({ duration: 5, cooldown: 16, revealRange: 14 });

export function allowsCloakLab(params) {
  return params.get('cloak') === 'lab' && params.get('coop') === '0' &&
    params.get('practice') === '0' && !params.has('token') &&
    !params.has('visit') && !params.has('loadout');
}

export function createCloak() {
  let until = 0, readyAt = 0;
  const active = now => now < until;
  return {
    active,
    activate(now, eligible) {
      if (!eligible || active(now) || now < readyAt) return false;
      until = now + CLOAK_RULES.duration;
      // Even an early reveal must wait out the same full recharge.
      readyAt = now + CLOAK_RULES.cooldown;
      return true;
    },
    reveal(now) { if (active(now)) until = now; },
    // Unknown/non-finite range deliberately fails open: no accidental invulnerability.
    detectable(now, distance) {
      return !active(now) || !Number.isFinite(distance) || distance <= CLOAK_RULES.revealRange;
    },
    status(now) {
      if (active(now)) return { phase: 'active', seconds: Math.ceil(until - now) };
      if (now < readyAt) return { phase: 'cooldown', seconds: Math.ceil(readyAt - now) };
      return { phase: 'ready', seconds: 0 };
    },
  };
}

export function contestingPost(player, posts, radius) {
  return posts.some(p => (p.own !== player.side || p.prog !== (player.side === 'p' ? 1 : -1)) &&
    (player.x - p.x) ** 2 + (player.z - p.z) ** 2 <= radius * radius);
}

export function mountCloak({ document, activate, status, blocked }) {
  const button = document.createElement('button');
  button.id = 'cqCloak';
  button.type = 'button';
  const vitals = document.getElementById('cqVit');
  vitals.append(button);
  const style = document.createElement('style');
  style.textContent = `
    #cqVit #cqCloak { grid-column:1/-1; width:100%; font-size:11px; line-height:1.25;
      padding:4px; color:#c3f5fd; border-color:#5faec1; background:#12313a; }
    #cqVit #cqCloak[aria-pressed=true] { color:#e4fbff; border-color:#9df2ff; background:#1b5662; }
    #cqVit #cqCloak:disabled:not([aria-pressed=true]) { opacity:.75; }
  `;
  document.head.append(style);
  button.addEventListener('click', activate);
  let previous = '';
  function paint() {
    const { phase, seconds } = status();
    const text = phase === 'active' ? `Cloaked · ${seconds}s` :
      phase === 'cooldown' ? `Recharging · ${seconds}s` : blocked() ? 'Leave capture ring' : 'Cloak [V]';
    if (text === previous) return;
    previous = text;
    button.textContent = text;
    button.disabled = phase !== 'ready' || blocked();
    button.setAttribute('aria-pressed', String(phase === 'active'));
  }
  paint();
  return { paint };
}
