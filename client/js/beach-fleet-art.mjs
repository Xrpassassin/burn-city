// Optional visual-only finish for the already parked beach display cars.
// Licensed geometry is the existing CC0 street-fleet.bin (see its NOTICE).
// Neither this module nor its callers register a drivable/purchasable car.
import {BEACH_DISPLAY,beachFleetSlots} from './beach-vehicle-clearance.mjs';
export {beachFleetSlots};
export function emberBeachFleetEnabled(query,city){
 return city==='xrpl'&&query.get('embervista')==='1'&&query.get('emberharbor')==='1'&&query.get('emberbeachfleet')==='1';
}
// Fit by uniform scale. Preserve the exact old parking centres; the model
// remains upright, with wheels on the existing asphalt, not hovering.
export function fitBeachFleetPart(part,{maxWidth=BEACH_DISPLAY.parked.width,maxHeight=BEACH_DISPLAY.parked.height,maxDepth=BEACH_DISPLAY.parked.len}={}){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<part.positions.length;i++){
   const k=i%3,v=part.positions[i];min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);
 }
 const size=max.map((x,k)=>x-min[k]);
 const scale=Math.min(1,maxWidth/size[0],maxHeight/size[1],maxDepth/size[2]);
 const midX=(min[0]+max[0])/2,midZ=(min[2]+max[2])/2;
 const positions=new Float32Array(part.positions.length);
 for(let i=0;i<positions.length;i+=3){
   positions[i]=(part.positions[i]-midX)*scale;
   positions[i+1]=(part.positions[i+1]-min[1])*scale;
   positions[i+2]=(part.positions[i+2]-midZ)*scale;
 }
 return positions;
}
// DecodeStreetFleet uses linear normalized vertex colors; mirror the existing
// traffic shader's per-vertex paint mask without introducing a shader.
export function bakeBeachFleetColors(part,paint){
 const colors=new Uint8Array(part.color.length);
 for(let i=0;i<colors.length;i++){
   const mask=part.paint[Math.floor(i/3)]/255;
   colors[i]=Math.round(part.color[i]*(1+(paint[i%3]-1)*mask));
 }
 return colors;
}
export function buildBeachFleetGeometry(THREE,part,paint,bounds){
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(fitBeachFleetPart(part,bounds),3));
 g.setAttribute('normal',new THREE.Int8BufferAttribute(part.normals,3,true));
 g.setAttribute('color',new THREE.BufferAttribute(bakeBeachFleetColors(part,[paint.r,paint.g,paint.b]),3,true));
 g.setIndex(new THREE.Uint16BufferAttribute(part.indices,1));
 return g;
}
