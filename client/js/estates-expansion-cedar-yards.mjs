// Local preview of permanent parcel grids. Uses the same packed shape as
// shared Estates yards, but does not register a property or enable editing.
const MARGIN=Math.SQRT1_2;
const key=(x,z)=>x+':'+z;
const segmentDistance=(x,z,a,b)=>{
 const dx=b.x-a.x,dz=b.z-a.z,span=dx*dx+dz*dz;
 const t=span?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/span)):0;
 return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
};
const rectIntersects=(x,z,cx,cz,w,d)=>Math.abs(x-cx)<w/2+.5&&Math.abs(z-cz)<d/2+.5;
export function cedarYardFor(block,propertyId,connectorRoads=[]){
 const lot=block?.lots.find(p=>p.propertyId===propertyId);
 if(!lot||!block.cedar)return null;
 const {x:ox,z:oz}=lot.position,{width:w,depth:d}=lot.dimensions,house=lot.buildingFootprint;
 const drive=block.cedar.driveways.find(v=>v.propertyId===propertyId);
 if(!drive)throw Error('Cedar lot has no planned driveway: '+propertyId);
 const rear=Math.sign(drive.x1-drive.x2),safe=new Map();
 const roads=block.cedar.roads.flatMap(road=>road.points.slice(1).map((b,i)=>[road.points[i],b,road.width/2]));
 for(let x=-Math.floor(w/2-1);x<=Math.floor(w/2-1);x++)
  for(let z=-Math.floor(d/2-1);z<=Math.floor(d/2-1);z++){
   const wx=x+ox,wz=z+oz;
   if(rectIntersects(x,z,0,0,house.width+1,house.depth+1))continue;
   if(block.cedar.driveways.some(v=>rectIntersects(wx,wz,(v.x1+v.x2)/2,v.z,Math.abs(v.x1-v.x2)+.5,v.width+.5)))continue;
   if(roads.some(([a,b,width])=>segmentDistance(wx,wz,a,b)<=width+MARGIN))continue;
   if(block.cedar.turnarounds.some(b=>Math.hypot(wx-b.x,wz-b.z)<=b.radius+MARGIN))continue;
   if(connectorRoads.some(r=>rectIntersects(wx,wz,r.position.x,r.position.z,r.dimensions.width,r.dimensions.depth)))continue;
   // Leave an aisle at the road-facing edge clear even at maximum prestige.
   if(x*rear<-Math.floor(w/2-2))continue;
   safe.set(key(x,z),{x,z});
  }
 const startX=rear*Math.floor((w+house.width)/4);
 const start=safe.get(key(startX,0));
 if(!start)throw Error('Cedar yard lost its rear anchor: '+propertyId);
 const queue=[{...start,dist:0}],seen=new Set([key(start.x,start.z)]);
 const thresholds=[4,5,6,7,8];
 for(let i=0;i<queue.length;i++){
  const {x,z,dist}=queue[i];
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const id=key(x+dx,z+dz),cell=safe.get(id);
   if(!cell||seen.has(id))continue;
   seen.add(id);queue.push({...cell,dist:dist+1});
  }
 }
 const cells=queue.flatMap(({x,z,dist})=>{const tier=thresholds.findIndex(n=>dist<=n);return [x,z,tier<0?5:tier];});
 const levels=new Set(cells.filter((_,i)=>i%3===2));
 if(levels.size!==6)throw Error('Cedar yard does not grow at all six levels: '+propertyId);
 return {version:1,propertyId,row:[ox,oz,cells],streetSide:-rear};
}
