// Datapad (wrist map) rules, pure (no DOM/three). Generic: any interior registers an AREA = levels + labelled points
// (market, hangar, mission board, cantina, crew, exits). Burn Station registers now; the tower / Undercroft can later
// (see HANDOFF "Datapad"). Also the first-visit tour, the HUD objective line and the guide-arrow bearing.
export const KINDS = Object.freeze({
  market: Object.freeze({ glyph: '¤', name: 'Market' }), hangar: Object.freeze({ glyph: '✈', name: 'Hangar' }), board: Object.freeze({ glyph: '▤', name: 'Mission board' }),
  cantina: Object.freeze({ glyph: '☕', name: 'Cantina' }), crew: Object.freeze({ glyph: '●', name: 'Crew' }), exit: Object.freeze({ glyph: '⇪', name: 'Exit' }),
  lift: Object.freeze({ glyph: '⇅', name: 'Lift' }), shipyard: Object.freeze({ glyph: '⚙', name: 'Shipyard' }), system: Object.freeze({ glyph: '✶', name: 'System' }),
  base: Object.freeze({ glyph: '⬢', name: 'Race base' }),
});
const areas = new Map();
// area: { id, name, levels:[{ id, name, bounds:{x0,z0,x1,z1} }], points:[{ id, level, x, z, kind, label }], tour?:[{ id, point, text }] }
export function registerArea(area) {
  if (!area?.id || !Array.isArray(area.levels) || !Array.isArray(area.points)) throw new Error('datapad: bad area');
  areas.set(area.id, area); return area;
}
export const getArea = id => areas.get(id) || null;
export const listAreas = () => [...areas.keys()];

// world (x,z) → map pixels for a level's bounds, aspect kept, centred in w×h with pad
export function mapFit(b, w, h, pad = 10) {
  const sx = (w - pad * 2) / (b.x1 - b.x0), sz = (h - pad * 2) / (b.z1 - b.z0), k = Math.min(sx, sz);
  const ox = (w - (b.x1 - b.x0) * k) / 2, oz = (h - (b.z1 - b.z0) * k) / 2;
  return { k, to: (x, z) => ({ u: ox + (x - b.x0) * k, v: oz + (z - b.z0) * k }), from: (u, v) => ({ x: b.x0 + (u - ox) / k, z: b.z0 + (v - oz) / k }) };
}
// nearest point on a level to a map tap (within maxPx), for tap-to-set waypoint; else null (caller may set a free waypoint)
export function pickPoint(points, level, fit, u, v, maxPx = 26) {
  let best = null, bd = maxPx;
  for (const p of points) { if (p.level !== level) continue; const q = fit.to(p.x, p.z), d = Math.hypot(q.u - u, q.v - v); if (d < bd) { bd = d; best = p; } }
  return best;
}
// Guide arrow: angle of the target relative to where the camera faces (0 = straight ahead, + = to the right).
// Station yaw convention: forward = (sin yaw, -cos yaw) (burn-station-core look()).
export function bearing(pose, target) {
  const dx = target.x - pose.x, dz = target.z - pose.z, want = Math.atan2(dx, -dz);
  return Math.atan2(Math.sin(want - pose.yaw), Math.cos(want - pose.yaw));
}
export function guide(pose, wp, liftsFor = null) {
  if (!wp) return null;
  // on another deck: point at the lift that goes there
  if (wp.level !== pose.level) { const lift = liftsFor?.(pose.level, wp.level); if (!lift) return { text: `${wp.label} · other deck`, angle: null, dist: null };
    return { text: `${wp.label} · take the lift`, angle: bearing(pose, lift), dist: Math.hypot(lift.x - pose.x, lift.z - pose.z), via: 'lift' }; }
  const dist = Math.hypot(wp.x - pose.x, wp.z - pose.z);
  return { text: wp.label, angle: bearing(pose, wp), dist, here: dist < 2.2 };
}
// ---- first-visit tour (per area; progress = index of the next step)
export function tourStep(area, progress) { const t = area?.tour || []; return progress < t.length ? { ...t[progress], n: progress + 1, of: t.length } : null; }
export function advanceTour(area, progress, pose, done = {}) {
  const step = tourStep(area, progress); if (!step) return progress;
  if (done[step.id]) return progress + 1;
  const p = area.points.find(x => x.id === step.point);
  if (p && step.reach !== false && p.level === pose.level && Math.hypot(p.x - pose.x, p.z - pose.z) < (step.r || 2.6)) return progress + 1;
  return progress;
}
// ---- the one-line HUD objective tracker: tour step > main saga objective > active mission > idle hint
export function trackerLine({ tour = null, saga = [], missions = [], idle = '' } = {}) {
  if (tour) return { kind: 'tour', text: `Tour ${tour.n}/${tour.of} · ${tour.text}`, point: tour.point };
  const story = saga.find(o => o.main) || saga[0];
  // The accepted objectives list only includes loyalty work for recruited Dax.
  const main = story?.id === 'done' && story.kind === 'done'
    ? saga.find(o => o.main === false && loyalty(o.id)) : story;
  if (main && main.kind !== 'done') return { kind: 'saga', text: (main.mission ? `${main.mission.title} · ` : '') + main.text, point: main.npc ? 'crew:' + main.npc : null };
  const m = missions[0]; if (m) return { kind: 'mission', text: m.ready ? `Turn in: ${m.title}` : m.title, point: null };
  return idle ? { kind: 'idle', text: idle, point: null } : null;
}

