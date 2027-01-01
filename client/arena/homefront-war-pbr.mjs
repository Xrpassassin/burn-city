// Homefront: Zombie War — Procedural CanvasTexture PBR Material Library & Outdoor PMREM EnvMap
// Generated once at startup (zero network cost) with anisotropic mipmap filtering.
import * as THREE from 'three';

function hash2(x, y, seed = 1337) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, seed = 1337) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, octaves = 4, seed = 1337) {
  let val = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 97);
    freq *= 2;
    amp *= 0.5;
  }
  return val;
}

function makeTex(canvas, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (srgb && 'SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// 1. Crisp Organic Terrain Detail (albedo + tangent normalMap + roughnessMap + bumpMap)
function buildTerrainPair() {
  const size = 512;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  const cN = createCanvas(size), ctxN = cN.getContext('2d');
  const cR = createCanvas(size), ctxR = cR.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const imgN = ctxN.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const hBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const n1 = fbm(u * 10, v * 10, 4, 101);
      const n2 = fbm(u * 28, v * 28, 3, 211);
      const n3 = fbm(u * 56, v * 56, 2, 419);
      const fine = hash2(x, y, 307);
      const pebble = n3 > 0.68 ? (n3 - 0.68) * 1.8 : 0;
      const blade = Math.sin(u * Math.PI * 42 + n1 * 5.2) * 0.5 + 0.5;
      const h = (n1 - 0.5) * 0.55 + (n2 - 0.5) * 0.35 + (fine - 0.5) * 0.16 + pebble * 0.35;
      hBuf[y * size + x] = h;

      // Neutral-warm desaturated micro-grain albedo multiplied with terrain vertex colors
      const lum = Math.max(170, Math.min(252, Math.round(212 + (n1 - 0.5) * 44 + (n2 - 0.5) * 32 + (fine - 0.5) * 18 + (blade - 0.5) * 10 + pebble * 26)));
      const idx = (y * size + x) * 4;
      imgA.data[idx] = Math.min(255, lum + 2);
      imgA.data[idx + 1] = Math.min(255, lum + 1);
      imgA.data[idx + 2] = Math.max(160, lum - 4);
      imgA.data[idx + 3] = 255;

      const bump = Math.max(0, Math.min(255, Math.round(128 + h * 195)));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bump;
      imgB.data[idx + 3] = 255;

      // Roughness variation: damp crevices slightly glossier, dry tufts rougher
      const rough = Math.max(150, Math.min(250, Math.round(224 - n1 * 38 + (blade - 0.5) * 16 - pebble * 35)));
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rough;
      imgR.data[idx + 3] = 255;
    }
  }

  // Compute tangent-space normal map from height buffer
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (hBuf[y * size + xp] - hBuf[y * size + xm]) * strength;
      const dy = (hBuf[yp * size + x] - hBuf[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;
      const idx = (y * size + x) * 4;
      imgN.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      imgN.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      imgN.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      imgN.data[idx + 3] = 255;
    }
  }

  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxN.putImageData(imgN, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  return {
    map: makeTex(cA, { repeatX: 30, repeatY: 22, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 30, repeatY: 22, srgb: false }),
    normalMap: makeTex(cN, { repeatX: 30, repeatY: 22, srgb: false }),
    roughnessMap: makeTex(cR, { repeatX: 30, repeatY: 22, srgb: false }),
  };
}

// 2. Wood Plank Grain (trenches, watchtowers, crates, rifle stocks)
function buildWoodPair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#735032';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  const planks = 6;
  const ph = size / planks;
  for (let i = 0; i < planks; i++) {
    const y0 = i * ph;
    const tone = 92 + Math.floor(hash2(i, 7, 501) * 34);
    ctxA.fillStyle = `rgb(${tone + 20},${Math.round(tone * 0.72)},${Math.round(tone * 0.44)})`;
    ctxA.fillRect(0, y0 + 2, size, ph - 3);

    // Wood grain fibers
    for (let g = 0; g < 18; g++) {
      const gy = y0 + 3 + (g / 18) * (ph - 5);
      const dark = g % 3 === 0;
      ctxA.strokeStyle = dark ? 'rgba(34,20,10,0.28)' : 'rgba(188,144,96,0.16)';
      ctxA.lineWidth = 1.1;
      ctxA.beginPath();
      ctxA.moveTo(0, gy);
      for (let x = 0; x <= size; x += 32) {
        ctxA.lineTo(x, gy + Math.sin(x * 0.04 + i * 2 + g) * 1.4);
      }
      ctxA.stroke();

      ctxB.strokeStyle = dark ? 'rgba(70,70,70,0.45)' : 'rgba(175,175,175,0.35)';
      ctxB.beginPath();
      ctxB.moveTo(0, gy);
      ctxB.lineTo(size, gy);
      ctxB.stroke();
    }

    // Plank seam
    ctxA.fillStyle = '#2a1a0e';
    ctxA.fillRect(0, y0, size, 2.5);
    ctxB.fillStyle = '#181818';
    ctxB.fillRect(0, y0, size, 3);

    // Nail heads
    for (const nx of [14, size - 16]) {
      ctxA.fillStyle = '#222428';
      ctxA.beginPath();
      ctxA.arc(nx, y0 + ph * 0.5, 2.2, 0, Math.PI * 2);
      ctxA.fill();
    }
  }
  return {
    map: makeTex(cA, { srgb: true }),
    bumpMap: makeTex(cB, { srgb: false }),
  };
}

