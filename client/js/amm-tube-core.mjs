// AMM pneumatic glass tubes: pure helpers shared by the city (client/js/app.js) and tests.
// Ship geometry (hoverGeo in app.js) reaches 0.622 units from its centre across the tube cross-section (wings included),
// so a ship of scale k needs k*0.622 of inner radius. Keep a small margin to the glass wall.
export const SHIP_CROSS_R = 0.622;
export const TUBE_MARGIN = 0.86;   // ships stay within 86% of the tube radius
export const NEARBY_BUILDINGS = 20;

// Largest ship scale that still fits snugly inside a tube of radius r (never below a tiny visible floor).
export function shipFitScale(r, margin = TUBE_MARGIN) {
  const rr = Number.isFinite(r) && r > 0 ? r : 0.18;
  return Math.max(0.06, rr * margin / SHIP_CROSS_R);
}
// Clamp a ship's natural scale (size grows with log XRP value, whales x1.4) to fit inside its tube.
export function clampShipScale(sc, r, margin = TUBE_MARGIN) {
  const s = Number.isFinite(sc) && sc > 0 ? sc : 0.45;
  return Math.min(s, shipFitScale(r, margin));
}

// Closest n token/AMM buildings (nodes with a position) to a point, as [{name, d2}] sorted by distance.
export function nearestBuildings(nodes, x, z, n = NEARBY_BUILDINGS) {
  const out = [];
  for (const nd of nodes || []) {
    if (!nd || !nd.pos || !Number.isFinite(nd.pos.x) || !Number.isFinite(nd.pos.z)) continue;
    const dx = nd.pos.x - x, dz = nd.pos.z - z;
    out.push({ name: nd.name, d2: dx * dx + dz * dz });
  }
  out.sort((a, b) => a.d2 - b.d2);
  return out.slice(0, Math.max(0, n | 0));
}
// AMM accounts of every pool touching one of the named buildings (the tubes connected to them), deduplicated.
export function poolsForBuildings(pools, names) {
  const want = names instanceof Set ? names : new Set(names || []), seen = new Set(), out = [];
  for (const p of pools || []) {
    if (!p || typeof p.amm !== 'string' || !p.amm) continue;
    if ((want.has(p.a) || want.has(p.b)) && !seen.has(p.amm)) { seen.add(p.amm); out.push(p.amm); }
  }
  return out;
}


// City presence WebSocket maxPayload is 512 bytes. Interests replace the
// existing set, so batching cannot preserve it. Prefer pools connected to
// the nearest buildings and keep the entire serialized packet within budget.
export function nearbyPoolInterest(pools, orderedNames) {
  const rank = new Map(orderedNames.map((name, i) => [name, i]));
  const candidate = (pools || []).filter(p => p && (rank.has(p.a) || rank.has(p.b)))
    .sort((a,b) => Math.min(rank.get(a.a) ?? Infinity, rank.get(a.b) ?? Infinity) -
                   Math.min(rank.get(b.a) ?? Infinity, rank.get(b.b) ?? Infinity));
  const a = [], seen = new Set(), encoder = new TextEncoder();
  for (const p of candidate) {
    if (typeof p.amm !== 'string' || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(p.amm) || seen.has(p.amm)) continue;
    const next = [...a, p.amm];
    if (encoder.encode(JSON.stringify({t:'ammn', a:next})).length > 512) continue;
    seen.add(p.amm);
    a.push(p.amm);
  }
  return a;
}
