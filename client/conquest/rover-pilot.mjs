// Stonefire's local driving range. Reuses the original Homefront salvage model,
// with enclosed cab accents; no simulation objects, sockets, or separate input loop.
import { buildRoverMesh } from '../arena/homefront-rover-mesh.mjs';

const RADIUS = 1.65, DIST = 4.5;
const clamp = n => Math.max(-1, Math.min(1, n));
export function roverPilotEnabled(q) {
  return q.get('vehicle') === 'rover' && q.get('sector') === 'ash-field'
    && q.get('coop') === '0' && q.get('practice') === '0'
    && !q.has('token') && !q.has('visit') && !q.has('loadout');
}

export function positionClear(map, field, x, z, radius = RADIUS) {
  return Math.abs(x) <= field - radius && Math.abs(z) <= field - radius
    && !map.rocks.some(o => Math.hypot(x - o.x, z - o.z) < o.r + radius);
}
export function stepRover(state, map, field, throttle, steer, dt) {
  dt = Math.max(0, Math.min(.05, dt));
  const t = clamp(throttle), s = clamp(steer), yaw = state.yaw + s * dt * 1.3;
  const move = (t >= 0 ? 7.8 : 3.2) * t * dt;
  const x = state.x + Math.sin(yaw) * move;
  const z = state.z - Math.cos(yaw) * move;
  if (positionClear(map, field, x, z)) { state.x = x; state.z = z; }
  state.yaw = yaw;
}
export function nearbySpot(state, map, field, distance, radius, awayFrom = 0) {
  for (const offset of [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4, Math.PI * .75, -Math.PI * .75]) {
    const a = state.yaw + offset + awayFrom, x = state.x + Math.sin(a) * distance, z = state.z - Math.cos(a) * distance;
    if (positionClear(map, field, x, z, radius)) return { x, z };
  }
  return null;
}

export function createRoverPilot({ THREE, scene, hud, map, field, ground, mobile, clearInput, onFacing }) {
  const root = buildRoverMesh(THREE);
  // The toy-style armored silhouette is purpose-built for this fictional world.
  const paint = new THREE.MeshStandardMaterial({ color: 0x76634a, roughness: .83 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x345568, roughness: .43 });
  function box(material, size, place) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    part.position.set(...place); root.add(part); return part;
  }
  box(paint, [1.55, .11, 1.38], [0, 1.65, -.31]);
  box(visor, [1.43, .28, .05], [0, 1.40, .30]);
  for (const x of [-.73, .73]) box(paint, [.10, .62, 1.38], [x, 1.14, -.24]);
  root.name = 'cq_stonefire_rover'; root.visible = false; scene.add(root);
  const action = document.createElement('button');
  action.id = 'cqRover'; action.type = 'button'; action.hidden = true; hud.append(action);
  const note = document.createElement('p');
  note.id = 'cqRoverHint'; note.hidden = true; note.setAttribute('role', 'status'); hud.append(note);
  const state = { x: 0, z: 0, yaw: 0, parked: false, mounted: false };
  function park(player) {
    const spot = nearbySpot(player, map, field, 3.6, RADIUS);
    if (!spot) return;
    Object.assign(state, spot, { yaw: player.yaw, parked: true });
    root.visible = true; syncMesh(); syncAction(player);
  }
  function syncMesh() {
    root.position.set(state.x, ground(state.x, state.z), state.z);
    root.rotation.y = Math.PI - state.yaw;
  }
  function closeEnough(player) {
    return state.parked && Math.hypot(state.x - player.x, state.z - player.z) <= DIST;
  }
  function syncAction(player) {
    const enabled = player.alive && (state.mounted || closeEnough(player));
    action.hidden = !enabled; note.hidden = !enabled;
    const label = state.mounted ? 'Exit rover' : 'Enter rover';
    const hint = state.mounted ? (mobile ? 'Drag the stick to drive and turn.' : 'W / S drive · A / D turn') : 'Stonefire Driving Range · local practice';
    if (action.textContent !== label) action.textContent = label;
    if (note.textContent !== hint) note.textContent = hint;
  }
  function toggle(player) {
    if (!player.alive || (!state.mounted && !closeEnough(player))) return false;
    const exit = state.mounted ? nearbySpot(state, map, field, 2.35, .55, Math.PI / 2) : null;
    if (state.mounted && !exit) return false;
    state.mounted = !state.mounted;
    Object.assign(player, state.mounted ? { x: state.x, z: state.z, yaw: state.yaw } : exit);
    clearInput(); onFacing(state.yaw); syncAction(player);
    return true;
  }
  function update(player, steer, throttle, dt) {
    if (!state.parked) park(player);
    if (state.mounted && player.alive) {
      stepRover(state, map, field, throttle, steer, dt); syncMesh();
      Object.assign(player, { x: state.x, z: state.z, yaw: state.yaw, moving: false });
      onFacing(state.yaw);
    }
    syncAction(player);
    return state.mounted;
  }
  return { action, toggle, update, mounted: () => state.mounted, snapshot: () => ({ ...state }) };
}
