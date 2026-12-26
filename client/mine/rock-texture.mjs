// Original periodic mineral strata texture. No external assets, fixed CPU budget.
// Values are linear reflectance, multiplied by the existing ore vertex tint.
export const ROCK_TEXTURE_SIZE=256;
function hash(x,y,seed){
 let h=Math.imul(x+17,0x45d9f3b)^Math.imul(y+13,0x119de1f3)^seed;
 h=Math.imul(h^(h>>>16),0x45d9f3b);return ((h^(h>>>16))>>>0)/4294967295;
}
const smooth=t=>t*t*(3-2*t),lerp=(a,b,t)=>a+(b-a)*t,mod=(x,n)=>((x%n)+n)%n;
function noise(x,y,n,seed){
 const sx=x*n,sy=y*n,ix=Math.floor(sx),iy=Math.floor(sy),fx=smooth(sx-ix),fy=smooth(sy-iy);
 const v=(a,b)=>hash(mod(a,n),mod(b,n),seed);
 return lerp(lerp(v(ix,iy),v(ix+1,iy),fx),lerp(v(ix,iy+1),v(ix+1,iy+1),fx),fy);
}
export function rockReflectance(u,v){
 const coarse=noise(u,v,9,15),grain=noise(u,v,36,41),fine=noise(u,v,123,71);
 // Warped sediment bands repeat across the tile with no visible UV reset at cells.
 const phase=(v*7+noise(u,v,5,123)*1.35+coarse*.37+grain*.09)*Math.PI*2;
 const ridges=Math.pow(.5+.5*Math.sin(phase),7)*smooth(noise(u,v,11,109));
 const branch=Math.abs(Math.sin((u*4+v*3+noise(u,v,10,19)*1.7+grain*.17)*Math.PI*2));
 const vein=Math.pow(Math.max(0,1-branch),5)*Math.max(0,(coarse-.37))*smooth(grain);
 const fleck=Math.max(0,Math.floor(fine*6)-3)/2;
 return Math.round(255*Math.max(.23,Math.min(.95,.35+coarse*.24+grain*.18+fine*.12+fleck*.08-ridges*.22+vein*.14)));
}
export function makeRockPixels(){
 const n=ROCK_TEXTURE_SIZE, data=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const k=(y*n+x)*4,v=rockReflectance((x+.5)/n,(y+.5)/n);
  data[k]=data[k+1]=data[k+2]=v;data[k+3]=255;
 }
 return data;
}

// Depth is a continuous world-space vertex tint: matching coplanar corners
// retain their existing UVs and seams. Ore stays brighter than its surrounding
// slate; the baseline material and simulation never receive these colors.
export function stoneVertexColors(mesh, cellSize) {
 const colors=new Float32Array(mesh.colors);
 for(let f=0;f<mesh.cells.length;f++){
  const ore=!['rock','bedrock'].includes(mesh.cells[f].material);
  for(let i=0;i<4;i++){
   const k=(f*4+i)*3,y=mesh.positions[k+1],depth=Math.max(0,Math.min(1,(-y/cellSize-2)/27));
   const strata=.975+.025*Math.cos(y*.85);
   const tint=ore?[1.16-.04*depth,1.16-.04*depth,1.16-.04*depth]:[(.99-.22*depth)*strata,(1-.13*depth)*strata,(1.02-.05*depth)*strata];
   for(let c=0;c<3;c++)colors[k+c]=Math.max(0,Math.min(1,colors[k+c]*tint[c]));
  }
 }
 return colors;
}
