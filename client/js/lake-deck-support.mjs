// Pick the highest reachable floor when gangways and decks overlap. The optional
// cap applies only to walking; water/placement queries may still inspect all decks.
export function lakeDeckHeightAt(decks, x, z, maxY = Infinity) {
  let floor = null;
  for (const d of decks) {
    const dx = x - d.base.x, dz = z - d.base.z;
    const v = dx * d.dir.x + dz * d.dir.z, u = dx * d.side.x + dz * d.side.z;
    if (v < d.v0 || v > d.v1 || Math.abs(u) >= d.hw || (d.containsAt && !d.containsAt(v, u))) continue;
    const h = d.heightAt ? d.heightAt(v, u) : d.h;
    if (Number.isFinite(h) && h <= maxY && (floor == null || h > floor)) floor = h;
  }
  return floor;
}
