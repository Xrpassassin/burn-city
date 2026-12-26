// Original seam-free stratified basalt facade. The vertex envelope is
// constrained by the actual three colliders; no decorative peak blocks movement.
export const ROCK_SIDES=48;
const FRACTIONS=[1,.73,.45], HEIGHTS=[0,3.6,9,16.5], LEVELS=[0,.15,.34,.55,.76,.9,1];
const TAU=Math.PI*2;
const rgb=(hex)=>[hex>>16&255,hex>>8&255,hex&255].map(v=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
const tone=([r,g,b],factor)=>[r*factor,g*factor,b*factor];
const BASE=[rgb(0x9e988c),rgb(0x827d75),rgb(0x9b9284)];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function buildMineRock(radius){
 if(!Number.isFinite(radius)||radius<=0)throw new RangeError('mine rock radius');
 const positions=[],colors=[],uvs=[],indices=[],seams=[];
 function vertex(p,c,u,v){const i=positions.length/3;positions.push(...p);colors.push(...c);uvs.push(u,v);return i;}
 // Shared angular samples: the final point is the very same xyz as the first,
 // even when UVs wrap to an integer and smooth normals are joined after indexing.
 function point(k,j,i){
  const angle=(i%ROCK_SIDES)*TAU/ROCK_SIDES,t=LEVELS[j],r=radius*FRACTIONS[k],span=HEIGHTS[k+1]-HEIGHTS[k];
  const warp=Math.sin(angle*5+k*1.8+j*.59)*.5+Math.cos(angle*11-k*.8+j*.63)*.3+Math.sin(angle*17+j*1.4)*.2;
  const indent=.035+.27*(.5+.5*warp)+.065*Math.sin(Math.PI*t);
  const rr=r-indent,edge=j===0||j===LEVELS.length-1;
  // Wavy geological bedding between exact ground/ledge elevations.
  const y=HEIGHTS[k]+span*t+(edge?0:Math.sin(Math.PI*t)*(.16*Math.sin(angle*3+k)+.07*Math.cos(angle*7+j)));
  return [rr*Math.sin(angle),y,rr*Math.cos(angle)];
 }
 function color(k,j,i){
  const angle=(i%ROCK_SIDES)*TAU/ROCK_SIDES;
  const strata=[.89,1.04,.87,1.06,.91,1.02,.96][j];
  const m=.94+.13*Math.sin(angle*5+k+j*.3)+.06*Math.cos(angle*13-k);
  return tone(BASE[k],clamp(strata*m,.7,1.2));
 }
 function quad(a,b,c,d,flip=false){if(flip)indices.push(a,b,d,b,c,d);else indices.push(a,b,c,a,c,d);}
 for(let k=0;k<FRACTIONS.length;k++){
  const rings=[],repeat=Math.max(1,Math.round(TAU*radius*FRACTIONS[k]/4.2));
  for(let j=0;j<LEVELS.length;j++){
   const row=[];for(let i=0;i<=ROCK_SIDES;i++){const p=point(k,j,i);row.push(vertex(p,color(k,j,i),i/ROCK_SIDES*repeat,p[1]/2.9));}
   seams.push([row[0],row[ROCK_SIDES]]);rings.push(row);
  }
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<ROCK_SIDES;i++)quad(rings[j][i],rings[j][i+1],rings[j+1][i+1],rings[j+1][i],(i+j)%2===0);
  // Walkable ledges remain at the exact collider heights. The ring is
  // position-identical to the side; UVs are planar to avoid pinched textures.
  const edge=[],inner=[],h=HEIGHTS[k+1],c=tone(BASE[k],.94);
  for(let i=0;i<ROCK_SIDES;i++){
   const p=point(k,LEVELS.length-1,i);edge.push(vertex(p,c,p[0]/4.2,p[2]/4.2));
   if(k<FRACTIONS.length-1){const q=point(k+1,0,i);inner.push(vertex(q,c,q[0]/4.2,q[2]/4.2));}
  }
  const center=k===FRACTIONS.length-1?vertex([0,h,0],c,0,0):null;
  for(let i=0;i<ROCK_SIDES;i++){const n=(i+1)%ROCK_SIDES;if(center!==null)indices.push(edge[i],edge[n],center);else quad(edge[i],edge[n],inner[n],inner[i]);}
 }
 // Seal the bottom at ground height: no sky leaks from underside or wedge seams.
 const bottom=[],c=tone(BASE[0],.8);for(let i=0;i<ROCK_SIDES;i++){const p=point(0,0,i);bottom.push(vertex(p,c,p[0]/4.2,p[2]/4.2));}
 const center=vertex([0,0,0],c,0,0);for(let i=0;i<ROCK_SIDES;i++)indices.push(bottom[(i+1)%ROCK_SIDES],bottom[i],center);
 return {positions:new Float32Array(positions),colors:new Float32Array(colors),uvs:new Float32Array(uvs),indices:new Uint16Array(indices),seams,triangles:indices.length/3};
}
