// Optional XRPL civic street-furniture finish. No position, layout or
// skate/collision changes; reuse the existing vertex-color buffers.
export function emberFurnitureEnabled(query,city){
  return city==='xrpl'&&query.get('embervista')==='1'&&query.get('emberfurniture')==='1';
}
export const LEGACY_FURNITURE_PALETTE=Object.freeze({
 metal:0x3a3f48,steel:0xb9c0c8,conc:0xcfc6bb,wood:0xa8633a,
 leaf:0x3fae7a,leaf2:0x6fd08c,trunk:0x5a3a28,glass:0x9fd8ff,
 red:0xe0442a,cyan:0x5fe6ff,orange:0xff8a2a,dark:0x22252b,white:0xeef2f6
});
const STONE_WOOD_GREEN=Object.freeze({
 metal:0x444b53,steel:0x9da6ac,conc:0xb3a691,wood:0x986d47,
 leaf:0x639447,leaf2:0x83ab64,trunk:0x604b36,glass:0x9fd8ff,
 red:0xe0442a,cyan:0x668f94,orange:0xff8a2a,dark:0x22252b,white:0xeef2f6
});
const SOIL=0x594635;
// The furniture models share the baseline semantic roles. Keep utility red,
// flame orange and shelter glass recognizable; mature only civic materials.
export function furniturePalette(enabled){return enabled?STONE_WOOD_GREEN:LEGACY_FURNITURE_PALETTE;}
export function planterSoil(enabled){return enabled?SOIL:LEGACY_FURNITURE_PALETTE.trunk;}
// Existing foliage triangles already have vertex normals and local positions.
// Subtle foliar variation makes a tree read as leaves in sunlight rather than
// a flat saturated ball. A continuous deterministic function avoids seams
// between vertices; no randomness, new geometry, texture or shader.
export function foliageShade(enabled,x,y,z,ny){
  if(!enabled)return 1;
  const wave=Math.sin(x*6.7+z*3.9+y*4.4)*.5+Math.sin(z*8.1-x*4.3+y*2.7)*.5;
  return .94+.065*Math.max(-1,Math.min(1,ny))+.06*wave;
}
// Natural timber, concrete and foliage must not look like polished metal.
export const NATURAL_FURNITURE_MATERIAL=Object.freeze({roughness:.90,metalness:.06,envMapIntensity:.68});
export function useNaturalFurnitureMaterial(enabled,kind){return enabled&&['planter','bench','plaza'].includes(kind);}

// A single existing pocket plaza receives an original stone-and-green
// courtyard finish. Never reserve a new lot or choose a new world position.
export function pocketCourtyardEnabled(query,city){
 return city==='xrpl'&&query.get('embercourtyard')==='1';
}
export function pocketCourtyardIndex(placements,eligible=()=>true){
 let best=-1,dist=Infinity;
 for(const [i,p] of placements.entries()){
   const d=p.x*p.x+p.z*p.z;
   if(Number.isFinite(d)&&d<dist&&eligible(p)){best=i;dist=d;}
 }
 return best;
}
// Select a genuinely clear, walkable approach alongside the existing site;
// no new navigation surface. Caller checks real city obstacles/roads/wetness.
// app __onRoad covers asphalt plus sidewalks (4.8m). The actual asphalt is
// ±2.5m, so reserve an extra 0.5m pedestrian margin (3.0m total) rather
// than erroneously rejecting the sidewalk itself.
export const COURTYARD_ROAD_PAD=-1.8;
export function pocketCourtyardApproachCandidates(p){
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 const world=([x,z])=>({x:p.x+x*c+z*s,z:p.z-x*s+z*c});
 const routes=[[[-3.8,-1.1],[-3.8,2.5]],[[3.8,-1.1],[3.8,2.5]]];
 // The road-centre offset of an authored plaza is 7.5m. These front
 // walks are between the stairs and asphalt, using the real sidewalk.
 // Multiple parallel short choices avoid nearby existing street props.
 for(const z of [-2.9,-3.2,-3.45,-3.7,-3.95])for(const x of [-2,-3,-1]){
   routes.push([[x,z],[x+3.6,z]]);
 }
 return routes.map(([a,b])=>({start:world(a),end:world(b)}));
}
export function pocketCourtyardApproach(p,clear){
 for(const {start,end} of pocketCourtyardApproachCandidates(p)){
   if(Array.from({length:19},(_,i)=>i/18).every(t=>clear(start.x+(end.x-start.x)*t,start.z+(end.z-start.z)*t)))return {start,end};
 }
 return null;
}
// Metre dimensions mirror the authored plaza/slab and existing bench/skate
// pieces. Soil and foliage are decorative low ground cover, not solid planters.
// Leave the 2.6m central approach and all steps/rails entirely unchanged.
export function pocketCourtyardPlan(){
 const stone=0xa59b88, coping=0xc0b4a0,base=0x827a6d,metal=0x62605b,wood=0x91704c;
 const tiles=[],boxes=[],leaves=[];
 const put=(w,h,d,x,y,z,color)=>boxes.push({w,h,d,x,y,z,color});
 // Recessed stone body and full original outer footprint at base/coping.
 put(6,.08,4,0,.04,.9,base);
 put(5.94,.452,3.94,0,.306,.9,stone);
 put(6,.06,4,0,.562,.9,coping);

 // Matte staggered pavers, 5cm mortar at the perimeter; all top at y=.6.
 const tones=[0xb0a38e,0xb8ad99,0xb3a995,0xa99e8d];
 for(let j=0;j<5;j++){
   const z=-.62+j*.74;
   const w=j%2?[.5,1.0,1.0,1.0,1.0,.5]:[1,1,1,1,1];
   let x=-2.5;
   for(const [i,span] of w.entries()){
     const p={w:span-.025,h:.008,d:.715,x:x+span/2,y:.596,z,color:tones[(i+j*3)%4]};
     tiles.push(p);x+=span;
   }
 }
 // Keep ornamental strips within the pre-existing slab, away from stairs
 // and the bench. The soil surface is 0.006m thick and foliage <0.10m tall.
 for(const side of [-1,1]){
   put(.36,.006,2.79,side*2.76,.599,.97,0x534a3b);
   for(let i=0;i<11;i++)for(let j=0;j<3;j++){
     const dx=(j-1)*.09+.018*Math.sin(i*13+j),z=-.3+i*.25+.025*Math.cos(i*7+j);
     leaves.push({x:side*2.76+dx,y:.633,z,sx:.065,sy:.038,sz:.10,angle:(i*2.399+j)*1.13,color:[0x526d40,0x657d48,0x809257][(i+j)%3]});
   }
 }
 // Existing three step dimensions unchanged; shallow contrasting tread.
 for(let i=0;i<3;i++){
   const h=.6-i*.2,z=-1.3-i*.4;
   put(2.6,h-.025,.4,0,(h-.025)/2,z,stone);
   put(2.6,.025,.4,0,h-.0125,z,coping);
 }
 // Replace the solid bench pedestal with legs, supports and timber seat
 // slats within the original skateable 1.8x0.5m box and top height.
 for(const x of [.83,2.37]){
   put(.12,.41,.34,x,.805,2,metal);
   put(.24,.06,.44,x,.63,2,metal);
 }
 put(1.64,.075,.20,1.6,.965,2,metal);
 for(let i=0;i<5;i++)put(1.8,.08,.092,1.6,1.05,1.80+i*.10,wood);
 return {boxes,tiles,leaves};
}

