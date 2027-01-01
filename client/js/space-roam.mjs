// Open space for CB1 (lazy: city-space.mjs imports this only once a pilot boards CB1).
// The zone lives in the City scene far above BURN City (SPACE_ORIGIN) on its own camera layer, so the City is
// simply not drawn while you are up here and no new lights or scenes exist: the ISS / CB1 keep the City's light
// set (their programs never recompile) and every space program is warmed with compileAsync before the switch.
// Draws: sky 1, stars 1, sun 1 (2 with ?p2sun=0), Earth 2, Moon 1, Meme Planet 1, belt 1 (instanced), speed lines 1.
// HUD: speed + nearest destination in the flight bar, one marker per destination (edge arrow when off-screen)
// and one compact proximity prompt placed with the notify lane's slot picker (never mid-screen).
import { keyNames, matchesSpaceKey, SPACE_SETTINGS_EVENT } from './space-control-settings.mjs';
import { createSpacePromptPicker, promptId } from './space-prompt-picker.mjs';
import * as THREE from 'three';
import { buildMemesGlobe } from './memes-planet-globe.mjs';
import { P2, sunTexture, labelSide, hudKeepouts, polish2Css, SKY_PAINTED_SUN } from '../space/polish2.mjs';
import { PROMPT_AVOID, GROWS, GROW, placePromptSlot, flightRadioKey } from './space-prompt-place.mjs';
import { BURN_CITY_BEACON, BODIES, EARTH, SPACE_ORIGIN, SUN_DIR, bodyCenter, destinations, edgeMarker, formatRange, streakAmount, chaseFov } from './space-roam-core.mjs';
import { orbitPalette } from './chain-city.mjs';
import { flightAudio } from '../space/flight-audio.mjs';
import { SPACE_FX_ON, PLANET_FX, ATMO_SHELL, atmosphereFxMaterial, rockGeometry, rockFxMaterial } from '../space/space-fx.mjs';

export const SPACE_LAYER = 5;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ORIGIN = V(SPACE_ORIGIN.x, SPACE_ORIGIN.y, SPACE_ORIGIN.z);
const SUN = V(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
const SKY_R = 30000;
export const SKYBOX_ON = (() => { try { return new URLSearchParams(location.search).get('skybox') !== '0'; } catch { return true; } })();
const SKY_DIR = new URL('../assets/space/sky/', import.meta.url);

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

function skyTexture(low) {
  const W = low ? 1024 : 2048, H = W / 2, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), r = rng(7);
  x.fillStyle = '#020309'; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'lighter';
  const band = u => H * (.47 + .12 * Math.sin(u * Math.PI * 2 + .6));   // a tilted milky band across the sky
  const pal = [[120, 50, 170], [40, 110, 190], [200, 90, 60], [40, 170, 160], [170, 60, 120]];
  for (let i = 0; i < (low ? 70 : 130); i++) {
    const u = r(), px = u * W, py = band(u) + (r() - .5) * H * (i < 40 ? .5 : .22), rad = W * (.02 + r() * (i < 40 ? .12 : .05));
    const [cr, cg, cb] = pal[Math.floor(r() * pal.length)], a = .03 + r() * (i < 40 ? .07 : .05);
    for (const off of [0, W, -W]) {   // wrap the seam
      if (px + off + rad < 0 || px + off - rad > W) continue;
      const g = x.createRadialGradient(px + off, py, 0, px + off, py, rad);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`); g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      x.fillStyle = g; x.fillRect(px + off - rad, py - rad, rad * 2, rad * 2);
    }
  }
  // faint star dust only; the stars themselves are crisp screen-size points (a texel is several pixels on a phone)
  for (let i = 0; i < (low ? 500 : 1200); i++) {
    const u = r(), py = band(u) + (r() - .5) * H * .25, b = Math.floor(30 + r() * 50);
    x.fillStyle = `rgb(${b},${b},${Math.floor(b * 1.1)})`; x.fillRect(u * W, py, 1, 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
function glowTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) g.addColorStop(o, col); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p,float oct){float a=.5,s=0.;for(int i=0;i<5;i++){if(float(i)>=oct)break;s+=a*n3(p);p*=2.03;a*=.5;}return s;}`;

// One program for Earth and the Moon (kind/colours are uniforms, never baked into the shader text).
const FX = SPACE_FX_ON;
function planetMaterial(kind, oct, extra = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN }, uKind: { value: kind }, uOct: { value: oct }, uFreq: { value: kind ? 4 : 22 }, uT: { value: 0 }, uCity: { value: V(0, 1, 0) },
      uOcean: {value:V(.008,.04,.13)}, uShore:{value:V(.02,.13,.3)},
      uTerrain:{value:V(.1,.22,.07)}, uHigh:{value:V(.4,.33,.2)},
      uCityLight:{value:V(1.,.6,.25)}, uBeacon:{value:V(1.,.45,.12)}, uBeaconSize:{value:.014}, ...extra },
    vertexShader: `varying vec3 vN;varying vec3 vO;${FX ? PLANET_FX.vpars : ''}
void main(){vO=normalize(position);vN=normalize(mat3(modelMatrix)*normal);${FX ? PLANET_FX.vmain : ''}gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 uSun;uniform float uKind;uniform float uOct;uniform float uFreq;uniform float uT;uniform vec3 uCity,uOcean,uShore,uTerrain,uHigh,uCityLight,uBeacon;uniform float uBeaconSize;varying vec3 vN;varying vec3 vO;
${NOISE}${FX ? PLANET_FX.fpars : ''}
void main(){vec3 n=normalize(vN),o=vO;float lit=dot(n,uSun),day=smoothstep(-.15,.25,lit),sh=max(lit,0.);vec3 col;
 if(uKind<.5){
  float h=fbm(o*uFreq+vec3(4.2),uOct),land=smoothstep(.5,.535,h);
  vec3 sea=mix(uOcean,uShore,smoothstep(.25,.5,h));
  vec3 gr=mix(uTerrain,uHigh,smoothstep(.56,.74,h));
  col=mix(sea,gr,land);
  float cl=smoothstep(.56,.78,fbm(o*uFreq*1.9+vec3(uT*.002,1.7,0.),uOct));col=mix(col,vec3(.96),cl*.65);
  col*=.03+1.15*sh;
  float city=smoothstep(.62,.74,n3(o*uFreq*30.))*land*(1.-cl);col+=uCityLight*city*(1.-day)*.8;
  float burn=1.-smoothstep(0.,uBeaconSize,distance(o,uCity));col+=uBeacon*burn*(1.1-day*.6);${FX ? PLANET_FX.earth : ''}
 }else{
  float h=fbm(o*uFreq+vec3(9.1),uOct),cr=smoothstep(.55,.7,n3(o*uFreq*3.5))*.35;
  col=mix(vec3(.26,.25,.24),vec3(.62,.6,.57),h)-cr*.25;col*=.02+1.05*sh;${FX ? PLANET_FX.moon : ''}
 }
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}`
  });
}
function atmosphereMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN } }, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN;varying vec3 vW;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 uSun;varying vec3 vN;varying vec3 vW;
void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float f=pow(clamp(1.-abs(dot(n,v)),0.,1.),2.6);
 float s=clamp(dot(n,uSun)+.35,0.,1.);gl_FragColor=vec4(vec3(.25,.55,1.)*f*s*1.6,1.);
 #include <colorspace_fragment>
}`
  });
}
function rockMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN } },
    vertexShader: `varying vec3 vN;varying float vK;
