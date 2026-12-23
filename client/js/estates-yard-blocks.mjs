// Minecraft-style voxel block builder for Estates yards AND estate interiors.
//
// Standalone, modular: nothing else imports this yet. Mount it with
//   const builder = await mountEstateBlockBuilder({ container, propertyId, zone, token, isOwner });
// and call builder.dispose() when done. Uses the vendored Three.js via the page import map ("three") unless a THREE
// namespace is passed in. Server API: /api/estates/blocks (server/estate-yard-blocks.js).
//
// Rendering: one THREE.InstancedMesh per block type with crisp procedural 16x16 pixel-art canvas textures (no downloads),
// so a full 512-block zone renders in well under 20 draw calls, including on phones.

export const BLOCK_CATALOG = Object.freeze([
  { id: 'grass', label: 'Grass', category: 'nature' },
  { id: 'dirt', label: 'Dirt', category: 'nature' },
  { id: 'leaves', label: 'Leaves', category: 'nature' },
  { id: 'water_tile', label: 'Water', category: 'nature' },
  { id: 'stone', label: 'Stone', category: 'stone' },
  { id: 'cobblestone', label: 'Cobblestone', category: 'stone' },
  { id: 'brick', label: 'Brick', category: 'stone' },
  { id: 'sandstone', label: 'Sandstone', category: 'stone' },
  { id: 'oak_planks', label: 'Oak Planks', category: 'wood' },
  { id: 'dark_wood', label: 'Dark Wood', category: 'wood' },
  { id: 'concrete_white', label: 'White Concrete', category: 'modern' },
  { id: 'concrete_dark', label: 'Dark Concrete', category: 'modern' },
  { id: 'glass', label: 'Glass', category: 'modern' },
  { id: 'glow_amber', label: 'Amber Glow', category: 'modern' },
  { id: 'neon_cyan', label: 'Cyan Neon', category: 'modern' },
  { id: 'neon_magenta', label: 'Magenta Neon', category: 'modern' },
  { id: 'metal_plate', label: 'Metal Plate', category: 'modern' },
  { id: 'carpet_red', label: 'Red Carpet', category: 'interior' },
  { id: 'tile_marble', label: 'Marble Tile', category: 'interior' }
]);
export const BLOCK_CATEGORIES = Object.freeze([
  { id: 'nature', label: 'Nature' }, { id: 'stone', label: 'Stone & Brick' }, { id: 'wood', label: 'Wood' },
  { id: 'modern', label: 'Modern & Neon' }, { id: 'interior', label: 'Interior' }
]);
const BLOCK_BY_ID = new Map(BLOCK_CATALOG.map(b => [b.id, b]));
export const DEFAULT_HOTBAR = Object.freeze(['grass', 'dirt', 'stone', 'cobblestone', 'oak_planks', 'brick', 'glass', 'glow_amber', 'neon_cyan']);

const key3 = (x, y, z) => x + ',' + y + ',' + z;

// ---------------------------------------------------------------- procedural pixel-art textures

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
}
function noiseFill(ctx, base, variants, rand) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const r = rand();
    ctx.fillStyle = r < 0.55 ? base : variants[Math.floor(rand() * variants.length)];
    ctx.fillRect(x, y, 1, 1);
  }
}
function px(ctx, x, y, color, w = 1, h = 1) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }

