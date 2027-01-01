// Space visual polish (Derrik, Dec 31 2026: "visual polishing on anything in the space game that could use it").
// Pure material/geometry builders for the open-space zone (space-roam.mjs), Space War (space-combat.mjs) and the
// flight ship (city-space.mjs). Every builder returns one ShaderMaterial whose text is fixed per tier (never per object:
// colours, sizes and kinds are uniforms or instance attributes), so each replaces an existing material 1:1 or adds one
// program to a group that is already warmed with compileAsync at load. No lights, no render targets, no new passes.
//
//  - weapon fire + explosions: soft glowing fireballs (hot white core → instance colour → soft noisy edge, cooling as
//    they fade) instead of flat single-colour balls; tapered glowing bolts instead of flat boxes; ember debris on kills.
//  - planet atmosphere: an analytic limb glow (exponential density falloff above the surface, sun-lit, warm at the
//    terminator) instead of a hard fresnel band, plus a day-side haze and sunset rim on the planet surface itself.
//  - asteroids: lumpy displaced rocks with albedo variety, crater pitting, sky fill and a rim so they never go pitch black.
//  - Moon: crater fields (3-D cellular) with raised rims on the shared planet program (Moon branch only).
//  - distance fade (street-fx cue 03): far rocks lose contrast toward the sky tone.
//
// Kill switch: ?spacefx=0 keeps every old material/geometry (shader text byte-identical to before).
export const SPACE_FX_ON = (() => { try { return new URLSearchParams(location.search).get('spacefx') !== '0'; } catch { return true; } })();
export function spaceFxConfig(search = (typeof location !== 'undefined' ? location.search : ''), tier = 'medium') {
  const q = new URLSearchParams(search || '');
  return { on: q.get('spacefx') !== '0', tier, low: tier === 'low' };
}

