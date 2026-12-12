import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Bundled Kenney CC0 GLBs already used by the Arena; see the cosmo/env ATTRIBUTION.md files.
const BASE = new URL('../arena/assets/', import.meta.url);
const RELAY = {
  A: { color:0xdaae72, asset:'env/kenney-crate.glb', height:.56, width:1.15,
    placements:[[-6.9,8.25,-.1],[-5.25,9.4,.2]], marks:[[-4.8,9.75,5,.23],[-5.35,10.4,4,.14]] },
  B: { color:0x8acbdb, asset:'cosmo/kenney-satelliteDish.glb', height:.65, width:1.35,
    placements:[[.05,-10.85,-.6]], marks:[[-2.7,-9.9,5.4,.18],[-.14,-10.55,.28,2.1],[2.7,-9.9,5.4,.18]] },
  C: { color:0xd6d4be, asset:'cosmo/modular/kenney-ms-template-floor-detail.glb', height:.22, width:1.48,
    placements:[[6.75,-8.15,0],[5.1,-9.15,0]], marks:[[3.4,-10.3,.24,3.2],[4.3,-10.3,.24,3.2],[3.85,-10.3,.9,.25],[2.25,-9.25,1.15,.2],[5.5,-9.25,1.15,.2]] }
};

const THEMES = {
  relay: RELAY,
  refinery: {
    A: { ...RELAY.A, asset:'cosmo/kenney-pipe_straight.glb', width:3.2, height:1.1 },
    B: { ...RELAY.B, asset:'cosmo/kenney-machine_generator.glb', width:3, height:1.7, color:0xffa456 },
    C: { ...RELAY.C, asset:'cosmo/kenney-machine_barrelLarge.glb', width:2.35, height:1.7, color:0xefbb84 },
  },
  glass: {
    A: { ...RELAY.A, asset:'cosmo/kenney-gate_simple.glb', width:2.25, height:1.55, color:0x9da8ff },
    B: { ...RELAY.B, asset:'cosmo/kenney-supports_high.glb', width:2.4, height:2.2, color:0x91dfff },
    C: { ...RELAY.C, asset:'cosmo/kenney-barrel.glb', width:1.5, height:1.15, color:0xdcabff },
  },
};

export function mountConquestLandmarks(scene, posts, groundY, style = 'relay', sector = '') {
  const theme = Object.hasOwn(THEMES, style) ? THEMES[style] : RELAY;

  const group = new THREE.Group(), vertices = [], colors = [], tint = new THREE.Color();
  group.name = 'cq_landmarks'; scene.add(group);
  const known = posts.filter(p => Object.hasOwn(theme,p.id));
  // One terrain-hugging markings draw across all posts; no collision, shadows or per-frame work.
  for (const post of known) {
    tint.setHex(theme[post.id].color);
    for (const [ox,oz,w,d] of theme[post.id].marks) {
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
  const backdrop = sector==='ash-field' ? loader.loadAsync(new URL('cosmo/kenney-supports_high.glb',BASE).href).then(({scene:model})=>{
    // Behind the boundary, not a new obstruction. This backdrop sits over the
    // refinery skyline and leaves all three existing objective footprints alone.
    const b=new THREE.Box3().setFromObject(model), h=b.max.y-b.min.y;
    if(b.isEmpty()||h<=0)return false;
    const scale=23/h,k=b.getCenter(new THREE.Vector3());
    const stack=new THREE.Group(); stack.name='cq_stonefire_refinery_gantry';
    model.scale.multiplyScalar(scale);model.position.set(-k.x*scale,-b.min.y*scale,-k.z*scale);
    const x=posts.find(p=>p.id==='B')?.x??0,z=-139;
    stack.position.set(x,groundY(x,z),z);stack.add(model);group.add(stack);
    return true;
  }).catch(()=>false) : Promise.resolve(false);
  return Promise.all(known.map(async post => {
    const { asset, width, height, placements } = theme[post.id];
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
  })).then(async loaded => ({ style, props:loaded.filter(Boolean), markings:known.map(p => p.id), vertices:vertices.length/3, refineryGantry:await backdrop }));
}
