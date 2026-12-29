// Fallout 4 settlement-style builder for Burn City Estates — runs INSIDE the live Estates island and estate interiors.
// No separate page or instance: a compact "Build Mode" toggle appears in the live Estates HUD when you stand on (or
// inside) an estate you own. Pieces are real architectural meshes (metal / wood / concrete / glass / emissive),
// generated procedurally (zero downloads), and every edit is saved server-side and broadcast live over WebSocket.
//
// Piece + prefab catalog (open, MIT): client/data/estate-settlement-prefabs.json
// Server: server/estate-settlement-builder.js

export const BLUEPRINT_FORMAT = 'burn-city-estate-settlement-blueprint';
const ROTATIONS = [0, 45, 90, 135, 180, 225, 270, 315];
const OFFSET_X = 650; // island root offset used by estates-island-live.mjs

// ---------------------------------------------------------------- billboard graphics (YardMedia uploads only)
// Only the same-origin sandboxed YardMedia image path is ever loaded as a texture; anything else falls back to the blank frame.
export const BILLBOARD_MEDIA_PATH_RE = /^\/api\/estates\/yard-media\/image\?id=yu_[a-f0-9]{20}$/;
export function safeBillboardMediaUrl(url) { return typeof url === 'string' && BILLBOARD_MEDIA_PATH_RE.test(url) ? url : null; }
export const isBillboardPiece = piece => !!piece && (piece.billboard === true || piece.id === 'neon_billboard_frame' || piece.id === 'roadside_sign_frame');
// Display surface of each billboard piece, in piece-local metres: [width, height, centerY, frontZ].
export const BILLBOARD_SURFACES = Object.freeze({
  neon_billboard_frame: { w: 3.2 - 0.22, h: 3.4 * 0.42 - 0.22, y: 3.4 * 0.79, z: 0.132 },
  roadside_sign_frame: { w: 1.6 - 0.18, h: 2.4 * 0.42 - 0.18, y: 2.4 * 0.78, z: 0.066 }
});

// ---------------------------------------------------------------- blueprint export / import (shareable JSON)

export function exportBlueprint(items, { zone = 'yard', name = 'My settlement' } = {}) {
  const list = (items || []).map(i => ({ pieceId: i.pieceId, x: i.x, y: i.y || 0, z: i.z, ry: i.ry || 0, ...(i.label ? { label: i.label } : {}), ...(i.color ? { color: i.color } : {}) }));
  if (list.length) {
    const cx = list.reduce((s, p) => s + p.x, 0) / list.length, cz = list.reduce((s, p) => s + p.z, 0) / list.length;
    const minY = Math.min(...list.map(p => p.y));
    for (const p of list) { p.x = Math.round((p.x - cx) * 100) / 100; p.z = Math.round((p.z - cz) * 100) / 100; p.y = Math.round((p.y - minY) * 100) / 100; }
  }
  return JSON.stringify({ format: BLUEPRINT_FORMAT, version: 1, license: 'MIT', name: String(name).slice(0, 40), zone, pieces: list }, null, 2);
}

export function importBlueprint(text, catalog) {
  let bp;
  try { bp = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('That is not valid JSON.'); }
  const list = Array.isArray(bp) ? bp : bp && Array.isArray(bp.pieces) ? bp.pieces : null;
  if (!list || !list.length) throw new Error('Blueprint has no pieces.');
  if (list.length > 40) throw new Error('Blueprint is too large (max 40 pieces).');
  const ids = new Set((catalog?.pieces || []).map(p => p.id));
  const pieces = list.map((p, i) => {
    const pieceId = p && (p.pieceId || p.piece_id);
    if (!ids.has(pieceId)) throw new Error('Unknown piece in blueprint at #' + (i + 1) + '.');
    const n = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 1000) / 1000 : d);
    let ry = ((n(p.ry) % 360) + 360) % 360;
    if (!ROTATIONS.includes(ry)) ry = 0;
    const out = { pieceId, x: n(p.x), y: Math.max(0, n(p.y)), z: n(p.z), ry };
    if (typeof p.label === 'string') out.label = p.label.slice(0, 40);
    if (typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color)) out.color = p.color;
    return out;
  });
  return { id: bp && typeof bp.id === 'string' ? bp.id : 'blueprint', name: bp && typeof bp.name === 'string' ? bp.name.slice(0, 40) : 'Imported blueprint', pieces };
}

// ---------------------------------------------------------------- geometry validation (mirrors the server)

function cornersOf(piece, x, z, ry) {
  const hw = piece.size[0] / 2, hd = piece.size[2] / 2, a = ry * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), out = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const lx = sx * hw, lz = sz * hd; out.push([x + lx * c + lz * s, z - lx * s + lz * c]); }
  return out;
}
function satOverlap(A, B) {
  const shrink = 0.03, axes = [A.a, A.a + Math.PI / 2, B.a, B.a + Math.PI / 2];
  for (const t of axes) {
    const nx = Math.cos(t), nz = Math.sin(t);
    const proj = fp => { const c = Math.cos(fp.a), s = Math.sin(fp.a); const ex = Math.abs(nx * c - nz * s) * Math.max(0, fp.hw - shrink) + Math.abs(nx * s + nz * c) * Math.max(0, fp.hd - shrink); const m = fp.x * nx + fp.z * nz; return [m - ex, m + ex]; };
    const [a0, a1] = proj(A), [b0, b1] = proj(B);
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}
export function placementProblem(layout, piece, zone, x, y, z, ry) {
  if (!layout || !piece) return 'no_layout';
  if (!piece.zones.includes(zone)) return 'piece_not_allowed_in_zone';
  if (y < 0 || y + piece.size[1] > layout.maxY + (zone === 'yard' ? 4 : 0.05)) return 'height_out_of_bounds';
  if (zone === 'yard') {
    const cells = layout._cellSet || (layout._cellSet = new Set((layout.cells || []).map(([a, b]) => a + ':' + b)));
    const hw = piece.size[0] / 2, hd = piece.size[2] / 2, a = ry * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const samples = [[x, z]];
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const lx = (-1 + 2 * i / 4) * hw * 0.95, lz = (-1 + 2 * j / 4) * hd * 0.95;
      samples.push([x + lx * c + lz * s, z - lx * s + lz * c]);
    }
    for (const [sx, sz] of samples) if (!cells.has(Math.floor(sx + 1e-6) + ':' + Math.floor(sz + 1e-6))) return 'outside_yard';
    return null;
  }
  for (const [cx, cz] of cornersOf(piece, x, z, ry)) if (Math.abs(cx) > layout.halfX + 1e-6 || Math.abs(cz) > layout.halfZ + 1e-6) return 'outside_interior';
  const d = layout.doorway;
  if (d && piece.id !== 'rug') {
    const fp = { x, z, hw: piece.size[0] / 2, hd: piece.size[2] / 2, a: ry * Math.PI / 180 };
    const door = { x: 0, z: (d.minZ + d.maxZ) / 2, hw: (d.maxX - d.minX) / 2, hd: (d.maxZ - d.minZ) / 2, a: 0 };
    if (satOverlap(fp, door)) return 'blocks_doorway';
  }
  return null;
}

// ---------------------------------------------------------------- procedural architectural meshes

