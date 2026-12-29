// Seated traffic occupants (Derrik, Dec 28, 2026: "NPCs in each car"): a visible seated driver in every traffic car
// near the camera, sometimes one or two passengers, seen through the street fleet's tinted glass (traffic-art.mjs
// cabinGlass). Bodies are the citizens rigs posed exactly like the carjack seat rig and baked once
// (scripts/traffic-occupants/bake.mjs -> assets/traffic/occupants.bin + occupants.webp atlas), never skinned:
//  - far (~320 tris, vertex-coloured): every model in ONE instanced draw (per-instance model id, the other models'
//    vertices collapse to a point);
//  - near (the textured 2–3k-tri bake): one instanced draw per model in view, only within a few metres.
// Culled by the car's own frustum test in traffic.mjs + distance, capped per tier (traffic-occupants-core.mjs
// OCCUPANT_BUDGET). Both programs are linked with compileAsync while hidden, so nothing compiles mid-play.
// A car that receives a jack grant drops its bodies the same frame the carjack rig (carjack-anim.mjs) takes the same model at the
// same seat; matching jack passengers stay seated until the existing bail beat. Flags: ?occupants=0 or ?caranim=0 (off, opaque glass). Debug: window.__trafficOccupants.stats().
import * as THREE from 'three';
import { OCCUPANT_MODELS, occupantBudget, occupantPlan, occupantSeats, decodeOccupants, ambientOccupantsVisible } from './traffic-occupants-core.mjs';