// 3. Weathered Ashlar Stone Masonry (ruins, church, citadel)
function buildStonePair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#756f64';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#303030';
  ctxB.fillRect(0, 0, size, size);

  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 32;
    for (let x = -32; x < size + 32; x += 64) {
      const h = hash2(x + 100, r + 50, 709);
      const v = 132 + Math.floor(h * 46);
      const warm = Math.floor(hash2(r, x, 733) * 14);
      ctxA.fillStyle = `rgb(${v + warm},${v + Math.floor(warm * 0.6)},${v - 6})`;
      ctxA.fillRect(x + off + 2, r * rh + 2, 60, rh - 4);

      // Stone surface pitting & moss
      if (h > 0.72) {
        ctxA.fillStyle = 'rgba(72,96,52,0.22)';
        ctxA.fillRect(x + off + 3, r * rh + rh - 8, 56, 6);
      }
      ctxA.fillStyle = 'rgba(30,26,22,0.14)';
      ctxA.fillRect(x + off + 2, r * rh + rh - 4, 60, 2);

      const bv = 155 + Math.floor(h * 70);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x + off + 2, r * rh + 2, 60, rh - 4);
    }
  }
  return {
    map: makeTex(cA, { srgb: true }),
    bumpMap: makeTex(cB, { srgb: false }),
  };
}

// 4. Weathered Terracotta Roof Tiles
function buildTilePair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#8b412c';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#404040';
  ctxB.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 24) {
    for (let x = 0; x < size; x += 24) {
      const h = hash2(x, y, 811);
      const r = 138 + Math.floor(h * 42);
      const g = 58 + Math.floor(h * 22);
      const b = 38 + Math.floor(h * 16);
      ctxA.fillStyle = `rgb(${r},${g},${b})`;
      ctxA.fillRect(x + 1, y + 1, 22, 20);
      ctxA.fillStyle = 'rgba(28,12,8,0.34)';
      ctxA.fillRect(x, y + 20, 24, 4);

      ctxB.fillStyle = '#d4d4d4';
      ctxB.fillRect(x + 1, y + 1, 22, 19);
    }
  }
  return {
    map: makeTex(cA, { srgb: true }),
    bumpMap: makeTex(cB, { srgb: false }),
  };
}

