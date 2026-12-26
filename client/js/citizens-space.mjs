// A reserved standing spot belongs to one actor, even at a shared door.
// Called on spawn/arrival intent changes, not per animation frame.
const TAU = Math.PI * 2;
const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
export function createCitizenSpace(nav, spacing = 1.35) {
  const spots = new Map();
  function open(owner, p) {
    if (!nav.free(p)) return false;
    for (const {id,point} of spots.values()) if (id !== owner && (p.x - point.x) ** 2 + (p.z - point.z) ** 2 < spacing ** 2) return false;
    return true;
  }
  function take(owner, origin, seed, maxRadius = 10, kind = 'destination') {
    if (!finite(origin)) return null;
    if (open(owner, origin)) {
      const point = { x: origin.x, z: origin.z };
      spots.set(owner + '/' + kind, {id:owner,point});
      return point;
    }
    // Seeded offset avoids a visible row of identical spots around every door.
    const phase = (seed % 997) / 997 * TAU;
    for (let r = spacing; r <= maxRadius; r += spacing) {
      const count = Math.max(6, Math.floor(TAU * r / spacing));
      for (let j = 0; j < count; j++) {
        const angle = phase + TAU * j / count;
        const p = { x: origin.x + Math.cos(angle) * r, z: origin.z + Math.sin(angle) * r };
        if (open(owner, p)) { spots.set(owner + '/' + kind, {id:owner,point:p}); return p; }
      }
    }
    return null;
  }
  return { take };
}
export function sidewalkPoint(street, t, side) {
  if (street.type === 'ring') {
    const a = t * TAU, r = street.r + side * 4.2;
    return {x:street.c.x + Math.cos(a) * r,z:street.c.z + Math.sin(a) * r};
  }
  const dx=street.b.x-street.a.x, dz=street.b.z-street.a.z, d=Math.hypot(dx,dz)||1;
  return {x:street.a.x+dx*t-dz/d*side*4.2,z:street.a.z+dz*t+dx/d*side*4.2};
}
