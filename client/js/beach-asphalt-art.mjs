// Existing beach approach and lot share one material treatment with the
// actual city streets. This is art only: no road-graph or vehicle authority.
import {airportLotSurfacePixels,AIRPORT_LOT_SURFACE_SIZE,AIRPORT_LOT_SURFACE_METRES} from './airport-forecourt.mjs';
import {streetFxChunks} from './street-fx.mjs';
export function beachAsphaltEnabled(query,city,placementFound){
 // Ordinary XRPL beach and optional parking layout both use the same
 // asphalt; independent rollback preserves each old surface exactly.
 return city==='xrpl'&&placementFound&&query.get('emberasphalt')!=='0';
}
export const BEACH_ASPHALT_SIZE=AIRPORT_LOT_SURFACE_SIZE,BEACH_ASPHALT_PERIOD=AIRPORT_LOT_SURFACE_METRES;
export const beachAsphaltPixels=airportLotSurfacePixels;
export function makeBeachAsphaltMap(THREE){
 const n=BEACH_ASPHALT_SIZE,t=new THREE.DataTexture(beachAsphaltPixels(),n,n,THREE.RGBAFormat);
 t.name='beach-asphalt-aggregate-128';t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
 t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=1;t.needsUpdate=true;
 return t;
}
// The canonical strip shader's scene-linear asphalt base and simple wet
// response are reproduced exactly at unit grain (.036/.039/.046, lit=1–2.5).
// The actual grid-dependent curb/wear/markings are not fabricated here.
// Surface detail shares the verified airport tile in a single metre frame.
export function beachRoadBase(day,wet,grain){
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const lit=1+1.5*clamp(day,0,1),detail=.82+.36*clamp((grain-.50)/.50,0,1),mix=clamp(wet,0,1)*.5;
 return [.036,.039,.046].map((n,i)=>{const c=n*lit*detail;return c*(1-mix)+(c*.65+[.02,.03,.05][i])*mix;});
}
// Same two noise helpers expected by the shared weather/aging chunk.
// Reuse the existing road wet/fade implementation and flags, never write weather.
const NOISE=`float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;
export function installBeachRoadLighting(material,U,{low=false,query=new URLSearchParams()}={}){
 const fx=streetFxChunks(low?'low':'medium',query.toString());
 material.customProgramCacheKey=()=>`bc-beach-road-v2-${fx.cfg.low}-${fx.cfg.wet}-${fx.cfg.wear}-${fx.cfg.fade}`;
 material.onBeforeCompile=s=>{
  // All references are the shared read-only city uniform objects.
  Object.assign(s.uniforms,{bcBeachDay:U.day,bcBeachWet:U.wet,bcBeachTime:U.t,storm:U.storm,flash:U.flash,sunD:U.sunD});
  if(fx.road.vpars){
   s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+fx.road.vpars)
    .replace('#include <begin_vertex>','#include <begin_vertex>\n'+fx.road.vmain);
  }
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
uniform float bcBeachDay,bcBeachWet,bcBeachTime;
${NOISE}
${fx.road.fpars}`).replace('#include <opaque_fragment>',`
   float day=clamp(bcBeachDay,0.,1.),wet=clamp(bcBeachWet,0.,1.),t=bcBeachTime;
   float grain=clamp((diffuseColor.r-.50)/.50,0.,1.);
   vec3 c=vec3(.036,.039,.046)*mix(1.,2.5,day)*(.82+.36*grain);
   c=mix(c,c*.65+vec3(.02,.03,.05),wet*.5);
   // Plain broad pavement has no imaginary curb, rut or painted lane.
   // Set away from gutter/rut so real wet/fade/weather stays coherent.
   float e=-2.5,a=0.,v=0.;
   ${fx.road.fmain}
   outgoingLight=c;
   #include <opaque_fragment>`);
 };
 return material;
}
// The muted airport lot paint in scene-linear units, with the actual road's
// dimmer night factor. Zero extra draw or geometry; regular white stalls
// retain their geometry and high contrast, approach amber is distinguishable.
export const BEACH_PAINT=Object.freeze({white:Object.freeze([.29,.29,.27]),amber:Object.freeze([.31,.22,.06]),lane:Object.freeze([.34,.34,.30])});
export function installBeachPaintLighting(material,U){
 material.customProgramCacheKey=()=> 'bc-beach-paint-v2';
 material.onBeforeCompile=s=>{
  s.uniforms.bcBeachPaintDay=U.day;
  s.uniforms.bcBeachPaintWet=U.wet;
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcBeachPaintDay,bcBeachPaintWet;')
    .replace('#include <opaque_fragment>',`outgoingLight*=mix(.55,1.,clamp(bcBeachPaintDay,0.,1.))*(1.-.16*clamp(bcBeachPaintWet,0.,1.));
#include <opaque_fragment>`);
 };
 return material;
}
// Map every position into a single lot-local metre frame; the access road
// geometry is world-space, the parking slab/apron already lot-local.
export function projectBeachAsphaltUV(THREE,geometry,toLot=(x,z)=>({x,z})){
 const p=geometry.attributes.position,uv=geometry.attributes.uv||new THREE.Float32BufferAttribute(new Float32Array(p.count*2),2);
 for(let i=0;i<p.count;i++){
  const local=toLot(p.getX(i),p.getZ(i));
  uv.setXY(i,local.x/BEACH_ASPHALT_PERIOD,local.z/BEACH_ASPHALT_PERIOD);
 }
 geometry.setAttribute('uv',uv);uv.needsUpdate=true;return geometry;
}
