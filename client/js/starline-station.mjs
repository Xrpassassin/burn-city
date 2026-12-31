// Procedural Starline concourse. Four draws, no lights: the city sun lights the metal
// and the trim is emissive, so low-tier phones (iPhone 13) do not pay for extra lamps.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STARLINE_WALLET } from './starline-destinations.mjs';
import { starlineFloorEnabled,markStarlineFloor,starlineFloorMaterial } from './starline-floor-art.mjs';

function moved(THREE, geo, x, y, z) {
  geo.translate(x, y, z);
  return geo;
}

function paint(THREE, geo, hex) {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3), col = new THREE.Color(hex);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

function panelTexture(THREE, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 512;
  draw(canvas.getContext('2d'), canvas);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 2;
  return tex;
}

function signTexture(THREE) {
  return panelTexture(THREE, (g, canvas) => {
    g.fillStyle = '#071018';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#123044';
    g.fillRect(0, 0, canvas.width, 18);
    g.fillRect(0, canvas.height - 18, canvas.width, 18);
    g.fillStyle = '#8ef6ff';
    g.font = '700 92px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('STARLINE', canvas.width / 2, 230);
    g.fillStyle = '#ffb15a';
    g.font = '600 36px system-ui, sans-serif';
    g.fillText('ORBITAL CONCOURSE', canvas.width / 2, 300);
    g.fillStyle = '#9fd7e6';
    g.font = '28px system-ui, sans-serif';
    g.fillText(STARLINE_WALLET ? 'BURN  ·  MEME  ·  WALLET  ·  ITHREN  ·  SPACE' : 'BURN  ·  MEME  ·  ITHREN  ·  SPACE', canvas.width / 2, 380);
  });
}

function boardTexture(THREE, rows, classic = false) {
  return panelTexture(THREE, (g, canvas) => {
    g.fillStyle = '#07131c';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#0e3a4a';
    g.fillRect(0, 0, canvas.width, 78);
    g.fillStyle = '#d8fbff';
    g.font = '700 40px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(classic ? 'DEPARTURES' : 'ROUTES', 28, 52);
    if (classic) {   // ?starlinepods=0: the old timetable board
      g.fillStyle = '#ffb15a';
      g.font = '700 22px system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText('LIVE', canvas.width - 28, 48);
    }
    g.font = '600 18px system-ui, sans-serif';
    g.fillStyle = '#7f9eae';
    g.textAlign = 'left';
    g.fillText('GATE', 28, 118);
    g.fillText(classic ? 'DESTINATION' : 'WHERE', classic ? 110 : 120, 118);
    g.fillText('BODY', classic ? 300 : 320, 118);
    if (classic) { g.textAlign = 'right'; g.fillText('NEXT', canvas.width - 24, 118); }
    rows.slice(0, 8).forEach((row, i) => {
      const y = 168 + i * 40;
      g.fillStyle = i % 2 ? '#0c2230' : '#0a1b26';
      g.fillRect(16, y - 26, canvas.width - 32, 36);
      g.textAlign = 'left';
      g.fillStyle = '#ffb15a';
      g.font = '700 20px system-ui, sans-serif';
      g.fillText(row.gate || '—', 28, y);
      g.fillStyle = '#e7f7ff';
      g.font = '600 20px system-ui, sans-serif';
      g.fillText(row.name, classic ? 110 : 120, y);
      g.fillStyle = '#8ec9d6';
      g.font = '18px system-ui, sans-serif';
      g.fillText(String(row.place || '').slice(0, classic ? 16 : 18), classic ? 300 : 320, y);
      if (classic) {
        g.textAlign = 'right';
        g.fillStyle = '#9ef0c8';
        g.fillText(row.next || '', canvas.width - 24, y);
      }
    });
  });
}

export function buildStarlineStation(THREE, { rows = [], classic = false } = {}) {
  const root = new THREE.Group();
  root.name = 'starline-concourse';
  const metal = new THREE.MeshStandardMaterial({ color: 0x24384a, metalness: 0.62, roughness: 0.38 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x7ef6ff, toneMapped: false });
  const litMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const boxes = [];
  const lights = [];
  const floorArt=starlineFloorEnabled(new URLSearchParams(globalThis.location?.search??''));
  const add = (list, color, w, h, d, x, y, z) => {
    const geo = moved(THREE, new THREE.BoxGeometry(w, h, d), x, y, z);
    if (color) paint(THREE, geo, color);
    if(floorArt&&list===boxes)markStarlineFloor(THREE,geo,boxes.length===0);
    list.push(geo);
  };
  add(boxes, 0, 20, 0.32, 16, 0, 0.16, 0);
  add(boxes, 0, 0.45, 4.6, 0.45, -8.2, 2.3, -2);
  add(boxes, 0, 0.45, 4.6, 0.45, 8.2, 2.3, -2);
  add(boxes, 0, 18, 0.16, 10, 0, 4.55, -2);
  add(boxes, 0, 1.1, 0.7, 0.8, 7.4, 0.7, -5.2);
  add(boxes, 0, 0.7, 0.45, 0.7, 6.5, 0.55, -4.4);
  add(boxes, 0, 2.4, 0.28, 0.7, -6.2, 0.5, 3.2);
  add(boxes, 0, 0.28, 3.4, 0.28, -8.2, 2.6, 1.2);
  for (let i = -2; i <= 3; i++) add(boxes, 0, 0.28, 0.7, 0.28, i * 2.1, 0.5, 7.4);
  add(lights, 0x7ef6ff, 14, 0.06, 0.12, 0, 0.36, 6.2);
  add(lights, 0x7ef6ff, 14, 0.06, 0.12, 0, 0.36, -6.2);
  add(lights, 0xffb15a, 1.6, 0.05, 0.35, -2, 0.38, 2);
  add(lights, 0xffb15a, 1.6, 0.05, 0.35, 2, 0.38, 2);
  add(lights, 0x7ef6ff, 16, 0.06, 0.1, 0, 4.42, 2.6);
  add(lights, 0xffb15a, 0.18, 0.55, 0.18, 8.2, 4.7, -2);
  add(lights, 0x7ef6ff, 0.16, 2.2, 0.08, -8.2, 2.4, -1.7);
  add(lights, 0x7ef6ff, 0.16, 2.2, 0.08, 8.2, 2.4, -1.7);
  const ring = new THREE.TorusGeometry(2.15, 0.08, 6, 20);
  ring.translate(0, 2.35, -4.6);
  lights.push(paint(THREE, ring, 0x9af8ff));
  const structure = new THREE.Mesh(mergeGeometries(boxes, false), floorArt?starlineFloorMaterial(metal,globalThis.__city?.U):metal);
  structure.name='starline-structure';
  const trim = new THREE.Mesh(mergeGeometries(lights, false), litMat);
  structure.userData.noBatch = trim.userData.noBatch = 1;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.95), new THREE.MeshBasicMaterial({ map: signTexture(THREE), toneMapped: false }));
  sign.position.set(-8.15, 3.15, 1.45);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.3), new THREE.MeshBasicMaterial({ map: boardTexture(THREE, rows, classic), toneMapped: false }));
  board.position.set(4.6, 2.15, 4.4);
  root.add(structure, trim, sign, board);
  return {
    root, metal, glow, meshes: 4, lights: 0,
    tick(t) {
      const pulse = 0.72 + 0.28 * Math.sin(t * 2.2);
      litMat.color.setRGB(pulse, pulse, pulse);
      glow.color.setRGB(0.35 + 0.2 * pulse, 0.9, 1);
    },
  };
}
