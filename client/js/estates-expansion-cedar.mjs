// Cedar trailer-park geometry: connected collector/feeder roads, sidewalks,
// curved cul-de-sac courts, unobstructed turnarounds, and curve-aligned driveways.
// Existing 33 Estates lots and non-Cedar district coordinates stay untouched.
export const CEDAR_LOCAL_WIDTH=6.4;
export const CEDAR_TURN_RADIUS=10.5;
const cols=[-42,-13,13,42];
const freezeList=items=>Object.freeze(items.map(Object.freeze));
const XY=(x,z)=>Object.freeze({x,z});

export function cedarLotSite(bounds,x,ordinalInBlock){
 const col=ordinalInBlock%4,row=Math.floor(ordinalInBlock/4);
 return {x:x+cols[col],z:bounds.maxZ-28-row*20,width:18,depth:16};
}

export function cedarStreetPlan({bounds,x,lots}){
 const entryZ=bounds.maxZ-7,bulbZ=bounds.minZ+15;
 const roads=[],sidewalks=[],turnarounds=[],driveways=[],markings=[];
 const line=(id,width,points)=>roads.push({id,width,points:Object.freeze(points)});
 line('collector',7,[XY(x,bounds.minZ),XY(x,bounds.maxZ)]);
 line('feeder',7,[XY(bounds.minX,entryZ),XY(bounds.maxX,entryZ)]);

 // Concrete sidewalks flanking the feeder road (staying outside all lot footprints)
 // and running up the outer sides of the feeder-to-court entry aprons.
 const walkWidth=1.5;
 sidewalks.push({x1:bounds.minX,x2:bounds.maxX,z:entryZ-4.6,width:walkWidth});
 sidewalks.push({x1:bounds.minX,x2:bounds.maxX,z:entryZ+4.6,width:walkWidth});

 // Every driveway is evaluated at a sampled curve vertex, not interpolated
 // independently. The last 12m straightens into the turning bulb.
 const stops=[entryZ,entryZ-8,...Array.from({length:10},(_,row)=>bounds.maxZ-28-row*20),bulbZ+12,bulbZ].sort((a,b)=>b-a);
 for(const sign of [-1,1]){
  const cx=x+sign*27.5,side=sign<0?'west':'east';
  const center=z=>{
   const t=(entryZ-z)/(entryZ-bulbZ);
   return cx+sign*1.35*Math.sin(t*Math.PI*2)*Math.sin(t*Math.PI);
  };
  const points=stops.map(z=>XY(center(z),z));
  line(side+'-court',CEDAR_LOCAL_WIDTH,points);
  // Curb encloses a paved, unobstructed turning circle. The stem opens into
  // the circle, with no island or decorative obstacle in the travel path.
  turnarounds.push({id:side+'-turnaround',x:points.at(-1).x,z:bulbZ,radius:CEDAR_TURN_RADIUS});
  for(const lot of lots){
   const {x:lx,z}=lot.position;
   if(Math.sign(lx-x)!==sign)continue;
   const rx=center(z),toward=Math.sign(rx-lx);
   const homeEdge=lx+toward*(lot.buildingFootprint.width/2+.35);
   const roadEdge=rx-toward*(CEDAR_LOCAL_WIDTH/2-.35);
   driveways.push({propertyId:lot.propertyId,x1:homeEdge,x2:roadEdge,
    curbX:rx,z,width:3});
  }
 }
 for(let z=bounds.minZ+6;z<bounds.maxZ-5;z+=9)
  if(Math.abs(z-entryZ)>6)markings.push({x1:x-.08,x2:x+.08,z,width:3});
 return Object.freeze({roads:freezeList(roads),sidewalks:freezeList(sidewalks),
  turnarounds:freezeList(turnarounds),driveways:freezeList(driveways),markings:freezeList(markings)});
}
