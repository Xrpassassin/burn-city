// Optional XRPL civic street-furniture finish. No position, layout or
// skate/collision changes; reuse the existing vertex-color buffers.
export function emberFurnitureEnabled(query,city){
  return city==='xrpl'&&query.get('embervista')==='1'&&query.get('emberfurniture')==='1';
}
export const LEGACY_FURNITURE_PALETTE=Object.freeze({
 metal:0x3a3f48,steel:0xb9c0c8,conc:0xcfc6bb,wood:0xa8633a,
 leaf:0x3fae7a,leaf2:0x6fd08c,trunk:0x5a3a28,glass:0x9fd8ff,
 red:0xe0442a,cyan:0x5fe6ff,orange:0xff8a2a,dark:0x22252b,white:0xeef2f6
});
const STONE_WOOD_GREEN=Object.freeze({
 metal:0x444b53,steel:0x9da6ac,conc:0xb3a691,wood:0x986d47,
 leaf:0x639447,leaf2:0x83ab64,trunk:0x604b36,glass:0x9fd8ff,
 red:0xe0442a,cyan:0x668f94,orange:0xff8a2a,dark:0x22252b,white:0xeef2f6
});
const SOIL=0x594635;
// The furniture models share the baseline semantic roles. Keep utility red,
// flame orange and shelter glass recognizable; mature only civic materials.
export function furniturePalette(enabled){return enabled?STONE_WOOD_GREEN:LEGACY_FURNITURE_PALETTE;}
export function planterSoil(enabled){return enabled?SOIL:LEGACY_FURNITURE_PALETTE.trunk;}
// Existing foliage triangles already have vertex normals and local positions.
// Subtle foliar variation makes a tree read as leaves in sunlight rather than
// a flat saturated ball. A continuous deterministic function avoids seams
// between vertices; no randomness, new geometry, texture or shader.
export function foliageShade(enabled,x,y,z,ny){
  if(!enabled)return 1;
  const wave=Math.sin(x*6.7+z*3.9+y*4.4)*.5+Math.sin(z*8.1-x*4.3+y*2.7)*.5;
  return .94+.065*Math.max(-1,Math.min(1,ny))+.06*wave;
}
// Natural timber, concrete and foliage must not look like polished metal.
export const NATURAL_FURNITURE_MATERIAL=Object.freeze({roughness:.90,metalness:.06,envMapIntensity:.68});
export function useNaturalFurnitureMaterial(enabled,kind){return enabled&&['planter','bench','plaza'].includes(kind);}
