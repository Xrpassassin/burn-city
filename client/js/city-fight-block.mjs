// Shared hit and step test. The room owns the boxes; both sides run this so a
// pre-check matches the authoritative result. Shops use the shared shell so a
// door stays open and a rotated wall still blocks.
import { clearContestLine, segmentHitsBox } from './city-wanted-rules.mjs';
import { makeWalkInShop, shopOccludes } from './walk-in-shop-core.mjs';

const shops = new WeakMap();
const finite = n => typeof n === 'number' && Number.isFinite(n);
const street = p => p && [p.x, p.y, p.z].every(finite) && Math.abs(p.y) <= 1;

export function districtOf(layout, p) {
  if (!layout || !street(p)) return null;
  const hit = (layout.districts || []).find(d => d && finite(d.x) && finite(d.z) && finite(d.hx) && finite(d.hz) && d.hx > 0 && d.hz > 0 && Math.abs(p.x - d.x) <= d.hx && Math.abs(p.z - d.z) <= d.hz);
  if (!hit || typeof hit.id !== 'string') return null;
  const authored = (layout.boxes || []).some(b => b && b.district === hit.id) || (layout.shops || []).some(s => s && s.district === hit.id);
  return authored ? hit : null;
}

function shopOf(spec) {
  let shop = shops.get(spec);
  if (!shop) {
    shop = makeWalkInShop({ x: spec.x, y: spec.y || 0, z: spec.z }, spec.yaw || 0);
    shops.set(spec, shop);
  }
  return shop;
}

export function shopsOcclude(a, b, shopSpecs) {
  if (!shopSpecs || !shopSpecs.length || !a || !b) return false;
  const from = { x: a.x, y: (finite(a.y) ? a.y : 0) + 1, z: a.z };
  const to = { x: b.x, y: (finite(b.y) ? b.y : 0) + 1, z: b.z };
  return shopSpecs.some(spec => spec && [spec.x, spec.z].every(finite) && shopOccludes(shopOf(spec), from, to));
}

export function occluded(a, b, boxes, shopSpecs) {
  if (!a || !b || ![a.x, a.z, b.x, b.z].every(finite)) return true;
  if (boxes && boxes.length) {
    if (boxes.some(box => segmentHitsBox(a, b, box))) return true;
  } else if (!clearContestLine(a, b)) return true;
  return shopsOcclude(a, b, shopSpecs);
}
