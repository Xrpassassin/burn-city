// Token logos on the client (Derrik, Nov 28, 2026): each token's own logo on its tower crown + tower card.
// Data: GET /api/logos (server/token-logos.js; issuer xrp-ledger.toml, then XRPLMeta, then Bithomp; everything served from our origin).
//   - ECO + promoted districts, medium/high tier: ONE instanced draw of camera-facing crown badges (atlas texture, 64 px cells).
//     The program is compiled with the rest of the city at boot (app.js adds the mesh to the warm-up list with a 1x1 placeholder),
//     so the atlas arriving later only swaps a texture: no new program mid-session.
//   - low tier (phones): no extra WebGL draw at all. The logo goes into the tower's existing DOM label as a CSS sprite of the
//     32 px atlas (one image request for every tower).
//   - meme quarter: painted into the existing name-plate atlas on the crowns (memes-circle.mjs), so 0 extra draws on any tier.
//   - tower cards: the 128 px logo (/api/logos/t/<issuer-currency>.webp).
// Kill switch: ?logos=0 (client) / LOGOS=0 (server). Pure helpers are exported for token-logos.test.mjs.
export const KEY_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}-[0-9A-Za-z]{3,40}$/;
export const logosOff = search => new URLSearchParams(search || '').get('logos') === '0';
// uv rect (u0, v0, du, dv) of atlas cell `i` (flipY texture: v grows upward), inset half a texel so neighbours never bleed in
export function cellRect(i, cols, rows, cell) {
  const c = i % cols, r = Math.floor(i / cols), W = cols * cell, H = rows * cell, ix = .5 / W, iy = .5 / H;
  return [c / cols + ix, 1 - (r + 1) / rows + iy, 1 / cols - 2 * ix, 1 / rows - 2 * iy];
}
// CSS sprite for a DOM label: background-position/size of cell `i` drawn at `px` pixels
export function spriteCss(i, cols, rows, px) { const c = i % cols, r = Math.floor(i / cols); return { pos: `${-c * px}px ${-r * px}px`, size: `${cols * px}px ${rows * px}px` }; }
export const logoUrl = key => KEY_RE.test(key || '') ? '/api/logos/t/' + key + '.webp' : null;
// where a district's crown badge sits (tower-local, before the group's scale): just above the roof, inside the spire's lower half,
// pushed toward the camera in the shader so the spire never hides it; world size from the roof width, clamped for readability
export function badgeSpot(n) { const roof = n.roofY != null ? n.roofY : (n.h || 20) * .85, sp = n.spH || 0, cw = n.roofCw || n.w || 3;
  return { y: roof + Math.min(sp * .42, 9) + 1.2, size: Math.max(3.2, Math.min(9, Math.max(cw * 1.6, (n.h0 || n.h || 20) * .06))) }; }

let state = null;
// fetch the index + the atlas image for this tier; resolves null when off, missing or failing (towers simply keep no logo)
export async function loadLogos({ tier = 'medium', search = location.search, fetchImpl = fetch } = {}) {
  if (logosOff(search)) return null; if (state) return state;
  try {
    const r = await fetchImpl('/api/logos', { cache: 'no-cache' }); if (!r.ok) return null; const idx = await r.json(); if (!idx || !idx.ok || !idx.keys) return null;
    const cell = tier === 'low' ? 32 : 64, src = idx.atlas && idx.atlas[cell]; if (typeof src !== 'string' || !src.startsWith('/api/logos/')) return null;
    const img = new Image(); img.decoding = 'async'; img.src = src; await img.decode();
    state = { idx, img, cell, src, cols: idx.cols, rows: idx.rows, has: k => Object.hasOwn(idx.keys, k), index: k => idx.keys[k], rect: k => cellRect(idx.keys[k], idx.cols, idx.rows, cell), url: logoUrl, credits: idx.credits || [] };
    window.__tokenLogos = state; try { dispatchEvent(new CustomEvent('bc-logos', { detail: state })); } catch (_) {}
    return state;
  } catch (e) { return null; }
}

// ONE instanced draw for every district crown badge (medium/high). opts: { fogUniforms, tail, fogV } from app.js.
export function crownBadges(THREE, { max = 160, fogUniforms = {}, tail = '', fogV = '#include <fog_pars_vertex>' } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1), aCell = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  geo.setAttribute('aCell', aCell); geo.setAttribute('aCol', aCol);
  const ph = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); ph.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({ fog: true, uniforms: { ...fogUniforms, map: { value: ph } },
    vertexShader: `attribute vec4 aCell;attribute vec3 aCol;varying vec2 vUv;varying vec4 vCell;varying vec3 vCol;\n${fogV}\nvoid main(){mat4 M=modelMatrix*instanceMatrix;vec3 c=(M*vec4(0.,0.,0.,1.)).xyz;float s=length(M[0].xyz);
vec4 mvPosition=viewMatrix*vec4(c,1.);mvPosition.z+=s*.9;mvPosition.xy+=position.xy*s;gl_Position=projectionMatrix*mvPosition;vUv=position.xy+.5;vCell=aCell;vCol=aCol;\n#include <fog_vertex>\n}`,
    fragmentShader: `uniform sampler2D map;varying vec2 vUv;varying vec4 vCell;varying vec3 vCol;\n#include <fog_pars_fragment>\nvoid main(){vec2 d=vUv-.5;float r=length(d);if(r>.5)discard;
vec2 q=(vUv-.5)/.84+.5;vec4 t=texture2D(map,vCell.xy+clamp(q,0.,1.)*vCell.zw);t.rgb=pow(t.rgb,vec3(2.2));
vec3 col=mix(vec3(.018,.02,.03),t.rgb,t.a*step(r,.42));col=mix(col,vCol*1.4,smoothstep(.425,.445,r));gl_FragColor=vec4(col,1.);\n${tail}\n}` });
  const mesh = new THREE.InstancedMesh(geo, mat, max); mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'logo-crowns'; mesh.userData.noBatch = 1;
  const M = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0), P = new THREE.Vector3(), Q = new THREE.Quaternion(), SC = new THREE.Vector3();
  let list = [];
  return {
    mesh,
    // nodes: the districts that have a logo; L: loadLogos() state; tex: THREE texture of L.img
    set(nodes, L, tex) { list = nodes.filter(n => n.key && L.has(n.key)).slice(0, max);
      list.forEach((n, i) => { aCell.setXYZW(i, ...L.rect(n.key)); const c = n.col || { r: 1, g: 1, b: 1 }; aCol.setXYZ(i, c.r, c.g, c.b); });
      aCell.needsUpdate = aCol.needsUpdate = true; mat.uniforms.map.value = tex; mesh.count = list.length; this.update(); return list.length; },
    // follows the live size easing, the restyle dip and the promoted LOD (a hidden tower group hides its badge)
    update() { list.forEach((n, i) => { const g = n.group; if (!g || !g.visible || !mesh.parent) { mesh.setMatrixAt(i, Z); return; } const b = badgeSpot(n);
      P.set(n.pos.x, b.y * g.scale.y, n.pos.z); M.compose(P, Q, SC.setScalar(b.size * Math.max(.75, Math.min(1.4, g.scale.x)))); mesh.setMatrixAt(i, M); });
      mesh.instanceMatrix.needsUpdate = true; },
    count: () => list.length,
  };
}