const PAINTERS = {
  grass(ctx, face, r) {
    if (face === 'bottom') return noiseFill(ctx, '#7a5230', ['#6b4628', '#8a5e38', '#5e3d22'], r);
    noiseFill(ctx, '#5fae3c', ['#539c34', '#6cbf47', '#4a8f2e', '#74c950'], r);
    if (face === 'side') { for (let x = 0; x < 16; x++) { const d = 3 + Math.floor(r() * 3); for (let y = 0; y < d; y++) px(ctx, x, y, y === d - 1 ? '#4a8f2e' : (r() < 0.5 ? '#5fae3c' : '#6cbf47')); for (let y = d; y < 16; y++) px(ctx, x, y, r() < 0.6 ? '#7a5230' : '#6b4628'); } }
  },
  dirt(ctx, face, r) { noiseFill(ctx, '#7a5230', ['#6b4628', '#8a5e38', '#5e3d22', '#946640'], r); },
  leaves(ctx, face, r) { noiseFill(ctx, '#3d7a2a', ['#2f6420', '#4a8f33', '#356e24', '#54993a'], r); for (let i = 0; i < 10; i++) px(ctx, Math.floor(r() * 16), Math.floor(r() * 16), '#244d18'); },
  water_tile(ctx, face, r) { noiseFill(ctx, '#2f6fd6', ['#2a64c4', '#3a7be0', '#346fd0'], r); for (let y = 2; y < 16; y += 4) for (let x = 0; x < 16; x++) if ((x + y) % 5 < 3) px(ctx, x, y, '#5a95ee'); },
  stone(ctx, face, r) { noiseFill(ctx, '#8a8a8a', ['#7d7d7d', '#969696', '#747474', '#a0a0a0'], r); },
  cobblestone(ctx, face, r) {
    px(ctx, 0, 0, '#5a5a5a', 16, 16);
    const stones = [[0, 0, 7, 5], [8, 0, 8, 6], [0, 6, 5, 5], [6, 7, 6, 4], [13, 7, 3, 5], [0, 12, 8, 4], [9, 12, 7, 4]];
    for (const [x, y, w, h] of stones) { const c = ['#8c8c8c', '#7a7a7a', '#999999', '#828282'][Math.floor(r() * 4)]; px(ctx, x, y, c, w - 1, h - 1); px(ctx, x, y, shade(c, 0.18), w - 1, 1); }
  },
  brick(ctx, face, r) {
    px(ctx, 0, 0, '#b9b0a6', 16, 16);
    for (let row = 0; row < 4; row++) { const y = row * 4; const off = row % 2 ? 4 : 0; for (let x = -off; x < 16; x += 8) { const c = r() < 0.5 ? '#9c4a34' : '#a8543b'; px(ctx, x, y, c, 7, 3); px(ctx, x, y, shade(c, 0.12), 7, 1); } }
  },
  sandstone(ctx, face, r) { noiseFill(ctx, '#dccb92', ['#d3c188', '#e4d49e', '#cdbb80'], r); for (const y of [0, 5, 11, 15]) for (let x = 0; x < 16; x++) px(ctx, x, y, '#c2af74'); },
  oak_planks(ctx, face, r) {
    noiseFill(ctx, '#b08a50', ['#a6804a', '#ba945a', '#9f7844'], r);
    for (const y of [3, 7, 11, 15]) for (let x = 0; x < 16; x++) px(ctx, x, y, '#7d5e33');
    px(ctx, 4, 0, '#7d5e33', 1, 3); px(ctx, 11, 4, '#7d5e33', 1, 3); px(ctx, 6, 8, '#7d5e33', 1, 3); px(ctx, 13, 12, '#7d5e33', 1, 3);
  },
  dark_wood(ctx, face, r) {
    noiseFill(ctx, '#4a3322', ['#412c1d', '#543a27', '#3a2719'], r);
    for (const y of [3, 7, 11, 15]) for (let x = 0; x < 16; x++) px(ctx, x, y, '#2c1d12');
    px(ctx, 5, 0, '#2c1d12', 1, 3); px(ctx, 12, 4, '#2c1d12', 1, 3); px(ctx, 3, 8, '#2c1d12', 1, 3); px(ctx, 9, 12, '#2c1d12', 1, 3);
  },
  concrete_white(ctx, face, r) { noiseFill(ctx, '#e6e6e2', ['#dededa', '#eeeeea', '#d8d8d4'], r); },
  concrete_dark(ctx, face, r) { noiseFill(ctx, '#34363a', ['#2d2f33', '#3c3e43', '#292b2e'], r); },
  glass(ctx, face, r) { ctx.clearRect(0, 0, 16, 16); px(ctx, 0, 0, '#d8f1fb', 16, 1); px(ctx, 0, 15, '#d8f1fb', 16, 1); px(ctx, 0, 0, '#d8f1fb', 1, 16); px(ctx, 15, 0, '#d8f1fb', 1, 16); for (let i = 0; i < 5; i++) px(ctx, 3 + i, 7 - i, '#eaf8ff'); for (let i = 0; i < 3; i++) px(ctx, 9 + i, 12 - i, '#eaf8ff'); },
  glow_amber(ctx, face, r) { noiseFill(ctx, '#ffb53a', ['#ffc65c', '#f2a62c', '#ffd27a'], r); px(ctx, 4, 4, '#ffe6a8', 8, 8); px(ctx, 6, 6, '#fff4d6', 4, 4); },
  neon_cyan(ctx, face, r) { px(ctx, 0, 0, '#0e2a33', 16, 16); px(ctx, 1, 1, '#19d3e6', 14, 14); px(ctx, 3, 3, '#7ff3ff', 10, 10); px(ctx, 6, 6, '#d8feff', 4, 4); },
  neon_magenta(ctx, face, r) { px(ctx, 0, 0, '#2e0e2a', 16, 16); px(ctx, 1, 1, '#e63ac8', 14, 14); px(ctx, 3, 3, '#ff7fe6', 10, 10); px(ctx, 6, 6, '#ffd8f8', 4, 4); },
  metal_plate(ctx, face, r) { noiseFill(ctx, '#9aa3ad', ['#939ca6', '#a3acb6'], r); px(ctx, 0, 0, '#bcc4cc', 16, 1); px(ctx, 0, 0, '#bcc4cc', 1, 16); px(ctx, 0, 15, '#6d757e', 16, 1); px(ctx, 15, 0, '#6d757e', 1, 16); for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) { px(ctx, x, y, '#5b636b'); px(ctx, x, y - 0, '#c9d0d7'); } px(ctx, 7, 0, '#7d868f', 1, 16); },
  carpet_red(ctx, face, r) { noiseFill(ctx, '#a3222a', ['#97202a', '#b02730', '#8e1c24'], r); if (face !== 'top' && face !== 'bottom') { px(ctx, 0, 0, '#7a161d', 16, 2); } },
  tile_marble(ctx, face, r) { noiseFill(ctx, '#eceae4', ['#e4e2dc', '#f3f1eb'], r); for (let i = 0; i < 14; i++) { let x = Math.floor(r() * 16), y = Math.floor(r() * 16); for (let s = 0; s < 4; s++) { px(ctx, x, y, '#b9b6ae'); x = (x + 1) % 16; if (r() < 0.5) y = (y + 1) % 16; } } for (let i = 0; i < 16; i++) { px(ctx, i, 0, '#cfccc4'); px(ctx, 0, i, '#cfccc4'); } }
};

export function paintBlockTexture(canvas, blockId, face = 'side') {
  canvas.width = 16; canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const painter = PAINTERS[blockId] || PAINTERS.stone;
  let seed = 7; for (const ch of blockId + face) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  painter(ctx, face, rng(seed));
  return canvas;
}

const FACE_OF_MATERIAL = ['side', 'side', 'top', 'bottom', 'side', 'side'];   // BoxGeometry material order: +x -x +y -y +z -z

// One 48x16 atlas per block type: [side | top | bottom]. A single texture + single material per type means each
// InstancedMesh is exactly one draw call (a 6-material cube would cost six).
export const ATLAS_FACE_TILE = Object.freeze({ side: 0, top: 1, bottom: 2 });
export function createBlockTextureSet(THREE, blockId, doc = document) {
  const atlas = doc.createElement('canvas'); atlas.width = 48; atlas.height = 16;
  const actx = atlas.getContext('2d'); actx.imageSmoothingEnabled = false;
  for (const [face, tile] of Object.entries(ATLAS_FACE_TILE)) {
    const c = doc.createElement('canvas'); paintBlockTexture(c, blockId, face);
    actx.drawImage(c, tile * 16, 0);
  }
  const t = new THREE.CanvasTexture(atlas);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  t.name = 'estate-block-' + blockId + '-atlas';
  // Back-compat views for callers that expect per-face textures: the atlas itself.
  return { atlas: t, side: t, top: t, bottom: t };
}

