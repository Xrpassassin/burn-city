import {ROCK_RELIEF_NORMAL_GLSL} from './rock-relief.mjs';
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


// Detail tile: R and B are original rock reflectance / bump height, G is a
// mineral seam mask. Single bounded 256px tile, no new texture or sampler.
// A warped periodic Voronoi field gives fractured planes with thin cracks;
// irregular sediment and fine grit prevent the large cloudy block appearance.
const clamp01=x=>Math.max(0,Math.min(1,x));
const soft=(a,b,x)=>smooth(clamp01((x-a)/(b-a)));
function fracture(u,v){
 const nx=12,ny=19,sx=(u+.09*(noise(u,v,7,27)-.5))*nx,sy=(v+.09*(noise(u,v,7,83)-.5))*ny;
 const ix=Math.floor(sx),iy=Math.floor(sy);
 let first=Infinity,second=Infinity,facet=0;
 for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  const x=ix+i,y=iy+j,hx=mod(x,nx),hy=mod(y,ny);
  const dx=x+.15+.7*hash(hx,hy,223)-sx,dy=y+.15+.7*hash(hx,hy,885)-sy,d=dx*dx+dy*dy;
  if(d<first){second=first;first=d;facet=hash(hx,hy,157);}
  else if(d<second)second=d;
 }
 return {edge:Math.sqrt(second)-Math.sqrt(first),facet};
}
export function rockDetailSample(u,v){
 // Periodic input normalization also removes floating roundoff at wrap points.
 u=mod(u,1);v=mod(v,1);
 const {edge,facet}=fracture(u,v),grain=noise(u,v,52,419),fine=noise(u,v,127,51),slab=noise(u,v,14,711);
 const breakup=soft(.18,.74,noise(u,v,26,624)),crack=(1-soft(.009,.043,edge))*(.28+.72*breakup);
 const rim=soft(.028,.08,edge)*(1-soft(.12,.18,edge))*breakup;
 const seam=.5+.5*Math.sin((v*6+noise(u,v,7,941)*1.5+slab*.24)*Math.PI*2);
 const sediment=Math.pow(seam,9);
 const grit=Math.pow(fine,4);
 const old=rockReflectance(u,v)/255;
 const reflectance=clamp01(.24+old*.43+facet*.09+slab*.09+grain*.14+grit*.09-crack*.23+rim*.02-sediment*.06);
 // Mineral deposits follow the rough fractures, with broken seams and
 // scattered nodule clusters rather than painting every ore cube a solid hue.
 const vein=(1-soft(.055,.21,edge))*soft(.27,.62,slab)*breakup;
 const nodule=soft(.34,.67,grain)*soft(.14,.56,slab);
 const ore=clamp01(.08+vein*.50+nodule*.94+sediment*.28*soft(.27,.67,slab));
 return [Math.round(255*reflectance),Math.round(255*ore)];
}
export function makeRockDetailPixels(){
 const n=ROCK_TEXTURE_SIZE,out=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const k=(y*n+x)*4,[r,g]=rockDetailSample((x+.5)/n,(y+.5)/n);
  out[k]=out[k+2]=r;out[k+1]=g;out[k+3]=255;
 }
 return out;
}
// Exact mesh face metadata provides ore identity; no inference from color,
// new colliders, changed face identity, additional geometry or ray logic.
export function rockDetailAttributes(mesh,cellSize,materials){
 const colors=new Float32Array(mesh.colors.length),oreMask=new Uint8Array(mesh.positions.length/3),uvs=new Float32Array(mesh.uvs.length);
 for(let f=0;f<mesh.cells.length;f++){
  const m=mesh.cells[f].material,ore=m!=='rock'&&m!=='bedrock',rgb=materials[m].color;
  for(let i=0;i<4;i++){
   const vertex=f*4+i,k=vertex*3,x=mesh.positions[k],y=mesh.positions[k+1],z=mesh.positions[k+2],ny=mesh.normals[k+1];
   const depth=clamp01((-y/cellSize-2)/27),shade=ny>.5?1:ny<-.5?.70:.87;
   // Continuous world-space brightness, removing a square-by-square random
   // tint discontinuity on adjacent matching stone even across chunk seams.
   const variation=.94+.035*Math.sin(x*.86+y*.54+z*.77)+.025*Math.cos(y*.85);
   const tint=ore?[1.16-.04*depth,1.16-.04*depth,1.16-.04*depth]:[.99-.22*depth,1-.13*depth,1.02-.05*depth];
   for(let c=0;c<3;c++)colors[k+c]=clamp01((rgb>>>(16-c*8)&255)/255*shade*variation*tint[c]);
   oreMask[vertex]=ore?255:0;
   // Same world axes / seam coordinates, slightly shorter texture repeat
   // keeps near-face detail crisp without growing the existing texture.
   uvs[vertex*2]=mesh.uvs[vertex*2]*1.7;uvs[vertex*2+1]=mesh.uvs[vertex*2+1]*1.7;
  }
 }
 return {colors,oreMask,uvs};
}
export const ROCK_DETAIL_MAP_GLSL=`vec4 bcRock=texture2D(map,vMapUv);
 diffuseColor.rgb*=bcRock.rrr;`;
export const ROCK_DETAIL_COLOR_GLSL=`vec3 bcStone=vec3(.218,.229,.246);
 vec3 bcMineral=mix(bcStone,vColor.rgb,.16+.84*bcRock.g);
 diffuseColor.rgb*=mix(vColor.rgb,bcMineral,vRockOre);`;
export function installRockDetail(material,{relief=false}={}){
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float rockOre;\nvarying float vRockOre;')
   .replace('#include <color_vertex>','#include <color_vertex>\nvRockOre=rockOre;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vRockOre;')
   .replace('#include <map_fragment>',ROCK_DETAIL_MAP_GLSL)
   .replace('#include <color_fragment>',ROCK_DETAIL_COLOR_GLSL);
  if(relief) shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',ROCK_RELIEF_NORMAL_GLSL);
 };
 material.customProgramCacheKey=()=>relief?'ember-mine-strata-relief-v2':'ember-mine-strata-v1';
}