void main(){mat4 m=modelMatrix;
#ifdef USE_INSTANCING
 m=modelMatrix*instanceMatrix;vK=fract(sin(dot(instanceMatrix[3].xyz,vec3(12.9898,78.233,37.719)))*43758.5453);
#else
 vK=.5;
#endif
 vN=normalize(mat3(m)*normal);gl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 uSun;varying vec3 vN;varying float vK;
void main(){float l=max(dot(normalize(vN),uSun),0.);vec3 c=mix(vec3(.3,.26,.22),vec3(.55,.5,.45),vK);
 gl_FragColor=vec4(c*(.06+1.1*l),1.);
 #include <colorspace_fragment>
}`
  });
}
function streakMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uAmt: { value: 0 }, uLen: { value: 10 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aSeed;uniform float uT;uniform float uLen;uniform float uAmt;varying float vA;
void main(){float z=mod(aSeed.z+uT,240.)-200.;vec3 p=vec3(aSeed.x,aSeed.y,z+aSeed.w*uLen);
 vA=uAmt*smoothstep(-200.,-150.,z)*(1.-smoothstep(0.,30.,z));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying float vA;void main(){gl_FragColor=vec4(vec3(.65,.9,1.)*vA,1.);}`
  });
}

function css() {
  polish2Css();
  const s = document.createElement('style');
  s.textContent = `body.bc-space #labels,body.bc-space .lbl,body.bc-space #minimap,body.bc-space #mm,body.bc-space .npcTag,body.bc-space .npcBub,body.bc-space .pbub,body.bc-space #rChip,body.bc-space #evbanner,body.bc-space #tourCap,body.bc-space #info,body.bc-space #tip,body.bc-space .bc-city-only{display:none!important}
#bcSpRoam{position:fixed;inset:0;pointer-events:none;z-index:44;font:600 12px system-ui;color:#e7fbff}
#bcSpRoam .sr-m{position:absolute;left:0;top:0;display:flex;align-items:center;gap:4px;white-space:nowrap;will-change:transform;text-shadow:0 1px 2px #000}
#bcSpRoam .sr-m i{display:block;width:10px;height:10px;border:2px solid var(--c);transform:rotate(45deg);box-sizing:border-box}
#bcSpRoam .sr-m.off i{width:0;height:0;border:7px solid transparent;border-left:12px solid var(--c);transform:rotate(var(--a,0rad));transform-origin:30% 50%}
#bcSpRoam .sr-m.off span{display:none}#bcSpRoam .sr-m.sel i{box-shadow:0 0 8px var(--c)}#bcSpRoam .sr-m.flip{flex-direction:row-reverse}
#bcSpRoam .sr-m span{background:#04121dc4;border-radius:5px;padding:1px 5px}
#bcSpPrompt{position:fixed;left:0;top:0;z-index:46;pointer-events:auto;min-height:44px;max-width:260px;border-radius:12px;border:1px solid #94ffb6;background:#06261ae8;color:#eafff0;font:700 14px/1.2 system-ui;padding:6px 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 0 18px #94ffb655;touch-action:manipulation;transition-property:background,border-color,color,box-shadow!important}
#bcSpPrompt[data-action=scan]{border-color:#9fd8ff;background:#071c2ae8;color:#e6f6ff;box-shadow:none}
#bcSpPrompt small{font-weight:500;opacity:.8;font-size:12px;margin-left:6px}
#bcSpPrompt.sp-2l{white-space:normal;text-align:left;line-height:1.12}#bcSpPrompt.sp-2l small{display:block;margin:2px 0 0!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* On a short landscape screen the two full 44px choices need to fit above
   the centred radio caption. Reduce only the panel's dead padding. */
@media(max-height:360px) and (orientation:landscape){#bcSpChoices{padding:3px 8px!important}#bcSpChoices>p{margin:0 0 2px!important;line-height:1.2}#bcSpChoices button{margin:1px 0!important}}
#bcSpFade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:60;transition:opacity .35s}#bcSpFade.on{opacity:1}
#bcSpFade[data-scene=arrival]{display:grid;place-items:center;text-align:center;box-sizing:border-box;padding:24px;background:radial-gradient(ellipse at 50% 60%,#19394a,#0b1726 42%,#04080f 78%);color:#eefbff;transition-duration:.12s}
#bcSpFade:not([data-scene=arrival]) .fwArrival,#bcSpFade:not(.on) .fwArrival{visibility:hidden}
.fwArrival{max-width:100%;display:grid;justify-items:center;gap:clamp(5px,2vmin,16px);font:600 .76rem system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase}
.fwArrival strong{font-size:clamp(1.65rem,8vmin,4.6rem);line-height:1;letter-spacing:.09em}
.fwArrival span{color:#b1dce9}
.fwArrival i{width:clamp(34px,13vmin,88px);height:clamp(34px,13vmin,88px);border:1px solid #6aa6b8;border-radius:50%;display:grid;place-items:center;transform:rotate(-24deg)}
.fwArrival i::before{content:"";width:144%;height:45%;border:1px solid #abe7f0;border-radius:50%}
@media(prefers-reduced-motion:reduce){#bcSpFade{transition:none!important}}`;
  document.head.append(s);
}

