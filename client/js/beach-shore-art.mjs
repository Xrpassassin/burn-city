// Material-only landscape preview: existing sand bands share the same vertex
// colours at every seam. This is not shoreline/water geometry or placement.
export function emberShoreEnabled(query,city){
 return city==='xrpl'&&query.get('embervista')==='1'&&query.get('embershore')==='1';
}
export const SHORE_TONES=Object.freeze({0:0x978774,4:0xb5a184,11:0xceb997,20:0xb2ac8b,25:0x858b73});
const key=(x,y)=>Math.fround(x)+','+Math.fround(y);
export function shorelineColor(THREE,distance,x,z,width,depth){
 const color=new THREE.Color(SHORE_TONES[distance]);
 const a=Math.atan2(z/depth,x/width);
 // Broad, muted natural variation tied to the existing lake frame. The
 // boundary is still exact; no noisy high-frequency detail or RNG.
 const variation=1+.035*Math.sin(a*13+.7)+.022*Math.sin(a*31-1.4);
 return color.multiplyScalar(variation);
}
export function colorShoreBand(THREE,geometry,inner,outer,innerPoints,outerPoints,width,depth){
 if(!Object.hasOwn(SHORE_TONES,inner)||!Object.hasOwn(SHORE_TONES,outer)||!(width>0)||!(depth>0))return false;
 const ringColors=new Map();
 for(const [distance,points] of [[inner,innerPoints],[outer,outerPoints]])for(const p of points){
   const x=Math.fround(p.x),y=Math.fround(p.y);
   ringColors.set(key(x,y),shorelineColor(THREE,distance,x,y,width,depth));
 }
 const pos=geometry.attributes.position,colors=new Float32Array(pos.count*3);
 for(let i=0;i<pos.count;i++){
   const color=ringColors.get(key(pos.getX(i),pos.getY(i)));
   if(!color)return false; // never expose a partial or speculatively recoloured band
   colors.set([color.r,color.g,color.b],3*i);
 }
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
 return true;
}
