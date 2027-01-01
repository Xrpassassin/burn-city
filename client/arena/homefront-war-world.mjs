// Homefront: Zombie War — Bright Stylized Painterly Countryside World (Three.js r160)
// Daylight sun & sky dome, layered clouds, heightmap terrain with dirt supply road,
// zigzag wood-lined trenches, instanced swaying golden wheat & red poppy fields,
// European/frontier stone village with destructible terracotta roofs, Supply Truck,
// Emplaced Field Artillery, and Engineer Holographic Blueprint / Fortification builder.

import * as THREE from 'three';
import { getWarPBR, applySurfaceWear } from './homefront-war-pbr.mjs';

export const WORLD_BOUNDS = { minX: -165, maxX: 165, minZ: -115, maxZ: 115 };
export const CHUNK_SIZE = 96;
export function chunkCoords(x, z) { return [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)]; }
export function chunkKey(cx, cz) { return cx + ',' + cz; }

// Road control points winding from Rear Depot (A) -> Wheatfield (B) -> Poppy Ridge (C) -> Ashchurch (D) -> Citadel (E)
const ROAD_PTS = [
  [-135, 4], [-108, 10], [-82, 4], [-55, -8], [-25, 2],
  [5, 12], [35, 2], [68, -10], [100, 0], [132, 10],
];

// Zigzag wood-lined trench segments (near Wheatfield B and Poppy Ridge C)
export const TRENCH_SEGMENTS = [
  // Primary frontline trench along x ~ -52..-46
  { ax: -52, az: -44, bx: -48, bz: -28 },
  { ax: -48, az: -28, bx: -54, bz: -14 },
  { ax: -54, az: -14, bx: -47, bz: 2 },
  // Communication sap connecting Rear Depot road to Wheatfield Trench
  { ax: -72, az: -22, bx: -52, bz: -22 },
  // Forward Poppy Ridge trench
  { ax: -4,  az: 14,  bx: 4,   bz: 28 },
  { ax: 4,   az: 28,  bx: -2,  bz: 42 },
];

// Distance from point (x,z) to segment (ax,az)-(bx,bz)
function distToSeg(x, z, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
  const px = ax + t * vx, pz = az + t * vz;
  return Math.hypot(x - px, z - pz);
}