// Shared cube geometry whose UVs point each face at its atlas tile.
export function createAtlasCubeGeometry(THREE, inset = 0) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const uv = g.attributes.uv;
  const tiles = [0, 0, 1, 2, 0, 0];   // BoxGeometry face order: +x -x +y -y +z -z
  const pad = inset / 16;
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    const u = pad + uv.getX(k) * (1 - 2 * pad);
    uv.setX(k, (tiles[f] + u) / 3);
    uv.setY(k, pad + uv.getY(k) * (1 - 2 * pad));
  }
  uv.needsUpdate = true;
  return g;
}

function makeBlockMaterial(THREE, blockId, atlas) {
  const transparent = blockId === 'glass' || blockId === 'water_tile';
  const glow = blockId === 'glow_amber' || blockId === 'neon_cyan' || blockId === 'neon_magenta';
  const m = new THREE.MeshLambertMaterial({ map: atlas, transparent, opacity: blockId === 'glass' ? 0.55 : (blockId === 'water_tile' ? 0.75 : 1), depthWrite: !transparent, alphaTest: blockId === 'glass' ? 0.05 : 0 });
  if (glow) { m.emissive = new THREE.Color(blockId === 'glow_amber' ? 0xffa020 : blockId === 'neon_cyan' ? 0x18c8dc : 0xd830b8); m.emissiveMap = atlas; m.emissiveIntensity = 0.85; }
  m.name = 'estate-block-' + blockId;
  return m;
}

// ---------------------------------------------------------------- instanced renderer

export function blockCenter(cellModel, gx, gy, gz) {
  return cellModel === 'center' ? [gx, gy + 0.5, gz] : [gx + 0.5, gy + 0.5, gz + 0.5];
}