// 5. Woven Sandbag Burlap
function buildBurlapPair() {
  const size = 128;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#baa377';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const odd = ((x + y) / 4) % 2 === 0;
      const n = hash2(x, y, 919) * 18;
      ctxA.fillStyle = odd ? `rgb(${176 + n},${154 + n},${112 + n})` : `rgb(${156 + n},${136 + n},${96 + n})`;
      ctxA.fillRect(x, y, 3, 3);
      ctxB.fillStyle = odd ? '#b8b8b8' : '#585858';
      ctxB.fillRect(x, y, 3, 3);
    }
  }
  return {
    map: makeTex(cA, { repeatX: 2, repeatY: 2, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 2, repeatY: 2, srgb: false }),
  };
}

// 6. Rusted Weathered Steel (highway wrecks, convoy, burn barrels)
function buildRustedSteelPair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const rustMask = fbm(u * 7, v * 7, 4, 1103);
      const streak = fbm(u * 18, v * 4, 3, 1201);
      const grit = hash2(x, y, 1301);
      const idx = (y * size + x) * 4;
      const isRust = rustMask + streak * 0.35 > 0.66;
      if (isRust) {
        imgA.data[idx] = Math.round(126 + grit * 34);
        imgA.data[idx + 1] = Math.round(62 + grit * 24);
        imgA.data[idx + 2] = Math.round(34 + grit * 14);
        imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = Math.round(80 + grit * 55);
      } else {
        const base = Math.round(78 + rustMask * 40 + grit * 16);
        imgA.data[idx] = base;
        imgA.data[idx + 1] = base + 4;
        imgA.data[idx + 2] = base + 7;
        imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = Math.round(150 + grit * 40);
      }
      imgA.data[idx + 3] = imgB.data[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  return {
    map: makeTex(cA, { srgb: true }),
    bumpMap: makeTex(cB, { srgb: false }),
  };
}

// 7. Brushed Worn Gunmetal (first-person weapons — gleams cleanly with PMREM envMap!)
function buildGunmetalPair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#4a525c';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#888888';
  ctxB.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const h = hash2(0, y, 1409);
    const v = 64 + Math.floor(h * 28);
    ctxA.fillStyle = `rgb(${v},${v + 5},${v + 11})`;
    ctxA.fillRect(0, y, size, 1);
    const bv = 110 + Math.floor(h * 45);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(0, y, size, 1);
  }
  // Subtle edge wear scratches
  for (let i = 0; i < 36; i++) {
    const sx = hash2(i, 1, 1511) * size;
    const sy = hash2(i, 2, 1511) * size;
    const len = 10 + hash2(i, 3, 1511) * 34;
    ctxA.strokeStyle = 'rgba(180,192,206,0.22)';
    ctxA.lineWidth = 1;
    ctxA.beginPath();
    ctxA.moveTo(sx, sy);
    ctxA.lineTo(sx + len, sy + (hash2(i, 4, 1511) - 0.5) * 4);
    ctxA.stroke();
  }
  return {
    map: makeTex(cA, { srgb: true }),
    bumpMap: makeTex(cB, { srgb: false }),
  };
}

// 8. Cracked Highway Asphalt with Faded Road Stripe
function buildAsphaltPair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / 32, y / 32, 3, 1601);
      const g = hash2(x, y, 1607);
      const v = Math.round(54 + n * 24 + g * 18);
      const idx = (y * size + x) * 4;
      imgA.data[idx] = v;
      imgA.data[idx + 1] = v;
      imgA.data[idx + 2] = v + 3;
      imgA.data[idx + 3] = 255;
      const b = Math.round(105 + g * 80);
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = b;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  // Faded yellow center dashes
  ctxA.fillStyle = 'rgba(208,168,54,0.52)';
  ctxA.fillRect(0, size * 0.48, size * 0.36, 7);
  ctxA.fillRect(size * 0.56, size * 0.48, size * 0.32, 7);
  return {
    map: makeTex(cA, { repeatX: 4, repeatY: 1, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 4, repeatY: 1, srgb: false }),
  };
}

