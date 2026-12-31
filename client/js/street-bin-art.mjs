// City litter receptacle: rolled bronze rim, dark enamel panelled sides, and
// an actual recessed open mouth. Reuses the existing instanced mesh/material.
// Original footprint and height, no new props/colliders/texture/shader draws.
export const streetBinEnabled=(query,city)=>city==='xrpl'&&query.get('streetbin')!=='0';
const N=12;
const rim=0x8d806d, foot=0x414a48, panel=0x465b52, seam=0x293b35;
export const STREET_BIN_ENVELOPE=Object.freeze({radius:.32,height:.97});
export function buildStreetBin(THREE){
 const positions=[],normals=[],colors=[];
 const point=(r,y,i)=>[r*Math.sin(i*Math.PI*2/N),y,r*Math.cos(i*Math.PI*2/N)];
 const color=new THREE.Color();
 function tri(a,b,c,hex){
  const u=new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const v=new THREE.Vector3(...c).sub(new THREE.Vector3(...a));
  const n=u.cross(v).normalize();
  color.setHex(hex);
  for(const p of [a,b,c]){positions.push(...p);normals.push(n.x,n.y,n.z);colors.push(color.r,color.g,color.b);}
 }
 const quad=(a,b,c,d,hex)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
 // Profile directed from outside base, up the outer wall, across the lip,
 // and down the open inner wall; a single outward-facing winding throughout.
 function band(r0,y0,r1,y1,hex,panels=false){
  for(let i=0;i<N;i++){
   const a=point(r0,y0,i),b=point(r0,y0,i+1),c=point(r1,y1,i+1),d=point(r1,y1,i);
   if(panels){
    // Narrow seam at either edge, enamel face between. No overlapping
    // coplanar triangles: all three strips partition the original face.
    const cuts=[0,.075,.925,1];
    for(let j=0;j<3;j++)quad(lerp(a,b,cuts[j]),lerp(a,b,cuts[j+1]),lerp(d,c,cuts[j+1]),lerp(d,c,cuts[j]),j===1?hex:seam);
   }else quad(a,b,c,d,hex);
  }
 }
 band(.26,0,.275,.055,foot);
 band(.275,.055,.264,.095,foot);
 band(.264,.095,.293,.865,panel,true);
 band(.293,.865,.303,.900,foot);
 band(.303,.900,.32,.923,rim);
 band(.32,.923,.32,.947,rim);
 band(.32,.947,.300,.970,rim);
 band(.300,.970,.245,.970,rim);
 band(.245,.970,.237,.935,0x393e37);
 band(.237,.935,.220,.720,0x202a29);
 for(let i=0;i<N;i++){
  tri([0,.72,0],point(.220,.72,i),point(.220,.72,i+1),0x141b1a);
  tri([0,0,0],point(.26,0,i+1),point(.26,0,i),foot);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 g.computeBoundingBox();g.computeBoundingSphere();return g;
}
