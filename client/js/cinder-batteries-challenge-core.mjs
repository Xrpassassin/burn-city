// Local arcade encounter. No persistence, damage, player identities or shared state.
export const WARNING_MS = 5000, RECOVERY_MS = 3000;
export function createCityChallenge() {
  let phase = 'idle', deadline = 0;
  function reset() { phase = 'idle'; deadline = 0; }
  function advance(inZone, now) {
    if (!inZone || !Number.isFinite(now)) reset();
    else if (phase === 'warning' && now >= deadline) {
      deadline += RECOVERY_MS;
      phase = now < deadline ? 'repelled' : 'idle';
    } else if (phase === 'repelled' && now >= deadline) reset();
    return phase;
  }
  function act(inZone, now) {
    const state = advance(inZone, now);
    if (!inZone || !Number.isFinite(now) || state === 'repelled') return false;
    if (state === 'warning') reset();
    else { phase = 'warning'; deadline = now + WARNING_MS; }
    return true;
  }
  return { advance, act, seconds: now => phase === 'warning' ? Math.ceil((deadline - now) / 1000) : 0 };
}