// 9. Ridged Tree Bark
function buildBarkPair() {
  const size = 128;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#4e3826';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#707070';
  ctxB.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 3) {
    const h = hash2(x, 3, 1709);
    const v = 54 + Math.floor(h * 38);
    ctxA.fillStyle = `rgb(${v + 18},${Math.round(v * 0.8)},${Math.round(v * 0.55)})`;
    ctxA.fillRect(x, 0, 2, size);
    const bv = 75 + Math.floor(h * 120);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(x, 0, 2, size);
  }
  return {
    map: makeTex(cA, { repeatX: 2, repeatY: 3, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 2, repeatY: 3, srgb: false }),
  };
}


function buildConcretePair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x * 0.06, y * 0.06, 4, 881);
      const pit = fbm(x * 0.24, y * 0.24, 2, 991);
      const seam = (y % 64 < 2) ? -22 : 0;
      const base = 132 + (n - 0.5) * 34 + (pit < 0.26 ? -18 : 0) + seam;
      const i = (y * size + x) * 4;
      imgA.data[i]     = Math.max(0, Math.min(255, base * 0.99));
      imgA.data[i + 1] = Math.max(0, Math.min(255, base * 0.99));
      imgA.data[i + 2] = Math.max(0, Math.min(255, base * 1.01));
      imgA.data[i + 3] = 255;
      const b = Math.max(0, Math.min(255, 130 + (n - 0.5) * 80 + (pit < 0.26 ? -40 : 0) + seam * 2));
      imgB.data[i] = imgB.data[i + 1] = imgB.data[i + 2] = b;
      imgB.data[i + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  // Subtle rebar/formwork tie-holes
  ctxA.fillStyle = 'rgba(42,44,46,0.45)';
  for (let row = 32; row < size; row += 64) {
    for (let col = 32; col < size; col += 64) {
      ctxA.beginPath(); ctxA.arc(col, row, 2.5, 0, Math.PI * 2); ctxA.fill();
    }
  }
  return {
    map: makeTex(cA, { repeatX: 2, repeatY: 2, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 2, repeatY: 2, srgb: false }),
  };
}


function buildPlasterPair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = fbm(x * 0.035, y * 0.035, 4, 541);
      const n2 = fbm(x * 0.14, y * 0.14, 3, 619);
      const stain = Math.max(0, 1 - y / (size * 0.42)) * 18;
      const crack = Math.abs(fbm(x * 0.08, y * 0.08, 3, 733) - 0.5) < 0.012 ? -28 : 0;
      const base = 166 + (n1 - 0.5) * 44 + (n2 - 0.5) * 20 - stain + crack;
      const i = (y * size + x) * 4;
      imgA.data[i] = Math.max(0, Math.min(255, base * 0.99));
      imgA.data[i + 1] = Math.max(0, Math.min(255, base * 0.96));
      imgA.data[i + 2] = Math.max(0, Math.min(255, base * 0.89));
      imgA.data[i + 3] = 255;
      const b = Math.max(0, Math.min(255, 130 + (n2 - 0.5) * 110 + crack * 2.5));
      imgB.data[i] = imgB.data[i + 1] = imgB.data[i + 2] = b;
      imgB.data[i + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  return {
    map: makeTex(cA, { repeatX: 2, repeatY: 2, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 2, repeatY: 2, srgb: false }),
  };
}

function buildSlateRoofPair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  ctxA.fillStyle = '#2d333b';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#606060';
  ctxB.fillRect(0, 0, size, size);
  const rows = 8, cols = 6;
  const rh = size / rows, cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const h = hash2(c + 11, r + 7, 919);
      const v = Math.round(52 + h * 26);
      const b = Math.round(v + 8 + h * 8);
      ctxA.fillStyle = `rgb(${v},${v + 3},${b})`;
      ctxA.fillRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 2);
      ctxA.fillStyle = 'rgba(18,20,24,0.45)';
      ctxA.fillRect(c * cw + off, (r + 1) * rh - 2, cw, 2);
      const bv = Math.round(135 + h * 50);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 3);
    }
  }
  return {
    map: makeTex(cA, { repeatX: 3, repeatY: 2, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 3, repeatY: 2, srgb: false }),
  };
}

