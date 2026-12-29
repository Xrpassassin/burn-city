// Original matte glass transit shelter; ordinary existing XRPL shelters only.
// Same rear supports, seat envelope, back weather panel and open front.
// No new placement, lighting, textures, collision, boarding or path logic.
import {pocketCourtyardMaterial} from './street-prop-art.mjs';
export const streetShelterEnabled=(query,city)=>city==='xrpl'&&(query.get('streetshelter')===null||query.get('streetshelter')==='1');
export function streetShelterPlan(){
 const steel=0x717b80,charcoal=0x424d52,rim=0x9ba4a5,wood=[0xa18b70,0x927b60],base=0x555f62;
 const boxes=[],put=(w,h,d,x,y,z,color,rx=0)=>boxes.push({w,h,d,x,y,z,color,rx});
 // Slim layered, small-gradient roof, replacing the oversized glass bubble.
 // Preserve original nominal canopy x±2.1, z−.7..1.1, underside≥2.54.
 put(4.2,.10,1.8,0,2.59,.2,steel);
 put(4.16,.07,1.76,0,2.675,.2,charcoal);
 put(4.1,.045,.06,0,2.624,-.667,rim);
 put(4.1,.045,.06,0,2.624,1.067,rim);
 for(const x of [-2.068,2.068])put(.06,.045,1.72,x,2.624,.2,rim);
 // Subtle panel seams and real mounts for the existing transit board.
 for(const x of [-1.38,0,1.38])put(.025,.012,1.74,x,2.715,.2,rim);
 for(const x of [-.75,.75])put(.045,.07,.04,x,2.505,-.685,charcoal);
 // Two original rear columns only, inside their existing r=.12 colliders.
 for(const x of [-1.95,1.95]){
  put(.12,2.54,.12,x,1.27,.9,charcoal);
  put(.16,.065,.16,x,.0325,.9,base);
  put(.14,.10,.14,x,2.49,.9,steel);
 }
 // Rear glass stays exactly at z1.05 with open front and side access.
 // Thin visual mullions belong to the pre-existing glass plane, never a
 // collision proxy, and do not occupy the street-facing usable aisle.
 for(const x of [-1.97,0,1.97])put(.04,2.2,.05,x,1.3,1.05,charcoal);
 put(4,.035,.05,0,.2,1.05,charcoal);
 put(4,.035,.05,0,2.4,1.05,charcoal);
 // Realistic five slats and original two seat supports, same 3.4x.5m seat,
 // top .52m (the original skate bench plane remains untouched).
 for(const x of [-1.5,1.5])put(.06,.48,.4,x,.24,.65,charcoal);
 for(let i=0;i<5;i++)put(3.4,.08,.092,0,.48,.45+i*.10,wood[i%2]);
 return {boxes,glass:{w:4,h:2.2,d:.05,x:0,y:1.3,z:1.05,color:0x9fd8ff}};
}
function colored(THREE,g,hex){
 if(g.index){const i=g;g=g.toNonIndexed();i.dispose();}
 const c=new THREE.Color(hex),a=new Float32Array(g.attributes.position.count*3);
 for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
 g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;
}
export function buildStreetShelterSolid(THREE,merge){
 const parts=streetShelterPlan().boxes.map(b=>colored(THREE,new THREE.BoxGeometry(b.w,b.h,b.d).rotateX(b.rx).translate(b.x,b.y,b.z),b.color));
 try{return merge(parts);}finally{for(const p of parts)p.dispose();}
}
export function buildStreetShelterGlass(THREE){
 const b=streetShelterPlan().glass;return colored(THREE,new THREE.BoxGeometry(b.w,b.h,b.d).translate(b.x,b.y,b.z),b.color);
}
export function streetShelterMaterial(THREE,U){
 const m=pocketCourtyardMaterial(THREE,U);
 m.userData.pocketCourtGrade.value=.58; // neutral diffuse day-only, exact zero at night
 return m;
}
