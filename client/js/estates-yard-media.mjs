// Estates Phase 3B: yard media client (art canvases, TV-like displays, 6-face textured cubes).
// Standalone ES module: no imports from scene/terrain files and no service-worker changes.
// Three.js is passed in by the caller, so this file has no hard dependency on a specific Three build.
//
//   import { createYardMediaRenderer, mountYardMediaEditor, validateYardMediaImageUrl } from './js/estates-yard-media.mjs';
//
// All DOM is built with createElement/textContent (never innerHTML with untrusted strings).

export const YARD_MEDIA_KINDS = Object.freeze(['canvas', 'tv_display', 'textured_cube']);
export const YARD_MEDIA_FACES = Object.freeze(['front', 'back', 'left', 'right', 'top', 'bottom']);
export const YARD_MEDIA_FRAME_STYLES = Object.freeze(['plain', 'wood', 'metal', 'gold', 'neon', 'black', 'white']);
export const YARD_MEDIA_REPORT_REASONS = Object.freeze(['offensive', 'sexual', 'violence', 'hate', 'spam', 'copyright', 'other']);
export const YARD_MEDIA_BOUNDS = Object.freeze({ x: [-16, 16], y: [0, 12], z: [-15, 15], rotation: [-Math.PI * 2, Math.PI * 2], scale: [0.25, 4] });

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif)$/i;
const UNSAFE_TEXT_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;
const UPLOAD_PATH_RE = /^\/api\/estates\/yard-media\/image\?id=yu_[a-f0-9]{20}$/;

function privateIpv4(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

// Mirrors server/estate-yard-media.js validateImageUrl. Also accepts the same-origin uploaded-image path the server returns.
export function validateYardMediaImageUrl(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 512 || UNSAFE_TEXT_RE.test(raw) || /\s/.test(raw) || raw.includes('\\')) return null;
  if (UPLOAD_PATH_RE.test(raw)) return raw;
  if (!/^https:\/\//i.test(raw)) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (raw.slice(8).split(/[/?#]/)[0].includes('@')) return null;
  if (u.port && u.port !== '443') return null;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!h || h === 'localhost' || /\.(localhost|local|internal|lan|home|intranet|corp)$/.test(h)) return null;
  if (!h.includes('.') && !h.startsWith('[')) return null;
  if (/^\d+$/.test(h) || /^0x/i.test(h) || privateIpv4(h)) return null;
  if (h.startsWith('[')) {
    const v6 = h.slice(1, -1);
    if (v6 === '::1' || v6 === '::' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^::ffff:/.test(v6)) return null;
  }
  let p;
  try { p = decodeURIComponent(u.pathname); } catch { return null; }
  if (!IMAGE_EXT_RE.test(p)) return null;
  return u.href;
}

// ------------------------------------------------------------------ Three.js rendering

const FRAME_COLORS = { plain: 0x8a6a45, wood: 0x6b4423, metal: 0x9aa0a6, gold: 0xd4af37, neon: 0x22e0ff, black: 0x151515, white: 0xf2f2f2 };
const PLACEHOLDER_COLORS = { moderated: ['#3a3a3a', '#c9c9c9', 'Hidden by moderation'], missing: ['#2b3a4a', '#d0dbe6', 'No image'], error: ['#4a2b2b', '#f0d0d0', 'Image unavailable'] };

function placeholderTexture(THREE, kind) {
  const [bg, fg, label] = PLACEHOLDER_COLORS[kind] || PLACEHOLDER_COLORS.missing;
  if (typeof document === 'undefined' || !THREE.CanvasTexture) {
    const t = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  }
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = fg; ctx.lineWidth = 6; ctx.strokeRect(12, 12, 232, 232);
  ctx.fillStyle = fg; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 128, 220);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function loadTexture(THREE, url, loader, onFail) {
  const safe = validateYardMediaImageUrl(url);
  if (!safe) { if (onFail) onFail('invalid_url'); return null; }
  const l = loader || new THREE.TextureLoader();
  if (typeof l.setCrossOrigin === 'function') l.setCrossOrigin('anonymous');
  try {
    return l.load(safe, t => { if (t && 'colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; }, undefined, () => { if (onFail) onFail('load_failed'); });
  } catch { if (onFail) onFail('load_failed'); return null; }
}

function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      const seen = new Set();
      for (const k of ['map', 'emissiveMap']) { const t = m[k]; if (t && !seen.has(t) && t.userData && t.userData.yardMediaOwned) { seen.add(t); t.dispose(); } }
      m.dispose();
    }
  });
}