// ---------- weapon / explosion VFX (instanced: instanceMatrix + instanceColor) ----------
const INST_VS = `varying vec3 vN;varying vec3 vV;varying vec3 vO;varying vec3 vC;
void main(){vO=position;vC=vec3(1.);
#ifdef USE_INSTANCING_COLOR
 vC=instanceColor;
#endif
 mat4 m=modelMatrix;
#ifdef USE_INSTANCING
 m=modelMatrix*instanceMatrix;
#endif
 vec4 w=m*vec4(position,1.);vN=normalize(mat3(m)*normal);vV=cameraPosition-w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;

// Fireball / flash: instance colour carries both hue and remaining life (space-combat fades it to black).
const FLASH_FS = `uniform float uT;varying vec3 vN;varying vec3 vV;varying vec3 vO;varying vec3 vC;
float fh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float fn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){float d=clamp(dot(normalize(vN),normalize(vV)),0.,1.);
 float life=clamp(max(vC.r,max(vC.g,vC.b)),0.,1.);
 float tur=fn(vO*3.1+vec3(0.,uT*2.3,uT*1.7))*.65+fn(vO*7.3-uT*3.1)*.35;
 float body=smoothstep(.05,.75,d+(tur-.5)*.7*(1.2-life));
 float core=pow(d,3.)*smoothstep(.15,.9,life);
 vec3 hot=mix(vC,vec3(1.,.97,.9)*life,core*.85);
 vec3 c=hot*body*(1.15+.6*tur)+vec3(1.,.9,.75)*core*core*life*.9;
 gl_FragColor=vec4(c,1.);}`;

// Bolt / beam: glowing core along the tracer, soft falloff at its sides.
const BOLT_FS = `varying vec3 vN;varying vec3 vV;varying vec3 vO;varying vec3 vC;
void main(){float d=clamp(abs(dot(normalize(vN),normalize(vV))),0.,1.);
 float tip=smoothstep(11.,6.,abs(vO.z));
 float core=pow(d,2.2);
 vec3 c=vC*(.35+1.1*d)+vec3(1.,.98,.92)*core*core*.9;
 gl_FragColor=vec4(c*(.45+.55*tip),1.);}`;

export function flashMaterial(THREE) {
  const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: INST_VS, fragmentShader: FLASH_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  m.customProgramCacheKey = () => 'spacefx-flash'; return m;
}
export function boltMaterial(THREE) {
  const m = new THREE.ShaderMaterial({ vertexShader: INST_VS, fragmentShader: BOLT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  m.customProgramCacheKey = () => 'spacefx-bolt'; return m;
}
// tapered tracer along z (same 22 m length / ~.9 m girth as the old box, so instance scales keep their meaning)
export function boltGeometry(THREE, low = false) {
  const g = new THREE.CylinderGeometry(.34, .62, 22, low ? 5 : 7, 1, false); g.rotateX(Math.PI / 2); return g;
}
export function flashGeometry(THREE, low = false) { return new THREE.IcosahedronGeometry(1, low ? 1 : 2); }
// ember debris thrown out of a kill explosion: [{dx,dy,dz (unit), speed m/s, size, life, color}] (deterministic per seed)
export function embers(size, seed = 1, n = 5) {
  let s = (seed * 2654435761) >>> 0; const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296);
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    out.push({ dx: Math.cos(a) * q, dy: u, dz: Math.sin(a) * q, speed: size * (1.6 + r() * 2.2), size: size * (.1 + r() * .09), life: .9 + r() * .7, color: r() < .5 ? 0xffb15a : 0xff7a36 });
  }
  return out;
}

// ---------- atmosphere limb (BackSide shell around a planet; uniforms: centre, radius, sun, colours) ----------
export const ATMO_SHELL = 1.045;
export function atmosphereFxMaterial(THREE, { sun, center, radius, color = [.28, .58, 1.], sunset = [1., .5, .22], strength = 1.5 }) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sun }, uC: { value: center.clone() }, uR: { value: radius }, uCol: { value: new THREE.Vector3(...color) },
      uSet: { value: new THREE.Vector3(...sunset) }, uK: { value: strength } },
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 uSun,uC,uCol,uSet;uniform float uR,uK;varying vec3 vW;
void main(){vec3 d=normalize(vW-cameraPosition),oc=cameraPosition-uC;float b=dot(oc,d);
 vec3 P=oc-d*b;float h=length(P)/uR;if(b>0.)P=oc;
 float alt=max(h-1.,0.);
 float dens=exp(-alt/.0105)*smoothstep(${ATMO_SHELL.toFixed(3)},1.,h);
 vec3 n=normalize(P);float s=dot(n,uSun);float lit=smoothstep(-.32,.35,s);
 float dusk=exp(-(s-.02)*(s-.02)/.03);
 vec3 c=mix(uCol,uSet,dusk*.75)*dens*lit*uK;
 c+=uCol*dens*.05;
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}` });
  m.customProgramCacheKey = () => 'spacefx-atmo'; return m;
}
// extra lines for the shared planet program: day-side haze + sunset rim on Earth-like planets (uKind 0), craters on the Moon (uKind 1)
export const PLANET_FX = {
  vpars: 'varying vec3 vWp;',
  vmain: 'vWp=(modelMatrix*vec4(position,1.)).xyz;',
  fpars: `varying vec3 vWp;
vec3 pfxCell(vec3 p){vec3 i=floor(p),f=fract(p);float d1=9.,d2=9.;float id=0.;
 for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=vec3(x,y,z),o=vec3(h3(i+g),h3(i+g+11.7),h3(i+g+23.1));
  vec3 r=g+o-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;id=h3(i+g+5.3);}else if(d<d2)d2=d;}
 return vec3(sqrt(d1),sqrt(d2),id);}`,
  // runs after col is built and lit, before gl_FragColor (n = world normal, o = object dir, lit/day/sh in scope)
  earth: `
  {vec3 V=normalize(cameraPosition-vWp);float rim=pow(1.-clamp(dot(n,V),0.,1.),3.2);
   float dusk=exp(-(lit-.03)*(lit-.03)/.025);
   col=mix(col,vec3(.32,.55,.95)*(.15+.85*day),rim*(.2+.5*day));
   col+=vec3(1.,.45,.18)*dusk*rim*.55+vec3(.12,.25,.5)*day*rim*.35;}`,
  moon: `
  {float cr=0.;for(int k=0;k<2;k++){float sc=k==0?5.:13.;vec3 v=pfxCell(o*uFreq*sc+float(k)*7.);float rr=.34+.22*v.z;
    float x=v.x/rr;float pit=1.-smoothstep(.55,1.,x);float lip=exp(-(x-1.05)*(x-1.05)/.018)*step(.45,v.z);
    cr+=(lip*.5-pit*.42)*(k==0?1.:.6);}
   col*=1.+cr*(.6+.4*sh);
   float mare=smoothstep(.45,.62,fbm(o*1.6+vec3(3.),3.));col*=1.-.28*mare;}`,
};

