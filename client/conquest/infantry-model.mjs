// Reuses licensed city crowd meshes and baked walks, one instanced draw per loaded model.
import * as THREE from 'three';
const ASSETS = new URL('../assets/citizens/', import.meta.url), TROOPS = new URL('../assets/conquest/troops/', import.meta.url);
// Dec 28, 2026: 'infantry' = the Incursion soldier (soldier-kit.mjs), baked beside its full rig; the citizen ids are ?soldiers=classic
const baseOf = id => id === 'infantry' ? TROOPS : ASSETS;
// Distant soldiers never shrink below a readable silhouette: the crowd shader pushes each vertex out along its normal by up to
// x.y pixels' worth of world size (capped at x.z m), so 6–10 cm limbs stay ~1–2 px wide at 60 m on a 1x phone screen instead of
// breaking into dots. x.x = drawing-buffer height (set by the page on resize). x.y = 0 = off (classic look).
export const crowdGrow = { value: new THREE.Vector3(720, 0, 0) };

const PRIMARY = 'army-officer';
// Dec 10, 2026: two shared soldier models for every faction (faction told apart by tint), so phones load two bodies, not
// three or four (Derrik's iPhone had trouble loading the cast). Vorr/Lattice get their own foe sets in a later PR.
const ALT = Object.freeze({
  league: 'patrol-officer', corsairs: 'patrol-officer', covenant: 'patrol-officer',
  vorr: 'patrol-officer', lattice: 'patrol-officer',
});

// low tier (phones) loads ONE far crowd model (the smallest); the near pool (troops-near.mjs) still shows both bodies close up
export const conquestInfantryRoster = (me, foe, { low = false, soldiers = false } = {}) =>
  soldiers ? ['infantry'] : low ? [ALT[foe] || PRIMARY] : [...new Set([PRIMARY, ALT[me], ALT[foe]].filter(Boolean))];

// Existing stable bot IDs are serialized to co-op guests. Don't use random choice
// or current class (classes may change on respawn).
export function conquestInfantrySkin(faction, id, soldiers = false) {
  if (soldiers) return 'infantry';
  return Number.isSafeInteger(id) && id % 3 !== 0 ? ALT[faction] || PRIMARY : PRIMARY;
}

// Kill switch ?soldierfog=0: distant soldiers fade into the fog like the terrain again (main before #931).
const SOLDIER_FOG = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('soldierfog') === '0');
function soldierFog(sh) {
  if (!SOLDIER_FOG) return;
  // Keep the silhouette distinct farther across the map. Materials still depth-test
  // against terrain and scenery; nothing is outlined or drawn through cover.
  sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>',
    THREE.ShaderChunk.fog_fragment.replace('smoothstep( fogNear, fogFar,', 'smoothstep( fogNear + 20.0, fogFar + 95.0,'));
}
function farBaseMaterial(meta, tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: .85, metalness: 0, emissive: 0x101418,
    alphaTest: meta.alphaCutoff ?? 0, side: meta.alphaCutoff ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = soldierFog;
  m.customProgramCacheKey = () => 'soldier-still';
  return m;
}

