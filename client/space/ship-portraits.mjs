// Ship portraits rendered from the REAL hull you fly (Dec 26 2026 hangar pass; Derrik: "make sure the pictured ship matches
// the actual representation of the ship"). Every hangar / shipyard / squadron picture of a hull comes from here:
// - the same GLB tier the flight draws (shipLoTier(): ships-lo.glb on phones / low tier, ships.glb otherwise; CB1 = cb1.gltf
//   with 512 px textures on phones, exactly like city-space.mjs' near view),
// - the same mesh id the flight poses (flightModel(): HULL_MODEL for hulls, ALLY_MODEL for wingmen by class),
// - the same shared material (space-ship-models fill/rim), framed from the mesh's own bounds so the whole hull fits
//   (the old pre-baked strip cropped the Raptor/Prospector/Warden noses and was the desktop GLB on every device).
// One small offscreen WebGLRenderer renders a queue of portraits, then is disposed with forceContextLoss, so the City
// renderer never links a program for this and holds no extra context. Results are cached per page (data URLs).
// Kill switch ?shipportraits=0 = the old baked strip (hull-thumbs.webp, thumbStyle) everywhere.
import { HULL_MODEL, ALLY_MODEL, thumbStyle, loadShipModels } from './space-ship-models.mjs';

export const PORTRAITS_ON = (() => { try { return new URLSearchParams(location.search).get('shipportraits') !== '0'; } catch { return true; } })();
// the flight's tier choice (space-combat.mjs shipInfo.lo, city-space.mjs, space-mmo.mjs, space-fleet.mjs all use this test)
export const shipLoTier = (city = globalThis.__city) => !!(city?.MOBILE || city?.TIER === 'low');
// the mesh a hull id flies as. 'cb1' = the CB1 GLB; wing:<class> = the wingman hull of that class.
export function flightModel(id) {
  if (id === 'cb1') return 'cb1';
  if (typeof id === 'string' && id.startsWith('wing:')) return ALLY_MODEL[id.slice(5)] || null;
  return Object.hasOwn(HULL_MODEL, id) ? HULL_MODEL[id] : null;
}
export const PORTRAIT_W = 256, PORTRAIT_H = 160, PORTRAIT_YAW = 2.35, PORTRAIT_PITCH = .42;

const cache = new Map();   // key -> Promise<dataURL|null>
const queue = [];
let busy = false, R = null, THREE = null, scene = null, cam = null, holder = null, idleT = 0, cb1Obj = null;
const stats = { rendered: 0, failed: 0, renderers: 0, disposed: 0 };

