// Original, bounded sedimentary relief. Exactly one RGBA linear map replaces
// the old tile; R=reflectance, G=ore coverage, B/A=signed tangent slopes.
// The slopes change lighting only, never the exact authoritative rock plane.
export const RELIEF_SIZE=512, RELIEF_METERS=2.4, MAX_SLOPE=1.05;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=t=>t*t*(3-2*t), smoothstep=(a,b,t)=>smooth(clamp((t-a)/(b-a)));
const mod=(a,n)=>((a%n)+n)%n, lerp=(a,b,t)=>a+(b-a)*t;
function hash(x,y,seed){
 let h=Math.imul(x+17,0x45d9f3b)^Math.imul(y+13,0x119de1f3)^seed;
 h=Math.imul(h^(h>>>16),0x45d9f3b); return ((h^(h>>>16))>>>0)/4294967295;
}
function field(u,v,nx,ny,seed){
 const x=u*nx,y=v*ny,ix=Math.floor(x),iy=Math.floor(y),fx=smooth(x-ix),fy=smooth(y-iy);
 const a=mod(ix,nx),b=mod(iy,ny),c=mod(ix+1,nx),d=mod(iy+1,ny);
 return lerp(lerp(hash(a,b,seed),hash(c,b,seed),fx),lerp(hash(a,d,seed),hash(c,d,seed),fx),fy);
}
// Broad irregular, horizontal strata. Their shallow ledges break into
// irregular chips and thin discontinuous seams rather than a tiled polygon web.
export function reliefSample(u,v){
 u=mod(u,1);v=mod(v,1);
 const broad=field(u,v,5,7,827),plates=field(u,v,13,23,341),chips=field(u,v,39,53,723);
 const grit=field(u,v,151,151,179),fines=field(u,v,252,247,311);
 const warp=field(u,v,5,6,111),layerStrength=.2+.8*smoothstep(.18,.79,field(u,v,7,14,739));
 const wav=.048*Math.sin(u*Math.PI*2)+.08*(warp-.5)+.027*(plates-.5)+.018*(chips-.5);
 const phase=mod((v+wav)*10,1);
 // Thin dark split at the sediment boundary followed by a broad shallow
 // eroded ledge. Breaks are staggered, not clean artificial grooves.
 const fold=smoothstep(.025,.19,phase)*(1-smoothstep(.62,1,phase));
 const fracture=1-smoothstep(.012,.075,Math.min(phase,1-phase));
 const seam=fracture*layerStrength*(.12+.88*smoothstep(.22,.74,plates));
 // Irregular cross fractures are local and fade within a plate; their
 // sharp relief is small compared with the larger strata.
 const cross=Math.abs(field(u,v,16,10,434)-.5);
 const fissure=(1-smoothstep(.018,.075,cross))*smoothstep(.52,.76,plates);
 const micro=(grit-.5)*.005+(fines-.5)*.0016;
 const height=(broad-.5)*.057+(plates-.5)*.033+(chips-.5)*.019+fold*layerStrength*.023-seam*.006-fissure*.011+micro;
 const darkGrain=smoothstep(.12,.52,grit),flecks=smoothstep(.73,.97,fines);
 const reflectance=clamp(.47+broad*.16+plates*.12+chips*.11+darkGrain*.065+flecks*.045+fold*layerStrength*.03-seam*.14-fissure*.12,.18,.94);
 // Concentrated mineral veins follow the strata and scattered angular chips,
 // broken naturally along their length instead of coloring the entire cell.
 const inclusion=smoothstep(.44,.67,plates)*smoothstep(.28,.67,chips);
 const mineral=clamp(.025+inclusion*.87+seam*.64*smoothstep(.20,.57,broad)+fissure*.48+flecks*.12,0,1);
 return [height,reflectance,mineral];
}
const byte=x=>Math.round(clamp(x)*255);
export function makeRockReliefPixels(){
 const n=RELIEF_SIZE,heights=new Float32Array(n*n),out=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=y*n+x,k=i*4,[h,r,g]=reliefSample((x+.5)/n,(y+.5)/n);
  heights[i]=h;out[k]=byte(r);out[k+1]=byte(g);
 }
 const sample=(x,y)=>heights[mod(y,n)*n+mod(x,n)],span=2*RELIEF_METERS/n;
 let meanU=0,meanV=0;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const k=(y*n+x)*4;
  // A signed normal slope is a mip-safe linear channel, unlike unsigned
  // packed normal angles. Clamp extremes to preserve readable rock lighting.
  const du=clamp(-(sample(x+1,y)-sample(x-1,y))/span,-MAX_SLOPE,MAX_SLOPE);
  const dv=clamp(-(sample(x,y+1)-sample(x,y-1))/span,-MAX_SLOPE,MAX_SLOPE);
  out[k+2]=byte(.5+.5*du/MAX_SLOPE);out[k+3]=byte(.5+.5*dv/MAX_SLOPE);
  meanU+=out[k+2]/255*2-1;meanV+=out[k+3]/255*2-1;
 }
 // Clipping steep asymmetric ledges could otherwise leave a small tilt
 // under distant mipmaps. Recenter without exceeding the signed bounds.
 meanU/=n*n;meanV/=n*n;
 for(let k=0;k<out.length;k+=4){
  out[k+2]=byte(.5+.5*(out[k+2]/255*2-1-meanU)/(1+Math.abs(meanU)));
  out[k+3]=byte(.5+.5*(out[k+3]/255*2-1-meanV)/(1+Math.abs(meanV)));
 }
 return out;
}
// Vertical wall strata share world elevation in V on all four wall
// orientations. No per-cell UV resets, and no displaced geometry.
export function rockReliefUVs(mesh){
 const out=new Float32Array(mesh.uvs.length);
 for(let i=0;i<mesh.positions.length/3;i++){
  const k=i*3,x=mesh.positions[k],y=mesh.positions[k+1],z=mesh.positions[k+2],nx=mesh.normals[k],ny=mesh.normals[k+1];
  out[i*2]=(Math.abs(nx)>.5?z:x)/RELIEF_METERS;
  out[i*2+1]=(Math.abs(ny)>.5?z:y)/RELIEF_METERS;
 }
 return out;
}
// Use already sampled R/G/B/A; no new map lookup or tangent vertex buffer.
// A derivative basis follows the actual world-aligned UV axes. Its bounded
// positive normal component cannot turn a surface into a back face.
export const ROCK_RELIEF_NORMAL_GLSL=`
 vec3 bcDpdx=dFdx(-vViewPosition),bcDpdy=dFdy(-vViewPosition);
 vec2 bcDuvx=dFdx(vMapUv),bcDuvy=dFdy(vMapUv);
 vec3 bcU=cross(bcDpdy,normal)*bcDuvx.x+cross(normal,bcDpdx)*bcDuvy.x;
 vec3 bcV=cross(bcDpdy,normal)*bcDuvx.y+cross(normal,bcDpdx)*bcDuvy.y;
 float bcDen=max(dot(bcU,bcU),dot(bcV,bcV));
 float bcInv=bcDen>1e-16?inversesqrt(bcDen):0.0;
 vec2 bcSlope=(bcRock.ba*2.0-1.0)*${MAX_SLOPE.toFixed(2)};
 normal=normalize(normal+(bcU*bcSlope.x+bcV*bcSlope.y)*bcInv);
`;
