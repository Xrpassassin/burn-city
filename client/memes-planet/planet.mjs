import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fmtXrp, ORDER, ZONES } from '../js/memes-circle-core.mjs';
import { shapeMode } from '../js/tower-shape-core.mjs';
import { districtAngles, planetDistricts, planetPoolRoutes, planetSurface } from '../js/memes-planet-core.mjs';
import { buildMemesGlobe } from '../js/memes-planet-globe.mjs';
import { DIRECTORY, SURFACE_RADIUS, groundHeight } from './surface-core.mjs';

const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const radius = SURFACE_RADIUS;
const overview = new THREE.Vector3(0, radius * .8, 0);
const position = (x, z) => {
  const p = planetSurface(x, z, radius);
  return new THREE.Vector3(p.x, p.y, p.z);
};
const viewport = $('viewport'), status = $('flightStatus'), tokens = $('tokens');
const districtButtons = new Map();
let filter = '', selected = '', layout = [], map;

const airportReturn = '../?mode=explore&pos=205,-603,0';
if (query.get('arrival') === 'cb1') $('returnCity').href = airportReturn;
if (query.get('arrival') === 'starline') $('returnCity').href = '../?from=starline';

function createMap() {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Planet view');
  viewport.prepend(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 2500);
  const surfaceCamera = new THREE.PerspectiveCamera(57, 1, .18, 1300);
  const controls = new OrbitControls(camera, renderer.domElement);
  let surface, surfaceLoad, surfaceActive = false, surfaceTowers = [];
  controls.enablePan = false;
  controls.maxDistance = 720;

  const globe = buildMemesGlobe(radius);
  scene.add(globe, new THREE.HemisphereLight(0xf0eaff, 0x4a5b86, 2.5));
  const key = new THREE.DirectionalLight(0xffedcc, 2.2);
  key.position.set(-160, 260, 120);
  scene.add(key);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(1.8, DIRECTORY.radius, 8.5, 8), new THREE.MeshStandardMaterial({
    color: 0xe9f9ff, emissive: 0x4d93ca, emissiveIntensity: .65
  }));
  plaza.position.set(DIRECTORY.x, groundHeight(DIRECTORY.x, DIRECTORY.z) + 4.2, DIRECTORY.z);
  scene.add(plaza);
  const highlight = new THREE.Mesh(new THREE.RingGeometry(3, 4, 24), new THREE.MeshBasicMaterial({
    color: 0xfff4cd, side: THREE.DoubleSide
  }));
  highlight.visible = false;
  scene.add(highlight);

  const boxes = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  const roofs = new THREE.ConeGeometry(.71, 1, 4).translate(0, .5, 0).rotateY(Math.PI / 4);
  // One reusable facade texture for all instanced towers. The district color still comes from each instance.
  const facadeCanvas = document.createElement('canvas');
  facadeCanvas.width = 64;
  facadeCanvas.height = 128;
  const facade = facadeCanvas.getContext('2d');
  facade.fillStyle = '#313a4d';
  facade.fillRect(0, 0, 64, 128);
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 5; col++) {
      facade.fillStyle = (row * 13 + col * 7) % 11 < 5 ? '#c5d6ef' : '#48566e';
      facade.fillRect(col * 12 + 5, row * 8 + 2, 7, 4);
    }
  }
  const facadeMap = new THREE.CanvasTexture(facadeCanvas);
  facadeMap.colorSpace = THREE.SRGBColorSpace;
  const body = new THREE.MeshStandardMaterial({ color: 0xffffff, map: facadeMap, metalness: .22, roughness: .55 });
  const crown = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const transform = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), normal = up.clone();
  const paths = new THREE.Group();
  scene.add(paths);
  const routeBase = new THREE.MeshBasicMaterial({ color: 0x549dff });
  const routeLocked = new THREE.MeshBasicMaterial({ color: 0xffcd64 });
  const endpoints = new Map();
  let routes = [], towers, crowns;

  function paintRoutes(key = '') {
    while (paths.children.length) {
      const [mesh] = paths.children;
      paths.remove(mesh);
      mesh.geometry.dispose();
    }
    const active = key ? routes.filter(pool => pool.a === key || pool.b === key).slice(0, 5) : routes.slice(0, 3);
    for (const pool of active) {
      const start = endpoints.get(pool.a), end = endpoints.get(pool.b);
      const midpoint = start.clone().lerp(end, .5).normalize()
        .multiplyScalar(radius + 28 + Math.min(42, start.distanceTo(end) * .36));
      const curve = new THREE.QuadraticBezierCurve3(start, midpoint, end);
      const width = THREE.MathUtils.clamp(.23 + Math.log10(pool.tvl_xrp) * .13, .23, 1.35);
      paths.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, width, 5, false), routeBase));
      if (pool.locked_pct > 0) {
        const lock = Math.sqrt(Math.min(100, pool.locked_pct) / 100);
        const visibleCore = curve.getPoints(16).map(point => point.clone().addScaledVector(point.clone().normalize(), width));
        paths.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(visibleCore), 16, width * lock, 5, false), routeLocked));
      }
    }
    $('poolLegend').hidden = !active.length;
  }

  function paint(rows) {
    endpoints.clear();
    endpoints.set('XRP', plaza.position.clone().add(new THREE.Vector3(0, 4.25, 0)));
    surfaceTowers = [];
    routes = planetPoolRoutes(rows, window.ECO);
    for (const mesh of [towers, crowns]) {
      if (mesh) { scene.remove(mesh); mesh.dispose(); }
    }
    towers = new THREE.InstancedMesh(boxes, body, rows.length);
    crowns = new THREE.InstancedMesh(roofs, crown, rows.length);
    rows.forEach(({ x, z, w, h, zone, t }, i) => {
      transform.position.copy(position(x, z));
      surfaceTowers.push({ x: transform.position.x, z: transform.position.z, radius: w * .44, row: rows[i], type: 'tower' });
      normal.copy(transform.position).normalize();
      transform.quaternion.setFromUnitVectors(up, normal);
      transform.scale.set(w * .62, h * .43, w * .62);
      transform.updateMatrix();
      towers.setMatrixAt(i, transform.matrix);
      const color = new THREE.Color(ZONES[zone].col);
      towers.setColorAt(i, color.clone().multiplyScalar(.42));
      transform.position.addScaledVector(normal, h * .43);
      endpoints.set(t.key, transform.position.clone());
      transform.scale.y = Math.min(7, 2 + h * .027);
      transform.updateMatrix();
      crowns.setMatrixAt(i, transform.matrix);
      crowns.setColorAt(i, color);
    });
    scene.add(towers, crowns);
    paintRoutes();
    render();
  }

  function render() { if (!document.hidden) renderer.render(scene, surfaceActive ? surfaceCamera : camera); }
  async function land() {
    if (surfaceActive || surfaceLoad) return;
    if (!surface) {
      setFlightStatus('Preparing the plaza approach…');
      $('landAtPlaza').disabled = true;
      surfaceLoad = import('./surface.mjs');
      try {
        const { addLandingPad, createSurface } = await surfaceLoad;
        surface = createSurface({
          scene, camera: surfaceCamera, canvas: renderer.domElement, viewport, render,
          getTowers: () => surfaceTowers,
          leave: () => location.replace(airportReturn),
          inspect(row) {
            selectTower(row, false);
            const lines = [row.t.label || row.t.name, ZONES[row.zone].name,
              'Liquidity ' + fmtXrp(row.t.tvl) + ' XRP'];
            $('surfaceInspection').replaceChildren(...lines.map(line => {
              const p = document.createElement('p');
              p.textContent = line;
              return p;
            }));
          },
          closeInspection: () => { $('surfaceInspection').hidden = true; },
          openDirectory() {
            $('planetDirectory').scrollIntoView({ block: 'nearest' });
            $('districts').querySelector('button').focus({ preventScroll: true });
          },
          onMode(mode) {
            surfaceActive = mode !== 'orbit';
            controls.enabled = !surfaceActive;
            $('mapControls').hidden = surfaceActive;
            $('backToSurface').hidden = mode !== 'walking';
            render();
          }
        });
        addLandingPad(scene);
      } catch {
        setFlightStatus('The landing controls are temporarily unavailable.');
      } finally {
        surfaceLoad = null;
        $('landAtPlaza').disabled = false;
      }
      if (!surface) return;
    }
    setFlightStatus('');
    surface.start();
  }
  $('backToSurface').addEventListener('click', () => {
    viewport.scrollIntoView({ block: 'nearest' });
    renderer.domElement.focus({ preventScroll: true });
  });
  controls.addEventListener('change', render);
  addEventListener('visibilitychange', render);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    setFlightStatus('3D view interrupted. The district directory is still available.');
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    setFlightStatus('');
    render();
  });

  function fitDistance() {
    return Math.max(300, 285 / Math.min(1, camera.aspect));
  }
  function focus(target, direction, range, minDistance) {
    controls.target.copy(target);
    controls.minDistance = minDistance;
    camera.position.copy(target).addScaledVector(direction.normalize(), range);
    controls.update();
    render();
  }
  function reset() { focus(overview, new THREE.Vector3(.1, .92, .40), fitDistance(), 140); }
  function focusDistrict(zone) {
    if (surfaceActive) return;
    const a = districtAngles[zone], p = position(87 * Math.cos(a), 87 * Math.sin(a));
    focus(p, p.clone().add(new THREE.Vector3(0, 0, 35)), 158, 55);
  }
  function focusTower(row) {
    const p = position(row.x, row.z);
    normal.copy(p).normalize();
    highlight.position.copy(p).addScaledVector(normal, 1.3);
    highlight.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    highlight.scale.setScalar(Math.max(1, row.w * .15));
    const target = p.clone().addScaledVector(normal, row.h * .23);
    focus(target, p.clone().add(new THREE.Vector3(0, 0, 45)), 105, 36);
  }
  function zoom(factor) {
    const delta = camera.position.clone().sub(controls.target);
    const range = THREE.MathUtils.clamp(delta.length() * factor, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(delta.setLength(range));
    controls.update();
    render();
  }
  let pointer;
  renderer.domElement.addEventListener('pointerdown', event => {
    pointer = event.isPrimary && event.button === 0 ? [event.clientX, event.clientY] : null;
  });
  renderer.domElement.addEventListener('pointercancel', () => { pointer = null; });
  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerup', event => {
    const start = pointer;
    pointer = null;
    if (surfaceActive || !event.isPrimary || !start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 8) return;
    const box = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(2 * (event.clientX - box.left) / box.width - 1, 1 - 2 * (event.clientY - box.top) / box.height), camera);
    const [hit] = ray.intersectObjects(towers ? [globe, plaza, towers, crowns] : [globe, plaza]);
    if (hit?.object === plaza) clearSelection();
    else if (hit?.instanceId != null) selectTower(layout[hit.instanceId], true);
  });
  new ResizeObserver(() => {
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    const overviewActive = controls.target.equals(overview);
    camera.aspect = surfaceCamera.aspect = width / height;
    camera.updateProjectionMatrix();
    surfaceCamera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (overviewActive) zoom(fitDistance() / camera.position.distanceTo(overview));
    else render();
  }).observe(viewport);
  reset();
  return {
    paint, reset, zoom, focusDistrict, land,
    mark(row, move) {
      highlight.visible = Boolean(row);
      paintRoutes(row?.t.key);
      if (row && move && !surfaceActive) focusTower(row);
      render();
    }
  };
}

function setFlightStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}
function fillTokens() {
  const rows = filter ? layout.filter(row => row.zone === filter) : layout;
  const choices = rows.map(row => new Option(row.t.label || row.t.name, row.t.key));
  tokens.replaceChildren(new Option('Select a tower', ''), ...choices);
  tokens.value = selected;
  tokens.disabled = !rows.length;
  for (const [id, button] of districtButtons) button.setAttribute('aria-pressed', String(filter === id));
}
function clearSelection() {
  filter = selected = '';
  $('towerInfo').hidden = true;
  fillTokens();
  map?.mark(null);
  map?.reset();
}
function selectTower(row, move) {
  if (!row) {
    selected = '';
    $('towerInfo').hidden = true;
    map?.mark(null);
    return;
  }
  if (filter && row.zone !== filter) filter = row.zone;
  selected = row.t.key;
  fillTokens();
  $('towerInfo').hidden = false;
  $('towerName').textContent = row.t.label || row.t.name;
  $('towerDistrict').textContent = ZONES[row.zone].name;
  $('towerMcap').textContent = fmtXrp(row.t.mcap) + ' XRP';
  $('towerLiquidity').textContent = fmtXrp(row.t.tvl) + ' XRP';
  $('towerLock').textContent = typeof row.t.lp_burned === 'number' ? row.t.lp_burned + '%' : 'Unavailable';
  map?.mark(row, move);
}
for (const id of ORDER) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = ZONES[id].name;
  button.style.setProperty('--district', '#' + ZONES[id].col.toString(16).padStart(6, '0'));
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    if (filter === id) return clearSelection();
    filter = id;
    selectTower(null);
    fillTokens();
    map?.focusDistrict(id);
  });
  districtButtons.set(id, button);
  $('districts').append(button);
}
tokens.addEventListener('change', () => selectTower(layout.find(row => row.t.key === tokens.value), true));
$('landAtPlaza').addEventListener('click', () => { void map?.land(); });
$('resetView').addEventListener('click', clearSelection);
$('zoomIn').addEventListener('click', () => map?.zoom(.8));
$('zoomOut').addEventListener('click', () => map?.zoom(1.25));

async function loadDirectory() {
  const info = $('directoryStatus'), retry = $('retry');
  retry.hidden = true;
  info.hidden = false;
  info.textContent = 'Loading meme rankings…';
  try {
    const res = await fetch('/api/memes-circle', { cache: 'no-cache', signal: AbortSignal.timeout(12000) });
    const data = await res.json();
    if (data.enabled === false) {
      info.textContent = 'The Circle of XRPL Memes feed is disabled.';
      return;
    }
    if (!res.ok || !data.ok || !Array.isArray(data.tokens)) throw new Error('No rankings');
    layout = planetDistricts(data, { shape: shapeMode(location.search) });
    map?.paint(layout);
    fillTokens();
    if (layout.length) info.hidden = true;
    else info.textContent = 'No ranked towers are available yet.';
  } catch {
    info.textContent = 'Meme rankings are temporarily unavailable.';
    retry.hidden = false;
  }
}
$('retry').addEventListener('click', loadDirectory);
try {
  map = createMap();
  $('mapControls').hidden = false;
  setFlightStatus('');
  if (query.get('arrival') === 'cb1' || query.get('arrival') === 'starline') void map.land();
} catch {
  setFlightStatus('3D view unavailable. You can still use the district directory.');
}
void loadDirectory();
