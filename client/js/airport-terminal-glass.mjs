// Existing 224x8m terminal glazing becomes an engineered curtain wall.
// No frame geometry or texture: constant per-face mask in the merged glass
// batch, with anti-aliased mullions and subtle panel tint. ATC/jetway untouched.
export const TERMINAL_GLASS_PROFILE=Object.freeze({paneWidth:2.8,paneHeight:2,mullionHalfWidth:.065,transomHalfWidth:.045});
export const airportTerminalGlassEnabled=(query,city)=>city==='xrpl'&&query.get('terminalglass')!=='0';
export function airportTerminalGlassMask(THREE,parts,terminalParts){
 const selected=new Set(terminalParts);
 for(const g of parts){
  const a=new Float32Array(g.attributes.position.count);
  if(selected.has(g))a.fill(1);
  g.setAttribute('bcTerminalGlass',new THREE.BufferAttribute(a,1));
 }
 return parts;
}
export function terminalPaneCell(x,y){
 const u=(x+112)/TERMINAL_GLASS_PROFILE.paneWidth,v=(y-2.5)/TERMINAL_GLASS_PROFILE.paneHeight;
 return {col:Math.floor(u),row:Math.floor(v),u:u-Math.floor(u),v:v-Math.floor(v)};
}
export const terminalFrameDaylight=(day,storm)=>{
 const t=Math.max(0,Math.min(1,(day-.12)/(.85-.12)));
 return t*t*(3-2*t)*(1-.65*Math.max(0,Math.min(1,storm)))*.68;
};
export const terminalPaneDaylight=(day,storm)=>{
 const t=Math.max(0,Math.min(1,(day-.12)/(.85-.12)));
 return t*t*(3-2*t)*(1-.65*Math.max(0,Math.min(1,storm)))*.62;
};
export function airportTerminalGlassMaterial(material,U){
 // Preserve the existing tower daylight callback/cache distinction when
 // present. Never mutate the original glass shared by the bridge fallback.
 const m=material.clone(),prior=material.onBeforeCompile,key=material.customProgramCacheKey(),paneGrade={value:1};
 m.userData.bcTerminalPaneGrade=paneGrade;
 m.customProgramCacheKey=()=>`bc-airport-terminal-curtain-v2|${key}`;
 m.onBeforeCompile=(shader,renderer)=>{
  prior?.call(material,shader,renderer);
  shader.uniforms.bcTerminalDay=U?.day??{value:0};shader.uniforms.bcTerminalStorm=U?.storm??{value:0};shader.uniforms.bcTerminalPaneGrade=paneGrade;
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute float bcTerminalGlass;
varying float vBcTerminalGlass;
varying vec3 vBcTerminalP;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vBcTerminalGlass=bcTerminalGlass;
vBcTerminalP=position;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform float bcTerminalDay,bcTerminalStorm,bcTerminalPaneGrade;
varying float vBcTerminalGlass;
varying vec3 vBcTerminalP;`)
   .replace('#include <color_fragment>',`#include <color_fragment>
float bcTerminalFrame=0.;
if(vBcTerminalGlass>.5){
 vec2 bcFacadeP=vBcTerminalP.xy+vec2(112.,-2.5);
 vec2 bcPanels=bcFacadeP/vec2(2.8,2.);
 vec2 bcEdge=min(fract(bcPanels),1.-fract(bcPanels))*vec2(2.8,2.);
 float bcAA=max(fwidth(bcFacadeP.x),fwidth(bcFacadeP.y));
 float bcDetail=1.-smoothstep(.07,.34,bcAA);
 float bcVert=1.-smoothstep(.045,.065+bcAA*.45,bcEdge.x);
 float bcHoriz=1.-smoothstep(.028,.045+bcAA*.45,bcEdge.y);
 bcTerminalFrame=max(bcVert,bcHoriz)*bcDetail;
 float bcTint=(fract(sin(dot(floor(bcPanels),vec2(127.1,311.7)))*43758.5453)-.5)*.10*bcDetail;
 vec3 bcPane=diffuseColor.rgb*(.95+bcTint)*vec3(.94,1.,1.01);
 // Charcoal-bronze frame: strong mullions but no bright emissive grid.
 vec3 bcFrameColor=vec3(.075,.082,.087);
 diffuseColor.rgb=mix(bcPane,bcFrameColor,bcTerminalFrame);
 diffuseColor.a=mix(diffuseColor.a,.96,bcTerminalFrame);
}`)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.66,bcTerminalFrame);')
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.36,bcTerminalFrame);')
   .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-.85*bcTerminalFrame;')
   .replace('#include <opaque_fragment>',`
float bcFrameDay=smoothstep(.12,.85,bcTerminalDay)*(1.-.65*clamp(bcTerminalStorm,0.,1.))*.68*bcTerminalFrame;
vec3 bcFrameN=inverseTransformDirection(normal,viewMatrix);
float bcFrameLight=max(0.,dot(bcFrameN,normalize(vec3(.35,.86,-.25))));
vec3 bcFrameTone=vec3(.075,.082,.087)*(.57+.26*bcFrameLight);
outgoingLight=mix(outgoingLight,bcFrameTone,bcFrameDay);
// Retain glass luminance and reflectance variation; reduce the existing cobalt
// cast toward a dark blue-grey during daylight only. No alpha/emission change.
float bcPaneDay=smoothstep(.12,.85,bcTerminalDay)*(1.-.65*clamp(bcTerminalStorm,0.,1.))*.62*step(.5,vBcTerminalGlass)*(1.-bcTerminalFrame)*bcTerminalPaneGrade;
float bcPaneLum=dot(outgoingLight,vec3(.2126,.7152,.0722));
vec3 bcPaneTone=bcPaneLum*vec3(.86,.96,1.14);
outgoingLight=mix(outgoingLight,bcPaneTone,bcPaneDay);
#include <opaque_fragment>`);
 };
 return m;
}