export function createEstateBlockRenderer({ THREE, parent, capacity = 512, doc = document }) {
  const geometry = createAtlasCubeGeometry(THREE);
  const group = new THREE.Group(); group.name = 'estate-voxel-blocks'; parent.add(group);
  const meshes = new Map();        // block type -> InstancedMesh
  const instanceCells = new Map(); // block type -> [cellKey]
  const cells = new Map();         // cellKey -> {gx,gy,gz,block,mediaId}
  const resources = [];
  let cellModel = 'corner';
  const matrix = new THREE.Matrix4();

  function meshFor(type) {
    if (meshes.has(type)) return meshes.get(type);
    const tex = createBlockTextureSet(THREE, type, doc);
    const mats = makeBlockMaterial(THREE, type, tex.atlas);
    resources.push(tex.atlas, mats);
    const mesh = new THREE.InstancedMesh(geometry, mats, capacity);
    mesh.name = 'estate-blocks:' + type;
    mesh.count = 0;
    mesh.userData.blockType = type;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.set(type, mesh); instanceCells.set(type, []);
    return mesh;
  }

  function rebuild() {
    const byType = new Map();
    for (const c of cells.values()) { if (!byType.has(c.block)) byType.set(c.block, []); byType.get(c.block).push(c); }
    for (const [type, mesh] of meshes) if (!byType.has(type)) { mesh.count = 0; instanceCells.set(type, []); }
    for (const [type, list] of byType) {
      const mesh = meshFor(type);
      const keys = [];
      list.forEach((c, i) => {
        const [x, y, z] = blockCenter(cellModel, c.gx, c.gy, c.gz);
        matrix.makeTranslation(x, y, z);
        mesh.setMatrixAt(i, matrix);
        keys.push(key3(c.gx, c.gy, c.gz));
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
      instanceCells.set(type, keys);
    }
  }

  return {
    group,
    get size() { return cells.size; },
    get drawCalls() { let n = 0; for (const m of meshes.values()) if (m.count > 0) n++; return n; },
    has: (gx, gy, gz) => cells.has(key3(gx, gy, gz)),
    get: (gx, gy, gz) => cells.get(key3(gx, gy, gz)) || null,
    list: () => [...cells.values()].map(c => ({ ...c })),
    columnTop(gx, gz) { let top = -1; for (const c of cells.values()) if (c.gx === gx && c.gz === gz && c.gy > top) top = c.gy; return top; },
    setCellModel(m) { cellModel = m === 'center' ? 'center' : 'corner'; rebuild(); },
    setBlocks(list) {
      cells.clear();
      for (const b of Array.isArray(list) ? list : []) if (b && BLOCK_BY_ID.has(b.block)) cells.set(key3(b.gx, b.gy, b.gz), { gx: b.gx, gy: b.gy, gz: b.gz, block: b.block, mediaId: b.mediaId || null });
      rebuild();
    },
    raycastTargets: () => [...meshes.values()].filter(m => m.count > 0),
    cellFromHit(hit) {
      const type = hit.object.userData.blockType;
      const k = instanceCells.get(type)?.[hit.instanceId];
      return k ? cells.get(k) || null : null;
    },
    dispose() {
      for (const m of meshes.values()) { m.removeFromParent(); m.dispose?.(); }
      meshes.clear(); instanceCells.clear(); cells.clear();
      for (const r of resources) r.dispose?.();
      geometry.dispose();
      group.removeFromParent();
    }
  };
}

// ---------------------------------------------------------------- mount API

const STYLE = '<style>'
  + '.eyb{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:420px;box-sizing:border-box;background:#0f1418;color:#f4ecd9;font:14px system-ui,sans-serif;overflow:hidden;-webkit-user-select:none;user-select:none}'
  + '.eyb *{box-sizing:border-box}'
  + '.eyb-top{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px;background:#171d22;border-bottom:1px solid #3a3327}'
  + '.eyb button{min-width:44px;min-height:44px;padding:6px 10px;color:inherit;background:#2c3530;border:1px solid #786a53;border-radius:8px;font:inherit;cursor:pointer;touch-action:manipulation}'
  + '.eyb button:disabled{opacity:.4;cursor:default}'
  + '.eyb button[aria-pressed="true"]{background:#6b4a1e;border-color:#e0b25e}'
  + '.eyb-seg{display:flex;gap:4px}'
  + '.eyb-title{font-weight:700;margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:40%}'
  + '.eyb-stage{position:relative;flex:1;min-height:200px}'
  + '.eyb canvas.eyb-gl{display:block;width:100%;height:100%;touch-action:none;outline:none}'
  + '.eyb-status{position:absolute;left:8px;top:8px;max-width:calc(100% - 16px);padding:6px 10px;border-radius:8px;background:#000a;font-size:13px;pointer-events:none}'
  + '.eyb-status[data-kind="error"]{background:#5a1d1dcc}'
  + '.eyb-count{position:absolute;right:8px;top:8px;padding:4px 8px;border-radius:8px;background:#000a;font-size:12px;pointer-events:none}'
  + '.eyb-cross{position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;pointer-events:none;opacity:.55}'
  + '.eyb-cross:before,.eyb-cross:after{content:"";position:absolute;background:#fff}'
  + '.eyb-cross:before{left:6px;top:0;width:2px;height:14px}.eyb-cross:after{top:6px;left:0;height:2px;width:14px}'
  + '.eyb-bottom{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;padding:6px;background:#171d22;border-top:1px solid #3a3327}'
  + '.eyb-hotbar{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;padding:4px;background:#0a0d10;border:2px solid #4a4438;border-radius:8px}'
  + '.eyb-slot{position:relative;width:46px;height:46px;min-width:44px;min-height:44px;padding:3px!important;background:#23282c!important;border:2px solid #555!important;border-radius:4px!important}'
  + '.eyb-slot[aria-pressed="true"]{border-color:#ffffff!important;box-shadow:0 0 0 2px #ffd36b}'
  + '.eyb-slot canvas,.eyb-inv-item canvas{width:36px;height:36px;image-rendering:pixelated;display:block;margin:auto;pointer-events:none}'
  + '.eyb-slot small{position:absolute;right:2px;bottom:0;font-size:10px;color:#ddd;text-shadow:1px 1px #000}'
  + '.eyb-tools{display:flex;flex-wrap:wrap;gap:4px;justify-content:center}'
  + '.eyb-inv{position:absolute;inset:0;background:#000a;display:flex;align-items:center;justify-content:center;padding:8px;z-index:5}'
  + '.eyb-inv[hidden]{display:none}'
  + '.eyb-inv-panel{width:min(560px,100%);max-height:100%;overflow:auto;background:#1d2328;border:2px solid #786a53;border-radius:12px;padding:10px}'
  + '.eyb-inv-panel header{display:flex;align-items:center;gap:8px;margin-bottom:8px}.eyb-inv-panel header strong{flex:1;font-size:17px}'
  + '.eyb-tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}'
  + '.eyb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px}'
  + '.eyb-inv-item{display:flex;flex-direction:column;align-items:center;gap:2px;min-height:70px;padding:6px 4px!important}'
  + '.eyb-inv-item span{font-size:12px;text-align:center}'
  + '.eyb-hint{margin:8px 0 0;font-size:12px;color:#cfc6b0}'
  + '</style>';

function el(tag, attrs = {}, html = '') { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (html) n.innerHTML = html; return n; }
function iconCanvas(blockId) { const c = document.createElement('canvas'); paintBlockTexture(c, blockId, 'side'); if (blockId === 'grass') paintBlockTexture(c, 'grass', 'top'); return c; }

const ERROR_TEXT = {
  outside_yard: 'That spot is outside your yard (or on the house).',
  outside_interior: 'That spot is outside the room.',
  blocks_entrance: 'Keep the doorway and entry clear.',
  height_out_of_bounds: 'Too high to build here.',
  block_limit_reached: 'Block limit reached (512).',
  not_owner: 'Only the current owner can build here.',
  sign_in_required: 'Sign in to build.',
  blocks_revision_conflict: 'Someone changed this build. Reloaded.',
  nothing_to_undo: 'Nothing to undo.',
  nothing_to_redo: 'Nothing to redo.'
};

export async function mountEstateBlockBuilder(options = {}) {
  const { container, propertyId } = options;
  if (!container) throw new TypeError('container is required');
  if (!propertyId) throw new TypeError('propertyId is required');
  const THREE = options.THREE || await import('three');
  const apiBase = (options.apiBase || '').replace(/\/$/, '');
  const fetchFn = options.fetch || ((...a) => fetch(...a));
  const editable = options.isOwner !== false && !!options.token;
  let zone = options.zone === 'interior' ? 'interior' : 'yard';

  const root = el('div', { class: 'eyb', 'data-eyb-mode': editable ? 'owner' : 'visitor', 'data-zone': zone });
  root.innerHTML = STYLE
    + '<div class="eyb-top">'
    + '<span class="eyb-title">Block Builder</span>'
    + (options.showZoneSwitcher === false ? '' : '<div class="eyb-seg" role="group" aria-label="Zone"><button type="button" data-eyb="zone-yard" aria-pressed="true">Yard</button><button type="button" data-eyb="zone-interior" aria-pressed="false">Interior</button></div>')
    + (editable ? '<div class="eyb-seg" role="group" aria-label="Tool"><button type="button" data-eyb="mode-place" aria-pressed="true">Place</button><button type="button" data-eyb="mode-break" aria-pressed="false">Break</button></div>' : '')
    + '</div>'
    + '<div class="eyb-stage"><canvas class="eyb-gl" tabindex="0" aria-label="3D block builder. Tap a block face or the ground to build."></canvas>'
    + '<div class="eyb-cross" aria-hidden="true"></div>'
    + '<div class="eyb-status" role="status" aria-live="polite" data-eyb="status"></div><div class="eyb-count" data-eyb="count"></div>'
    + '<div class="eyb-inv" data-eyb="inventory" hidden role="dialog" aria-label="Block inventory"><div class="eyb-inv-panel"><header><strong>Block Inventory</strong><button type="button" data-eyb="inv-close">Close</button></header>'
    + '<div class="eyb-tabs" role="tablist"></div><div class="eyb-grid" data-eyb="inv-grid"></div>'
    + '<p class="eyb-hint">Pick a block to put it in the selected hotbar slot (<span data-eyb="slot-label">1</span>).</p></div></div>'
    + '</div>'
    + (editable
      ? '<div class="eyb-bottom"><div class="eyb-hotbar" role="toolbar" aria-label="Block hotbar"></div><div class="eyb-tools">'
        + '<button type="button" data-eyb="inventory-open" aria-label="Open block inventory">Blocks</button>'
        + '<button type="button" data-eyb="undo" aria-label="Undo" title="Undo">↶</button>'
        + '<button type="button" data-eyb="redo" aria-label="Redo" title="Redo">↷</button>'
        + '<button type="button" data-eyb="clear">Clear</button>'
        + '</div></div>'
      : '<div class="eyb-bottom"><span data-eyb="visitor-note">Viewing blocks (read only)</span></div>');
  container.appendChild(root);
  const q = name => root.querySelector('[data-eyb="' + name + '"]');
  const canvas = root.querySelector('canvas.eyb-gl');

  // ---- state
  const state = {
    blocks: [], layout: null, revision: 0, undoDepth: 0, redoDepth: 0, maxBlocks: 512,
    hotbar: [...DEFAULT_HOTBAR], selected: 0, tool: 'place', clearArmed: 0, busy: false, disposed: false
  };
  const listeners = new Set();
  const emit = () => { for (const fn of listeners) try { fn(api.state()); } catch {} };

  function status(text, kind = 'info') { const s = q('status'); s.textContent = text || ''; s.dataset.kind = kind; }
  function updateCount() { q('count').textContent = state.blocks.length + ' / ' + state.maxBlocks + ' blocks · ' + (zone === 'yard' ? 'Yard' : 'Interior'); }

  // ---- three
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fc4ea);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a5040, 1.0));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.1); sun.position.set(12, 24, 8); scene.add(sun);
  const blocks = createEstateBlockRenderer({ THREE, parent: scene });

  const groundGroup = new THREE.Group(); groundGroup.name = 'estate-blocks-ground'; scene.add(groundGroup);
  let groundMesh = null, reservedMesh = null;
  const groundDisposables = [];
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002), ghostMat);
  const ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(ghost.geometry), new THREE.LineBasicMaterial({ color: 0x111111 }));
  ghost.add(ghostEdges); ghost.visible = false; ghost.name = 'estate-blocks-ghost'; scene.add(ghost);

  const orbit = { target: new THREE.Vector3(0, 0.5, 0), yaw: Math.PI * 0.25, pitch: 0.72, dist: 22 };
  function applyCamera() {
    const cp = Math.cos(orbit.pitch);
    camera.position.set(orbit.target.x + orbit.dist * cp * Math.sin(orbit.yaw), orbit.target.y + orbit.dist * Math.sin(orbit.pitch), orbit.target.z + orbit.dist * cp * Math.cos(orbit.yaw));
    camera.lookAt(orbit.target);
    requestRender();
  }
  let renderQueued = false;
  function requestRender() {
    if (renderQueued || state.disposed) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; if (!state.disposed) renderer.render(scene, camera); });
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    requestRender();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(canvas); else window.addEventListener('resize', resize);

  function clearGround() {
    for (const o of [...groundGroup.children]) o.removeFromParent();
    while (groundDisposables.length) groundDisposables.pop().dispose?.();
    groundMesh = null; reservedMesh = null;
  }

  function buildGround() {
    clearGround();
    const lay = state.layout; if (!lay) return;
    const model = lay.cellModel;
    const cells = lay.cells || [];
    const reserved = new Set((lay.reserved || []).map(([x, z]) => x + ':' + z));
    const geo = createAtlasCubeGeometry(THREE); geo.scale(1, 0.2, 1);
    groundDisposables.push(geo);
    const grassTex = createBlockTextureSet(THREE, zone === 'yard' ? 'grass' : 'oak_planks');
    const floorMat = new THREE.MeshLambertMaterial({ map: grassTex.atlas });
    const sideMat = floorMat;
    groundDisposables.push(grassTex.top, grassTex.side, grassTex.bottom, floorMat, sideMat);
    const floorCells = cells.filter(([x, z]) => !reserved.has(x + ':' + z));
    groundMesh = new THREE.InstancedMesh(geo, floorMat, Math.max(1, floorCells.length));
    groundMesh.name = 'estate-blocks-floor';
    const m = new THREE.Matrix4();
    const keys = [];
    floorCells.forEach(([x, z], i) => { const [cx, , cz] = blockCenter(model, x, 0, z); m.makeTranslation(cx, -0.1, cz); groundMesh.setMatrixAt(i, m); keys.push([x, z]); });
    groundMesh.count = floorCells.length;
    groundMesh.userData.cells = keys;
    groundMesh.instanceMatrix.needsUpdate = true;
    groundGroup.add(groundMesh);
    if (reserved.size) {
      const rgeo = new THREE.BoxGeometry(1, 0.22, 1);
      const rmat = new THREE.MeshLambertMaterial({ color: 0xd8b36a });
      groundDisposables.push(rgeo, rmat);
      reservedMesh = new THREE.InstancedMesh(rgeo, rmat, reserved.size);
      reservedMesh.name = 'estate-blocks-entrance-pad';
      [...reserved].forEach((k, i) => { const [x, z] = k.split(':').map(Number); const [cx, , cz] = blockCenter(model, x, 0, z); m.makeTranslation(cx, -0.1, cz); reservedMesh.setMatrixAt(i, m); });
      reservedMesh.instanceMatrix.needsUpdate = true;
      groundGroup.add(reservedMesh);
    }
    // frame camera on layout bounds
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of cells) { const [cx, , cz] = blockCenter(model, x, 0, z); minX = Math.min(minX, cx); maxX = Math.max(maxX, cx); minZ = Math.min(minZ, cz); maxZ = Math.max(maxZ, cz); }
    if (!Number.isFinite(minX)) { minX = maxX = minZ = maxZ = 0; }
    orbit.target.set((minX + maxX) / 2, 0.5, (minZ + maxZ) / 2);
    const span = Math.max(maxX - minX, maxZ - minZ, 6);
    orbit.dist = zone === 'yard' ? Math.max(14, Math.min(span * 0.62, 22)) : span * 1.25;
    orbit.pitch = zone === 'yard' ? 0.72 : 0.62;
    if (zone === "interior") { orbit.yaw = 0; }   // look from the front door side (+z)
    else orbit.yaw = Math.PI * 0.25;
    scene.background = new THREE.Color(zone === 'yard' ? 0x8fc4ea : 0x2a2622);
    applyCamera();
  }

  // ---- layout helpers
  const cellSet = () => new Set((state.layout?.cells || []).map(([x, z]) => x + ':' + z));
  const reservedSet = () => new Set((state.layout?.reserved || []).map(([x, z]) => x + ':' + z));
  function cellProblem(gx, gy, gz) {
    const maxGy = state.layout?.maxGy ?? 7;
    if (gy < 0 || gy > maxGy) return 'height_out_of_bounds';
    const k = gx + ':' + gz;
    if (zone === 'interior' && reservedSet().has(k)) return 'blocks_entrance';
    if (!cellSet().has(k)) return zone === 'yard' ? 'outside_yard' : 'outside_interior';
    return null;
  }

  // ---- networking
  async function request(method, path, body) {
    const headers = {};
    if (body) headers['content-type'] = 'application/json';
    if (options.token) headers.authorization = 'Bearer ' + options.token;
    const res = await fetchFn(apiBase + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch {}
    return { status: res.status, body: json || {} };
  }
  function applyView(v) {
    state.blocks = Array.isArray(v.blocks) ? v.blocks : [];
    if (v.layout) state.layout = v.layout;
    state.revision = v.revision || 0;
    state.undoDepth = v.undoDepth || 0; state.redoDepth = v.redoDepth || 0;
    if (v.limits?.maxBlocksPerZone) state.maxBlocks = v.limits.maxBlocksPerZone;
    blocks.setCellModel(state.layout?.cellModel);
    blocks.setBlocks(state.blocks);
    updateCount(); updateButtons(); requestRender(); emit();
  }
  async function load({ rebuildFloor = true } = {}) {
    const r = await request('GET', '/api/estates/blocks?propertyId=' + encodeURIComponent(propertyId) + '&zone=' + zone);
    if (r.status !== 200 || !r.body.ok) { status('Could not load blocks (' + (r.body.error || r.status) + ')', 'error'); return false; }
    applyView(r.body);
    if (rebuildFloor) buildGround();
    return true;
  }
  async function write(action, body = {}) {
    if (!editable || state.busy) return null;
    state.busy = true; updateButtons();
    try {
      const r = await request('POST', '/api/estates/blocks/' + action, { propertyId, zone, ...body });
      if (r.status === 200 && r.body.ok) { applyView(r.body); return r.body; }
      const code = r.body.error || String(r.status);
      status(ERROR_TEXT[code] || ('Could not save (' + code + ')'), 'error');
      if (code === 'blocks_revision_conflict') await load({ rebuildFloor: false });
      return null;
    } catch (e) { status('Network error while saving.', 'error'); return null; }
    finally { state.busy = false; updateButtons(); }
  }

  // ---- actions
  async function placeAt(gx, gy, gz) {
    const problem = cellProblem(gx, gy, gz);
    if (problem) { status(ERROR_TEXT[problem], 'error'); return false; }
    if (blocks.has(gx, gy, gz) && blocks.get(gx, gy, gz).block === state.hotbar[state.selected]) { status('That spot already has this block.'); return false; }
    const type = state.hotbar[state.selected];
    const r = await write('put', { gx, gy, gz, block: type });
    if (r) status('Placed ' + (BLOCK_BY_ID.get(type)?.label || type) + ' at ' + gx + ', ' + gy + ', ' + gz);
    return !!r;
  }
  async function breakAt(gx, gy, gz) {
    if (!blocks.has(gx, gy, gz)) { status('No block there to break.'); return false; }
    const r = await write('put', { op: 'break', gx, gy, gz });
    if (r) status('Broke block at ' + gx + ', ' + gy + ', ' + gz);
    return !!r;
  }
  async function undo() { const r = await write('undo'); if (r) status('Undid last change.'); return !!r; }
  async function redo() { const r = await write('redo'); if (r) status('Redid change.'); return !!r; }
  async function clear() {
    const now = Date.now();
    if (now - state.clearArmed > 4000) { state.clearArmed = now; q('clear').textContent = 'Confirm clear'; status('Tap Clear again to remove all ' + (zone === 'yard' ? 'yard' : 'interior') + ' blocks. You can Undo afterwards.'); return false; }
    state.clearArmed = 0; q('clear').textContent = 'Clear';
    const r = await write('clear');
    if (r) status(r.action === 'nothing_to_clear' ? 'Nothing to clear.' : 'Cleared ' + r.cleared + ' blocks. Tap Undo to restore.');
    return !!r;
  }

  // ---- picking
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hoverTarget = null;   // { kind:'place'|'break', gx,gy,gz, valid }
  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects([...blocks.raycastTargets(), ...(groundMesh ? [groundMesh] : []), ...(reservedMesh ? [reservedMesh] : [])], false);
    if (!hits.length) return null;
    const hit = hits[0];
    if (hit.object === groundMesh || hit.object === reservedMesh) {
      let gx, gz;
      if (hit.object === groundMesh) { [gx, gz] = groundMesh.userData.cells[hit.instanceId] || []; }
      else { const k = [...reservedSet()][hit.instanceId]; if (k) [gx, gz] = k.split(':').map(Number); }
      if (gx === undefined) return null;
      if (state.tool === 'break') {
        // break the lowest block in this column if the floor itself was tapped
        return blocks.has(gx, 0, gz) ? { kind: 'break', gx, gy: 0, gz, valid: true } : { kind: 'break', gx, gy: 0, gz, valid: false };
      }
      let gy = 0;
      while (blocks.has(gx, gy, gz)) gy++;
      const problem = cellProblem(gx, gy, gz);
      return { kind: 'place', gx, gy, gz, valid: !problem, problem };
    }
    const cell = blocks.cellFromHit(hit);
    if (!cell) return null;
    if (state.tool === 'break') return { kind: 'break', gx: cell.gx, gy: cell.gy, gz: cell.gz, valid: true };
    const n = hit.face ? hit.face.normal : { x: 0, y: 1, z: 0 };
    const nx = Math.round(n.x), ny = Math.round(n.y), nz = Math.round(n.z);
    const gx = cell.gx + nx, gy = cell.gy + ny, gz = cell.gz + nz;
    const problem = cellProblem(gx, gy, gz) || (blocks.has(gx, gy, gz) ? 'occupied' : null);
    return { kind: 'place', gx, gy, gz, valid: !problem, problem };
  }
  function showGhost(t) {
    hoverTarget = t;
    if (!t || !editable) { ghost.visible = false; requestRender(); return; }
    const [x, y, z] = blockCenter(state.layout?.cellModel, t.gx, t.gy, t.gz);
    ghost.position.set(x, y, z);
    ghostMat.color.set(t.kind === 'break' ? (t.valid ? 0xff4a3a : 0x777777) : (t.valid ? 0x8dffb0 : 0xff6a5a));
    ghost.visible = true;
    requestRender();
  }
  async function act(clientX, clientY) {
    if (!editable) return;
    const t = pick(clientX, clientY);
    showGhost(t);
    if (!t) { status('Tap the ground or a block.'); return; }
    if (t.kind === 'break') { if (t.valid) await breakAt(t.gx, t.gy, t.gz); else status('No block there to break.'); return; }
    if (!t.valid && t.problem && t.problem !== 'occupied') { status(ERROR_TEXT[t.problem] || 'Cannot place there.', 'error'); return; }
    if (!t.valid) { status('That spot is taken.', 'error'); return; }
    await placeAt(t.gx, t.gy, t.gz);
  }

  // Pointer handling: drag = orbit, pinch = zoom, tap = place/break, long-press (touch) or right-click = break.
  const pointers = new Map();
  let gesture = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      gesture = { x: e.clientX, y: e.clientY, moved: false, button: e.button, type: e.pointerType, t0: Date.now(), longFired: false };
      if (e.pointerType !== 'mouse' && editable) {
        gesture.timer = setTimeout(() => {
          if (gesture && !gesture.moved && pointers.size === 1) {
            gesture.longFired = true;
            const t = pick(gesture.x, gesture.y);
            if (t) { const c = t.kind === 'break' ? t : null; void c; }
            // long-press always breaks the block under the finger
            const prev = state.tool; state.tool = 'break';
            const bt = pick(gesture.x, gesture.y); state.tool = prev;
            if (bt && bt.valid) void breakAt(bt.gx, bt.gy, bt.gz); else status('No block there to break.');
            if (navigator.vibrate) try { navigator.vibrate(20); } catch {}
          }
        }, 520);
      }
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { pinch: Math.hypot(a.x - b.x, a.y - b.y), moved: true };
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse' && editable) showGhost(pick(e.clientX, e.clientY));
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && gesture?.pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0) { orbit.dist = Math.max(4, Math.min(80, orbit.dist * gesture.pinch / d)); gesture.pinch = d; applyCamera(); }
      return;
    }
    if (!gesture || gesture.pinch) return;
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) > 7) { gesture.moved = true; clearTimeout(gesture.timer); }
    if (gesture.moved) {
      orbit.yaw -= dx * 0.008;
      orbit.pitch = Math.max(0.08, Math.min(1.45, orbit.pitch + dy * 0.006));
      gesture.x = e.clientX; gesture.y = e.clientY;
      ghost.visible = false;
      applyCamera();
    }
  });
  const endPointer = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!gesture) return;
    clearTimeout(gesture.timer);
    if (e.type === 'pointerup' && !gesture.moved && !gesture.longFired && !gesture.pinch && pointers.size === 0) {
      if (gesture.button === 2) {
        const prev = state.tool; state.tool = 'break'; const t = pick(e.clientX, e.clientY); state.tool = prev;
        if (t && t.valid) void breakAt(t.gx, t.gy, t.gz); else status('No block there to break.');
      } else void act(e.clientX, e.clientY);
    }
    if (pointers.size === 0) gesture = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => { if (!pointers.size) showGhost(null); });
  canvas.addEventListener('wheel', e => { e.preventDefault(); orbit.dist = Math.max(4, Math.min(80, orbit.dist * (e.deltaY > 0 ? 1.1 : 0.9))); applyCamera(); }, { passive: false });

  // ---- UI wiring
  function setTool(tool) {
    state.tool = tool === 'break' ? 'break' : 'place';
    q('mode-place')?.setAttribute('aria-pressed', String(state.tool === 'place'));
    q('mode-break')?.setAttribute('aria-pressed', String(state.tool === 'break'));
    status(state.tool === 'break' ? 'Break mode: tap a block to remove it.' : 'Place mode: tap the ground or a block face.');
    showGhost(null);
  }
  function renderHotbar() {
    const bar = root.querySelector('.eyb-hotbar'); if (!bar) return;
    bar.innerHTML = '';
    state.hotbar.forEach((id, i) => {
      const b = el('button', { type: 'button', class: 'eyb-slot', 'data-slot': String(i), 'data-block': id, 'aria-pressed': String(i === state.selected), 'aria-label': 'Hotbar slot ' + (i + 1) + ': ' + (BLOCK_BY_ID.get(id)?.label || id) });
      b.appendChild(iconCanvas(id));
      b.appendChild(el('small', {}, String(i + 1)));
      b.addEventListener('click', () => { state.selected = i; setTool('place'); renderHotbar(); status('Selected ' + (BLOCK_BY_ID.get(id)?.label || id)); });
      bar.appendChild(b);
    });
  }
  let invCategory = 'nature';
  function renderInventory() {
    const tabs = root.querySelector('.eyb-tabs'); const grid = q('inv-grid');
    tabs.innerHTML = '';
    for (const c of BLOCK_CATEGORIES) {
      const t = el('button', { type: 'button', role: 'tab', 'data-category': c.id, 'aria-selected': String(c.id === invCategory), 'aria-pressed': String(c.id === invCategory) }, c.label);
      t.addEventListener('click', () => { invCategory = c.id; renderInventory(); });
      tabs.appendChild(t);
    }
    grid.innerHTML = '';
    for (const b of BLOCK_CATALOG.filter(b => b.category === invCategory)) {
      const it = el('button', { type: 'button', class: 'eyb-inv-item', 'data-inv-block': b.id, 'aria-label': 'Put ' + b.label + ' in hotbar' });
      it.appendChild(iconCanvas(b.id)); it.appendChild(el('span', {}, b.label));
      it.addEventListener('click', () => {
        state.hotbar[state.selected] = b.id; renderHotbar(); setTool('place');
        q('inventory').hidden = true;
        status(b.label + ' added to hotbar slot ' + (state.selected + 1));
      });
      grid.appendChild(it);
    }
  }
  function updateButtons() {
    if (!editable) return;
    q('undo').disabled = state.busy || state.undoDepth <= 0;
    q('redo').disabled = state.busy || state.redoDepth <= 0;
    q('clear').disabled = state.busy;
  }
  async function setZone(next) {
    if (next !== 'yard' && next !== 'interior') return;
    zone = next; root.dataset.zone = zone;
    q('zone-yard')?.setAttribute('aria-pressed', String(zone === 'yard'));
    q('zone-interior')?.setAttribute('aria-pressed', String(zone === 'interior'));
    state.clearArmed = 0; if (q('clear')) q('clear').textContent = 'Clear';
    showGhost(null);
    await load({ rebuildFloor: true });
    status((zone === 'yard' ? 'Yard' : 'Interior') + ' blocks loaded.');
  }

  q('zone-yard')?.addEventListener('click', () => setZone('yard'));
  q('zone-interior')?.addEventListener('click', () => setZone('interior'));
  q('mode-place')?.addEventListener('click', () => setTool('place'));
  q('mode-break')?.addEventListener('click', () => setTool('break'));
  q('inventory-open')?.addEventListener('click', () => { q('slot-label').textContent = String(state.selected + 1); renderInventory(); q('inventory').hidden = false; });
  q('inv-close')?.addEventListener('click', () => { q('inventory').hidden = true; });
  q('undo')?.addEventListener('click', undo);
  q('redo')?.addEventListener('click', redo);
  q('clear')?.addEventListener('click', clear);
  root.addEventListener('keydown', e => {
    if (!editable) return;
    if (/^[1-9]$/.test(e.key)) { state.selected = Number(e.key) - 1; renderHotbar(); }
    else if (e.key === 'e' || e.key === 'E') { q('inventory-open').click(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  });

  renderHotbar();
  resize();
  await setZone(zone);
  if (editable) status('Place mode: tap the ground or a block face. Drag to look around.');

  const api = {
    root,
    state: () => ({ zone, blocks: blocks.list(), count: blocks.size, revision: state.revision, undoDepth: state.undoDepth, redoDepth: state.redoDepth, tool: state.tool, selected: state.selected, hotbar: [...state.hotbar], editable, layout: state.layout, drawCalls: blocks.drawCalls }),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    reload: () => load({ rebuildFloor: false }),
    setZone, setTool, placeAt, breakAt, undo, redo,
    selectSlot(i) { if (i >= 0 && i < 9) { state.selected = i; renderHotbar(); } },
    setHotbarSlot(i, id) { if (i >= 0 && i < 9 && BLOCK_BY_ID.has(id)) { state.hotbar[i] = id; renderHotbar(); } },
    // Screen coordinates (client px) of a cell centre, for tests and tooling.
    projectCell(gx, gy, gz) {
      const [x, y, z] = blockCenter(state.layout?.cellModel, gx, gy, gz);
      const v = new THREE.Vector3(x, y, z).project(camera);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, visible: v.z < 1 };
    },
    // Screen point on a visible face of a placed block (aims slightly toward that face), for stacking tests.
    projectFace(gx, gy, gz, face = 'top') {
      const [x, y, z] = blockCenter(state.layout?.cellModel, gx, gy, gz);
      const off = { top: [0, 0.5, 0], bottom: [0, -0.5, 0], east: [0.5, 0, 0], west: [-0.5, 0, 0], south: [0, 0, 0.5], north: [0, 0, -0.5] }[face] || [0, 0.5, 0];
      const v = new THREE.Vector3(x + off[0] * 0.98, y + off[1] * 0.98, z + off[2] * 0.98).project(camera);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, visible: v.z < 1 };
    },
    hover: () => hoverTarget,
    pickAt: (clientX, clientY) => pick(clientX, clientY),
    renderInfo: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, blockDrawCalls: blocks.drawCalls }),
    dispose() {
      state.disposed = true;
      ro?.disconnect();
      blocks.dispose(); clearGround();
      ghost.removeFromParent(); ghost.geometry.dispose(); ghostEdges.geometry.dispose(); ghostEdges.material.dispose(); ghostMat.dispose();
      renderer.dispose();
      root.remove();
    }
  };
  return api;
}