async function three() { if (!THREE) THREE = await import('three'); return THREE; }
async function ensure() {
  const T = await three();
  if (R) return R;
  const canvas = document.createElement('canvas'); canvas.width = PORTRAIT_W; canvas.height = PORTRAIT_H;
  R = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  R.setPixelRatio(1); R.setSize(PORTRAIT_W, PORTRAIT_H, false); R.outputColorSpace = T.SRGBColorSpace; R.setClearColor(0, 0);
  stats.renderers++;
  scene = new T.Scene(); cam = new T.PerspectiveCamera(28, PORTRAIT_W / PORTRAIT_H, .1, 2000);
  // same light rig as the outfitting bay's live preview (gof-hangar.mjs), so a portrait and the turning hull agree
  scene.add(new T.HemisphereLight(0xbfe8ff, 0x1a2630, 1.6));
  const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
  const rim = new T.DirectionalLight(0x6fd0ff, 1.4); rim.position.set(-4, 2, -5); scene.add(rim);
  holder = new T.Group(); scene.add(holder);
  return R;
}
function release() {
  if (!R) return;
  holder?.clear(); R.dispose(); R.forceContextLoss?.(); R = null; scene = cam = holder = null; cb1Obj = null; stats.disposed++;
}
async function cb1Model(lo) {
  const T = await three();
  if (cb1Obj?.lo === lo) return cb1Obj.o;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const mgr = new T.LoadingManager(); if (lo) mgr.setURLModifier(u => u.replace(/-tex\//, '-tex-512/'));
  const { scene: s } = await new GLTFLoader(mgr).loadAsync(new URL('../assets/space/cb1.gltf', import.meta.url).href);
  s.traverse(o => { if (o.isMesh && o.material?.isMeshStandardMaterial) { o.material.metalness = Math.min(o.material.metalness, .25); o.material.roughness = Math.max(o.material.roughness, .45); } });
  cb1Obj = { lo, o: s }; return s;
}
// frame an object (nose −Z) at the portrait angle: the whole hull inside the frame with a small margin
export function frameFor(box, fovDeg = 28, aspect = PORTRAIT_W / PORTRAIT_H) {
  const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y, sz = box.max.z - box.min.z;
  const r = Math.hypot(sx, sy, sz) / 2 || 1;
  const vf = fovDeg * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  const dist = r / Math.sin(Math.min(vf, hf) / 2) * .9;
  return { r, dist, center: [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2] };
}
// tight fit: start from the bounding-sphere distance, then pull in until the projected box fills FILL of the frame
// (the sphere alone left long flat hulls at a third of the portrait). Pure maths on a camera; shared with the test.
export const FILL = .9;
export function placeCamera(T, cam, box, f, c) {
  const corners = []; for (let i = 0; i < 8; i++) corners.push(new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  let dist = f.dist;
  for (let k = 0; k < 10; k++) {
    cam.position.set(c.x, c.y + Math.sin(PORTRAIT_PITCH) * dist, c.z + Math.cos(PORTRAIT_PITCH) * dist); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let e = 0; const v = new T.Vector3(); for (const p of corners) { v.copy(p).project(cam); e = Math.max(e, Math.abs(v.x), Math.abs(v.y)); }
    if (!(e > 0)) break; dist *= Math.max(.5, Math.min(1.5, e / FILL));
  }
  cam.position.set(c.x, c.y + Math.sin(PORTRAIT_PITCH) * dist, c.z + Math.cos(PORTRAIT_PITCH) * dist); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  return dist;
}
async function renderOne(id, lo) {
  const T = await three(); await ensure();
  const model = flightModel(id); if (!model) return null;
  let obj;
  if (model === 'cb1') obj = (await cb1Model(lo)).clone();
  else { const { models } = await loadShipModels({ lo }); const mm = models.get(model); if (!mm) return null; obj = new T.Mesh(mm.geometry, mm.material); }
  holder.clear(); const pivot = new T.Group(); pivot.add(obj); holder.add(pivot);
  pivot.rotation.set(0, PORTRAIT_YAW, 0); pivot.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(pivot), f = frameFor(box);
  const c = new T.Vector3(...f.center);
  placeCamera(T, cam, box, f, c);
  R.render(scene, cam);
  const url = R.domElement.toDataURL('image/png');
  holder.clear(); stats.rendered++;
  return url;
}
async function pump() {
  if (busy) return; busy = true; clearTimeout(idleT);
  try {
    while (queue.length) {
      const job = queue.shift();
      try { job.resolve(await renderOne(job.id, job.lo)); } catch (e) { stats.failed++; job.resolve(null); }
    }
  } finally { busy = false; idleT = setTimeout(release, 1500); }
}
// Promise<data URL | null> of hull `id` ('cb1', a HULL_MODEL key, or 'wing:<class>') as the flight draws it on this device
export function portrait(id, { lo = shipLoTier() } = {}) {
  if (!PORTRAITS_ON || !flightModel(id)) return Promise.resolve(null);
  const k = id + (lo ? '@lo' : '@hi');
  let p = cache.get(k);
  if (!p) { p = new Promise(resolve => { queue.push({ id, lo, resolve }); }); cache.set(k, p); pump(); p.then(u => { if (!u) cache.delete(k); }); }
  return p;
}
// Paint a portrait into an element's background: the baked strip first (instant, kill-switch look), then the real render.
// Sets data-portrait = 'live' | 'baked' | 'none' (tests and the overlap audit read it).
export function paintPortrait(el, id) {
  const base = id.startsWith('wing:') ? flightModel(id) : id;
  const baked = thumbStyle(base);
  if (baked) { el.style.cssText += ';' + baked; el.dataset.portrait = 'baked'; } else el.dataset.portrait = 'none';
  el.dataset.hull = id;
  if (!PORTRAITS_ON) return el;
  portrait(id).then(url => { if (!url || el.dataset.hull !== id) return; el.style.background = `url(${url}) center/contain no-repeat`; el.dataset.portrait = 'live'; });
  return el;
}
export const portraitStats = () => ({ ...stats, cached: cache.size, queued: queue.length, live: !!R, on: PORTRAITS_ON });
