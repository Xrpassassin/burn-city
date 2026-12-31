// Original ship-deck iron lantern. The two material batches and the previous
// pole/light envelope are preserved; only the visible furniture is changed.
export function pirateLanternEnabled(search = '') {
  return new URLSearchParams(search).get('piratelantern') !== '0';
}

// [width, height, depth, x, y, z, role], relative to the deck.
export function pirateLanternParts() {
  const parts = [
    [.25,.12,.25,0,.06,0,'iron'],
    [.21,.16,.21,0,.20,0,'iron'],
    [.14,2.62,.14,0,1.59,0,'iron'],
    [.24,.14,.24,0,2.97,0,'iron'],
    [.58,.10,.58,0,3.05,0,'iron'],
    [.46,.45,.46,0,3.325,0,'lamp'],
    [.62,.08,.62,0,3.59,0,'iron'],
    [.46,.07,.46,0,3.665,0,'iron'],
    [.29,.07,.29,0,3.735,0,'iron'],
    [.12,.03,.12,0,3.785,0,'iron'],
  ];
  for (const x of [-.265,.265]) for (const z of [-.265,.265])
    parts.push([.055,.5,.055,x,3.35,z,'iron']);
  for (const side of [-1,1]) {
    parts.push([.035,.46,.045,0,3.33,side*.247,'iron']);
    parts.push([.045,.46,.035,side*.247,3.33,0,'iron']);
  }
  return parts;
}
