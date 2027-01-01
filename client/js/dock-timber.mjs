// Opt-in waterfront finish for the existing fishing and boat piers. This
// paint treatment does not change geometry; deck support and boating authority
// stay in their current systems. The separately gated rail shape below shares
// the original mesh and material. No texture, new mesh, light or extra draw.
export function emberHarborEnabled(query, city) {
  return city === 'xrpl' && query.get('embervista') === '1' && query.get('emberharbor') === '1';
}

const PLANKS = [0x998368,0x8c785f,0x9b856a,0x84715a,0xa08c70,0x90795d,0x917e67];
const PILE=0x4d4135, EDGE=0x665544, RAIL=0x75828a;
export function paintDockTimber(three, geo, role, index=0) {
  const base=new three.Color(role==='plank'?PLANKS[index%PLANKS.length]:role==='pile'?PILE:role==='rail'?RAIL:EDGE);
  const p=geo.getAttribute('position'), n=geo.getAttribute('normal');
  const color=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    // Top surfaces fade in the sun; sheltered sides and undersides read darker.
    const y=n.getY(i), shade=y>.5?1.02:y<-.5?.60:role==='plank'?.79:.87;
    color[i*3]=base.r*shade;color[i*3+1]=base.g*shade;color[i*3+2]=base.b*shade;
  }
  geo.setAttribute('color',new three.BufferAttribute(color,3));
  return geo;
}


// Staged fishing-pier edge replacement. Keep the existing rail's exact
// envelope; no object occupies new deck, lake or boat-access space.
export function emberPierRailsEnabled(query, city) {
  return emberHarborEnabled(query,city) && query.get('emberpierrails') === '1';
}
export function fishingPierEdgeParts(enabled) {
  if(!enabled)return [[.15,.9,22,-2.05,1.6,10,'edge'],[.15,.9,22,2.05,1.6,10,'edge']];
  const pieces=[];
  for(const x of [-2.05,2.05]){
    // Full-height wood uprights spaced ~2.43m along the existing edge,
    // and two understated marine-gray continuous hand/knee rails.
    for(let i=0;i<10;i++)pieces.push([.15,.9,.16,x,1.6,-.92+i*21.84/9,'edge']);
    pieces.push([.13,.11,22,x,1.995,10,'rail'],[.10,.09,22,x,1.47,10,'rail']);
  }
  return pieces;
}