export function distToRoad(x, z) {
  let best = 999;
  for (let i = 0; i < ROAD_PTS.length - 1; i++) {
    const d = distToSeg(x, z, ROAD_PTS[i][0], ROAD_PTS[i][1], ROAD_PTS[i + 1][0], ROAD_PTS[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

export function distToTrench(x, z) {
  let best = 999;
  for (const s of TRENCH_SEGMENTS) {
    const d = distToSeg(x, z, s.ax, s.az, s.bx, s.bz);
    if (d < best) best = d;
  }
  return best;
}

// Smooth, deterministic heightmap with gentle rolling hills, Poppy Ridge overlook, and carved trenches
export function getTerrainHeight(x, z) {
  // Gentle European countryside hills
  let h =
    Math.sin(x * 0.018) * Math.cos(z * 0.022) * 2.4 +
    Math.sin(x * 0.042 + 1.1) * Math.sin(z * 0.036 - 0.5) * 0.9;

  // Poppy Ridge overlook around (8, 26) for Field Artillery sightline over Ashchurch
  const ridgeD = Math.hypot(x - 8, z - 26);
  h += Math.max(0, 1 - ridgeD / 38) * 4.6;

  // Flatten Rear Depot pad around (-120, 0)
  const depotD = Math.hypot(x + 120, z);
  if (depotD < 32) {
    const k = Math.max(0, 1 - depotD / 32);
    h = h * (1 - k * 0.85) + 0.4 * k * 0.85;
  }

  // Flatten Ashchurch village square around (68, -12)
  const townD = Math.hypot(x - 68, z + 12);
  if (townD < 34) {
    const k = Math.max(0, 1 - townD / 34);
    h = h * (1 - k * 0.82) + 0.8 * k * 0.82;
  }

  // Carve sunken wood-lined trenches (-1.35m deep, 2.3m wide)
  const td = distToTrench(x, z);
  if (td < 2.8) {
    const carve = Math.max(0, 1 - Math.max(0, td - 1.05) / 1.75);
    h -= carve * 1.38;
  }
  return h;
}

// Procedural canvas texture generator for painterly detail without external images
function makePainterlyTexture(baseHex, accentHex, grain = 24, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 6; i++) {
    ctx.fillStyle = i % 3 === 0 ? accentHex : 'rgba(255,255,255,0.06)';
    const rx = Math.random() * size, ry = Math.random() * size;
    const rw = 2 + Math.random() * grain * 0.35;
    const rh = 2 + Math.random() * grain * 0.25;
    ctx.fillRect(rx, ry, rw, rh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlankTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7c5a3c';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 22) {
    ctx.fillStyle = (y / 22) % 2 === 0 ? '#876342' : '#715135';
    ctx.fillRect(0, y, 128, 20);
    ctx.fillStyle = '#3d2a1b';
    ctx.fillRect(0, y + 20, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c9bfae';
  ctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 5; col++) {
      const shade = 188 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${shade},${shade - 8},${shade - 22})`;
      ctx.fillRect(col * 32 + off + 1, row * 16 + 1, 30, 14);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTileTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b44d33';
  ctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const v = Math.floor(Math.random() * 22);
      ctx.fillStyle = `rgb(${172 + v},${72 + Math.floor(v * 0.5)},${48 + Math.floor(v * 0.3)})`;
      ctx.fillRect(col * 16 + 1, row * 16 + 1, 14, 14);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Aerial Perspective (3-band depth contrast fade): foreground stays razor-crisp, midground
// loses a little contrast, and distant ridges / watchtowers / pines shift into the horizon sky tint.
let aerialFogInstalled = false;
export function installAerialPerspectiveFog() {
  if (aerialFogInstalled) return;
  aerialFogInstalled = true;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float hfDensityScale = clamp(fogDensity / 0.0086, 0.6, 2.6);
    float hfMid = smoothstep(24.0, 95.0, vFogDepth);
    float hfFar = smoothstep(90.0, 240.0, vFogDepth);
    float fogFactor = clamp((hfMid * 0.26 + hfFar * 0.64) * hfDensityScale, 0.0, 0.95);
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    float hfFar = fogFactor;
  #endif
  float hfLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 hfFaded = mix(gl_FragColor.rgb, vec3(hfLuma), hfFar * 0.32);
  gl_FragColor.rgb = mix(hfFaded, fogColor, fogFactor);
#endif`;
}

export class WarWorld {
  constructor(scene) {
    this.scene = scene;
    installAerialPerspectiveFog();
    this.colliders = []; // { x, z, r }
    this.roofs = new Map(); // id -> { mesh, x, y, z, intact }
    this.fortMeshes = new Map(); // id -> THREE.Group
    this.craterMeshes = [];
    this.clouds = [];
    this.burnBarrels = [];
    this.smokePlumes = [];
    this.beaconLights = [];
    this.nestMeshes = new Map();
    this.plotMeshes = new Map();
    this.chunks = new Map(); // chunkKey -> { cx, cz, active }
    this._lastFocusChunk = null;
    this.activeChunkRadius = 2;
    this.eventFogActive = false;
    this.eventFogMode = 'clear';
    this.eventFogLevel = 0;
    this.shatterableWindows = [];
    this.windUniforms = [];
    this._shadowDir = new THREE.Vector3(0.55, 0.72, -0.42).normalize();
    this.fogBanks = [];
    this.eventParticles = null;
    this.watchtowers = [];
    this.pois = [];
    this.timeOfDay = 0.24; // Starts in bright golden daylight
    this.nightFactor = 0;
    this.swayUniform = { value: 0 };

    this.pbr = getWarPBR();
    this.plankTex = this.pbr.wood.map;
    this.stoneTex = this.pbr.stone.map;
    this.tileTex = this.pbr.tile.map;
    this.sandbagTex = this.pbr.burlap.map;

    this.buildSkyAndLighting();
    this.buildTerrain();
    this.buildTrenches();
    this.buildWheatAndPoppies();
    this.buildRearDepot();
    this.buildAshchurchAndCitadel();
    this.buildTreesAndWalls();
    this.buildOpenWorldPOIs();
    this.buildBurnBarrels();
    this.buildSupplyTruck();
    this.buildFieldArtillery();
    this.buildHologramPreview();
    this.buildRollingEventFog();
    this.buildNightFocalLanterns();
    this.buildWindowDustShafts();
    this.buildWindAsh();
    this.buildFootprints();
    this.setTimeOfDay(this.timeOfDay);
  }

  buildSkyAndLighting() {
    this.scene.background = new THREE.Color(0xbac3c8);
    this.scene.fog = new THREE.FogExp2(0xbac3c8, 0.0086);

    const skyGeo = new THREE.SphereGeometry(430, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x4b6078) },
        midColor: { value: new THREE.Color(0x899eb2) },
        horizonColor: { value: new THREE.Color(0xc5cdd1) },
        sunDir: { value: new THREE.Vector3(0.55, 0.34, -0.76).normalize() },
        sunColor: { value: new THREE.Color(0xfff1d6) },
        sunGlare: { value: 0.92 },
        cloudTint: { value: new THREE.Color(0xcfd6db) },
        time: { value: 0.0 },
        nightFactor: { value: 0.0 },
        sunElevation: { value: 0.5 },
        turbidity: { value: 2.2 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float sunGlare;
        uniform vec3 cloudTint;
        uniform float time;
        uniform float nightFactor;
        uniform float sunElevation;
        uniform float turbidity;
        varying vec3 vWorldPos;

        const float PI = 3.14159265359;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * vnoise(p);
            p = p * 2.05 + vec2(13.7, 7.3);
            a *= 0.5;
          }
          return v;
        }
        // Rayleigh phase: symmetric forward/back scattering (blue sky)
        float rayleighPhase(float mu) { return 3.0 / (16.0 * PI) * (1.0 + mu * mu); }
        // Henyey-Greenstein Mie phase: strong forward lobe (sun halo, silver linings)
        float miePhase(float mu, float g) {
          float g2 = g * g;
          return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-3), 1.5));
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          vec3 L = normalize(sunDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float mu = dot(dir, L);
          float sunUp = clamp(sunElevation, -0.25, 1.0);

          // --- Physically based single-scattering approximation ---
          // Relative Rayleigh coefficients (lambda^-4): blue scatters far more than red.
          vec3 betaR = vec3(0.058, 0.135, 0.331) * 10.0;
          float betaM = 0.21 * turbidity;
          // Optical depth along the view ray (air mass grows toward the horizon)
          float viewMass = 1.0 / (max(dir.y, 0.0) + 0.025 * exp(-max(dir.y, 0.0) * 12.0) + 0.08);
          viewMass = min(viewMass, 14.0);
          // Optical depth of sunlight reaching the scattering point (long at low sun -> reddening)
          float sunMass = 1.0 / (max(sunUp, 0.0) + 0.025 * exp(-max(sunUp, 0.0) * 12.0) + 0.06);
          sunMass = min(sunMass, 16.0);

          vec3 tau = (betaR * 0.045 + vec3(betaM * 0.03)) * viewMass;
          vec3 extinction = exp(-tau);
          vec3 sunTransmit = exp(-(betaR * 0.045 + vec3(betaM * 0.03)) * sunMass);

          float pR = rayleighPhase(mu);
          float pM = miePhase(mu, 0.78);
          vec3 scatterR = betaR * pR * (1.0 - extinction) / max(betaR + vec3(betaM), vec3(1e-3));
          vec3 scatterM = vec3(betaM * pM) * (1.0 - exp(-vec3(betaM * 0.03) * viewMass)) / max(betaR + vec3(betaM), vec3(1e-3));
          float daylight = smoothstep(-0.16, 0.12, sunUp);
          vec3 physical = (scatterR * 1.25 + scatterM * 2.2) * sunTransmit * sunColor * 3.2 * daylight;

          // Art-directed time-of-day palette (drives Day / Dusk / Night / Blood Moon / Boss Fog mood)
          vec3 palette = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
          palette = mix(palette, topColor, smoothstep(0.24, 0.86, h));

          // Blend: physical scattering shapes the gradient & sun-side warmth, palette keeps the mood
          vec3 col = mix(palette, palette * 0.42 + physical, 0.58 * (0.35 + 0.65 * daylight));
          // Night: deep ink-blue with faint moonlit scattering
          vec3 moonScatter = vec3(0.05, 0.08, 0.15) * (0.35 + 0.65 * pR * 4.0) * (1.0 - h * 0.5);
          col += moonScatter * nightFactor * (1.0 - daylight * 0.6);

          // Dusk / sunset: warm amber/rose horizon band strongest toward the sun
          float duskAmt = (1.0 - smoothstep(0.02, 0.34, abs(sunUp))) * smoothstep(-0.22, -0.02, sunUp);
          float horizonBand = pow(1.0 - h, 2.6);
          float sunSide = pow(max(mu, 0.0), 1.4);
          vec3 amber = vec3(1.0, 0.58, 0.26);
          vec3 rose = vec3(0.92, 0.42, 0.40);
          vec3 duskCol = mix(rose, amber, sunSide) * (0.55 + 0.65 * sunSide);
          // keep crimson blood-moon / ash palettes from turning plain orange
          float paletteRed = smoothstep(0.12, 0.45, horizonColor.r - horizonColor.b);
          col = mix(col, col * 0.45 + duskCol * 0.75, duskAmt * horizonBand * (1.0 - paletteRed * 0.6) * 0.8);

          // Day: luminous mist brightening at the horizon (aerial perspective anchor)
          float dayMist = pow(1.0 - h, 3.2) * daylight * (1.0 - nightFactor);
          col = mix(col, mix(horizonColor, vec3(0.86, 0.89, 0.90), 0.35), dayMist * 0.45);

          // --- Layered volumetric cloud deck (multi-octave FBM, two decks) ---
          if (dir.y > 0.012) {
            vec2 uv = dir.xz / (dir.y + 0.22);
            vec2 drift = vec2(time * 0.012, time * 0.005);
            float c1 = fbm(uv * 1.35 + drift);
            float c2 = fbm(uv * 3.30 - drift * 1.6 + vec2(4.1, 2.3));
            float c3 = fbm(uv * 7.10 + drift * 2.3 + vec2(9.7, 1.1));
            float dens = c1 * 0.62 + c2 * 0.27 + c3 * 0.11;
            float cloudMask = smoothstep(0.36, 0.74, dens) * smoothstep(0.012, 0.20, dir.y);
            // Upper thin deck
            float hi = fbm(uv * 0.85 - drift * 0.6 + vec2(21.0, 3.0));
            float highMask = smoothstep(0.52, 0.78, hi) * smoothstep(0.08, 0.35, dir.y) * 0.45;

            // Silver lining: forward-scattered Mie light through thin cloud edges near the sun
            float edge = smoothstep(0.34, 0.46, dens) * (1.0 - smoothstep(0.52, 0.74, dens));
            float forward = miePhase(mu, 0.72) * 0.9;
            float silver = edge * clamp(forward, 0.0, 2.4) * daylight;

            float sunDotC = max(mu, 0.0);
            vec3 cCol = mix(cloudTint * 0.72, cloudTint * 1.10 + sunColor * 0.22 * pow(sunDotC, 3.0), c2);
            // Cloud underside self-shadowing: thicker cores darker
            cCol *= 1.0 - smoothstep(0.62, 0.9, dens) * 0.28;
            cCol += sunColor * sunTransmit * silver * 0.55;
            // Dusk clouds catch warm light underneath
            cCol = mix(cCol, cCol * vec3(1.25, 0.86, 0.70) + amber * 0.12, duskAmt * 0.7 * (1.0 - paletteRed * 0.5));
            // Soft horizon aerial-perspective fade of the cloud deck
            float cloudFade = smoothstep(0.012, 0.22, dir.y);
            col = mix(col, cCol, cloudMask * (0.66 - nightFactor * 0.30) * cloudFade);
            col = mix(col, mix(cCol, cloudTint * 1.05, 0.4), highMask * (0.5 - nightFactor * 0.25) * cloudFade);
          }

          // Heavy atmospheric horizon haze band (seamlessly blends into aerial-perspective fog)
          float haze = pow(1.0 - h, 4.2);
          col = mix(col, horizonColor, haze * 0.80);

          // Low glaring sun halo & soft atmospheric bloom disc (Mie forward lobe + Rayleigh)
          float sunDot = max(mu, 0.0);
          float wideScatter = rayleighPhase(mu) * 0.9 * 0.30;
          float midHalo = miePhase(mu, 0.80) * 0.55;
          float glareCore = pow(sunDot, 220.0) * 1.45;
          col += sunColor * sunTransmit * (wideScatter + midHalo * 0.6 + glareCore) * sunGlare * smoothstep(-0.08, 0.08, dir.y);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMat));

    // Sun & Moon discs (subtle glare discs backing the GLSL atmospheric halo)
    this.sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff7e2, transparent: true, opacity: 0.72, fog: false });
    this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 12), this.sunDiscMat);
    this.sunDisc.position.set(170, 95, -185);
    this.scene.add(this.sunDisc);

    this.moonDiscMat = new THREE.MeshBasicMaterial({ color: 0xd0deef, fog: false });
    this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(9, 14, 10), this.moonDiscMat);
    this.moonDisc.position.set(-160, -100, 120);
    this.scene.add(this.moonDisc);

    // Subtle night starfield dome
    const starPositions = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 395;
      starPositions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r;
      starPositions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xe6f0ff, size: 2.0, transparent: true, opacity: 0, fog: false });
    this.scene.add(new THREE.Points(starGeo, this.starMat));

    // Cool slate-blue sky hemisphere + desaturated dark earth bounce -> cool blue-tinted shadows (#6d839e)
    this.hemiLight = new THREE.HemisphereLight(0xb8c7d8, 0x3b3c38, 0.88);
    this.scene.add(this.hemiLight);

    const sun = new THREE.DirectionalLight(0xf4ecda, 1.62);
    sun.position.set(88, 92, -96);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 290;
    const d = 68;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;

    // Kept for setTimeOfDay compatibility; sky shader renders realistic overcast cloud layers
    this.cloudTopMat = new THREE.MeshBasicMaterial({ color: 0xd0d7dc, transparent: true, opacity: 0.72, fog: true });
    this.cloudBaseMat = new THREE.MeshBasicMaterial({ color: 0x9aa6b2, transparent: true, opacity: 0.65, fog: true });
  }

  updateShadowFocus(px, pz) {
    if (!this.sunLight) return;
    // Snap shadow camera center to texel grid to prevent edge shimmer while keeping player-area shadows razor-sharp
    const texel = (68 * 2) / 2048;
    const sx = Math.round(px / texel) * texel;
    const sz = Math.round(pz / texel) * texel;
    const sy = getTerrainHeight(sx, sz);
    this.sunLight.target.position.set(sx, sy, sz);
    this.sunLight.position.set(
      sx + this._shadowDir.x * 135,
      sy + Math.max(42, this._shadowDir.y * 135),
      sz + this._shadowDir.z * 135
    );
    this.sunLight.target.updateMatrixWorld();
  }

  buildRollingEventFog() {
    // 24 ground-hugging drifting volumetric-style fog bank planes using procedural radial alpha CanvasTexture
    const bankGeo = new THREE.PlaneGeometry(46, 18);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.pbr.fogBank,
        color: 0xcfd6dc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(bankGeo, mat);
      const bx = -140 + (i % 6) * 56 + (Math.random() - 0.5) * 18;
      const bz = -85 + Math.floor(i / 6) * 56 + (Math.random() - 0.5) * 16;
      const by = getTerrainHeight(bx, bz) + 3.8 + (i % 3) * 2.2;
      mesh.position.set(bx, by, bz);
      mesh.rotation.y = (i * 0.72) % Math.PI;
      mesh.visible = false;
      this.scene.add(mesh);
      this.fogBanks.push({
        mesh,
        mat,
        baseY: by,
        speedX: 2.2 + (i % 4) * 0.85,
        speedZ: (i % 2 === 0 ? 1 : -1) * (0.45 + (i % 3) * 0.25),
        phase: i * 1.13,
      });
    }

    // 140 drifting ash / ember / spore particles during Blood Moon & World Boss events
    const count = 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 240;
      pos[i * 3 + 1] = 1.5 + Math.random() * 18;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.eventParticleMat = new THREE.PointsMaterial({
      color: 0xff8a3d,
      size: 0.42,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.eventParticles = new THREE.Points(pGeo, this.eventParticleMat);
    this.eventParticles.visible = false;
    this.scene.add(this.eventParticles);
  }

  setEventFog(active, mode = 'clear') {
    this.eventFogActive = !!active;
    this.eventFogMode = active ? (mode || 'boss') : 'clear';
  }

  syncPlots(plots = [], myPlotId = 'plot-1') {
    for (const pl of plots) {
      const isMine = pl.id === myPlotId;
      const isRival = !!pl.ownerKey && !isMine;
      const accent = isMine ? 0x38b6ff : (isRival ? 0xff4b3e : 0x8e9aa6);
      let entry = this.plotMeshes.get(pl.id);
      if (!entry) {
        const g = new THREE.Group();
        const y = getTerrainHeight(pl.x, pl.z);
        g.position.set(pl.x, y, pl.z);

        // Compound perimeter ring
        const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.34, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(new THREE.RingGeometry(pl.radius - 0.45, pl.radius, 36), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.08;

        // Vault Core / Stash Pedestal at plot center
        const pedMat = new THREE.MeshStandardMaterial({ color: 0x30363e, map: this.pbr.concrete.map, roughness: 0.6, metalness: 0.45 });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.4, 0.55, 8), pedMat);
        base.position.y = 0.28; base.castShadow = true; base.receiveShadow = true;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 1.15, 8), pedMat);
        pillar.position.y = 1.08; pillar.castShadow = true;
        const coreMat = new THREE.MeshStandardMaterial({
          color: accent, emissive: accent, emissiveIntensity: 1.5, roughness: 0.18, metalness: 0.5,
        });
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), coreMat);
        core.position.y = 2.15;
        const haloMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.65 });
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 8, 20), haloMat);
        halo.position.y = 2.15;

        // Subtle vertical beacon beam so players can spot Homefront compounds across the valley
        const beamMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.52, 22, 10, 1, true), beamMat);
        beam.position.y = 13;

        g.add(ring, base, pillar, core, halo, beam);
        this.scene.add(g);
        entry = { group: g, ringMat, coreMat, haloMat, beamMat, core, halo, plot: pl };
        this.plotMeshes.set(pl.id, entry);
      }
      entry.plot = pl;
      entry.ringMat.color.setHex(accent);
      entry.coreMat.color.setHex(accent);
      entry.coreMat.emissive.setHex(accent);
      entry.haloMat.color.setHex(accent);
      entry.beamMat.color.setHex(accent);
      entry.beamMat.opacity = pl.ownerKey ? 0.16 : 0.05;
    }
  }

  setTimeOfDay(t) {
    this.timeOfDay = ((t % 1) + 1) % 1;
    // Grounded WesternFront atmospheric keyframes: overcast winter-dusk daylight, cold dawn, moody amber dusk, moonlit night
    const stops = [
      { t: 0.00, top: 0x26354a, mid: 0x6b7078, hor: 0xbda189, fog: 0xa69484, fogD: 0.0094, sunC: 0xebd0b0, sunI: 1.08, hemiSky: 0x99a8ba, hemiGnd: 0x36342f, hemiI: 0.64, clTop: 0xc2b6aa, clBase: 0x7e7978, night: 0.28 },
      { t: 0.24, top: 0x4b6078, mid: 0x899eb2, hor: 0xc5cdd1, fog: 0xbac3c8, fogD: 0.0086, sunC: 0xf4ecda, sunI: 1.62, hemiSky: 0xb8c7d8, hemiGnd: 0x3b3c38, hemiI: 0.88, clTop: 0xd0d7dc, clBase: 0x9aa6b2, night: 0.00 },
      { t: 0.50, top: 0x2c3b52, mid: 0x7c6862, hor: 0xc99c7c, fog: 0xaa8b78, fogD: 0.0096, sunC: 0xf0b280, sunI: 1.18, hemiSky: 0xb8a39a, hemiGnd: 0x35312c, hemiI: 0.64, clTop: 0xc8a995, clBase: 0x7a6864, night: 0.32 },
      { t: 0.62, top: 0x101929, mid: 0x283347, hor: 0x4b4c57, fog: 0x272e3b, fogD: 0.0112, sunC: 0x8ca6cc, sunI: 0.44, hemiSky: 0x4f6482, hemiGnd: 0x1a1c20, hemiI: 0.36, clTop: 0x525e73, clBase: 0x2e3647, night: 0.78 },
      { t: 0.80, top: 0x050a14, mid: 0x0c1424, hor: 0x151e2e, fog: 0x0d131f, fogD: 0.0145, sunC: 0x89a8d8, sunI: 0.20, hemiSky: 0x263a58, hemiGnd: 0x0a0c10, hemiI: 0.15, clTop: 0x242f42, clBase: 0x141b28, night: 1.00 },
      { t: 1.00, top: 0x26354a, mid: 0x6b7078, hor: 0xbda189, fog: 0xa69484, fogD: 0.0094, sunC: 0xebd0b0, sunI: 1.08, hemiSky: 0x99a8ba, hemiGnd: 0x36342f, hemiI: 0.64, clTop: 0xc2b6aa, clBase: 0x7e7978, night: 0.28 },
    ];
    let a = stops[0], b = stops[1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (this.timeOfDay >= stops[i].t && this.timeOfDay <= stops[i + 1].t) {
        a = stops[i]; b = stops[i + 1]; break;
      }
    }
    const u = b.t > a.t ? (this.timeOfDay - a.t) / (b.t - a.t) : 0;
    const lerpC = (c1, c2) => new THREE.Color(c1).lerp(new THREE.Color(c2), u);

    this.skyMat.uniforms.topColor.value.copy(lerpC(a.top, b.top));
    this.skyMat.uniforms.midColor.value.copy(lerpC(a.mid, b.mid));
    this.skyMat.uniforms.horizonColor.value.copy(lerpC(a.hor, b.hor));
    const fogCol = lerpC(a.fog, b.fog);
    const baseFogD = a.fogD + (b.fogD - a.fogD) * u;
    if (this.eventFogLevel > 0.01 && !this.bloodMoonActive) {
      const isBoss = this.eventFogMode === 'boss';
      const evCol = new THREE.Color(isBoss ? 0x3b3630 : 0x56161a);
      fogCol.lerp(evCol, this.eventFogLevel * 0.85);
      this.scene.fog.density = baseFogD + ((isBoss ? 0.022 : 0.018) - baseFogD) * this.eventFogLevel;
      this.skyMat.uniforms.horizonColor.value.lerp(evCol, this.eventFogLevel * 0.85);
      this.skyMat.uniforms.midColor.value.lerp(new THREE.Color(0x282523), this.eventFogLevel * 0.72);
      this.skyMat.uniforms.topColor.value.lerp(new THREE.Color(0x161414), this.eventFogLevel * 0.65);
      this.skyMat.uniforms.turbidity.value = 2.2 + this.eventFogLevel * 4.5;
    } else {
      this.scene.fog.density = baseFogD;
    }
    this.scene.background.copy(fogCol);
    this.scene.fog.color.copy(fogCol);

    const sunCol = lerpC(a.sunC, b.sunC);
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = a.sunI + (b.sunI - a.sunI) * u;
    this.hemiLight.color.copy(lerpC(a.hemiSky, b.hemiSky));
    this.hemiLight.groundColor.copy(lerpC(a.hemiGnd, b.hemiGnd));
    this.hemiLight.intensity = a.hemiI + (b.hemiI - a.hemiI) * u;

    const clTop = lerpC(a.clTop, b.clTop);
    this.cloudTopMat.color.copy(clTop);
    this.cloudBaseMat.color.copy(lerpC(a.clBase, b.clBase));
    this.nightFactor = a.night + (b.night - a.night) * u;
    if (this.starMat) this.starMat.opacity = Math.max(0, (this.nightFactor - 0.35) * 1.45);

    // Lower dramatic winter-frontier sun arc for long shadows & glaring horizon sun halo
    const ang = this.timeOfDay * Math.PI * 2;
    const sy = Math.sin(ang) * 135;
    const sx = Math.cos(ang) * 215;
    const sz = -175;
    this.sunDisc.position.set(sx, sy, sz);
    this.sunDisc.visible = sy > -14;
    this.moonDisc.position.set(-sx, -sy, -sz);
    this.moonDisc.visible = -sy > -14;

    if (sy > 10) {
      this._shadowDir.set(sx, Math.max(48, sy * 0.92), sz).normalize();
    } else {
      this._shadowDir.set(-sx, Math.max(55, -sy * 0.92), -sz).normalize();
    }
    this.sunLight.position.copy(this._shadowDir).multiplyScalar(135);

    this.skyMat.uniforms.sunDir.value.set(sx, Math.max(-18, sy), sz).normalize();
    this.skyMat.uniforms.sunColor.value.copy(sunCol);
    this.skyMat.uniforms.sunGlare.value = sy > 0 ? Math.min(1.05, 0.35 + (1 - this.nightFactor) * 0.7) : 0.14;
    this.skyMat.uniforms.cloudTint.value.copy(clTop);
    this.skyMat.uniforms.nightFactor.value = this.nightFactor;
    // Live sun elevation drives Rayleigh/Mie optical depth (low sun -> reddened horizon)
    this.skyMat.uniforms.sunElevation.value = this.skyMat.uniforms.sunDir.value.y;
    this.skyMat.uniforms.turbidity.value = 2.2;

    if (this.bloodMoonActive) {
      this.nightFactor = Math.max(this.nightFactor, 0.88);
      this.skyMat.uniforms.topColor.value.setHex(0x1f0508);
      this.skyMat.uniforms.midColor.value.setHex(0x6e1519);
      this.skyMat.uniforms.horizonColor.value.setHex(0xc43d22);
      this.skyMat.uniforms.sunDir.value.set(160, 115, -45).normalize();
      this.skyMat.uniforms.sunColor.value.setHex(0xff4228);
      this.skyMat.uniforms.sunGlare.value = 0.82;
      this.skyMat.uniforms.cloudTint.value.setHex(0x7a2420);
      this.skyMat.uniforms.nightFactor.value = 0.88;
      this.skyMat.uniforms.sunElevation.value = 0.42;
      this.skyMat.uniforms.turbidity.value = 3.4;
      this.scene.background.setHex(0x3a0c10);
      this.scene.fog.color.setHex(0x521518);
      this.scene.fog.density = 0.0105;
      this.sunLight.color.setHex(0xff5238);
      this.sunLight.intensity = 1.15;
      this.hemiLight.color.setHex(0xb83024);
      this.hemiLight.groundColor.setHex(0x2a1210);
      this.hemiLight.intensity = 0.65;
      this.sunDisc.visible = false;
      this.moonDisc.visible = true;
      this.moonDisc.position.set(160, 115, -45);
      if (this.moonDiscMat) this.moonDiscMat.color.setHex(0xff3420);
      if (this.starMat) this.starMat.opacity = 0.72;
    } else if (this.moonDiscMat) {
      this.moonDiscMat.color.setHex(0xd0deef);
    }
  }

  setBloodMoon(active) {
    const next = !!active;
    if (this.bloodMoonActive === next) return;
    this.bloodMoonActive = next;
    this.setTimeOfDay(this.timeOfDay);
  }

  getTimeLabel() {
    if (this.bloodMoonActive) return 'BLOOD MOON';
    const t = this.timeOfDay;
    if (t < 0.09) return 'DAWN';
    if (t < 0.42) return 'DAY';
    if (t < 0.57) return 'DUSK';
    if (t < 0.68) return 'TWILIGHT';
    return 'NIGHT';
  }

  buildTerrain() {
    const segX = 180, segZ = 128;
    const geo = new THREE.PlaneGeometry(360, 250, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const wetAttr = new Float32Array(pos.count);
    // Muted, grounded winter/autumn frontier palette (replaces bright lime-green meadow)
    const cOlive = new THREE.Color(0x4b513b);
    const cDryGrass = new THREE.Color(0x666147);
    const cFrostAsh = new THREE.Color(0x8b908c);
    const cWheatSoil = new THREE.Color(0x6e6246);
    const cRoadDirt = new THREE.Color(0x5a4e3f);
    const cRoadRut = new THREE.Color(0x362e26);
    const cMud = new THREE.Color(0x3e372e);
    const cTrench = new THREE.Color(0x2e2720);
    const tmp = new THREE.Color();

    // Extra rutted farm/POI spur road segments connecting Homefront plots, farmhouse & gas station
    const spurRoadDist = (x, z) => Math.min(
      distToSeg(x, z, -110, 6, -42, 16),
      distToSeg(x, z, -42, 16, 12, 24),
      distToSeg(x, z, -18, -8, -18, -46)
    );

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let y = getTerrainHeight(x, z);

      // Multi-frequency organic patch noise
      const n1 = Math.sin(x * 0.055 + 0.4) * Math.cos(z * 0.062 - 0.3) * 0.5 + 0.5;
      const n2 = Math.sin(x * 0.14 - z * 0.11) * 0.5 + 0.5;
      tmp.copy(cOlive).lerp(cDryGrass, n1 * 0.72 + n2 * 0.28);

      // Patchy frost/ash dusting on higher ridges & exposed slopes
      const frostPatch = Math.max(0, (y - 1.1) * 0.24) * (0.45 + 0.55 * Math.sin(x * 0.09 + z * 0.08));
      if (frostPatch > 0.06) {
        tmp.lerp(cFrostAsh, Math.min(0.48, frostPatch));
      }

      // Dormant autumn ochre soil under wheatfield (B)
      if (x > -92 && x < -26 && z > -55 && z < -2) {
        tmp.lerp(cWheatSoil, 0.55);
      }
      // Churning mud in no-man's-land around center-east
      if (x > 16 && x < 50 && Math.abs(z) < 40) {
        tmp.lerp(cMud, 0.62);
      }

      // Distinct rutted dirt/mud roads with double tire-track grooves
      const rd = Math.min(distToRoad(x, z), spurRoadDist(x, z));
      if (rd < 5.0) {
        const roadMask = Math.max(0, 1 - rd / 5.0);
        // Double wheel-rut depressions centered around rd = 1.15m & raised muddy crown at rd = 0
        const rutBand = Math.exp(-Math.pow((rd - 1.25) / 0.55, 2));
        y -= rutBand * 0.13 * roadMask;
        tmp.lerp(cRoadDirt, roadMask * 0.85);
        tmp.lerp(cRoadRut, rutBand * 0.75 * roadMask);
      }

      // Trench mud & churned earth
      const td = distToTrench(x, z);
      if (td < 2.8) {
        tmp.lerp(cTrench, Math.max(0, 1 - td / 2.8) * 0.92);
      }

      pos.setY(i, y);
      // Only genuine concave depressions hold water off the road; flat terrain stays dry.
      const baseH = getTerrainHeight(x, z);
      const surrounding = (
        getTerrainHeight(x - 6, z) + getTerrainHeight(x + 6, z) +
        getTerrainHeight(x, z - 6) + getTerrainHeight(x, z + 6)
      ) * 0.25;
      const depression = surrounding - baseH;
      wetAttr[i] = td < 2.8 ? 0 : Math.min(1, Math.max(0, (depression - 0.025) / 0.12));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aWet', new THREE.BufferAttribute(wetAttr, 1));
    geo.computeVertexNormals();

    // Fine road-distance mask: the 2 m terrain grid is too coarse to resolve narrow wheel ruts.
    const roadMaskW = 1536, roadMaskH = 1024;
    const roadMaskData = new Uint8Array(roadMaskW * roadMaskH * 4);
    for (let i = 0; i < roadMaskW * roadMaskH; i++) { roadMaskData[i * 4] = 255; roadMaskData[i * 4 + 3] = 255; }
    const roadSegments = [];
    for (let i = 0; i < ROAD_PTS.length - 1; i++) roadSegments.push([...ROAD_PTS[i], ...ROAD_PTS[i + 1]]);
    roadSegments.push([-110, 6, -42, 16], [-42, 16, 12, 24], [-18, -8, -18, -46]);
    for (const [ax, az, bx, bz] of roadSegments) {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - 4 + 180) / 360 * roadMaskW));
      const i1 = Math.min(roadMaskW - 1, Math.ceil((Math.max(ax, bx) + 4 + 180) / 360 * roadMaskW));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - 4 + 125) / 250 * roadMaskH));
      const j1 = Math.min(roadMaskH - 1, Math.ceil((Math.max(az, bz) + 4 + 125) / 250 * roadMaskH));
      for (let j = j0; j <= j1; j++) {
        const z = (j + 0.5) / roadMaskH * 250 - 125;
        for (let i = i0; i <= i1; i++) {
          const x = (i + 0.5) / roadMaskW * 360 - 180;
          const d = distToSeg(x, z, ax, az, bx, bz);
          if (d >= 4) continue;
          const k = (j * roadMaskW + i) * 4;
          roadMaskData[k] = Math.min(roadMaskData[k], Math.round(d / 4 * 255));
        }
      }
    }
    const roadMaskTex = new THREE.DataTexture(roadMaskData, roadMaskW, roadMaskH, THREE.RGBAFormat, THREE.UnsignedByteType);
    roadMaskTex.magFilter = THREE.LinearFilter;
    roadMaskTex.minFilter = THREE.LinearFilter;
    roadMaskTex.generateMipmaps = false;
    roadMaskTex.needsUpdate = true;
    this.terrainRoadMask = roadMaskTex;

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.pbr.terrain.map,
      normalMap: this.pbr.terrain.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.pbr.terrain.roughnessMap,
      roughness: 0.95,
      metalness: 0.02,
    });

    // World-space GLSL detail splatting: breaks up tiling with micro-grit, slope mud, frost dusting & damp rut sheen
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRoadMask = { value: roadMaskTex };
      shader.uniforms.uPuddleTime = this.skyMat.uniforms.time;
      shader.uniforms.uPuddleSky = this.skyMat.uniforms.horizonColor;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosT;\nvarying vec3 vWorldNormT;\nattribute float aWet;\nvarying float vWetT;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWetT = aWet;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvWorldPosT = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldNormT = normalize(mat3(modelMatrix) * objectNormal);'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWorldPosT;
          varying vec3 vWorldNormT;
          varying float vWetT;
          uniform sampler2D uRoadMask;
          uniform float uPuddleTime;
          uniform vec3 uPuddleSky;
          float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float tNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x), u.y);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float macro = tNoise(vWorldPosT.xz * 0.085);
          float micro = tNoise(vWorldPosT.xz * 1.45);
          float slope = clamp(1.0 - vWorldNormT.y, 0.0, 1.0);
          // Exposed dark mud/rock on steep embankments
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.18, 0.15), smoothstep(0.10, 0.34, slope) * 0.72);
          // Subtle frost/ash micro-speckle on high ground
          float frost = smoothstep(0.62, 0.88, macro) * smoothstep(0.5, 2.5, vWorldPosT.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.61, 0.60), frost * 0.24);
          // Tactile micro-grain contrast
          diffuseColor.rgb *= (0.86 + micro * 0.26);
          // Height-driven puddles: only carved wheel ruts and genuine terrain depressions.
          vec2 roadUv = (vWorldPosT.xz + vec2(180.0, 125.0)) / vec2(360.0, 250.0);
          float roadDist = texture2D(uRoadMask, roadUv).r * 4.0;
          float rutOffset = (roadDist - 1.25) / 0.55;
          float carvedRut = clamp(exp(-rutOffset * rutOffset) * clamp(1.0 - roadDist / 5.0, 0.0, 1.0) / 0.75, 0.0, 1.0);
          float pooling = max(carvedRut, vWetT * 0.75) * (1.0 - smoothstep(0.08, 0.20, slope));
          float puddleN = tNoise(vWorldPosT.xz * 0.23 + vec2(2.3, 5.1)) * 0.78
                        + tNoise(vWorldPosT.xz * 0.62 + 7.0) * 0.22;
          float gritN = tNoise(vWorldPosT.xz * 1.6 + 3.0);
          float dryGritStrip = smoothstep(0.66, 0.78, tNoise(vWorldPosT.xz * 0.85 + vec2(11.0, 4.0)));
          float wetField = pooling * (0.40 + 0.78 * puddleN) - dryGritStrip * 0.38;
          float puddleMask = smoothstep(0.51, 0.70, wetField) * smoothstep(0.30, 0.42, pooling);
          float dampRim = smoothstep(0.38, 0.55, wetField) * smoothstep(0.22, 0.32, pooling);
          diffuseColor.rgb *= 1.0 - 0.34 * dampRim - 0.18 * puddleMask;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Dry soil and coarse grit strips stay matte; only standing puddles are glossy.
          float dryRough = mix(0.86, 0.94, clamp(roughnessFactor * 0.5 + micro * 0.5, 0.0, 1.0));
          float dampRough = mix(dryRough, 0.62, dampRim * (1.0 - dryGritStrip));
          roughnessFactor = mix(dampRough, mix(0.06, 0.14, gritN), puddleMask);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (puddleMask > 0.0) {
            vec3 waterWorld = normalize(vec3(
              sin(vWorldPosT.x * 1.7 + uPuddleTime * 1.1) * 0.006,
              1.0,
              cos(vWorldPosT.z * 1.9 - uPuddleTime * 0.9) * 0.006));
            vec3 waterNormal = normalize((viewMatrix * vec4(waterWorld, 0.0)).xyz);
            normal = normalize(mix(normal, waterNormal, puddleMask * 0.96));
          }`
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          if (puddleMask > 0.0) {
            vec3 puddleView = normalize(cameraPosition - vWorldPosT);
            float puddleFresnel = 0.04 + 0.46 * pow(1.0 - clamp(puddleView.y, 0.0, 1.0), 4.0);
            float puddleCloud = tNoise(vec2(vWorldPosT.x * 0.12 + vWorldPosT.z * 0.08, vWorldPosT.z * 0.18) + uPuddleTime * 0.01);
            vec3 reflectedSky = pow(max(uPuddleSky, vec3(0.0)), vec3(2.2)) * mix(vec3(0.55, 0.68, 0.82), vec3(0.9), puddleCloud);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, reflectedSky, puddleMask * puddleFresnel);
          }`
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.terrainMesh = mesh;
  }

  buildTrenches() {
    // Line every zigzag trench segment with timber plank walls, vertical posts, duckboards, and sandbag parapets
    const plankMat = new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4d3523, roughness: 0.92 });
    const bagMat = new THREE.MeshStandardMaterial({ map: this.sandbagTex, roughness: 0.95 });

    for (const seg of TRENCH_SEGMENTS) {
      const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const steps = Math.max(2, Math.floor(len / 2.6));

      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const cx = seg.ax + dx * t;
        const cz = seg.az + dz * t;
        const cy = getTerrainHeight(cx, cz);

        const grp = new THREE.Group();
        grp.position.set(cx, cy, cz);
        grp.rotation.y = yaw;

        // Duckboard floor planks
        const floor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 2.55), plankMat);
        floor.position.y = 0.05;
        floor.receiveShadow = true;
        grp.add(floor);

        // Left & right wood-lined revetment walls
        for (const side of [-1, 1]) {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 2.6), plankMat);
          wall.position.set(side * 1.05, 0.78, 0);
          wall.castShadow = true;
          wall.receiveShadow = true;
          grp.add(wall);

          const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.85, 0.18), postMat);
          post.position.set(side * 0.96, 0.88, -1.1);
          post.castShadow = true;
          grp.add(post);

          // Sandbag parapet along the eastern (enemy-facing) lip
          if (side === 1 && i % 2 === 0) {
            for (let b = 0; b < 3; b++) {
              const bag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.95), bagMat);
              bag.position.set(1.45, 1.55 + (b === 2 ? 0.24 : 0), (b - 1) * 0.8);
              bag.castShadow = true;
              bag.receiveShadow = true;
              grp.add(bag);
            }
          }
        }
        this.scene.add(grp);
      }
    }
  }

  buildWheatAndPoppies() {
    // Instanced patches of dry yellowed grass, roadside reeds & dormant wheat with GLSL vertex wind sway
    const uTime = { value: 0 };
    this.windUniforms.push(uTime);

    // Traveling world-space wind: gust waves roll across the field along one wind vector.
    // Roots stay pinned, tips bend most, heavier stems lag behind the gust.
    this.windDir = new THREE.Vector2(0.86, 0.51).normalize();
    const uWindDir = { value: this.windDir };
    const makeSwayMat = (colorHex, roughness = 0.92, stiffness = 0.0) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uTime;
        shader.uniforms.uWindDir = uWindDir;
        shader.uniforms.uStiffness = { value: stiffness };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec2 uWindDir;\nuniform float uStiffness;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec4 instW = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            #ifdef USE_INSTANCING
              vec2 wWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
            #else
              vec2 wWorld = instW.xz;
            #endif
            // Root at y = -0.45 (vUv.y == 0 equivalent): pin roots, weight bend to flexible tips
            float hgt = clamp((position.y + 0.45) / 1.0, 0.0, 1.0);
            float bend = hgt * hgt;
            // Traveling gust wave sampled at worldPos.xz - windDir * t, delayed for heavier stems
            float lag = uStiffness * 1.6 + (1.0 - hgt) * 0.25;
            float phase = dot(wWorld - uWindDir * (uTime * 3.4 - lag), uWindDir);
            float gust = sin(phase * 0.21) * 0.5 + 0.5;
            float gust2 = sin(phase * 0.53 + wWorld.x * 0.07 - wWorld.y * 0.05) * 0.5 + 0.5;
            float flutter = sin(uTime * 6.3 + wWorld.x * 1.7 + wWorld.y * 1.3) * 0.035 * hgt;
            float sway = (0.05 + gust * gust * 0.30 + gust2 * 0.08) * (1.0 - uStiffness * 0.35) + flutter;
            // Bend along the wind vector (instance rotation ignored for direction consistency)
            transformed.x += uWindDir.x * sway * bend;
            transformed.z += uWindDir.y * sway * bend;
            transformed.y -= sway * bend * 0.18;`
          );
      };
      return mat;
    };

    // Organic 4-blade tapered reed/grass cluster geometry (slender pointed stalks, never boxy cards)
    const tuftGeo = new THREE.BufferGeometry();
    const verts = [];
    const norms = [];
    const blades = [
      { ang: 0.0, leanX: 0.06, leanZ: 0.02, h: 1.05, w: 0.065, ox: -0.06, oz: 0.03 },
      { ang: 0.85, leanX: -0.05, leanZ: 0.07, h: 0.92, w: 0.058, ox: 0.05, oz: -0.04 },
      { ang: 1.75, leanX: 0.04, leanZ: -0.06, h: 0.86, w: 0.055, ox: -0.03, oz: -0.05 },
      { ang: 2.55, leanX: -0.07, leanZ: -0.03, h: 0.98, w: 0.060, ox: 0.06, oz: 0.05 },
    ];
    for (const b of blades) {
      const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
      const wx = ca * b.w, wz = sa * b.w;
      const nx = -sa, nz = ca;
      // Slender tapered triangle blade from y = -0.45 (ground) to y = -0.45 + b.h (pointed tip)
      verts.push(
        b.ox - wx, -0.45, b.oz - wz,
        b.ox + wx, -0.45, b.oz + wz,
        b.ox + b.leanX, -0.45 + b.h, b.oz + b.leanZ
      );
      norms.push(nx, 0.25, nz, nx, 0.25, nz, nx, 0.45, nz);
    }
    tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));

    const wheatMat = makeSwayMat(0x9a8955, 0.92, 0.45); // heavier wheat stems lag the gust
    const reedMat = makeSwayMat(0x6d6847);

    const wheatSpots = [];
    for (let i = 0; i < 420; i++) {
      const wx = -90 + ((i * 37.3) % 62);
      const wz = -52 + ((i * 23.7) % 48);
      if (distToRoad(wx, wz) < 4.5 || distToTrench(wx, wz) < 2.8) continue;
      wheatSpots.push([wx, wz, 0.85 + (i % 5) * 0.14, (i * 1.13) % Math.PI]);
    }
    const wheatInst = new THREE.InstancedMesh(tuftGeo, wheatMat, wheatSpots.length);
    const dummy = new THREE.Object3D();
    wheatSpots.forEach(([wx, wz, sc, ry], i) => {
      dummy.position.set(wx, getTerrainHeight(wx, wz) + 0.42 * sc, wz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sc * 1.1, sc, sc * 1.1);
      dummy.updateMatrix();
      wheatInst.setMatrixAt(i, dummy.matrix);
    });
    wheatInst.instanceMatrix.needsUpdate = true;
    this.scene.add(wheatInst);

    // Dry yellowed grass & reeds scattered along roadsides, ditches, hills, and Homefront perimeter
    const reedSpots = [];
    for (let i = 0; i < 680; i++) {
      const rx = -148 + ((i * 73.13) % 296);
      const rz = -96 + ((i * 41.79) % 192);
      const rd = distToRoad(rx, rz);
      if (rd < 3.4 || distToTrench(rx, rz) < 2.4) continue;
      // Bias clusters near roadsides and open meadows
      if (rd > 12 && (i % 3 !== 0)) continue;
      const sc = 0.65 + (i % 6) * 0.16;
      reedSpots.push([rx, rz, sc, (i * 0.91) % Math.PI]);
    }
    const reedInst = new THREE.InstancedMesh(tuftGeo, reedMat, reedSpots.length);
    reedSpots.forEach(([rx, rz, sc, ry], i) => {
      dummy.position.set(rx, getTerrainHeight(rx, rz) + 0.36 * sc, rz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sc * 1.25, sc * 0.95, sc * 1.25);
      dummy.updateMatrix();
      reedInst.setMatrixAt(i, dummy.matrix);
    });
    reedInst.instanceMatrix.needsUpdate = true;
    this.scene.add(reedInst);
  }

  buildRearDepot() {
    // Sector A: Fortified Camp & Supply Warehouse at (-120, 0)
    const y = getTerrainHeight(-124, -10);
    const grp = new THREE.Group();
    grp.position.set(-124, y, -10);

    const woodMat = new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x4b5548, roughness: 0.8 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x9b7444, roughness: 0.85 });

    // Supply warehouse
    const barn = new THREE.Mesh(new THREE.BoxGeometry(12, 5.2, 8.5), woodMat);
    barn.position.y = 2.6;
    barn.castShadow = true; barn.receiveShadow = true;
    grp.add(barn);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(8.5, 3.2, 4), roofMat);
    roof.position.y = 6.8;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    grp.add(roof);

    // Watchtower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.4, 8.5, 3.4), woodMat);
    tower.position.set(11, 4.25, -4);
    tower.castShadow = true;
    grp.add(tower);

    // Supply Crate Dispenser Stack (interact with E to load crates)
    const stackPos = new THREE.Vector3(-114, getTerrainHeight(-114, 2), 2);
    this.depotCratePos = stackPos;
    const stackGrp = new THREE.Group();
    stackGrp.position.copy(stackPos);
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), crateMat);
      c.position.set((i % 2) * 1.25 - 0.6, 0.4 + Math.floor(i / 2) * 0.82, 0);
      c.castShadow = true;
      stackGrp.add(c);
    }
    this.scene.add(stackGrp);

    // Vehicle Fabrication Pad (interact [E] to fabricate Scout Bike, Armored Car, Heavy Tank, Strike Aircraft)
    const padPos = new THREE.Vector3(-106, getTerrainHeight(-106, -12), -12);
    this.fabPadPos = padPos;
    const padMat = new THREE.MeshStandardMaterial({ color: 0x5c605c, roughness: 0.9 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd9a126, roughness: 0.7 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.2, 6.5), padMat);
    pad.position.copy(padPos).setY(padPos.y + 0.1);
    pad.receiveShadow = true;
    this.scene.add(pad);
    const padBorder = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.14, 0.35), stripeMat);
    padBorder.position.set(padPos.x, padPos.y + 0.16, padPos.z + 3.2);
    this.scene.add(padBorder);

    // Homefront Stash Crate (interact [E] to bank Field Pack loot safely!)
    const stashPos = new THREE.Vector3(-113, getTerrainHeight(-113, -3), -3);
    this.stashPos = stashPos;
    const stashGrp = new THREE.Group();
    stashGrp.position.copy(stashPos);
    const stashBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.85, 0.95),
      new THREE.MeshStandardMaterial({ color: 0x3b4d37, map: this.pbr.rustedSteel.map, roughness: 0.65, metalness: 0.35 })
    );
    stashBody.position.y = 0.425;
    stashBody.castShadow = true; stashBody.receiveShadow = true;
    const stashTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.60, 0.12, 0.99),
      new THREE.MeshStandardMaterial({ color: 0xd9a126, roughness: 0.45, metalness: 0.5 })
    );
    stashTrim.position.y = 0.78;
    const stashSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.48),
      new THREE.MeshBasicMaterial({ map: this._makeSignTexture('HOMEFRONT STASH', '[E] BANK FIELD PACK', '#1e2b20', '#f3c65f'), side: THREE.DoubleSide })
    );
    stashSign.position.set(0, 1.42, 0);
    stashSign.rotation.y = Math.PI / 2;
    stashGrp.add(stashBody, stashTrim, stashSign);
    this.scene.add(stashGrp);

    // Settlement Radio Beacon (interact [E] or press [V] to trigger live Homefront Siege Wave)
    const beaconPos = new THREE.Vector3(-118, getTerrainHeight(-118, -2), -2);
    this.beaconPos = beaconPos;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.8, 6), new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.6 }));
    mast.position.set(beaconPos.x, beaconPos.y + 2.4, beaconPos.z);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff7b2e }));
    lamp.position.set(beaconPos.x, beaconPos.y + 4.9, beaconPos.z);
    this.scene.add(mast, lamp);

    this.scene.add(grp);
    this.colliders.push({ x: -124, z: -10, r: 7.2 }, { x: -113, z: -14, r: 2.5 });
  }

  _addShatterableWindow(parent, x, y, z, w = 1.25, h = 1.35, rotY = 0) {
    const winGrp = new THREE.Group();
    winGrp.position.set(x, y, z);
    winGrp.rotation.y = rotY;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b3026, map: this.pbr.wood.map, roughness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xaec2cf,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
    });
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xd4e5f0,
      roughness: 0.15,
      metalness: 0.3,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });

    // Outer frame + muntin cross bars
    const t = 0.08;
    const topF = new THREE.Mesh(new THREE.BoxGeometry(w + t * 2, t, 0.14), frameMat);
    topF.position.y = h * 0.5;
    const botF = new THREE.Mesh(new THREE.BoxGeometry(w + t * 2, t * 1.2, 0.18), frameMat);
    botF.position.y = -h * 0.5;
    const leftF = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.14), frameMat);
    leftF.position.x = -w * 0.5;
    const rightF = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.14), frameMat);
    rightF.position.x = w * 0.5;
    const muntV = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.08), frameMat);
    const muntH = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, 0.08), frameMat);
    winGrp.add(topF, botF, leftF, rightF, muntV, muntH);

    // Intact glass pane
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), glassMat);
    winGrp.add(pane);

    // Jagged broken-glass frame remnants (revealed when shot!)
    const brokenGrp = new THREE.Group();
    const shardShapes = [
      [-w * 0.44, h * 0.42, 0.24, 0.22, 0.35],
      [w * 0.42, h * 0.38, 0.22, 0.26, -0.4],
      [-w * 0.40, -h * 0.42, 0.28, 0.20, -0.25],
      [w * 0.44, -h * 0.40, 0.22, 0.24, 0.5],
      [-w * 0.12, -h * 0.45, 0.18, 0.16, 0.15],
    ];
    for (const [sx, sy, sw, sh, rz] of shardShapes) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(sw * 0.55, sh, 3), shardMat);
      s.position.set(sx, sy, 0.01);
      s.rotation.z = rz;
      brokenGrp.add(s);
    }
    brokenGrp.visible = false;
    winGrp.add(brokenGrp);

    parent.add(winGrp);
    this.shatterableWindows.push({
      group: winGrp,
      pane,
      brokenGrp,
      w,
      h,
      intact: true,
    });
    return winGrp;
  }

  shatterWindow(win) {
    if (!win || !win.intact) return null;
    win.intact = false;
    if (win.pane) win.pane.visible = false;
    if (win.brokenGrp) win.brokenGrp.visible = true;
    const wp = new THREE.Vector3();
    win.group.getWorldPosition(wp);
    return wp;
  }

  buildStoneHouse(id, x, z, w, h, d, rotY = 0, hasSteeple = false) {
    const y = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;

    const plasterMat = new THREE.MeshStandardMaterial({
      color: 0xc2bcb0,
      map: this.pbr.plaster.map,
      bumpMap: this.pbr.plaster.bumpMap,
      bumpScale: 0.05,
      roughness: 0.92,
    });
    const stoneBaseMat = new THREE.MeshStandardMaterial({
      color: 0x7b7870,
      map: this.pbr.stone.map,
      bumpMap: this.pbr.stone.bumpMap,
      bumpScale: 0.06,
      roughness: 0.94,
    });
    const slateMat = new THREE.MeshStandardMaterial({
      color: 0x454d57,
      map: this.pbr.slateRoof.map,
      bumpMap: this.pbr.slateRoof.bumpMap,
      bumpScale: 0.05,
      roughness: 0.86,
    });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x47382b, map: this.pbr.wood.map, roughness: 0.9 });
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0x4a5d66, map: this.pbr.wood.map, roughness: 0.84 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.96 });

    // Stone foundation plinth + rough European plaster upper walls
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 1.15, d + 0.18), stoneBaseMat);
    plinth.position.y = 0.58;
    plinth.castShadow = true; plinth.receiveShadow = true;
    grp.add(plinth);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
    body.position.y = h * 0.5;
    body.castShadow = true; body.receiveShadow = true;
    grp.add(body);

    // Corner timber beams
    for (const [cx, cz] of [[-w * 0.5, -d * 0.5], [w * 0.5, -d * 0.5], [-w * 0.5, d * 0.5], [w * 0.5, d * 0.5]]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, h, 0.24), timberMat);
      beam.position.set(cx, h * 0.5, cz);
      grp.add(beam);
    }

    // Recessed wooden door
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.55, 0.18), timberMat);
    doorFrame.position.set(0, 1.28, d * 0.5 + 0.03);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.38, 0.20), darkMat);
    door.position.set(0, 1.20, d * 0.5 + 0.05);
    grp.add(doorFrame, door);

    // Multi-paned shootable windows + painted wooden shutters on front & back
    for (const wx of [-w * 0.28, w * 0.28]) {
      const wy = h * 0.60;
      this._addShatterableWindow(grp, wx, wy, d * 0.5 + 0.05, 1.15, 1.25, 0);
      for (const side of [-1, 1]) {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.28, 0.07), shutterMat);
        shutter.position.set(wx + side * 0.80, wy, d * 0.5 + 0.07);
        shutter.rotation.y = side * -0.15;
        shutter.castShadow = true;
        grp.add(shutter);
      }
    }

    // Stacked firewood pile under side eaves
    const logMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, map: this.pbr.bark.map, roughness: 0.94 });
    const stackX = w * 0.5 + 0.42;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5 - row; col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 6), logMat);
        log.rotation.z = Math.PI / 2;
        log.position.set(stackX, 0.14 + row * 0.20, -0.7 + (col + row * 0.5) * 0.24);
        log.castShadow = true; log.receiveShadow = true;
        grp.add(log);
      }
    }

    // Destructible slate pitched roof + stone chimney
    const roofGrp = new THREE.Group();
    const pitchH = Math.min(4.4, w * 0.44);
    const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, pitchH, 4), slateMat);
    roofMesh.rotation.y = Math.PI / 4;
    roofMesh.position.y = h + pitchH * 0.48;
    roofMesh.castShadow = true;
    roofGrp.add(roofMesh);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.6, 0.85), stoneBaseMat);
    chimney.position.set(w * 0.24, h + pitchH * 0.58, -d * 0.18);
    chimney.castShadow = true;
    roofGrp.add(chimney);

    if (hasSteeple) {
      const bellTower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 7.5, 3.2), stoneBaseMat);
      bellTower.position.set(-w * 0.3, h + 3.5, 0);
      bellTower.castShadow = true;
      grp.add(bellTower);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.2, 4), slateMat);
      spire.rotation.y = Math.PI / 4;
      spire.position.set(-w * 0.3, h + 9.6, 0);
      spire.castShadow = true;
      roofGrp.add(spire);
    }

    grp.add(roofGrp);
    this.scene.add(grp);
    this.colliders.push({ x, z, r: Math.max(w, d) * 0.52 });
    this.roofs.set(id, { mesh: roofGrp, x, y: y + h + 1.5, z, intact: true });
  }

  buildAshchurchAndCitadel() {
    // Sector D: Ashchurch Town Square (European/frontier stone village with destructible terracotta roofs)
    this.buildStoneHouse('ash-church',  68, -26, 11, 6.2, 8.5, 0.08, true);
    this.buildStoneHouse('ash-inn',     54, -4,  8.5, 5.0, 6.5, 0.35, false);
    this.buildStoneHouse('ash-bakery',  80, -2,  7.5, 4.6, 6.0, -0.25, false);
    this.buildStoneHouse('ash-barn',    66, 8,   9.0, 4.8, 6.5, 0.12, false);
    this.buildStoneHouse('ash-cottage', 52, -22, 6.5, 4.2, 5.5, -0.4, false);

    // Sector E: Infected Citadel
    this.buildStoneHouse('cit-keep', 130, 12, 13, 8.0, 11, -0.15, true);
    this.buildStoneHouse('cit-gate', 114, 6,  8.5, 6.0, 7.0, 0.2, false);
  }

  shatterRoof(id) {
    const r = this.roofs.get(id);
    if (!r || !r.intact) return null;
    r.intact = false;
    r.mesh.visible = false;
    return { x: r.x, y: r.y, z: r.z };
  }

  syncDestroyedRoofs(ids = []) {
    for (const id of ids) {
      const r = this.roofs.get(id);
      if (r && r.intact) { r.intact = false; r.mesh.visible = false; }
    }
  }

  addCrater(x, z, radius = 5.2) {
    const y = getTerrainHeight(x, z);
    const geo = new THREE.CircleGeometry(radius, 18);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.98, polygonOffset: true, polygonOffsetFactor: -1 });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + 0.06, z);
    m.receiveShadow = true;
    this.scene.add(m);
    this.craterMeshes.push(m);
    if (this.craterMeshes.length > 42) {
      const old = this.craterMeshes.shift();
      this.scene.remove(old);
    }
  }

  buildTreesAndWalls() {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x3b3026,
      map: this.pbr.bark.map,
      bumpMap: this.pbr.bark.bumpMap,
      bumpScale: 0.10,
      roughness: 0.96,
    });
    const pineDeep = new THREE.MeshStandardMaterial({ color: 0x1e2c22, roughness: 0.92 });
    const pineMid = new THREE.MeshStandardMaterial({ color: 0x2b3b2d, roughness: 0.90 });
    const pineFrost = new THREE.MeshStandardMaterial({ color: 0x526058, roughness: 0.88 });
    const branchMat = new THREE.MeshStandardMaterial({ color: 0x342d26, roughness: 0.96 });

    const treeSpots = [
      // Interior & roadside trees
      [-132, -32], [-115, 34], [-96, -38], [-88, 28], [-64, 34], [-38, -56],
      [-20, -60], [-12, 48], [18, -58], [34, 48], [52, 48], [88, -38],
      [96, 32], [116, -34], [142, -24], [144, 38], [-140, 26], [-78, -54],
      [42, -52], [74, 44], [108, 42], [-44, 44], [-58, -42], [2, 46],
      // Extra misty treeline silhouettes around valley perimeter for atmospheric depth
      [-152, -62], [-126, -72], [-94, -76], [-56, -78], [-14, -82], [28, -80],
      [68, -76], [106, -72], [146, -64], [-152, 68], [-112, 74], [-72, 76],
      [-26, 78], [22, 78], [64, 74], [104, 72], [146, 66], [-66, 28], [-24, 32],
    ];

    for (let i = 0; i < treeSpots.length; i++) {
      const [tx, tz] = treeSpots[i];
      const ty = getTerrainHeight(tx, tz);
      const grp = new THREE.Group();
      grp.position.set(tx, ty, tz);

      if (i % 3 !== 1) {
        // Layered realistic European spruce/pine with tiered drooping needle boughs & frost-dusted upper needles
        const hScale = 0.95 + (i % 4) * 0.24;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.36, 7.6 * hScale, 7), trunkMat);
        trunk.position.y = 3.8 * hScale;
        trunk.castShadow = true;
        grp.add(trunk);

        const tiers = [
          { y: 2.3, r: 2.55, h: 2.2, mat: pineDeep },
          { y: 3.6, r: 2.20, h: 2.1, mat: pineMid },
          { y: 4.8, r: 1.85, h: 1.9, mat: pineDeep },
          { y: 5.9, r: 1.48, h: 1.7, mat: pineMid },
          { y: 6.9, r: 1.10, h: 1.5, mat: (i % 2 === 0 ? pineFrost : pineMid) },
          { y: 7.8, r: 0.72, h: 1.3, mat: pineFrost },
          { y: 8.6, r: 0.36, h: 1.0, mat: pineFrost },
        ];
        for (let t = 0; t < tiers.length; t++) {
          const tr = tiers[t];
          const bough = new THREE.Mesh(new THREE.ConeGeometry(tr.r * hScale, tr.h * hScale, 8, 1, false), tr.mat);
          bough.position.set(
            Math.sin(i * 1.7 + t * 2.1) * 0.12,
            tr.y * hScale,
            Math.cos(i * 1.3 + t * 1.9) * 0.12
          );
          bough.rotation.y = (i * 0.63) + t * 0.85;
          bough.scale.set(1.06, 0.88, 0.96);
          bough.castShadow = true;
          bough.receiveShadow = true;
          grp.add(bough);
        }
      } else {
        // Bare gnarled winter deciduous tree with crooked trunk & forked upper limbs
        const hScale = 0.92 + (i % 3) * 0.22;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 4.4 * hScale, 7), trunkMat);
        trunk.position.y = 2.2 * hScale;
        trunk.rotation.z = ((i % 2 === 0 ? 1 : -1) * 0.08);
        trunk.castShadow = true;
        grp.add(trunk);

        const branchDefs = [
          { y: 3.4, len: 2.8, r: 0.11, rx: 0.55, ry: 0.4, rz: 0.68 },
          { y: 3.7, len: 2.6, r: 0.10, rx: -0.45, ry: 2.2, rz: -0.62 },
          { y: 4.1, len: 2.4, r: 0.09, rx: 0.58, ry: 4.1, rz: 0.52 },
          { y: 4.2, len: 2.1, r: 0.08, rx: -0.50, ry: 5.4, rz: -0.48 },
        ];
        for (const bd of branchDefs) {
          const limb = new THREE.Mesh(new THREE.CylinderGeometry(bd.r * 0.45, bd.r, bd.len * hScale, 5), branchMat);
          limb.position.set(
            Math.sin(bd.ry) * bd.len * 0.28 * hScale,
            bd.y * hScale + bd.len * 0.26 * hScale,
            Math.cos(bd.ry) * bd.len * 0.28 * hScale
          );
          limb.rotation.set(bd.rx, bd.ry, bd.rz);
          limb.castShadow = true;
          grp.add(limb);

          // Secondary twig fork
          const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, bd.len * 0.62 * hScale, 4), branchMat);
          twig.position.set(
            limb.position.x + Math.sin(bd.ry + 0.7) * 0.55 * hScale,
            limb.position.y + 0.68 * hScale,
            limb.position.z + Math.cos(bd.ry + 0.7) * 0.55 * hScale
          );
          twig.rotation.set(bd.rx * 0.7, bd.ry + 0.8, -bd.rz * 0.5);
          grp.add(twig);
        }
      }
      this.scene.add(grp);
      this.colliders.push({ x: tx, z: tz, r: 0.85 });
    }
  }

  _makeSignTexture(title, subtitle, bg = '#243038', fg = '#f3d479') {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = fg;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 62);
    ctx.fillStyle = '#e8e4d8';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 100);
    const tex = new THREE.CanvasTexture(c);
    if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  buildOpenWorldPOIs() {
    const matRust = new THREE.MeshStandardMaterial({
      color: 0xa68d7a,
      map: this.pbr.rustedSteel.map,
      bumpMap: this.pbr.rustedSteel.bumpMap,
      bumpScale: 0.04,
      roughness: 0.78,
      metalness: 0.42,
    });
    const matConcrete = new THREE.MeshStandardMaterial({
      color: 0x9b988e,
      map: this.pbr.stone.map,
      bumpMap: this.pbr.stone.bumpMap,
      bumpScale: 0.05,
      roughness: 0.92,
    });
    const matAsphalt = new THREE.MeshStandardMaterial({
      color: 0x7a7d82,
      map: this.pbr.asphalt.map,
      bumpMap: this.pbr.asphalt.bumpMap,
      bumpScale: 0.03,
      roughness: 0.94,
    });
    const matWood = new THREE.MeshStandardMaterial({
      color: 0x8a6544,
      map: this.pbr.wood.map,
      bumpMap: this.pbr.wood.bumpMap,
      bumpScale: 0.04,
      roughness: 0.86,
    });
    const matTire = new THREE.MeshStandardMaterial({ color: 0x191a1d, roughness: 0.95 });
    const matSand = new THREE.MeshStandardMaterial({
      color: 0xc2aa7c,
      map: this.pbr.burlap.map,
      bumpMap: this.pbr.burlap.bumpMap,
      bumpScale: 0.03,
      roughness: 0.95,
    });

    // 1. ABANDONED HIGHWAY WRECK CHECKPOINT (-18, -48)
    {
      const cx = -18, cz = -48, cy = getTerrainHeight(cx, cz);
      const grp = new THREE.Group();
      grp.position.set(cx, cy, cz);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(30, 0.16, 8.5), matAsphalt);
      strip.position.y = 0.06;
      strip.receiveShadow = true;
      grp.add(strip);

      // Concrete Jersey barriers
      for (const [bx, bz, rot] of [[-10, 3.6, 0.12], [-4, 3.8, -0.06], [5, -3.5, 0.18], [11, -3.2, -0.1]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.05, 0.72), matConcrete);
        b.position.set(bx, 0.55, bz);
        b.rotation.y = rot;
        b.castShadow = true; b.receiveShadow = true;
        grp.add(b);
      }

      // 3 rusted car wrecks
      for (const [wx, wz, rot, tint] of [[-6.5, -1.2, 0.35, 0x8a5442], [2.5, 1.4, -0.45, 0x526470], [9.5, 0.4, 2.75, 0x7d7254]]) {
        const wreck = new THREE.Group();
        const wMat = matRust.clone();
        wMat.color.setHex(tint);
        const body = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.85, 1.9), wMat);
        body.position.y = 0.68;
        const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.68, 1.72), wMat);
        cab.position.set(0.15, 1.38, 0);
        wreck.add(body, cab);
        for (const [tx, tz] of [[-1.3, -0.95], [1.3, -0.95], [-1.3, 0.95], [1.3, 0.95]]) {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 10), matTire);
          wh.rotation.x = Math.PI / 2;
          wh.position.set(tx, 0.36, tz);
          wreck.add(wh);
        }
        wreck.position.set(wx, 0.08, wz);
        wreck.rotation.y = rot;
        wreck.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
        grp.add(wreck);
        this.colliders.push({ x: cx + wx, z: cz + wz, r: 2.1 });
      }

      // Flickering amber road-hazard beacon
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 8), matRust);
      pole.position.set(-12, 1.3, -3.2);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffa824 });
      const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), beaconMat);
      beaconBulb.position.set(-12, 2.75, -3.2);
      const beaconLight = new THREE.PointLight(0xffa420, 2.6, 24, 1.8);
      beaconLight.position.set(-12, 2.8, -3.2);
      grp.add(pole, beaconBulb, beaconLight);
      this.beaconLights.push({ light: beaconLight, bulb: beaconBulb, phase: 0 });

      this.scene.add(grp);
      this.pois.push({ id: 'poi-highway', name: 'ABANDONED HIGHWAY CHECKPOINT', x: cx, z: cz, r: 17 });
    }

    // 2. ROADSIDE GAS STATION & PHARMACY (24, -42)
    {
      const gx = 24, gz = -42, gy = getTerrainHeight(gx, gz);
      const grp = new THREE.Group();
      grp.position.set(gx, gy, gz);

      const pad = new THREE.Mesh(new THREE.BoxGeometry(18, 0.18, 15), matAsphalt);
      pad.position.y = 0.06;
      pad.receiveShadow = true;
      grp.add(pad);

      // Canopy + 4 steel pillars + painted sign
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.45, 6.2), matConcrete);
      canopy.position.set(-2.2, 4.4, 2.8);
      canopy.castShadow = true;
      grp.add(canopy);
      const signTex = this._makeSignTexture('FUEL & PHARMACY', 'QUARANTINE SUPPLY STOP', '#1d3238', '#f5cb5c');
      const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 1.7), new THREE.MeshBasicMaterial({ map: signTex }));
      signMesh.position.set(-2.2, 4.45, 5.95);
      grp.add(signMesh);

      for (const [px, pz] of [[-7.2, 0.4], [2.8, 0.4], [-7.2, 5.2], [2.8, 5.2]]) {
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.3, 8), matRust);
        pil.position.set(px, 2.2, pz);
        pil.castShadow = true;
        grp.add(pil);
      }

      // Twin fuel pumps
      const pumpMat = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0xb83e32, map: this.pbr.rustedSteel.map, roughness: 0.72, metalness: 0.3 }), { kind: 'paint' });
      for (const px of [-4.2, -0.4]) {
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 0.68), pumpMat);
        pump.position.set(px, 1.0, 2.8);
        pump.castShadow = true;
        grp.add(pump);
      }

      // Enterable Pharmacy / Store building (open front doorway!)
      const bBack = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.8, 0.4), matConcrete);
      bBack.position.set(1.5, 1.9, -6.2);
      const bLeft = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.8, 5.8), matConcrete);
      bLeft.position.set(-3.6, 1.9, -3.4);
      const bRight = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.8, 5.8), matConcrete);
      bRight.position.set(6.6, 1.9, -3.4);
      const bRoof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.38, 6.4), matRust);
      bRoof.position.set(1.5, 3.95, -3.4);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.05, 0.85), matWood);
      counter.position.set(3.4, 0.6, -4.6);
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.55), matWood);
      shelf.position.set(-1.2, 1.1, -5.6);
      const floorTileMat = new THREE.MeshStandardMaterial({
        map: this.pbr.checkerTile.map,
        bumpMap: this.pbr.checkerTile.bumpMap,
        bumpScale: 0.02,
        roughness: 0.78,
      });
      const phFloor = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.14, 5.8), floorTileMat);
      phFloor.position.set(1.5, 0.07, -3.4);
      phFloor.receiveShadow = true;
      // Front storefront shatterable glass windows flanking doorway
      this._addShatterableWindow(grp, -1.6, 2.0, -0.5, 2.4, 1.85, 0);
      this._addShatterableWindow(grp, 4.6, 2.0, -0.5, 2.4, 1.85, 0);
      const intLight = new THREE.PointLight(0xffd28e, 1.8, 18, 1.7);
      intLight.position.set(1.5, 3.3, -3.4);
      grp.add(phFloor, bBack, bLeft, bRight, bRoof, counter, shelf, intLight);

      // 2b. ENTERABLE EUROPEAN FRONTIER FARMHOUSE (-42, 16) with furnished interior, shutters, firewood & shootable windows!
      {
        const fx = -42, fz = 16, fy = getTerrainHeight(fx, fz);
        const fGrp = new THREE.Group();
        fGrp.position.set(fx, fy, fz);
        const plasterM = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0xc2bcb0, map: this.pbr.plaster.map, bumpMap: this.pbr.plaster.bumpMap, bumpScale: 0.05, roughness: 0.92 }), { kind: 'threshold', wear: 0.8 });
        const slateM = new THREE.MeshStandardMaterial({ color: 0x3e4650, map: this.pbr.slateRoof.map, bumpMap: this.pbr.slateRoof.bumpMap, bumpScale: 0.05, roughness: 0.86 });
        const floorM = new THREE.MeshStandardMaterial({ color: 0x5c4631, map: this.pbr.wood.map, bumpMap: this.pbr.wood.bumpMap, bumpScale: 0.03, roughness: 0.88 });
        const shutterM = new THREE.MeshStandardMaterial({ color: 0x455863, map: this.pbr.wood.map, roughness: 0.84 });
        const ironM = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.55, metalness: 0.72 });

        // Floor
        const fFloor = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.18, 7.6), floorM);
        fFloor.position.y = 0.09;
        fFloor.receiveShadow = true;
        fGrp.add(fFloor);

        // Walls (open front doorway on +Z, side window cutouts)
        const wBack = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.8, 0.36), plasterM);
        wBack.position.set(0, 1.9, -3.65);
        const wLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.8, 7.6), plasterM);
        wLeft.position.set(-4.65, 1.9, 0);
        const wRight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.8, 7.6), plasterM);
        wRight.position.set(4.65, 1.9, 0);
        const wFrontL = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.8, 0.36), plasterM);
        wFrontL.position.set(-2.9, 1.9, 3.65);
        const wFrontR = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.8, 0.36), plasterM);
        wFrontR.position.set(2.9, 1.9, 3.65);
        const wLintel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.25, 0.36), plasterM);
        wLintel.position.set(0, 3.18, 3.65);
        fGrp.add(wBack, wLeft, wRight, wFrontL, wFrontR, wLintel);

        // Pitched slate roof + chimney
        const fRoof = new THREE.Mesh(new THREE.ConeGeometry(7.5, 3.4, 4), slateM);
        fRoof.rotation.y = Math.PI / 4;
        fRoof.position.y = 5.45;
        const fChim = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.4, 0.75), matConcrete);
        fChim.position.set(2.4, 5.9, -1.5);
        fGrp.add(fRoof, fChim);

        // 4 multi-paned shootable glass windows + painted wooden shutters
        this._addShatterableWindow(fGrp, -2.9, 2.05, 3.86, 1.35, 1.35, 0);
        this._addShatterableWindow(fGrp, 2.9, 2.05, 3.86, 1.35, 1.35, 0);
        this._addShatterableWindow(fGrp, -4.86, 2.05, 0.2, 1.35, 1.35, -Math.PI / 2);
        this._addShatterableWindow(fGrp, 4.86, 2.05, 0.2, 1.35, 1.35, Math.PI / 2);
        for (const wx of [-2.9, 2.9]) {
          for (const sd of [-1, 1]) {
            const sh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.38, 0.08), shutterM);
            sh.position.set(wx + sd * 0.90, 2.05, 3.88);
            fGrp.add(sh);
          }
        }

        // Furnished interior: wooden table, benches, wall shelf, cast-iron stove + stovepipe, supply crates
        const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 1.15), matWood);
        tableTop.position.set(-1.6, 0.92, -0.6);
        fGrp.add(tableTop);
        for (const [lx, lz] of [[-2.5, -1.05], [-0.7, -1.05], [-2.5, -0.15], [-0.7, -0.15]]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.11), matWood);
          leg.position.set(lx, 0.44, lz);
          fGrp.add(leg);
        }
        const fShelf = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.1, 0.45), matWood);
        fShelf.position.set(-2.4, 1.15, -3.2);
        const stove = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.85), ironM);
        stove.position.set(2.4, 0.65, -2.5);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.1, 8), ironM);
        pipe.position.set(2.4, 2.7, -2.5);
        const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), matWood);
        crate1.position.set(3.2, 0.62, 1.6);
        const fLight = new THREE.PointLight(0xffcb84, 1.5, 14, 1.8);
        fLight.position.set(0, 3.1, -0.3);
        fGrp.add(fShelf, stove, pipe, crate1, fLight);

        // Stacked firewood pile outside right wall
        const logM = new THREE.MeshStandardMaterial({ color: 0x574230, map: this.pbr.bark.map, roughness: 0.95 });
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 5 - r; c++) {
            const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.85, 6), logM);
            lg.rotation.z = Math.PI / 2;
            lg.position.set(5.15, 0.14 + r * 0.20, -2.2 + (c + r * 0.5) * 0.24);
            fGrp.add(lg);
          }
        }

        fGrp.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
        this.scene.add(fGrp);
        this.pois.push({ id: 'poi-farmhouse', name: 'FRONTIER FARMHOUSE', x: fx, z: fz, r: 10 });
      }

      grp.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      this.scene.add(grp);
      this.pois.push({ id: 'poi-gas', name: 'ROADSIDE GAS STATION & PHARMACY', x: gx, z: gz, r: 15 });
    }

    // 3. OVERTURNED MILITARY CONVOY (56, 34)
    {
      const mx = 56, mz = 34, my = getTerrainHeight(mx, mz);
      const grp = new THREE.Group();
      grp.position.set(mx, my, mz);

      // Tilted armored transport hulk
      const hulk = new THREE.Group();
      const oliveRust = matRust.clone();
      oliveRust.color.setHex(0x526145);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.7, 7.2), oliveRust);
      hull.position.y = 1.25;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.15, 2.2), oliveRust);
      cab.position.set(0, 2.1, -2.2);
      hulk.add(hull, cab);
      hulk.rotation.set(0.08, 0.55, 0.62); // Overturned on its side!
      hulk.position.set(0, 0.55, 0);
      hulk.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      grp.add(hulk);
      this.colliders.push({ x: mx, z: mz, r: 3.4 });

      // Sandbag defensive perimeter
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const sb = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 0.72), matSand);
        sb.position.set(Math.cos(ang) * 5.6, 0.42, Math.sin(ang) * 5.6);
        sb.rotation.y = -ang + Math.PI / 2;
        sb.castShadow = true; sb.receiveShadow = true;
        grp.add(sb);
      }

      // Rising dark smoke plume puffs
      const smokeMat = new THREE.MeshBasicMaterial({ color: 0x222226, transparent: true, opacity: 0.48 });
      for (let i = 0; i < 7; i++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9 + i * 0.28, 1), smokeMat);
        puff.position.set(mx + (Math.random() - 0.5) * 1.2, my + 2.2 + i * 2.1, mz + (Math.random() - 0.5) * 1.2);
        this.scene.add(puff);
        this.smokePlumes.push({ mesh: puff, baseX: mx, baseY: my + 2.0, baseZ: mz, phase: i / 7 });
      }

      this.scene.add(grp);
      this.pois.push({ id: 'poi-convoy', name: 'OVERTURNED MILITARY CONVOY', x: mx, z: mz, r: 15 });
    }

    // 4. WOODEN WATCHTOWERS (walkable sniper vantage points!)
    const towerSpots = [
      { x: -72, z: 18, name: 'WEST WATCHTOWER' },
      { x: 6,   z: -12, name: 'CENTRAL WATCHTOWER' },
      { x: 82,  z: -26, name: 'EAST WATCHTOWER' },
    ];
    for (const tw of towerSpots) {
      const ty = getTerrainHeight(tw.x, tw.z);
      const grp = new THREE.Group();
      grp.position.set(tw.x, ty, tw.z);
      const platH = 4.6;
      const half = 2.2;

      // 4 corner posts
      for (const [px, pz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, platH + 2.6, 7), matWood);
        post.position.set(px, (platH + 2.6) * 0.5, pz);
        post.castShadow = true;
        grp.add(post);
      }
      // Platform deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.4, 0.28, half * 2 + 0.4), matWood);
      deck.position.y = platH;
      deck.castShadow = true; deck.receiveShadow = true;
      grp.add(deck);

      // Railings (leave +Z side open for ramp entry)
      for (const [rx, rz, rw, rd] of [[0, -half, half * 2, 0.16], [-half, 0, 0.16, half * 2], [half, 0, 0.16, half * 2]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.95, rd), matWood);
        rail.position.set(rx, platH + 0.55, rz);
        rail.castShadow = true;
        grp.add(rail);
      }
      // Roof overhang
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.5, 4), matWood);
      roof.position.y = platH + 3.2;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      grp.add(roof);

      // Walkable sloped wooden ramp on +Z side (from z = +2.2 to z = +9.4)
      const rampLen = 7.6;
      const rampAngle = Math.atan2(platH, rampLen);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, Math.hypot(platH, rampLen)), matWood);
      ramp.position.set(0, platH * 0.5, half + rampLen * 0.5);
      ramp.rotation.x = rampAngle;
      ramp.castShadow = true; ramp.receiveShadow = true;
      grp.add(ramp);

      this.scene.add(grp);
      this.watchtowers.push({ x: tw.x, z: tw.z, baseY: ty, platH, half, rampLen });
      this.pois.push({ id: 'poi-wt-' + tw.x, name: tw.name, x: tw.x, z: tw.z, r: 9 });
    }
  }

  getWalkableHeight(x, z) {
    let h = getTerrainHeight(x, z);
    for (const wt of this.watchtowers) {
      const dx = x - wt.x;
      const dz = z - wt.z;
      if (Math.abs(dx) <= wt.half + 0.25 && Math.abs(dz) <= wt.half + 0.25) {
        h = Math.max(h, wt.baseY + wt.platH + 0.14);
      } else if (Math.abs(dx) <= 1.05 && dz > wt.half && dz <= wt.half + wt.rampLen) {
        const frac = 1 - (dz - wt.half) / wt.rampLen;
        h = Math.max(h, wt.baseY + wt.platH * frac + 0.14);
      }
    }
    return h;
  }

  buildBurnBarrels() {
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x6b5d54,
      map: this.pbr.rustedSteel.map,
      bumpMap: this.pbr.rustedSteel.bumpMap,
      bumpScale: 0.03,
      roughness: 0.8,
      metalness: 0.45,
    });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a12 });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffb838,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const spots = [
      [-112, 2],   // Rear Depot
      [-118, -14], // Homefront Settlement
      [-46, -24],  // Frontline Survivor Camp
      [-22, -45],  // Highway Wreck Checkpoint
      [20, -39],   // Gas Station & Pharmacy
      [-68, 17],   // West Watchtower Base
    ];
    for (let i = 0; i < spots.length; i++) {
      const [bx, bz] = spots[i];
      const by = getTerrainHeight(bx, bz);
      const grp = new THREE.Group();
      grp.position.set(bx, by, bz);

      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 1.08, 10), barrelMat);
      drum.position.y = 0.54;
      drum.castShadow = true; drum.receiveShadow = true;
      const ember = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 10), emberMat);
      ember.position.y = 1.04;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.85, 6), flameMat);
      flame.position.y = 1.46;
      const light = new THREE.PointLight(0xff7e26, 2.4, 24, 1.7);
      light.position.y = 1.85;

      grp.add(drum, ember, flame, light);
      this.scene.add(grp);
      this.burnBarrels.push({ light, flame, phase: i * 1.37 });
      this.colliders.push({ x: bx, z: bz, r: 0.6 });
    }
  }

  syncNests(list = []) {
    const keep = new Set();
    for (const nd of list) {
      if (nd.destroyed) continue;
      keep.add(nd.id);
      let entry = this.nestMeshes.get(nd.id);
      if (!entry) {
        const grp = new THREE.Group();
        const ny = getTerrainHeight(nd.x, nd.z);
        grp.position.set(nd.x, ny, nd.z);

        const fleshMat = new THREE.MeshStandardMaterial({
          color: 0x6e1820,
          emissive: 0x9e1c24,
          emissiveIntensity: 0.55,
          roughness: 0.62,
        });
        const coreMat = new THREE.MeshStandardMaterial({
          color: 0xff5a2a,
          emissive: 0xff3b1f,
          emissiveIntensity: 1.85,
          roughness: 0.25,
        });

        const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1), fleshMat);
        base.scale.set(1.25, 0.72, 1.25);
        base.position.y = 0.72;
        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82, 1), coreMat);
        core.position.y = 1.45;
        grp.add(base, core);

        // Organic tendrils / plague pods
        const spores = [];
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const pod = new THREE.Mesh(new THREE.SphereGeometry(0.46, 8, 6), i % 2 === 0 ? coreMat : fleshMat);
          pod.position.set(Math.cos(ang) * 1.35, 0.65 + (i % 2) * 0.35, Math.sin(ang) * 1.35);
          grp.add(pod);

          const sp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff7e42 }));
          sp.position.set(Math.cos(ang) * 0.9, 1.6 + i * 0.35, Math.sin(ang) * 0.9);
          grp.add(sp);
          spores.push({ mesh: sp, ang, idx: i });
        }

        const light = new THREE.PointLight(0xff3824, 3.2, 26, 1.6);
        light.position.y = 2.2;
        grp.add(light);

        grp.traverse(c => { if (c.isMesh) { c.userData.nestId = nd.id; c.castShadow = true; } });
        this.scene.add(grp);
        entry = { id: nd.id, group: grp, core, light, spores, hp: nd.hp, maxHp: nd.maxHp, data: nd };
        this.nestMeshes.set(nd.id, entry);
      } else {
        entry.hp = nd.hp;
        entry.data = nd;
      }
    }
    for (const [id, entry] of this.nestMeshes) {
      if (!keep.has(id)) {
        this.scene.remove(entry.group);
        this.nestMeshes.delete(id);
      }
    }
  }

  buildSupplyTruck() {
    // Detailed military transport truck with first-person cab interior, turning steering wheel, and cargo bed crates
    const truck = new THREE.Group();
    const olive = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x556246, roughness: 0.82 }), { kind: 'paint' });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2c302c, roughness: 0.7 });
    const wood = new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x99c6d8, transparent: true, opacity: 0.25, roughness: 0.2 });

    // Chassis + hood
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 6.2), darkMetal);
    chassis.position.set(0, 0.82, 0);
    chassis.castShadow = true;
    truck.add(chassis);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 1.8), olive);
    hood.position.set(0, 1.55, 2.15);
    hood.castShadow = true;
    truck.add(hood);

    // Open-front cab frame (so first-person driver view looks right through the windshield!)
    const cabBack = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.6, 0.14), olive);
    cabBack.position.set(0, 1.9, -0.05);
    truck.add(cabBack);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 1.55), olive);
    cabRoof.position.set(0, 2.72, 0.68);
    cabRoof.castShadow = true;
    truck.add(cabRoof);
    for (const sx of [-1.1, 1.1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), olive);
      pillar.position.set(sx, 1.95, 1.38);
      truck.add(pillar);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 1.4), olive);
      door.position.set(sx, 1.4, 0.68);
      truck.add(door);
    }
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.85), glass);
    windshield.position.set(0, 2.22, 1.38);
    truck.add(windshield);

    // Dashboard + physically turning Steering Wheel!
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.45, 0.42), darkMetal);
    dash.position.set(0, 1.52, 1.2);
    truck.add(dash);

    const wheelGrp = new THREE.Group();
    wheelGrp.position.set(-0.52, 1.72, 0.92);
    wheelGrp.rotation.x = -0.55;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 18), darkMetal);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.04), darkMetal);
    wheelGrp.add(rim, spoke);
    truck.add(wheelGrp);
    this.steeringWheel = wheelGrp;

    // Wooden cargo bed + side rails
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.18, 3.2), wood);
    bed.position.set(0, 1.16, -1.65);
    bed.castShadow = true; bed.receiveShadow = true;
    truck.add(bed);
    for (const sx of [-1.14, 1.14]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 3.2), wood);
      side.position.set(sx, 1.65, -1.65);
      side.castShadow = true;
      truck.add(side);
    }

    // High-detail slatted front radiator grille, side mirrors, exhaust stack & wheel-arch fenders
    for (let i = 0; i < 5; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.06, 0.08), darkMetal);
      slat.position.set(0, 1.25 + i * 0.14, 3.07);
      truck.add(slat);
    }
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.24, 0.28), darkMetal);
    bumper.position.set(0, 0.78, 3.12);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.25, 8), darkMetal);
    exhaust.position.set(-1.18, 1.92, -0.02);
    truck.add(bumper, exhaust);
    for (const sx of [-1.22, 1.22]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.14), darkMetal);
      mirror.position.set(sx, 2.05, 1.36);
      truck.add(mirror);
      // Slatted cargo bed side ribs
      for (let ri = 0; ri < 4; ri++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.96, 0.10), darkMetal);
        rib.position.set(sx * 0.94, 1.66, -3.0 + ri * 0.9);
        truck.add(rib);
      }
    }

    // 4 detailed treaded wheels with recessed rims & fenders
    this.truckWheels = [];
    const tireM = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.94 });
    const rimM = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x5c646c, roughness: 0.36, metalness: 0.78 }), { kind: 'steel' });
    const tireGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.38, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.41, 12);
    rimGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [[-1.24, 1.9], [1.24, 1.9], [-1.24, -1.9], [1.24, -1.9]]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.54, wz);
      const tMesh = new THREE.Mesh(tireGeo, tireM); tMesh.castShadow = true;
      const rMesh = new THREE.Mesh(rimGeo, rimM);
      wg.add(tMesh, rMesh);
      truck.add(wg);
      this.truckWheels.push(wg);
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 1.18), olive);
      fender.position.set(wx * 0.96, 1.18, wz);
      truck.add(fender);
    }

    // Visible crate slots in the cargo bed (up to 4)
    this.truckCrateMeshes = [];
    const crateGeo = new THREE.BoxGeometry(0.88, 0.65, 0.78);
    const supplyMat = new THREE.MeshStandardMaterial({ color: 0xb68a4d, roughness: 0.85 });
    const shellMat = new THREE.MeshStandardMaterial({ color: 0x4b5c3e, roughness: 0.8 });
    const slots = [[-0.5, -1.0], [0.5, -1.0], [-0.5, -2.2], [0.5, -2.2]];
    for (let i = 0; i < 4; i++) {
      const cm = new THREE.Mesh(crateGeo, supplyMat);
      cm.position.set(slots[i][0], 1.58, slots[i][1]);
      cm.castShadow = true;
      cm.userData = { supplyMat, shellMat };
      truck.add(cm);
      this.truckCrateMeshes.push(cm);
    }

    truck.position.set(-108, getTerrainHeight(-108, 10), 10);
    // Supply Truck twin headlights (auto-on at dusk/night)
    this.truckHeadlightMats = [];
    const hlMat = new THREE.MeshStandardMaterial({ color: 0xffefc2, emissive: 0xffe49c, emissiveIntensity: 0.2, roughness: 0.2 });
    for (const sx of [-0.92, 0.92]) {
      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), hlMat);
      hl.position.set(sx, 1.15, -3.52);
      hl.rotation.y = Math.PI;
      truck.add(hl);
      this.truckHeadlightMats.push(hlMat);
    }
    this.truckBeamLight = new THREE.SpotLight(0xfff1cf, 0, 75, 0.56, 0.5, 1.4);
    this.truckBeamTarget = new THREE.Object3D();
    this.scene.add(this.truckBeamLight, this.truckBeamTarget);
    this.truckBeamLight.target = this.truckBeamTarget;

    this.scene.add(truck);
    this.truck = truck;
  }

  updateTruckCrates(crates = []) {
    for (let i = 0; i < this.truckCrateMeshes.length; i++) {
      const m = this.truckCrateMeshes[i];
      if (i < crates.length) {
        m.visible = true;
        m.material = crates[i] === 'shell' ? m.userData.shellMat : m.userData.supplyMat;
      } else {
        m.visible = false;
      }
    }
  }

  buildFieldArtillery() {
    const ax = 10, az = 28;
    const ay = getTerrainHeight(ax, az);
    const base = new THREE.Group();
    base.position.set(ax, ay, az);

    const iron = new THREE.MeshStandardMaterial({ color: 0x434942, roughness: 0.65, metalness: 0.35 });
    const wood = new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.85 });

    const axle = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.25, 0.25), iron);
    axle.position.y = 0.72;
    base.add(axle);

    const wheelGeo = new THREE.CylinderGeometry(0.72, 0.72, 0.22, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.18, 1.18]) {
      const w = new THREE.Mesh(wheelGeo, wood);
      w.position.set(sx, 0.72, 0);
      w.castShadow = true;
      base.add(w);
    }

    const trail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 2.8), iron);
    trail.position.set(0, 0.42, -1.4);
    trail.rotation.x = 0.22;
    base.add(trail);

    const shield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.45, 0.12), iron);
    shield.position.set(0, 1.25, 0.45);
    shield.castShadow = true;
    base.add(shield);

    const pivot = new THREE.Group();
    pivot.position.set(0, 1.12, 0.2);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 3.6, 12), iron);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, 1.65);
    barrel.castShadow = true;
    pivot.add(barrel);
    base.add(pivot);

    const bagMat = new THREE.MeshStandardMaterial({ map: this.sandbagTex, roughness: 0.95 });
    for (let i = -3; i <= 3; i++) {
      const ang = i * 0.38;
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.5), bagMat);
      bag.position.set(Math.sin(ang) * 2.7, 0.28, Math.cos(ang) * 2.7);
      bag.rotation.y = ang;
      bag.castShadow = true;
      base.add(bag);
    }

    this.scene.add(base);
    this.artilleryBase = base;
    this.artilleryPivot = pivot;
    this.artilleryBarrel = barrel;
    this.artilleryPos = new THREE.Vector3(ax, ay, az);
  }

  _tierPrimaryMat(tier, fallbackMat) {
    if (tier === 2) {
      return new THREE.MeshStandardMaterial({
        color: 0x7c858e,
        map: this.pbr.rustedSteel.map,
        bumpMap: this.pbr.rustedSteel.bumpMap,
        bumpScale: 0.035,
        roughness: 0.52,
        metalness: 0.62,
      });
    }
    if (tier >= 3) {
      return new THREE.MeshStandardMaterial({
        color: 0xb4b8bc,
        map: this.pbr.concrete.map,
        bumpMap: this.pbr.concrete.bumpMap,
        bumpScale: 0.04,
        roughness: 0.84,
        metalness: 0.10,
      });
    }
    return fallbackMat;
  }

  createFortificationMesh(type, isHolo = false, tier = 1) {
    const grp = new THREE.Group();
    grp.userData.fortType = type;
    grp.userData.tier = tier;
    const mat = isHolo
      ? new THREE.MeshBasicMaterial({ color: 0x38b6ff, transparent: true, opacity: 0.46 })
      : null;

    if (type === 'sandbag') {
      const baseM = new THREE.MeshStandardMaterial({ map: this.sandbagTex, bumpMap: this.pbr.burlap.bumpMap, bumpScale: 0.03, roughness: 0.94 });
      const m = mat || this._tierPrimaryMat(tier, baseM);
      const beamM = mat || new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.72, roughness: 0.42 });
      if (tier === 2 && !isHolo) {
        // Tier 2: Riveted corrugated scrap armor plates braced by vertical I-beam posts
        const plate = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.38, 0.42), m);
        plate.position.y = 0.69; plate.castShadow = true; plate.receiveShadow = true;
        grp.add(plate);
        for (const px of [-1.45, 0, 1.45]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.54, 0.54), beamM);
          post.position.set(px, 0.77, 0); post.castShadow = true;
          grp.add(post);
        }
        for (let ry = 0.3; ry <= 1.15; ry += 0.42) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.07, 0.48), beamM);
          rib.position.set(0, ry, 0);
          grp.add(rib);
        }
      } else if (tier >= 3 && !isHolo) {
        // Tier 3: Chamfered Concrete Jersey-style bunker barrier with firing slit & rebar caps
        const footing = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.38, 0.88), m);
        footing.position.y = 0.19; footing.castShadow = true; footing.receiveShadow = true;
        const midL = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.24, 0.56), m);
        midL.position.set(-1.02, 0.96, 0); midL.castShadow = true; midL.receiveShadow = true;
        const midR = midL.clone(); midR.position.x = 1.02;
        const sill = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.68, 0.58), m);
        sill.position.set(0, 0.68, 0);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.24, 0.62), beamM);
        lintel.position.set(0, 1.62, 0);
        grp.add(footing, midL, midR, sill, lintel);
      } else {
        // Tier 1: Staggered rounded/pillowed sandbag courses
        const bagGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.92, 10);
        bagGeo.rotateZ(Math.PI / 2);
        for (let row = 0; row < 3; row++) {
          for (let col = -1; col <= 1; col++) {
            const bag = new THREE.Mesh(bagGeo, m);
            bag.scale.set(1, 0.78, 1.12);
            bag.position.set(col * 0.96 + (row % 2) * 0.22, 0.18 + row * 0.32, 0);
            if (!isHolo) { bag.castShadow = true; bag.receiveShadow = true; }
            grp.add(bag);
          }
        }
      }
    } else if (type === 'wire') {
      const postM = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ color: 0x523b26, roughness: 0.9 }));
      const wireM = mat || new THREE.MeshStandardMaterial({ color: tier >= 2 ? 0x9aa4ac : 0x677075, metalness: 0.72, roughness: 0.38 });
      for (const px of [-1.4, 0, 1.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.15 + (tier - 1) * 0.15, 6), postM);
        post.position.set(px, 0.57, 0);
        grp.add(post);
      }
      for (let i = -2; i <= 2; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.42 + (tier - 1) * 0.05, 0.04, 6, 12), wireM);
        coil.position.set(i * 0.58, 0.55, 0);
        coil.rotation.y = Math.PI * 0.35;
        grp.add(coil);
      }
    } else if (type === 'trench') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 }));
      const h = 1.35 + (tier - 1) * 0.22;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3.6, h, 0.36), m);
      wall.position.y = h * 0.5;
      if (!isHolo) { wall.castShadow = true; wall.receiveShadow = true; }
      grp.add(wall);
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.36, 0.8), m);
      step.position.set(0, 0.18, -0.55);
      grp.add(step);
    } else if (type === 'ammo') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ color: 0x4c613d, roughness: 0.8 }));
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.82, 0.95), m);
      box.position.y = 0.41;
      if (!isHolo) { box.castShadow = true; box.receiveShadow = true; }
      grp.add(box);
    } else if (type === 'guardpost') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 }));
      const b = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ map: this.sandbagTex, roughness: 0.95 }));
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 2.4), m);
      deck.position.y = 2.0;
      grp.add(deck);
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 0.22), m);
        leg.position.set(px, 1.8, pz);
        if (!isHolo) leg.castShadow = true;
        grp.add(leg);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 0.35), b);
      rail.position.set(0, 2.55, 1.05);
      grp.add(rail);
    } else if (type === 'artillery') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ color: 0x464d45, roughness: 0.7, metalness: 0.35 }));
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.45, 10), m);
      base.position.y = 0.22;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 10), m);
      tube.rotation.x = Math.PI * 0.35;
      tube.position.set(0, 1.15, 0.55);
      grp.add(base, tube);
    } else if (type === 'turret') {
      const baseM = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ color: 0x3b4248, map: this.pbr.gunmetal.map, metalness: 0.68, roughness: 0.44 }));
      const gunM = mat || new THREE.MeshStandardMaterial({ color: tier >= 3 ? 0x262b31 : 0x3f464d, map: this.pbr.gunmetal.map, metalness: 0.82, roughness: 0.32 });
      const sensorM = mat || new THREE.MeshBasicMaterial({ color: 0xff2e24 });
      // Armored tripod legs with heavy footpads + bolted swivel servo collar
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 1.38, 8), baseM);
        leg.position.set(Math.sin(ang) * 0.44, 0.58, Math.cos(ang) * 0.44);
        leg.rotation.z = -Math.sin(ang) * 0.40;
        leg.rotation.x = Math.cos(ang) * 0.40;
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.08, 8), baseM);
        foot.position.set(Math.sin(ang) * 0.68, 0.04, Math.cos(ang) * 0.68);
        if (!isHolo) leg.castShadow = true;
        grp.add(leg, foot);
      }
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.34, 12), baseM);
      pedestal.position.y = 1.18;
      const servoRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 8, 16), gunM);
      servoRing.rotation.x = Math.PI / 2; servoRing.position.y = 1.34;
      grp.add(pedestal, servoRing);
      const head = new THREE.Group();
      head.position.y = 1.48;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.78), gunM);
      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.64), baseM);
      topPlate.position.y = 0.21;
      if (!isHolo) body.castShadow = true;
      // Twin-barrel cooled receiver with perforated jackets
      for (const bx of [-0.10, 0.10]) {
        const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.56, 10), baseM);
        jacket.rotation.x = Math.PI / 2; jacket.position.set(bx, 0.02, 0.56);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.14, 10), gunM);
        barrel.rotation.x = Math.PI / 2; barrel.position.set(bx, 0.02, 0.80);
        head.add(jacket, barrel);
      }
      // Side ammo drum + red optical targeting lens
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 12), mat || new THREE.MeshStandardMaterial({ color: 0x4d603c, roughness: 0.72 }));
      drum.rotation.z = Math.PI / 2; drum.position.set(0.36, -0.02, 0.04);
      const optBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.20), baseM);
      optBox.position.set(0, 0.26, 0.22);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), sensorM);
      lens.position.set(0, 0.26, 0.32);
      head.add(body, topPlate, drum, optBox, lens);
      grp.add(head);
      grp.userData.turretHead = head;
    } else if (type === 'floodlight') {
      const poleM = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.66, roughness: 0.48 }));
      const headM = mat || new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.44, metalness: 0.38 });
      const lensM = mat || new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe4a8, emissiveIntensity: 1.8, roughness: 0.18 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.68, 0.26, 8), poleM);
      base.position.y = 0.13;
      grp.add(base);
      // Steel lattice mast (3 corner rails + horizontal cross struts)
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 3.4, 6), poleM);
        rail.position.set(Math.sin(a) * 0.16, 1.75, Math.cos(a) * 0.16);
        if (!isHolo) rail.castShadow = true;
        grp.add(rail);
      }
      for (let h = 0.7; h <= 3.1; h += 0.6) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 6, 6), poleM);
        ring.rotation.x = Math.PI / 2; ring.position.y = h;
        grp.add(ring);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.14), poleM);
      bar.position.y = 3.42;
      grp.add(bar);
      for (const lx of [-0.34, 0.34]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.24), headM);
        lamp.position.set(lx, 3.58, 0.08); lamp.rotation.x = 0.22;
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.22), lensM);
        lens.position.set(lx, 3.56, 0.21); lens.rotation.x = 0.22;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.04), poleM);
        guard.position.set(lx, 3.56, 0.23);
        grp.add(lamp, lens, guard);
      }
      if (!isHolo) {
        const spot = new THREE.SpotLight(0xfff1d2, 0, 38, 0.68, 0.48, 1.2);
        spot.position.set(0, 3.55, 0.28);
        const tgt = new THREE.Object3D();
        tgt.position.set(0, 0, 14);
        grp.add(spot, tgt);
        spot.target = tgt;
        grp.userData.spotLight = spot;
        grp.userData.lensMat = lensM;
      }
    } else if (type === 'gate') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ map: this.plankTex, bumpMap: this.pbr.wood.bumpMap, bumpScale: 0.03, roughness: 0.85 }));
      const trimM = mat || new THREE.MeshStandardMaterial({ color: 0x363b42, metalness: 0.68, roughness: 0.45 });
      const wireM = mat || new THREE.MeshStandardMaterial({ color: 0x8a939c, metalness: 0.78, roughness: 0.35 });
      for (const px of [-2.12, 2.12]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.25, 0.52), m);
        pillar.position.set(px, 1.62, 0);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.60), trimM);
        cap.position.set(px, 3.28, 0);
        if (!isHolo) { pillar.castShadow = true; pillar.receiveShadow = true; }
        grp.add(pillar, cap);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.36, 0.56), trimM);
      lintel.position.y = 3.22;
      grp.add(lintel);
      // Top concertina barbed-wire coils across gate lintel
      for (let ci = -3; ci <= 3; ci++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 6, 12), wireM);
        coil.position.set(ci * 0.62, 3.55, 0);
        coil.rotation.y = Math.PI * 0.3;
        grp.add(coil);
      }
      const buildGateLeaf = (dir) => {
        const pivot = new THREE.Group();
        pivot.position.set(dir * -1.86, 0, 0);
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.82, 2.72, 0.22), m);
        door.position.set(dir * 0.91, 1.38, 0);
        // Diagonal cross-bracing plank + iron hinge straps + lock bar
        const brace = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.18, 0.28), trimM);
        brace.position.set(dir * 0.91, 1.38, 0);
        brace.rotation.z = dir * 0.72;
        for (const hy of [0.55, 2.15]) {
          const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.28), trimM);
          hinge.position.set(dir * 0.26, hy, 0);
          pivot.add(hinge);
        }
        const lockBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.30), trimM);
        lockBar.position.set(dir * 1.52, 1.38, 0);
        if (!isHolo) door.castShadow = true;
        pivot.add(door, brace, lockBar);
        return pivot;
      };
      const leftPivot = buildGateLeaf(1);
      const rightPivot = buildGateLeaf(-1);
      grp.add(leftPivot, rightPivot);
      grp.userData.leftDoor = leftPivot;
      grp.userData.rightDoor = rightPivot;
    } else if (type === 'garden') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.9 }));
      const soilM = mat || new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.98 });
      const leafM = mat || new THREE.MeshStandardMaterial({ color: 0x4b8a3b, roughness: 0.85 });
      const bed = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.48, 1.8), m);
      bed.position.y = 0.24;
      const soil = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.14, 1.56), soilM);
      soil.position.y = 0.46;
      grp.add(bed, soil);
      for (let rx = -1.1; rx <= 1.11; rx += 0.55) {
        for (const rz of [-0.38, 0.38]) {
          const plant = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 6), leafM);
          plant.position.set(rx, 0.70, rz);
          grp.add(plant);
        }
      }
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.92, 10), mat || new THREE.MeshStandardMaterial({ color: 0x36648b, roughness: 0.7 }));
      barrel.position.set(1.95, 0.46, 0);
      grp.add(barrel);
    } else if (type === 'barricade' || type === 'scrapwall' || type === 'bunkerwall') {
      const woodM = mat || new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.9 });
      const metalM = mat || new THREE.MeshStandardMaterial({ color: 0x7c858e, map: this.pbr.rustedSteel.map, metalness: 0.62, roughness: 0.5 });
      const concM = mat || new THREE.MeshStandardMaterial({ color: 0xb4b8bc, map: this.pbr.concrete.map, roughness: 0.86 });
      if (type === 'barricade') {
        for (let i = 0; i < 4; i++) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.26, 0.1), woodM);
          plank.position.set(0, 0.25 + i * 0.36, 0);
          plank.rotation.z = (i % 2 ? 0.04 : -0.03);
          if (!isHolo) { plank.castShadow = true; plank.receiveShadow = true; }
          grp.add(plank);
        }
        for (const px of [-1.3, 1.3]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 0.16), woodM);
          post.position.set(px, 0.85, -0.12);
          grp.add(post);
        }
        const brace = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.12, 0.08), woodM);
        brace.position.set(0, 0.8, -0.2); brace.rotation.z = 0.42;
        grp.add(brace);
      } else if (type === 'scrapwall') {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.7, 0.16), metalM);
        plate.position.y = 0.85;
        if (!isHolo) { plate.castShadow = true; plate.receiveShadow = true; }
        grp.add(plate);
        for (let ry = 0.25; ry < 1.7; ry += 0.3) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.05, 0.22), metalM);
          rib.position.set(0, ry, 0);
          grp.add(rib);
        }
        for (const px of [-1.5, 1.5]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.95, 0.3), metalM);
          post.position.set(px, 0.97, 0);
          grp.add(post);
        }
      } else {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.5), concM);
        wall.position.y = 1.05;
        if (!isHolo) { wall.castShadow = true; wall.receiveShadow = true; }
        grp.add(wall);
        const slit = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.54), mat || new THREE.MeshStandardMaterial({ color: 0x15181b }));
        slit.position.set(0, 1.55, 0);
        grp.add(slit);
      }
    } else if (type === 'watchplatform') {
      const woodM = mat || new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 });
      for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.2, 0.18), woodM);
        leg.position.set(lx, 1.6, lz);
        if (!isHolo) leg.castShadow = true;
        grp.add(leg);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 2.8), woodM);
      deck.position.y = 3.2;
      grp.add(deck);
      for (const [rx, rz, ry] of [[0, -1.35, 0], [0, 1.35, 0], [-1.35, 0, Math.PI / 2], [1.35, 0, Math.PI / 2]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 0.08), woodM);
        rail.position.set(rx, 4.0, rz); rail.rotation.y = ry;
        grp.add(rail);
      }
      for (let i = 0; i < 7; i++) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.08), woodM);
        rung.position.set(0, 0.4 + i * 0.42, 1.35);
        grp.add(rung);
      }
    } else if (type === 'stashbox') {
      const m = mat || new THREE.MeshStandardMaterial({ color: 0x5d6b3c, roughness: 0.7, metalness: 0.25 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.8), m);
      box.position.y = 0.4;
      if (!isHolo) { box.castShadow = true; box.receiveShadow = true; }
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 0.86), mat || new THREE.MeshStandardMaterial({ color: 0x3e4a28, roughness: 0.7 }));
      lid.position.y = 0.85;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.84, 0.84), mat || new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.6, roughness: 0.4 }));
      band.position.y = 0.42;
      grp.add(box, lid, band);
    } else if (type === 'campfire') {
      const barrelM = mat || new THREE.MeshStandardMaterial({ color: 0x5a3a28, map: this.pbr.rustedSteel.map, metalness: 0.55, roughness: 0.6 });
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 12), barrelM);
      barrel.position.y = 0.48;
      if (!isHolo) barrel.castShadow = true;
      grp.add(barrel);
      const fireM = mat || new THREE.MeshBasicMaterial({ color: 0xff8a2a });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 7), fireM);
      flame.position.y = 1.25;
      grp.add(flame);
      for (let i = 0; i < 5; i++) {
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), mat || new THREE.MeshStandardMaterial({ color: 0x6d6a62, roughness: 0.95 }));
        const a = i / 5 * Math.PI * 2;
        stone.position.set(Math.cos(a) * 0.7, 0.1, Math.sin(a) * 0.7);
        grp.add(stone);
      }
    } else if (type === 'floor') {
      const m = mat || new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.86 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 3.0), m);
      slab.position.y = 0.06;
      if (!isHolo) slab.receiveShadow = true;
      grp.add(slab);
    } else if (type === 'workbench') {
      const m = mat || this._tierPrimaryMat(tier, new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.84 }));
      const metalM = mat || new THREE.MeshStandardMaterial({ color: 0x49525c, metalness: 0.7, roughness: 0.42 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.05), m);
      top.position.y = 0.96;
      if (!isHolo) { top.castShadow = true; top.receiveShadow = true; }
      grp.add(top);
      for (const [lx, lz] of [[-1.05, -0.42], [1.05, -0.42], [-1.05, 0.42], [1.05, 0.42]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.96, 0.12), metalM);
        leg.position.set(lx, 0.48, lz);
        grp.add(leg);
      }
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 0.08), metalM);
      board.position.set(0, 1.48, -0.48);
      const vise = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.32), metalM);
      vise.position.set(-0.78, 1.14, 0.25);
      const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.30), mat || new THREE.MeshStandardMaterial({ color: 0x4d603c, roughness: 0.75 }));
      ammoBox.position.set(0.62, 1.16, 0.1);
      grp.add(board, vise, ammoBox);
    }
    return grp;
  }

  buildHologramPreview() {
    this.holoRoot = new THREE.Group();
    this.holoRoot.visible = false;
    this.holoModels = {};
    for (const t of ['sandbag', 'wire', 'trench', 'ammo', 'guardpost', 'artillery', 'turret', 'floodlight', 'gate', 'garden', 'workbench', 'barricade', 'scrapwall', 'bunkerwall', 'watchplatform', 'stashbox', 'campfire', 'floor']) {
      const m = this.createFortificationMesh(t, true, 1);
      m.visible = false;
      this.holoRoot.add(m);
      this.holoModels[t] = m;
    }
    this.scene.add(this.holoRoot);
  }

  setHologram(visible, type, x, z, rotY, canAfford, tint = null) {
    this.holoRoot.visible = visible;
    if (!visible) return;
    const y = getTerrainHeight(x, z);
    this.holoRoot.position.set(x, y + 0.04, z);
    this.holoRoot.rotation.y = rotY;
    for (const [k, m] of Object.entries(this.holoModels)) {
      m.visible = (k === type);
      if (m.visible) {
        m.traverse(ch => {
          if (ch.isMesh && ch.material) {
            ch.material.color.setHex(tint != null ? tint : (canAfford ? 0x38b6ff : 0xff4d4d));
            ch.material.opacity = tint != null ? 0.78 : 0.46;
            ch.material.depthWrite = false;
            ch.renderOrder = tint != null ? 10 : 0;
          }
        });
      }
    }
  }

  syncFortifications(list = []) {
    const keep = new Set();
    for (const f of list) {
      keep.add(f.id);
      const tier = f.tier || 1;
      let m = this.fortMeshes.get(f.id);
      if (!m || m.userData.tier !== tier) {
        if (m) this.scene.remove(m);
        m = this.createFortificationMesh(f.type, false, tier);
        m.position.set(f.x, getTerrainHeight(f.x, f.z), f.z);
        if (f.type !== 'turret') m.rotation.y = f.rotY || 0;
        this.scene.add(m);
        this.fortMeshes.set(f.id, m);
      }
      m.position.set(f.x, getTerrainHeight(f.x, f.z), f.z);
      if (f.type !== 'turret') m.rotation.y = f.rotY || 0;
      if (f.type === 'turret' && m.userData.turretHead && Number.isFinite(f.rotY)) {
        m.userData.turretHead.rotation.y = f.rotY;
      }
      if (f.type === 'gate' && m.userData.leftDoor && m.userData.rightDoor) {
        const ang = f.open ? Math.PI * 0.48 : 0;
        m.userData.leftDoor.rotation.y = -ang;
        m.userData.rightDoor.rotation.y = ang;
      }
    }
    for (const [id, m] of this.fortMeshes) {
      if (!keep.has(id)) {
        this.scene.remove(m);
        this.fortMeshes.delete(id);
      }
    }
  }

  setTruckHeadlights(on, isDriven = false) {
    for (const m of (this.truckHeadlightMats || [])) m.emissiveIntensity = on ? 2.5 : 0.15;
    if (this.truckBeamLight) {
      if (on && isDriven && this.truck) {
        const fx = -Math.sin(this.truck.rotation.y), fz = -Math.cos(this.truck.rotation.y);
        this.truckBeamLight.intensity = 4.2;
        this.truckBeamLight.position.set(this.truck.position.x + fx * 3.4, this.truck.position.y + 1.45, this.truck.position.z + fz * 3.4);
        this.truckBeamTarget.position.set(this.truck.position.x + fx * 30, this.truck.position.y + 0.3, this.truck.position.z + fz * 30);
      } else {
        this.truckBeamLight.intensity = 0;
      }
    }
  }


  updateChunkStreaming(focusX, focusZ) {
    const [fcx, fcz] = chunkCoords(focusX, focusZ);
    const key = chunkKey(fcx, fcz);
    if (key === this._lastFocusChunk) return;
    this._lastFocusChunk = key;
    const r = this.activeChunkRadius;
    const isNear = (x, z) => {
      const [cx, cz] = chunkCoords(x, z);
      return Math.abs(cx - fcx) <= r && Math.abs(cz - fcz) <= r;
    };
    for (const pm of this.plotMeshes.values()) {
      pm.group.visible = isNear(pm.plot.x, pm.plot.z);
    }
    for (const fm of this.fortMeshes.values()) {
      const vis = isNear(fm.position.x, fm.position.z);
      fm.visible = vis;
      if (fm.userData.spotLight && !vis) fm.userData.spotLight.intensity = 0;
    }
    for (const nm of this.nestMeshes.values()) {
      const vis = isNear(nm.group.position.x, nm.group.position.z);
      nm.group.visible = vis;
      if (nm.light && !vis) nm.light.intensity = 0;
    }
    for (const b of this.burnBarrels) {
      const vis = isNear(b.light.position.x, b.light.position.z);
      b.flame.visible = vis;
      if (!vis) b.light.intensity = 0;
    }
  }

  _tycoonLabel(text, color = '#ffd27a') {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const tex = new THREE.CanvasTexture(c);
    if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    spr.scale.set(4.4, 1.1, 1);
    spr.userData.canvas = c;
    spr.userData.tex = tex;
    this._paintTycoonLabel(spr, text, color);
    return spr;
  }

  _paintTycoonLabel(spr, text, color = '#ffd27a') {
    if (spr.userData.text === text) return;
    spr.userData.text = text;
    const c = spr.userData.canvas;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 128);
    ctx.font = '600 40px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif';
    const w = Math.min(500, ctx.measureText(text).width + 64);
    const x = (512 - w) / 2, y = 30, h = 68, cut = 10;
    ctx.beginPath();
    ctx.moveTo(x + cut, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + cut); ctx.closePath();
    ctx.fillStyle = 'rgba(12, 15, 14, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 226, 210, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(x, y + cut, 6, h - cut);
    ctx.fillStyle = '#eae4d3';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256 + 4, y + h / 2 + 1, w - 30);
    spr.userData.tex.needsUpdate = true;
  }


  _tycoonStructure(kind, tier) {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x6d757c, map: this.pbr.rustedSteel.map, metalness: 0.6, roughness: 0.48 });
    const wood = new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 });
    const amber = new THREE.MeshStandardMaterial({ color: 0xffb23a, emissive: 0xff9a1f, emissiveIntensity: 1.2, roughness: 0.3 });
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
    if (kind === 'extractor') {
      add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 1.6), steel), 0, 0.6, 0);
      const drum = add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.8, 12), steel), 0, 1.55, 0);
      drum.rotation.z = Math.PI / 2;
      g.userData.spin = drum;
      add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9 + tier * 0.25, 0.5), steel), 0.9, 1.4, 0.4);
      if (tier >= 2) add(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.6, 8), steel), -0.8, 1.9, -0.3);
      if (tier >= 3) add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 1.8), amber), 0, 2.5, 0);
    } else if (kind === 'generator') {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 1.2), steel), 0, 0.55, 0);
      const eng = add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.5, roughness: 0.4 })), 0, 1.35, 0);
      eng.rotation.z = Math.PI / 2;
      for (let i = 0; i < tier; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), amber), -0.6 + i * 0.5, 1.2, 0.62);
      if (tier >= 2) add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), steel), 0.8, 2.1, -0.4);
    } else if (kind === 'armory') {
      add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 1.8), wood), 0, 0.9, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 2.0), steel), 0, 1.86, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.08), steel), 0, 0.6, 0.92);
      for (let i = 0; i < tier; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.34), new THREE.MeshStandardMaterial({ color: 0x4d603c })), -0.8 + i * 0.7, 2.08, 0.3);
    } else if (kind === 'medbay') {
      add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.7, 2.0), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.8 })), 0, 0.85, 0);
      const red = new THREE.MeshStandardMaterial({ color: 0xd23a32, emissive: 0x8a1410, emissiveIntensity: 0.6 });
      add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.06), red), 0, 1.25, 1.02);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.06), red), 0, 1.25, 1.02);
      if (tier >= 2) {
        add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.9), wood), 1.9, 0.35, 0.2);
        for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0x4b8a3b })), 1.5 + i * 0.4, 0.7, 0.2);
      }
      if (tier >= 3) add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 2.2), new THREE.MeshStandardMaterial({ color: 0x3f7f4a })), 0, 1.78, 0);
    } else if (kind === 'watchtower') {
      const h = 3.4 + tier * 0.9;
      for (const [lx, lz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) add(new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.18), wood), lx, h / 2, lz);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 2.4), wood), 0, h, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 2.6), steel), 0, h + 1.5, 0);
      for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), wood), lx, h + 0.75, lz);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xffd27a, emissiveIntensity: 2.2 })), 0.7, h + 1.25, 0.7);
      if (tier >= 2) {
        const light = new THREE.SpotLight(0xffe2a8, 6, 28, 0.6, 0.5, 1.2);
        light.position.set(0.7, h + 1.2, 0.7);
        light.target.position.set(3, 0, 4);
        g.add(light, light.target);
      }
    } else if (kind === 'vehicle') {
      add(new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.18, 20), steel), 0, 0.09, 0);
      for (const px of [-1.5, 1.5]) add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.16), steel), px, 1.1, -1.2);
      add(new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.22), amber), 0, 2.2, -1.2);
      if (tier >= 2) add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.8), steel), 0, 0.6, 0.2);
      if (tier >= 3) {
        const t = add(new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 8, 18), amber), 0, 1.5, -1.2);
        t.rotation.x = 0;
      }
    }
    return g;
  }

  syncTycoon(plot, upgrades = {}, collector = 0, materials = 0) {
    if (!plot) { if (this.tycoonRoot) this.tycoonRoot.visible = false; return; }
    const pads = {
      extractor: { name: 'SCRAP EXTRACTOR', dx: -9, dz: -4, costs: [35, 70, 120] },
      generator: { name: 'POWER GENERATOR', dx: -4, dz: -9, costs: [45, 85, 140] },
      armory: { name: 'ARMORY & AMMO PRESS', dx: 2, dz: -9, costs: [40, 80, 130] },
      medbay: { name: 'MED BAY & HYDROPONICS', dx: 9, dz: -5, costs: [40, 80, 130] },
      watchtower: { name: 'WATCHTOWER & PERIMETER GRID', dx: 10, dz: 3, costs: [50, 95, 150] },
      vehicle: { name: 'VEHICLE ASSEMBLY PAD', dx: -10, dz: 7, costs: [55, 100, 160] },
    };
    const key = plot.id + ':' + (plot.ownerKey || '');
    if (!this.tycoonRoot || this.tycoonRoot.userData.key !== key) {
      if (this.tycoonRoot) this.scene.remove(this.tycoonRoot);
      const root = new THREE.Group();
      root.userData.key = key;
      root.position.set(plot.x, getTerrainHeight(plot.x, plot.z), plot.z);
      root.rotation.y = -(plot.yaw || 0);
      root.userData.pads = {};
      const mkPad = (id, dx, dz, color) => {
        const g = new THREE.Group();
        const pc = Math.cos(plot.yaw || 0), ps = Math.sin(plot.yaw || 0);
        g.position.set(dx, getTerrainHeight(plot.x + dx * pc - dz * ps, plot.z + dx * ps + dz * pc) - root.position.y, dz);
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.6, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6, metalness: 0.5 }));
        plate.position.y = 0.06; plate.receiveShadow = true;
        const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.09, 8, 36), ringMat);
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.14;
        const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.65, 4, 12, 1, true), beamMat);
        beam.position.y = 2.1;
        const label = this._tycoonLabel('');
        label.position.y = 3.3;
        g.add(plate, ring, beam, label);
        root.add(g);
        root.userData.pads[id] = { group: g, ringMat, beamMat, label, structure: null, tier: -1, dx, dz };
      };
      for (const [id, d] of Object.entries(pads)) mkPad(id, d.dx, d.dz, 0xffb02e);
      mkPad('collector', -9, 0.5, 0x3dff7a);
      this.scene.add(root);
      this.tycoonRoot = root;
    }
    const root = this.tycoonRoot;
    root.visible = true;
    root.userData.plot = plot;
    for (const [id, d] of Object.entries(pads)) {
      const pad = root.userData.pads[id];
      const tier = Math.max(0, Math.min(3, upgrades[id] || 0));
      const cost = tier < 3 ? d.costs[tier] : 0;
      const afford = tier < 3 && materials >= cost;
      const txt = tier >= 3 ? (d.name + ' · LV 3 · MAX') : (d.name + ' · LV ' + tier + ' · ' + cost + ' MAT');
      this._paintTycoonLabel(pad.label, txt, tier >= 3 ? '#9dffb0' : (afford ? '#ffd27a' : '#ff8a7a'));
      pad.ringMat.color.setHex(tier >= 3 ? 0x6dff9a : (afford ? 0xffb02e : 0xff5a4a));
      pad.beamMat.color.copy(pad.ringMat.color);
      pad.label.position.y = tier > 0 ? (id === 'watchtower' ? 7.2 + tier * 0.9 : 4.4) : 3.3;
      if (pad.tier !== tier) {
        if (pad.structure) pad.group.remove(pad.structure);
        pad.structure = null;
        if (tier > 0) {
          pad.structure = this._tycoonStructure(id, tier);
          pad.group.add(pad.structure);
        }
        pad.tier = tier;
        pad.born = performance.now();
      }
    }
    const col = root.userData.pads.collector;
    const ext = upgrades.extractor || 0;
    const amt = Math.floor(collector || 0);
    col.label.position.y = 2.2;
    this._paintTycoonLabel(col.label, ext > 0 ? ('COLLECT · ' + amt + ' MAT') : 'COLLECT · BUILD EXTRACTOR', '#7dff9f');
    if (!col.bin) {
      const bin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 1.0), new THREE.MeshStandardMaterial({ color: 0x3f6b3a, roughness: 0.7, metalness: 0.3 }));
      bin.position.set(0, 0.5, -1.9);
      bin.castShadow = true;
      const fill = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.8), new THREE.MeshStandardMaterial({ color: 0xb08a4a, emissive: 0x5a3a10, emissiveIntensity: 0.4 }));
      fill.position.set(0, 0.55, -1.9);
      col.group.add(bin, fill);
      col.bin = bin; col.fill = fill;
    }
    col.fill.scale.y = 0.15 + 0.85 * Math.min(1, amt / 120);
    col.fill.position.y = 0.3 + 0.3 * col.fill.scale.y;
  }

  tycoonPadWorldPositions() {
    const root = this.tycoonRoot;
    if (!root || !root.visible || !root.userData.plot) return [];
    const plot = root.userData.plot;
    const c = Math.cos(plot.yaw || 0), sn = Math.sin(plot.yaw || 0);
    return Object.entries(root.userData.pads).map(([id, pad]) => ({
      id,
      x: plot.x + pad.dx * c - pad.dz * sn,
      z: plot.z + pad.dx * sn + pad.dz * c,
    }));
  }

  setWorkshopHighlight(fort) {
    if (!this.workshopHighlight) {
      this.workshopHighlight = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 8, 28), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9 }));
      this.workshopHighlight.rotation.x = Math.PI / 2;
      this.scene.add(this.workshopHighlight);
    }
    if (!fort) { this.workshopHighlight.visible = false; return; }
    this.workshopHighlight.visible = true;
    this.workshopHighlight.position.set(fort.x, getTerrainHeight(fort.x, fort.z) + 0.15, fort.z);
  }

  animateTycoon(elapsed) {
    const root = this.tycoonRoot;
    if (!root || !root.visible) return;
    for (const pad of Object.values(root.userData.pads)) {
      const pulse = 0.75 + Math.sin(elapsed * 3.2 + pad.dx) * 0.25;
      pad.ringMat.opacity = pulse;
      pad.beamMat.opacity = 0.07 + pulse * 0.08;
      if (pad.structure) {
        if (pad.structure.userData.spin) pad.structure.userData.spin.rotation.x = elapsed * 1.5;
        if (pad.born && performance.now() - pad.born < 700) {
          const k = (performance.now() - pad.born) / 700;
          pad.structure.scale.setScalar(0.2 + 0.8 * k);
        } else pad.structure.scale.setScalar(1);
      }
    }
  }

  // Warm-focal night lighting: amber doorway lanterns read as beacons in the cold dark.
  buildNightFocalLanterns() {
    this.doorLanterns = [];
    const spots = [
      [-42, 2.75, 16 + 4.05],        // Frontier Farmhouse front doorway (+Z)
      [24 + 1.5, 2.85, -42 - 0.15],  // Pharmacy / store front doorway
      [24 - 2.2, 4.05, -42 + 2.8],   // Gas Station canopy entrance
    ];
    const ironM = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5, metalness: 0.85 });
    for (const [x, yo, z] of spots) {
      const gy = getTerrainHeight(x, z);
      const grp = new THREE.Group();
      grp.position.set(x, gy + yo, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.14, 8), ironM);
      cap.position.y = 0.2;
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffc27a, emissive: 0xff9a3c, emissiveIntensity: 0.4, roughness: 0.3 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bulbMat);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), ironM);
      bracket.position.z = -0.18;
      grp.add(cap, bulb, bracket);
      const light = new THREE.PointLight(0xffa64d, 0, 13, 1.6);
      light.position.y = -0.1;
      grp.add(light);
      // Soft warm pool on the threshold in front of the doorway
      const poolMat = new THREE.MeshBasicMaterial({ color: 0xffa64d, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
      // Feathered pool: vertex alpha falls smoothly to zero at the outer edge.
      const poolGeo = new THREE.RingGeometry(0.001, 2.3, 32, 8);
      const pp = poolGeo.attributes.position, pc = new Float32Array(pp.count * 4);
      for (let i = 0; i < pp.count; i++) {
        const lx = pp.getX(i), ly = pp.getY(i);
        const fall = Math.max(0, 1 - Math.hypot(lx, ly) / 2.3);
        pc[i*4] = pc[i*4+1] = pc[i*4+2] = 1;
        pc[i*4+3] = fall * fall * (3 - 2 * fall);
      }
      poolGeo.setAttribute('color', new THREE.BufferAttribute(pc, 4));
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, gy + 0.05, z + 0.9);
      this.scene.add(pool, grp);
      this.doorLanterns.push({ light, bulbMat, poolMat, phase: x * 0.37 });
    }
  }

  // Angled low-density volumetric sunlight dust shafts through farmhouse & gas station windows.
  buildWindowDustShafts() {
    this.dustShafts = [];
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,236,196,0.95)');
    g.addColorStop(0.6, 'rgba(255,226,180,0.35)');
    g.addColorStop(1, 'rgba(255,220,170,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 128);
    const side = ctx.createLinearGradient(0, 0, 64, 0);
    side.addColorStop(0, 'rgba(0,0,0,1)');
    side.addColorStop(0.25, 'rgba(0,0,0,0)');
    side.addColorStop(0.75, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, 64, 128);
    const shaftTex = new THREE.CanvasTexture(c);
    const defs = [
      { x: -42 - 2.9, z: 16 + 3.7, dir: -1 },
      { x: -42 + 2.9, z: 16 + 3.7, dir: -1 },
      { x: 24 - 1.6, z: -42 - 0.4, dir: -1 },
      { x: 24 + 4.6, z: -42 - 0.4, dir: -1 },
    ];
    for (const d of defs) {
      const gy = getTerrainHeight(d.x, d.z);
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        map: shaftTex, color: 0xffe2b0, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      for (const ry of [0, Math.PI / 2]) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 3.6), mat);
        plane.rotation.y = ry;
        grp.add(plane);
      }
      grp.rotation.x = d.dir * 0.62; // ~35 degrees slant
      grp.position.set(d.x, gy + 1.35, d.z + d.dir * 1.25);
      const n = 26;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = (Math.random() - 0.5) * 0.9;
        arr[i * 3 + 1] = Math.random() * 3.0 - 1.5;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
      }
      const mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mm = new THREE.PointsMaterial({ color: 0xffe8c0, size: 0.045, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const motes = new THREE.Points(mg, mm);
      grp.add(motes);
      this.scene.add(grp);
      this.dustShafts.push({ grp, mat, motes, moteMat: mm, base: arr.slice() });
    }
  }

  // Ambient drifting ash/embers carried by the same wind vector as the reeds.
  buildWindAsh() {
    const count = 160;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 220;
      pos[i * 3 + 1] = 0.4 + Math.random() * 6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 170;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.windAshMat = new THREE.PointsMaterial({ color: 0xd8c8a8, size: 0.16, transparent: true, opacity: 0.42, depthWrite: false });
    this.windAsh = new THREE.Points(g, this.windAshMat);
    this.windAsh.frustumCulled = false;
    this.scene.add(this.windAsh);
  }

  // Alternating left/right boot footprints: capped pool of oriented decals, fades after ~45s.
  buildFootprints() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const boot = (grow, color) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(32, 40, 19 + grow, 29 + grow, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(30, 73, 12 + grow, 18 + grow, -0.08, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(31, 103, 15 + grow, 15 + grow, 0, 0, Math.PI * 2); ctx.fill();
    };
    // Raised rim of displaced mud, followed by the depressed sole and heel
    boot(6, 'rgba(190,176,146,0.72)');
    boot(0, 'rgba(24,18,12,0.92)');
    ctx.fillStyle = 'rgba(70,56,40,0.55)';
    for (let y = 22; y <= 60; y += 10) ctx.fillRect(17, y, 30, 3);
    ctx.fillRect(19, 100, 24, 3);
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(0.22, 0.40);
    geo.rotateX(-Math.PI / 2);
    this._fpNormal = new THREE.Vector3();
    this._fpUp = new THREE.Vector3(0, 1, 0);
    this._fpTilt = new THREE.Quaternion();
    this._fpYaw = new THREE.Quaternion();
    this.footprintPool = [];
    this.footprintCursor = 0;
    for (let i = 0; i < 72; i++) {
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(geo, m);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.footprintPool.push({ mesh, age: 0 });
    }
  }

  stampFootprint(x, z, heading, side) {
    if (!this.footprintPool) return;
    const fp = this.footprintPool[this.footprintCursor];
    this.footprintCursor = (this.footprintCursor + 1) % this.footprintPool.length;
    const rx = -Math.cos(heading), rz = Math.sin(heading);
    const px = x + rx * side * 0.16, pz = z + rz * side * 0.16;
    fp.mesh.position.set(px, getTerrainHeight(px, pz) + 0.035, pz);
    // Align the decal to the local terrain slope, keeping the toe along the walking direction.
    const dx = (getTerrainHeight(px + 0.5, pz) - getTerrainHeight(px - 0.5, pz));
    const dz = (getTerrainHeight(px, pz + 0.5) - getTerrainHeight(px, pz - 0.5));
    this._fpNormal.set(-dx, 1, -dz).normalize();
    this._fpTilt.setFromUnitVectors(this._fpUp, this._fpNormal);
    this._fpYaw.setFromAxisAngle(this._fpUp, heading + side * 0.08);
    fp.mesh.quaternion.copy(this._fpTilt).multiply(this._fpYaw);
    fp.mesh.visible = true;
    fp.mesh.material.opacity = 0.85;
    fp.age = 0;
  }

  updateAtmosphereFx(dt, elapsed) {
    const nf = this.nightFactor;
    if (this.doorLanterns) {
      const on = Math.max(0, (nf - 0.18) / 0.82);
      for (const l of this.doorLanterns) {
        const flick = 0.92 + Math.sin(elapsed * 7.3 + l.phase) * 0.06 + Math.sin(elapsed * 17.1 + l.phase) * 0.03;
        l.light.intensity = 9.5 * on * flick;
        l.bulbMat.emissiveIntensity = 0.35 + 2.6 * on * flick;
        l.poolMat.opacity = 0.22 * on;
      }
    }
    if (this.dustShafts) {
      const dayAmt = Math.max(0, 1 - nf * 1.25) * (this.bloodMoonActive ? 0 : 1);
      for (const s of this.dustShafts) {
        s.mat.opacity = 0.16 * dayAmt;
        s.moteMat.opacity = 0.55 * dayAmt;
        s.grp.visible = dayAmt > 0.02;
        const a = s.motes.geometry.attributes.position.array;
        for (let i = 0; i < a.length; i += 3) {
          a[i] = s.base[i] + Math.sin(elapsed * 0.4 + i) * 0.08;
          a[i + 1] = ((s.base[i + 1] + 1.5 - elapsed * 0.06 + i * 0.13) % 3.0) - 1.5;
          a[i + 2] = s.base[i + 2] + Math.cos(elapsed * 0.3 + i) * 0.08;
        }
        s.motes.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (this.windAsh && this.windDir) {
      const a = this.windAsh.geometry.attributes.position.array;
      const sp = 2.6 * dt;
      for (let i = 0; i < a.length; i += 3) {
        a[i] += this.windDir.x * sp * (0.7 + (i % 5) * 0.12);
        a[i + 2] += this.windDir.y * sp * (0.7 + (i % 5) * 0.12);
        a[i + 1] += Math.sin(elapsed * 1.3 + i) * dt * 0.25;
        if (a[i] > 120) a[i] -= 240;
        if (a[i] < -120) a[i] += 240;
        if (a[i + 2] > 95) a[i + 2] -= 190;
        if (a[i + 2] < -95) a[i + 2] += 190;
      }
      this.windAsh.geometry.attributes.position.needsUpdate = true;
    }
    if (this.footprintPool) {
      for (const fp of this.footprintPool) {
        if (!fp.mesh.visible) continue;
        fp.age += dt;
        if (fp.age >= 45) { fp.mesh.visible = false; fp.mesh.material.opacity = 0; continue; }
        fp.mesh.material.opacity = 0.85 * (1 - Math.max(0, fp.age - 30) / 15);
      }
    }
  }

  update(dt, elapsed) {
    if (this.skyMat?.uniforms?.time) this.skyMat.uniforms.time.value = elapsed;
    for (const u of this.windUniforms) u.value = elapsed;
    this.updateAtmosphereFx(dt, elapsed);
    this.swayUniform.value = elapsed;

    // Smoothly ramp Rolling Event / World Boss Fog & drifting ash/spores
    const wantFog = (this.eventFogActive || this.bloodMoonActive) ? 1 : 0;
    this.eventFogLevel += (wantFog - this.eventFogLevel) * Math.min(1, dt * 1.6);
    if (this.eventFogLevel > 0.015) {
      const isBoss = this.eventFogMode === 'boss' && !this.bloodMoonActive;
      const targetCol = isBoss ? 0x3b352c : 0x56161a;
      this.scene.fog.color.lerp(new THREE.Color(targetCol), Math.min(1, dt * 2.2));
      const targetDensity = isBoss ? 0.0145 : 0.0135;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * Math.min(1, dt * 1.8);
      for (const fb of this.fogBanks) {
        fb.mesh.visible = true;
        fb.mesh.position.x += fb.speedX * dt;
        fb.mesh.position.z += fb.speedZ * dt;
        if (fb.mesh.position.x > 165) fb.mesh.position.x = -165;
        if (fb.mesh.position.z > 110) fb.mesh.position.z = -110;
        if (fb.mesh.position.z < -110) fb.mesh.position.z = 110;
        fb.mesh.position.y = fb.baseY + Math.sin(elapsed * 0.65 + fb.phase) * 0.9;
        fb.mat.color.setHex(isBoss ? 0xa6957c : 0xa83c34);
        fb.mat.opacity = 0.38 * this.eventFogLevel;
      }
      if (this.eventParticles) {
        this.eventParticles.visible = true;
        this.eventParticleMat.color.setHex(isBoss ? 0xffa84c : 0xff4632);
        this.eventParticleMat.opacity = 0.72 * this.eventFogLevel;
        const posArr = this.eventParticles.geometry.attributes.position.array;
        for (let i = 0; i < posArr.length; i += 3) {
          posArr[i] += dt * 3.4 * (this.windDir ? this.windDir.x : 1);
          posArr[i + 2] += dt * 3.4 * (this.windDir ? this.windDir.y : 0);
          if (posArr[i + 2] > 95) posArr[i + 2] = -95;
          posArr[i + 1] += Math.sin(elapsed + i) * dt * 0.6;
          if (posArr[i] > 120) posArr[i] = -120;
        }
        this.eventParticles.geometry.attributes.position.needsUpdate = true;
      }
    } else {
      for (const fb of this.fogBanks) fb.mesh.visible = false;
      if (this.eventParticles) this.eventParticles.visible = false;
    }

    this.animateTycoon(elapsed);
    // Animate Homefront Plot Vault Core pedestals
    for (const pm of this.plotMeshes.values()) {
      pm.core.rotation.y = elapsed * 1.4;
      pm.core.position.y = 2.15 + Math.sin(elapsed * 2.2) * 0.12;
      pm.halo.rotation.z = elapsed * 0.9;
      pm.halo.rotation.x = Math.PI * 0.35 + Math.sin(elapsed * 1.1) * 0.25;
    }
    for (const cl of this.clouds) {
      cl.position.x += dt * 1.4;
      if (cl.position.x > 260) cl.position.x = -260;
    }
    const nightBoost = 0.65 + this.nightFactor * 1.35;
    const lightsOn = this.nightFactor > 0.25 || this.bloodMoonActive;
    for (const m of this.fortMeshes.values()) {
      if (m.userData.spotLight) {
        m.userData.spotLight.intensity = lightsOn ? (this.bloodMoonActive ? 7.5 : 6.2) : 0;
        if (m.userData.lensMat) m.userData.lensMat.emissiveIntensity = lightsOn ? 2.4 : 0.2;
      }
    }
    for (const b of this.burnBarrels) {
      const flick = 0.82 + Math.sin(elapsed * 9.5 + b.phase) * 0.14 + Math.sin(elapsed * 21.3 + b.phase) * 0.08;
      b.light.intensity = 2.6 * flick * nightBoost;
      b.flame.scale.set(0.92 + flick * 0.14, 0.85 + flick * 0.35, 0.92 + flick * 0.14);
      b.flame.rotation.y = elapsed * 2.4 + b.phase;
    }
    for (const bk of this.beaconLights) {
      const pulse = Math.sin(elapsed * 5.2 + bk.phase) > 0.1 ? 1 : 0.12;
      bk.light.intensity = pulse * 3.2 * nightBoost;
      bk.bulb.visible = pulse > 0.2;
    }
    for (const sp of this.smokePlumes) {
      const p = (sp.phase + elapsed * 0.12) % 1;
      sp.mesh.position.set(
        sp.baseX + Math.sin(elapsed * 0.7 + sp.phase * 6) * (0.6 + p * 2.4) + p * 3.2,
        sp.baseY + p * 15,
        sp.baseZ + Math.cos(elapsed * 0.5 + sp.phase * 6) * (0.5 + p * 1.5)
      );
      const sc = 0.65 + p * 1.85;
      sp.mesh.scale.set(sc, sc, sc);
    }
    for (const n of this.nestMeshes.values()) {
      const pulse = 1 + Math.sin(elapsed * 3.6) * 0.12;
      n.core.scale.set(pulse, pulse, pulse);
      n.light.intensity = (2.6 + Math.sin(elapsed * 3.6) * 0.9) * nightBoost;
      for (const sp of n.spores) {
        const yOff = ((elapsed * 0.45 + sp.idx * 0.2) % 1) * 2.4;
        sp.mesh.position.set(
          Math.cos(sp.ang + elapsed * 0.8) * (0.9 + yOff * 0.22),
          1.2 + yOff,
          Math.sin(sp.ang + elapsed * 0.8) * (0.9 + yOff * 0.22)
        );
      }
    }
  }
}
