import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Bundled Kenney CC0 GLBs already used by the Arena; see the cosmo/env ATTRIBUTION.md files.
const BASE = new URL('../arena/assets/', import.meta.url);
const THEMES = {
  A: { color:0xdaae72, asset:'env/kenney-crate.glb', height:.56, width:1.15,
    placements:[[-6.9,8.25,-.1],[-5.25,9.4,.2]], marks:[[-4.8,9.75,5,.23],[-5.35,10.4,4,.14]] },
  B: { color:0x8acbdb, asset:'cosmo/kenney-satelliteDish.glb', height:.65, width:1.35,
    placements:[[.05,-10.85,-.6]], marks:[[-2.7,-9.9,5.4,.18],[-.14,-10.55,.28,2.1],[2.7,-9.9,5.4,.18]] },
  C: { color:0xd6d4be, asset:'cosmo/modular/kenney-ms-template-floor-detail.glb', height:.22, width:1.48,
    placements:[[6.75,-8.15,0],[5.1,-9.15,0]], marks:[[3.4,-10.3,.24,3.2],[4.3,-10.3,.24,3.2],[3.85,-10.3,.9,.25],[2.25,-9.25,1.15,.2],[5.5,-9.25,1.15,.2]] }
};

export function mountConquestLandmarks(scene, posts, groundY) {
  const group = new THREE.Group(), vertices = [], colors = [], tint = new THREE.Color();
  group.name = 'cq_landmarks'; scene.add(group);
  const known = posts.filter(p => Object.hasOwn(THEMES,p.id));
  // One terrain-hugging markings draw across all posts; no collision, shadows or per-frame work.
  for (const post of known) {
    tint.setHex(THEMES[post.id].color);
    for (const [ox,oz,w,d] of THEMES[post.id].marks) {
      const nx = Math.ceil(w / .5), nz = Math.ceil(d / .5), x0 = post.x + ox - w/2, z0 = post.z + oz - d/2;
      const add = (x,z) => { vertices.push(x,groundY(x,z)+.09,z); colors.push(tint.r,tint.g,tint.b); };
      for (let ix=0;ix<nx;ix++) for(let iz=0;iz<nz;iz++) {
        const x = x0+ix*w/nx, z = z0+iz*d/nz, x2 = x+w/nx, z2 = z+d/nz;
        add(x,z); add(x,z2); add(x2,z); add(x,z2); add(x2,z2); add(x2,z);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const marks = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({ vertexColors:true, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2 }));
  marks.name = 'cq_landmark_paint';
  group.add(marks);
  const loader = new GLTFLoader();
  return Promise.all(known.map(async post => {
    const { asset, width, height, placements } = THEMES[post.id];
    try {
      const { scene:model } = await loader.loadAsync(new URL(asset, BASE).href);
      const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
      if (bounds.isEmpty() || size.y <= 0) return null;
      const k = Math.min(width / Math.max(size.x,size.z), height / size.y);
      model.scale.multiplyScalar(k);
      model.position.set(-center.x*k,-bounds.min.y*k,-center.z*k);
      const prop = new THREE.Group();
      prop.add(model);
      for (const [i,[x,z,yaw]] of placements.entries()) {
        const instance = i === placements.length-1 ? prop : prop.clone();
        instance.position.set(post.x+x,groundY(post.x+x,post.z+z),post.z+z);
        instance.rotation.y = yaw;
        instance.name = 'cq_landmark_' + post.id + '_' + i;
        group.add(instance);
      }
      return post.id;
    } catch { return null; } // terrain markings remain recognizable if a prop could not load
  })).then(loaded => ({ props:loaded.filter(Boolean), markings:known.map(p => p.id), vertices:vertices.length/3 }));
}