function farMaterial(meta, tex, vatP, vatN) {
  const m = farBaseMaterial(meta, tex);
  // One shared program for every far model: the per-model sizes ride in a uniform instead of being baked into the
  // shader text, so the crowd costs one shader compile instead of one per model (each compile stalls the frame
  // when a new model's first instances appear).
  const vatInfo = new THREE.Vector4(meta.verts, meta.frames, meta.walkFrames, meta.idleFrame);
  m.onBeforeCompile = sh => {
    soldierFog(sh);
    Object.assign(sh.uniforms, { vatP: { value: vatP }, vatN: { value: vatN }, vatInfo: { value: vatInfo }, vatGrow: crowdGrow });
    sh.vertexShader = `attribute float vid;\nattribute vec2 aAnim;\nuniform sampler2D vatP;\nuniform sampler2D vatN;\nuniform vec4 vatInfo;\nuniform vec3 vatGrow;\n` + sh.vertexShader
      .replace('#include <project_vertex>', `#include <project_vertex>
{ float vatPx = -mvPosition.z * 2.0 / (projectionMatrix[1][1] * vatGrow.x);
  mvPosition.xyz += normalize(transformedNormal) * min(vatPx * vatGrow.y, vatGrow.z); gl_Position = projectionMatrix * mvPosition; }`)
      .replace('#include <beginnormal_vertex>', `float vatF = fract(aAnim.x) * vatInfo.z;
float vf0 = floor(vatF), vft = vatF - vf0, vf1 = mod(vf0 + 1.0, vatInfo.z);
vec2 vu0 = vec2((vid + .5) / vatInfo.x, (vf0 + .5) / vatInfo.y), vu1 = vec2(vu0.x, (vf1 + .5) / vatInfo.y);
vec2 vuIdle = vec2(vu0.x, (vatInfo.w + .5) / vatInfo.y);
vec3 objectNormal = normalize(mix(texture2D(vatN, vuIdle).xyz, mix(texture2D(vatN, vu0).xyz, texture2D(vatN, vu1).xyz, vft), aAnim.y));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(texture2D(vatP, vuIdle).xyz, mix(texture2D(vatP, vu0).xyz, texture2D(vatP, vu1).xyz, vft), aAnim.y);');
  };
  m.customProgramCacheKey = () => 'vat-shared';
  return m;
}

export async function loadConquestInfantry(cap, id = PRIMARY) {
  const [meta, bin, tex] = await Promise.all([
    fetch(new URL(`${id}.far.json`, baseOf(id))).then(r => { if (!r.ok) throw Error('Infantry metadata unavailable'); return r.json(); }),
    fetch(new URL(`${id}.far.bin`, baseOf(id))).then(r => { if (!r.ok) throw Error('Infantry mesh unavailable'); return r.arrayBuffer(); }),
    new THREE.TextureLoader().loadAsync(new URL(`${id}.far.webp`, baseOf(id)).href)]);
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  const V = meta.verts, Fr = meta.frames;
  const uv = new Float32Array(bin, meta.uvOffset, V * 2), idx = new Uint16Array(bin, meta.idxOffset, meta.indices);
  const qp = new Int16Array(bin.slice(meta.posOffset, meta.posOffset + V * Fr * 6)), qn = new Int8Array(bin, meta.nrmOffset, V * Fr * 3);
  // vertex-animation tables as half floats (~0.5 MB GPU per model instead of ~1 MB)
  const P = new Float32Array(V * Fr * 4), N = new Float32Array(V * Fr * 4), hP = new Uint16Array(V * Fr * 4), hN = new Uint16Array(V * Fr * 4);
  for (let i = 0; i < V * Fr; i++) for (let c = 0; c < 3; c++) {
    P[i * 4 + c] = meta.min[c] + (qp[i * 3 + c] + 32768) / 65535 * meta.size[c]; N[i * 4 + c] = qn[i * 3 + c] / 127;
    hP[i * 4 + c] = THREE.DataUtils.toHalfFloat(P[i * 4 + c]); hN[i * 4 + c] = THREE.DataUtils.toHalfFloat(N[i * 4 + c]);
  }
  const mk = d => { const t = new THREE.DataTexture(d, V, Fr, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  const vatP = mk(hP), vatN = mk(hN), g = new THREE.BufferGeometry(), rest = meta.idleFrame * V;
  const pos = new Float32Array(V * 3), nrm = new Float32Array(V * 3), vid = new Float32Array(V);
  for (let i = 0; i < V; i++) { for (let c = 0; c < 3; c++) { pos[i * 3 + c] = P[(rest + i) * 4 + c]; nrm[i * 3 + c] = N[(rest + i) * 4 + c]; } vid[i] = i; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('vid', new THREE.BufferAttribute(vid, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); anim.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAnim', anim);
  const mesh = new THREE.InstancedMesh(g, farMaterial(meta, tex, vatP, vatN), cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'cq_infantry_' + id;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  function useStillModel() {
    mesh.material.dispose();
    vatP.dispose();
    vatN.dispose();
    mesh.material = farBaseMaterial(meta, tex);
  }
  return { meta, mesh, anim, stride: meta.strideMetersPerCycle, useStillModel };
}
