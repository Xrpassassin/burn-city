// Homefront: Zombie War — Bright Stylized Painterly Countryside World (Three.js r160)
// Daylight sun & sky dome, layered clouds, heightmap terrain with dirt supply road,
// zigzag wood-lined trenches, instanced swaying golden wheat & red poppy fields,
// European/frontier stone village with destructible terracotta roofs, Supply Truck,
// Emplaced Field Artillery, and Engineer Holographic Blueprint / Fortification builder.

import * as THREE from 'three';

export const WORLD_BOUNDS = { minX: -165, maxX: 165, minZ: -115, maxZ: 115 };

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

export class WarWorld {
  constructor(scene) {
    this.scene = scene;
    this.colliders = []; // { x, z, r }
    this.roofs = new Map(); // id -> { mesh, x, y, z, intact }
    this.fortMeshes = new Map(); // id -> THREE.Group
    this.craterMeshes = [];
    this.clouds = [];
    this.swayUniform = { value: 0 };

    this.plankTex = makePlankTexture();
    this.stoneTex = makeStoneTexture();
    this.tileTex = makeTileTexture();
    this.sandbagTex = makePainterlyTexture('#c7b18a', '#a38d68', 18);

    this.buildSkyAndLighting();
    this.buildTerrain();
    this.buildTrenches();
    this.buildWheatAndPoppies();
    this.buildRearDepot();
    this.buildAshchurchAndCitadel();
    this.buildTreesAndWalls();
    this.buildSupplyTruck();
    this.buildFieldArtillery();
    this.buildHologramPreview();
  }

