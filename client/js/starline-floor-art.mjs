// Original transit concourse granite surface. Only the already-existing
// 20x16m platform batch is marked, so the shared pod/rail material is untouched.
export const STARLINE_FLOOR_PROFILE=Object.freeze({width:1.25,length:.80,mortar:.018,roughness:.88,metalness:.04,dayMix:.71});
export const starlineFloorEnabled=query=>query.get('starlinefloor')!=='0';
export function markStarlineFloor(THREE,geometry,floor){
 const value=floor?1:0,markers=new Float32Array(geometry.attributes.position.count).fill(value);
 geometry.setAttribute('bcStationFloor',new THREE.BufferAttribute(markers,1));
 return geometry;
}
export function starlineFloorCell(x,z){
 const {width,length}=STARLINE_FLOOR_PROFILE,row=Math.floor(z/length),u=x/width+((row%2+2)%2)*.5,v=z/length;
 return {col:Math.floor(u),row,u:u-Math.floor(u),v:v-Math.floor(v)};
}
export const starlineFloorMix=(day,storm)=>{
 const t=Math.max(0,Math.min(1,(day-.12)/(.74-.12)));
 return t*t*(3-2*t)*(1-.65*Math.max(0,Math.min(1,storm)))*STARLINE_FLOOR_PROFILE.dayMix;
};
export function starlineFloorMaterial(metal,U){
 // Never mutate metal: the caller reuses it for moving pods and classic rails.
 const material=metal.clone(),day=U?.day??{value:0},storm=U?.storm??{value:0};
 material.customProgramCacheKey=()=>'bc-starline-floor-granite-v1';
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcStationDay=day;shader.uniforms.bcStationStorm=storm;
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute float bcStationFloor;
varying float vBcStationFloor;
varying vec3 vBcStationP;
varying vec3 vBcStationN;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vBcStationFloor=bcStationFloor;
vBcStationP=position;
vBcStationN=normal;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform float bcStationDay,bcStationStorm;
varying float vBcStationFloor;
varying vec3 vBcStationP;
varying vec3 vBcStationN;
float bcStationHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
   .replace('#include <color_fragment>',`#include <color_fragment>
float bcStoneFloor=step(.5,vBcStationFloor);
vec2 bcStoneP=abs(vBcStationN.y)>.5?vBcStationP.xz:(abs(vBcStationN.x)>.5?vBcStationP.zy:vBcStationP.xy);
vec2 bcSlab=bcStoneP/vec2(1.25,.80);
bcSlab.x+=.5*mod(floor(bcSlab.y),2.);
vec2 bcSlabEdge=min(fract(bcSlab),1.-fract(bcSlab));
float bcStoneAA=max(fwidth(bcStoneP.x),fwidth(bcStoneP.y));
float bcStoneDetail=1.-smoothstep(.10,.38,bcStoneAA);
float bcStoneEdge=min(bcSlabEdge.x*1.25,bcSlabEdge.y*.80);
float bcStoneJoint=(1.-smoothstep(.009,.018+bcStoneAA*.5,bcStoneEdge))*bcStoneDetail;
float bcStoneBevel=(smoothstep(.013,.024,bcStoneEdge)-smoothstep(.024,.044,bcStoneEdge))*bcStoneDetail;
float bcStoneTone=(bcStationHash(floor(bcSlab))-.5)*.20*bcStoneDetail;
float bcStoneGrain=(bcStationHash(floor(bcStoneP*32.))-.5)*.065*bcStoneDetail*(1.-smoothstep(.018,.055,bcStoneAA));
vec3 bcStoneColor=vec3(.205,.207,.198)*(1.+bcStoneTone+bcStoneGrain-.32*bcStoneJoint+.04*bcStoneBevel);
diffuseColor.rgb=mix(diffuseColor.rgb,bcStoneColor,bcStoneFloor);`)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,bcStoneFloor);')
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.04,bcStoneFloor);')
   .replace('#include <opaque_fragment>',`
float bcStoneDaylight=smoothstep(.12,.74,bcStationDay)*(1.-.65*clamp(bcStationStorm,0.,1.))*.71*bcStoneFloor;
vec3 bcStoneN=inverseTransformDirection(normal,viewMatrix);
float bcStoneLight=max(0.,dot(bcStoneN,normalize(vec3(.35,.86,-.25))));
vec3 bcNaturalStone=diffuseColor.rgb*(.50+.30*bcStoneLight)*vec3(1.02,1.,.96);
outgoingLight=mix(outgoingLight,bcNaturalStone,bcStoneDaylight);
#include <opaque_fragment>`);
 };
 return material;
}