// Original public fishing-pier finish. Explicit older harbor palette/rail
// comparisons retain their exact models unless the complete site is requested.
export function fishingPierSiteEnabled(query,city){
 return city==='xrpl'&&query.get('emberpier')!=='0'&&
   (!(query.has('emberharbor')||query.has('emberpierrails'))||query.get('emberpier')==='1');
}
export const FISHING_PIER_ENVELOPE=Object.freeze({minX:-2.125,maxX:2.125,minY:-.8,maxY:2.05,minZ:-2.45,maxZ:21.55});
const DECK_TONES=[0xb09a7b,0x9c8e76,0xb8a180,0xa69a85,0x9e8569,0xb1a18a,0xa18d75,0xbba78a,0x988a75];
const pierHash=(i,j)=>{const n=Math.sin((i+1)*127.1+(j+1)*311.7)*43758.5453;return n-Math.floor(n);};
// All dimensions are local metres. The old solid walls have precisely the
// same outer envelope as these open rails. The deck still ends at the same
// points; neither shore entrance nor lake-facing tip gets an end rail.
export function fishingPierSitePlan(low=false){
 const e=FISHING_PIER_ENVELOPE,planks=[],piles=[],beams=[],rails=[],fasteners=[];
 const count=low?110:120,span=(e.maxZ-e.minZ)/count,gap=.008;
 for(let i=0;i<count;i++){
  const a=e.minZ+i*span+(i===0?0:gap/2),b=e.minZ+(i+1)*span-(i===count-1?0:gap/2);
  planks.push({w:4.2,h:.18,d:b-a,x:0,y:1.1,z:(a+b)/2,role:'plank',i});
  if(i%(low?2:1)===0)for(const x of [-1.77,1.77])fasteners.push({x,z:(a+b)/2,y:1.1907,i});
 }
 for(const x of [-1.9,1.9]){
  for(let z=0;z<22;z+=5){
   // Round timbers fit inside the old square support's .35m footprint.
   piles.push({r:.175,h:2.12,x,y:.26,z,role:'woodpile'});
   piles.push({r:.175,h:.08,x,y:1.36,z,role:'pilecap'});
  }
  beams.push({w:.24,h:.25,d:24,x,y:.905,z:9.55,role:'beam'});
 }
 // Transverse ties over the same five paired pile stations, entirely below
 // the established deck top. Darker timber reads as real structural framing.
 for(let z=0;z<22;z+=5)beams.push({w:3.95,h:.21,d:.23,x:0,y:.825,z,role:'beam'});
 for(const x of [-2.05,2.05]){
  for(let i=0;i<10;i++){
   const z=-.92+21.84*i/9;
   rails.push({w:.12,h:.83,d:.13,x,y:1.565,z,role:'post',i});
  }
  rails.push({w:.15,h:.07,d:22,x,y:2.015,z:10,role:'handrail'});
  rails.push({w:.052,h:.052,d:22,x,y:1.72,z:10,role:'rail'});
  rails.push({w:.052,h:.052,d:22,x,y:1.43,z:10,role:'rail'});
 }
 return {planks,piles,beams,rails,fasteners};
}
export function buildFishingPierSite(THREE,merge,low=false){
 const plan=fishingPierSitePlan(low),parts=[];
 // Opaque vertex hues and restrained edge/end-grain variation. There is
 // no texture or animated shader, and the whole pier remains one mesh.
 const shades={beam:0x796750,woodpile:0x77664f,pilecap:0x626c6a,post:0x4d5758,
   handrail:0x687475,rail:0x616769,fastener:0x716654};
 const put=(g,role,i=0)=>{
  const p=g.attributes.position,n=g.attributes.normal,c=new THREE.Color(role==='plank'?DECK_TONES[i%DECK_TONES.length]:shades[role]);
  const out=new Float32Array(p.count*3),wet=new THREE.Color(0x393b34);
  const tint=new THREE.Color();
  for(let k=0;k<p.count;k++){
   const x=p.getX(k),y=p.getY(k),z=p.getZ(k),ny=n.getY(k);
   let gain=ny>.5?1.07:ny<-.5?.56:.79;
   tint.copy(c);
   if(role==='plank'){
    // Subtle coarse longitudinal timber grain, plus changing per-board
    // weathering. Actual narrow gaps form the dominant readable seams.
    gain*=.94+.08*pierHash(i,3)+.045*Math.sin(x*3.4+i*.81)+.022*Math.sin(z*17+x*.8);
    if(Math.abs(n.getX(k))>.5)gain*=.84;
   }else if(role==='woodpile'){
    const dry=THREE.MathUtils.smoothstep(y,-.2,.7);tint.copy(wet).lerp(c,dry);
    gain*=.91+.13*pierHash(i,k%8);
   }else if(role==='post'||role==='handrail'||role==='rail'){
    gain*=ny>.5?1.08:.93;
   }else gain*=.94+.10*pierHash(i,2);
   out.set([tint.r*gain,tint.g*gain,tint.b*gain],k*3);
  }
  g.setAttribute('color',new THREE.BufferAttribute(out,3));parts.push(g);
 };
 for(const o of plan.planks)put(new THREE.BoxGeometry(o.w,o.h,o.d,low?2:3,1,1).translate(o.x,o.y,o.z),o.role,o.i);
 for(const [i,o] of plan.piles.entries())put(new THREE.CylinderGeometry(o.r,o.r,o.h,low?8:10).translate(o.x,o.y,o.z),o.role,i);
 for(const [i,o] of [...plan.beams,...plan.rails].entries())put(new THREE.BoxGeometry(o.w,o.h,o.d).translate(o.x,o.y,o.z),o.role,i);
 for(const o of plan.fasteners)put(new THREE.PlaneGeometry(.024,.024).rotateX(-Math.PI/2).translate(o.x,o.y,o.z),'fastener',o.i);
 try{const g=merge(parts);g.computeBoundingBox();g.computeBoundingSphere();return g;}
 finally{parts.forEach(g=>g.dispose());}
}

// The public timber deck is matte and non-metallic. Lambert avoids costly
// per-fragment direct-light BRDF work while preserving the same vertex pigment
// and localized daylight grade. A small diffuse recovery approximates the
// prior ambient response at dusk/night; it smoothly disappears by day .85.
// No light, emissive channel, texture, geometry or extra draw is introduced.
export function fishingPierMatteMaterial(THREE,U,daylightGrade){
 const material=new THREE.MeshLambertMaterial({vertexColors:true});
 const grade={value:1};
 material.userData.pocketCourtGrade=grade;
 material.customProgramCacheKey=()=> 'bc-public-pier-lambert-diffuse-v1';
 material.onBeforeCompile=shader=>{
   shader.uniforms.bcCourtDaylight=U.day;
   shader.uniforms.bcCourtStorm=U.storm;
   shader.uniforms.bcCourtGrade=grade;
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float bcCourtDaylight;\nuniform float bcCourtStorm;\nuniform float bcCourtGrade;')
     .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.04,.028,.028) * (1.-smoothstep(.42,.85,bcCourtDaylight));')
     .replace('#include <opaque_fragment>',daylightGrade+'\n#include <opaque_fragment>');
 };
 return material;
}