// Same generated primitives as existing street props, vertex-coloured and
// merged into one static mesh. No additional shader/light/texture requests.
export function buildPocketCourtyardGeometry(THREE,merge){
 const color=(g,hex)=>{
   if(g.index){const old=g;g=g.toNonIndexed();old.dispose();}
   const c=new THREE.Color(hex),a=new Float32Array(g.attributes.position.count*3);
   for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
   g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;
 };
 const plan=pocketCourtyardPlan(),parts=[...plan.boxes,...plan.tiles].map(p=>color(new THREE.BoxGeometry(p.w,p.h,p.d).translate(p.x,p.y,p.z),p.color));
 for(const p of plan.leaves)parts.push(color(new THREE.IcosahedronGeometry(1,0).scale(p.sx,p.sy,p.sz).rotateY(p.angle).translate(p.x,p.y,p.z),p.color));
 // Existing rail geometry copied literally, matching old skate pieces.
 for(const x of [-1.45,1.45]){
   parts.push(color(new THREE.CylinderGeometry(.035,.035,1.5,8).rotateX(Math.PI/2-Math.atan2(.6,1.2)).translate(x,.3+.82,-1.7),0x9da6ac));
   for(const [y,z] of [[.425,-2.3],[.6+.425,-1.1]])parts.push(color(new THREE.CylinderGeometry(.03,.03,.85,6).translate(x,y,z),0x444b53));
 }
 try{return merge(parts);}finally{for(const g of parts)g.dispose();}
}

// Full-day XRPL has cobalt sky/ambient and moon fill even with Ember Vista
// (that grade intentionally peaks at twilight). Preserve the selected
// courtyard's material hue with its own neutral *diffuse* daylight response.
// Night, storm/fog, surface normals and city tone mapping still apply. No
// emissive energy, scene light, texture, reflection or draw is added.
export const POCKET_COURT_DAYLIGHT_GLSL=`
 float bcCourtDay=smoothstep(.12,.9,bcCourtDaylight);
 float bcCourtMix=bcCourtDay*(1.-.65*clamp(bcCourtStorm,0.,1.))*bcCourtGrade;
 vec3 bcCourtNormal=inverseTransformDirection(normal,viewMatrix);
 float bcCourtLambert=max(0.,dot(bcCourtNormal,normalize(vec3(.35,.86,-.25))));
 vec3 bcCourtDiffuse=diffuseColor.rgb*(.49+.32*bcCourtLambert)*vec3(1.02,.99,.94);
 outgoingLight=mix(outgoingLight,bcCourtDiffuse,bcCourtMix);
`;
export function pocketCourtyardDaylightMix(day,storm){
 const d=Math.max(0,Math.min(1,(day-.12)/(.9-.12)));
 return d*d*(3-2*d)*(1-.65*Math.max(0,Math.min(1,storm)));
}
export function pocketCourtyardMaterial(THREE,U){
 const material=new THREE.MeshStandardMaterial({vertexColors:true,...NATURAL_FURNITURE_MATERIAL});
 const grade={value:1};
 material.userData.pocketCourtGrade=grade;
 material.customProgramCacheKey=()=> 'bc-pocket-courtyard-daylight-v1';
 material.onBeforeCompile=shader=>{
   shader.uniforms.bcCourtDaylight=U.day;
   shader.uniforms.bcCourtStorm=U.storm;
   shader.uniforms.bcCourtGrade=grade;
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float bcCourtDaylight;\nuniform float bcCourtStorm;\nuniform float bcCourtGrade;')
     .replace('#include <opaque_fragment>',POCKET_COURT_DAYLIGHT_GLSL+'\n#include <opaque_fragment>');
 };
 return material;
}
