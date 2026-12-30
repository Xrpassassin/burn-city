import * as THREE from '../vendor/three/build/three.module.min.js';
import { planCityNature } from './city-nature-plan.mjs';

// Original meadow grass: five tapered blades with bent tips. No textures,
// lights, animation, extra meshes or per-frame updates. Local envelope stays
// within the former cone (.22 radius, one metre unit height); bases are buried.
export function buildNatureGeometry() {
 const positions=[],colors=[];
 const tri=(a,b,c,ca,cb,cc)=>{positions.push(...a,...b,...c);for(const shade of [ca,cb,cc])colors.push(shade.r,shade.g,shade.b);};
 const shades=[0xa9b77b,0xb9bf8b,0x91a36a,0xc0bd86,0x9aac72].map(hex=>new THREE.Color(hex));
 const heights=[.76,.55,.91,.64,1];
 for(let i=0;i<5;i++){
  const angle=i*2.399963229728653,dx=Math.cos(angle),dz=Math.sin(angle),tx=-dz,tz=dx;
  const h=heights[i],color=shades[i],root=color.clone().multiplyScalar(.78),tip=color.clone().lerp(new THREE.Color(0xc4bd8c),.22);
  const at=(r,y,w)=>[dx*r+tx*w,y,dz*r+tz*w];
  const a=at(.025,-.5,-.018),b=at(.025,-.5,.018),c=at(.11,-.5+h*.57,-.048),d=at(.11,-.5+h*.57,.048),e=at(.215,-.5+h,0);
  tri(a,b,c,root,root,color);tri(b,d,c,root,color,color);tri(c,d,e,color,color,tip);
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
 return geometry;
}
export function natureArtEnabled(query=new URLSearchParams(globalThis.location?.search??''),city=globalThis.window?.__cityScene??'xrpl'){
 return city==='xrpl'&&query.get('natureart')!=='0'&&(!query.has('embervista')&&!query.has('emberlandscape')||query.get('natureart')==='1');
}
// The authored public turf is the only eligible substrate; the ordinary
// city ground is paved. Read its existing instance transforms without
// editing the grass, road, collider, property, route or interaction data.
// .4 unit radius is well inside the 10-sided unit disk (inradius .951);
// even the widest .22m plant footprint remains inside its smallest axis.
export function planTurfNature({scene,onRoad,colliders,tier='medium',estate,props,world}){
 const turf=scene?.getObjectByName('shore-park-grass');
 if(!turf?.isInstancedMesh||!turf.visible||turf.geometry?.type!=='CircleGeometry'||turf.geometry.parameters?.radius!==1||turf.geometry.parameters?.segments!==10||!Number.isInteger(turf.count)||!estate?.beach?.contains||!estate.inLake||!estate.inCityIsland||!estate.roadO||!estate.dir||!world?.groundAt||!world.isCitySurfaceWet||!Array.isArray(props?.items)||!Array.isArray(props?.lights)||typeof onRoad!=='function'||!Array.isArray(colliders))return [];
 const finite=(...v)=>v.every(Number.isFinite);
 if(!finite(estate.roadO.x,estate.roadO.z,estate.dir.x,estate.dir.z)||props.items.some(o=>!Array.isArray(o)||!finite(...o.slice(0,3))||o.length<3)||props.lights.some(o=>!Array.isArray(o)||!finite(...o.slice(0,2))||o.length<2))return [];
 const occupied=[...props.items.filter(o=>o[2]>0),...props.lights.map(([x,z])=>[x,z,.2])];
 const safe=(x,z)=>!onRoad(x,z,2.5)&&!estate.beach.contains(x,z,2.5)&&!estate.inLake(x,z,4)&&!estate.inCityIsland(x,z)&&!world.isCitySurfaceWet(x,z)&&Math.abs(world.groundAt(x,z,3))<.15&&Math.abs((x-estate.roadO.x)*estate.dir.z-(z-estate.roadO.z)*estate.dir.x)>13&&colliders.every(o=>!finite(o?.x,o?.z)||Math.hypot(x-o.x,z-o.z)>=(Number.isFinite(o.r)?Math.max(0,o.r):0)+2)&&occupied.every(([a,b,r])=>Math.hypot(x-a,z-b)>=r+1);
 const matrix=new THREE.Matrix4(),center=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3(),sites=[];
 turf.updateWorldMatrix(true,false);
 for(let i=0;i<turf.count;i++){
  turf.getMatrixAt(i,matrix);matrix.premultiply(turf.matrixWorld);matrix.decompose(center,rotation,scale);
  // Existing park's authored horizontal, unrotated turf contract. A future
  // differently shaped or tilted object fails closed rather than guessing.
  if(!finite(center.x,center.y,center.z,scale.x,scale.y,scale.z,rotation.x,rotation.y,rotation.z,rotation.w)||Math.abs(center.y-.06)>.001||scale.x<3.19||scale.x>6.01||scale.z<2.55||scale.z>4.81||Math.abs(scale.y-1)>.001||Math.abs(rotation.x)+Math.abs(rotation.y)+Math.abs(rotation.z)>.001||Math.abs(Math.abs(rotation.w)-1)>.001)continue;
  const candidates=[];
  for(let k=0;k<12;k++){
   const a=k*Math.PI/6+i*2.399963229728653,point=new THREE.Vector3(Math.cos(a)*.40,0,Math.sin(a)*.40).applyMatrix4(matrix);
   if(safe(point.x,point.z)&&candidates.every(o=>Math.hypot(point.x-o.x,point.z-o.z)>=.72))candidates.push({x:point.x,z:point.z,y:point.y,height:.28+((i*7+k*3)%9)*.022,rotation:a,flower:false,turf:i});
  }
  if(candidates.length)sites.push(candidates);
 }
 const limit=({low:24,medium:48,high:72})[tier]??48,result=[];
 const add=p=>{if(p&&result.length<limit&&result.every(o=>Math.hypot(p.x-o.x,p.z-o.z)>=.72))result.push(p);};
 // First give each safe existing patch one clump, then a second from the
 // opposite end of the list so central plazas are not starved by the shore.
 for(const site of sites)add(site[0]);
 for(const site of [...sites].reverse())add(site[1]);
 return result;
}
// Original, repeat-free, opaque miniature turf albedo. Coarse muted
// moss/olive patches, finer irregular blades and a subtly dry edge; mipmaps
// suppress distant shimmering. No downloaded asset.
export const TURF_TEX_SIZE=128;
function turfHash(x,y,s=0){let n=Math.imul(x+37,0x45d9f3b)^Math.imul(y+101,0x119de1f3)^Math.imul(s+11,0x27d4eb2d);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;}
function turfNoise(x,y,step,s){const a=Math.floor(x/step),b=Math.floor(y/step),u=x/step-a,v=y/step-b,f=u*u*(3-2*u),g=v*v*(3-2*v),l=(a,b,t)=>a+(b-a)*t;return l(l(turfHash(a,b,s),turfHash(a+1,b,s),f),l(turfHash(a,b+1,s),turfHash(a+1,b+1,s),f),g);}
export function buildTurfTexture(){
 const size=TURF_TEX_SIZE,bytes=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4,coarse=turfNoise(x,y,27,4),patch=turfNoise(x,y,9,7),grain=turfHash(x,y,13),blade=turfHash(Math.floor((x+y*.38)/1.5),Math.floor(y/3),19);
  const r=Math.hypot((x+.5-size*.5)/(size*.5),(y+.5-size*.5)/(size*.5)),edge=Math.max(0,Math.min(1,(r-.65)/.35)),dry=Math.max(0,Math.min(1,.30*coarse+.45*patch+.20*edge));
  const shade=(coarse-.5)*21+(patch-.5)*13+(grain-.5)*9+(blade-.5)*13;
  // Natural olive, gently warmer/drier at the perimeter. No checker grid.
  bytes[i]=Math.round(134+dry*40+shade);bytes[i+1]=Math.round(148+dry*18+shade*.85);bytes[i+2]=Math.round(97+dry*24+shade*.62);bytes[i+3]=255;
 }
 const tex=new THREE.DataTexture(bytes,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
 tex.name='original-public-turf-albedo';tex.colorSpace=THREE.SRGBColorSpace;tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
 return tex;
}
// The existing city Lambert lighting is strongly cobalt even at .7 day;
// V3 measured an olive-authored turf albedo turning blue-grey. Apply a
// restrained neutral diffuse *response on these two materials only*.
// It uses the existing day/storm uniforms: no added light, no extra draw,
// no emission change, no global grading. The shader does not affect night.
export const natureDaylightMix=(day,storm)=>{
 const d=Math.max(0,Math.min(1,(day-.12)/(.74-.12)));
 return d*d*(3-2*d)*(1-.65*Math.max(0,Math.min(1,storm)))*.86;
};
const natureWeatherUniforms=U=>Number.isFinite(U?.day?.value)&&Number.isFinite(U?.storm?.value);
export function applyNatureDaylight(material,U,grade,role){
 if(!natureWeatherUniforms(U)||!grade||!['turf','blades'].includes(role))return false;
 material.userData.natureDaylightGrade=grade;material.userData.natureGradeRole=role;
 material.customProgramCacheKey=()=>`bc-public-nature-daylight-v4-${role}`;
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcNatureDay=U.day;shader.uniforms.bcNatureStorm=U.storm;shader.uniforms.bcNatureGrade=grade;
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcNatureDay;\nuniform float bcNatureStorm;\nuniform float bcNatureGrade;')
   .replace('#include <opaque_fragment>',`
    float bcNatureMix=smoothstep(.12,.74,bcNatureDay)*(1.-.65*clamp(bcNatureStorm,0.,1.))*.86*bcNatureGrade;
    vec3 bcNatureN=inverseTransformDirection(normal,viewMatrix);
    float bcNatureLambert=max(0.,dot(bcNatureN,normalize(vec3(.35,.86,-.25))));
    vec3 bcNatureDiffuse=diffuseColor.rgb*(${role==='turf'?'.46+.26*bcNatureLambert':'.38+.32*bcNatureLambert'})*vec3(.92,1.02,.82);
    outgoingLight=mix(outgoingLight,bcNatureDiffuse,bcNatureMix);
    #include <opaque_fragment>`);
 };
 return true;
}
export function installTurfArt(scene,U,grade={value:1}){
 const turf=scene?.getObjectByName('shore-park-grass'),original=turf?.material;
 // Only the exact existing default Lambert public turf. Do not override
 // custom/preview art, another mesh, authored geometry/UVs or any other material.
 if(!natureWeatherUniforms(U)||!turf?.isInstancedMesh||!turf.visible||turf.geometry?.type!=='CircleGeometry'||turf.geometry.parameters?.radius!==1||turf.geometry.parameters?.segments!==10||!turf.geometry.attributes.uv||!original?.isMeshLambertMaterial||original.map||turf.instanceColor)return null;
 const texture=buildTurfTexture(),material=original.clone(),cap=new THREE.Color(0x0b170d);
 material.name='public-turf-matte';material.color.setHex(0xffffff);material.map=texture;
 // Existing default turf has a saturated green emissive component; only
 // dim it, component by component. Never introduce or increase emission.
 material.emissive.setRGB(Math.min(original.emissive.r,cap.r),Math.min(original.emissive.g,cap.g),Math.min(original.emissive.b,cap.b));
 applyNatureDaylight(material,U,grade,'turf');
 turf.material=material;
 return {dispose(){if(turf.material===material)turf.material=original;material.dispose();texture.dispose();}};
}
export function installCityNature({scene,nodes,onRoad,colliders,tier='medium'}) {
 const w=globalThis.window,U=w?.__city?.U,grade={value:1},enabled=natureArtEnabled()&&natureWeatherUniforms(U);
 const placements=enabled?planTurfNature({scene,onRoad,colliders,tier,estate:w?.__estate,props:w?.__props,world:w?.__city}):planCityNature({nodes,onRoad,colliders,tier});
 const meshes=[],geometries=new Set(),dummy=new THREE.Object3D(),turfArt=enabled?installTurfArt(scene,U,grade):null;
 const legacy=enabled?null:new THREE.ConeGeometry(.22,1,3);if(legacy)geometries.add(legacy);
 const types=[placements.filter(p=>!p.flower),placements.filter(p=>p.flower)];
 for(let t=0;t<types.length;t++){
  const group=types[t];if(!group.length)continue;
  const geo=enabled?buildNatureGeometry():legacy;geometries.add(geo);
  const mat=new THREE.MeshLambertMaterial({color:enabled?0xffffff:t?0xb39a57:0x557e48,vertexColors:enabled,side:THREE.DoubleSide});
  if(enabled)applyNatureDaylight(mat,U,grade,'blades');
  const mesh=new THREE.InstancedMesh(geo,mat,group.length);mesh.name=t?'city-nature-flowers':'city-nature-grass';
  group.forEach((p,i)=>{dummy.position.set(p.x,enabled?p.height*.5+p.y-.018:p.height*.5-.045,p.z);dummy.rotation.set(0,p.rotation,0);
   const variation=.75+.25*Math.sin(i*2.399963229728653);
   dummy.scale.set((t?.65:1)*variation,p.height,(t?.65:1)*(1.15-variation*.2));dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)});
  mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  mesh.receiveShadow=false;mesh.castShadow=false;
  scene.add(mesh);meshes.push(mesh);
 }
 return {count:placements.length,draws:meshes.length,dispose(){for(const mesh of meshes){scene.remove(mesh);mesh.material.dispose()}for(const geo of geometries)geo.dispose();turfArt?.dispose()}};
}
