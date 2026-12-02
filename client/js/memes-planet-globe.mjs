import * as THREE from 'three';
import { DISTRICT_EDGE } from './memes-planet-core.mjs';
import { ORDER, ZONES } from './memes-circle-core.mjs';

export function buildMemesGlobe(radius, distant = false) {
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
