// Pure Starline routing. Planet positions come from space-roam-core BODIES.
// The pod ride stays a short departure; this module decides the real entry.
import { BODIES, SPAWN, bodyCenter, formatRange } from './space-roam-core.mjs';
import { landingBodies } from './universe-flight.mjs';
import { DESTINATIONS } from './starline-destinations.mjs';

export const CARRY_KEY = 'bc-starline-carry';
const KNOWN = new Set(['pilot', 'city', 'wallet-city', 'memes-planet', 'space', 'undercroft']);

function lookupBody(planetId, bodies) {
  return bodies.find(b => b.id === planetId)
    || landingBodies.find(b => b.id === planetId || b.city === planetId)
    || null;
}

export function planetPosition(planetId, bodies = BODIES, t = 0) {
  const body = lookupBody(planetId, bodies);
  if (!body) return null;
  if (body.marker) return { x: body.marker.x, y: body.marker.y, z: body.marker.z };
  if (bodies.includes(body)) return bodyCenter(body, t);
  return { x: body.x, y: body.y, z: body.z };
}

export function resolveWorlds(worlds = DESTINATIONS, bodies = BODIES, t = 0) {
  const out = [];
  for (const world of worlds) {
    const position = planetPosition(world.planet, bodies, t);
    if (!position) continue;
    const body = lookupBody(world.planet, bodies);
    const range = Math.hypot(position.x - SPAWN.x, position.y - SPAWN.y, position.z - SPAWN.z);
    out.push({
      ...world,
      planetName: body.name,
      place: world.place || body.name,
      position,
      range,
      rangeLabel: formatRange(range),
    });
  }
  return out;
}

export function buttonPlaces(pilotCities, worlds) {
  const buttons = pilotCities.map(c => ({ ...c, pilot: true, label: c.label }));
  const names = new Set(buttons.map(c => c.label));
  for (const world of worlds) {
    if (world.board === false || names.has(world.name)) continue;
    buttons.push({ ...world, pilot: false, label: world.name });
  }
  return buttons;
}

// Personal pods have no timetable. { timetable: true } keeps the old NEXT column (?starlinepods=0).
export function boardRows(worlds, pilotCities = [], { timetable = false } = {}) {
  const rows = [];
  pilotCities.forEach(c => rows.push({
    id: c.id, name: c.label, place: c.planet, gate: c.symbol || c.id.slice(0, 2).toUpperCase(),
  }));
  const seen = new Set(rows.flatMap(r => [r.id, r.name]));
  for (const w of worlds) {
    if (w.board === false || seen.has(w.id) || seen.has(w.name)) continue;
    rows.push({ id: w.id, name: w.name, place: w.place, gate: w.gate, range: w.rangeLabel });
  }
  if (timetable) rows.forEach((r, i) => { r.next = `+${4 + (i * 7) % 26}m`; });
  return rows;
}

export function planOf(place) {
  if (!place || typeof place.id !== 'string') return { ok: false, reason: 'unknown' };
  if (place.pilot || place.entry === 'pilot') return { ok: true, kind: 'pilot', id: place.id };
  const entry = place.entry;
  if (entry === 'memes-planet') return { ok: true, kind: 'launch', destination: 'memes-planet', href: place.href || 'memes-planet/?arrival=starline' };
  if (entry === 'space') return { ok: true, kind: 'launch', destination: 'free-flight' };
  if (entry === 'undercroft') return { ok: true, kind: 'navigate', href: place.href || 'undercroft/?from=crossroads&entry=vale' };
  if (entry === 'wallet-city') return { ok: true, kind: 'wallet', spawn: place.spawn };
  if (entry === 'city') return { ok: true, kind: 'place', spawn: place.spawn };
  if (!KNOWN.has(entry) && place.href) return { ok: true, kind: 'navigate', href: place.href };
  return { ok: false, reason: 'no-entry' };
}