const loyalty = id => id === 'l_offer' || id === 'l_go';

// Read-only next-leg advice for the Far Wake story. Canonical objective,
// station and gate tables are supplied by the flight context; the accepted
// view must still describe this system. A plot never starts a quest or jump.
export function storyLeg(view, system, { systems, stations, objectives, stationEnabled = true } = {}) {
  const here = systems && Object.hasOwn(systems, system) ? systems[system] : null;
  let id = view?.saga?.obj;
  if (!here || !stations || view?.system !== system || !objectives || !Object.hasOwn(objectives, id) ||
      !Array.isArray(view.saga.objectives) || !view.saga.objectives.some(o => o?.main === true && o.id === id)) return null;
  const side = id === 'done';
  if (side) {
    id = view.saga.side;
    if (view.saga.comp?.recruited !== true || !loyalty(id) || !Object.hasOwn(objectives, id) ||
        !view.saga.objectives.some(o => o?.main === false && o.id === id)) return null;
  }
  const objective = objectives[id];
  if (!objective || !!objective.side !== side || objective.kind === 'done') return null;
  const leg = (waypoint, label) => ({ objective: id, waypoint, label });
  let station = null, target;
  if (objective.kind === 'reach') target = objective.at?.system;
  else if (objective.kind === 'talk') {
    if (!['sela', 'dax'].includes(objective.npc) || (!side && !stationEnabled)) return null;
    station = stations['burn-station']; target = station?.system;
  } else if (objective.kind === 'dock' || objective.kind === 'deliver') {
    if (!Object.hasOwn(stations, objective.station)) return null;
    station = stations[objective.station]; target = station.system;
  } else return null;
  if (!Object.hasOwn(systems, target)) return null;
  if (target !== system) return Object.hasOwn(here.gates, target)
    ? leg('gof:gate:' + target, systems[target].name + ' gate') : null;
  if (objective.kind === 'reach') return leg('gof:saga', side ? "Lio's recorder" : 'Ember Ledger wreck');
  if (objective.kind === 'deliver') {
    const cargo = view.cargo;
    if (!cargo || typeof cargo !== 'object' || objective.good !== 'ore') return null;
    const count = cargo.ore ?? 0;
    if (!Number.isSafeInteger(count) || count < 0) return null;
    if (count < objective.n) return here.field ? leg('gof:field', 'Ashfall ore field') : null;
  }
  if (station.id === 'burn-station') return stationEnabled ? leg('burn-station', station.name) : null;
  return here.stations.includes(station.id) ? leg('gof:st:' + station.id, station.name) : null;
}