// ---------- asteroids (instanced) ----------
export function rockGeometry(THREE, low = false) {
  const g = new THREE.IcosahedronGeometry(1, low ? 1 : 2), p = g.attributes.position, v = new THREE.Vector3();
  const h = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  const bump = (x, y, z) => .22 * Math.sin(x * 2.1 + 1.3) * Math.sin(y * 2.7 + .4) * Math.sin(z * 1.9 + 2.2) + .12 * Math.sin(x * 5.3 + y * 4.1) * Math.cos(z * 4.7 - y * 1.3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + bump(v.x, v.y, v.z) + (h(Math.round(v.x * 50), Math.round(v.y * 50), Math.round(v.z * 50)) - .5) * .12;
    p.setXYZ(i, v.x * k, v.y * k * .86, v.z * k);
  }
  g.computeVertexNormals(); return g;
}
export function rockFxMaterial(THREE, { sun, low = false }) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sun } },
    vertexShader: `varying vec3 vN;varying vec3 vO;varying vec3 vW;varying float vK;
void main(){mat4 m=modelMatrix;vK=.5;
#ifdef USE_INSTANCING
 m=modelMatrix*instanceMatrix;vK=fract(sin(dot(instanceMatrix[3].xyz,vec3(12.9898,78.233,37.719)))*43758.5453);
#endif
 vO=position;vec4 w=m*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(m)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 uSun;varying vec3 vN;varying vec3 vO;varying vec3 vW;varying float vK;
float rh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float rn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x),mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x),mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){vec3 n=normalize(vN),V=normalize(cameraPosition-vW);
 float g=rn(vO*3.3+vK*17.)*.6+rn(vO*8.1)*.4${low ? '' : '+rn(vO*19.)*.2-.1'};
 vec3 a=vK<.33?vec3(.36,.33,.3):vK<.7?vec3(.42,.35,.28):vec3(.5,.36,.27);
 a*=.62+.55*g;
 float pit=smoothstep(.62,.78,rn(vO*4.6+7.))*.35;a*=1.-pit;
 float l=max(dot(n,uSun),0.);float wrap=clamp(dot(n,uSun)*.5+.5,0.,1.);
 vec3 fill=vec3(.11,.12,.16)*(.65+.35*n.y)+vec3(.09,.07,.06)*wrap;
 float rim=pow(1.-clamp(dot(n,V),0.,1.),3.)*(.25+.75*smoothstep(-.2,.6,dot(-V,uSun)));
 vec3 c=a*(fill*2.2+1.15*l*vec3(1.,.96,.9))+vec3(.62,.66,.82)*rim*.3;
 float f=smoothstep(900.,4200.,length(cameraPosition-vW));c=mix(c,vec3(.05,.06,.09)+c*.5,f*.55);
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}` });
  m.customProgramCacheKey = () => 'spacefx-rock-' + (low ? 'lo' : 'hi'); return m;
}

// ---------- engine glow on the flight ship (city-space.mjs sprite): smaller, hugging the nozzle ----------
export function engineGlowScale(streak = 0) { return 2.8 + 4.2 * Math.max(0, Math.min(1, streak)); }
