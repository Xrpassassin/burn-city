// Original lakeside timber and standing-seam roof finish. Existing walls
// and roof meshes only: no textures, geometry, lights, placement, or tick.
export const TACKLE_EXTERIOR=Object.freeze({course:.24,boardLength:2.6,roofSeam:.65,dayMix:.68});
export const tackleExteriorEnabled=(query,city,id)=>city==='xrpl'&&id==='tackle'&&query.get('tacklefinish')!=='0';
export function tackleClapboardCell(x,y){
 const row=Math.floor(y/TACKLE_EXTERIOR.course),u=x/TACKLE_EXTERIOR.boardLength+((row%2+2)%2)*.5,v=y/TACKLE_EXTERIOR.course;
 return {row,col:Math.floor(u),u:u-Math.floor(u),v:v-Math.floor(v)};
}
export function tackleRoofSeam(x){
 const u=x/TACKLE_EXTERIOR.roofSeam,f=u-Math.floor(u);
 return Math.min(f,1-f)*TACKLE_EXTERIOR.roofSeam;
}
export function tackleDaylightMix(day,storm){
 const t=Math.max(0,Math.min(1,(day-.12)/(.74-.12)));
 return t*t*(3-2*t)*(1-.65*Math.max(0,Math.min(1,storm)))*TACKLE_EXTERIOR.dayMix;
}
export function applyTackleExterior(material,U,role){
 if(!['wall','roof'].includes(role)||!Number.isFinite(U?.day?.value)||!Number.isFinite(U?.storm?.value))return false;
 const enabled={value:1};
 material.userData.tackleFinish=enabled;
 material.customProgramCacheKey=()=>`bc-tackle-exterior-v1-${role}`;
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcTackleDay=U.day;shader.uniforms.bcTackleStorm=U.storm;shader.uniforms.bcTackleFinish=enabled;
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
varying vec3 vBcTackleP,vBcTackleN;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vBcTackleP=position;vBcTackleN=normal;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform float bcTackleDay,bcTackleStorm,bcTackleFinish;
varying vec3 vBcTackleP,vBcTackleN;
float bcTackleHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
   .replace('#include <color_fragment>',`#include <color_fragment>
float bcWallU=abs(vBcTackleN.x)>.5?vBcTackleP.z:vBcTackleP.x;
float bcTackleAA=max(fwidth(bcWallU),fwidth(vBcTackleP.y));
float bcRoofAA=max(fwidth(vBcTackleP.x),fwidth(vBcTackleP.z));
if(bcTackleFinish>.5){
 ${role==='wall'?`
 float bcFace=1.-step(.5,abs(vBcTackleN.y));
 float bcDetail=(1.-smoothstep(.065,.26,bcTackleAA))*bcFace;
 vec2 bcBoard=vec2(bcWallU/2.6,vBcTackleP.y/.24);
 bcBoard.x+=.5*mod(floor(bcBoard.y),2.);
 vec2 bcEdge=min(fract(bcBoard),1.-fract(bcBoard));
 float bcLap=(1.-smoothstep(.005,.015+bcTackleAA*.35,bcEdge.y*.24))*bcDetail;
 float bcEnd=(1.-smoothstep(.003,.010+bcTackleAA*.35,bcEdge.x*2.6))*bcDetail;
 float bcBevel=(smoothstep(.013,.023,fract(bcBoard.y)*.24)-smoothstep(.023,.045,fract(bcBoard.y)*.24))*bcDetail;
 float bcBoardTone=(bcTackleHash(floor(bcBoard))-.5)*.10*bcDetail;
 float bcGrain=(bcTackleHash(floor(vec2(bcWallU*7.,vBcTackleP.y*82.)))-.5)*.035*bcDetail*(1.-smoothstep(.012,.045,bcTackleAA));
 diffuseColor.rgb*=1.+bcBoardTone+bcGrain-.35*bcLap-.18*bcEnd+.07*bcBevel;`:`
 float bcTop=step(.5,vBcTackleN.y);
 float bcDetail=(1.-smoothstep(.06,.28,bcRoofAA))*bcTop;
 float bcPanel=vBcTackleP.x/.65;
 float bcEdge=min(fract(bcPanel),1.-fract(bcPanel))*.65;
 float bcSeam=(1.-smoothstep(.008,.023+bcRoofAA*.35,bcEdge))*bcDetail;
 float bcBevel=(smoothstep(.018,.029,bcEdge)-smoothstep(.029,.049,bcEdge))*bcDetail;
 float bcPanelTone=(bcTackleHash(vec2(floor(bcPanel),1.))-.5)*.085*bcDetail;
 diffuseColor.rgb*=1.+bcPanelTone-.38*bcSeam+.18*bcBevel;`}
}`)
   .replace('#include <opaque_fragment>',`
if(bcTackleFinish>.5){
 float bcDayMix=smoothstep(.12,.74,bcTackleDay)*(1.-.65*clamp(bcTackleStorm,0.,1.))*.68;
 vec3 bcTackleN=inverseTransformDirection(normal,viewMatrix);
 float bcKey=max(0.,dot(bcTackleN,normalize(vec3(.35,.86,-.25))));
 vec3 bcNatural=diffuseColor.rgb*(.49+.32*bcKey)*vec3(1.02,.99,.94);
 outgoingLight=mix(outgoingLight,bcNatural,bcDayMix);
}
#include <opaque_fragment>`);
 };
 return true;
}