export function createTrafficOccupants(c, { group, tier = c.TIER || 'medium' } = {}) {
  const B = occupantBudget(tier), nModels = Math.min(B.models, OCCUPANT_MODELS.length);
  const near = [], stats = { ready: false, failed: false, drawn: 0, near: 0, far: 0, cars: 0, skipped: 0, perModel: [], budget: B, warmed: false };
  let far = null, iModel = null, pend = [], ready = false;
  const pool = [];   // reused per-frame entries (no per-car garbage)
  const small = c.MOBILE || tier === 'low';
  const load = Promise.all([
    fetch(new URL('../assets/traffic/occupants.bin', import.meta.url)).then(r => { if (!r.ok) throw Error('occupants.bin'); return r.arrayBuffer(); }),
    new THREE.TextureLoader().loadAsync(new URL('../assets/traffic/occupants' + (small ? '-512' : '') + '.webp', import.meta.url).href),
  ]).then(([buf, tex]) => {
    const parts = decodeOccupants(buf).slice(0, nModels);
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 2;
    const nearMat = new THREE.MeshStandardMaterial({ map: tex, roughness: .82, metalness: 0 });
    nearMat.customProgramCacheKey = () => 'bc-traffic-occupants-near-1';
    for (const p of parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      g.setAttribute('normal', new THREE.Int8BufferAttribute(p.normals, 3, true));
      g.setAttribute('uv', new THREE.BufferAttribute(p.uvs, 2));
      g.setIndex(new THREE.BufferAttribute(p.indices, 1));
      const m = new THREE.InstancedMesh(g, nearMat, B.nearCap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.visible = false; m.name = 'traffic-occupants-near-' + p.id; m.userData.traffic = true;
      group.add(m); near.push(m);
    }
    // far: all models merged, a per-vertex model id; the instance's model id keeps only its own vertices
    let nv = 0, ni = 0; for (const p of parts) { nv += p.far.positions.length / 3; ni += p.far.indices.length; }
    const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 3), col = new Float32Array(nv * 3), mid = new Float32Array(nv), idx = new Uint16Array(ni), lin = new THREE.Color();
    let v0 = 0, i0 = 0;
    parts.forEach((p, k) => {
      const f = p.far, n = f.positions.length / 3;
      pos.set(f.positions, v0 * 3); nrm.set(f.normals, v0 * 3); mid.fill(k, v0, v0 + n);
      for (let i = 0; i < n; i++) { lin.setRGB(f.colors[i * 3] / 255, f.colors[i * 3 + 1] / 255, f.colors[i * 3 + 2] / 255, THREE.SRGBColorSpace); col[(v0 + i) * 3] = lin.r; col[(v0 + i) * 3 + 1] = lin.g; col[(v0 + i) * 3 + 2] = lin.b; }
      for (let i = 0; i < f.indices.length; i++) idx[i0 + i] = f.indices[i] + v0;
      v0 += n; i0 += f.indices.length;
    });
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); fg.setAttribute('normal', new THREE.Int8BufferAttribute(nrm, 3, true));
    fg.setAttribute('color', new THREE.BufferAttribute(col, 3)); fg.setAttribute('occModel', new THREE.BufferAttribute(mid, 1)); fg.setIndex(new THREE.BufferAttribute(idx, 1));
    iModel = new THREE.InstancedBufferAttribute(new Float32Array(B.cap), 1).setUsage(THREE.DynamicDrawUsage); fg.setAttribute('iOccModel', iModel);
    const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0 });
    farMat.onBeforeCompile = sh => { sh.vertexShader = 'attribute float occModel;\nattribute float iOccModel;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (abs(occModel - iOccModel) > .5) transformed = vec3(0.);'); };
    farMat.customProgramCacheKey = () => 'bc-traffic-occupants-far-1';
    far = new THREE.InstancedMesh(fg, farMat, B.cap);
    far.instanceMatrix.setUsage(THREE.DynamicDrawUsage); far.frustumCulled = false; far.count = 0; far.visible = false; far.name = 'traffic-occupants-far'; far.userData.traffic = true;
    group.add(far);
    // Link both programs now, hidden far below the city, against the composer's read buffer (same as app.js's boot warm).
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);   // a collapsed instance: drawn as nothing if a frame sneaks in
    for (const m of [near[0], far]) { m.count = 1; m.setMatrixAt(0, hide); m.instanceMatrix.needsUpdate = true; m.visible = true; }
    const done = () => { for (const m of [near[0], far]) { m.count = 0; m.visible = false; } ready = stats.ready = true; stats.warmed = true; };
    const R = c.R, rt0 = R?.getRenderTarget?.();
    try {
      if (c.comp?.readBuffer) R.setRenderTarget(c.comp.readBuffer);
      const pr = R?.compileAsync ? R.compileAsync(group, c.C, c.S) : (R?.compile?.(group, c.C), null);
      R?.setRenderTarget?.(rt0);
      if (pr?.then) pr.then(done, done); else done();
    } catch { R?.setRenderTarget?.(rt0); done(); }
  }).catch(e => { stats.failed = String(e?.message || e); });

  const local = new THREE.Matrix4(), out = new THREE.Matrix4();
  // Called by traffic.mjs for every car it draws this frame (already frustum-culled): world matrix + style + d².
  function add(car, m4, style, d2, passengers = null) {
    if (!ready || d2 > B.range * B.range || (!ambientOccupantsVisible(car) && !passengers?.length)) return;
    const e = pool[pend.length] ??= { car: null, m: new THREE.Matrix4(), style: 0, d2: 0, seats: null };
    e.car = car; e.m.copy(m4); e.style = style; e.d2 = d2; e.seats = passengers; pend.push(e);
  }
  function commit() {
    if (!ready) return;
    for (const m of near) m.count = 0;
    far.count = 0;
    const list = pend; pend = [];
    for (const e of list) {
      if (e.seats) continue; // transient scene passengers already have exact seat transforms
      const key = e.car.type * 16777216 + (e.car.col | 0) + e.style * 1e9;   // a recycled slot gets new people
      if (e.car.occKey !== key) { e.car.occKey = key; e.car.occupants = occupantPlan(e.car, e.style, nModels); }
      e.seats = occupantSeats(e.car.occupants, e.style);
    }
    list.sort((a, b) => a.d2 - b.d2);   // nearest first: they get the near bodies and survive the cap
    let n = 0, nn = 0, cars = 0;
    const near2 = B.near * B.near;
    for (const e of list) {
      const seats = e.seats;
      if (n + seats.length > B.cap) { stats.skipped++; continue; }
      cars++;
      const close = e.d2 < near2 && nn + seats.length <= B.nearCap;
      for (const s of seats) {
        local.makeTranslation(s.x, s.y, s.z); out.multiplyMatrices(e.m, local);
        const k = s.model % nModels;
        if (close) { const m = near[k]; m.setMatrixAt(m.count++, out); nn++; }
        else { iModel.array[far.count] = k; far.setMatrixAt(far.count++, out); }
        n++;
      }
    }
    for (const m of near) { if (m.count) m.instanceMatrix.needsUpdate = true; m.visible = m.count > 0; }
    if (far.count) { far.instanceMatrix.needsUpdate = true; iModel.needsUpdate = true; }
    far.visible = far.count > 0;
    stats.drawn = n; stats.near = nn; stats.far = far.count; stats.cars = cars; stats.perModel = near.map(m => m.count);
  }
  return { add, commit, load, get ready() { return ready; }, stats: () => ({ ...stats, perModel: [...stats.perModel] }), get meshes() { return [...near, far].filter(Boolean); }, models: nModels };
}
