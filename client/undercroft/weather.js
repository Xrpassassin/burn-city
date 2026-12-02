// Dawnmere weather and night lighting: rain (tier-thinned streaks), morning fog on Mirrorwater,
// sun shafts at low sun (medium/high only), darker nights with torch-lit Ashwick. Low tier stays light:
// a few hundred rain streaks, no shafts, no extra lights (emissive flames only), fog is just FogExp2 density.
import * as THREE from 'three';
import { LAKE, heightAt } from './dawnmere-gen.mjs';

const KINDS = ['clear', 'clear', 'cloudy', 'rain', 'fog', 'clear', 'rain', 'cloudy'];
const h32 = n => { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); return (n ^ (n >>> 15)) >>> 0; };
export function weatherFor(hourTotal, forced) { if (forced) return forced; const seg = Math.floor(hourTotal / 5); return KINDS[h32(seg + 7) % KINDS.length]; }
export function lakeFog(x, z, hour) {   // 0..1: morning mist sits on the water and its shore
  const dx = (x - LAKE.x) / (LAKE.rx * 1.9), dz = (z - LAKE.z) / (LAKE.rz * 1.9), near = Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz));
  const morning = hour > 4 && hour < 10 ? 1 - Math.abs(hour - 6.5) / 3.5 : hour > 20 || hour < 4 ? .45 : 0;
  return Math.min(1, near * 1.4) * Math.max(0, morning);
}

