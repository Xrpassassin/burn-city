// Planets are seen from space only (Derrik, Dec 9, 2026). City and ground scenes (BURN City, chain cities) draw no planet;
// the Meme Planet stays visible and landable in the space zone (space-roam / Far Wake), and a City "fly to the Meme Planet"
// becomes a CB1 climb into space with the planet as the waypoint. ?planetsky=1 restores the old City-sky globe + direct flight.
export function planetSkyPolicy(search = '') {
  const q = new URLSearchParams(search), planet = q.get('memes') !== '0', roam = q.get('roam') !== '0';
  const citySky = planet && q.get('planetsky') === '1';
  return Object.freeze({
    planet,                                   // the Meme Planet exists at all (?memes=0 = off)
    citySky,                                  // draw the distant globe in the City sky + allow the in-atmosphere flight to it
    viaSpace: planet && !citySky && roam,     // a City launch to the planet climbs into space instead
  });
}
// how SP.launch treats a destination: 'direct' (old in-atmosphere flight), 'space' (climb to open space), or 'refuse'
export function planetLaunchRoute(policy, destination) {
  if (destination !== 'memes-planet') return 'other';
  if (!policy.planet) return 'refuse';
  if (policy.citySky) return 'direct';
  return policy.viaSpace ? 'space' : 'refuse';
}
