// Burn Station exterior (lazy: city-space.mjs imports this with open space). The $BURN fleet base: "Space Station" by
// re1monsen (CC-BY-4.0, credits in city-credits.html), baked by scripts/burn-station/bake-exterior.mjs to one textured
// primitive + a tiny beacon primitive (desktop 48k tris / 1K WebP, phone + low tier 14k tris / 512 WebP).
// Lives in the space zone root on camera layer 5 like the ISS and the frontier stations: no new lights (the City's lights
// already have layer 5 enabled), programs warmed with compileAsync, two sprites for the docking beacons.
// Draws: hull 1, beacons 1, docking lights 1 (points), glow 1.
import * as THREE from 'three';
import { STATION_SPACE, STATION_SCALE, STATION_BODY } from './burn-station-core.mjs';
import { SPACE_FX_ON } from '../space/space-fx.mjs';

const ASSETS = new URL('../assets/space/burn-station/', import.meta.url);

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(.25, 'rgba(255,190,120,.8)'); g.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createBurnStation({ city, root, layer = 5 }) {
  const c = city, lo = !!(c.MOBILE || c.TIER === 'low');
  const group = new THREE.Group(); group.name = 'burn_station'; group.position.set(STATION_SPACE.x, STATION_SPACE.y, STATION_SPACE.z);
  root.add(group);
  const FILL = { value: SPACE_FX_ON ? .85 : .7 };
  // docking lights: a ring of orange/cyan points around the hangar mouth (one Points draw), plus a soft glow sprite on the dock side
  const N = 24, pts = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; pts[i * 3] = Math.cos(a) * STATION_BODY.radius * .95; pts[i * 3 + 1] = 6; pts[i * 3 + 2] = Math.sin(a) * STATION_BODY.radius * .95; const o = i % 2 ? [1, .45, .1] : [.35, .9, 1]; col.set(o, i * 3); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pts, 3)); pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pmat = new THREE.PointsMaterial({ size: 9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, map: glowTex() });
  const lights = new THREE.Points(pg, pmat); lights.name = 'burn_station_lights'; group.add(lights);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: pmat.map, color: 0xff8a3a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: .55 }));
  glow.scale.setScalar(STATION_BODY.radius * .9); glow.position.set(0, -10, 0); group.add(glow);
  let model = null, error = null;
  const layerAll = () => group.traverse(o => o.layers.set(layer));
  layerAll();
  const ready = (async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const g = await new GLTFLoader().loadAsync(new URL(lo ? 'burn-station-lo.glb' : 'burn-station.glb', ASSETS).href);
    model = g.scene; model.scale.setScalar(STATION_SCALE); model.name = 'burn_station_model';
    model.traverse(o => {
      if (!o.isMesh) return; const m = o.material; m.fog = false;
      // the City env is a dim night studio: keep panels mostly dielectric and give the hull a little self-fill so its
      // shadow side reads against space (same trick as CB1 / the ISS), emissive map = the hull's window lights
      if (m.isMeshStandardMaterial) {
        m.metalness = Math.min(m.metalness, .3); m.roughness = Math.max(m.roughness, .45);
        if (m.emissiveMap) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 1.6; }
        m.customProgramCacheKey = () => SPACE_FX_ON ? 'bstfill-fx' : 'bstfill';
        // ?spacefx=0 = fill only; otherwise also a cool sky rim so the silhouette reads against space (space-fx pass, Dec 31 2026)
        m.onBeforeCompile = sh => { sh.uniforms.uFill = FILL; sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uFill;' +
          (SPACE_FX_ON ? '\n { float bsRim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.); totalEmissiveRadiance += (vec3(.28,.4,.62) + diffuseColor.rgb * .6) * bsRim * .55; }' : '')); };
      }
    });
    group.add(model); layerAll();
    // warm the programs against the composer's read buffer (as app.js does) while the pilot is still far away
    const R = c.R; if (R && c.comp) { const rt0 = R.getRenderTarget(); try { R.setRenderTarget(c.comp.readBuffer); const job = R.compileAsync ? R.compileAsync(group, c.C, c.S) : R.compile(group, c.C, c.S); R.setRenderTarget(rt0); await job; } catch { R.setRenderTarget(rt0); } }
  })().catch(e => { error = String(e?.message || e); console.warn('burn station', e); });
  let t = 0;
  return {
    group, ready,
    get error() { return error; },
    frame(dt, camPos) {
      t += dt;
      group.rotation.y += dt * .012;                 // slow spin of the whole base
      pmat.size = 7 + 3 * (Math.sin(t * 2.2) > 0 ? 1 : 0);
      if (camPos) { const d = camPos.distanceTo(group.getWorldPosition(_v)); glow.material.opacity = Math.min(.35, Math.max(0, (d - 700) / 4000)); }
    },
    stats: () => ({ loaded: !!model, lo, error }),
  };
}
const _v = new THREE.Vector3();
