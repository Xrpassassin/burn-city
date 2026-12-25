// Original vertex-colored rock strata; one indexed exposed-face mesh per
// eight-cube chunk. No interior surfaces or per-block objects/materials.
import {BOUNDS,CELL,CHUNK,MATERIALS,hashCell} from './core.mjs';
const faces=[
 [[1,0,0],[1,0,0],[0,1,0],[0,0,1],.84],
 [[-1,0,0],[-1,0,0],[0,0,1],[0,1,0],.77],
 [[0,-1,0],[0,1,0],[0,0,1],[1,0,0],1],
 [[0,1,0],[0,-1,0],[1,0,0],[0,0,1],.66],
 [[0,0,1],[0,0,1],[1,0,0],[0,1,0],.88],
 [[0,0,-1],[0,0,-1],[0,1,0],[1,0,0],.8]
];
const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
const half=CELL/2;
export function meshChunk(cell,cx,cd,cz){
 const positions=[],normals=[],colors=[],uvs=[],indices=[],cells=[];
 for(let d=Math.max(BOUNDS.minD,cd*CHUNK);d<=Math.min(BOUNDS.maxD,cd*CHUNK+CHUNK-1);d++)
 for(let z=Math.max(BOUNDS.minZ,cz*CHUNK);z<=Math.min(BOUNDS.maxZ,cz*CHUNK+CHUNK-1);z++)
 for(let x=Math.max(BOUNDS.minX,cx*CHUNK);x<=Math.min(BOUNDS.maxX,cx*CHUNK+CHUNK-1);x++){
  const m=cell(x,d,z);if(m==='empty')continue;const color=MATERIALS[m].color,rgb=[color>>>16&255,color>>>8&255,color&255].map(v=>v/255),p=[x*CELL,-d*CELL,z*CELL],variation=.86+(hashCell(x,d,z)%17)/100;
  for(const [offset,n,u,v,shade] of faces){
   if(cell(x+offset[0],d+offset[1],z+offset[2])!=='empty')continue;
   const base=positions.length/3;
   corners.forEach(([a,b],i)=>{
    let tu=0,tv=0;
    for(let k=0;k<3;k++){const q=p[k]+half*(n[k]+a*u[k]+b*v[k]);positions.push(q);normals.push(n[k]);colors.push(Math.min(1,rgb[k]*variation*shade*(i<2?.88:1)));tu+=q*u[k];tv+=q*v[k];}
    // Adjacent coplanar faces share the very same world-aligned UVs, including chunk seams.
    uvs.push(tu/3.8,tv/3.8);
   });
   indices.push(base,base+1,base+2,base,base+2,base+3);cells.push({x,d,z,offset,material:m});
  }
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Float32Array(colors),uvs:new Float32Array(uvs),indices:new Uint16Array(indices),faces:cells.length,cells};
}
