import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildPlayerWalker, poseWalker } from '../js/walker.js';
import { getPlayerModel } from '../js/player-model-choice.mjs';
import { ZONES } from '../js/memes-circle-core.mjs';
import { DIRECTORY, PAD, PAD_Y, groundHeight, landingStart, moveWalker, nearestLandmark, overPlaza, stepLanding, surfaceZone } from './surface-core.mjs';

const STEER_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight']);
const cameraTarget = new THREE.Vector3();
const cameraGoal = new THREE.Vector3();

export function addLandingPad(scene) {
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(PAD.radius, PAD.radius + .14, .34, 32),
    new THREE.MeshStandardMaterial({ color: 0x23394d, metalness: .45, roughness: .6 }));
  deck.position.set(PAD.x, PAD_Y - .17, PAD.z);
  const paint = new THREE.MeshBasicMaterial({ color: 0x72e8ff });
  const ring = new THREE.Mesh(new THREE.RingGeometry(5.4, 5.62, 40).rotateX(-Math.PI / 2), paint);
  ring.position.set(PAD.x, PAD_Y + .025, PAD.z);
  const marking = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .018, 1), paint, 3);
  const matrix = new THREE.Matrix4();
  for (const [i, x, w, h] of [[0, -1.1, .24, 3], [1, 1.1, .24, 3], [2, 0, 2.2, .24]]) {
    matrix.makeScale(w, 1, h).setPosition(PAD.x + x, PAD_Y + .025, PAD.z);
    marking.setMatrixAt(i, matrix);
  }
  scene.add(deck, ring, marking);

  // Batched curb beacons mark both edges of the four avenues all the way out from the plaza.
  const beacons = new THREE.InstancedMesh(new THREE.BoxGeometry(.25, .34, .25), paint, 24);
  let i = 0;
  for (const distance of [17, 38, 66]) {
    for (const side of [-1, 1]) {
      for (const direction of [-1, 1]) {
        const along = direction * distance, across = side * 1.8;
        matrix.makeTranslation(along, groundHeight(along, across) + .13, across);
        beacons.setMatrixAt(i++, matrix);
        matrix.makeTranslation(across, groundHeight(across, along) + .13, along);
        beacons.setMatrixAt(i++, matrix);
      }
    }
  }
  scene.add(beacons);
}

function makeShip(group, render) {
  const fallback = new THREE.Mesh(new THREE.ConeGeometry(2.3, 6.4, 4).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xa1c4e2, emissive: 0x253949, metalness: .4, roughness: .5 }));
  fallback.position.y = 1.25;
  group.add(fallback);
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => url.replace('/cb1-tex/', '/cb1-tex-512/'));
  new GLTFLoader(manager).load(new URL('../assets/space/cb1-lod.gltf', import.meta.url).href, ({ scene }) => {
    scene.scale.setScalar(5);
    const bounds = new THREE.Box3().setFromObject(scene);
    if (bounds.isEmpty()) return;
    scene.position.y -= bounds.min.y;
    group.add(scene);
    fallback.visible = false;
    render();
  }, undefined, () => { /* The procedural ship remains available offline. */ });
}

