import * as THREE from 'three';
import { DISTRICT_EDGE } from './memes-planet-core.mjs';
import { ORDER, ZONES } from './memes-circle-core.mjs';

// opts.detail (space free-roam close-ups only, polish pass 2; ?polish2=0 / ?p2planet=0 = off): the same districts on a lit,
// relief-shaded surface (value-noise fbm bump → perturbed normal, sun-lit from opts.sun, crater pits, ridges, a thin
// atmosphere rim and a night side), detail octaves fading in with camera distance. One fixed shader text (uniforms only,
// program key 'memes-globe-detail'); the City globe + planet page keep the original text below byte for byte.
export function buildMemesGlobe(radius, distant = false, opts = {}) {
  if (opts.detail) return buildDetailGlobe(radius, distant, opts);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      districts: { value: ORDER.map(id => new THREE.Color(ZONES[id].col)) },
      districtEdge: { value: DISTRICT_EDGE }
    },
    vertexShader: `
      varying vec3 surface;
      void main() {
        surface = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 districts[4];
      uniform float districtEdge;
      varying vec3 surface;
      void main() {
        vec3 n = normalize(surface);
        float r = length(n.xz);
        float cap = step(0., n.y);
        float angle = atan(n.z, n.x);
        vec3 zone = n.x >= 0. ? (n.z < 0. ? districts[0] : districts[1]) :
          (n.z >= 0. ? districts[2] : districts[3]);
        float terrain = sin(n.x * 23. + n.y * 8.) * sin(n.z * 19. - n.x * 6.);
        terrain += .33 * sin(n.z * 54. + n.y * 28.) * sin(n.x * 42.);
        float light = .24 + .76 * max(0., dot(n, normalize(vec3(-.48,.84,.4))));
        vec3 ground = mix(vec3(.008,.019,.046), vec3(.05,.08,.15), smoothstep(-.65,.9,terrain));
        float district = cap * (1. - smoothstep(districtEdge - .012, districtEdge, r));
        float avenue = 1. - smoothstep(.006,.014,min(abs(n.x),abs(n.z)));
        float rim = 1. - smoothstep(.003,.012,abs(r - districtEdge));
        float plaza = 1. - smoothstep(.076,.091,r);
        float blocks = smoothstep(.75,1.,sin(angle * 44.) * sin(r * 155.));
        vec3 color = ground * light;
        color += district * zone * (.09 + .1 * blocks) * (1. - avenue * .75);
        color += cap * rim * zone * .7;
        color += district * (avenue * .08 + plaza * vec3(.06,.14,.20));
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, distant ? 24 : 72, distant ? 16 : 48), material);
  mesh.name = 'memes_planet_globe';
  return mesh;
}

const DETAIL_VS = `
      varying vec3 surface;
      varying vec3 vWorld;
      varying vec3 vNrm;
      varying vec3 vT1;
      varying vec3 vT2;
      void main() {
        surface = normalize(position);
        vec4 w = modelMatrix * vec4(position, 1.);
        vWorld = w.xyz;
        vec3 t1 = normalize(cross(surface, abs(surface.y) < .95 ? vec3(0,1,0) : vec3(1,0,0)));
        vNrm = normalize(mat3(modelMatrix) * surface);
        vT1 = mat3(modelMatrix) * t1;
        vT2 = mat3(modelMatrix) * cross(surface, t1);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`;
const DETAIL_FS = `
      uniform vec3 districts[4];
      uniform float districtEdge;
      uniform vec3 uSunDir;
      uniform float uRadius;
      uniform float uOct;
      varying vec3 surface;
      varying vec3 vWorld;
      varying vec3 vNrm;
      varying vec3 vT1;
      varying vec3 vT2;
      float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p, float oct) { float a = .5, s = 0.; for (int i = 0; i < 7; i++) { if (float(i) >= oct) break; s += a * vn(p); p = p * 2.03 + 11.7; a *= .5; } return s; }
      float crater(vec3 p) { vec3 i = floor(p), f = fract(p); float d = 1.;
        for (int k = 0; k < 8; k++) { float fk = float(k); vec3 o = vec3(mod(fk, 2.), mod(floor(fk * .5), 2.), floor(fk * .25)); vec3 c = o + vec3(h3(i + o), h3(i + o + 7.1), h3(i + o + 3.7)) - f; d = min(d, dot(c, c) + step(h3(i + o + 9.3), .45) * 9.); }
        d = sqrt(d); return smoothstep(.42, .16, d) * -.6 + smoothstep(.5, .4, d) * smoothstep(.3, .44, d) * .5; }
      float height(vec3 n, float oct) { vec3 p = n * 3.2; float h = fbm(p, oct);
        h += .45 * (1. - abs(vn(n * 11.) * 2. - 1.)) * .5;
        h += .12 * crater(n * 6.) + .06 * crater(n * 17.); return h; }
      void main() {
        vec3 n = normalize(surface);
        float dist = length(cameraPosition - vWorld);
        float oct = clamp(uOct - log2(max(1., dist / uRadius)) * 1.2, 2., uOct);
        float e = .0035;
        vec3 t1 = normalize(cross(n, abs(n.y) < .95 ? vec3(0,1,0) : vec3(1,0,0))), t2 = cross(n, t1);
        float h0 = height(n, oct), hx = height(normalize(n + t1 * e), oct), hy = height(normalize(n + t2 * e), oct);
        vec3 g = vec3(hx - h0, hy - h0, 0.) * (1. / e) * .028;
        vec3 bn = normalize(n - (t1 * g.x + t2 * g.y));
        float r = length(n.xz);
        float cap = step(0., n.y);
        float angle = atan(n.z, n.x);
        vec3 zone = n.x >= 0. ? (n.z < 0. ? districts[0] : districts[1]) :
          (n.z >= 0. ? districts[2] : districts[3]);
        vec3 wn0 = normalize(vNrm), wn = normalize(wn0 - (normalize(vT1) * g.x + normalize(vT2) * g.y));
        vec3 L = normalize(uSunDir), V = normalize(cameraPosition - vWorld);
        float lam = max(0., dot(wn, L)), day = smoothstep(-.18, .25, dot(wn0, L));
        float cavity = smoothstep(.25, .75, h0);
        vec3 rockA = vec3(.02, .035, .075), rockB = vec3(.085, .12, .19), dust = vec3(.15, .14, .17);
        vec3 ground = mix(rockA, rockB, cavity);
        ground = mix(ground, dust, smoothstep(.62, .82, fbm(n * 24. + 3., max(2., oct - 2.))) * .45);
        float district = cap * (1. - smoothstep(districtEdge - .012, districtEdge, r));
        float avenue = 1. - smoothstep(.006,.014,min(abs(n.x),abs(n.z)));
        float rim = 1. - smoothstep(.003,.012,abs(r - districtEdge));
        float plaza = 1. - smoothstep(.076,.091,r);
        float blocks = smoothstep(.75,1.,sin(angle * 44.) * sin(r * 155.));
        vec3 albedo = ground;
        albedo = mix(albedo, zone * (.22 + .2 * blocks), district * .6 * (1. - avenue * .6));
        vec3 sky = vec3(.05, .09, .16);
        float fill = max(0., dot(wn, normalize(V - L * .6 + vec3(0., .35, 0.)))) * mix(.16, .5, 1. - day);   // raking fill on the night side so the relief still reads
        vec3 color = albedo * (lam * 1.15 + .06 + fill + sky * (.6 + .4 * bn.y));
        float spec = pow(max(0., dot(reflect(-L, wn), V)), 24.) * .12 * (1. - cavity) * day;
        color += spec * vec3(.8, .9, 1.);
        float fres = pow(1. - max(0., dot(wn0, V)), 3.);
        color += fres * vec3(.3, .8, 1.) * (.25 + .75 * day) * .3;
        vec3 glow = cap * rim * zone * .7 + district * (avenue * .1 + plaza * vec3(.06,.14,.2)) + district * zone * blocks * .12;
        color += glow * (.5 + .5 * (1. - day));
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`;
function buildDetailGlobe(radius, distant, opts) {
  const sun = opts.sun ? new THREE.Vector3(opts.sun.x, opts.sun.y, opts.sun.z).normalize() : new THREE.Vector3(-.48, .84, .4).normalize();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      districts: { value: ORDER.map(id => new THREE.Color(ZONES[id].col)) },
      districtEdge: { value: DISTRICT_EDGE },
      uSunDir: { value: sun }, uRadius: { value: radius }, uOct: { value: distant ? 5 : 7 }
    },
    vertexShader: DETAIL_VS, fragmentShader: DETAIL_FS
  });
  material.customProgramCacheKey = () => 'memes-globe-detail';
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, distant ? 48 : 96, distant ? 32 : 64), material);
  mesh.name = 'memes_planet_globe';
  return mesh;
}