// The existing private motorboat dock has a different, entirely open
// boarding edge from the public fishing pier. Keep its original art-only
// footprint and deck height; no rails or above-deck obstacles are added.
export function motorboatPierEnabled(q,city){
 return city==='xrpl'&&q.get('motorboatpier')!=='0'&&(!q.has('emberharbor')||q.get('motorboatpier')==='1');
}
export const MOTORBOAT_PIER_ENVELOPE=Object.freeze({minX:-1.8,maxX:1.8,minY:-.8,maxY:1.4,minZ:-2.45,maxZ:16.05});
export function motorboatPierPlan(low=false){
 const e=MOTORBOAT_PIER_ENVELOPE,planks=[],piles=[],framing=[],fasteners=[];
 const count=low?70:80,span=(e.maxZ-e.minZ)/count;
 // Narrow, real-scale boards and an understated continuous edge on either
 // side. Trim is flush with deck, leaving the mooring approach entirely open.
 for(let i=0;i<count;i++){
  const a=e.minZ+i*span+(i? .004:0),b=e.minZ+(i+1)*span-(i<count-1?.004:0);
  planks.push({w:3.4,h:.18,d:b-a,x:0,y:1.10,z:(a+b)/2,i,role:'plank'});
  if(i%(low?3:2)===0)for(const x of [-1.54,1.54])fasteners.push({x,y:1.1905,z:(a+b)/2,i});
 }
 for(const x of [-1.75,1.75])framing.push({w:.1,h:.18,d:18.5,x,y:1.1,z:6.8,role:'edge'});
 for(const x of [-1.6,1.6]){
  for(const z of [0,5,10,15]){
   piles.push({r:.175,h:2.13,x,y:.265,z,role:'pile'});
   piles.push({r:.175,h:.07,x,y:1.365,z,role:'cap'});
  }
  framing.push({w:.23,h:.25,d:18.5,x,y:.895,z:6.8,role:'beam'});
 }
 for(const z of [0,5,10,15])framing.push({w:3.47,h:.18,d:.20,x:0,y:.835,z,role:'beam'});
 return {planks,piles,framing,fasteners};
}
export function buildMotorboatPier(THREE,merge,low=false){
 const plan=motorboatPierPlan(low),parts=[];
 const tone={edge:0x786d5d,beam:0x65523e,pile:0x856d54,cap:0x6b716e,fastener:0x625e53};
 const wet=new THREE.Color(0x424039),tint=new THREE.Color();
 function add(g,role,i=0){
  const p=g.attributes.position,n=g.attributes.normal,base=new THREE.Color(role==='plank'?DECK_TONES[i%DECK_TONES.length]:tone[role]);
  const rgb=new Float32Array(p.count*3);
  for(let k=0;k<p.count;k++){
   const x=p.getX(k),y=p.getY(k),z=p.getZ(k),ny=n.getY(k);
   tint.copy(base);let gain=ny>.5?1.07:ny<-.5?.58:.81;
   if(role==='plank')gain*=.95+.07*pierHash(i,3)+.04*Math.sin(x*4.2+i*.81)+.021*Math.sin(z*19+x*.8);
   if(role==='pile')tint.copy(wet).lerp(base,THREE.MathUtils.smoothstep(y,-.18,.68));
   rgb.set([tint.r*gain,tint.g*gain,tint.b*gain],k*3);
  }
  g.setAttribute('color',new THREE.BufferAttribute(rgb,3));parts.push(g);
 }
 for(const o of plan.planks)add(new THREE.BoxGeometry(o.w,o.h,o.d,low?1:2,1,1).translate(o.x,o.y,o.z),o.role,o.i);
 for(const o of plan.framing)add(new THREE.BoxGeometry(o.w,o.h,o.d).translate(o.x,o.y,o.z),o.role);
 for(const o of plan.piles)add(new THREE.CylinderGeometry(o.r,o.r,o.h,low?8:10).translate(o.x,o.y,o.z),o.role);
 for(const o of plan.fasteners)add(new THREE.PlaneGeometry(.024,.024).rotateX(-Math.PI/2).translate(o.x,o.y,o.z),'fastener',o.i);
 try{const g=merge(parts);g.computeBoundingBox();g.computeBoundingSphere();return g;}
 finally{parts.forEach(g=>g.dispose());}
}
