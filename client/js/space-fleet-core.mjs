// Space Fleet, pure rules (no DOM/three): airport ship pads, docking-port offsets at the ISS and Burn Station, pad
// picking from what other pilots report, and ship-pose helpers shared by space-fleet.mjs and city-space.mjs.
import { PAD } from './city-space-core.mjs';

// six pads: pad 0 is the original CB1 pad; 1–5 sit east of it on the airport's open ground (clear of the ATC tower
// at x 140, the apron x ≤ 145, the taxiway z ≈ -672 and the fuel farm z ≈ -540)
export const FLEET_PADS = Object.freeze([[PAD.x, PAD.z], [PAD.x + 40, PAD.z], [PAD.x + 80, PAD.z], [PAD.x, PAD.z + 38], [PAD.x + 40, PAD.z + 38], [PAD.x + 80, PAD.z + 38]].map(([x, z], i) => Object.freeze({ i, x, z, r: PAD.r })));
export const PORTS = Object.freeze({ iss: 4, bst: 6 });   // server/space-fleet.js PORTS
// ISS berths around the station's own port (metres in the ISS frame: right / up); port 0 = the real docking port
export const ISS_BERTHS = Object.freeze([[0, 0], [34, 0], [-34, 0], [0, -26]]);
export const issBerth = slot => { const b = ISS_BERTHS[slot] || ISS_BERTHS[0]; return { right: b[0], up: b[1] }; };
// Burn Station ports: the dock point rotated round the station's vertical axis, 60° apart
export function stationPort(dockPoint, centre, slot) {
  const a = ((slot | 0) % PORTS.bst) * Math.PI / 3, dx = dockPoint.x - centre.x, dz = dockPoint.z - centre.z;
  return { x: centre.x + dx * Math.cos(a) - dz * Math.sin(a), y: dockPoint.y, z: centre.z + dx * Math.sin(a) + dz * Math.cos(a) };
}
// holding pattern while queued: a slow circle well outside the station (radius metres, seconds per lap)
export function holdPoint(centre, radius, t, lap = 60, phase = 0) { const a = t / lap * Math.PI * 2 + phase; return { x: centre.x + Math.cos(a) * radius, y: centre.y + 40, z: centre.z + Math.sin(a) * radius, dir: { x: -Math.sin(a), y: 0, z: Math.cos(a) } }; }
// pads other pilots are flying from (City snapshot ship field index 5), so the board prompt and the parked ships agree
export function takenPads(peerShips) { const s = new Set(); for (const sh of peerShips) if (Array.isArray(sh) && Number.isInteger(sh[5])) s.add(sh[5]); return s; }
export function nearestPad(x, z, maxGap = 6) { let best = null, bd = maxGap; for (const p of FLEET_PADS) { const d = Math.hypot(x - p.x, z - p.z) - p.r; if (d < bd) { bd = d; best = p; } } return best ? { pad: best, gap: Math.max(0, bd) } : null; }
// a nose direction → yaw/pitch in the City presence convention (yaw = atan2(dx, -dz), pitch = asin(dy))
export function poseOf(dir) { const l = Math.hypot(dir.x, dir.y, dir.z) || 1; return { yaw: Math.atan2(dir.x / l, -dir.z / l), pitch: Math.asin(Math.max(-1, Math.min(1, dir.y / l))) }; }
// hulls a City pilot can fly (index 6 of the ship field; 0 = CB1 and is left out). Order is wire format: append only.
export const FLEET_HULLS = Object.freeze(['cb1', 'talon', 'raptor', 'prospector', 'warden', 'mender', 'vanguard', 'striker', 'zenith']);   // wire index: append only
// compact City presence ship field [x,y,z,yaw,pitch,pad(,hull)] (server/space-fleet.js validates and clamps the same way)
export function shipField(pos, dir, pad, hull = 'cb1') { const p = poseOf(dir), r = (v, k) => Math.round(v * k) / k, h = FLEET_HULLS.indexOf(hull);
  const f = [r(pos.x, 10), r(pos.y, 10), r(pos.z, 10), r(p.yaw, 100), r(p.pitch, 100), pad | 0]; if (h > 0) f.push(h); return f; }
export const fieldHull = sh => (Array.isArray(sh) && FLEET_HULLS[sh[6] | 0]) || 'cb1';
// angle-aware exponential smoothing for interpolated peer ships
export function lerpAngle(a, b, k) { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; }