function setPlaceholder(THREE, material, kind, state, slot) {
  const ph = placeholderTexture(THREE, kind); ph.userData.yardMediaOwned = true;
  if (material.map && material.map.userData && material.map.userData.yardMediaOwned) material.map.dispose();
  material.map = ph;
  if (material.emissiveMap) material.emissiveMap = ph;
  material.needsUpdate = true;
  state.fallbacks.add(slot);
}

function applyTexture(THREE, material, url, loader, state, slot) {
  if (!url) { setPlaceholder(THREE, material, 'missing', state, slot); return; }
  const tex = loadTexture(THREE, url, loader, () => setPlaceholder(THREE, material, 'error', state, slot));
  if (!tex) { setPlaceholder(THREE, material, 'error', state, slot); return; }
  tex.userData.yardMediaOwned = true;
  material.map = tex;
  if ('emissiveIntensity' in material && material.emissiveIntensity > 0) material.emissiveMap = tex;
  material.needsUpdate = true;
}

/**
 * Build a Three.js Object3D for one yard media item (as returned by GET /api/estates/yard-media).
 * Returns a Group positioned/rotated/scaled from the item. group.userData.yardMedia describes what was built.
 */
export function buildYardMediaMesh(THREE, item, options = {}) {
  if (!THREE || !item) throw new TypeError('THREE and item are required');
  const group = new THREE.Group();
  const state = { fallbacks: new Set(), kind: item.kind, moderated: !!item.moderated };
  const frameColor = FRAME_COLORS[item.frameStyle] ?? FRAME_COLORS.plain;
  const loader = options.loader;
  const std = (params) => new THREE.MeshStandardMaterial(params);
  const moderatedPlaceholder = (material) => setPlaceholder(THREE, material, 'moderated', state, 'moderated');

  if (item.kind === 'textured_cube') {
    // BoxGeometry material order: +x (right), -x (left), +y (top), -y (bottom), +z (front), -z (back).
    const order = ['right', 'left', 'top', 'bottom', 'front', 'back'];
    const mats = order.map(face => {
      const m = std({ color: 0xffffff, roughness: 0.8 });
      m.name = 'yard-media-face-' + face;
      if (item.moderated) moderatedPlaceholder(m);
      else applyTexture(THREE, m, item.faces && item.faces[face], loader, state, face);
      return m;
    });
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats);
    cube.name = 'yard-media-cube';
    cube.position.y = 0.5;
    group.add(cube);
  } else if (item.kind === 'tv_display') {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 0.08), std({ color: 0x111111, roughness: 0.4, metalness: 0.3 }));
    bezel.name = 'yard-media-tv-bezel'; bezel.position.y = 1.15;
    const screenMat = std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.3 });
    if (item.moderated) moderatedPlaceholder(screenMat);
    else applyTexture(THREE, screenMat, item.imageUrl, loader, state, 'screen');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.88), screenMat);
    screen.name = 'yard-media-tv-screen'; screen.position.set(0, 1.15, 0.045);
    const standMat = std({ color: 0x222222, metalness: 0.5, roughness: 0.5 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8), standMat);
    pole.name = 'yard-media-tv-stand'; pole.position.y = 0.33;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.4), standMat);
    base.name = 'yard-media-tv-base'; base.position.y = 0.02;
    group.add(bezel, screen, pole, base);
  } else {
    const backing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.06), std({ color: frameColor, roughness: 0.7 }));
    backing.name = 'yard-media-canvas-frame'; backing.position.y = 1.3;
    const artMat = std({ color: 0xffffff, roughness: 0.9 });
    if (item.moderated) moderatedPlaceholder(artMat);
    else applyTexture(THREE, artMat, item.imageUrl, loader, state, 'art');
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.94), artMat);
    art.name = 'yard-media-canvas-art'; art.position.set(0, 1.3, 0.035);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.08), std({ color: frameColor }));
    post.name = 'yard-media-canvas-post'; post.position.y = 0.4;
    group.add(backing, art, post);
  }

  const clamp = (v, range, d) => (Number.isFinite(v) ? Math.min(range[1], Math.max(range[0], v)) : d);
  group.position.set(clamp(item.x, YARD_MEDIA_BOUNDS.x, 0), clamp(item.y, YARD_MEDIA_BOUNDS.y, 0), clamp(item.z, YARD_MEDIA_BOUNDS.z, 0));
  group.rotation.set(clamp(item.rotX, YARD_MEDIA_BOUNDS.rotation, 0), clamp(item.rotY, YARD_MEDIA_BOUNDS.rotation, 0), clamp(item.rotZ, YARD_MEDIA_BOUNDS.rotation, 0));
  group.scale.setScalar(clamp(item.scale, YARD_MEDIA_BOUNDS.scale, 1));
  group.name = 'yard-media-' + String(item.id || 'item');
  group.userData.yardMedia = { id: item.id, kind: item.kind, moderated: state.moderated, fallbacks: state.fallbacks };
  group.userData.disposeYardMedia = () => disposeObject(group);
  return group;
}