export function createWeather({ scene, renderer, tier = 'medium', torches = [], forced = null, hourTotal = 6.6 }) {
  const W = { kind: weatherFor(hourTotal, forced), rain: 0, fog: 0, wet: 0, hourTotal, forced };
  const N = tier === 'low' ? 260 : tier === 'high' ? 1600 : 900;
  // rain: line segments around the camera, recycled
  const pos = new Float32Array(N * 6), vel = new Float32Array(N);
  for (let i = 0; i < N; i++) { const x = (Math.random() - .5) * 60, y = Math.random() * 30, z = (Math.random() - .5) * 60; pos.set([x, y, z, x + .05, y - .9, z], i * 6); vel[i] = 18 + Math.random() * 8; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rm = new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const rain = new THREE.LineSegments(rg, rm); rain.frustumCulled = false; rain.renderOrder = 5; scene.add(rain);
  // sun shafts: a few additive tall quads leaning toward the sun (medium/high)
  const shafts = new THREE.Group(); const shaftMats = [];
  if (tier !== 'low') {
    const c = document.createElement('canvas'); c.width = 16; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,240,200,0)'); gr.addColorStop(.35, 'rgba(255,236,190,.55)'); gr.addColorStop(1, 'rgba(255,230,180,0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < (tier === 'high' ? 7 : 4); i++) { const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(5 + Math.random() * 5, 46), m); q.userData.off = [(Math.random() - .5) * 70, 8 + Math.random() * 30]; shafts.add(q); shaftMats.push(m); }
    shaftMats.tex = tex; scene.add(shafts);
  }
  // torches: flames for all tiers; real point lights only medium/high (max 4)
  const torchG = new THREE.Group(), lights = [], flames = [];
  const postM = new THREE.MeshLambertMaterial({ color: 0x3a2a1c }), flameM = new THREE.MeshBasicMaterial({ color: 0xffb050, fog: true });
  const postG = new THREE.CylinderGeometry(.08, .1, 2.2, 6), flameG = new THREE.SphereGeometry(.16, 8, 6);
  torches.forEach((t, i) => { const y = heightAt(t.x, t.z), post = new THREE.Mesh(postG, postM); post.position.set(t.x, y + 1.1, t.z); const fl = new THREE.Mesh(flameG, flameM); fl.position.set(t.x, y + 2.3, t.z); fl.scale.y = 1.6; torchG.add(post, fl); flames.push(fl);
    if (tier !== 'low' && lights.length < 4) { const L = new THREE.PointLight(0xff9a40, 0, 24, 1.2); L.position.set(t.x, y + 2.4, t.z); torchG.add(L); lights.push(L); } });
  scene.add(torchG);

  // ctx: { dt, hour, px, py, pz, sunDir (THREE.Vector3), baseFog, night (0..1) }
  W.update = ctx => {
    const dt = Math.min(.1, ctx.dt || 0);
    W.hourTotal += dt / 60 * 0.35; const kind = weatherFor(W.hourTotal, W.forced); W.kind = kind;
    const wantRain = kind === 'rain' ? 1 : 0, wantFog = kind === 'fog' ? 1 : kind === 'rain' ? .45 : kind === 'cloudy' ? .2 : 0;
    W.rain += (wantRain - W.rain) * Math.min(1, dt * .25); W.fog += (wantFog - W.fog) * Math.min(1, dt * .2); W.wet = Math.max(W.rain, W.wet - dt * .01);
    // rain streaks follow the camera
    rm.opacity = W.rain * (tier === 'low' ? .32 : .42); rain.visible = W.rain > .02;
    if (rain.visible) { rain.position.set(ctx.px, ctx.py, ctx.pz); for (let i = 0; i < N; i++) { const o = i * 6, dy = vel[i] * dt; pos[o + 1] -= dy; pos[o + 4] -= dy; if (pos[o + 4] < -4) { const x = (Math.random() - .5) * 60, z = (Math.random() - .5) * 60, y = 22 + Math.random() * 8; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = x + .05; pos[o + 4] = y - .9; pos[o + 5] = z; } } rg.attributes.position.needsUpdate = true; }
    // fog: weather + lake mist (density only: no fog volumes on any tier)
    const mist = lakeFog(ctx.px, ctx.pz, ctx.hour);
    if (scene.fog) scene.fog.density = ctx.interior ? (tier === 'low' ? 0.02 : 0.014) : ctx.baseFog * (1 + W.fog * 1.6 + mist * 2.4);
    W.mist = mist;
    // darker torch-lit nights; overcast dims the day
    const night = ctx.night || 0;
    if (renderer && !ctx.interior) renderer.toneMappingExposure = Math.max(.74, renderer.toneMappingExposure * (1 - night * .06) * (1 - W.rain * .14 - W.fog * .06));
    const flick = performance.now() * .001;
    lights.forEach((L, i) => { L.intensity = night * (16 + Math.sin(flick * 11 + i * 2) * 2.4 + Math.sin(flick * 23 + i) * 1.4); });
    flames.forEach((f, i) => { f.scale.set(1 + Math.sin(flick * 13 + i) * .12, 1.5 + Math.sin(flick * 9 + i * 3) * .25, 1); f.visible = !ctx.interior && (night > .05 || W.rain + W.fog > .4); });
    // sun shafts: low sun, clear skies, not night
    if (shaftMats.length) {
      const d = ctx.sunDir, low = d ? Math.max(0, 1 - Math.abs(d.y - .32) / .3) : 0, clear = Math.max(0, 1 - W.rain * 2 - W.fog * 1.5), k = low * clear * (1 - night) * .16;
      shafts.visible = k > .005;
      if (shafts.visible) shafts.children.forEach((q, i) => { const off = q.userData.off, ang = Math.atan2(d.x, d.z) + Math.PI + (off[0] / 70) * 1.3;
        q.position.set(ctx.px + Math.sin(ang) * off[1], ctx.py + 14, ctx.pz + Math.cos(ang) * off[1]); q.lookAt(ctx.px, ctx.py + 14, ctx.pz); q.rotateZ(Math.atan2(d.x, d.y) * .35); shaftMats[i].opacity = k * (.6 + Math.sin(flick * .3 + i) * .4); });
    }
    if (ctx.interior) { rain.visible = false; shafts.visible = false; torchG.visible = false; }
    else if (!torchG.visible) torchG.visible = true;
  };
  W.setForced = k => { W.forced = k || null; };
  W.dispose = () => { scene.remove(rain, shafts, torchG); rg.dispose(); rm.dispose(); postG.dispose(); flameG.dispose(); postM.dispose(); flameM.dispose(); shafts.children.forEach(q => q.geometry.dispose()); shaftMats.forEach(m => m.dispose()); if (shaftMats.tex) shaftMats.tex.dispose(); };
  return W;
}