export function packCarry(carry, returnSpawn) {
  if (!carry) return null;
  const player = carry.player || { x: 0, y: 0, z: 0 };
  const camera = carry.camera || { x: player.x, y: player.y + 3, z: player.z + 6 };
  return {
    mode: carry.mode === 'fly' || carry.mode === 'orbit' || carry.mode === 'explore' ? carry.mode : 'explore',
    fp: !!carry.fp,
    skate: !!carry.skate,
    jet: !!carry.jet,
    jetFly: !!carry.jetFly,
    airborne: !!carry.airborne,
    player: { x: player.x, y: player.y, z: player.z },
    camera: { x: camera.x, y: camera.y, z: camera.z },
    camY: Number.isFinite(carry.camY) ? carry.camY : camera.y,
    playerY: Number.isFinite(carry.playerY) ? carry.playerY : player.y,
    returnSpawn: returnSpawn || null,
    t: Date.now(),
  };
}

// Place the rider without dropping skate, jetpack, first person, fly, or orbit.
// setMode is skipped when the mode already matches, because the city resets the jetpack on every setMode.
export function applyArrival(carry, target, city) {
  const packed = carry?.player ? carry : packCarry(carry);
  if (!packed || !target || !Number.isFinite(target.x) || !Number.isFinite(target.z)) return false;
  const mode = packed.mode;
  const ground = target.exact ? target.y : (city.ground?.(target.x, target.z) ?? target.y ?? 0);
  city.clearTransient?.();
  if (mode === 'fly') {
    if (city.getMode?.() !== 'fly') city.setMode?.('fly');
    const y = Math.max(packed.camY ?? 0, ground + 4);
    city.camera.position.set(target.x, y, target.z);
    return true;
  }
  if (mode === 'orbit') {
    if (city.getMode?.() !== 'orbit') city.setMode?.('orbit');
    const y = (Number.isFinite(target.y) ? target.y : ground) + 3;
    const dx = target.x - city.orbit.target.x;
    const dy = y - city.orbit.target.y;
    const dz = target.z - city.orbit.target.z;
    city.orbit.target.set(target.x, y, target.z);
    city.camera.position.set(city.camera.position.x + dx, city.camera.position.y + dy, city.camera.position.z + dz);
    return true;
  }
  const airborne = !!packed.jetFly && !!packed.airborne;
  const y = target.exact ? target.y : airborne ? Math.max(ground + 2, packed.playerY ?? ground) : ground;
  if (city.player) city.player.fp = !!packed.fp;
  if (city.getMode?.() !== 'explore') city.setMode?.('explore');
  const dx = target.x - packed.player.x, dy = y - packed.player.y, dz = target.z - packed.player.z;
  const player = city.player;
  if (player?.pos) {
    player.pos.set(target.x, y, target.z);
    player.vel?.set(0, 0, 0);
    player.onGround = !airborne;
    player.spawned = 1;
  }
  if (city.camera) city.camera.position.set(packed.camera.x + dx, packed.camera.y + dy, packed.camera.z + dz);
  if (city.avatar?.position && player?.pos) city.avatar.position.copy(player.pos);
  if (city.avatar) city.avatar.visible = !packed.fp;
  if (packed.jet && city.jet) {
    city.jet.on = true;
    city.jet.fly = !!packed.jetFly;
    city.jet.v?.set(0, 0, 0);
    if (city.jetButton) {
      city.jetButton.style.background = '#7a2a08e0';
      city.jetButton.classList.add('on');
      city.jetButton.setAttribute('aria-pressed', 'true');
    }
  }
  if (packed.skate && city.skate) {
    if (!city.skate.active) city.skate.toggle?.(true);
    const state = city.skate.state;
    if (state?.pos) {
      state.pos.set(target.x, y, target.z);
      state.vel?.set(0, 0, 0);
      state.air = airborne;
      state.grind = null;
    }
  }
  return true;
}