/**
 * Keeps a set of yard media meshes in a scene/group in sync with server data.
 *   const r = createYardMediaRenderer({ THREE, scene });
 *   r.setItems(itemsFromApi);  r.dispose();
 */
export function createYardMediaRenderer({ THREE, scene, parent, loader } = {}) {
  if (!THREE) throw new TypeError('THREE is required');
  const root = new THREE.Group();
  root.name = 'estate-yard-media';
  const host = parent || scene;
  if (host) host.add(root);
  const meshes = new Map();
  function clear() {
    for (const m of meshes.values()) { root.remove(m); disposeObject(m); }
    meshes.clear();
  }
  return {
    root,
    meshes,
    setItems(items) {
      clear();
      for (const item of Array.isArray(items) ? items : []) {
        if (!item || !YARD_MEDIA_KINDS.includes(item.kind) || item.status === 'removed') continue;
        const mesh = buildYardMediaMesh(THREE, item, { loader });
        meshes.set(item.id, mesh);
        root.add(mesh);
      }
      return meshes.size;
    },
    clear,
    dispose() { clear(); if (root.parent) root.parent.remove(root); }
  };
}

// ------------------------------------------------------------------ touch-friendly panel

const STYLE_ID = 'estate-yard-media-style';
const CSS = [
  '.eym{font:15px/1.4 system-ui,sans-serif;color:#f2ede4;background:#1d1a17;border:1px solid #4a4036;border-radius:12px;padding:12px;box-sizing:border-box;max-width:100%;overflow-x:hidden}',
  '.eym *{box-sizing:border-box;max-width:100%}',
  '.eym h3{margin:0 0 8px;font-size:17px}',
  '.eym-list{list-style:none;margin:0 0 10px;padding:0;display:grid;gap:8px}',
  '.eym-item{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:#2a2520;border-radius:10px;padding:8px}',
  '.eym-thumb{width:56px;height:56px;object-fit:cover;border-radius:6px;background:#444;flex:0 0 56px}',
  '.eym-thumb-ph{display:flex;align-items:center;justify-content:center;font-size:11px;text-align:center;color:#ddd}',
  '.eym-meta{flex:1 1 140px;min-width:0;overflow-wrap:anywhere}',
  '.eym-actions{display:flex;gap:6px;flex-wrap:wrap}',
  '.eym button,.eym select,.eym input,.eym textarea{min-height:44px;min-width:44px;font:inherit;border-radius:8px;border:1px solid #6b5d4d;background:#332d27;color:#fff;padding:6px 10px}',
  '.eym button{cursor:pointer;touch-action:manipulation}',
  '.eym button[disabled]{opacity:.5;cursor:default}',
  '.eym button.eym-primary{background:#b5622a;border-color:#d07a3e}',
  '.eym label{display:flex;flex-direction:column;gap:2px;font-size:13px;flex:1 1 120px;min-width:0}',
  '.eym-grid{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}',
  '.eym-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}',
  '.eym-status{min-height:20px;font-size:13px;color:#f0c98a}',
  '.eym-form{border-top:1px solid #4a4036;margin-top:8px;padding-top:8px;width:100%}',
  '.eym-report{background:#2a2520;border-radius:10px;padding:8px;margin-top:6px;width:100%}'
].join('\n');

