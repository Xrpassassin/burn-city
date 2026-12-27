// Live 3D chicken preview stage for The Roost shop / loadout editor.
// Uses the real CC0 blacktide-hen.glb (see client/assets/chicken-arena/SOURCES.txt) with warm studio
// lighting, a soft ground shadow, drag-to-orbit and gentle idle breathing / head bob.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { createRoostBirdVisual, paletteForFinish } from './roost-bird-visual.mjs';

const MODEL_URL = new URL('../assets/chicken-arena/blacktide-hen.glb', import.meta.url).href;
let assetPromise = null;
export function loadHenAsset() {
  assetPromise ??= new GLTFLoader().loadAsync(MODEL_URL).catch(e => { assetPromise = null; throw e; });
  return assetPromise;
}

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,.55)'); grad.addColorStop(.6, 'rgba(0,0,0,.22)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function mountRoostPreview(host, { asset = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'roost-stage-canvas';
  canvas.setAttribute('aria-label', 'Live 3D preview of your chicken. Drag to rotate.');
  canvas.setAttribute('role', 'img');
  host.append(canvas);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    host.dataset.stageError = '1';
    return { setLook() {}, start() {}, stop() {}, dispose() {}, ready: Promise.resolve(false) };
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, .05, 40);
  scene.add(new THREE.HemisphereLight(0xffe6c8, 0x3d4a5c, 1.15));
  const key = new THREE.DirectionalLight(0xffd9a8, 2.6);
  key.position.set(2.2, 3.4, 2.6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.2, bottom: -.5, near: .5, far: 10 });
  key.shadow.bias = -.0008; key.shadow.radius = 4;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffc08a, .7); fill.position.set(-2.5, 1.4, 1.8); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xbcd8ff, 1.35); rim.position.set(-1.2, 2.2, -2.8); scene.add(rim);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), new THREE.ShadowMaterial({ opacity: .38 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = .001; scene.add(blob);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.12, .05, 48), new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: .78 }));
  deck.position.y = -.028; deck.receiveShadow = true; scene.add(deck);

  const pivot = new THREE.Group(); scene.add(pivot);
  let apply = null, mixer = null, head = null, headBase = null, figure = null, loaded = false;
  let look = null, raf = 0, running = false, last = 0, yaw = .55, pitch = .12, dragging = null, idleSpin = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  function frame() {
    const box = new THREE.Box3().setFromObject(pivot);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.y, size.x, size.z) * .68;
    const dist = radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.aspect < 1 ? 1 / Math.max(.55, camera.aspect) : 1);
    camera.position.set(0, center.y + dist * .22, dist * 1.02);
    camera.lookAt(0, center.y * .92, 0);
  }

  function applyLook(next) {
    look = next;
    if (!apply || !next) return;
    apply({
      outfit: { face: next.face, neck: next.neck },
      look: next.look,
      levels: next.levels,
      cyber: next.cyber,
      laser: next.laser,
      laserPowered: next.laserPowered,
      palette: paletteForFinish(next.finish),
      mutation: { id: 'preview', color: 0xe9c68d },
    });
    host.dataset.finish = next.finish || 'natural';
    host.dataset.laser = next.laser ? 'on' : 'off';
    // Reframe so a maxed 1.40x apex chicken (plus tail fan, crest and crown) fits without cropping.
    if (loaded) { frame(); if (!running) renderOnce(); }
  }

  const ready = (asset ? Promise.resolve(asset) : loadHenAsset()).then(gltf => {
    figure = clone(gltf.scene);
    figure.scale.setScalar(.13);
    figure.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    const group = new THREE.Group(); group.add(figure);
    pivot.add(group);
    apply = createRoostBirdVisual(group, figure);
    mixer = new THREE.AnimationMixer(figure);
    const idle = gltf.animations.find(c => c.name === 'Idle1');
    if (idle) mixer.clipAction(idle).play();
    head = figure.getObjectByName('Head');
    if (head) headBase = head.quaternion.clone();
    const bounds = new THREE.Box3().setFromObject(figure);
    if (Number.isFinite(bounds.min.y)) figure.position.y -= bounds.min.y;
    loaded = true;
    applyLook(look);
    frame();
    host.dataset.stageReady = '1';
    renderOnce();
    return true;
  }).catch(() => { host.dataset.stageError = '1'; return false; });

  function renderOnce() { pivot.rotation.set(pitch, yaw, 0); renderer.render(scene, camera); }

  function tick(now) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
    if (loaded) {
      mixer.update(dt);
      if (!reduced.matches) {
        const t = now / 1000;
        figure.scale.set(.13, .13 * (1 + Math.sin(t * 2.1) * .012), .13);
        if (head && headBase) {
          head.quaternion.copy(headBase);
          head.rotateX(Math.sin(t * 1.7) * .05);
          head.rotateY(Math.sin(t * .6) * .12);
        }
        if (!dragging) idleSpin += dt * .08;
      }
    }
    pivot.rotation.set(pitch, yaw + idleSpin, 0);
    renderer.render(scene, camera);
  }
  function start() { if (running) return; running = true; last = performance.now(); resize(); raf = requestAnimationFrame(tick); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', e => { dragging = { x: e.clientX, y: e.clientY, yaw, pitch }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    yaw = dragging.yaw + (e.clientX - dragging.x) * .012;
    pitch = Math.max(-.35, Math.min(.6, dragging.pitch + (e.clientY - dragging.y) * .008));
    if (!running) renderOnce();
  });
  const end = () => { dragging = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);

  return {
    setLook: applyLook, start, stop, ready,
    dispose() { stop(); ro.disconnect(); renderer.dispose(); canvas.remove(); },
  };
}
