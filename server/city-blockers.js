'use strict';
// Server-authored fight geometry. Bump LAYOUT.v when a footprint, box, or shop changes.
// Presence and wanted messages may report layoutV only. They never supply boxes.
const { COVER } = require('../client/js/city-wanted-rules.mjs');
const { districtOf, occluded } = require('../client/js/city-fight-block.mjs');

const box = (district, x, z, hx, hz) => Object.freeze({ district, x, z, hx, hz });
const LAYOUT = Object.freeze({
  v: 1,
  districts: Object.freeze([
    Object.freeze({ id: 'plaza', x: 4.5, z: 52, hx: 10.5, hz: 10 }),
    // East edge meets the Plaza at x=15 so a short shot can cross the seam.
    Object.freeze({ id: 'hub-east', x: 22, z: 52, hx: 7, hz: 10 }),
  ]),
  boxes: Object.freeze([
    ...COVER.map(q => box('plaza', q.x, q.z, q.hx, q.hz)),
    // South of the open z=54 street. A straight east-west step there is refused.
    box('hub-east', 16, 48, 0.45, 2.4),
  ]),
  // Default walk-in shell. The doorway faces +Z; the rear wall faces the Plaza.
  shops: Object.freeze([
    Object.freeze({ district: 'hub-east', x: 24, y: 0, z: 58, yaw: 0 }),
  ]),
});

// Sample lanes kept off the wire layout. Tests and the browser gate share them.
const FIGHT = Object.freeze({
  open: Object.freeze([Object.freeze({ x: 13, y: 0, z: 54 }), Object.freeze({ x: 17, y: 0, z: 54 })]),
  wall: Object.freeze([Object.freeze({ x: 14.2, y: 0, z: 48 }), Object.freeze({ x: 17.8, y: 0, z: 48 })]),
});

function districtAt(p) { return districtOf(LAYOUT, p); }
function blocked(a, b) { return occluded(a, b, LAYOUT.boxes, LAYOUT.shops); }
function layout() {
  return { v: LAYOUT.v, districts: LAYOUT.districts, boxes: LAYOUT.boxes, shops: LAYOUT.shops };
}
function enabledDistricts() {
  return LAYOUT.districts.map(d => d.id).filter(id => LAYOUT.boxes.some(b => b.district === id) || LAYOUT.shops.some(s => s.district === id));
}

module.exports = { LAYOUT, FIGHT, districtAt, blocked, layout, enabledDistricts };