function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const s = doc.createElement('style');
  s.id = STYLE_ID; s.textContent = CSS;
  doc.head.appendChild(s);
}

function el(doc, tag, props = {}, children = []) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else if (k.startsWith('data-')) n.setAttribute(k, v);
    else if (k === 'aria') for (const [a, b] of Object.entries(v)) n.setAttribute('aria-' + a, b);
    else n[k] = v;
  }
  for (const c of children) if (c) n.appendChild(c);
  return n;
}

const KIND_LABEL = { canvas: 'Art canvas', tv_display: 'TV display', textured_cube: 'Textured cube' };
const cap = s => s[0].toUpperCase() + s.slice(1);
const uploadRefFromPath = p => 'upload:' + new URL(p, 'http://x').searchParams.get('id');

/**
 * Mount the yard media panel.
 *   mountYardMediaEditor({ container, propertyId, isOwner, apiBase, token, onChange })
 * Owners get add/edit/move/rotate/scale/delete/clear/undo. Visitors get a read-only list with Report (no wallet).
 * Returns { refresh, destroy, getItems }.
 */
export function mountYardMediaEditor({ container, propertyId, isOwner = false, apiBase = '', token = null, getToken = null, onChange = null, fetchImpl = null } = {}) {
  if (!container) throw new TypeError('container is required');
  const doc = container.ownerDocument || document;
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  ensureStyle(doc);
  let items = [];
  let undoDepth = 0;
  let editing = null; // null | 'new' | item id
  let destroyed = false;

  const root = el(doc, 'section', { class: 'eym', 'data-eym-mode': isOwner ? 'owner' : 'visitor', aria: { label: 'Yard media' } });
  container.appendChild(root);

  const authHeaders = () => {
    const t = typeof getToken === 'function' ? getToken() : token;
    return t ? { authorization: 'Bearer ' + t } : {};
  };
  async function api(method, path, body) {
    const res = await doFetch(apiBase + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(path.endsWith('/report') ? {} : authHeaders()) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { status: res.status, ok: res.ok, data };
  }

  function setStatus(msg, bad = false) {
    const s = root.querySelector('.eym-status');
    if (s) { s.textContent = msg || ''; s.style.color = bad ? '#ff9b8a' : '#f0c98a'; }
  }

  function thumb(item) {
    const url = item.kind === 'textured_cube' ? (item.faces && (item.faces.front || Object.values(item.faces)[0])) : item.imageUrl;
    const safe = item.moderated ? null : validateYardMediaImageUrl(url);
    if (!safe) return el(doc, 'div', { class: 'eym-thumb eym-thumb-ph', text: item.moderated ? 'Hidden' : 'No image', aria: { hidden: 'true' } });
    const img = el(doc, 'img', { class: 'eym-thumb', alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
    img.crossOrigin = 'anonymous';
    img.addEventListener('error', () => { img.replaceWith(el(doc, 'div', { class: 'eym-thumb eym-thumb-ph', text: 'Unavailable' })); });
    img.src = safe.startsWith('/') ? apiBase + safe : safe;
    return img;
  }

  function reportBox(item) {
    const box = el(doc, 'div', { class: 'eym-report', 'data-report-for': item.id });
    const reason = el(doc, 'select', { aria: { label: 'Report reason' }, 'data-report-reason': item.id });
    for (const r of YARD_MEDIA_REPORT_REASONS) reason.appendChild(el(doc, 'option', { value: r, text: cap(r) }));
    const note = el(doc, 'input', { type: 'text', maxLength: 300, placeholder: 'Optional note', aria: { label: 'Report note' } });
    const send = el(doc, 'button', { type: 'button', text: 'Send report', class: 'eym-primary', 'data-report-send': item.id });
    const cancel = el(doc, 'button', { type: 'button', text: 'Cancel' });
    cancel.addEventListener('click', () => box.remove());
    send.addEventListener('click', async () => {
      send.disabled = true;
      const r = await api('POST', '/api/estates/yard-media/report', { itemId: item.id, reason: reason.value, note: note.value });
      if (r.ok) { box.textContent = r.data && r.data.duplicate ? 'You already reported this item. Thank you.' : 'Report sent. Thank you.'; }
      else { send.disabled = false; setStatus(r.status === 429 ? 'Too many reports, please try later.' : 'Could not send report.', true); }
    });
    box.append(el(doc, 'div', { class: 'eym-grid' }, [reason, note]), el(doc, 'div', { class: 'eym-actions' }, [send, cancel]));
    return box;
  }

  function numberField(label, key, value, range, step = 0.1) {
    const input = el(doc, 'input', { type: 'number', value: String(value ?? 0), min: String(range[0]), max: String(range[1]), step: 'any', 'data-field': key, inputMode: 'decimal' });
    return el(doc, 'label', { text: label }, [input]);
  }

  function editorForm(item) {
    const form = el(doc, 'form', { class: 'eym-form', noValidate: true, 'data-eym-form': item ? item.id : 'new' }); // server validates bounds; show its error instead of a silent HTML5 min/max block
    const kind = el(doc, 'select', { 'data-field': 'kind', aria: { label: 'Media type' } });
    for (const k of YARD_MEDIA_KINDS) kind.appendChild(el(doc, 'option', { value: k, text: KIND_LABEL[k] }));
    if (item) kind.value = item.kind;
    const title = el(doc, 'input', { type: 'text', maxLength: 80, value: item ? item.title || '' : '', 'data-field': 'title' });
    const frame = el(doc, 'select', { 'data-field': 'frameStyle', aria: { label: 'Frame style' } });
    for (const f of YARD_MEDIA_FRAME_STYLES) frame.appendChild(el(doc, 'option', { value: f, text: cap(f) }));
    if (item) frame.value = item.frameStyle || 'plain';
    const image = el(doc, 'input', { type: 'url', maxLength: 512, placeholder: 'https://.../image.png', 'data-field': 'imageUrl', value: item && item.imageUrl && !item.imageUrl.startsWith('/') ? item.imageUrl : '' });
    const imageLabel = el(doc, 'label', { text: 'Image URL (https, png/jpg/webp/gif/avif)' }, [image]);
    const upload = el(doc, 'input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'data-field': 'upload', aria: { label: 'Upload image (PNG/JPEG/WebP, max 512 KB)' } });
    const uploadLabel = el(doc, 'label', { text: 'Or upload (PNG/JPEG/WebP, max 512 KB)' }, [upload]);
    const facesWrap = el(doc, 'div', { class: 'eym-grid', 'data-faces': '1' });
    for (const f of YARD_MEDIA_FACES) {
      const v = item && item.faces && item.faces[f] && !item.faces[f].startsWith('/') ? item.faces[f] : '';
      facesWrap.appendChild(el(doc, 'label', { text: cap(f) + ' face URL' }, [el(doc, 'input', { type: 'url', maxLength: 512, value: v, 'data-face': f, placeholder: 'https://...' })]));
    }
    const syncKind = () => { const cube = kind.value === 'textured_cube'; facesWrap.hidden = !cube; imageLabel.hidden = cube; uploadLabel.hidden = cube; };
    kind.addEventListener('change', syncKind);
    const b = YARD_MEDIA_BOUNDS;
    const pos = el(doc, 'div', { class: 'eym-grid' }, [
      numberField('X (m)', 'x', item ? item.x : 0, b.x),
      numberField('Y height (m)', 'y', item ? item.y : 0, b.y),
      numberField('Z (m)', 'z', item ? item.z : 0, b.z),
      numberField('Rotate X (rad)', 'rotX', item ? item.rotX : 0, b.rotation),
      numberField('Rotate Y (rad)', 'rotY', item ? item.rotY : 0, b.rotation),
      numberField('Rotate Z (rad)', 'rotZ', item ? item.rotZ : 0, b.rotation),
      numberField('Scale', 'scale', item ? item.scale : 1, b.scale, 0.05)
    ]);
    const save = el(doc, 'button', { type: 'submit', text: item ? 'Save changes' : 'Add to yard', class: 'eym-primary', 'data-action': 'save' });
    const cancel = el(doc, 'button', { type: 'button', text: 'Cancel' });
    cancel.addEventListener('click', () => { editing = null; render(); });
    form.append(
      el(doc, 'div', { class: 'eym-grid' }, [el(doc, 'label', { text: 'Type' }, [kind]), el(doc, 'label', { text: 'Title (optional)' }, [title]), el(doc, 'label', { text: 'Frame' }, [frame])]),
      el(doc, 'div', { class: 'eym-grid' }, [imageLabel, uploadLabel]),
      facesWrap, pos,
      el(doc, 'div', { class: 'eym-actions' }, [save, cancel])
    );
    syncKind();
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      save.disabled = true;
      try {
        const body = { propertyId, kind: kind.value, title: title.value, frameStyle: frame.value };
        if (item) body.id = item.id;
        for (const k of ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'scale']) body[k] = Number(form.querySelector('[data-field="' + k + '"]').value);
        if (kind.value === 'textured_cube') {
          const faces = {};
          for (const f of YARD_MEDIA_FACES) {
            const v = form.querySelector('[data-face="' + f + '"]').value.trim();
            if (!v) continue;
            if (!validateYardMediaImageUrl(v) || v.startsWith('/')) { setStatus('Face "' + f + '" needs a safe https image URL.', true); return; }
            faces[f] = v;
          }
          if (item && item.kind === 'textured_cube' && item.faces) for (const f of YARD_MEDIA_FACES) if (!faces[f] && item.faces[f] && item.faces[f].startsWith('/')) faces[f] = uploadRefFromPath(item.faces[f]);
          body.faces = faces;
        } else {
          let ref = image.value.trim();
          if (upload.files && upload.files[0]) {
            const file = upload.files[0];
            if (file.size > 512 * 1024) { setStatus('Upload must be 512 KB or smaller.', true); return; }
            const up = await doFetch(apiBase + '/api/estates/yard-media/upload?propertyId=' + encodeURIComponent(propertyId), { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...authHeaders() }, body: file });
            const ud = await up.json().catch(() => null);
            if (!up.ok || !ud || !ud.ref) { setStatus('Upload rejected: ' + ((ud && ud.error) || up.status), true); return; }
            ref = ud.ref;
          } else if (!ref && item && item.imageUrl && item.imageUrl.startsWith('/')) {
            ref = uploadRefFromPath(item.imageUrl);
          }
          if (!ref.startsWith('upload:') && !validateYardMediaImageUrl(ref)) { setStatus('Use a safe https image URL (png/jpg/webp/gif/avif).', true); return; }
          body.imageUrl = ref;
        }
        const r = await api('POST', '/api/estates/yard-media/upsert', body);
        if (!r.ok) { setStatus('Could not save: ' + ((r.data && r.data.error) || r.status), true); return; }
        editing = null;
        applyLot(r.data);
        setStatus(item ? 'Saved.' : 'Added.');
      } finally { save.disabled = false; }
    });
    return form;
  }

  function applyLot(data) {
    if (data && Array.isArray(data.items)) items = data.items;
    if (data && Number.isFinite(data.undoDepth)) undoDepth = data.undoDepth;
    render();
    if (typeof onChange === 'function') onChange(items.slice());
  }

  async function ownerAction(path, body, okMsg) {
    const r = await api('POST', path, { propertyId, ...body });
    if (!r.ok) { setStatus('Failed: ' + ((r.data && r.data.error) || r.status), true); return; }
    applyLot(r.data);
    setStatus(okMsg);
  }

  function render() {
    if (destroyed) return;
    root.replaceChildren();
    root.appendChild(el(doc, 'h3', { text: isOwner ? 'Your yard media' : 'Yard media' }));
    if (isOwner) {
      const add = el(doc, 'button', { type: 'button', text: '+ Add media', class: 'eym-primary', 'data-action': 'add' });
      add.disabled = editing === 'new';
      add.addEventListener('click', () => { editing = 'new'; render(); });
      const undo = el(doc, 'button', { type: 'button', text: 'Undo', 'data-action': 'undo' });
      undo.disabled = undoDepth <= 0;
      undo.addEventListener('click', () => ownerAction('/api/estates/yard-media/undo', {}, 'Undid last change.'));
      const clear = el(doc, 'button', { type: 'button', text: 'Clear all', 'data-action': 'clear' });
      clear.disabled = items.length === 0;
      clear.addEventListener('click', () => {
        if (clear.dataset.confirm !== '1') { clear.dataset.confirm = '1'; clear.textContent = 'Tap again to clear'; return; }
        ownerAction('/api/estates/yard-media/clear', {}, 'Cleared. Use Undo to restore.');
      });
      root.appendChild(el(doc, 'div', { class: 'eym-toolbar' }, [add, undo, clear]));
    }
    const list = el(doc, 'ul', { class: 'eym-list', 'data-eym-list': '1' });
    if (!items.length) list.appendChild(el(doc, 'li', { class: 'eym-item', text: 'No yard media on this lot yet.', 'data-empty': '1' }));
    for (const item of items) {
      const li = el(doc, 'li', { class: 'eym-item', 'data-item-id': item.id, 'data-kind': item.kind });
      const meta = el(doc, 'div', { class: 'eym-meta' });
      meta.appendChild(el(doc, 'div', { text: (KIND_LABEL[item.kind] || item.kind) + (item.title ? ': ' + item.title : '') }));
      const detail = item.moderated ? 'Hidden by moderation' : ('x ' + item.x + ', y ' + item.y + ', z ' + item.z + ' | rotY ' + item.rotY + ' | scale ' + item.scale +
        (item.kind === 'textured_cube' ? ' | ' + Object.keys(item.faces || {}).length + ' faces' : ''));
      meta.appendChild(el(doc, 'div', { text: detail, class: 'eym-detail' }));
      const actions = el(doc, 'div', { class: 'eym-actions' });
      if (isOwner) {
        const edit = el(doc, 'button', { type: 'button', text: 'Edit', 'data-action': 'edit' });
        edit.addEventListener('click', () => { editing = item.id; render(); });
        const del = el(doc, 'button', { type: 'button', text: 'Delete', 'data-action': 'delete' });
        del.addEventListener('click', () => ownerAction('/api/estates/yard-media/delete', { id: item.id }, 'Deleted. Use Undo to restore.'));
        actions.append(edit, del);
      } else {
        const rep = el(doc, 'button', { type: 'button', text: 'Report', 'data-action': 'report' });
        rep.addEventListener('click', () => { if (!li.querySelector('.eym-report')) li.appendChild(reportBox(item)); });
        actions.appendChild(rep);
      }
      li.append(thumb(item), meta, actions);
      if (isOwner && editing === item.id) li.appendChild(editorForm(item));
      list.appendChild(li);
    }
    root.appendChild(list);
    if (isOwner && editing === 'new') root.appendChild(editorForm(null));
    root.appendChild(el(doc, 'div', { class: 'eym-status', role: 'status', aria: { live: 'polite' } }));
  }

  async function refresh() {
    const r = await api('GET', '/api/estates/yard-media?propertyId=' + encodeURIComponent(propertyId));
    if (!r.ok) { setStatus('Could not load yard media.', true); return; }
    applyLot(r.data);
  }

  render();
  refresh();
  return {
    refresh,
    getItems: () => items.slice(),
    destroy() { destroyed = true; root.remove(); }
  };
}
