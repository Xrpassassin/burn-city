// Real-zombie instanced horde (Nov 29, 2026). VISUAL ONLY: the licensed zombie GLBs (human / hazmat / thin) and the
// Homefront survivor, baked offline (scripts/arena-horde/bake-horde.mjs) into vertex-animation data, drawn as ONE
// InstancedMesh per model type with one shared shader program ('horde-vat', compiled at boot). Every instance has its
// own clip, phase and cadence (two clips cross-faded on state changes), its own tint / hit flash / burn / char colour.
// Phones and the low tier load the decimated 'lo' bake (~1.3-1.4k tris per zombie), desktops the 'hi' bake (<= 5k).
//
// It never reads or writes simulation state of its own: callers hand it the display copy of each zombie (position,
// yaw, speed, type, flags) and it keeps its animation state in a private Map keyed by id. Hitboxes, timing and the
// server simulation are untouched; ranked/daily fairness is covered by zombie-human-motion.test.mjs.
//
// No three.js import: the caller passes its THREE (Arena and Homefront pages share one vendor build), so this file
// also runs in node tests.
export const HORDE_BASE = new URL('./assets/zombies/horde/', import.meta.url);
export const HORDE_ARENA_MODELS = Object.freeze(['human', 'hazmat', 'thin']);
// ?horde=classic keeps the procedural rounded-box rig everywhere (also the automatic fallback when a bake fails).
export function hordeEnabled(search = typeof location !== 'undefined' ? location.search : '') {
  return new URLSearchParams(String(search).replace(/^\?/, '')).get('horde') !== 'classic';
}
export function hordeLod({ low = false, mobile = false } = {}) { return low || mobile ? 'lo' : 'hi'; }

const TAU = Math.PI * 2;
const h32 = id => { let h = 0; const s = String(id); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2654435761) >>> 0; h = Math.imul(h ^ h >>> 16, 0x45d9f3b); return (h ^ h >>> 16) >>> 0; };
export const hordePhase = id => (h32(id) % 10007) / 10007;
export const hordeJitter = id => 1 + ((h32(id) >>> 12) % 1001 / 1000 - .5) * .12;

// ---- decode one baked model (pure: no GPU; used by the loader and by tests)
export function decodeHordeBake(meta, lod, buf) {
  const L = meta.lods[lod], V = L.verts, F = meta.frames;
  const uv = new Float32Array(buf, L.uvOffset, V * 2), index = new Uint16Array(buf, L.idxOffset, L.indices);
  const qp = new Int16Array(buf, L.posOffset, V * F * 3), qn = new Int8Array(buf, L.nrmOffset, V * F * 3);
  const P = new Float32Array(V * F * 3), N = new Float32Array(V * F * 3);
  for (let i = 0; i < V * F; i++) for (let c = 0; c < 3; c++) { P[i * 3 + c] = L.min[c] + (qp[i * 3 + c] + 32768) / 65535 * L.size[c]; N[i * 3 + c] = qn[i * 3 + c] / 127; }
  return { V, F, uv, index, P, N };
}

// ---- load: fetch meta + bin + atlas, build geometry, VAT textures and the shared-program material
export async function loadHordeModels(THREE, ids, { lod = 'hi', base = HORDE_BASE, capacity = 48, fetchFn = globalThis.fetch, loadTexture } = {}) {
  const out = new Map();
  await Promise.all(ids.map(async id => {
    const meta = await (await fetchFn(new URL(id + '.horde.json', base).href)).json();
    const [buf, tex] = await Promise.all([
      fetchFn(new URL(id + '.' + lod + '.bin', base).href).then(r => { if (!r.ok) throw Error('horde ' + id + ' bin ' + r.status); return r.arrayBuffer(); }),
      loadTexture ? loadTexture(new URL(meta.lods[lod].atlas.file, base).href) : new THREE.TextureLoader().loadAsync(new URL(meta.lods[lod].atlas.file, base).href)]);
    const d = decodeHordeBake(meta, lod, buf);
    if (tex) { tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; }
    out.set(id, { id, meta, lod, ...buildHordeMesh(THREE, meta, d, tex, capacity) });
  }));
  return out;
}

