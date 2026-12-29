// Original architectural street torch. Existing placement, physics and
// animated flame pool are unchanged; all lamps still share one instanced mesh.
export function streetTorchEnabled(query,city){
  return city==='xrpl'&&query.get('embertorch')!=='0';
}
// Local metre profile, preserving the existing 4.43m flame seat and .34m
// bowl envelope. Dark cast iron, warm bronze, open recessed bowl. Colors
// run through the continuous turned profile (no extra materials or meshes).
export const TORCH_PROFILE=Object.freeze([
  [0,0,0x41484b],[.24,0,0x626967],[.24,.065,0xb39a75],
  [.18,.145,0x927d64],[.17,.25,0x64605a],[.125,.32,0xd1ad75],
  [.125,.38,0xab8756],[.095,.40,0x777f80],[.085,3.96,0x737a7a],
  [.13,4.04,0xd3b47b],[.14,4.12,0x796551],[.22,4.20,0x9d7956],
  [.32,4.34,0xb28a5e],[.34,4.40,0xcdab78],[.32,4.43,0xe0c18b],
  [.29,4.43,0x977347],[.19,4.28,0x66513e],[0,4.24,0x393835]
].map(Object.freeze));
export function buildStreetTorch(THREE,low=false,furnitureArt=false){
  const segments=low?8:10,profile=TORCH_PROFILE;
  const g=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),segments);
  const color=new Float32Array(g.attributes.position.count*3);
  // Keep the existing optional matte civic palette distinct; neither mode
  // changes the authored dimensions or flame placement.
  const tones=profile.map(p=>new THREE.Color(p[2]).multiplyScalar(furnitureArt?.95:1));
  // LatheGeometry's vertex order is (radial station, profile station).
  for(let i=0;i<g.attributes.position.count;i++){
    const c=tones[i%profile.length],v=Math.floor(i/profile.length)%segments;
    // A restrained alternating tone evokes an octagonal iron casting,
    // repeated exactly on the welded seam. No per-instance randomization.
    const shade=v%2?.94:1;
    color.set([c.r*shade,c.g*shade,c.b*shade],i*3);
  }
  g.setAttribute('color',new THREE.BufferAttribute(color,3));
  g.deleteAttribute('uv');
  // Keep the shared indexed lathe: 162 low-tier vertices instead of
  // hundreds of duplicate vertices in the old non-indexed primitives.
  return g;
}