export function createSurface({ scene, camera, canvas, viewport, inspect, closeInspection, openDirectory, leave, getTowers, onMode, render }) {
  const ui = document.getElementById('surfaceHud');
  const help = ui.querySelector('#surfaceHelp'), readout = ui.querySelector('#surfaceReadout');
  const stick = ui.querySelector('#surfaceStick'), stickLabel = ui.querySelector('#stickLabel');
  const assistButton = ui.querySelector('#landingAssist'), interaction = ui.querySelector('#surfaceInteract');
  const altitudeControls = ui.querySelector('#landingAltitude'), inspectCard = ui.querySelector('#surfaceInspection');
  const ship = new THREE.Group();
  let avatar;
  scene.add(ship);
  makeShip(ship, render);
  ship.visible = false;
  const keys = new Set(), altitude = new Map();
  let mode = 'orbit', flight, assisted = false, actor, yaw, pitch, walkPhase, previous, lastPrompt;
  let frame = 0, stickId = null, look = null, stickX = 0, stickZ = 0, departTime = 0;

  const setText = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  function stickMove(x, z) {
    const length = Math.max(1, Math.hypot(x, z));
    stickX = x / length;
    stickZ = z / length;
    stick.style.setProperty('--stick-x', (stickX * 70) + '%');
    stick.style.setProperty('--stick-z', (stickZ * 70) + '%');
  }
  function clearInput() {
    keys.clear();
    altitude.clear();
    stickId = look = null;
    stickMove(0, 0);
  }
  function setMode(next) {
    mode = next;
    clearInput();
    ui.hidden = mode === 'orbit';
    viewport.dataset.mode = mode;
    assistButton.hidden = altitudeControls.hidden = mode !== 'landing';
    stickLabel.textContent = mode === 'walking' ? 'Move' : 'Steer';
    stick.hidden = stickLabel.hidden = mode === 'departure' || mode === 'landed';
    interaction.hidden = mode !== 'landed';
    if (mode === 'landed') interaction.textContent = 'Disembark CB1';
    $('cancelLanding').hidden = mode !== 'landing';
    inspectCard.hidden = true;
    onMode(mode);
  }
  function start() {
    if (mode !== 'orbit') return;
    flight = landingStart();
    assisted = false;
    assistButton.textContent = 'Auto-land';
    ship.visible = true;
    setMode('landing');
    canvas.focus({ preventScroll: true });
    ship.position.set(flight.x, PAD_Y + flight.height, flight.z);
    followShip(1);
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function cancel() {
    if (mode !== 'landing') return;
    cancelAnimationFrame(frame);
    ship.visible = false;
    setMode('orbit');
  }
  function followShip(blend) {
    cameraGoal.set(ship.position.x, ship.position.y + 15, ship.position.z + 27);
    camera.position.lerp(cameraGoal, blend);
    cameraTarget.set(ship.position.x * .54 + PAD.x * .46, ship.position.y * .54 + (PAD_Y + 1) * .46,
      ship.position.z * .54 + PAD.z * .46);
    camera.lookAt(cameraTarget);
  }
  function syncWalk(blend = 1) {
    const height = groundHeight(actor.x, actor.z);
    avatar.position.set(actor.x, height + .05, actor.z);
    cameraGoal.set(actor.x - Math.sin(yaw) * 6, height + 3.1 + pitch * 3, actor.z + Math.cos(yaw) * 6);
    cameraGoal.y = Math.max(cameraGoal.y, groundHeight(cameraGoal.x, cameraGoal.z) + .8);
    camera.position.lerp(cameraGoal, blend);
    camera.lookAt(actor.x + Math.sin(yaw) * 2.2, height + 1.25, actor.z - Math.cos(yaw) * 2.2);
  }
  function enterWalking() {
    actor = { x: flight.x + 3.7, z: flight.z + 1 };
    yaw = pitch = walkPhase = 0;
    avatar ??= buildPlayerWalker({ lite: true, model: getPlayerModel(), suit: 0x263c58 });
    scene.add(avatar);
    avatar.visible = true;
    avatar.rotation.y = 0;
    setMode('walking');
    canvas.focus({ preventScroll: true });
    syncWalk();
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }
  const down = (...codes) => Number(codes.some(code => keys.has(code)));
  const isEditing = target => target.closest?.('input, select, textarea, button, a, [contenteditable]');
  function act() {
    if (mode === 'landed') return enterWalking();
    if (mode !== 'walking' || !lastPrompt) return;
    if (lastPrompt.type === 'ship') {
      avatar.visible = false;
      departTime = 0;
      setMode('departure');
    } else if (lastPrompt.type === 'directory') {
      openDirectory();
    } else {
      inspect(lastPrompt.row);
      inspectCard.hidden = false;
      canvas.focus({ preventScroll: true });
    }
  }
  function updateWalker(dt, seconds) {
    const sx = stickX + down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    const sz = stickZ + down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
    const sprint = down('ShiftLeft', 'ShiftRight');
    const scale = (sprint ? 13 : 8) * dt / Math.max(1, Math.hypot(sx, sz));
    const dx = (Math.cos(yaw) * sx - Math.sin(yaw) * sz) * scale;
    const dz = (Math.sin(yaw) * sx + Math.cos(yaw) * sz) * scale;
    const shipSpot = { x: flight.x, z: flight.z, radius: 2.75, type: 'ship' };
    const directory = { ...DIRECTORY, type: 'directory' };
    const spots = [shipSpot, directory, ...getTowers()];
    const next = moveWalker(actor, dx, dz, spots);
    const mx = next.x - actor.x, mz = next.z - actor.z, moved = Math.hypot(mx, mz);
    actor = next;
    if (moved > .001) avatar.rotation.y = Math.atan2(-mx, -mz);
    walkPhase += moved * 3.5;
    poseWalker(avatar, walkPhase, moved > .001 ? 1 : 0, seconds, Boolean(sprint), dt > 0 ? moved / dt : 0);
    syncWalk(1 - Math.exp(-14 * dt));
    const zone = surfaceZone(actor.x, actor.z);
    setText(readout, zone ? ZONES[zone].name : 'Central plaza');
    setText(help, 'Move · WASD or stick   •   Drag to look');
    const prompt = nearestLandmark(actor, spots);
    if (lastPrompt?.row && lastPrompt.row !== prompt?.row) closeInspection();
    lastPrompt = prompt;
    interaction.hidden = !prompt;
    if (prompt) setText(interaction, prompt.type === 'ship' ? 'Board CB1' :
      prompt.type === 'directory' ? 'Open district directory' : 'Inspect ' + (prompt.row.t.label || prompt.row.t.name));
  }
  function tick(now) {
    const dt = Math.min(.075, Math.max(0, (now - previous) / 1000));
    previous = now;
    if (mode === 'landing') {
      const x = stickX + down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
      const z = stickZ + down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
      const commands = [...altitude.values()];
      const lift = Number(keys.has('KeyE') || commands.includes(1)) - Number(keys.has('KeyQ') || commands.includes(-1));
      const length = Math.max(1, Math.hypot(x, z));
      flight = stepLanding(flight, { x: x / length, z: z / length, lift, assist: assisted }, dt);
      ship.position.set(flight.x, PAD_Y + flight.height, flight.z);
      followShip(1 - Math.exp(-7 * dt));
      const range = Math.hypot(flight.x - PAD.x, flight.z - PAD.z);
      setText(readout, 'Plaza pad · ' + Math.round(range) + ' m offset · ' + Math.ceil(flight.height) + ' m altitude');
      const cue = range <= PAD.touchdown ? 'Aligned · hold Descend or Q' : 'Steer over the cyan pad · WASD or stick';
      setText(help, assisted ? 'Auto-land is active' :
        lift < 0 && !overPlaza(flight.x, flight.z) ? 'Steer into the plaza before descending' : cue);
      if (flight.landed) {
        setMode('landed');
        setText(readout, 'Touchdown · central plaza');
        setText(help, 'Disembark to explore the four districts');
        render();
        return;
      }
    } else if (mode === 'walking') {
      updateWalker(dt, now / 1000);
    } else if (mode === 'departure') {
      departTime += dt;
      setText(readout, 'CB1 returning to BURN City');
      setText(help, 'Departing the central plaza');
      ship.position.y = PAD_Y + departTime ** 2 * 6;
      ship.position.z = flight.z - departTime ** 2 * 2;
      followShip(1 - Math.exp(-7 * dt));
      if (departTime >= 2.2) {
        leave();
        return;
      }
    }
    render();
    frame = requestAnimationFrame(tick);
  }

  function pointStick(event) {
    const bounds = stick.getBoundingClientRect();
    stickMove((event.clientX - bounds.left) / (bounds.width / 2) - 1,
      (event.clientY - bounds.top) / (bounds.height / 2) - 1);
  }
  stick.addEventListener('pointerdown', event => {
    if (stickId !== null || event.button !== 0) return;
    stickId = event.pointerId;
    stick.setPointerCapture(stickId);
    pointStick(event);
  });
  stick.addEventListener('pointermove', event => { if (event.pointerId === stickId) pointStick(event); });
  altitudeControls.querySelectorAll('button').forEach(button => {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      altitude.set(event.pointerId, Number(button.dataset.lift));
    });
    button.addEventListener('keydown', event => {
      if (event.key === ' ' || event.key === 'Enter') altitude.set(button, Number(button.dataset.lift));
    });
    const clear = () => altitude.delete(button);
    button.addEventListener('keyup', clear);
    button.addEventListener('blur', clear);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    ui.addEventListener(event, e => {
      altitude.delete(e.pointerId);
      if (e.pointerId === stickId) { stickId = null; stickMove(0, 0); }
    });
    canvas.addEventListener(event, e => { if (look?.id === e.pointerId) look = null; });
  }
  canvas.addEventListener('pointerdown', e => {
    if (mode !== 'walking' || look || e.button !== 0) return;
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (look?.id !== e.pointerId) return;
    yaw += (e.clientX - look.x) * .008;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - look.y) * .006, -.45, .85);
    look.x = e.clientX;
    look.y = e.clientY;
  });
  addEventListener('keydown', event => {
    if (mode === 'orbit' || isEditing(event.target) || event.ctrlKey || event.altKey || event.metaKey || !STEER_KEYS.has(event.code)) return;
    if (event.code === 'KeyE' && mode !== 'landing' && !event.repeat) act();
    keys.add(event.code);
    event.preventDefault();
  });
  addEventListener('keyup', event => keys.delete(event.code));
  addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });
  assistButton.addEventListener('click', () => {
    assisted = !assisted;
    assistButton.textContent = assisted ? 'Take manual control' : 'Auto-land';
    canvas.focus({ preventScroll: true });
  });
  interaction.addEventListener('click', act);
  $('cancelLanding').addEventListener('click', cancel);
  return { start };
}

function $(id) { return document.getElementById(id); }