function buildCheckerTilePair() {
  const size = 256;
  const cA = createCanvas(size), ctxA = cA.getContext('2d');
  const cB = createCanvas(size), ctxB = cB.getContext('2d');
  const cells = 8, step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const dark = (x + y) % 2 === 0;
      const g = hash2(x, y, 421) * 14;
      ctxA.fillStyle = dark
        ? `rgb(${44 + g},${46 + g},${48 + g})`
        : `rgb(${162 + g},${156 + g},${144 + g})`;
      ctxA.fillRect(x * step, y * step, step, step);
      ctxA.strokeStyle = 'rgba(26,24,22,0.55)';
      ctxA.lineWidth = 1.5;
      ctxA.strokeRect(x * step + 0.5, y * step + 0.5, step - 1, step - 1);
      ctxB.fillStyle = '#c8c8c8';
      ctxB.fillRect(x * step + 1, y * step + 1, step - 2, step - 2);
    }
  }
  return {
    map: makeTex(cA, { repeatX: 3, repeatY: 2, srgb: true }),
    bumpMap: makeTex(cB, { repeatX: 3, repeatY: 2, srgb: false }),
  };
}

let cached = null;

function buildFogBankTexture() {
  const c = createCanvas(256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  // Layered soft organic clouds for ground-hugging volumetric-style rolling fog
  const puffs = [
    [128, 128, 118, 0.42],
    [92, 112, 74, 0.32],
    [164, 138, 78, 0.30],
    [118, 156, 66, 0.28],
    [146, 98, 64, 0.26],
  ];
  for (const [x, y, r, a] of puffs) {
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(235,240,248,${a * 0.48})`);
    g.addColorStop(1, 'rgba(220,230,240,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function getWarPBR() {
  if (cached) return cached;
  cached = {
    terrain: buildTerrainPair(),
    wood: buildWoodPair(),
    stone: buildStonePair(),
    tile: buildTilePair(),
    burlap: buildBurlapPair(),
    rustedSteel: buildRustedSteelPair(),
    gunmetal: buildGunmetalPair(),
    asphalt: buildAsphaltPair(),
    bark: buildBarkPair(),
    concrete: buildConcretePair(),
    plaster: buildPlasterPair(),
    slateRoof: buildSlateRoofPair(),
    checkerTile: buildCheckerTilePair(),
    fogBank: buildFogBankTexture(),
  };
  return cached;
}

// Lightweight procedural outdoor PMREM environment map so PBR metals (gunmetal, brass, vehicles)
// catch realistic sky/horizon/ground specular highlights instead of rendering flat black!
export function createOutdoorEnvMap(renderer) {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0.0, '#4e637a');
    grad.addColorStop(0.36, '#8ea2b5');
    grad.addColorStop(0.50, '#cfd5d8');
    grad.addColorStop(0.58, '#5a584b');
    grad.addColorStop(1.0, '#2a2b27');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);
    // Warm sun specular highlight spot
    const sunGrad = ctx.createRadialGradient(184, 38, 2, 184, 38, 28);
    sunGrad.addColorStop(0, 'rgba(255,250,224,1)');
    sunGrad.addColorStop(0.4, 'rgba(255,232,176,0.55)');
    sunGrad.addColorStop(1, 'rgba(255,232,176,0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(140, 0, 90, 80);

    const eqTex = new THREE.CanvasTexture(c);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    if ('SRGBColorSpace' in THREE) eqTex.colorSpace = THREE.SRGBColorSpace;
    const rt = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    pmrem.dispose();
    return rt.texture;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// AAA visual cues: Heavy Painted Metal separation + Localized Surface Wear.
// Painted armor/panels stay opaque dielectric (metalness 0) with subtle roughness
// variation; exposed bare steel is truly metallic (0.88-0.95) with directional
// brushing. Chips, edge wear and seam grime concentrate at contact zones
// (lower edges, bumpers, grips, thresholds) while broad panels stay intact.
// ---------------------------------------------------------------------------
const WEAR_NOISE_GLSL = `
  varying vec3 vWearLocal;
  varying vec3 vWearNormal;
  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float wFbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * wNoise(p); p = p * 2.13 + vec2(5.2, 1.7); a *= 0.5; }
    return v;
  }
`;

export function applySurfaceWear(material, opts = {}) {
  if (!material || material.userData?.aaaWear) return material;
  const kind = opts.kind === 'steel' ? 'steel' : opts.kind === 'threshold' ? 'threshold' : 'paint';
  const wear = opts.wear ?? 1.0;
  material.userData = material.userData || {};
  material.userData.aaaWear = kind;
  if (kind === 'paint') {
    material.metalness = 0.0; // opaque non-metallic paint
    if (material.roughness < 0.5) material.roughness = 0.52;
  } else if (kind === 'steel') {
    material.metalness = Math.min(0.95, Math.max(0.88, opts.metalness ?? 0.91));
  }
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prev === 'function') prev(shader, renderer);
    shader.uniforms.uWearAmt = { value: wear };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWearLocal;\nvarying vec3 vWearNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWearLocal = position;\nvWearNormal = normal;');
    const isSteel = kind === 'steel';
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWearAmt;\n' + WEAR_NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Contact-zone weighting: lower portions, downward faces and vertical edges wear first
        float wLow = 1.0 - smoothstep(${kind === 'threshold' ? '0.05' : '-0.6'}, ${kind === 'threshold' ? '0.55' : '0.9'}, vWearLocal.y);
        float wDown = smoothstep(0.2, 0.9, -vWearNormal.y);
        float wSide = 1.0 - abs(vWearNormal.y);
        vec2 wUv = vWearLocal.xz * 1.7 + vWearLocal.xy * 1.1 + vWearLocal.zy * 0.9;
        float wChipN = wFbm(wUv * 3.1 + 2.0);
        float wFine = wNoise(wUv * 14.0);
        float wContact = clamp(0.25 + wLow * 0.55 + wDown * 0.3, 0.0, 1.0) * (0.55 + 0.45 * wSide);
        float wChip = smoothstep(0.60, 0.70, wChipN + wFine * 0.12) * wContact * uWearAmt;
        // Recessed seam grime: thin darker bands where panel seams / fasteners collect dirt
        float wSeam = 1.0 - smoothstep(0.0, 0.035, abs(fract(vWearLocal.x * 0.9 + vWearLocal.z * 0.7) - 0.5));
        float wGrime = smoothstep(0.55, 0.8, wFbm(wUv * 1.3 + 9.0)) * (0.35 + 0.65 * wLow) * uWearAmt;
        ${isSteel
          ? `// Brushed bare steel: fine directional streaks along local length
        float wBrush = wNoise(vec2((vWearLocal.x + vWearLocal.z) * 1.2, (vWearLocal.y + vWearLocal.x * 0.3) * 48.0));
        diffuseColor.rgb *= 0.90 + wBrush * 0.18;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.20, 0.11), wChip * 0.35);`
          : `// Chipped paint exposes lighter bare steel/primer underneath
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.44), wChip * 0.78);`}
        diffuseColor.rgb *= 1.0 - wGrime * 0.32 - wSeam * 0.10 * wLow;
        // Subtle broad-panel roughness variation (kept intact, never uniformly scratched)
        float wPanel = wFbm(wUv * 0.6 + 4.0);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (wPanel - 0.5) * 0.10, 0.04, 1.0);
        ${isSteel
          ? 'roughnessFactor = clamp(roughnessFactor + (wBrush - 0.5) * 0.16 + wChip * 0.18, 0.12, 0.85);'
          : 'roughnessFactor = mix(roughnessFactor, 0.42, wChip * 0.7);'}
        roughnessFactor = clamp(roughnessFactor + wGrime * 0.12, 0.04, 1.0);
      `)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        ${isSteel
          ? 'metalnessFactor = clamp(metalnessFactor - wChip * 0.12, 0.0, 1.0);'
          : (kind === 'threshold' ? '' : 'metalnessFactor = mix(metalnessFactor, 0.90, wChip * 0.85);')}
      `);
  };
  material.customProgramCacheKey = () => 'aaa-wear-' + kind;
  material.needsUpdate = true;
  return material;
}
