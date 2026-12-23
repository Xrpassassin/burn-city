// Local Far Wake scene logic. Times below are gameplay pacing, not simulated weapons.
export const WARNING_MS = 5000;
const QUIET_BEFORE_END_MS = 1500;
export function createCityChallenge() {
  let deadline = 0, lastContact = -Infinity;
  const clear = () => { deadline = 0; lastContact = -Infinity; };
  function advance(inZone, now) {
    if (!inZone || !Number.isFinite(now)) { clear(); return 'idle'; }
    if (!deadline) return 'idle';
    if (now < deadline) return 'warning';
    // A single contact followed by ceasing fire lets Tower Control stand down.
    const intercept = lastContact >= deadline - QUIET_BEFORE_END_MS && now < deadline + 500;
    clear();
    return intercept ? 'intercepted' : 'idle';
  }
  function contact(inZone, now) {
    if (!inZone || !Number.isFinite(now) || deadline && now >= deadline) return false;
    if (!deadline) deadline = now + WARNING_MS;
    lastContact = now;
    return true;
  }
  return { advance, contact, seconds: now => deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0 };
}
