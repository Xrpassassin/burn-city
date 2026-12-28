// Real bodies for the City's role people (events.js crews, suspects, show fans; airport travellers): which scanned
// citizen (client/assets/citizens, CC BY 4.0, credits in city-credits.html) plays each role, and the far-LOD
// instance tint that dresses it (1.8 grey = the scan's own colours; the near rig gets tint / 1.8).
// Pure: no three import, no DOM. Kill switch: ?npcs=classic keeps the primitive figures (npc-limbs.mjs / capsules).
export const NPCS_CLASSIC = typeof location !== 'undefined' && new URLSearchParams(location.search).get('npcs') === 'classic';

const CIVILIANS = ['casual-w', 'blonde-black', 'trekker', 'athletic-black', 'keys-portrait', 'casual-m-b', 'elegance-black-b', 'gothic-elegance', 'exec-navy'];
export const ROLE_LOOKS = Object.freeze({
  cop: [{ model: 'patrol-officer' }],                                   // navy patrol uniform scan
  medic: [{ model: 'patrol-officer', tint: [1.35, 1.75, 2.35] }],       // same uniform cut, lighter EMS blue
  fire: [{ model: 'army-officer', tint: [2.25, 1.85, .95] }],          // field uniform + boots tinted turnout tan
  suspect: [{ model: 'inked-warrior' }, { model: 'casual-m-b', tint: [1.25, 1.25, 1.3] }, { model: 'trekker', tint: [1.3, 1.3, 1.3] }],
  fan: CIVILIANS.map(model => ({ model })),
  traveler: CIVILIANS.map(model => ({ model })),
});

// small integer hash so a role's pick is stable per seed but mixes across people
const mix = n => { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); return (n ^ (n >>> 15)) >>> 0; };

export function realLook(role, seed = 0) {
  const list = ROLE_LOOKS[role]; if (!list) return null;
  const pick = list[mix(seed | 0) % list.length];
  if (pick.tint) return { model: pick.model, tint: pick.tint.slice() };
  // civilians: a slight per-person brightness/warmth shift so two of one scan in a crowd don't read as twins
  if (role === 'fan' || role === 'traveler') { const h = mix(seed * 7 + 3) / 4294967296, b = 1.62 + h * .34, w = (mix(seed * 13 + 1) / 4294967296 - .5) * .12;
    return { model: pick.model, tint: [b * (1 + w), b, b * (1 - w)] }; }
  return { model: pick.model, tint: null };
}

// Adds a real body through the citizens module when it is up (and not ?npcs=classic / ?citizens=0); null = keep the
// caller's primitive figure.
export function addRealPerson(role, seed, at) {
  if (NPCS_CLASSIC || typeof window === 'undefined') return null;
  const CC = window.__cityCitizens; if (!CC || !CC.ready || typeof CC.addExtra !== 'function') return null;
  const look = realLook(role, seed); if (!look) return null;
  return CC.addExtra({ ...look, x: at.x, z: at.z, y: at.y || 0, yaw: at.yaw || 0 });
}