function makeMeshFactory(THREE) {
  const geos = new Map(), mats = new Map();
  const geo = (k, make) => { let g = geos.get(k); if (!g) { g = make(); geos.set(k, g); } return g; };
  const box = (w, h, d) => geo('b' + w + ',' + h + ',' + d, () => new THREE.BoxGeometry(w, h, d));
  const cyl = (rt, rb, h, seg = 10) => geo('c' + [rt, rb, h, seg].join(','), () => new THREE.CylinderGeometry(rt, rb, h, seg));
  const sph = (r) => geo('s' + r, () => new THREE.SphereGeometry(r, 8, 6));
  const mat = (kind, color) => {
    const k = kind + color;
    let m = mats.get(k);
    if (m) return m;
    const c = new THREE.Color(color);
    if (kind === 'metal') m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.75, roughness: 0.42 });
    else if (kind === 'wood') m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.02, roughness: 0.86 });
    else if (kind === 'concrete') m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.0, roughness: 0.95 });
    else if (kind === 'glass') m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.45 });
    else if (kind === 'fabric') m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.0, roughness: 1.0 });
    else if (kind === 'emissive') m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.4 });
    else if (kind === 'dark') m = new THREE.MeshStandardMaterial({ color: 0x2b2d2f, metalness: 0.6, roughness: 0.5 });
    else m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    mats.set(k, m);
    return m;
  };
  const add = (g, geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    g.add(m); return m;
  };

  function build(piece, colorOverride) {
    const g = new THREE.Group();
    g.name = 'settlement-piece:' + piece.id;
    const [w, h, d] = piece.size;
    const col = colorOverride || piece.color;
    const M = mat(piece.material, col);
    const wood = mat('wood', '#6b4a2c'), metal = mat('metal', '#6d7478'), dark = mat('dark');
    switch (piece.id) {
      case 'corrugated_metal_wall': {
        add(g, box(w, h, d * 0.6), M, 0, h / 2, 0);
        for (let i = 0; i < 8; i++) add(g, box(w / 8 * 0.45, h - 0.1, d), M, -w / 2 + (i + 0.5) * w / 8, h / 2, 0);
        add(g, box(w, 0.1, d * 1.4), dark, 0, h - 0.05, 0);
        add(g, box(w, 0.08, d * 1.4), dark, 0, 0.04, 0);
        break;
      }
      case 'timber_wall': {
        const rows = 6, rh = h / rows;
        for (let i = 0; i < rows; i++) add(g, box(w, rh * 0.9, d), i % 2 ? M : mat('wood', '#7a5530'), 0, rh * (i + 0.5), 0);
        add(g, box(0.14, h, d * 1.3), wood, -w / 2 + 0.07, h / 2, 0);
        add(g, box(0.14, h, d * 1.3), wood, w / 2 - 0.07, h / 2, 0);
        break;
      }
      case 'concrete_barrier': {
        add(g, box(w, h * 0.45, d), M, 0, h * 0.225, 0);
        add(g, box(w, h * 0.55, d * 0.55), M, 0, h * 0.725, 0);
        break;
      }
      case 'half_wall': {
        add(g, box(w, h - 0.08, d), M, 0, (h - 0.08) / 2, 0);
        add(g, box(w, 0.08, d * 1.6), wood, 0, h - 0.04, 0);
        break;
      }
      case 'corner_post': {
        add(g, box(w, h, d), M, 0, h / 2, 0);
        add(g, box(w * 1.4, 0.1, d * 1.4), dark, 0, h - 0.05, 0);
        break;
      }
      case 'chain_link_fence': {
        for (const sx of [-1, 1]) add(g, cyl(0.04, 0.04, h, 8), metal, sx * (w / 2 - 0.04), h / 2, 0);
        add(g, box(w, 0.05, 0.05), metal, 0, h - 0.03, 0);
        add(g, box(w - 0.08, h - 0.12, 0.015), mat('glass', '#aeb8bd'), 0, h / 2 - 0.02, 0);
        for (let i = 1; i < 6; i++) add(g, box(0.015, h - 0.12, 0.025), metal, -w / 2 + i * w / 6, h / 2 - 0.02, 0);
        break;
      }
      case 'wooden_fence': {
        const n = 7;
        for (let i = 0; i < n; i++) add(g, box(w / n * 0.7, h - 0.1, d), M, -w / 2 + (i + 0.5) * w / n, (h - 0.1) / 2, 0);
        add(g, box(w, 0.09, d * 1.3), wood, 0, h * 0.3, -d * 0.4);
        add(g, box(w, 0.09, d * 1.3), wood, 0, h * 0.78, -d * 0.4);
        break;
      }
      case 'double_gate': {
        for (const sx of [-1, 1]) {
          add(g, box(0.12, h, d * 1.3), dark, sx * (w / 2 - 0.06), h / 2, 0);
          add(g, box(w / 2 - 0.16, 0.08, d), M, sx * w / 4, h - 0.08, 0);
          add(g, box(w / 2 - 0.16, 0.08, d), M, sx * w / 4, 0.1, 0);
          for (let i = 0; i < 4; i++) add(g, box(0.05, h - 0.16, d * 0.8), M, sx * (0.16 + i * (w / 2 - 0.3) / 3.2), h / 2, 0);
          add(g, box(w / 2 - 0.16, 0.05, d * 0.8), M, sx * w / 4, h / 2, 0, 0, 0, sx * 0.5);
        }
        break;
      }
      case 'wooden_porch_deck': {
        const n = 10;
        for (let i = 0; i < n; i++) add(g, box(w, h * 0.3, d / n * 0.9), i % 2 ? M : mat('wood', '#956c40'), 0, h * 0.85, -d / 2 + (i + 0.5) * d / n);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(0.16, h * 0.75, 0.16), wood, sx * (w / 2 - 0.12), h * 0.375, sz * (d / 2 - 0.12));
        add(g, box(w, h * 0.25, 0.08), wood, 0, h * 0.55, d / 2 - 0.04);
        add(g, box(w, h * 0.25, 0.08), wood, 0, h * 0.55, -d / 2 + 0.04);
        break;
      }
      case 'stairs': {
        const steps = 5;
        for (let i = 0; i < steps; i++) add(g, box(w, h / steps, d / steps), i % 2 ? M : wood, 0, (i + 0.5) * h / steps, d / 2 - (i + 0.5) * d / steps);
        break;
      }
      case 'ramp': {
        const len = Math.hypot(d, h), tilt = -Math.atan2(h, d);
        add(g, box(w, 0.08, len), M, 0, h / 2, 0, tilt, 0, 0);
        for (const sx of [-1, 1]) add(g, box(0.05, 0.05, len), dark, sx * (w / 2 - 0.03), h / 2 + 0.06, 0, tilt, 0, 0);
        break;
      }
      case 'balcony_railing': {
        add(g, box(w, 0.07, d * 1.4), M, 0, h - 0.035, 0);
        add(g, box(w, 0.05, d), M, 0, 0.1, 0);
        for (let i = 0; i <= 6; i++) add(g, box(0.04, h, d * 0.8), M, -w / 2 + i * w / 6, h / 2, 0);
        break;
      }
      case 'corrugated_roof_panel': {
        add(g, box(w, h * 0.5, d), M, 0, h * 0.5, 0, 0.08, 0, 0);
        for (let i = 0; i < 9; i++) add(g, box(w / 9 * 0.4, h * 0.5, d), mat('metal', '#8d7a6a'), -w / 2 + (i + 0.5) * w / 9, h * 0.75, 0, 0.08, 0, 0);
        break;
      }
      case 'watchtower_platform': {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(0.16, h - 0.2, 0.16), M, sx * (w / 2 - 0.12), (h - 0.2) / 2, sz * (d / 2 - 0.12));
        add(g, box(w, 0.2, d), wood, 0, h - 0.1, 0);
        for (let i = 0; i < 6; i++) add(g, box(w - 0.3, 0.06, 0.06), wood, 0, 0.4 + i * (h - 0.8) / 5, d / 2 - 0.12);
        for (const sx of [-1, 1]) add(g, box(0.06, h - 0.6, 0.06), wood, sx * (w / 2 - 0.3), (h - 0.6) / 2 + 0.2, d / 2 - 0.12);
        for (const sz of [-1, 1]) add(g, box(w, 0.08, 0.06), wood, 0, h + 0.5, sz * (d / 2 - 0.04));
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(0.08, 0.6, 0.08), M, sx * (w / 2 - 0.06), h + 0.3, sz * (d / 2 - 0.06));
        break;
      }
      case 'neon_billboard_frame': {
        for (const sx of [-1, 1]) add(g, box(0.12, h * 0.6, 0.12), dark, sx * (w / 2 - 0.3), h * 0.3, 0);
        add(g, box(w, h * 0.42, 0.12), dark, 0, h * 0.79, 0);
        add(g, box(w - 0.2, h * 0.42 - 0.2, 0.04), mat('metal', '#1b2226'), 0, h * 0.79, 0.06);
        const neon = mat('emissive', col), fy = h * 0.79, fh = h * 0.42 - 0.16;
        add(g, box(w - 0.16, 0.06, 0.05), neon, 0, fy + fh / 2, 0.1);
        add(g, box(w - 0.16, 0.06, 0.05), neon, 0, fy - fh / 2, 0.1);
        add(g, box(0.06, fh, 0.05), neon, -(w - 0.16) / 2, fy, 0.1);
        add(g, box(0.06, fh, 0.05), neon, (w - 0.16) / 2, fy, 0.1);
        const mag = mat('emissive', '#ff3fd1');
        add(g, box(w * 0.5, 0.08, 0.05), mag, 0, fy + 0.1, 0.1).userData.billboardDecor = true;
        add(g, box(w * 0.3, 0.08, 0.05), mag, -w * 0.1, fy - 0.15, 0.1).userData.billboardDecor = true;
        break;
      }
      case 'roadside_sign_frame': {
        for (const sx of [-1, 1]) add(g, box(0.08, h * 0.6, 0.08), wood, sx * (w / 2 - 0.15), h * 0.3, 0);
        add(g, box(w, h * 0.42, 0.08), M, 0, h * 0.78, 0);
        add(g, box(w - 0.16, h * 0.42 - 0.16, 0.02), mat('concrete', '#e8dcc0'), 0, h * 0.78, 0.05);
        break;
      }
      case 'streetlamp_post': {
        add(g, cyl(0.16, 0.2, 0.12, 10), dark, 0, 0.06, 0);
        add(g, cyl(0.05, 0.07, h - 0.4, 8), dark, 0, (h - 0.4) / 2 + 0.1, 0);
        add(g, box(0.06, 0.06, 0.6), dark, 0, h - 0.32, 0.26);
        add(g, box(0.3, 0.14, 0.3), dark, 0, h - 0.3, 0.5);
        add(g, box(0.24, 0.06, 0.24), mat('emissive', col), 0, h - 0.39, 0.5);
        break;
      }
      case 'string_light_pole': {
        add(g, cyl(0.05, 0.06, h, 8), wood, 0, h / 2, 0);
        add(g, cyl(0.14, 0.14, 0.06, 8), dark, 0, 0.03, 0);
        for (let i = 0; i < 3; i++) add(g, sph(0.06), mat('emissive', col), 0.1, h - 0.15 - i * 0.12, 0);
        break;
      }
      case 'spotlight': {
        add(g, cyl(0.14, 0.18, 0.06, 10), dark, 0, 0.03, 0);
        add(g, cyl(0.03, 0.03, 0.2, 6), dark, 0, 0.14, 0);
        add(g, cyl(0.12, 0.16, 0.28, 10), metal, 0, 0.36, 0.02, -0.7, 0, 0);
        add(g, cyl(0.13, 0.13, 0.02, 10), mat('emissive', col), 0, 0.45, 0.12, -0.7, 0, 0);
        break;
      }
      case 'bench': {
        add(g, box(w, 0.07, d), M, 0, 0.45, 0);
        add(g, box(w, 0.4, 0.06), M, 0, 0.66, -d / 2 + 0.03);
        for (const sx of [-1, 1]) add(g, box(0.06, 0.45, d * 0.9), dark, sx * (w / 2 - 0.1), 0.225, 0);
        break;
      }
      case 'workbench': {
        add(g, box(w, 0.08, d), M, 0, h - 0.2, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(0.08, h - 0.24, 0.08), wood, sx * (w / 2 - 0.08), (h - 0.24) / 2, sz * (d / 2 - 0.08));
        add(g, box(w, h * 0.28, 0.05), wood, 0, h - 0.02, -d / 2 + 0.03);
        add(g, box(0.3, 0.12, 0.2), metal, -w * 0.25, h - 0.1, 0);
        break;
      }
      case 'crate_stack': {
        const crate = (cx, cy, cz, s, r) => { add(g, box(s, s, s), M, cx, cy + s / 2, cz, 0, r, 0); add(g, box(s * 1.02, 0.05, s * 1.02), wood, cx, cy + s / 2, cz, 0, r, 0); };
        crate(-0.25, 0, -0.1, 0.6, 0); crate(0.3, 0, 0.15, 0.5, 0.3); crate(-0.2, 0.6, -0.05, 0.5, 0.15);
        break;
      }
      case 'planter_box': {
        add(g, box(w, h * 0.75, d), M, 0, h * 0.375, 0);
        add(g, box(w - 0.1, h * 0.25, d - 0.1), mat('fabric', '#3f7a35'), 0, h * 0.8, 0);
        break;
      }
      case 'interior_lounge_sofa': {
        add(g, box(w, 0.25, d), wood, 0, 0.2, 0);
        add(g, box(w - 0.3, 0.18, d - 0.15), M, 0, 0.42, 0.05);
        add(g, box(w, 0.55, 0.2), M, 0, 0.55, -d / 2 + 0.1);
        for (const sx of [-1, 1]) add(g, box(0.18, 0.4, d), M, sx * (w / 2 - 0.09), 0.45, 0);
        break;
      }
      case 'coffee_table': {
        add(g, box(w, 0.06, d), M, 0, h - 0.03, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(0.06, h - 0.06, 0.06), wood, sx * (w / 2 - 0.08), (h - 0.06) / 2, sz * (d / 2 - 0.08));
        break;
      }
      case 'display_shelf': {
        for (const sx of [-1, 1]) add(g, box(0.05, h, d), M, sx * (w / 2 - 0.025), h / 2, 0);
        for (let i = 0; i <= 3; i++) add(g, box(w, 0.04, d), M, 0, 0.02 + i * (h - 0.04) / 3, 0);
        add(g, box(w, h, 0.02), wood, 0, h / 2, -d / 2 + 0.01);
        add(g, box(0.2, 0.25, 0.2), mat('emissive', '#d9a441'), -0.3, h / 3 + 0.15, 0);
        add(g, box(0.25, 0.18, 0.18), mat('metal', '#5577aa'), 0.3, 2 * h / 3 + 0.12, 0);
        break;
      }
      case 'rug': {
        add(g, box(w, h, d), M, 0, h / 2, 0);
        add(g, box(w - 0.3, h * 0.5, d - 0.3), mat('fabric', '#c9a46a'), 0, h * 1.1, 0);
        break;
      }
      case 'accent_wall_panel': {
        add(g, box(w, h, d), M, 0, h / 2, 0);
        for (let i = 0; i < 5; i++) add(g, box(0.03, h - 0.1, d * 0.6), wood, -w / 2 + (i + 0.5) * w / 5, h / 2, d * 0.4);
        break;
      }
      default:
        add(g, box(w, h, d), M, 0, h / 2, 0);
    }
    return g;
  }

  function ghostify(group, ok) {
    const m = new THREE.MeshBasicMaterial({ color: ok ? 0x3dff7a : 0xff3b30, transparent: true, opacity: 0.48, depthWrite: false });
    group.traverse(o => { if (o.isMesh) o.material = m; });
    group.userData.ghostMat = m;
    return m;
  }
  function disposeGroup(group) {
    if (!group) return;
    group.removeFromParent();
    if (group.userData.ghostMat) group.userData.ghostMat.dispose();
  }
  function dispose() {
    for (const g of geos.values()) g.dispose?.();
    for (const m of mats.values()) m.dispose?.();
    geos.clear(); mats.clear();
  }
  return { build, ghostify, disposeGroup, dispose };
}