const WHITE = new THREE.Color(0xffffff);
export function createSpaceRoam({ city, onAction, bodies = BODIES }) {
  const c = city, S = c.S, C = c.C, low = c.TIER === 'low', audio = flightAudio(city);
  css();
  const root = new THREE.Group(); root.name = 'space_roam'; root.position.copy(ORIGIN); S.add(root);
  const add = (o, parent = root) => { parent.add(o); return o; };

  // sky (follows the camera) + crisp bright stars
  const sky = new THREE.Group(); sky.name = 'space_sky'; S.add(sky);
  const skyMesh = add(new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24),
    new THREE.MeshBasicMaterial({ map: skyTexture(low), side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })), sky);
  skyMesh.renderOrder = -20; skyMesh.frustumCulled = false;
  // Deep Space skybox (client/assets/space/sky, CC-BY-4.0 Jungle Jim; ?skybox=0 keeps the procedural sky above): swaps the
  // dome's geometry + map once loaded (same MeshBasic program: map was already on), texture uploaded before the swap.
  const skybox = { on: SKYBOX_ON, status: SKYBOX_ON ? 'loading' : 'off', lo: !!(c.MOBILE || low) };
  if (SKYBOX_ON) (async () => {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const g = await new GLTFLoader().loadAsync(new URL(skybox.lo ? 'sky-deep-lo.glb' : 'sky-deep.glb', SKY_DIR).href);
      let m = null; g.scene.traverse(o => { if (o.isMesh && !m) m = o; }); if (!m?.material?.map) throw new Error('no sky mesh');
      const geo = m.geometry.clone(); if (P2.sun) geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(SKY_PAINTED_SUN.x, SKY_PAINTED_SUN.y, SKY_PAINTED_SUN.z).normalize(), SUN)); geo.scale(SKY_R, SKY_R, SKY_R); geo.computeBoundingSphere();
      const map = m.material.map; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 1;
      try { c.R?.initTexture?.(map); } catch {}
      const old = skyMesh.material.map, oldGeo = skyMesh.geometry; skyMesh.geometry = geo; skyMesh.material.map = map; skyMesh.material.needsUpdate = false;
      old?.dispose?.(); oldGeo.dispose(); skybox.status = 'ready';
    } catch (e) { skybox.status = 'error'; skybox.error = String(e?.message || e).slice(0, 120); console.warn('space skybox', e); }
  })();
  {
    const r = rng(11), n = low ? 600 : 1300, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), b = .45 + r() ** 2 * .55, w = r();
      pos.set([Math.cos(a) * s * SKY_R * .9, u * SKY_R * .9, Math.sin(a) * s * SKY_R * .9], i * 3);
      col.set([b * (.85 + w * .15), b * .92, b * (.85 + (1 - w) * .15)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.8 * Math.min(2.5, c.R?.getPixelRatio?.() || 1), sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })), sky);
    stars.renderOrder = -19; stars.frustumCulled = false;
  }
  // sun: hot core + wide halo (planets occlude it: depth test on). Polish pass 2 (?p2sun=0 = the two sprites): ONE sprite
  // whose texture holds disc + corona + rays, so core and glow can't read as two objects; one draw instead of two.
  let sunCore, sunHalo = null;
  if (P2.sun) {
    const tx = new THREE.CanvasTexture(sunTexture(low ? 256 : 512)); tx.colorSpace = THREE.SRGBColorSpace;
    sunCore = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), sky);
    sunCore.position.copy(SUN).multiplyScalar(SKY_R * .8); sunCore.scale.setScalar(14000); sunCore.renderOrder = -18; sunCore.name = 'space_sun';
  } else {
    sunCore = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([[0, '#ffffff'], [.12, '#fff6dc'], [.3, 'rgba(255,214,140,.55)'], [1, 'rgba(255,170,80,0)']]),
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), sky);
    sunHalo = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([[0, 'rgba(255,220,170,.5)'], [.25, 'rgba(255,170,90,.16)'], [1, 'rgba(255,120,60,0)']]),
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: .8 })), sky);
    sunCore.position.copy(SUN).multiplyScalar(SKY_R * .8); sunHalo.position.copy(sunCore.position);
    sunCore.scale.setScalar(2600); sunHalo.scale.setScalar(13000); sunCore.renderOrder = sunHalo.renderOrder = -18;
  }

  const at = b => V(b.x, b.y, b.z);
  // Earth (BURN City glows on top) + atmosphere shell
  const earthMat = planetMaterial(0, low ? 4 : 5, {});
  const earth = add(new THREE.Mesh(new THREE.SphereGeometry(EARTH.radius, low ? 96 : 128, low ? 64 : 96), earthMat));
  earth.position.copy(at(EARTH)); earth.name = 'space_earth';
  // ?spacefx=0: the old thin fresnel shell; otherwise an analytic limb glow (space-fx.mjs) on a slightly taller shell
  const atmo = add(FX ? new THREE.Mesh(new THREE.SphereGeometry(EARTH.radius * ATMO_SHELL, low ? 64 : 96, low ? 48 : 64), atmosphereFxMaterial(THREE, { sun: SUN, center: at(EARTH).add(ORIGIN), radius: EARTH.radius }))
    : new THREE.Mesh(new THREE.SphereGeometry(EARTH.radius * 1.012, 96, 64), atmosphereMaterial()));
  atmo.position.copy(earth.position); atmo.renderOrder = 1;
  const cityBeacon = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([[0, '#fff1d0'], [.2, 'rgba(255,140,40,.7)'], [1, 'rgba(255,90,20,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  cityBeacon.position.set(BURN_CITY_BEACON.x, BURN_CITY_BEACON.y, BURN_CITY_BEACON.z); cityBeacon.scale.setScalar(520);
  // Moon (same program as Earth, uniforms differ)
  const moonB = BODIES.find(b => b.id === 'moon');
  const moon = add(new THREE.Mesh(new THREE.SphereGeometry(moonB.radius, 48, 32), planetMaterial(1, low ? 3 : 4)));
  moon.position.copy(at(moonB)); moon.name = 'space_moon';
  // Meme Planet: the same globe the City shows (and the planet page lands on), larger, plus a soft glow
  const planetB = BODIES.find(b => b.id === 'memes-planet');
  const globe = add(buildMemesGlobe(planetB.radius, low, P2.planet ? { detail: true, sun: SUN } : {}));
  globe.position.copy(at(planetB)); globe.quaternion.setFromUnitVectors(V(0, 1, 0), V(.3, .8, .52).normalize());
  const globeGlow = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([[0, 'rgba(110,240,255,0)'], [.62, 'rgba(110,240,255,0)'], [.7, 'rgba(120,240,255,.35)'], [1, 'rgba(90,140,255,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  globeGlow.position.copy(globe.position); globeGlow.scale.setScalar(planetB.radius * 2.9);
  // asteroid belt: one instanced draw, slow spin
  const beltB = BODIES.find(b => b.id === 'belt');
  const belt = new THREE.Group(); belt.position.copy(at(beltB)); add(belt);
  const N = low ? 160 : c.TIER === 'high' ? 460 : 300;
  const rocks = FX ? new THREE.InstancedMesh(rockGeometry(THREE, low), rockFxMaterial(THREE, { sun: SUN, low }), N) : new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), rockMaterial(), N);
  { const r = rng(3), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(), s = V();
    const gauss = () => (r() + r() + r() - 1.5) / 1.5;
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, rad = beltB.radius + gauss() * beltB.width * .5, k = r() < .06 ? 40 + r() * 50 : 5 + r() ** 2 * 30;
      p.set(Math.cos(a) * rad, gauss() * beltB.width * .2, Math.sin(a) * rad);
      q.setFromEuler(e.set(r() * 6.3, r() * 6.3, r() * 6.3)); s.set(k * (.7 + r() * .6), k * (.6 + r() * .5), k * (.7 + r() * .6));
      rocks.setMatrixAt(i, m.compose(p, q, s));
    }
    rocks.instanceMatrix.needsUpdate = true; rocks.computeBoundingSphere(); }
  belt.add(rocks);
  // speed lines around the camera
  const SL = 140, seeds = new Float32Array(SL * 2 * 4), sr = rng(5);
  for (let i = 0; i < SL; i++) { const a = sr() * Math.PI * 2, rr = 7 + sr() * 30, z = sr() * 240; for (let e = 0; e < 2; e++) seeds.set([Math.cos(a) * rr, Math.sin(a) * rr * .7, z, e], (i * 2 + e) * 4); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SL * 2 * 3), 3)); sg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const streakMat = streakMaterial(), streaks = new THREE.LineSegments(sg, streakMat); streaks.frustumCulled = false; streaks.renderOrder = 5; S.add(streaks);

  const owned = [root, sky, streaks];
  for (const o of owned) o.traverse(x => x.layers.set(SPACE_LAYER));

  // ---- warm every program now (against the composer's read buffer, as app.js does), before the first frame up here
  const ready = (async () => {
    const R = c.R; if (!R) return;
    const rt0 = R.getRenderTarget();
    try {
      if (c.comp) R.setRenderTarget(c.comp.readBuffer);
      const jobs = owned.map(o => R.compileAsync ? R.compileAsync(o, C, S) : R.compile(o, C, S));
      R.setRenderTarget(rt0); await Promise.all(jobs);
    } catch (e) { R.setRenderTarget(rt0); }
  })();

  // ---- HUD: destination markers + the proximity prompt
  const hud = document.createElement('div'); hud.id = 'bcSpRoam'; hud.hidden = true; document.body.append(hud);
  const COLORS = { 'memes-planet': '#6ff3ff', iss: '#ffffff', earth: '#ffb067', moon: '#d6d2c8', belt: '#c8a98a', 'burn-station': '#ff8a3a' };
  const marks = new Map(bodies.map(b => {
    const el = document.createElement('div'); el.className = 'sr-m'; el.style.setProperty('--c', COLORS[b.id] || '#fff');
    el.innerHTML = '<i></i><span></span>'; hud.append(el); return [b.id, { el, label: el.querySelector('span'), last: '' }];
  }));
  const newPlanets = bodies.filter(b => b.kind === 'civilization');
  const planetGeo = newPlanets.length ? new THREE.SphereGeometry(1, low ? 16 : 24, low ? 10 : 16) : null;
  const pilotPlanets = newPlanets.map(b => {
    const spec=orbitPalette(b.city);
    const cool=b.city==='sui';
    const palette=spec?[spec.ocean,spec.shore,spec.terrain,spec.high,spec.cityLight,spec.beacon]:cool?[[.005,.08,.2],[.022,.2,.52],[.08,.19,.35],[.42,.57,.7],[.23,.8,1],[.45,.88,1]]:
      [[.028,.008,.13],[.11,.016,.3],[.07,.25,.12],[.23,.42,.17],[.5,.98,.45],[.75,.5,1]];
    const keys=['uOcean','uShore','uTerrain','uHigh','uCityLight','uBeacon'];
    const color=Object.fromEntries(keys.map((k,i)=>[k,{value:V(...palette[i])}]));
    const texture=planetMaterial(0,low?2:3,{...color,uFreq:{value:spec?.freq||(cool?12:16)},uCity:{value:V(0,.26,.96).normalize()},uBeaconSize:{value:.1}});
    const o = add(new THREE.Mesh(planetGeo, texture));
    o.position.copy(at(b)); o.scale.setScalar(b.radius); o.layers.set(SPACE_LAYER); return o;
  });
  const promptEl = document.createElement('button'); promptEl.type = 'button'; promptEl.id = 'bcSpPrompt'; promptEl.setAttribute('data-gm-avoid',''); promptEl.hidden = true;
  document.body.append(promptEl);
  const picker = createSpacePromptPicker();
  const choices = document.createElement('div');
  choices.id = 'bcSpChoices'; choices.setAttribute('data-gm-avoid',''); choices.hidden = true; choices.setAttribute('role','group'); choices.setAttribute('aria-label','Nearby flight actions');
  choices.style.cssText = 'position:fixed;z-index:49;top:max(env(safe-area-inset-top),8px);left:50%;transform:translateX(-50%);width:min(290px,76vw);max-height:min(58dvh,330px);overflow:auto;padding:8px;border-radius:12px;background:#07101eed;border:1px solid #7ecdf8;color:#edfaff;font:14px system-ui;box-sizing:border-box';
  const choicesHint = document.createElement('p'); choicesHint.style.cssText='margin:0 0 6px;font-size:12px';
  const choiceRows = document.createElement('div');
  choices.append(choicesHint,choiceRows); document.body.append(choices);
  const buttons = new Map();
  let promptKey = '', placedAt = 0, lastPlace = null, placedRadio = '';
  const radioKey = () => flightRadioKey(document.getElementById('bcSpRadio'));
  const touchOnly = () => c.MOBILE && matchMedia('(pointer:coarse)').matches;
  const run = p => onAction({ ...p });
  function renderChoices(focus = false) {
    const wasHidden = choices.hidden; choices.hidden = !picker.active;
    if (choices.hidden) { if (!wasHidden&&radioKey()==='docked') window.__bcMenu?.repositionGear?.(); return; }
    const hint=touchOnly() ? 'Choose a nearby action' : '↑ / ↓ Choose · ' + keyNames('interact') + ' Confirm · Esc Close';
    if (choicesHint.textContent!==hint) choicesHint.textContent=hint;
    const ids = new Set(picker.items.map(promptId));
    for (const [id,b] of buttons) if (!ids.has(id)) { b.remove(); buttons.delete(id); }
    for (const [i,p] of picker.items.entries()) {
      const id=promptId(p); let b=buttons.get(id);
      if (!b) {
        b=document.createElement('button'); b.type='button'; buttons.set(id,b);
        b.style.cssText='display:block;width:100%;min-height:44px;margin:3px 0;border:1px solid #65849b;border-radius:7px;color:inherit;text-align:left;padding:6px 8px;background:#122639;font:inherit;touch-action:manipulation';
        b.addEventListener('click', e => { e.stopPropagation(); picker.select(id,run); renderChoices(); });
      }
      if (choiceRows.children[i] !== b) choiceRows.insertBefore(b,choiceRows.children[i] || null);
      if (b.textContent !== p.label) b.textContent = p.label;
      const selected = picker.active===id;
      if (b.getAttribute('aria-current')!==String(selected)) {
        b.setAttribute('aria-current',String(selected)); b.style.background=selected?'#1e5674':'#122639';
      }
      if (selected && focus) { b.focus({preventScroll:true}); b.scrollIntoView({block:'nearest'}); }
    }
    if (wasHidden&&radioKey()==='docked') window.__bcMenu?.repositionGear?.();
  }
  function activatePrompt() {
    const before = picker.active;
    const handled = picker.activate(run);
    if (!before && picker.active) window.__flightRelease?.();
    renderChoices(!before && !!picker.active && !touchOnly());
    return handled;
  }
  function actionKey(e) {
    if (!picker.items.length || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,textarea,select,[contenteditable]')) return false;
    if (matchesSpaceKey('interact',e.code)) { if (!e.repeat) activatePrompt(); return true; }
    if (!picker.active) return false;
    if (e.code==='Escape') { picker.close(); renderChoices(); promptEl.focus({preventScroll:true}); return true; }
    if (e.code==='ArrowUp'||e.code==='ArrowDown') { picker.step(e.code==='ArrowUp'?-1:1); renderChoices(true); return true; }
    return false;
  }
  promptEl.addEventListener('pointerdown', e => e.stopPropagation());
  promptEl.addEventListener('click', e => { e.stopPropagation(); if (picker.active) { picker.close(); renderChoices(); } else activatePrompt(); });
  choices.addEventListener('pointerdown', e => e.stopPropagation());
  function placePrompt() {
    const vw = innerWidth, vh = innerHeight;
    promptEl.style.visibility = 'hidden';
    let reserved = [];
    try { reserved = window.__bcNotify?.reserved?.() || []; } catch {}
    // Keep flight actions clear of the HUD, the mission tracker, toast cards and the fight HUD (status/credits card,
    // combat log tab/ticker/panel, target picker, FIRE column): those are size-exempt (space-prompt-place.mjs).
    for (const el of document.querySelectorAll(PROMPT_AVOID + ', #bcNotifyLane > .toast')) {
      if (el.hidden || el.closest('[hidden]')) continue; const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (r.width > 2 && r.height > 2 && (!el.matches('.toast') || r.width * r.height < vw * vh * .4)) reserved.push({ x: r.left, y: r.top, width: r.width, height: r.height + (el.matches(GROWS) ? GROW : 0) });
    }
    promptEl.style.width = ''; promptEl.classList.remove('sp-2l');
    const h = Math.max(44, promptEl.offsetHeight || 44), need = (promptEl.scrollWidth || 216) + 4;
    let s = placePromptSlot(reserved, { vw, vh, w: need, h }), h2 = h;
    // a narrow slot (iPhone SE: 150-200 px) used to cut long labels ("Raid the Covenant Bul…"): wrap to two lines
    // (label, then the sub line) and re-place with the taller box at that width (Dec 27 2026)
    if (!s.hide && s.w < need - 2) {
      promptEl.classList.add('sp-2l'); promptEl.style.width = s.w + 'px'; h2 = Math.max(44, promptEl.offsetHeight || 44);
      if (h2 > h + 2) { const s2 = placePromptSlot(reserved, { vw, vh, w: s.w, h: h2 }); if (!s2.hide) s = s2; }
    }
    lastPlace = { slot: s, h: h2, reserved: reserved.length, wrap: promptEl.classList.contains('sp-2l') };
    promptEl.style.transform = `translate(${s.x}px,${s.y}px)`; promptEl.style.width = s.w + 'px';
    promptEl.classList.toggle('sp-crowd', s.hide);   // no room without covering a control: wait (keys still work)
    promptEl.style.visibility = s.hide ? 'hidden' : ''; placedAt = performance.now();
    const cue = radioKey();
    if (cue==='docked'&&cue!==placedRadio) window.__bcMenu?.repositionGear?.();
    placedRadio = cue;
  }
  let promptText = '';
  function setPrompts(items) {
    picker.update(items);
    const p=items[0], several=items.length>1;
    const key=p?promptId(p)+':'+items.length:'';
    const prefix=touchOnly()?'':keyNames('interact')+' · ';
    const text=p?prefix+(several?'Nearby actions ('+items.length+')':p.label):'';
    const sub=p&&!several?p.sub||'':'';
    if (text+'|'+sub!==promptText) {
      promptText=text+'|'+sub; promptEl.replaceChildren();
      if (p) { promptEl.append(text); if (sub) { const s=document.createElement('small');s.textContent=sub;promptEl.append(s); } }
    }
    if (key!==promptKey) {
      promptKey=key; promptEl.hidden=!p; promptEl.dataset.action=several?'choose':p?.action||'';
      promptEl.setAttribute('aria-haspopup',several?'true':'false');
      if (p) promptEl.setAttribute('aria-label',several?'Nearby actions ('+items.length+')':p.label);
      if (p) placePrompt();
    } else if (p&&(radioKey()!==placedRadio||performance.now()-placedAt>150)) placePrompt();   // fight HUD grows/moves (feed lines, log ticker): re-check ~7×/s
    if (several) promptEl.setAttribute('aria-expanded',String(!!picker.active));
    else promptEl.removeAttribute('aria-expanded');
    renderChoices();
  }
  const setPrompt = p => setPrompts(p ? [p] : []);
  addEventListener(SPACE_SETTINGS_EVENT,()=>setPrompts(picker.items));

  const fade = document.createElement('div'); fade.id = 'bcSpFade'; fade.setAttribute('aria-hidden','true');
  const arrival = document.createElement('div'); arrival.className = 'fwArrival';
  const orbit = document.createElement('i');
  const title = document.createElement('strong'); title.textContent = 'The Far Wake';
  const status = document.createElement('span'); status.textContent = 'Entering orbit';
  arrival.append(orbit, title, status); fade.append(arrival); document.body.append(fade);
  const flash = (ms, scene) => new Promise(r => {
    fade.dataset.scene = scene === 'arrival' ? 'arrival' : 'plain';
    fade.setAttribute('aria-hidden', String(scene !== 'arrival'));
    fade.classList.add('on'); setTimeout(r, ms);
  });
  const unflash = () => requestAnimationFrame(() => {
    fade.classList.remove('on'); fade.setAttribute('aria-hidden','true');
  });

  // ---- enter / leave (camera layer + far plane; the City keeps simulating nothing while paused)
  let active = false, saved = null, pauseHook = false;
  const lights = [];
  function enter() {
    if (active) return; active = true;
    S.traverse(o => { if (o.isLight && !o.layers.isEnabled(SPACE_LAYER)) { o.layers.enable(SPACE_LAYER); lights.push(o); } });
    saved = { mask: C.layers.mask, near: C.near, far: C.far, fov: C.fov, bokeh: c.bokeh ? c.bokeh.enabled : false };
    C.layers.set(SPACE_LAYER); C.near = 1; C.far = SKY_R * 1.6; C.updateProjectionMatrix();
    if (c.bokeh) c.bokeh.enabled = false;
    document.body.classList.add('bc-space'); hud.hidden = false;
    window.__cityPaused = true;
    // re-assert after every other late hook (the Wilds safety net clears the flag when its own deep area is off)
    if (!pauseHook) { pauseHook = true; (window.__preRender = window.__preRender || []).push(() => { if (active) window.__cityPaused = true; }); }
  }
  function exit() {
    if (!active) return; active = false; audio.stop();
    C.layers.mask = saved.mask; C.near = saved.near; C.far = saved.far; C.fov = saved.fov; C.updateProjectionMatrix();
    if (c.bokeh) c.bokeh.enabled = saved.bokeh;
    document.body.classList.remove('bc-space'); hud.hidden = true; setPrompt(null);
    window.__cityPaused = false;
  }

  // ---- per frame while in space
  const tmp = V(), cam = V(), fwd = V(), proj = V();
  let hemi = null, amb = null, hudT = 0;
  for (const o of S.children) { if (o.isHemisphereLight) hemi = o; else if (o.isAmbientLight) amb = o; }
  function frame(dt, { shipWorld, speed, selected, t, power = null }) {
    if (!active) return;
    audio.propulsion(power);
    cam.copy(C.position); sky.position.copy(cam);
    // the City's lights keep running their day cycle: give the ship/ISS a steady sunlit look up here (no recompiles: intensity only)
    if (hemi) hemi.intensity = 1.25; if (amb) amb.intensity = .55;
    earthMat.uniforms.uT.value += dt;
    belt.rotation.y += dt * .004;
    belt.visible = home && cam.distanceTo(belt.getWorldPosition(tmp)) < 12000;
    // speed lines ride the camera
    const amt = streakAmount(speed);
    streaks.visible = amt > .01; streaks.position.copy(cam); streaks.quaternion.copy(C.quaternion);
    streakMat.uniforms.uAmt.value = amt * .9; streakMat.uniforms.uLen.value = 8 + amt * 34; streakMat.uniforms.uT.value += speed * dt * .5;
    const fov = chaseFov(speed); if (Math.abs(C.fov - fov) > .05) { C.fov += (fov - C.fov) * Math.min(1, dt * 3); C.updateProjectionMatrix(); }
    // markers (~20 Hz)
    if ((hudT -= dt) > 0) return; hudT = .05;
    const local = { x: shipWorld.x - ORIGIN.x, y: shipWorld.y - ORIGIN.y, z: shipWorld.z - ORIGIN.z };
    C.updateMatrixWorld(); fwd.set(0, 0, -1).applyQuaternion(C.quaternion);
    const vw = innerWidth, vh = innerHeight;
    for (const d of destinations(local, t, bodies)) {
      const m = marks.get(d.id); if (!m) continue;
      tmp.set(d.point.x + ORIGIN.x, d.point.y + ORIGIN.y, d.point.z + ORIGIN.z).applyMatrix4(C.matrixWorldInverse);
      let e;
      if (tmp.z < -1) { const p = proj.set(d.point.x + ORIGIN.x, d.point.y + ORIGIN.y, d.point.z + ORIGIN.z).project(C); e = edgeMarker(p.x, p.y, false); }
      else { const l = Math.hypot(tmp.x, tmp.y) || 1; e = edgeMarker(tmp.x / l * 10, tmp.y / l * 10 || -10, false); }
      const x = (e.x + 1) / 2 * vw, y = (1 - e.y) / 2 * vh;
      let flip = e.on && x > vw - 150;   // keep the label on screen near the right edge
      if (P2.cq && e.on) { const side = labelSide(x, y, m.el.offsetWidth || 120, 18, vw, innerHeight, hudKeepouts()); flip = side === 'l' || (side === 'hide' && flip); m.el.classList.toggle('p2hide', side === 'hide'); }
      m.el.style.transform = `translate(${Math.round(flip ? x + 6 - m.el.offsetWidth : x - 6)}px,${Math.round(y - 6)}px)`;
      m.el.classList.toggle('flip', flip);
      m.el.classList.toggle('off', !e.on); m.el.classList.toggle('sel', d.id === selected);
      if (!e.on) m.el.style.setProperty('--a', (-e.angle) + 'rad');
      const txt = `${d.name} · ${formatRange(d.distance)}`;
      if (txt !== m.last) { m.last = txt; m.label.textContent = txt; }
    }
  }
  // Galaxy on Fire systems (client/space/gof.mjs): away from the Burn system the home bodies, their markers and their
  // prompts go away and the sky takes the system's tint (material colour only: no new program).
  let home = true; const homeObjs = [earth, atmo, cityBeacon, moon, globe, globeGlow, belt, ...pilotPlanets];
  function setHome(on, tint = 0xffffff) {
    home = !!on; for (const o of homeObjs) o.visible = home; skyMesh.material.color.setHex(home ? 0xffffff : tint); if (skybox.status === 'ready' && !home) skyMesh.material.color.lerp(WHITE, .45);   // the photo sky takes a lighter hue
    for (const m of marks.values()) m.el.style.display = home ? '' : 'none';
  }
  const api = { root, ready, enter, exit, frame, setPrompt, setPrompts, actionKey, flash, unflash, setHome, get home() { return home; }, get active() { return active; }, layer: SPACE_LAYER,
    skybox, stats: () => ({ skybox: skybox.status, calls: c.R?.info?.render?.calls, programs: c.R?.info?.programs?.length, rocks: N, prompt: picker.items[0] ? { ...picker.items[0] } : null, place: lastPlace }) };
  return api;
}

export { bodyCenter };
