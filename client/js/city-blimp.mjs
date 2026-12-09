import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { paintPlacement, useSkyline } from './infinicity-ads.mjs';

const assets = new URL('../assets/blimp/', import.meta.url);
export const BLIMP_POSTERS = Object.freeze([
  { file: 'street-level.webp', title: 'STREET LEVEL', focus: .51 },
  { file: 'xrpl-city.webp', title: 'XRPL CITY', focus: .50 },
  { file: 'orbital-frontier.webp', title: 'ORBITAL FRONTIER', focus: .44 },
].map(Object.freeze));
const W = 1024, H = 256;

export function coverCrop(width, height, targetWidth, targetHeight, focus = .5) {
  const aspect = targetWidth / targetHeight;
  const w = Math.min(width, height * aspect), h = Math.min(height, width / aspect);
  return [(width - w) / 2, (height - h) * THREE.MathUtils.clamp(focus, 0, 1), w, h];
}

function drawPanel(ctx, card, image, ad, logo) {
  ctx.fillStyle = '#13191f';
  ctx.fillRect(0, 0, W, H);
  if (image) {
    const left = ad ? 510 : 0;
    ctx.drawImage(image, ...coverCrop(image.naturalWidth, image.naturalHeight, W - left, H, card.focus), left, 0, W - left, H);
    const shade = ctx.createLinearGradient(left, 0, W, 0);
    shade.addColorStop(0, ad ? '#13191f' : '#080b11ee');
    shade.addColorStop(.5, ad ? '#13191f22' : '#080b1194');
    shade.addColorStop(1, '#07080a30');
    ctx.fillStyle = shade;
    ctx.fillRect(left, 0, W - left, H);
  }
  ctx.fillStyle = '#ffae59';
  ctx.fillRect(22, 22, 6, 212);
  ctx.textAlign = 'left';
  if (ad) {
    ctx.font = 'bold 27px system-ui, sans-serif';
    ctx.fillText('SPONSORED', 45, 57);
    ctx.fillStyle = '#fff0d7';
    ctx.font = '900 105px system-ui, sans-serif';
    ctx.fillText('$' + String(ad.ticker).slice(0, 9).toUpperCase(), 42, 167, logo ? 372 : 480);
    if (logo) ctx.drawImage(logo, 432, 87, 73, 73);
    ctx.fillStyle = '#ffae59';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('XRPBURN.COM', 45, 219);
    ctx.fillStyle = '#e9ffff'; ctx.fillText('ADVERTISE IN INFINICITY', 605, 219, 370);
  } else {
    ctx.fillStyle = '#fff1d9';
    ctx.font = '900 148px system-ui, sans-serif';
    ctx.strokeStyle = '#0b1015';
    ctx.lineWidth = 7;
    ctx.strokeText('BURN CITY', 42, 151, 945);
    ctx.fillText('BURN CITY', 42, 151, 945);
    ctx.fillStyle = '#ffae59';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.strokeText(card.title, 45, 216, 945);
    ctx.fillText(card.title, 45, 216, 460);
    ctx.fillStyle = '#fff1d9'; ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.strokeText('ADVERTISE IN INFINICITY', 510, 216, 476);
    ctx.fillText('ADVERTISE IN INFINICITY', 510, 216, 476);
  }
}