export function buildHordeMesh(THREE, meta, d, tex, capacity) {
  const { V, F } = d, hP = new Uint16Array(V * F * 4), hN = new Uint16Array(V * F * 4), half = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < V * F; i++) for (let c = 0; c < 3; c++) { hP[i * 4 + c] = half(d.P[i * 3 + c]); hN[i * 4 + c] = half(d.N[i * 3 + c]); }
  const mk = a => { const t = new THREE.DataTexture(a, V, F, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  const vatP = mk(hP), vatN = mk(hN), g = new THREE.BufferGeometry(), idle = meta.clips.idle?.row ?? 0;
  const pos = new Float32Array(V * 3), nrm = new Float32Array(V * 3), vid = new Float32Array(V);
  for (let i = 0; i < V; i++) { for (let c = 0; c < 3; c++) { pos[i * 3 + c] = d.P[(idle * V + i) * 3 + c]; nrm[i * 3 + c] = d.N[(idle * V + i) * 3 + c]; } vid[i] = i; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(d.uv), 2)); g.setAttribute('vid', new THREE.BufferAttribute(vid, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(d.index), 1));
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4), aB = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  aA.setUsage(THREE.DynamicDrawUsage); aB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', aA); g.setAttribute('aB', aB);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3);
  const mesh = new THREE.InstancedMesh(g, hordeMaterial(THREE, tex, vatP, vatN, V, F), capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false;
  for (let i = 0; i < capacity; i++) mesh.setColorAt(i, new THREE.Color(1, 1, 1));   // instanceColor exists before the boot compile
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.name = 'zombie-horde-' + meta.id;
  return { mesh, aA, aB, vatP, vatN, tex, capacity, tris: d.index.length / 3 };
}

// One program for every horde model: per-model sizes ride in a uniform (never in shader text) and every material
// shares the same defines (map, alphaTest, instancing colour), so the whole horde costs one compile.
export function hordeMaterial(THREE, map, vatP, vatN, V, F) {
  const m = new THREE.MeshLambertMaterial({ map: map || null, color: 0xffffff, alphaTest: .18 });
  const vatInfo = new THREE.Vector4(V, F, 0, 0);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { vatP: { value: vatP }, vatN: { value: vatN }, vatInfo: { value: vatInfo } });
    sh.vertexShader = 'attribute float vid;\nattribute vec4 aA;\nattribute vec4 aB;\nuniform sampler2D vatP;\nuniform sampler2D vatN;\nuniform vec4 vatInfo;\n'
      + 'vec3 vatRows(vec4 c){ float f = c.w > .5 ? fract(c.z) * c.y : clamp(c.z, 0., 1.) * (c.y - 1.); float f0 = floor(f);\n'
      + '  float f1 = c.w > .5 ? mod(f0 + 1., c.y) : min(f0 + 1., c.y - 1.); return vec3(c.x + f0, c.x + f1, f - f0); }\n'
      + 'vec3 vatAt(sampler2D t, vec3 r){ float u = (vid + .5) / vatInfo.x; return mix(texture2D(t, vec2(u, (r.x + .5) / vatInfo.y)).xyz, texture2D(t, vec2(u, (r.y + .5) / vatInfo.y)).xyz, r.z); }\n'
      + sh.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 vrA = vatRows(aA), vrB = vatRows(vec4(aB.xyz, 1.));\nvec3 objectNormal = normalize(mix(vatAt(vatN, vrA), vatAt(vatN, vrB), aB.w));')
        .replace('#include <begin_vertex>', 'vec3 transformed = mix(vatAt(vatP, vrA), vatAt(vatP, vrB), aB.w);');
  };
  m.customProgramCacheKey = () => 'horde-vat';
  return m;
}

