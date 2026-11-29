// Human motion pass (Nov 29, 2026): re-authored NPC clips ship next to the clips they replaced, which stay in the same
// GLB renamed '<name>@classic' (scripts/npc-motion/*.mjs). pick() is called once on a loaded gltf.animations array:
// normally it drops the '@classic' copies; with ?gait=classic it puts them back under their old names (the kill switch).
// fadeIn(): bring a looping action back in without reset(), so a zombie / survivor keeps its place in the step cycle
// instead of popping to frame 0 every time it starts walking again (classic: the old reset().fadeIn()).
export const CLASSIC = '@classic';
export const on = typeof location === 'undefined' || new URLSearchParams(location.search).get('gait') !== 'classic';
export function pick(animations, classic = !on) {
  const list = Array.isArray(animations) ? animations : [];
  if (!classic) return list.filter(c => !c?.name?.endsWith(CLASSIC));
  const old = new Map(list.filter(c => c?.name?.endsWith(CLASSIC)).map(c => [c.name.slice(0, -CLASSIC.length), c]));
  return list.filter(c => !c?.name?.endsWith(CLASSIC)).map(c => { const o = old.get(c.name); if (!o) return c; const k = o.clone(); k.name = c.name; return k; });
}
export function fadeIn(action, d, classic = !on) {
  if (!action) return action;
  if (classic || !action.isRunning?.() && action.time === 0) return action.reset().fadeIn(d).play();
  action.enabled = true; action.paused = false; return action.fadeIn(d).play();
}
