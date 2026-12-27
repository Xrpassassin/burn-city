// Space escorts (Dec 27 2026, Derrik: chicken followers → space eggs, RACC raccoons → wingmen): pure rules shared by the
// client (space-eggs.mjs, space-combat.mjs, raccoon-companion.mjs), the server (space-mmo.js, space-patrol.js,
// space-escorts.js) and the tests. No three.js, no DOM.
//
// Eggs: one little egg per Chicken Run follower you have out on foot (cap EGG_MAX), cosmetic only, escorting your hull in
//       a slow tumbling ring while you fly. Peers see them through presence `eg` (server clamps it to the verified flock).
// Raccoons: one raccoon per RACC NFT held (issuer rXYdhW4ZHdzt27VuHJgNwbD1aJjcKZJ9M taxon 0, server/nft-collections.js),
//       max RACC_MAX. On foot they follow like the chickens (behind-right); in space each flies its own small ship in a
//       tight diamond under your tail and fights with the squadron. Damage is fixed here (RACC_WING.dps), never taken
//       from the client: the shared battle (server/space-patrol.js) forces it for wire class RACC_WIRE_CLS.

export const RACC_MAX = 5;
export const EGG_MAX = 4;
export const RACC_WIRE_CLS = 4;                 // presence `wg` class index for a raccoon wingman (0..3 = squadron classes)
export const RACC_NAMES = Object.freeze(['Bandit', 'Rascal', 'Ringtail', 'Masky', 'Scraps']);
export const RACC_COLOR = 0x00ffa8;             // RACC tower theme (app.js THEME.RACC)
// Balance: a raccoon ship is a light interceptor. 5 raccoons together ≈ 22 dps, about one Tier-2 troop pair, below a single
// Tier-3 veteran's 13-15 dps each ×2; they die fast (40 hull + 18 shield) and sit out RACC_DOWN_MS after being shot down.
export const RACC_WING = Object.freeze({ cls: 'interceptor', maxHull: 40, maxShield: 18, dps: 4.5, speed: 365, turn: 1.95, range: 620, rate: 4, scale: .6 });
export const RACC_DOWN_MS = 60000;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; };

// 0 / 1 / 5 / 7 RACC held → 0 / 1 / 5 / 5 raccoons
export function raccoonCount(held) { return clamp(int(held), 0, RACC_MAX); }
// count RACC NFTs in a server/nft.js holdings list ([{ id, key }])
export function raccHeld(list) { return Array.isArray(list) ? list.filter(n => n && n.key === 'racc').length : 0; }
export function eggCount(followers) { return clamp(int(followers), 0, EGG_MAX); }
export const raccName = i => RACC_NAMES[clamp(int(i), 0, RACC_MAX - 1)];

// On-foot raccoon follow slots: behind and to the player's RIGHT (chickens use the left), a loose column.
export const RACC_FOOT_SLOTS = Object.freeze([
  Object.freeze({ back: 1.15, side: 0.8 }), Object.freeze({ back: 1.95, side: 1.45 }), Object.freeze({ back: 2.05, side: 0.35 }),
  Object.freeze({ back: 2.8, side: 1.1 }), Object.freeze({ back: 2.95, side: 1.9 }),
]);

// Space formation slot for raccoon i: a tight echelon off your wingtips, the outer pair and the fifth a little AHEAD of
// the hull, so even a 390 px portrait chase camera (58 m back, ~±20 m visible at the hull) keeps them on screen and none
// sits between the camera and the ship. ≥ 16 m apart and from the pilot (their separation radius). dir = the pilot's nose.
export const RACC_SPACE_SLOTS = Object.freeze([[-16, 4, -3], [16, 4, -3], [-24, -9, 3], [24, -9, 3], [0, -16, 10]]);   // [side, back, up] metres
export function raccoonSlot(player, i) {
  const d = player.dir || { x: 0, y: 0, z: -1 };
  const l = Math.hypot(d.z, d.x) || 1, right = { x: -d.z / l, y: 0, z: d.x / l };
  const off = RACC_SPACE_SLOTS[clamp(int(i), 0, RACC_MAX - 1)];
  return { x: player.x + right.x * off[0] - d.x * off[1], y: player.y - d.y * off[1] + off[2], z: player.z + right.z * off[0] - d.z * off[1] };
}

// Combat numbers for raccoon wingman i (space-combat.mjs roster entry; fixed, not levelled, so the server cap is exact).
export function raccoonCombat(i) {
  return { key: 'r:' + i, raccoon: true, rslot: clamp(int(i), 0, RACC_MAX - 1), name: raccName(i), cls: RACC_WING.cls, maxHull: RACC_WING.maxHull, maxShield: RACC_WING.maxShield,
    dps: RACC_WING.dps, speed: RACC_WING.speed, turn: RACC_WING.turn, range: RACC_WING.range, rate: RACC_WING.rate };
}

// Egg escort pose, ship-local: egg i of n circles the hull in a tilted ring that slowly precesses; each egg tumbles.
// Returns { x, y, z } (metres, +x right, +y up, -z forward) and a tumble angle. r grows a little with the hull length.
export function eggOffset(i, n, t, hullLen = 16) {
  // ring centred a little AHEAD of the hull (z -6) so the near side never swings into the chase camera
  n = Math.max(1, n | 0); const r = 8 + hullLen * .45, a = t * .55 + i * Math.PI * 2 / n, tilt = .45 + .12 * Math.sin(t * .21);
  const x = Math.cos(a) * r, zr = Math.sin(a) * r;
  return { x, y: 3 + zr * Math.sin(tilt) + Math.sin(t * 1.7 + i * 1.3) * 1.2, z: zr * Math.cos(tilt) - 6, spin: t * (1.1 + i * .17) + i, bob: Math.sin(t * 2.2 + i) };
}
// fade target: eggs only while you fly free in space (not docked, landing, drilling or seated)
export function eggsWanted({ flying = false, docked = false, seated = false, n = 0 } = {}) { return !!flying && !docked && !seated && n > 0; }

// Peer presence: `eg` count (0..EGG_MAX), and the wire class of a wingman.
export function peerEggs(v) { return eggCount(v); }
export const isRaccWire = c => (c | 0) === RACC_WIRE_CLS;

// Kill switches: ?spaceeggs=0 / ?raccoons=0 (client), SPACE_EGGS=0 / RACC_ESCORTS=0 (server).
export function flagOn(name, search = (typeof location !== 'undefined' ? location.search : '')) {
  try { return new URLSearchParams(search).get(name) !== '0'; } catch { return true; }
}