// ---- animation state (private, keyed by id): which clip, where in it, the clip it is fading out of
// states: idle | walk | run | crawl | attack | death. Unknown roles fall back to walk / idle.
export function createHordeMotion() {
  const st = new Map(); let frame = 0;
  function clipFor(meta, state) {
    const c = meta.clips; if (c[state]) return [state, c[state]];
    if (state === 'run' || state === 'crawl') return ['walk', c.walk];
    if (state === 'death') return ['idle', c.idle];
    return c.walk && state !== 'idle' ? ['walk', c.walk] : ['idle', c.idle];
  }
  return {
    // returns { A:[row,frames,phase,loop], B:[row,frames,phase,w], role } for this frame
    step(id, meta, state, dt, { speed = 0, scale = 1, running = false, oneShotTime = null } = {}) {
      let s = st.get(id);
      const [role, clip] = clipFor(meta, state);
      if (!s) { s = { role, clip, ph: role === 'death' ? 0 : hordePhase(id), prev: null, pph: 0, w: 0, f: frame }; st.set(id, s); }
      if (s.role !== role) {
        const loco = r => r === 'walk' || r === 'run' || r === 'crawl';
        s.prev = s.clip; s.pph = s.ph; s.w = 1;
        s.ph = role === 'death' || role === 'attack' ? 0 : loco(role) && loco(s.role) ? s.ph : hordePhase(id);
        s.role = role; s.clip = clip;
      }
      s.f = frame;
      const clamp = x => Math.max(.3, Math.min(2.2, x));
      let rate = 1;
      if (role === 'walk' || role === 'run' || role === 'crawl') {
        const v = clip.speed > .05 ? clip.speed * scale : (running ? 3.5 : 1.4) * scale;
        rate = clamp(speed / v * hordeJitter(id)) * (state === 'crawl' && role !== 'crawl' ? .6 : 1);
        if (state === 'run' && role === 'walk' && !(clip.speed > .05)) rate = clamp(speed / (3.5 * scale) * hordeJitter(id));
      } else rate = hordeJitter(id);
      if (role === 'death' && oneShotTime != null) s.ph = Math.min(1, oneShotTime / clip.duration);
      else s.ph = clip.loop ? (s.ph + dt * rate / clip.duration) % 1 : Math.min(1, s.ph + dt * rate / clip.duration);
      if (s.w > 0) s.w = Math.max(0, s.w - dt / .18);
      const p = s.prev || clip;
      return { A: [clip.row, clip.frames, s.ph, clip.loop ? 1 : 0], B: [p.row, p.frames, s.pph, s.w], role };
    },
    sweep() { frame++; if (frame % 120) return; for (const [id, s] of st) if (frame - s.f > 120) st.delete(id); },
    forget(id) { st.delete(id); },
    get size() { return st.size; }
  };
}

// ---- per-frame writer: begin(), put(...) per visible body, end(); one draw per model type that has bodies
export function createHordeWriter(THREE, models) {
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
  const n = new Map();
  return {
    begin() { for (const id of models.keys()) n.set(id, 0); },
    put(id, x, y, z, yaw, pitch, roll, sx, sy, sz, anim, r, g, b) {
      const m = models.get(id); if (!m) return false; const i = n.get(id); if (i >= m.capacity) return false;
      Q.setFromEuler(E.set(pitch, yaw, roll)); M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)); m.mesh.setMatrixAt(i, M);
      m.mesh.setColorAt(i, C.setRGB(r, g, b));
      m.aA.setXYZW(i, anim.A[0], anim.A[1], anim.A[2], anim.A[3]); m.aB.setXYZW(i, anim.B[0], anim.B[1], anim.B[2], anim.B[3]);
      n.set(id, i + 1); return true;
    },
    end() {
      let draws = 0;
      for (const [id, m] of models) { const c = n.get(id) || 0; m.mesh.count = c; m.mesh.visible = c > 0; if (c) { draws++; m.mesh.instanceMatrix.needsUpdate = true; m.mesh.instanceColor.needsUpdate = true; m.aA.needsUpdate = true; m.aB.needsUpdate = true; } }
      return draws;
    },
    counts() { return Object.fromEntries(n); }
  };
}

// Warm the one shared program before the first body shows (no mid-session compile): compile against the real
// scene (its lights + fog) with every mesh holding one instance, then hide them again.
export async function compileHorde(renderer, camera, scene, models, THREE) {
  if (!renderer || !camera) return false;
  const g = new THREE.Group();
  for (const m of models.values()) { m.mesh.count = 1; g.add(m.mesh); }
  try { await (renderer.compileAsync ? renderer.compileAsync(g, camera, scene) : renderer.compile(g, camera, scene)); }
  finally { for (const m of models.values()) { g.remove(m.mesh); m.mesh.count = 0; } }
  return true;
}
