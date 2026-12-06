export const TILE = 5.8;
export const REACH = 2.15;
export const SPEED = 4.6;
export const SERVICES = Object.freeze({
  airlock: ['Airlock', 'Board ship & undock'],
  exchange: ['Exchange', 'Open Exchange'],
  outfit: ['Outfit', 'Open Outfit'],
  cantina: ['Cantina', 'Open Cantina'],
  wing: ['Wing Office', 'Open Wing Office'],
  vista: ['Observation', 'Read station log'],
});
const spec = (title, mark, accent, plates, map, log) => {
  const glyphs = ['D', 'E', 'O', 'C', 'W', 'V'];
  const cells = [], terminals = {};
  map.forEach((row, z) => [...row].forEach((glyph, x) => {
    if (glyph === ' ') return;
    cells.push(Object.freeze({ x, z, glyph }));
    const k = glyphs.indexOf(glyph);
    if (k >= 0) {
      const id = Object.keys(SERVICES)[k];
      terminals[id] = Object.freeze({ id, x: x * TILE, z: z * TILE + (id === 'airlock' ? -1.85 : -.9) });
    }
  }));
  return Object.freeze({ title, mark, accent, plates, cells: Object.freeze(cells), terminals: Object.freeze(terminals),
    start: Object.freeze({ x: terminals.airlock.x, z: terminals.airlock.z + .92, yaw: Math.PI }), log });
};
export const PORTS = Object.freeze({
  cinder: spec('Cinder Gate', '01 / NEAR ORBIT', '#73e7e5', 0x465c6a, [
    '  D  ',
    ' W+E ',
    '  +  ',
    ' C+O ',
    '  V  ',
  ], 'Cinder Gate · Convoys assemble here for the refinery run. If you’re new, the Cantina keeps a roster of rookie escorts.'),
  helios: spec('Helios Refinery', '02 / FOUNDRY BELT', '#ffc47c', 0x6a5546, [
    'D   V',
    '++O++',
    'W +  ',
    '  E+C',
  ], 'Helios Refinery · Ore from the belt is sorted here. The station buys food and medicine at a premium and sells deep-core gear.'),
  veil: spec('Veil Outpost', '03 / OUTER REACH', '#9bb5ff', 0x4e466e, [
    '   D ',
    '  W+ ',
    ' +++V',
    ' +   ',
    'C+O  ',
    ' E   ',
  ], 'Veil Outpost · This patrol station is the last port before the Corsair’s territory. Check the Outfit shop for heavy shields and bigger hulls.'),
});
const has = (port, x, z) => port.cells.some(c => c.x === x && c.z === z);
export function isWalkable(port, x, z, radius = .26) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  for (const dx of [-radius, radius]) for (const dz of [-radius, radius]) {
    if (!has(port, Math.round((x + dx) / TILE), Math.round((z + dz) / TILE))) return false;
  }
  return true;
}
export function walkStation(port, state, intent, seconds, yaw = state.yaw) {
  const t = Number.isFinite(seconds) ? Math.max(0, Math.min(.075, seconds)) : 0;
  const {x, z} = intent;
  const metres = t * SPEED * (intent.run ? 1.33 : 1);
  const dx = (Math.cos(yaw) * x + Math.sin(yaw) * z) * metres;
  const dz = (Math.sin(yaw) * x - Math.cos(yaw) * z) * metres;
  const px = isWalkable(port, state.x + dx, state.z) ? state.x + dx : state.x;
  const pz = isWalkable(port, px, state.z + dz) ? state.z + dz : state.z;
  return { x: px, z: pz, yaw };
}
export function nearbyService(port, x, z, ignore = null) {
  let nearest = null, range = REACH;
  for (const s of Object.values(port.terminals)) {
    if (s.id === ignore) continue;
    const d = Math.hypot(x - s.x, z - s.z);
    if (d <= range) { nearest = s; range = d; }
  }
  return nearest;
}