  buildSkyAndLighting() {
    // Bright sunlit daytime atmosphere with warm distant horizon haze
    this.scene.background = new THREE.Color(0x88c2f2);
    this.scene.fog = new THREE.FogExp2(0xc4ddf0, 0.0042);

    // Vivid sky dome shader (cerulean zenith -> sunlit cream-blue horizon)
    const skyGeo = new THREE.SphereGeometry(420, 28, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x2d7bd6) },
        midColor: { value: new THREE.Color(0x7ec0f5) },
        horizonColor: { value: new THREE.Color(0xe9e6d5) },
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
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.22, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Sun disc
    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff5cf, fog: false })
    );
    sunDisc.position.set(160, 195, -140);
    this.scene.add(sunDisc);

    // Hemisphere sky/ground bounce + crisp golden sunlight with shadows
    const hemi = new THREE.HemisphereLight(0xcde8ff, 0x6c5d43, 0.92);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d2, 1.75);
    sun.position.set(110, 145, -95);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 420;
    const d = 145;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    this.sunLight = sun;

    // Layered procedural cumulus clouds drifting across the sky
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false });
    for (let i = 0; i < 22; i++) {
      const grp = new THREE.Group();
      const puffs = 3 + (i % 4);
      for (let p = 0; p < puffs; p++) {
        const r = 7 + Math.random() * 8;
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat);
        m.position.set((p - puffs * 0.5) * 8.5, Math.random() * 2.5, (Math.random() - 0.5) * 6);
        m.scale.set(1.4, 0.52, 1.0);
        grp.add(m);
      }
      grp.position.set((Math.random() - 0.5) * 520, 78 + Math.random() * 38, (Math.random() - 0.5) * 380);
      this.scene.add(grp);
      this.clouds.push(grp);
    }
  }

  buildTerrain() {
    const segX = 160, segZ = 110;
    const geo = new THREE.PlaneGeometry(360, 250, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = new THREE.Color(0x6d9946);
    const cMeadow = new THREE.Color(0x88aa4d);
    const cWheatSoil = new THREE.Color(0xa69452);
    const cRoad = new THREE.Color(0xa68963);
    const cMud = new THREE.Color(0x5b4a3b);
    const cTrench = new THREE.Color(0x4b3b2d);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      // Base painterly meadow color
      const n = Math.sin(x * 0.07) * Math.cos(z * 0.07) * 0.5 + 0.5;
      tmp.copy(cGrass).lerp(cMeadow, n);

      // Golden soil under wheatfield (B)
      if (x > -92 && x < -26 && z > -55 && z < -2) {
        tmp.lerp(cWheatSoil, 0.55);
      }
      // Muddy no-man's-land around center-east
      if (x > 16 && x < 48 && Math.abs(z) < 38) {
        tmp.lerp(cMud, 0.52);
      }
      // Dirt supply road
      const rd = distToRoad(x, z);
      if (rd < 4.6) {
        tmp.lerp(cRoad, Math.max(0, 1 - rd / 4.6));
      }
      // Trench mud
      const td = distToTrench(x, z);
      if (td < 2.6) {
        tmp.lerp(cTrench, Math.max(0, 1 - td / 2.6) * 0.9);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const groundTex = makePainterlyTexture('#ffffff', '#e6e2d5', 14, 128);
    groundTex.repeat.set(36, 25);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: groundTex,
      roughness: 0.92,
      metalness: 0.02,
    });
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
    // 1. Instanced swaying golden wheat stalks around Sector B
    const wheatGeo = new THREE.ConeGeometry(0.12, 1.15, 4);
    wheatGeo.translate(0, 0.57, 0);
    const wheatMat = new THREE.MeshLambertMaterial({ color: 0xe2b94c });
    wheatMat.onBeforeCompile = shader => {
      shader.uniforms.uTime = this.swayUniform;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 2.1 + instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.25) * 0.16 * position.y;
         transformed.x += sway;`
      );
    };

    const wheatSpots = [];
    for (let i = 0; i < 1400; i++) {
      const x = -94 + Math.random() * 68;
      const z = -54 + Math.random() * 48;
      if (distToRoad(x, z) < 5.2 || distToTrench(x, z) < 3.6) continue;
      wheatSpots.push([x, getTerrainHeight(x, z), z, 0.75 + Math.random() * 0.65, Math.random() * Math.PI]);
    }
    const wheatInst = new THREE.InstancedMesh(wheatGeo, wheatMat, wheatSpots.length);
    const dummy = new THREE.Object3D();
    wheatSpots.forEach((s, idx) => {
      dummy.position.set(s[0], s[1], s[2]);
      dummy.rotation.set(0, s[4], 0);
      dummy.scale.set(1, s[3], 1);
      dummy.updateMatrix();
      wheatInst.setMatrixAt(idx, dummy.matrix);
    });
    wheatInst.instanceMatrix.needsUpdate = true;
    this.scene.add(wheatInst);

    // 2. Vibrant red poppy fields around Poppy Ridge (Sector C)
    const poppyGeo = new THREE.DodecahedronGeometry(0.18, 0);
    poppyGeo.translate(0, 0.45, 0);
    const poppyMat = new THREE.MeshLambertMaterial({ color: 0xe3302b });
    poppyMat.onBeforeCompile = shader => {
      shader.uniforms.uTime = this.swayUniform;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.x += sin(uTime * 2.5 + instanceMatrix[3][0] * 0.4) * 0.11 * position.y;`
      );
    };

    const poppySpots = [];
    for (let i = 0; i < 950; i++) {
      const x = -28 + Math.random() * 64;
      const z = -6 + Math.random() * 62;
      if (distToRoad(x, z) < 5.0 || distToTrench(x, z) < 3.4) continue;
      poppySpots.push([x, getTerrainHeight(x, z), z, 0.7 + Math.random() * 0.6]);
    }
    const poppyInst = new THREE.InstancedMesh(poppyGeo, poppyMat, poppySpots.length);
    poppySpots.forEach((s, idx) => {
      dummy.position.set(s[0], s[1], s[2]);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.setScalar(s[3]);
      dummy.updateMatrix();
      poppyInst.setMatrixAt(idx, dummy.matrix);
    });
    poppyInst.instanceMatrix.needsUpdate = true;
    this.scene.add(poppyInst);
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

  buildStoneHouse(id, x, z, w, h, d, rotY = 0, hasSteeple = false) {
    const y = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;

    const stoneMat = new THREE.MeshStandardMaterial({ map: this.stoneTex, roughness: 0.9 });
    const tileMat = new THREE.MeshStandardMaterial({ map: this.tileTex, roughness: 0.85 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.95 });

    // Stone walls
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
    body.position.y = h * 0.5;
    body.castShadow = true; body.receiveShadow = true;
    grp.add(body);

    // Dark doorway + windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.16), darkMat);
    door.position.set(0, 1.2, d * 0.5 + 0.04);
    grp.add(door);
    for (const wx of [-w * 0.28, w * 0.28]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 0.16), darkMat);
      win.position.set(wx, h * 0.62, d * 0.5 + 0.04);
      grp.add(win);
    }

    // Destructible terracotta pitched roof!
    const roofGrp = new THREE.Group();
    const pitchH = Math.min(4.2, w * 0.42);
    const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.76, pitchH, 4), tileMat);
    roofMesh.rotation.y = Math.PI / 4;
    roofMesh.position.y = h + pitchH * 0.48;
    roofMesh.castShadow = true;
    roofGrp.add(roofMesh);

    if (hasSteeple) {
      const bellTower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 7.5, 3.2), stoneMat);
      bellTower.position.set(-w * 0.3, h + 3.5, 0);
      bellTower.castShadow = true;
      grp.add(bellTower);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.2, 4), tileMat);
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
    // Stylized painterly cypress & oak trees framing the valley
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x456e35, roughness: 0.88 });
    const leafLight = new THREE.MeshStandardMaterial({ color: 0x5f8c3d, roughness: 0.88 });

    const treeSpots = [
      [-132, -32], [-115, 34], [-96, -38], [-88, 28], [-64, 34], [-38, -56],
      [-20, -48], [-12, 48], [18, -46], [34, 48], [52, 36], [88, -38],
      [96, 32], [116, -34], [142, -24], [144, 38], [-140, 26], [-78, -54],
      [26, -54], [74, 36], [108, 42], [-44, 44],
    ];
    for (let i = 0; i < treeSpots.length; i++) {
      const [tx, tz] = treeSpots[i];
      const ty = getTerrainHeight(tx, tz);
      const grp = new THREE.Group();
      grp.position.set(tx, ty, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.6, 6), trunkMat);
      trunk.position.y = 1.8;
      trunk.castShadow = true;
      grp.add(trunk);
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3 + (i % 3) * 0.5, 1), i % 2 === 0 ? leafMat : leafLight);
      crown.position.y = 4.6;
      crown.scale.set(1, 1.15, 1);
      crown.castShadow = true;
      grp.add(crown);
      this.scene.add(grp);
      this.colliders.push({ x: tx, z: tz, r: 0.9 });
    }
  }

  buildSupplyTruck() {
    // Detailed military transport truck with first-person cab interior, turning steering wheel, and cargo bed crates
    const truck = new THREE.Group();
    const olive = new THREE.MeshStandardMaterial({ color: 0x556246, roughness: 0.82 });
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

    // 4 wheels
    this.truckWheels = [];
    const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.36, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [[-1.22, 1.9], [1.22, 1.9], [-1.22, -1.9], [1.22, -1.9]]) {
      const w = new THREE.Mesh(wheelGeo, darkMetal);
      w.position.set(wx, 0.52, wz);
      w.castShadow = true;
      truck.add(w);
      this.truckWheels.push(w);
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

  createFortificationMesh(type, isHolo = false) {
    const grp = new THREE.Group();
    const mat = isHolo
      ? new THREE.MeshBasicMaterial({ color: 0x38b6ff, transparent: true, opacity: 0.46 })
      : null;

    if (type === 'sandbag') {
      const m = mat || new THREE.MeshStandardMaterial({ map: this.sandbagTex, roughness: 0.95 });
      for (let row = 0; row < 3; row++) {
        for (let col = -1; col <= 1; col++) {
          const bag = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.52), m);
          bag.position.set(col * 0.98 + (row % 2) * 0.22, 0.17 + row * 0.33, 0);
          if (!isHolo) { bag.castShadow = true; bag.receiveShadow = true; }
          grp.add(bag);
        }
      }
    } else if (type === 'wire') {
      const postM = mat || new THREE.MeshStandardMaterial({ color: 0x523b26, roughness: 0.9 });
      const wireM = mat || new THREE.MeshStandardMaterial({ color: 0x677075, metalness: 0.6, roughness: 0.45 });
      for (const px of [-1.4, 0, 1.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.15, 6), postM);
        post.position.set(px, 0.57, 0);
        grp.add(post);
      }
      for (let i = -2; i <= 2; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 12), wireM);
        coil.position.set(i * 0.58, 0.55, 0);
        coil.rotation.y = Math.PI * 0.35;
        grp.add(coil);
      }
    } else if (type === 'trench') {
      const m = mat || new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 });
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.35, 0.32), m);
      wall.position.y = 0.68;
      if (!isHolo) { wall.castShadow = true; wall.receiveShadow = true; }
      grp.add(wall);
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.36, 0.8), m);
      step.position.set(0, 0.18, -0.55);
      grp.add(step);
    } else if (type === 'ammo') {
      const m = mat || new THREE.MeshStandardMaterial({ color: 0x4c613d, roughness: 0.8 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.82, 0.95), m);
      box.position.y = 0.41;
      if (!isHolo) { box.castShadow = true; box.receiveShadow = true; }
      grp.add(box);
    } else if (type === 'guardpost') {
      const m = mat || new THREE.MeshStandardMaterial({ map: this.plankTex, roughness: 0.88 });
      const b = mat || new THREE.MeshStandardMaterial({ map: this.sandbagTex, roughness: 0.95 });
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
      const m = mat || new THREE.MeshStandardMaterial({ color: 0x464d45, roughness: 0.7, metalness: 0.35 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.45, 10), m);
      base.position.y = 0.22;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 10), m);
      tube.rotation.x = Math.PI * 0.35;
      tube.position.set(0, 1.15, 0.55);
      grp.add(base, tube);
    }
    return grp;
  }

  buildHologramPreview() {
    this.holoRoot = new THREE.Group();
    this.holoRoot.visible = false;
    this.holoModels = {};
    for (const t of ['sandbag', 'wire', 'trench', 'ammo', 'guardpost', 'artillery']) {
      const m = this.createFortificationMesh(t, true);
      m.visible = false;
      this.holoRoot.add(m);
      this.holoModels[t] = m;
    }
    this.scene.add(this.holoRoot);
  }

  setHologram(visible, type, x, z, rotY, canAfford) {
    this.holoRoot.visible = visible;
    if (!visible) return;
    const y = getTerrainHeight(x, z);
    this.holoRoot.position.set(x, y + 0.04, z);
    this.holoRoot.rotation.y = rotY;
    for (const [k, m] of Object.entries(this.holoModels)) {
      m.visible = (k === type);
      if (m.visible) {
        m.traverse(ch => {
          if (ch.isMesh && ch.material) ch.material.color.setHex(canAfford ? 0x38b6ff : 0xff4d4d);
        });
      }
    }
  }

  syncFortifications(list = []) {
    const keep = new Set();
    for (const f of list) {
      keep.add(f.id);
      if (!this.fortMeshes.has(f.id)) {
        const m = this.createFortificationMesh(f.type, false);
        m.position.set(f.x, getTerrainHeight(f.x, f.z), f.z);
        m.rotation.y = f.rotY || 0;
        this.scene.add(m);
        this.fortMeshes.set(f.id, m);
      }
    }
    for (const [id, m] of this.fortMeshes) {
      if (!keep.has(id)) {
        this.scene.remove(m);
        this.fortMeshes.delete(id);
      }
    }
  }

  update(dt, elapsed) {
    this.swayUniform.value = elapsed;
    for (const cl of this.clouds) {
      cl.position.x += dt * 1.4;
      if (cl.position.x > 260) cl.position.x = -260;
    }
  }
}