// ---------------------------------------------------------------- live controller

const CSS = [
  '.esb-toggle{position:fixed;right:12px;top:118px;z-index:1120;min-width:96px;min-height:46px;padding:8px 14px;border-radius:10px;border:2px solid #9dff6a;background:#16240fe8;color:#c8ff9e;font:800 14px system-ui;letter-spacing:.04em;cursor:pointer;touch-action:manipulation;box-shadow:0 2px 10px #0008}',
  '.esb-toggle[aria-pressed="true"]{background:#3a5a1ee8;color:#fff}',
  '.esb-toggle[hidden],.esb-panel[hidden]{display:none!important}',
  '.esb-panel{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:1121;width:min(760px,calc(100vw - 12px));box-sizing:border-box;padding:8px;border-radius:12px;border:2px solid #9dff6a99;background:#0f170cf0;color:#e6ffd6;font:600 13px system-ui;box-shadow:0 4px 18px #000a;max-height:52vh;overflow-y:auto;overflow-x:hidden}',
  '.esb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:3px 0}',
  '.esb-panel button{min-width:44px;min-height:44px;padding:6px 10px;border-radius:8px;border:1px solid #9dff6a88;background:#1d2c16;color:#e6ffd6;font:700 13px system-ui;cursor:pointer;touch-action:manipulation}',
  '.esb-panel button[aria-pressed="true"]{background:#5a8a2a;color:#fff;border-color:#c8ff9e}',
  '.esb-panel button:disabled{opacity:.45;cursor:default}',
  '.esb-pieces{display:flex;gap:6px;overflow-x:auto;padding:4px 0;max-width:100%}',
  '.esb-pieces button{flex:0 0 auto;min-width:84px;white-space:normal;line-height:1.15}',
  '.esb-status{flex:1 1 160px;min-width:0;font-weight:600;color:#c8ff9e;overflow-wrap:anywhere}',
  '.esb-dialog{position:fixed;inset:0;z-index:1130;display:flex;align-items:center;justify-content:center;background:#0009}',
  '.esb-dialog>div{width:min(520px,calc(100vw - 24px));box-sizing:border-box;background:#0f170c;border:2px solid #9dff6a;border-radius:12px;padding:12px;color:#e6ffd6;font:600 13px system-ui}',
  '.esb-dialog textarea{width:100%;box-sizing:border-box;height:180px;background:#06100a;color:#d8ffc0;border:1px solid #9dff6a88;border-radius:8px;font:12px ui-monospace,monospace}',
  '.esb-dialog button{min-width:64px;min-height:44px;margin:6px 6px 0 0;border-radius:8px;border:1px solid #9dff6a88;background:#1d2c16;color:#e6ffd6;font:700 13px system-ui}',
  '.esb-graphics{display:flex;gap:6px;overflow-x:auto;padding:4px 0;max-width:100%}',
  '.esb-graphics button{flex:0 0 auto;min-width:56px;min-height:56px;padding:3px;display:flex;align-items:center;justify-content:center}',
  '.esb-graphics button img{width:50px;height:50px;object-fit:cover;border-radius:5px;display:block;pointer-events:none}',
  '.esb-graphics button[aria-pressed="true"]{outline:3px solid #c8ff9e}',
  '.esb-file{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;clip:rect(0 0 0 0)}',
  '.esb-panel label.esb-upload{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:6px 10px;border-radius:8px;border:1px solid #9dff6a88;background:#1d2c16;color:#e6ffd6;font:700 13px system-ui;cursor:pointer;touch-action:manipulation;box-sizing:border-box}',
  '.esb-panel label.esb-upload:focus-within{outline:3px solid #c8ff9e}',
  '@media (max-width:600px){.esb-toggle{top:auto;bottom:236px;right:10px}.esb-panel{bottom:calc(env(safe-area-inset-bottom, 0px) + 150px);max-height:44vh}}'
].join('\n');