export function createCityBlimp({ scene, renderer, skyLight = () => 1, offXrpl = false }) {
  const group = new THREE.Group();
  group.name = 'Infinicity advertising blimp';
  scene.add(group);

  // Immediate lightweight fallback if the local GLB is loading or unavailable.
  const fallback = new THREE.Group();
  group.add(fallback);
  const metal = new THREE.MeshStandardMaterial({ color: 0x394656, metalness: .15, roughness: .78, emissive: 0x101820 });
  const part = (geo, x, y, z) => {
    const mesh = new THREE.Mesh(geo, metal);
    mesh.position.set(x, y, z);
    fallback.add(mesh);
    return mesh;
  };
  part(new THREE.SphereGeometry(1, 40, 24), 0, 0, 0).scale.set(26, 7.7, 7.7);
  part(new THREE.CapsuleGeometry(1.5, 6, 4, 12).rotateZ(Math.PI / 2), 3, -7.5, 0).scale.z = 1.4;
  part(new THREE.BoxGeometry(7, 5, .35), -21, 4, 0).rotation.z = -.2;
  part(new THREE.BoxGeometry(7, .35, 11), -21, 0, 0);

  const model = new GLTFLoader().loadAsync(new URL('modern-blimp.glb', assets).href).then(({ scene: ship }) => {
    const size = new THREE.Box3().setFromObject(ship).getSize(new THREE.Vector3());
    ship.scale.setScalar(52 / size.z);
    ship.rotation.y = Math.PI / 2; // the asset's +Z nose faces local +X
    ship.position.y = -.55;
    ship.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.material.color.setHex(0x6c7888);
      mesh.material.metalness = .12;
      mesh.material.emissive.setHex(0x131a24);
    });
    group.add(ship);
    fallback.visible = false;
    return true;
  }).catch(() => false);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const screen = new THREE.MeshBasicMaterial({ map, color: 0xbcbcbc, toneMapped: false });
  const frame = new THREE.MeshStandardMaterial({ color: 0x17191c, metalness: .2, roughness: .73 });
  const screenGeo = new THREE.PlaneGeometry(35.2, 8.8);
  const frameGeo = new THREE.BoxGeometry(35.7, 9.2, .29);
  const braceGeo = new THREE.BoxGeometry(.34, .38, 3.4);
  const markerGeo = new THREE.SphereGeometry(.16, 8, 6);
  const marker = new THREE.MeshBasicMaterial({ color: 0xffaa57, toneMapped: false });
  const panels = [];
  for (const side of [1, -1]) {
    const wing = new THREE.Group();
    wing.position.set(1, -5.35, side * 7.55);
    wing.rotation.y = side < 0 ? Math.PI : 0;
    group.add(wing);
    for (const x of [-10.5, 10.5]) {
      const brace = new THREE.Mesh(braceGeo, frame);
      brace.position.set(x, .69, -1.5);
      brace.rotation.x = .43;
      wing.add(brace);
    }
    const face = new THREE.Group();
    face.rotation.x = .57; // turn toward pedestrians rather than displaying edge-on above them
    wing.add(face);
    const glass = new THREE.Mesh(screenGeo, screen);
    glass.position.z = .36;
    face.add(new THREE.Mesh(frameGeo, frame), glass);
    for (const x of [-16.9, 16.9]) {
      const light = new THREE.Mesh(markerGeo, marker);
      light.position.set(x, -4.45, .42);
      face.add(light);
    }
    panels.push(glass);
  }

  let index = 0, sponsor = null, sponsorLogo = null;
  const images = []; let skyline;
  const redraw = () => {
    if (offXrpl) paintPlacement(ctx, W, H, { skyline });
    else drawPanel(ctx, BLIMP_POSTERS[index], images[index], sponsor, sponsorLogo);
    map.needsUpdate = true;
  };
  if (offXrpl) useSkyline(im => { skyline = im; redraw(); });
  else for (const [i, card] of BLIMP_POSTERS.entries()) {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => { images[i] = image; if (i === index) redraw(); };
    image.src = new URL(card.file, assets).href;
  }
  redraw();

  function update(t) {
    const a = t * .035; // existing orbit/altitude; align nose with direction of travel
    group.position.set(Math.cos(a) * 120, 170 + Math.sin(t * .3) * 4, Math.sin(a) * 120);
    group.rotation.y = -a - Math.PI / 2;
    const i = Math.floor(Math.max(0, t) / 12) % BLIMP_POSTERS.length;
    if (!offXrpl && i !== index) { index = i; redraw(); }
    marker.color.setHex(skyLight() < .45 ? 0xffae59 : 0xb77c42);
  }
  function setSponsor(ad, logo) {
    if (offXrpl) return;
    sponsor = ad;
    sponsorLogo = logo || null;
    redraw();
  }
  update(0);
  return { group, model, panels, update, setSponsor };
}
