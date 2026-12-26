// Original rock-bolted roof channels and a low tram staging rail, entirely on
// the protected surfaces of the 5×5 safe hub. Nothing is placed on a mineable
// wall, changes cell collision, covers its aim ray, or owns gameplay state.
import {CELL,HUB} from './core.mjs';
export const HUB_ROOF=-(HUB.d-2)*CELL-CELL/2;
export const HUB_FLOOR=-HUB.d*CELL-CELL/2;
// Keep all fixtures in the central 4.2m envelope: even from a far-side hub
// cell, oblique mineable wall rays pass below the roof / above the floor trim.
export function hubFitParts(){
 const parts={timber:[],steel:[],lamp:[]};
 const add=(kind,x,y,z,w,h,d,color)=>parts[kind].push({x,y,z,w,h,d,color});
 for(const [i,z] of [-1.52,0,1.52].entries()){
  // Rock-bolted lagging on the immutable ceiling, rather than posts across
  // the walkable cells. Side-by-side short planks show real join lines.
  for(let j=0;j<4;j++){
   const x=-1.5+j;
   add('timber',x,HUB_ROOF-.075,z,.986,.15,.34,[0x76563e,0x826247,0x6f503a,0x8e6949][(i+j)%4]);
   // Subtle worn underside grain; not a texture or a protruding beam.
   add('timber',x+(j%2?.08:-.05),HUB_ROOF-.152,z+(j%2?.09:-.08),.62,.004,.016,0x60442e);
  }
  for(const x of [-1.83,-.62,.62,1.83]){
   add('steel',x,HUB_ROOF-.153,z,.21,.025,.45,0x5c6263);
   for(const dz of [-.175,.175])add('steel',x,HUB_ROOF-.185,z+dz,.056,.045,.056,0x999b94);
  }
 }
 // Two warm, caged industrial work lamps mounted directly to the roof.
 // Existing miner light/ambient lighting is retained; these add no lights.
 for(const z of [-1.97,1.97]){
  add('steel',0,HUB_ROOF-.055,z,.58,.11,.23,0x4e5353);
  add('lamp',0,HUB_ROOF-.129,z,.46,.036,.16,0xffc078);
  for(const x of [-.20,0,.20])add('steel',x,HUB_ROOF-.152,z,.023,.025,.18,0x535653);
 }
 // Short tram rails with flush sleepers: a loading/staging cradle, not a
 // new route or a collision obstacle. Rails end inside the protected floor.
 for(let i=0;i<6;i++)add('timber',0,HUB_FLOOR+.025,-1.8+i*.72,1.82,.05,.22,i%2?0x69513b:0x765a40);
 // Worn warning paint on each end sleeper, clear of the ore faces.
 for(const z of [-1.8,1.8])add('timber',0,HUB_FLOOR+.051,z,.38,.002,.12,0x99733c);
 for(const x of [-.65,.65]){
  add('steel',x,HUB_FLOOR+.064,0,.10,.047,3.94,0x555a59);
  add('steel',x,HUB_FLOOR+.095,0,.055,.026,3.94,0x8d9085);
 }
 return parts;
}
export function installHubFit(THREE,scene){
 const parts=hubFitParts(),root=new THREE.Group();root.name='mine-safe-hub-fitout';
 const geometry=new THREE.BoxGeometry(1,1,1),matrix=new THREE.Matrix4(),color=new THREE.Color();
 const materials={timber:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9}),steel:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.7,metalness:.32}),lamp:new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false})};
 let count=0;
 for(const [kind,boxes] of Object.entries(parts)){
  const mesh=new THREE.InstancedMesh(geometry,materials[kind],boxes.length);mesh.name='mine-hub-'+kind;
  boxes.forEach((b,i)=>{matrix.makeScale(b.w,b.h,b.d).setPosition(b.x,b.y,b.z);mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.setHex(b.color));});
  mesh.computeBoundingBox();mesh.computeBoundingSphere();root.add(mesh);count+=boxes.length;
 }
 scene.add(root);
 // No update loop, texture, shadow pass, additional light or chunk ownership.
 return {read:()=>({drawBudget:root.children.length,instances:count,triangles:count*12})};
}