function tokenAccount(token) {
  try {
    const p = String(token || '').split('.')[0];
    if (!p) return null;
    const json = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.acct === 'string' ? json.acct : null;
  } catch { return null; }
}

export function installEstateSettlementBuilder(host) {
  const { THREE, islandRoot, interiorRoot, interiorOrigin, apiBase, domElement, camera, getState } = host;
  if (!THREE || !islandRoot || !getState) throw new TypeError('settlement host incomplete');
  const factory = makeMeshFactory(THREE);
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);

  let catalog = null, disposed = false;
  const layouts = new Map();
  const data = new Map();
  const groups = new Map();
  const lastView = new Map();
  const key = (p, z) => p + '|' + z;
  const pieceById = id => catalog?.pieces.find(p => p.id === id) || null;

  // ---- billboard graphic textures: one shared texture per URL (refcounted), disposed when no billboard uses it any more.
  const texCache = new Map();   // url -> { tex, refs, state: 'loading'|'ok'|'error', waiters: [] }
  const loader = new THREE.TextureLoader();
  if (typeof loader.setCrossOrigin === 'function') loader.setCrossOrigin('anonymous');
  let graphicStats = { applied: 0, fallback: 0, loaded: 0, failed: 0 };
  function acquireTexture(url, onReady) {
    let e = texCache.get(url);
    if (!e) {
      e = { tex: null, refs: 0, state: 'loading', waiters: [] };
      texCache.set(url, e);
      try {
        e.tex = loader.load(apiBase + url, t => {
          if ('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
          e.state = 'ok'; graphicStats.loaded++;
          const ws = e.waiters; e.waiters = []; for (const w of ws) w(true);
        }, undefined, () => {
          e.state = 'error'; graphicStats.failed++;
          const ws = e.waiters; e.waiters = []; for (const w of ws) w(false);
        });
      } catch { e.state = 'error'; }
    }
    e.refs++;
    if (e.state === 'loading') e.waiters.push(onReady); else onReady(e.state === 'ok');
    return e;
  }
  function releaseTexture(url) {
    const e = texCache.get(url); if (!e) return;
    if (--e.refs <= 0) { try { e.tex?.dispose?.(); } catch {} texCache.delete(url); }
  }
  function disposeBillboardGraphics(group) {
    if (!group) return;
    group.traverse(o => {
      const gd = o.userData && o.userData.billboardGraphic;
      if (!gd) return;
      gd.dead = true;
      if (gd.url) releaseTexture(gd.url);
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
  }
  // Attach a graphic plane to a billboard piece group. state: 'image' | 'moderated'.
  function applyBillboardGraphic(group, piece, item) {
    const surf = BILLBOARD_SURFACES[piece.id];
    if (!surf) return;
    const url = item.mediaHidden ? null : safeBillboardMediaUrl(item.mediaUrl);
    const moderated = !!item.mediaHidden;
    if (!url && !moderated) return;
    for (const c of group.children) if (c.userData.billboardDecor) c.visible = false;
    const geo = new THREE.PlaneGeometry(surf.w, surf.h);
    const mat = new THREE.MeshBasicMaterial({ color: moderated ? 0x3a3f44 : 0x11161a, toneMapped: false });
    const plane = new THREE.Mesh(geo, mat);
    plane.name = 'settlement-billboard-graphic';
    plane.position.set(0, surf.y, surf.z);
    const gd = { url: null, dead: false, state: moderated ? 'moderated' : 'loading' };
    plane.userData.billboardGraphic = gd;
    group.add(plane);
    if (moderated) { graphicStats.fallback++; return; }
    gd.url = url;
    acquireTexture(url, ok => {
      if (gd.dead) return;
      const e = texCache.get(url);
      if (ok && e && e.tex) { mat.map = e.tex; mat.color.set(0xffffff); gd.state = 'image'; graphicStats.applied++; }
      else { mat.map = null; mat.color.set(0x1b2226); gd.state = 'error'; graphicStats.fallback++; }   // load error -> blank frame
      mat.needsUpdate = true;
    });
  }

  function parentFor(zone) { return zone === 'interior' ? interiorRoot : islandRoot; }
  function renderZone(propertyId, zone) {
    const k = key(propertyId, zone);
    const d = data.get(k);
    let g = groups.get(k);
    if (g) { disposeBillboardGraphics(g); factory.disposeGroup(g); groups.delete(k); }
    if (!d || !d.items.length || !catalog) return;
    const lay = layouts.get(k);
    g = new THREE.Group();
    g.name = 'estate-settlement:' + propertyId + ':' + zone;
    if (zone === 'yard') {
      const origin = lay?.origin || d.origin;
      if (!origin) return;
      g.position.set(origin[0], 0.02, origin[1]);
    }
    for (const it of d.items) {
      const piece = pieceById(it.pieceId);
      if (!piece) continue;
      const m = factory.build(piece, it.color);
      m.position.set(it.x, it.y || 0, it.z);
      m.rotation.y = -(it.ry || 0) * Math.PI / 180;
      m.userData.itemId = it.id;
      if (isBillboardPiece(piece) && (it.mediaId || it.mediaUrl)) applyBillboardGraphic(m, piece, it);
      g.add(m);
    }
    parentFor(zone).add(g);
    groups.set(k, g);
  }
  function setData(propertyId, zone, items, revision, origin) {
    const k = key(propertyId, zone);
    const prev = data.get(k);
    if (prev && Number.isFinite(revision) && Number.isFinite(prev.revision) && revision < prev.revision) return false;
    data.set(k, { items: Array.isArray(items) ? items : [], revision: revision ?? 0, origin: origin || prev?.origin });
    renderZone(propertyId, zone);
    return true;
  }

  async function fetchJson(p, opts) {
    const r = await fetch(apiBase + p, { cache: 'no-store', signal: AbortSignal.timeout(9000), ...(opts || {}) });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  }
  async function loadCatalog() {
    if (catalog) return catalog;
    try { const r = await fetchJson('/api/estates/settlement/catalog'); if (r.ok) catalog = r.body; } catch {}
    if (catalog) for (const k of data.keys()) { const [p, z] = k.split('|'); renderZone(p, z); }
    return catalog;
  }
  async function loadZone(propertyId, zone) {
    try {
      const r = await fetchJson('/api/estates/settlement?propertyId=' + encodeURIComponent(propertyId) + '&zone=' + zone);
      if (!r.ok) return null;
      const k = key(propertyId, zone);
      if (r.body.layout) layouts.set(k, r.body.layout);
      setData(propertyId, zone, r.body.items, r.body.revision);
      lastView.set(k, r.body);
      return r.body;
    } catch { return null; }
  }
  async function loadWorld() {
    try {
      const r = await fetchJson('/api/estates/settlement/world');
      if (!r.ok || !Array.isArray(r.body.lots)) return;
      const seen = new Set();
      for (const lot of r.body.lots) {
        seen.add(lot.propertyId);
        const k = key(lot.propertyId, 'yard');
        const lay = layouts.get(k);
        if (!lay) layouts.set(k, { zone: 'yard', origin: lot.origin, cells: [], maxY: 8 });
        else if (!lay.origin) lay.origin = lot.origin;
        setData(lot.propertyId, 'yard', lot.items, lot.revision, lot.origin);
      }
      for (const k of [...data.keys()]) {
        const [pid, zone] = k.split('|');
        if (zone === 'yard' && !seen.has(pid)) { data.delete(k); const g = groups.get(k); if (g) { factory.disposeGroup(g); groups.delete(k); } }
      }
    } catch {}
  }

  // ---- live sync
  let liveEvents = 0;
  function applyLive(msg) {
    if (!msg || msg.type !== 'estate_settlement_update' || typeof msg.propertyId !== 'string') return false;
    const zone = msg.zone === 'interior' ? 'interior' : 'yard';
    liveEvents++;
    const changed = setData(msg.propertyId, zone, msg.items, msg.revision);
    const cur = build.ctx;
    if (changed && build.on && cur && cur.propertyId === msg.propertyId && cur.zone === zone) {
      void loadZone(msg.propertyId, zone).then(v => { if (v) syncHistoryButtons(v); updateGhost(true); renderGraphicUi(); });
    }
    updateDebug();
    return true;
  }
  let listener = null, listenerRetry = null, listenerWanted = false;
  function ensureListener(want) {
    listenerWanted = want;
    if (!want) { if (listener) { try { listener.onclose = null; listener.close(); } catch {} listener = null; } clearTimeout(listenerRetry); listenerRetry = null; return; }
    if (listener && listener.readyState <= 1) return;
    try {
      const url = new URL(apiBase); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'; url.pathname = '/'; url.search = '';
      url.searchParams.set('mode', 'estates-settlement');
      listener = new WebSocket(url.toString());
      listener.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } applyLive(m); };
      listener.onclose = () => { listener = null; if (!disposed && listenerWanted) listenerRetry = setTimeout(() => ensureListener(true), 3000); };
      listener.onerror = () => {};
    } catch { listener = null; }
  }

  // ---- ownership
  let owners = new Map(), ownersAt = 0, ownersBusy = false;
  async function refreshOwners() {
    if (ownersBusy || Date.now() - ownersAt < 15000) return;
    ownersBusy = true;
    ownersAt = Date.now();   // throttle even when the request fails / is rate-limited (never retry every frame)
    try {
      const r = await fetchJson('/api/estates/ownership');
      if (r.ok && Array.isArray(r.body.properties)) { owners = new Map(r.body.properties.map(p => [p.propertyId, p.owner])); ownersAt = Date.now(); }
    } catch {} finally { ownersBusy = false; }
  }
  let zonesPromise = null, zoneOrigins = null;
  function loadZoneOrigins() {
    if (!zonesPromise) zonesPromise = fetch('./data/estates-yard-zones-v1.json', { cache: 'force-cache' }).then(r => r.json()).then(j => {
      zoneOrigins = new Map(Object.entries(j.plots || {}).map(([id, v]) => [id, [v[0], v[1]]]));
      for (const [id, o] of zoneOrigins) { const k = key(id, 'yard'); const lay = layouts.get(k); if (!lay) layouts.set(k, { zone: 'yard', origin: o, cells: [], maxY: 8 }); else if (!lay.origin) lay.origin = o; }
      return zoneOrigins;
    }).catch(() => (zoneOrigins = new Map()));
    return zonesPromise;
  }

  function current() {
    const s = getState();
    if (!s || !s.active) return null;
    const acct = tokenAccount(s.token);
    if (s.interior) {
      const pid = s.interior.propertyId;
      if (s.interior.roomId !== 'home') return null;
      return { propertyId: pid, zone: 'interior', acct, isOwner: !!acct && owners.get(pid) === acct, token: s.token };
    }
    if (!zoneOrigins) return null;
    let best = null, bestD = 17;
    for (const [id, [ox, oz]] of zoneOrigins) {
      const dd = Math.hypot(s.x - ox, s.z - oz);
      if (dd < bestD) { bestD = dd; best = id; }
    }
    if (!best) return null;
    return { propertyId: best, zone: 'yard', acct, isOwner: !!acct && owners.get(best) === acct, token: s.token };
  }

  // ---- UI
  const toggle = document.createElement('button');
  toggle.type = 'button'; toggle.className = 'esb-toggle'; toggle.id = 'bcEstateSettlementToggle';
  toggle.textContent = 'Build Mode'; toggle.hidden = true; toggle.setAttribute('aria-pressed', 'false');
  toggle.setAttribute('aria-label', 'Toggle settlement Build Mode');
  document.body.appendChild(toggle);

  const panel = document.createElement('div');
  panel.className = 'esb-panel'; panel.id = 'bcEstateSettlementPanel'; panel.hidden = true;
  panel.setAttribute('role', 'toolbar'); panel.setAttribute('aria-label', 'Settlement build tools');
  document.body.appendChild(panel);

  const build = { on: false, tool: 'build', category: 'walls', pieceId: 'corrugated_metal_wall', prefabId: null, blueprint: null, ry: 0, snap: true, rotStep: 45,
    selectedId: null, ghost: null, ghostKey: '', cursor: null, snapped: null, clearArmed: 0, movingId: null, busy: false, ctx: null, valid: null };

  const el = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v); return n; };
  const rowCats = el('div', null, { class: 'esb-row' });
  const rowPieces = el('div', null, { class: 'esb-pieces' });
  const rowTools = el('div', null, { class: 'esb-row' });
  const rowActions = el('div', null, { class: 'esb-row' });
  const rowGraphic = el('div', null, { class: 'esb-row', 'data-esb': 'graphic-row' });
  const rowGraphicList = el('div', null, { class: 'esb-graphics', 'data-esb': 'graphic-list', 'aria-label': 'Uploaded lot graphics' });
  rowGraphic.hidden = true; rowGraphicList.hidden = true;
  const status = el('span', 'Pick a piece, aim the green ghost, then tap Place.', { class: 'esb-status', 'aria-live': 'polite', 'data-esb': 'status' });
  panel.append(rowCats, rowPieces, rowTools, rowGraphic, rowGraphicList, rowActions);

  const btn = (parent, label, name, run) => { const b = el('button', label, { type: 'button', 'data-esb': name }); b.addEventListener('click', run); parent.appendChild(b); return b; };
  const catButtons = {};
  for (const [id, label] of [['walls', 'Walls'], ['decks', 'Decks'], ['billboards', 'Billboards'], ['interior', 'Interior'], ['prefabs', 'Prefabs']]) {
    catButtons[id] = btn(rowCats, label, 'cat-' + id, () => { build.category = id; if (id !== 'prefabs') build.blueprint = null; if (id === 'prefabs' && !build.prefabId && !build.blueprint) build.prefabId = 'prefab_wall_run'; setTool('build'); renderPieces(); updateGhost(true); });
  }
  const tools = {};
  tools.build = btn(rowTools, 'Build', 'tool-build', () => setTool('build'));
  tools.move = btn(rowTools, 'Move', 'tool-move', () => setTool('move'));
  tools.scrap = btn(rowTools, 'Scrap', 'tool-scrap', () => setTool('scrap'));
  tools.rotate = btn(rowTools, 'Rotate 45°', 'rotate', () => rotate());
  tools.graphic = btn(rowTools, 'Graphic', 'tool-graphic', () => setTool('graphic'));
  tools.snap = btn(rowTools, 'Snap ON', 'snap', () => { build.snap = !build.snap; tools.snap.textContent = build.snap ? 'Snap ON' : 'Snap OFF'; tools.snap.setAttribute('aria-pressed', String(build.snap)); if (build.cursor) build.snapped = snapPoint(build.ctx, build.cursor.x, build.cursor.z); updateGhost(true); });
  tools.snap.setAttribute('aria-pressed', 'true');
  tools.step = btn(rowTools, 'Step 45°', 'rot-step', () => { build.rotStep = build.rotStep === 45 ? 90 : 45; tools.step.textContent = 'Step ' + build.rotStep + '°'; tools.rotate.textContent = 'Rotate ' + build.rotStep + '°'; });
  const placeBtn = btn(rowTools, 'Place', 'place', () => { void confirmAction(); });
  rowTools.appendChild(status);

  const undoBtn = btn(rowActions, 'Undo', 'undo', () => { void history('undo'); });
  const redoBtn = btn(rowActions, 'Redo', 'redo', () => { void history('redo'); });
  const clearBtn = btn(rowActions, 'Clear', 'clear', () => { void clearAll(); });
  btn(rowActions, 'Export JSON', 'export', () => openBlueprintDialog('export'));
  btn(rowActions, 'Import JSON', 'import', () => openBlueprintDialog('import'));
  btn(rowActions, 'Done', 'done', () => { void setBuildMode(false); });

  const say = msg => { status.textContent = msg; };

  // ---- billboard graphic controls (owner only; visible in the Graphic tool)
  const uploadLabel = el('label', 'Upload graphic', { class: 'esb-upload', 'data-esb': 'graphic-upload-label' });
  const fileInput = el('input', null, { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'esb-file', 'data-esb': 'graphic-file', 'aria-label': 'Upload billboard graphic (PNG, JPG or WebP, max 512 KB)' });
  uploadLabel.appendChild(fileInput);
  rowGraphic.appendChild(uploadLabel);
  const clearGraphicBtn = btn(rowGraphic, 'Clear graphic', 'graphic-clear', () => { void setGraphic(null); });
  const graphicHint = el('span', '', { class: 'esb-status', 'data-esb': 'graphic-hint' });
  rowGraphic.appendChild(graphicHint);
  let lotGraphics = [];

  const currentItems = () => { const cur = build.ctx; return cur ? (data.get(key(cur.propertyId, cur.zone))?.items || []) : []; };
  const selectedBillboard = () => { const it = currentItems().find(i => i.id === build.graphicId); return it && isBillboardPiece(pieceById(it.pieceId)) ? it : null; };

  async function loadLotGraphics() {
    const cur = build.ctx; if (!cur) return;
    try {
      const r = await fetchJson('/api/estates/settlement/graphics?propertyId=' + encodeURIComponent(cur.propertyId), { headers: { authorization: 'Bearer ' + cur.token } });
      lotGraphics = r.ok && Array.isArray(r.body.graphics) ? r.body.graphics : [];
    } catch { lotGraphics = []; }
    renderGraphicList();
  }
  function renderGraphicUi() {
    const on = build.on && build.tool === 'graphic';
    rowGraphic.hidden = !on; rowGraphicList.hidden = !on;
    if (!on) return;
    const it = selectedBillboard();
    clearGraphicBtn.disabled = !it || !it.mediaId;
    graphicHint.textContent = it ? (it.mediaHidden ? 'This graphic was moderated. Pick another or clear it.' : it.mediaId ? 'Graphic attached. Pick another or clear it.' : 'Upload a PNG/JPG/WebP or pick a lot graphic.') : 'Tap one of your billboards or signs.';
    renderGraphicList();
  }
  function renderGraphicList() {
    if (rowGraphicList.hidden) return;
    rowGraphicList.replaceChildren();
    const it = selectedBillboard();
    const usable = lotGraphics.filter(g => !g.moderated && safeBillboardMediaUrl(g.url));
    if (!usable.length) { rowGraphicList.appendChild(el('span', 'No uploaded lot graphics yet.', { class: 'esb-status' })); return; }
    usable.forEach((g, i) => {
      const b = el('button', null, { type: 'button', 'data-esb-graphic': g.mediaId, title: 'Use lot graphic ' + (i + 1), 'aria-label': 'Use lot graphic ' + (i + 1) });
      b.setAttribute('aria-pressed', String(!!it && it.mediaId === g.mediaId));
      const img = el('img', null, { alt: '', loading: 'lazy', src: apiBase + g.url });
      b.appendChild(img);
      b.addEventListener('click', () => { void setGraphic(g.mediaId); });
      rowGraphicList.appendChild(b);
    });
  }
  async function setGraphic(mediaId) {
    const it = selectedBillboard();
    if (!it) { say('Tap one of your billboards or signs first.'); return null; }
    const r = await write('graphic', { id: it.id, mediaId });
    if (r) say(mediaId ? 'Billboard graphic updated. Everyone nearby sees it live.' : 'Billboard graphic cleared.');
    renderGraphicUi();
    return r;
  }
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    const cur = build.ctx;
    if (!file || !cur) return;
    if (!selectedBillboard()) { say('Tap one of your billboards or signs first.'); return; }
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { say('Use a PNG, JPG or WebP image.'); return; }
    if (file.size > 512 * 1024) { say('Image is too large (max 512 KB).'); return; }
    say('Uploading graphic...');
    try {
      const res = await fetch(apiBase + '/api/estates/yard-media/upload?propertyId=' + encodeURIComponent(cur.propertyId), { method: 'POST', headers: { 'content-type': 'application/octet-stream', authorization: 'Bearer ' + cur.token }, body: file, signal: AbortSignal.timeout(20000) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.uploadId !== 'string') { say(body.error === 'lot_upload_limit_reached' ? 'This lot reached its upload limit.' : 'Upload failed (' + (body.error || res.status) + ').'); return; }
      await setGraphic(body.uploadId);
      void loadLotGraphics();
    } catch { say('Upload failed. Try again.'); }
  });
  const prefabActive = () => build.category === 'prefabs' && !!(build.prefabId || build.blueprint);

  function setTool(t) {
    build.tool = t; build.movingId = null; build.selectedId = null; build.ry = 0;
    if (t !== 'graphic') build.graphicId = null;
    for (const k of ['build', 'move', 'scrap', 'graphic']) tools[k].setAttribute('aria-pressed', String(k === t));
    placeBtn.hidden = t === 'graphic';
    placeBtn.textContent = t === 'build' ? 'Place' : t === 'move' ? 'Move here' : 'Scrap';
    say(t === 'build' ? 'Build: aim the ghost, then tap Place.' : t === 'move' ? 'Move: tap one of your pieces, aim, then tap Move here.' : t === 'graphic' ? 'Graphic: tap one of your billboards or signs, then upload, pick or clear its graphic.' : 'Scrap: tap a piece, then tap Scrap.');
    if (t === 'graphic') void loadLotGraphics();
    renderGraphicUi();
    updateGhost(true);
  }

  function renderPieces() {
    rowPieces.replaceChildren();
    if (!catalog) return;
    const cur = build.ctx;
    for (const [id, b] of Object.entries(catButtons)) b.setAttribute('aria-pressed', String(id === build.category));
    if (build.category === 'prefabs') {
      for (const pf of catalog.prefabs) {
        if (cur && !pf.zones.includes(cur.zone)) continue;
        const b = el('button', pf.label, { type: 'button', 'data-esb-prefab': pf.id, title: pf.description || '' });
        b.setAttribute('aria-pressed', String(!build.blueprint && build.prefabId === pf.id));
        b.addEventListener('click', () => { build.prefabId = pf.id; build.blueprint = null; setTool('build'); renderPieces(); updateGhost(true); });
        rowPieces.appendChild(b);
      }
      if (build.blueprint) rowPieces.appendChild(el('button', 'Imported: ' + build.blueprint.name, { type: 'button', 'data-esb-prefab': 'blueprint', 'aria-pressed': 'true' }));
      return;
    }
    for (const p of catalog.pieces) {
      if (p.category !== build.category) continue;
      if (cur && !p.zones.includes(cur.zone)) continue;
      const b = el('button', p.label, { type: 'button', 'data-esb-piece': p.id });
      b.setAttribute('aria-pressed', String(build.pieceId === p.id));
      b.addEventListener('click', () => { build.pieceId = p.id; setTool('build'); renderPieces(); updateGhost(true); });
      rowPieces.appendChild(b);
    }
  }

  function syncHistoryButtons(v) { undoBtn.disabled = !(v && v.undoDepth > 0); redoBtn.disabled = !(v && v.redoDepth > 0); }

  function selectionPieces() {
    if (build.tool === 'move' && build.movingId) {
      const cur = build.ctx, it = cur && (data.get(key(cur.propertyId, cur.zone))?.items || []).find(i => i.id === build.movingId);
      if (it) return { kind: 'move', pieces: [{ pieceId: it.pieceId, x: 0, y: 0, z: 0, ry: it.ry || 0, color: it.color }] };
    }
    if (prefabActive()) {
      const list = build.blueprint ? build.blueprint.pieces : (catalog?.prefabs.find(p => p.id === build.prefabId)?.pieces || []);
      return { kind: 'prefab', pieces: list };
    }
    return { kind: 'piece', pieces: [{ pieceId: build.pieceId, x: 0, y: 0, z: 0, ry: 0 }] };
  }

  function rotate() {
    if (build.tool === 'move' && build.movingId && !build.cursor) { void moveSelectedInPlace(); return; }
    build.ry = (build.ry + build.rotStep) % 360;
    updateGhost(true);
  }
  async function moveSelectedInPlace() {
    const cur = build.ctx; if (!cur) return;
    const it = (data.get(key(cur.propertyId, cur.zone))?.items || []).find(i => i.id === build.movingId);
    if (!it) return;
    const r = await write('move', { id: it.id, ry: ((it.ry || 0) + build.rotStep) % 360 });
    if (r) say('Rotated.');
  }

  function snapPoint(cur, x, z) {
    if (!cur) return { x, y: 0, z };
    let sy = 0;
    const items = data.get(key(cur.propertyId, cur.zone))?.items || [];
    for (const it of items) {
      const p = pieceById(it.pieceId); if (!p || !p.deck || it.id === build.movingId) continue;
      const dx = x - it.x, dz = z - it.z, a = (it.ry || 0) * Math.PI / 180;
      const rx = dx * Math.cos(a) - dz * Math.sin(a), rz = dx * Math.sin(a) + dz * Math.cos(a);
      if (Math.abs(rx) <= p.size[0] / 2 && Math.abs(rz) <= p.size[2] / 2) sy = Math.max(sy, (it.y || 0) + p.size[1]);
    }
    if (!build.snap) return { x: Math.round(x * 1000) / 1000, y: sy, z: Math.round(z * 1000) / 1000 };
    const grid = 0.5;
    let sx = Math.round(x / grid) * grid, sz = Math.round(z / grid) * grid;
    let bestD = 0.4, best = null;
    for (const it of items) {
      if (it.id === build.movingId) continue;
      const p = pieceById(it.pieceId); if (!p) continue;
      const cs = cornersOf(p, it.x, it.z, it.ry || 0);
      const mids = cs.map((c, i) => [(c[0] + cs[(i + 1) % 4][0]) / 2, (c[1] + cs[(i + 1) % 4][1]) / 2]);
      for (const [px, pz] of [...cs, ...mids]) { const dd = Math.hypot(px - x, pz - z); if (dd < bestD) { bestD = dd; best = [px, pz]; } }
    }
    if (best) {
      const sel = selectionPieces(), selPiece = pieceById(sel.pieces[0]?.pieceId);
      const [px, pz] = best;
      sx = px; sz = pz;
      if (selPiece && sel.kind !== 'prefab') {
        const ddx = x - px, ddz = z - pz, dl = Math.hypot(ddx, ddz), off = Math.min(selPiece.size[0], selPiece.size[2]) / 2;
        if (dl > 0.05 && off > 0.2) { sx = px + ddx / dl * off; sz = pz + ddz / dl * off; }
      }
    }
    return { x: Math.round(sx * 1000) / 1000, y: sy, z: Math.round(sz * 1000) / 1000 };
  }

  function firstProblem(cur, pos) {
    const lay = layouts.get(key(cur.propertyId, cur.zone));
    const sel = selectionPieces();
    const a = build.ry * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    for (const sp of sel.pieces) {
      const piece = pieceById(sp.pieceId); if (!piece) return 'invalid_piece';
      const ry = ((((sp.ry || 0) + build.ry) % 360) + 360) % 360;
      const pr = placementProblem(lay, piece, cur.zone, pos.x + sp.x * c + sp.z * s, pos.y + (sp.y || 0), pos.z - sp.x * s + sp.z * c, ry);
      if (pr) return pr;
    }
    return null;
  }

  function updateGhost(force = false) {
    const cur = build.ctx;
    if (!build.on || !cur || !build.cursor || build.tool === 'scrap' || (build.tool === 'move' && !build.movingId)) { if (build.ghost) build.ghost.visible = false; return; }
    const sel = selectionPieces();
    const gk = JSON.stringify([sel.kind, sel.pieces.map(p => p.pieceId), build.movingId, cur.zone]);
    if (!build.ghost || force || gk !== build.ghostKey) {
      if (build.ghost) { factory.disposeGroup(build.ghost); build.ghost = null; }
      const g = new THREE.Group(); g.name = 'estate-settlement-ghost';
      for (const sp of sel.pieces) { const piece = pieceById(sp.pieceId); if (!piece) continue; const m = factory.build(piece, sp.color); m.position.set(sp.x, sp.y || 0, sp.z); m.rotation.y = -(sp.ry || 0) * Math.PI / 180; g.add(m); }
      factory.ghostify(g, true);
      parentFor(cur.zone).add(g);
      build.ghost = g; build.ghostKey = gk;
    }
    const pos = build.snapped || build.cursor;
    const g = build.ghost;
    if (cur.zone === 'yard') { const o = layouts.get(key(cur.propertyId, 'yard'))?.origin || [0, 0]; g.position.set(o[0] + pos.x, 0.03 + pos.y, o[1] + pos.z); }
    else g.position.set(pos.x, pos.y, pos.z);
    g.rotation.y = -build.ry * Math.PI / 180;
    g.visible = true;
    const ok = !firstProblem(cur, pos);
    g.userData.ghostMat?.color.set(ok ? 0x3dff7a : 0xff3b30);
    build.valid = ok;
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function setRay(ev) {
    const rect = domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }
  function localFromPointer(ev) {
    const cur = build.ctx; if (!cur || !domElement) return null;
    setRay(ev);
    const planeY = cur.zone === 'interior' ? (interiorOrigin?.y || 0) : 0.02;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    if (cur.zone === 'yard') { const o = layouts.get(key(cur.propertyId, 'yard'))?.origin || [0, 0]; return { x: hit.x - OFFSET_X - o[0], z: hit.z - o[1] }; }
    return { x: hit.x - (interiorOrigin?.x || 0), z: hit.z - (interiorOrigin?.z || 0) };
  }
  function pickItem(ev) {
    const cur = build.ctx; if (!cur || !domElement) return null;
    const g = groups.get(key(cur.propertyId, cur.zone)); if (!g) return null;
    setRay(ev);
    for (const h of raycaster.intersectObjects(g.children, true)) { let o = h.object; while (o && !o.userData.itemId) o = o.parent; if (o) return o.userData.itemId; }
    return null;
  }
  function overUi(ev) { return !!(ev.target && ev.target.closest && ev.target.closest('.esb-panel,.esb-toggle,.esb-dialog,button,a,input,textarea')); }

  let downAt = null;
  function onPointerDown(ev) { if (!build.on || overUi(ev)) { downAt = null; return; } downAt = { x: ev.clientX, y: ev.clientY }; }
  function onPointerMove(ev) {
    if (!build.on || !build.ctx || ev.pointerType === 'touch') return;
    const p = localFromPointer(ev); if (!p) return;
    build.cursor = p; build.snapped = snapPoint(build.ctx, p.x, p.z); updateGhost();
  }
  function onPointerUp(ev) {
    if (!build.on || !build.ctx || !downAt || overUi(ev)) { downAt = null; return; }
    const moved = Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y);
    downAt = null;
    if (moved > 12) return;
    if (build.tool === 'graphic') {
      const id = pickItem(ev);
      const it = id && currentItems().find(i => i.id === id);
      if (!it || !isBillboardPiece(pieceById(it.pieceId))) { say('That is not a billboard. Tap a Neon Billboard Frame or Roadside Sign Frame.'); return; }
      build.graphicId = id; highlight(id); renderGraphicUi();
      say('Billboard selected. Upload a graphic, pick a lot graphic, or clear it.');
      return;
    }
    if (build.tool === 'scrap' || (build.tool === 'move' && !build.movingId)) {
      const id = pickItem(ev);
      if (!id) { say('No piece there. Tap directly on one of your pieces.'); return; }
      if (build.tool === 'scrap') { build.selectedId = id; highlight(id); say('Piece selected. Tap Scrap to remove it.'); }
      else { build.movingId = id; highlight(id); say('Piece picked up. Aim where it should go (Rotate turns it), then tap Move here.'); }
      return;
    }
    const p = localFromPointer(ev); if (!p) return;
    build.cursor = p; build.snapped = snapPoint(build.ctx, p.x, p.z); updateGhost();
    if (ev.pointerType !== 'touch') void confirmAction();
  }
  function highlight(id) {
    const cur = build.ctx; const g = cur && groups.get(key(cur.propertyId, cur.zone)); if (!g) return;
    for (const c of g.children) c.scale.setScalar(c.userData.itemId === id ? 1.06 : 1);
  }
  domElement?.addEventListener('pointerdown', onPointerDown);
  domElement?.addEventListener('pointermove', onPointerMove);
  domElement?.addEventListener('pointerup', onPointerUp);

  async function write(action, payload) {
    const cur = build.ctx; if (!cur || build.busy) return null;
    build.busy = true;
    try {
      const r = await fetchJson('/api/estates/settlement/' + action, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cur.token }, body: JSON.stringify({ propertyId: cur.propertyId, zone: cur.zone, ...payload }) });
      if (!r.ok) { say(errorText(r.body?.error)); return null; }
      setData(cur.propertyId, cur.zone, r.body.items, r.body.revision);
      lastView.set(key(cur.propertyId, cur.zone), r.body);
      syncHistoryButtons(r.body);
      renderGraphicUi();
      return r.body;
    } catch { say('Network error. Try again.'); return null; }
    finally { build.busy = false; updateGhost(true); }
  }
  const errorText = code => ({
    outside_yard: 'That spot is outside your yard or on the house footprint.', outside_interior: 'That spot is outside the room.',
    blocks_doorway: 'Keep the doorway and entry spawn clear.', height_out_of_bounds: 'Too high for this zone.', not_owner: 'Only the current owner can build here.', not_a_billboard: 'Graphics can only go on billboards and signs.',
    unknown_upload: 'That graphic is not one of this lot\'s uploads.', invalid_media_ref: 'That graphic reference is not allowed.', graphic_moderated: 'That graphic was moderated and cannot be used.',
    sign_in_required: 'Sign in with the owning wallet to build.', settlement_limit_reached: 'This zone is full (250 pieces).', piece_not_allowed_in_zone: 'That piece cannot go here.',
    prefab_not_allowed_in_zone: 'That prefab cannot go here.', nothing_to_undo: 'Nothing to undo.', nothing_to_redo: 'Nothing to redo.', settlement_revision_conflict: 'The build changed. Try again.'
  })[code] || ('Could not do that (' + (code || 'error') + ').');

  async function confirmAction() {
    const cur = build.ctx; if (!cur) return;
    if (build.tool === 'scrap') {
      if (!build.selectedId) { say('Tap a piece first, then Scrap.'); return; }
      const r = await write('delete', { id: build.selectedId });
      if (r) { say('Scrapped. Undo brings it back.'); build.selectedId = null; }
      return;
    }
    const pos = build.snapped || build.cursor;
    if (!pos) { say('Tap the ground where you want to build.'); return; }
    if (build.tool === 'move') {
      if (!build.movingId) { say('Tap one of your pieces to pick it up.'); return; }
      const it = (data.get(key(cur.propertyId, cur.zone))?.items || []).find(i => i.id === build.movingId);
      const r = await write('move', { id: build.movingId, x: pos.x, y: pos.y, z: pos.z, ry: (((it?.ry || 0) + build.ry) % 360) });
      if (r) { say('Moved.'); build.movingId = null; build.ry = 0; }
      return;
    }
    const problem = firstProblem(cur, pos);
    if (problem) { say(errorText(problem)); return; }
    if (prefabActive()) {
      const payload = { x: pos.x, y: pos.y, z: pos.z, ry: build.ry };
      if (build.blueprint) payload.blueprint = { id: 'blueprint', pieces: build.blueprint.pieces }; else payload.prefabId = build.prefabId;
      const r = await write('place-prefab', payload);
      if (r) say('Prefab placed (' + (r.placed?.length || 0) + ' pieces). Everyone nearby sees it live.');
    } else {
      const r = await write('place', { pieceId: build.pieceId, x: pos.x, y: pos.y, z: pos.z, ry: build.ry });
      if (r) say('Placed ' + (pieceById(build.pieceId)?.label || 'piece') + '.');
    }
  }

  async function history(dir) { const r = await write(dir, {}); if (r) say(dir === 'undo' ? 'Undone.' : 'Redone.'); }
  async function clearAll() {
    const now = Date.now();
    if (now - build.clearArmed > 4000) {
      build.clearArmed = now; clearBtn.textContent = 'Tap again to clear';
      say('Clear removes every piece in this zone. Tap Clear again to confirm (Undo restores).');
      setTimeout(() => { if (Date.now() - build.clearArmed >= 4000) clearBtn.textContent = 'Clear'; }, 4100);
      return;
    }
    build.clearArmed = 0; clearBtn.textContent = 'Clear';
    const r = await write('clear', {}); if (r) say('Cleared ' + (r.cleared || 0) + ' pieces. Tap Undo to restore.');
  }

  function openBlueprintDialog(mode) {
    const cur = build.ctx; if (!cur) return;
    const wrap = el('div', null, { class: 'esb-dialog', 'data-esb': 'dialog' });
    const box = el('div');
    box.appendChild(el('strong', mode === 'export' ? 'Export settlement blueprint (JSON)' : 'Import settlement blueprint (JSON)'));
    const ta = el('textarea', null, { 'data-esb': 'blueprint-text', spellcheck: 'false' });
    if (mode === 'export') { ta.value = exportBlueprint(data.get(key(cur.propertyId, cur.zone))?.items || [], { zone: cur.zone }); ta.readOnly = true; }
    else ta.placeholder = 'Paste a shared blueprint JSON here';
    const msg = el('p', mode === 'export' ? 'Copy this JSON and share it. Anyone can import it or open a PR adding it to estate-settlement-prefabs.json.' : 'Imported blueprints stamp like prefabs.');
    box.append(ta, msg);
    if (mode === 'export') {
      const copy = el('button', 'Copy', { type: 'button', 'data-esb': 'copy' });
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(ta.value); msg.textContent = 'Copied.'; } catch { ta.select(); msg.textContent = 'Select and copy the text.'; } });
      box.appendChild(copy);
    } else {
      const imp = el('button', 'Use blueprint', { type: 'button', 'data-esb': 'use-blueprint' });
      imp.addEventListener('click', () => { try { build.blueprint = importBlueprint(ta.value, catalog); build.category = 'prefabs'; build.prefabId = null; setTool('build'); renderPieces(); updateGhost(true); say('Blueprint "' + build.blueprint.name + '" ready. Aim and tap Place.'); wrap.remove(); } catch (e) { msg.textContent = e.message; } });
      box.appendChild(imp);
    }
    const close = el('button', 'Close', { type: 'button', 'data-esb': 'dialog-close' });
    close.addEventListener('click', () => wrap.remove());
    box.appendChild(close);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
  }

  async function setBuildMode(on) {
    const cur = current();
    if (on && (!cur || !cur.isOwner)) return false;
    build.on = !!on;
    toggle.setAttribute('aria-pressed', String(build.on));
    toggle.textContent = build.on ? 'Exit Build' : 'Build Mode';
    panel.hidden = !build.on;
    document.body.classList.toggle('bc-settlement-build', build.on);
    if (build.on) {
      build.ctx = cur;
      lastCtxKey = cur.propertyId + '|' + cur.zone;   // remember the lot/zone so the next tick does not treat it as a context change
      await loadCatalog();
      const v = await loadZone(cur.propertyId, cur.zone);
      syncHistoryButtons(v);
      build.category = cur.zone === 'interior' ? 'interior' : 'walls';
      build.blueprint = null; build.prefabId = null;
      setTool('build'); renderPieces();
      // Fresh default aim for this zone every time Build Mode opens (a yard aim like z=-12 is outside the interior room).
      build.cursor = { x: 0, z: cur.zone === 'yard' ? -12 : -1 };
      build.snapped = snapPoint(cur, build.cursor.x, build.cursor.z);
      updateGhost(true);
      say(cur.zone === 'interior' ? 'Interior Build Mode: tap the floor to aim, then Place.' : 'Yard Build Mode: tap the ground to aim, then Place.');
    } else {
      if (build.ghost) { factory.disposeGroup(build.ghost); build.ghost = null; }
      build.movingId = null; build.selectedId = null; build.ctx = null;
    }
    updateDebug();
    return true;
  }
  toggle.addEventListener('click', () => { void setBuildMode(!build.on); });

  let lastWorld = 0, started = false, lastCtxKey = '', interiorLoaded = new Set();
  function updateDebug() {
    window.__estateSettlement = { buildMode: build.on, tool: build.tool, liveEvents,
      ctx: build.ctx ? { propertyId: build.ctx.propertyId, zone: build.ctx.zone, isOwner: build.ctx.isOwner } : null,
      here: (() => { const c = current(); return c ? { propertyId: c.propertyId, zone: c.zone, isOwner: c.isOwner } : null; })(),
      counts: Object.fromEntries([...data.entries()].map(([k, v]) => [k, v.items.length])), ghostVisible: !!build.ghost?.visible, ghostValid: build.valid,
      cursor: build.snapped || build.cursor, toggleVisible: !toggle.hidden, listenerOpen: !!listener && listener.readyState === 1,
      graphics: (() => { const out = []; for (const [k, g] of groups) g.traverse(o => { const gd = o.userData?.billboardGraphic; if (gd) { let p = o; while (p && !p.userData.itemId) p = p.parent; out.push({ zone: k, itemId: p?.userData.itemId, state: gd.state, url: gd.url }); } }); return out; })(),
      textureCacheSize: texCache.size, graphicStats: { ...graphicStats }, graphicItemId: build.graphicId || null };
  }
  function tick() {
    if (disposed) return;
    const s = getState();
    if (!s || !s.active) { toggle.hidden = true; if (build.on) void setBuildMode(false); ensureListener(false); interiorLoaded.clear(); updateDebug(); return; }
    // The first tick already requests the world below. If it arrives first,
    // loadCatalog renders the stored zones when the catalog is ready.
    if (!started) { started = true; void loadCatalog().then(() => { void loadZoneOrigins(); }); }
    void refreshOwners();
    if (Date.now() - lastWorld > 60000) { lastWorld = Date.now(); void loadWorld(); }
    ensureListener(!!s.interior || !s.presenceOpen);
    for (const [k, g] of groups) { const [pid, zone] = k.split('|'); if (zone === 'interior') g.visible = !!s.interior && pid === s.interior.propertyId; }
    if (s.interior && !interiorLoaded.has(s.interior.propertyId)) { interiorLoaded.add(s.interior.propertyId); void loadZone(s.interior.propertyId, 'interior'); }
    if (!s.interior) interiorLoaded.clear();
    const cur = current();
    const eligible = !!cur && cur.isOwner;
    toggle.hidden = !eligible && !build.on;
    const ck = cur ? cur.propertyId + '|' + cur.zone : '';
    if (build.on && (!eligible || ck !== lastCtxKey)) void setBuildMode(false);
    if (build.on) { build.ctx = cur; lastCtxKey = ck; }
    updateDebug();
  }

  function onKey(e) {
    if (!build.on || /input|textarea/i.test(e.target?.tagName || '')) return;
    if (e.key === 'r' || e.key === 'R') rotate();
    else if (e.key === 'Escape') void setBuildMode(false);
  }
  window.addEventListener('keydown', onKey);

  return {
    tick, applyLive, setBuildMode,
    state: () => ({ buildMode: build.on, tool: build.tool, liveEvents, ctx: build.ctx, data: Object.fromEntries([...data.entries()].map(([k, v]) => [k, v.items])) }),
    dispose() {
      disposed = true; ensureListener(false);
      domElement?.removeEventListener('pointerdown', onPointerDown); domElement?.removeEventListener('pointermove', onPointerMove); domElement?.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKey);
      for (const g of groups.values()) { disposeBillboardGraphics(g); factory.disposeGroup(g); }
      if (build.ghost) factory.disposeGroup(build.ghost);
      factory.dispose(); toggle.remove(); panel.remove(); style.remove();
    }
  };
}
